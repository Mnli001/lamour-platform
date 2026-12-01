#!/usr/bin/env node
/*
 * Copies customer files from the Railway volume (LAMOUR_DATA_DIR/uploads) into the private R2 bucket.
 *
 *   node scripts/migrate-media-to-r2.mjs                 dry run: lists what would be copied, changes nothing
 *   node scripts/migrate-media-to-r2.mjs --apply         copies, verifies each object, records it in the manifest
 *   node scripts/migrate-media-to-r2.mjs --verify        re-checks every object the manifest lists
 *   node scripts/migrate-media-to-r2.mjs --rollback      removes from R2 only the objects this tool copied
 *   node scripts/migrate-media-to-r2.mjs --pull          copies back to the volume every recorded file that is
 *                                                        only in R2 (files uploaded after the switch), verified
 *                                                        by checksum; nothing in R2 or on the volume is removed
 *
 * Going back to the volume entirely: --pull, then --pull again (must report 0 to copy), then set
 * MEDIA_STORAGE=local, unset MEDIA_SERVE_FROM and the R2_* variables, and redeploy.
 *
 * Needs R2_ACCOUNT_ID (or R2_ENDPOINT), R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, LAMOUR_DATA_DIR.
 * Resumable: the manifest (LAMOUR_DATA_DIR/media-migration.json, or --manifest <file>) records each
 * verified copy, and a re-run skips them. Objects already in the bucket with the same checksum are
 * recorded without copying again. The originals on the volume are never changed or deleted: the app
 * keeps serving them first, so rolling back needs no data move at all. Prints file names and counts only.
 */
import { createHash } from "node:crypto";
import { createReadStream, promises as fs } from "node:fs";
import { Readable } from "node:stream";
import path from "node:path";
import { signV4 } from "../src/lib/sigv4.mjs";

const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,80}\.(webp|jpg|jpeg|png|gif|avif|mp4|m4v|webm|mov)$/;
const MIME = { ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".gif": "image/gif", ".avif": "image/avif", ".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime" };

export function r2Config(env = process.env) {
  const endpoint = env.R2_ENDPOINT || (env.R2_ACCOUNT_ID ? `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : "");
  if (!endpoint || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_BUCKET_NAME) throw new Error("R2_* variables are not set");
  return { endpoint, bucket: env.R2_BUCKET_NAME, accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY, region: "auto" };
}

async function sha256File(file) {
  const h = createHash("sha256");
  for await (const c of createReadStream(file)) h.update(c);
  return h.digest("hex");
}

function client(cfg) {
  const url = name => `${cfg.endpoint}/${cfg.bucket}/uploads/${name}`;
  const call = (method, name, headers = {}, body) => fetch(url(name), {
    method, body, duplex: body ? "half" : undefined, signal: AbortSignal.timeout(300_000),
    headers: { ...signV4({ method, url: url(name), headers, payloadHash: "UNSIGNED-PAYLOAD", ...cfg }), ...headers },
  });
  return {
    async head(name) {
      const r = await call("HEAD", name);
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`HEAD ${name}: ${r.status}`);
      return { bytes: Number(r.headers.get("content-length")), sha256: r.headers.get("x-amz-meta-sha256") };
    },
    async put(name, file, bytes, sha256) {
      const ext = path.extname(name).toLowerCase();
      const r = await call("PUT", name, { "content-type": MIME[ext], "content-length": String(bytes), "x-amz-meta-sha256": sha256 }, Readable.toWeb(createReadStream(file)));
      if (!r.ok) throw new Error(`PUT ${name}: ${r.status}`);
    },
    async get(name) {
      const r = await call("GET", name);
      if (!r.ok) throw new Error(`GET ${name}: ${r.status}`);
      return r;
    },
    async remove(name) {
      const r = await call("DELETE", name);
      if (!r.ok && r.status !== 404) throw new Error(`DELETE ${name}: ${r.status}`);
    },
  };
}

async function readManifest(file) {
  try { return JSON.parse(await fs.readFile(file, "utf8")); } catch (e) { if (e.code === "ENOENT") return { copied: {} }; throw e; }
}
async function writeManifest(file, m) {
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(m, null, 2));
  await fs.rename(tmp, file);
}

/** Runs one mode; returns a summary. Exported for the tests. */
export async function run({ mode, dataDir, manifestFile, cfg, names = [], log = console.log }) {
  const dir = path.join(dataDir, "uploads");
  const manifest = await readManifest(manifestFile);
  const s3 = client(cfg);
  const summary = { mode, files: 0, bytes: 0, copied: 0, alreadyThere: 0, skipped: 0, verified: 0, mismatched: [], removed: 0 };

  if (mode === "pull" || mode === "pull-dry-run") {
    const { Writable } = await import("node:stream");
    await fs.mkdir(dir, { recursive: true });
    summary.pulled = 0; summary.alreadyLocal = 0; summary.notInBucket = [];
    for (const name of names) {
      if (!NAME.test(name)) { summary.skipped++; continue; }
      const local = path.join(dir, name);
      if (await fs.stat(local).then(s => s.isFile(), () => false)) { summary.alreadyLocal++; continue; }
      const h = await s3.head(name);
      if (!h) { summary.notInBucket.push(name); continue; }
      summary.files++; summary.bytes += h.bytes;
      if (mode === "pull-dry-run") { log(`would pull ${name} (${h.bytes} bytes)`); continue; }
      // download to a temp file, check size and checksum, then move into place (never over an existing file)
      const tmp = `${local}.pull-${process.pid}.tmp`;
      const res = await s3.get(name);
      const hash = createHash("sha256");
      const out = (await import("node:fs")).createWriteStream(tmp, { flags: "wx" });
      await res.body.pipeTo(Writable.toWeb(out), {}).catch(async e => { await fs.rm(tmp, { force: true }); throw e; });
      for await (const c of createReadStream(tmp)) hash.update(c);
      const sha = hash.digest("hex"), size = (await fs.stat(tmp)).size;
      if (size !== h.bytes || (h.sha256 && h.sha256 !== sha)) { await fs.rm(tmp, { force: true }); throw new Error(`${name}: checksum mismatch, not pulled`); }
      await fs.link(tmp, local).catch(async e => { await fs.rm(tmp, { force: true }); throw e; });
      await fs.rm(tmp, { force: true });
      summary.pulled++;
      log(`pulled ${name}`);
    }
    return summary;
  }

  if (mode === "verify" || mode === "rollback") {
    for (const [name, entry] of Object.entries(manifest.copied)) {
      if (mode === "verify") {
        const h = await s3.head(name);
        if (h && h.bytes === entry.bytes && h.sha256 === entry.sha256) summary.verified++;
        else summary.mismatched.push(name);
      } else if (entry.by === "migrate") {
        // only what this tool put there; objects that were already in the bucket stay
        await s3.remove(name);
        delete manifest.copied[name];
        await writeManifest(manifestFile, manifest);
        summary.removed++;
      }
    }
    return summary;
  }

  let files;
  try { files = (await fs.readdir(dir)).sort(); } catch (e) { if (e.code === "ENOENT") files = []; else throw e; }
  for (const name of files) {
    const file = path.join(dir, name);
    const st = await fs.stat(file);
    if (!st.isFile() || !NAME.test(name)) { summary.skipped++; continue; }
    summary.files++;
    summary.bytes += st.size;
    if (manifest.copied[name]?.bytes === st.size) continue; // done in an earlier run
    if (mode === "dry-run") { log(`would copy ${name} (${st.size} bytes)`); continue; }

    const sha256 = await sha256File(file);
    const existing = await s3.head(name);
    let by = "existing";
    if (!existing || existing.bytes !== st.size || existing.sha256 !== sha256) {
      if (existing) throw new Error(`${name} already exists in the bucket with different content; left as is`);
      await s3.put(name, file, st.size, sha256);
      by = "migrate";
      summary.copied++;
    } else summary.alreadyThere++;
    const check = await s3.head(name);
    if (!check || check.bytes !== st.size || check.sha256 !== sha256) throw new Error(`${name}: verification failed after copy`);
    manifest.copied[name] = { bytes: st.size, sha256, by, at: new Date().toISOString() };
    await writeManifest(manifestFile, manifest);
    log(`copied ${name}`);
  }
  return summary;
}

/** Every file the app has a record of (the media table, or the JSON store's media map). */
async function recordedNames(dataDir) {
  const E = process.env;
  if (E.NEXT_PUBLIC_SUPABASE_URL && E.SUPABASE_SERVICE_ROLE_KEY) {
    const { createClient } = await import("@supabase/supabase-js");
    const sb = createClient(E.NEXT_PUBLIC_SUPABASE_URL, E.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
    const names = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from("media").select("name").order("name").range(from, from + 999);
      if (error) throw new Error(error.message);
      names.push(...data.map(r => r.name));
      if (data.length < 1000) return names;
    }
  }
  const store = JSON.parse(await fs.readFile(path.join(dataDir, ".lamour-data", "db.json"), "utf8"));
  return Object.keys(store.media || {});
}

if (process.argv[1]?.endsWith("migrate-media-to-r2.mjs")) {
  const args = process.argv.slice(2);
  const pull = args.includes("--pull");
  const mode = pull ? (args.includes("--dry-run") ? "pull-dry-run" : "pull") : args.includes("--apply") ? "apply" : args.includes("--verify") ? "verify" : args.includes("--rollback") ? "rollback" : "dry-run";
  const dataDir = process.env.LAMOUR_DATA_DIR || process.cwd();
  const mi = args.indexOf("--manifest");
  const manifestFile = mi >= 0 ? args[mi + 1] : path.join(dataDir, "media-migration.json");
  try {
    const summary = await run({ mode, dataDir, manifestFile, cfg: r2Config(), names: pull ? await recordedNames(dataDir) : [] });
    console.log(JSON.stringify(summary, null, 2));
    if (summary.mismatched.length) process.exitCode = 1;
  } catch (err) {
    console.error(`stopped: ${err.message} (safe to re-run; finished files are in the manifest)`);
    process.exitCode = 1;
  }
}

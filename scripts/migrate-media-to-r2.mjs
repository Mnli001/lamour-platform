#!/usr/bin/env node
/*
 * Copies customer files from the Railway volume (LAMOUR_DATA_DIR/uploads) into the private R2 bucket.
 *
 *   node scripts/migrate-media-to-r2.mjs                 dry run: lists what would be copied, changes nothing
 *   node scripts/migrate-media-to-r2.mjs --apply         copies, verifies each object, records it in the manifest
 *   node scripts/migrate-media-to-r2.mjs --verify        re-checks every object the manifest lists
 *   node scripts/migrate-media-to-r2.mjs --rollback      removes from R2 only the objects this tool copied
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
export async function run({ mode, dataDir, manifestFile, cfg, log = console.log }) {
  const dir = path.join(dataDir, "uploads");
  const manifest = await readManifest(manifestFile);
  const s3 = client(cfg);
  const summary = { mode, files: 0, bytes: 0, copied: 0, alreadyThere: 0, skipped: 0, verified: 0, mismatched: [], removed: 0 };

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

  let names;
  try { names = (await fs.readdir(dir)).sort(); } catch (e) { if (e.code === "ENOENT") names = []; else throw e; }
  for (const name of names) {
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

if (process.argv[1]?.endsWith("migrate-media-to-r2.mjs")) {
  const args = process.argv.slice(2);
  const mode = args.includes("--apply") ? "apply" : args.includes("--verify") ? "verify" : args.includes("--rollback") ? "rollback" : "dry-run";
  const dataDir = process.env.LAMOUR_DATA_DIR || process.cwd();
  const mi = args.indexOf("--manifest");
  const manifestFile = mi >= 0 ? args[mi + 1] : path.join(dataDir, "media-migration.json");
  try {
    const summary = await run({ mode, dataDir, manifestFile, cfg: r2Config() });
    console.log(JSON.stringify(summary, null, 2));
    if (summary.mismatched.length) process.exitCode = 1;
  } catch (err) {
    console.error(`stopped: ${err.message} (safe to re-run; finished files are in the manifest)`);
    process.exitCode = 1;
  }
}

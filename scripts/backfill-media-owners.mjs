#!/usr/bin/env node
/*
 * Records an owner for every file uploaded before Phase 3, from the museums as they are stored now.
 * Run once when deploying Phase 4, before customers save again (LAMOUR_READ_ONLY=1 is the safest moment).
 *
 *   node scripts/backfill-media-owners.mjs            dry run: prints counts, changes nothing
 *   node scripts/backfill-media-owners.mjs --apply    writes the media records
 *
 * Store: Supabase when NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set, else the JSON store
 * in LAMOUR_DATA_DIR. Files are read from LAMOUR_DATA_DIR/uploads (that is where pre-Phase 3 files live).
 * A file named by several museums goes to the published one, else to the oldest; the others are listed
 * as conflicts and keep only recipient access through signed links. Existing records are never changed.
 * Prints names of files and counts only, never tokens or customer text.
 */
import { createHash } from "node:crypto";
import { createReadStream, promises as fs } from "node:fs";
import path from "node:path";

const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,80}\.(webp|jpg|jpeg|png|gif|avif|mp4|m4v|webm|mov)$/;
const MIME = { ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".gif": "image/gif", ".avif": "image/avif", ".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime" };

export function namesIn(doc) {
  const out = new Set();
  for (const f of doc?.frames || []) {
    const m = /^\/api\/media\/([^/?#]+)$/.exec(f?.mediaUrl || "");
    if (m && NAME.test(m[1])) out.add(m[1]);
  }
  return out;
}

/**
 * Pure planning step (tested): museums [{id, hash, created_at, draft}], published [{museum_id, config}],
 * existing media names → { assign: Map(name → museum), conflicts: [name] }.
 */
export function planOwners(museums, published, existing) {
  const pubIds = new Set(published.map(p => p.museum_id));
  const claims = new Map();
  const add = (name, m) => { if (!existing.has(name)) (claims.get(name) || claims.set(name, new Map()).get(name)).set(m.id, m); };
  const byId = new Map(museums.map(m => [m.id, m]));
  for (const m of museums) for (const n of namesIn(m.draft)) add(n, m);
  for (const p of published) { const m = byId.get(p.museum_id); if (m) for (const n of namesIn(p.config)) add(n, m); }
  const assign = new Map(), conflicts = [];
  for (const [name, owners] of claims) {
    const list = [...owners.values()].sort((a, b) => (pubIds.has(b.id) - pubIds.has(a.id)) || String(a.created_at).localeCompare(String(b.created_at)));
    assign.set(name, list[0]);
    if (list.length > 1) conflicts.push(name);
  }
  return { assign, conflicts };
}

async function describe(file) {
  const st = await fs.stat(file).catch(() => null);
  if (!st?.isFile()) return null;
  const h = createHash("sha256");
  for await (const c of createReadStream(file)) h.update(c);
  return { bytes: st.size, sha256: h.digest("hex") };
}

async function main() {
  const apply = process.argv.includes("--apply");
  const dataDir = process.env.LAMOUR_DATA_DIR || process.cwd();
  const uploads = path.join(dataDir, "uploads");
  const E = process.env;
  let museums, published, existing, write;

  if (E.NEXT_PUBLIC_SUPABASE_URL && E.SUPABASE_SERVICE_ROLE_KEY) {
    const { createClient } = await import("@supabase/supabase-js");
    const sb = createClient(E.NEXT_PUBLIC_SUPABASE_URL, E.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
    const all = async (q) => { const r = await q; if (r.error) throw new Error(r.error.message); return r.data; };
    museums = (await all(sb.from("museums").select("id, edit_token_hash, created_at, draft"))).map(m => ({ ...m, hash: m.edit_token_hash }));
    published = await all(sb.from("published_museums").select("museum_id, config"));
    existing = new Set((await all(sb.from("media").select("name"))).map(r => r.name));
    write = async rows => { const r = await sb.from("media").upsert(rows, { onConflict: "name", ignoreDuplicates: true }); if (r.error) throw new Error(r.error.message); };
  } else {
    const file = path.join(dataDir, ".lamour-data", "db.json");
    const store = JSON.parse(await fs.readFile(file, "utf8"));
    museums = Object.values(store.museums).map(m => ({ ...m, hash: m.edit_token_hash }));
    published = Object.values(store.published);
    existing = new Set(Object.keys(store.media || {}));
    write = async rows => {
      // re-read right before writing so nothing the app wrote meanwhile is lost
      const fresh = JSON.parse(await fs.readFile(file, "utf8"));
      fresh.media ||= {};
      for (const r of rows) if (!fresh.media[r.name]) fresh.media[r.name] = { ...r, deleted_at: null };
      const tmp = `${file}.backfill.tmp`;
      await fs.writeFile(tmp, JSON.stringify(fresh, null, 2));
      await fs.rename(tmp, file);
    };
  }

  const { assign, conflicts } = planOwners(museums, published, existing);
  const rows = [];
  let missing = 0;
  for (const [name, m] of assign) {
    const info = await describe(path.join(uploads, name));
    if (!info) { missing++; continue; }
    rows.push({ name, museum_id: m.id, owner_token_hash: m.hash, mime: MIME[path.extname(name).toLowerCase()], bytes: info.bytes, sha256: info.sha256, created_at: new Date().toISOString() });
  }
  console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", alreadyRecorded: existing.size, toRecord: rows.length, missingOnDisk: missing, conflicts: conflicts.length }, null, 2));
  for (const n of conflicts) console.log(`conflict (given to the published/oldest museum): ${n}`);
  if (apply && rows.length) {
    for (let i = 0; i < rows.length; i += 200) await write(rows.slice(i, i + 200));
    console.log(`recorded ${rows.length}`);
  }
}

if (process.argv[1]?.endsWith("backfill-media-owners.mjs")) {
  main().catch(err => { console.error(`stopped: ${err.message}`); process.exitCode = 1; });
}

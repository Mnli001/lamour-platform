// Phase 3: media storage, access and cleanup.
//   unit:   names, content checks, signed links, owner cookies (no server)
//   SQL:    migration 005 on embedded Postgres (quota, ownership, roles)
//   script: migrate-media-to-r2 against a stand-in bucket (dry run, resume, verify, rollback)
//   app:    the production build (`npm run build` first) with the JSON store, once with files on the
//           volume and once with the private bucket; again on Supabase staging when its credentials
//           are in the environment and migration 005 is applied there.
// Every file here is generated; no real photo or video is used.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { startMockS3 } from "./helpers/mock-s3.mjs";
import { realR2 } from "./helpers/real-r2.mjs";
import { run as migrateMedia } from "../scripts/migrate-media-to-r2.mjs";
import * as guard from "../src/lib/media-guard.ts";
import { DELETE_AFTER_CLOSED_DAYS, STORAGE_DAYS } from "../src/lib/site.ts";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const built = existsSync(path.join(ROOT, ".next", "BUILD_ID"));
const DAY = 86_400_000;
const sha = b => createHash("sha256").update(b).digest("hex");
let ipN = 0;
const ip = () => `10.9.${(ipN >> 8) & 255}.${ipN++ & 255}`;

/* ---------- generated files ---------- */
function png(w = 64, h = 48, pad = 200) {
  const b = Buffer.alloc(33 + pad);
  Buffer.from("89504e470d0a1a0a0000000d49484452", "hex").copy(b, 0);
  b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return b;
}
function jpeg(w = 640, h = 480) {
  return Buffer.concat([Buffer.from("ffd8ffe000104a46494600010100000100010000", "hex"),
    Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03]), Buffer.alloc(300)]);
}
function webpX(w = 800, h = 600) {
  const b = Buffer.alloc(120);
  b.write("RIFF", 0, "latin1"); b.write("WEBP", 8, "latin1"); b.write("VP8X", 12, "latin1");
  b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3);
  return b;
}
const mp4 = (n = 5000) => Buffer.concat([Buffer.from("0000001c667479706973366d", "hex"), Buffer.from(Array.from({ length: n }, (_, i) => i % 251))]);

/* ================= unit ================= */

test("names: only server-made names and safe legacy names; no paths", () => {
  assert.ok(guard.isMediaName(guard.newMediaName(".webp")));
  for (const bad of ["../db.json", "..%2Fdb.json", "a/b.jpg", ".hidden.jpg", "x.html", "x.svg", "x.jpg.php", "", "a".repeat(90) + ".jpg"]) {
    assert.equal(guard.isMediaName(bad), false, bad);
  }
  assert.deepEqual(guard.mediaNamesIn({ frames: [{ mediaUrl: "/api/media/1700000000000-0123456789abcdef.png" }, { mediaUrl: "https://x/y.png" }, { mediaUrl: "/api/media/../x.png" }, { mediaUrl: "" }] }),
    ["1700000000000-0123456789abcdef.png"]);
});

test("content checks: bytes must match the type; image sizes are read from headers", () => {
  assert.ok(guard.sniffMatches(png(), "image/png"));
  assert.ok(guard.sniffMatches(jpeg(), "image/jpeg"));
  assert.ok(guard.sniffMatches(webpX(), "image/webp"));
  assert.ok(guard.sniffMatches(mp4(), "video/mp4"));
  assert.equal(guard.sniffMatches(Buffer.from("<html><script>alert(1)</script>"), "image/png"), false);
  assert.equal(guard.sniffMatches(png(), "image/jpeg"), false);
  assert.equal(guard.sniffMatches(Buffer.from("0000001c66747970617669660000", "hex"), "video/mp4"), false, "an AVIF image is not a video");
  assert.deepEqual(guard.imageSize(png(64, 48), "image/png"), { width: 64, height: 48 });
  assert.deepEqual(guard.imageSize(jpeg(640, 480), "image/jpeg"), { width: 640, height: 480 });
  assert.deepEqual(guard.imageSize(webpX(800, 600), "image/webp"), { width: 800, height: 600 });
  assert.equal(guard.imageSize(Buffer.from("ffd8ff", "hex"), "image/jpeg"), null);
});

test("signed links: bound to the file and the time, rounded to the hour", () => {
  const name = guard.newMediaName(".png"), now = Date.now();
  const signed = guard.signMediaUrl(`/api/media/${name}`, now);
  const q = new URL(signed, "http://x").searchParams;
  assert.ok(guard.signatureValid(name, q.get("e"), q.get("s"), now));
  assert.equal(Number(q.get("e")) % 3600, 0);
  assert.ok(Number(q.get("e")) * 1000 - now <= (guard.SIGNED_HOURS + 1) * 3_600_000);
  assert.equal(guard.signatureValid(guard.newMediaName(".png"), q.get("e"), q.get("s"), now), false, "another file");
  assert.equal(guard.signatureValid(name, String(Number(q.get("e")) + 3600), q.get("s"), now), false, "longer life");
  assert.equal(guard.signatureValid(name, q.get("e"), q.get("s"), Number(q.get("e")) * 1000 + 1), false, "expired");
  assert.equal(guard.signatureValid(name, null, null, now), false);
  assert.equal(guard.signMediaUrl("https://elsewhere/x.png"), "https://elsewhere/x.png");
});

test("a link stored with an old signature is owned like any other and is signed anew", () => {
  const name = guard.newMediaName(".mp3"), then = Date.now() - 90 * 86_400_000, now = Date.now();
  const old = guard.signMediaUrl(`/api/media/${name}`, then), fresh = guard.signMediaUrl(old, now), q = new URL(fresh, "http://x");
  assert.equal(q.pathname, `/api/media/${name}`);
  assert.equal(q.searchParams.getAll("s").length, 1);
  assert.ok(guard.signatureValid(name, q.searchParams.get("e"), q.searchParams.get("s"), now));
  // whatever signMediaUrl would sign, the ownership check must have seen
  for (const query of ["?e=1&s=2", "?", "?x", "?/api/media/other.png"]) {
    const url = `/api/media/${name}${query}`;
    assert.deepEqual(guard.mediaNamesIn({ frames: [{ mediaUrl: url }] }), [name], url);
    assert.deepEqual(guard.mediaNamesIn({ bgMusic: url }), [name], url);
  }
  for (const url of [`/api/media/${name}/x?e=1`, `/api/media/${name}#x`, `/api/media/?${name}`, `https://elsewhere/api/media/${name}?e=1`]) {
    assert.equal(guard.signMediaUrl(url, now), url);
    assert.deepEqual(guard.mediaNamesIn({ ytMusic: url }), []);
  }
});

test("owner cookies: one per museum, not transferable", () => {
  assert.ok(guard.ownerCookieValid("mus_a", guard.ownerCookieValue("mus_a")));
  assert.equal(guard.ownerCookieValid("mus_b", guard.ownerCookieValue("mus_a")), false);
  assert.notEqual(guard.ownerCookieName("mus_a"), guard.ownerCookieName("mus_b"));
  assert.match(guard.ownerCookieHeader("mus_a"), /HttpOnly; SameSite=Lax/);
  assert.match(guard.ownerCookieHeader("mus_a"), /Path=\/api\/media/);
});

/* ================= SQL (migration 005) ================= */

async function sqlDb() {
  const db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role;");
  for (const f of ["schema.sql", "migrations/003_payment_attempts.sql", "migrations/004_confirm_attach_race.sql", "migrations/005_media.sql"]) {
    await db.exec(readFileSync(path.join(ROOT, "supabase", f), "utf8"));
  }
  return db;
}
const reserve = (db, name, museum, owner, bytes, maxFiles = 3, maxBytes = 1000) =>
  db.query("select public.reserve_media($1, $2, $3, 'image/png', $4, $5, $6, $7) ok", [name, museum, sha(owner), bytes, sha(name), maxFiles, maxBytes]).then(r => r.rows[0].ok);

test("005: quota by count and bytes, per museum; deleted files do not count", async () => {
  const db = await sqlDb();
  const n = () => guard.newMediaName(".png");
  assert.equal(await reserve(db, n(), "m1", "t1", 400), true);
  assert.equal(await reserve(db, n(), "m1", "t1", 400), true);
  assert.equal(await reserve(db, n(), "m1", "t1", 400), false, "bytes over 1000");
  assert.equal(await reserve(db, n(), "m1", "t1", 100), true);
  assert.equal(await reserve(db, n(), "m1", "t1", 1), false, "four files over three");
  assert.equal(await reserve(db, n(), "m2", "t2", 400), true, "another museum has its own quota");
  await db.exec("update public.media set deleted_at = now() where museum_id = 'm1'");
  assert.equal(await reserve(db, n(), "m1", "t1", 400), true);
});

test("005: a saved museum only takes files from its own edit token; names are checked", async () => {
  const db = await sqlDb();
  await db.query("insert into public.museums (id, slug, draft, edit_token_hash) values ('m1', null, $1::jsonb, $2)", [JSON.stringify(draft("m1")), sha("t1")]);
  await assert.rejects(reserve(db, guard.newMediaName(".png"), "m1", "intruder", 10), /not_owner/);
  assert.equal(await reserve(db, guard.newMediaName(".png"), "m1", "t1", 10), true, "the owner's token works");
  await assert.rejects(reserve(db, "../../etc/passwd", "m9", "t", 10), /media_name_check|check constraint/);
  const name = guard.newMediaName(".png");
  assert.equal(await reserve(db, name, "m9", "t", 10), true);
  await assert.rejects(reserve(db, name, "m9", "t", 10), /duplicate key|media_pkey/, "a name is never reused");
});

test("005: anon and authenticated cannot read media or reserve", async () => {
  const db = await sqlDb();
  for (const role of ["anon", "authenticated"]) {
    await assert.rejects(db.exec(`set role ${role}; select * from public.media;`), /permission denied/);
    await db.exec("reset role;");
    await assert.rejects(db.exec(`set role ${role}; select public.reserve_media('1700000000000-0123456789abcdef.png', 'm', '${sha("t")}', 'image/png', 1, '${sha("x")}', 1, 1);`), /permission denied/);
    await db.exec("reset role;");
  }
});

/* ================= migration script ================= */

test("migrate-media-to-r2: dry run changes nothing; apply copies and verifies; re-run resumes; rollback removes only its copies; originals stay", async () => {
  const s3 = await startMockS3();
  const dir = mkdtempSync(path.join(tmpdir(), "lamour-mig-"));
  try {
    mkdirSync(path.join(dir, "uploads"));
    const files = { [guard.newMediaName(".png")]: png(), [guard.newMediaName(".mp4")]: mp4(20_000), [guard.newMediaName(".jpg")]: jpeg() };
    for (const [n, b] of Object.entries(files)) writeFileSync(path.join(dir, "uploads", n), b);
    writeFileSync(path.join(dir, "uploads", "notes.txt"), "not media");
    const cfg = { endpoint: s3.url, bucket: s3.bucket, accessKeyId: "k", secretAccessKey: "s", region: "auto" };
    const manifestFile = path.join(dir, "manifest.json");
    const go = mode => migrateMedia({ mode, dataDir: dir, manifestFile, cfg, log: () => {} });

    const dry = await go("dry-run");
    assert.equal(dry.files, 3); assert.equal(dry.skipped, 1);
    assert.equal(s3.objects.size, 0, "dry run uploads nothing");
    assert.equal(existsSync(manifestFile), false);

    // one object already in the bucket from before: recorded, not copied, not removed by rollback
    const [pre] = Object.keys(files);
    s3.objects.set(`uploads/${pre}`, { body: files[pre], type: "image/png", sha256: sha(files[pre]) });
    const first = await go("apply");
    assert.equal(first.copied, 2); assert.equal(first.alreadyThere, 1);
    for (const [n, b] of Object.entries(files)) assert.ok(s3.objects.get(`uploads/${n}`).body.equals(b), n);
    assert.ok(s3.requests.filter(r => r.method === "PUT").every(r => r.contentLength && !r.chunked), "uploads declare their length");

    const again = await go("apply");
    assert.equal(again.copied, 0, "resumes: nothing twice");
    const verify = await go("verify");
    assert.equal(verify.verified, 3); assert.deepEqual(verify.mismatched, []);

    s3.objects.get(`uploads/${Object.keys(files)[1]}`).body = Buffer.from("tampered");
    assert.deepEqual((await go("verify")).mismatched, [Object.keys(files)[1]]);

    const back = await go("rollback");
    assert.equal(back.removed, 2);
    assert.ok(s3.objects.has(`uploads/${pre}`), "an object the tool did not put there stays");
    for (const [n, b] of Object.entries(files)) assert.ok(readFileSync(path.join(dir, "uploads", n)).equals(b), "original untouched");
  } finally {
    await s3.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ================= the app ================= */

const freePort = () => new Promise(r => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
async function startApp(env) {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, "node_modules/next/dist/bin/next"), "start", "-p", String(port)], {
    cwd: ROOT, env: { ...process.env, NODE_ENV: "production", NEXT_PUBLIC_APP_URL: `http://localhost:${port}`, ...env }, stdio: "ignore",
  });
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(`${base}/robots.txt`)).ok) return { base, stop: () => child.kill() }; } catch { /* starting */ }
    await new Promise(r => setTimeout(r, 250));
  }
  child.kill();
  throw new Error("app did not start");
}

function draft(id, frames = []) {
  return {
    v: 2, id, tier: "2d", slug: "", him: "A", her: "B", start: "", letter: "", creatorRole: "him", giftMode: false,
    look: { skinHim: 0, skinHer: 0, hairHim: 0, hairHer: 0, dress: 0, suit: 0 },
    frames: Array.from({ length: 12 }, (_, i) => frames[i] ? { title: "", date: "", desc: "", mediaType: frames[i].type || "image", mediaUrl: frames[i].url }
      : { title: "", date: "", desc: "", mediaType: null, mediaUrl: "" }),
    sculpt: Array.from({ length: 3 }, () => ({ title: "", sub: "", desc: "" })),
  };
}

function client(base) {
  const cookieOf = r => (r.headers.getSetCookie?.() || []).map(c => c.split(";")[0]).join("; ");
  const api = {
    base,
    async newMuseum() {
      const m = { id: `mus_med_${randomUUID().slice(0, 8)}`, token: randomUUID(), cookie: "" };
      m.save = async frames => {
        const r = await fetch(base + "/api/museum", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": ip() }, body: JSON.stringify({ draft: draft(m.id, frames), editToken: m.token }) });
        if (r.ok) m.cookie = cookieOf(r) || m.cookie;
        return { status: r.status, body: await r.json() };
      };
      const r = await m.save([]);
      assert.equal(r.status, 200, JSON.stringify(r.body));
      return m;
    },
    async upload(m, body, type, { token = m.token, museumId = m.id } = {}) {
      const r = await fetch(base + "/api/upload", { method: "POST", body, headers: { "content-type": type, "x-museum-id": museumId, "x-edit-token": token, "x-real-ip": ip() } });
      return { status: r.status, body: await r.json(), cookie: cookieOf(r) };
    },
    get: (url, headers = {}) => fetch(base + url, { headers, redirect: "manual" }),
    /** follows a redirect to the bucket the way a browser would */
    async read(url, headers = {}) {
      let r = await fetch(base + url, { headers, redirect: "manual" });
      if (r.status === 302) {
        const loc = r.headers.get("location");
        const range = headers.range ? { range: headers.range } : {};
        r = await fetch(loc, { headers: range });
      }
      return r;
    },
  };
  return api;
}

/** raw HTTP, for requests fetch will not make: a false length, or no length at all */
function rawPost(base, headers, body, { end = true } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(base + "/api/upload");
    const req = http.request({ host: u.hostname, port: u.port, path: u.pathname, method: "POST", headers });
    // the status is all we need; the server may answer before the body is sent
    req.on("response", res => { resolve({ status: res.statusCode }); res.destroy(); req.destroy(); });
    req.setTimeout(20_000, () => { resolve({ status: -1 }); req.destroy(); });
    req.on("error", e => (e.code === "ECONNRESET" || e.code === "EPIPE" ? resolve({ status: 0 }) : reject(e)));
    if (body) req.write(body);
    if (end) req.end();
  });
}

/** reads and changes the JSON store between requests (the app reads it fresh each time) */
function jsonAdapter(dir) {
  const file = path.join(dir, ".lamour-data", "db.json");
  const read = () => JSON.parse(readFileSync(file, "utf8"));
  const write = s => writeFileSync(file, JSON.stringify(s));
  return {
    name: "json",
    media: async n => read().media?.[n] ?? null,
    async publish(m, { publishedDaysAgo = 1, paidUntilDays = null } = {}) {
      const s = read(); const mus = s.museums[m.id];
      const slug = `med-${m.id.slice(-8)}`;
      mus.slug = slug; mus.draft.slug = slug;
      const inv = `inv_${m.id}`;
      s.invoices[inv] = { id: inv, museum_id: m.id, provider_invoice_id: `pi_${m.id}`, provider_payment_id: `ch_${m.id}`, tier: "2d", amount_mnt: 9900, state: "paid", paid_at: new Date().toISOString(), created_at: new Date().toISOString() };
      s.published[slug] = { slug, museum_id: m.id, invoice_id: inv, tier: "2d", payment_state: "paid", config: { ...mus.draft, giftMode: true }, published_at: new Date(Date.now() - publishedDaysAgo * DAY).toISOString(), ...(paidUntilDays != null ? { paid_until: new Date(Date.now() + paidUntilDays * DAY).toISOString() } : {}) };
      write(s);
      return slug;
    },
    async setPeriod(slug, { publishedDaysAgo, paidUntilDays }) {
      const s = read(); const p = s.published[slug];
      p.published_at = new Date(Date.now() - publishedDaysAgo * DAY).toISOString();
      if (paidUntilDays == null) delete p.paid_until; else p.paid_until = new Date(Date.now() + paidUntilDays * DAY).toISOString();
      write(s);
    },
    async backdate(name, field, days) {
      const s = read(); s.media[name][field] = new Date(Date.now() - days * DAY).toISOString(); write(s);
    },
  };
}

async function supabaseAdapter() {
  const E = process.env, url = E.STAGING_SUPABASE_URL, key = E.STAGING_SUPABASE_SECRET_KEY || E.STAGING_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || key.startsWith("YOUR_")) return { skip: "staging credentials not set" };
  const { createClient } = await import("@supabase/supabase-js");
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const probe = await sb.from("media").select("name").limit(1);
  if (probe.error) return { skip: `migration 005 not applied on staging (${probe.error.code})` };
  const one = async q => { const r = await q; if (r.error) throw new Error(r.error.message); return r.data; };
  return {
    name: "supabase", env: { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key },
    media: async n => one(sb.from("media").select("*").eq("name", n).maybeSingle()),
    async publish(m, { publishedDaysAgo = 1, paidUntilDays = null } = {}) {
      const slug = `med-${m.id.slice(-8)}`;
      const row = await one(sb.from("museums").select("draft").eq("id", m.id).single());
      const d = { ...row.draft, slug };
      await one(sb.from("museums").update({ slug, draft: d }).eq("id", m.id));
      const [inv] = await one(sb.from("qpay_invoices").insert({ museum_id: m.id, provider_invoice_id: `pi_${m.id}`, provider_payment_id: `ch_${m.id}`, tier: "2d", amount_mnt: 9900, state: "paid", paid_at: new Date().toISOString() }).select("id"));
      await one(sb.from("published_museums").insert({ slug, museum_id: m.id, invoice_id: inv.id, tier: "2d", payment_state: "paid", config: { ...d, giftMode: true },
        published_at: new Date(Date.now() - publishedDaysAgo * DAY).toISOString(), paid_until: paidUntilDays != null ? new Date(Date.now() + paidUntilDays * DAY).toISOString() : null }));
      return slug;
    },
    async setPeriod(slug, { publishedDaysAgo, paidUntilDays }) {
      await one(sb.from("published_museums").update({ published_at: new Date(Date.now() - publishedDaysAgo * DAY).toISOString(),
        paid_until: paidUntilDays != null ? new Date(Date.now() + paidUntilDays * DAY).toISOString() : null }).eq("slug", slug));
    },
    async backdate(name, field, days) {
      await one(sb.from("media").update({ [field]: new Date(Date.now() - days * DAY).toISOString() }).eq("name", name));
    },
    async cleanup() {
      await sb.from("published_museums").delete().like("museum_id", "mus_med_%");
      await sb.from("qpay_invoices").delete().like("museum_id", "mus_med_%");
      await sb.from("media").delete().like("museum_id", "mus_med_%");
      await sb.from("museums").delete().like("id", "mus_med_%");
    },
  };
}

/** writes a frame straight into a museum's stored draft, as a pre-Phase 3 save would have left it */
/** the deploy step that records owners of pre-Phase 3 files (JSON store) */
function backfill(dir) {
  const r = spawnSync(process.execPath, [path.join(ROOT, "scripts/backfill-media-owners.mjs"), "--apply"], { env: { ...process.env, LAMOUR_DATA_DIR: dir, NEXT_PUBLIC_SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "" }, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
}

function preexisting(dir, id, url) {
  const file = path.join(dir, ".lamour-data", "db.json");
  const st = JSON.parse(readFileSync(file, "utf8"));
  st.museums[id].draft.frames[0] = { title: "", date: "", desc: "", mediaType: "image", mediaUrl: url };
  writeFileSync(file, JSON.stringify(st));
}

const ADMIN_KEY = "admin-key-for-tests-" + randomUUID();
const SECRET = "media-secret-for-tests-" + randomUUID();

function mockBucket(m) {
  return { env: { R2_ENDPOINT: m.url, R2_BUCKET_NAME: m.bucket, R2_ACCESS_KEY_ID: "test", R2_SECRET_ACCESS_KEY: "test", MEDIA_STORAGE: "" },
    get: async n => m.objects.get(`uploads/${n}`)?.body, requests: m.requests, track: () => {}, close: m.close };
}

async function scenario(t, { store: given, mode, bucket }) {
  const dir = mkdtempSync(path.join(tmpdir(), "lamour-media-"));
  const store = given || jsonAdapter(dir);
  const s3 = mode === "r2" ? (bucket || mockBucket(await startMockS3())) : null;
  const storeEnv = store.name === "json" ? { LAMOUR_STORAGE: "json", NEXT_PUBLIC_SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "" } : store.env;
  const app = await startApp({
    LAMOUR_DATA_DIR: dir, ...storeEnv, MEDIA_SIGNING_SECRET: SECRET, ADMIN_KEY,
    ...(s3 ? s3.env
      : { MEDIA_STORAGE: "local", R2_ENDPOINT: "", R2_ACCOUNT_ID: "", R2_ACCESS_KEY_ID: "", R2_SECRET_ACCESS_KEY: "", R2_BUCKET_NAME: "" }),
  });
  const c = client(app.base);
  const upload0 = c.upload;
  c.upload = async (...a) => { const r = await upload0(...a); if (r.body?.url) s3?.track(r.body.url.split("/").pop()); return r; };
  const stored = async name => (s3 ? s3.get(name) : (existsSync(path.join(dir, "uploads", name)) ? readFileSync(path.join(dir, "uploads", name)) : undefined));
  try {
    const A = await c.newMuseum(), B = await c.newMuseum();
    const img = png(64, 48, 5000);

    await t.test("upload: stored privately under a server name, recorded with owner, size and checksum", async () => {
      const r = await c.upload(A, img, "image/png");
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.match(r.body.url, /^\/api\/media\/\d{10,16}-[0-9a-f]{16}\.png$/);
      A.file = r.body.url; A.name = A.file.split("/").pop();
      assert.ok((await stored(A.name)).equals(img));
      const row = await store.media(A.name);
      assert.equal(row.museum_id, A.id); assert.equal(Number(row.bytes), img.length); assert.equal(row.sha256, sha(img));
      assert.equal(row.owner_token_hash, sha(A.token));
      assert.match(r.cookie, /^lmo_[0-9a-f]{16}=/);
      if (s3) assert.equal(existsSync(path.join(dir, "uploads", A.name)), false, "r2 mode keeps nothing on the volume");
      if (s3?.requests) assert.ok(s3.requests.filter(q => q.method === "PUT").every(q => q.contentLength && !q.chunked));
    });

    await t.test("draft media: only the owner's cookie opens it", async () => {
      assert.equal((await c.get(A.file)).status, 404, "no cookie");
      assert.equal((await c.get(A.file, { cookie: B.cookie })).status, 404, "another museum's cookie");
      assert.equal((await c.get(A.file, { cookie: `${guard.ownerCookieName(A.id)}=forged` })).status, 404, "forged cookie");
      const ok = await c.read(A.file, { cookie: A.cookie });
      assert.equal(ok.status, 200);
      assert.ok(Buffer.from(await ok.arrayBuffer()).equals(img));
      const first = await c.get(A.file, { cookie: A.cookie });
      assert.match(first.headers.get("cache-control"), /private/);
      if (s3) {
        assert.equal(first.status, 302);
        const loc = new URL(first.headers.get("location"));
        assert.ok(loc.searchParams.get("X-Amz-Signature")); assert.ok(Number(loc.searchParams.get("X-Amz-Expires")) <= 600);
      }
    });

    await t.test("range requests (video seeking)", async () => {
      const r = await c.read(A.file, { cookie: A.cookie, range: "bytes=10-19" });
      assert.equal(r.status, 206);
      assert.ok(Buffer.from(await r.arrayBuffer()).equals(img.subarray(10, 20)));
      if (!s3) assert.equal((await c.get(A.file, { cookie: A.cookie, range: "bytes=999999-" })).status, 416);
    });

    await t.test("upload refusals: wrong token, someone else's museum, fake content, oversized, no length, huge image", async () => {
      assert.equal((await c.upload(A, img, "image/png", { token: B.token })).status, 403);
      assert.equal((await c.upload(A, Buffer.from("<html><script>x</script></html>".repeat(5)), "image/png")).status, 400);
      assert.equal((await c.upload(A, Buffer.from("plain text"), "text/html")).status, 400);
      assert.equal((await c.upload(A, png(30_000, 30_000), "image/png")).status, 400, "decompression bomb");
      const big = await rawPost(app.base, { "content-type": "image/png", "content-length": String(16 * 1024 * 1024), "x-museum-id": A.id, "x-edit-token": A.token, "x-real-ip": ip() }, img.subarray(0, 100), { end: false });
      assert.equal(big.status, 413, "refused from the declared length, before reading");
      const chunked = await rawPost(app.base, { "content-type": "image/png", "transfer-encoding": "chunked", "x-museum-id": A.id, "x-edit-token": A.token, "x-real-ip": ip() }, img);
      assert.equal(chunked.status, 411);
      assert.equal((await c.upload(A, img, "image/png", { museumId: "../../x" })).status, 400);
    });

    await t.test("no cross-museum attach: B cannot save A's file; A can", async () => {
      const r = await B.save([{ url: A.file }]);
      assert.equal(r.status, 403);
      assert.equal((await A.save([{ url: A.file }])).status, 200);
    });

    await t.test("traversal and odd names never reach a file", async () => {
      for (const p of ["/api/media/..%2F.lamour-data%2Fdb.json", "/api/media/%2e%2e%2fdb.json", "/api/media/db.json", "/api/media/x.html"]) {
        const r = await c.get(p, { cookie: A.cookie });
        assert.ok([400, 404].includes(r.status), `${p} -> ${r.status}`);
      }
    });

    await t.test("published gift: recipients get signed links; tampered or expired links fail", async () => {
      A.slug = await store.publish(A);
      const r = await c.get(`/api/museum?slug=${A.slug}`);
      assert.equal(r.status, 200);
      const cfg = await r.json();
      A.signed = cfg.frames[0].mediaUrl;
      assert.match(A.signed, /^\/api\/media\/[^?]+\?e=\d+&s=[0-9a-f]{64}$/);
      const ok = await c.read(A.signed);
      assert.equal(ok.status, 200);
      assert.ok(Buffer.from(await ok.arrayBuffer()).equals(img));
      assert.equal((await c.get(A.signed.replace(/s=[0-9a-f]/, m => m.slice(0, 2) + (m[2] === "a" ? "b" : "a")))).status, 404);
      assert.equal((await c.get(`${A.file}?e=1000000000&s=${"0".repeat(64)}`)).status, 404);
      // a link signed for A's file does not open B's file
      const b = await c.upload(B, png(10, 10), "image/png");
      const q = A.signed.split("?")[1];
      assert.equal((await c.get(`${b.body.url}?${q}`)).status, 404);
    });

    await t.test("expired museum: nothing served, to anyone; renewal restores it", async () => {
      await store.setPeriod(A.slug, { publishedDaysAgo: STORAGE_DAYS + 5, paidUntilDays: null });
      assert.equal((await c.get(`/api/museum?slug=${A.slug}`)).status, 404);
      assert.equal((await c.get(A.signed)).status, 404, "old signed link");
      assert.equal((await c.get(A.file, { cookie: A.cookie })).status, 404, "owner too");
      assert.ok(await stored(A.name), "the file itself is kept for renewal");
      await store.setPeriod(A.slug, { publishedDaysAgo: STORAGE_DAYS + 5, paidUntilDays: 20 });
      assert.equal((await c.read(A.signed)).status, 200);
    });

    await t.test("cleanup: dry run by default; unused files set aside, then removed; used files never", async () => {
      const spare = await c.upload(A, png(20, 20), "image/png");
      const spareName = spare.body.url.split("/").pop();
      await store.backdate(spareName, "created_at", 8);
      await store.backdate(A.name, "created_at", 400);
      const login = await fetch(app.base + "/api/admin/login", { method: "POST", body: new URLSearchParams({ key: ADMIN_KEY }), redirect: "manual", headers: { "x-real-ip": ip() } });
      const admin = (login.headers.getSetCookie?.() || []).map(x => x.split(";")[0]).join("; ");
      assert.equal((await fetch(app.base + "/api/admin/media-cleanup")).status, 401);
      const plan = await (await fetch(app.base + "/api/admin/media-cleanup", { headers: { cookie: admin } })).json();
      assert.equal(plan.dryRun, true);
      assert.ok(plan.setAside.includes(spareName));
      assert.ok(!plan.setAside.includes(A.name), "a file a museum shows is never set aside");
      assert.equal((await store.media(spareName)).deleted_at ?? null, null, "dry run changed nothing");
      const post = body => fetch(app.base + "/api/admin/media-cleanup", { method: "POST", headers: { cookie: admin, "content-type": "application/json" }, body: JSON.stringify(body) }).then(r => r.json());
      assert.equal((await post({})).dryRun, true);
      const applied = await post({ apply: true });
      assert.equal(applied.dryRun, false);
      assert.ok((await store.media(spareName)).deleted_at);
      assert.ok(await stored(spareName), "set aside, not removed");
      await store.backdate(spareName, "deleted_at", 31);
      const purged = await post({ apply: true });
      assert.ok(purged.removed >= 1);
      assert.equal(await stored(spareName), undefined);
      assert.equal(await store.media(spareName), null);
      assert.ok(await stored(A.name), "used file kept");

      // cleanup running while uploads and a publication happen: nothing new or shown is touched
      const P = await c.newMuseum();
      const [ups] = await Promise.all([
        Promise.all(Array.from({ length: 10 }, () => c.upload(P, png(9, 9), "image/png"))),
        Promise.all(Array.from({ length: 4 }, () => post({ apply: true }))),
      ]);
      const names = ups.map(u => { assert.equal(u.status, 200); return u.body.url; });
      assert.equal((await P.save(names.map(url => ({ url })))).status, 200);
      const pslug = await store.publish(P);
      await Promise.all(Array.from({ length: 3 }, () => post({ apply: true })));
      for (const url of names) {
        const n = url.split("/").pop();
        assert.ok(await stored(n), "kept"); assert.equal((await store.media(n)).deleted_at ?? null, null, "not set aside");
      }
      const cfg = await (await c.get(`/api/museum?slug=${pslug}`)).json();
      assert.equal((await c.read(cfg.frames[0].mediaUrl)).status, 200);
    });

    await t.test("not renewed 7 days after closing: files deleted, renewal refused; closed 3 days: kept", async () => {
      const login = await fetch(app.base + "/api/admin/login", { method: "POST", body: new URLSearchParams({ key: ADMIN_KEY }), redirect: "manual", headers: { "x-real-ip": ip() } });
      const admin = (login.headers.getSetCookie?.() || []).map(x => x.split(";")[0]).join("; ");
      const cleanup = () => fetch(app.base + "/api/admin/media-cleanup", { method: "POST", headers: { cookie: admin, "content-type": "application/json" }, body: JSON.stringify({ apply: true }) }).then(r => r.json());
      const make = async () => {
        const m = await c.newMuseum();
        const u = await c.upload(m, png(11, 11), "image/png");
        assert.equal(u.status, 200);
        assert.equal((await m.save([{ url: u.body.url }])).status, 200);
        return { slug: await store.publish(m), name: u.body.url.split("/").pop() };
      };
      const old = await make(), recent = await make();
      await store.setPeriod(old.slug, { publishedDaysAgo: STORAGE_DAYS + DELETE_AFTER_CLOSED_DAYS + 1, paidUntilDays: null });
      await store.backdate(old.name, "created_at", STORAGE_DAYS + DELETE_AFTER_CLOSED_DAYS + 1); // uploaded before the sale, as in life: later uploads are new work and wait
      await store.setPeriod(recent.slug, { publishedDaysAgo: STORAGE_DAYS + 3, paidUntilDays: null });
      const done = await cleanup();
      assert.ok(done.removed >= 1, JSON.stringify(done));
      assert.equal(await stored(old.name), undefined, "file removed");
      assert.equal(await store.media(old.name), null, "record removed");
      assert.ok(await stored(recent.name), "closed 3 days ago: kept for renewal");
      assert.equal((await store.media(recent.name)).deleted_at ?? null, null);
      const renew = slug => fetch(app.base + "/api/qpay", { method: "POST", headers: { "content-type": "application/json", origin: app.base, "x-real-ip": ip() }, body: JSON.stringify({ action: "create_renewal", slug }) });
      assert.equal((await renew(old.slug)).status, 410);
      assert.match(await (await c.get(`/s/${old.slug}`)).text(), /устсан/);
      const closedPage = await (await c.get(`/s/${recent.slug}`)).text();
      assert.match(closedPage, /гэрэл унтарсан/);
      assert.ok(closedPage.includes(`href="/renew/${recent.slug}"`), "a closed museum links to its renewal");
    });

    if (store.name === "json" && !s3) {
      await t.test("files from before Phase 3: owners come only from the one-off backfill, never from a request", async () => {
        const legacy = "1690000000000-00000000deadbeef.webp";
        mkdirSync(path.join(dir, "uploads"), { recursive: true });
        writeFileSync(path.join(dir, "uploads", legacy), webpX());
        const C = await c.newMuseum(), D = await c.newMuseum();
        preexisting(dir, C.id, `/api/media/${legacy}`); // as saved before Phase 3
        assert.equal((await c.get(`/api/media/${legacy}`, { cookie: C.cookie })).status, 404, "not yet recorded");
        // D names the file in a new save: not adopted, not readable by D
        assert.equal((await D.save([{ url: `/api/media/${legacy}` }])).status, 200);
        assert.equal(await store.media(legacy), null, "a name from request content is never adopted");
        assert.equal((await c.get(`/api/media/${legacy}`, { cookie: D.cookie })).status, 404);
        assert.equal((await C.save([{ url: `/api/media/${legacy}` }])).status, 200);
        assert.equal((await D.save([{ url: `/api/media/${legacy}` }])).status, 200);
        assert.equal(await store.media(legacy), null, "saving twice adopts nothing either");
        backfill(dir);
        assert.equal((await store.media(legacy)).museum_id, C.id, "the museum that had it first");
        assert.equal((await c.get(`/api/media/${legacy}`, { cookie: C.cookie })).status, 200);
        assert.equal((await D.save([{ url: `/api/media/${legacy}` }])).status, 403, "now recorded for C");
      });

      await t.test("a video over 10 MB arrives whole (nothing in front of the route buffers or cuts bodies)", async () => {
        const V = await c.newMuseum();
        const big = mp4(12 * 1024 * 1024);
        const r = await c.upload(V, big, "video/mp4");
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.ok((await stored(r.body.url.split("/").pop())).equals(big));
      });

      await t.test("quota: a museum stops at its file limit", async () => {
        const Q = await c.newMuseum();
        const results = await Promise.all(Array.from({ length: 62 }, () => c.upload(Q, png(8, 8), "image/png").then(r => r.status)));
        assert.equal(results.filter(s => s === 200).length, 60);
        assert.equal(results.filter(s => s === 429).length, 2);
      });
    }
  } finally {
    app.stop();
    await s3?.close();
    await store.cleanup?.();
    rmSync(dir, { recursive: true, force: true });
  }
}

test("app: JSON store, files on the volume (MEDIA_STORAGE=local)", { skip: !built && "run npm run build first" }, t => scenario(t, { mode: "local" }));

test("app: JSON store, private bucket", { skip: !built && "run npm run build first" }, async t => {
  await scenario(t, { mode: "r2" });
});

test("app: Supabase staging, private bucket", { skip: !built && "run npm run build first" }, async t => {
  const store = await supabaseAdapter();
  if (store.skip) return t.skip(store.skip);
  await scenario(t, { store, mode: "r2" });
});

test("app (REAL R2): JSON store, staging bucket", { skip: !built && "run npm run build first" }, async t => {
  const r2 = realR2();
  if (r2.skip) return t.skip(r2.skip);
  await scenario(t, { mode: "r2", bucket: r2 });
});

test("app (REAL R2): Supabase staging, staging bucket", { skip: !built && "run npm run build first" }, async t => {
  const r2 = realR2(), store = await supabaseAdapter();
  if (r2.skip || store.skip) return t.skip(r2.skip || store.skip);
  await scenario(t, { store, mode: "r2", bucket: r2 });
});

test("migrate-media-to-r2 (REAL R2): apply, verify, checksums, resume, rollback; originals stay", async t => {
  const r2 = realR2();
  if (r2.skip) return t.skip(r2.skip);
  const dir = mkdtempSync(path.join(tmpdir(), "lamour-mig-real-"));
  try {
    mkdirSync(path.join(dir, "uploads"));
    const files = { [guard.newMediaName(".png")]: png(), [guard.newMediaName(".mp4")]: mp4(300_000), [guard.newMediaName(".jpg")]: jpeg() };
    for (const [n, b] of Object.entries(files)) { writeFileSync(path.join(dir, "uploads", n), b); r2.track(n); }
    const go = mode => migrateMedia({ mode, dataDir: dir, manifestFile: path.join(dir, "m.json"), cfg: r2.cfg, log: () => {} });
    assert.equal((await go("dry-run")).files, 3);
    for (const n of Object.keys(files)) assert.equal(await r2.head(n), null, "dry run wrote nothing");
    const first = await go("apply");
    assert.equal(first.copied, 3);
    for (const [n, b] of Object.entries(files)) {
      const h = await r2.head(n);
      assert.equal(h.bytes, b.length); assert.equal(h.sha256, sha(b));
      assert.ok((await r2.get(n)).equals(b), "same bytes back");
    }
    assert.equal((await go("apply")).copied, 0, "resumes");
    const v = await go("verify");
    assert.equal(v.verified, 3); assert.deepEqual(v.mismatched, []);
    assert.equal((await go("rollback")).removed, 3);
    for (const n of Object.keys(files)) assert.equal(await r2.head(n), null, "rolled back");
    for (const [n, b] of Object.entries(files)) assert.ok(readFileSync(path.join(dir, "uploads", n)).equals(b), "originals untouched");
  } finally {
    await r2.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("app: MEDIA_SERVE_FROM=r2 reads migrated files from the bucket although the original is still on the volume", { skip: !built && "run npm run build first" }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "lamour-media-"));
  const s3 = await startMockS3();
  const legacy = "1690000000000-00000000cafebabe.webp", bytes = webpX();
  mkdirSync(path.join(dir, "uploads"));
  writeFileSync(path.join(dir, "uploads", legacy), bytes);
  const cfg = { endpoint: s3.url, bucket: s3.bucket, accessKeyId: "test", secretAccessKey: "test", region: "auto" };
  await migrateMedia({ mode: "apply", dataDir: dir, manifestFile: path.join(dir, "m.json"), cfg, log: () => {} });
  const app = await startApp({ LAMOUR_DATA_DIR: dir, LAMOUR_STORAGE: "json", NEXT_PUBLIC_SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "", MEDIA_SIGNING_SECRET: SECRET,
    R2_ENDPOINT: s3.url, R2_BUCKET_NAME: s3.bucket, R2_ACCESS_KEY_ID: "test", R2_SECRET_ACCESS_KEY: "test", MEDIA_SERVE_FROM: "r2" });
  try {
    const c = client(app.base);
    const C = await c.newMuseum();
    preexisting(dir, C.id, `/api/media/${legacy}`);
    backfill(dir);
    const first = await c.get(`/api/media/${legacy}`, { cookie: C.cookie });
    assert.equal(first.status, 302, "served from the bucket");
    const r = await c.read(`/api/media/${legacy}`, { cookie: C.cookie });
    assert.ok(Buffer.from(await r.arrayBuffer()).equals(bytes));
    assert.ok(readFileSync(path.join(dir, "uploads", legacy)).equals(bytes), "original untouched");
  } finally {
    app.stop();
    await s3.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("app: production refuses to run media without a bucket or an explicit local choice, and without a signing secret", { skip: !built && "run npm run build first" }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "lamour-media-"));
  const app = await startApp({ LAMOUR_DATA_DIR: dir, LAMOUR_STORAGE: "json", NEXT_PUBLIC_SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "",
    MEDIA_STORAGE: "", MEDIA_SIGNING_SECRET: "", R2_ENDPOINT: "", R2_ACCOUNT_ID: "", R2_ACCESS_KEY_ID: "", R2_SECRET_ACCESS_KEY: "", R2_BUCKET_NAME: "" });
  try {
    const c = client(app.base);
    const m = await c.newMuseum().catch(() => null);
    const id = m?.id || "mus_med_nosetup", token = m?.token || randomUUID();
    const r = await c.upload({ id, token }, png(), "image/png");
    assert.equal(r.status, 500, "no silent fallback to the volume");
    assert.equal(readdirSync(dir).includes("uploads"), false, "nothing written");
  } finally {
    app.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ---------- going back to the volume: files uploaded after the switch to R2 are pulled back ---------- */
async function pullScenario(bucket, cfg) {
  const src = mkdtempSync(path.join(tmpdir(), "lamour-pull-src-")), dst = mkdtempSync(path.join(tmpdir(), "lamour-pull-dst-"));
  try {
    mkdirSync(path.join(src, "uploads"));
    const files = { [guard.newMediaName(".png")]: png(), [guard.newMediaName(".mp4")]: mp4(200_000) };
    for (const [n, b] of Object.entries(files)) { writeFileSync(path.join(src, "uploads", n), b); bucket.track?.(n); }
    // the bucket holds them (as after uploads in R2 mode); the volume being returned to does not
    await migrateMedia({ mode: "apply", dataDir: src, manifestFile: path.join(src, "m.json"), cfg, log: () => {} });
    const names = Object.keys(files);
    const pull = mode => migrateMedia({ mode, dataDir: dst, manifestFile: path.join(dst, "m.json"), cfg, names: [...names, "../evil.png"], log: () => {} });
    const dry = await pull("pull-dry-run");
    assert.equal(dry.files, 2); assert.equal(existsSync(path.join(dst, "uploads", names[0])), false, "dry run writes nothing");
    const first = await pull("pull");
    assert.equal(first.pulled, 2); assert.equal(first.skipped, 1, "unsafe name refused");
    for (const [n, b] of Object.entries(files)) assert.ok(readFileSync(path.join(dst, "uploads", n)).equals(b), "same bytes on the volume");
    const again = await pull("pull");
    assert.equal(again.pulled, 0); assert.equal(again.alreadyLocal, 2, "a second pull finds nothing left: safe to switch back");
    for (const n of names) assert.ok(await bucket.head(n), "nothing removed from the bucket");
  } finally {
    rmSync(src, { recursive: true, force: true }); rmSync(dst, { recursive: true, force: true });
  }
}

test("storage rollback (stand-in bucket): --pull brings R2-only files back to the volume, checksum-verified", async () => {
  const s3 = await startMockS3();
  try {
    await pullScenario({ head: async n => s3.objects.get(`uploads/${n}`) || null }, { endpoint: s3.url, bucket: s3.bucket, accessKeyId: "k", secretAccessKey: "s", region: "auto" });
    // a damaged object is refused, and nothing is written
    const dst = mkdtempSync(path.join(tmpdir(), "lamour-pull-bad-"));
    const n = guard.newMediaName(".png");
    s3.objects.set(`uploads/${n}`, { body: Buffer.from("tampered"), type: "image/png", sha256: sha(png()) });
    await assert.rejects(migrateMedia({ mode: "pull", dataDir: dst, manifestFile: path.join(dst, "m.json"), cfg: { endpoint: s3.url, bucket: s3.bucket, accessKeyId: "k", secretAccessKey: "s", region: "auto" }, names: [n], log: () => {} }), /checksum mismatch/);
    assert.equal(existsSync(path.join(dst, "uploads", n)), false);
    rmSync(dst, { recursive: true, force: true });
  } finally {
    await s3.close();
  }
});

test("storage rollback (REAL R2): --pull brings R2-only files back to the volume", async t => {
  const r2 = realR2();
  if (r2.skip) return t.skip(r2.skip);
  try { await pullScenario(r2, r2.cfg); } finally { await r2.close(); }
});

test("entrance song and letter recording retain independent media ownership", () => {
  const song = guard.newMediaName(".mp3"), letter = guard.newMediaName(".m4a");
  assert.deepEqual(guard.mediaNamesIn({ speechAudio: "/api/media/" + letter, ytMusic: "/api/media/" + song }), [letter, song]);
  assert.deepEqual(guard.mediaNamesIn({ ytMusic: "https://youtu.be/abcdefghijk" }), []);
});

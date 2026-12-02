// Phase 6 data-integrity tests: ownership under concurrency, atomic saves, legacy compatibility.
//   SQL: migration 007 on embedded Postgres.
//   app: the production build (`npm run build` first) on the JSON store, and on Supabase staging when its
//        credentials are in the environment (node --env-file=.env.staging.local) and 007 is applied there.
// Synthetic data only (ids "mus_int_*").
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import net from "node:net";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const built = existsSync(path.join(ROOT, ".next", "BUILD_ID"));
const sha = t => createHash("sha256").update(t.trim()).digest("hex");
let ipN = 0;
const ip = () => `10.8.${(ipN >> 8) & 255}.${ipN++ & 255}`;

function draft(id, extra = {}) {
  return {
    v: 2, id, tier: "2d", slug: "", him: "A", her: "B", start: "", letter: "", creatorRole: "him", giftMode: false,
    look: { skinHim: 0, skinHer: 0, hairHim: 0, hairHer: 0, dress: 0, suit: 0 },
    frames: Array.from({ length: 12 }, () => ({ title: "", date: "", desc: "", mediaType: null, mediaUrl: "" })),
    sculpt: Array.from({ length: 3 }, () => ({ title: "", sub: "", desc: "" })),
    ...extra,
  };
}

/* ================= SQL: migration 007 ================= */

async function sqlDb() {
  const db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role;");
  for (const f of ["schema.sql", "migrations/003_payment_attempts.sql", "migrations/004_confirm_attach_race.sql", "migrations/005_media.sql",
    "migrations/006_security.sql", "migrations/007_atomic_save.sql"]) {
    await db.exec(readFileSync(path.join(ROOT, "supabase", f), "utf8"));
  }
  return db;
}
const save = (db, id, token, extra = {}, live = false) => db.query(
  "select * from public.save_museum($1, $2::jsonb, $3, null, null, 3, $4)", [id, JSON.stringify(draft(id, extra)), sha(token), live]).then(r => r.rows[0]);

test("007: the first save creates; a different token can never overwrite it", async () => {
  const db = await sqlDb();
  const first = await save(db, "mus_int_a", "tok-one-123");
  assert.equal(first.created, true);
  await assert.rejects(save(db, "mus_int_a", "tok-two-456", { letter: "hijack" }), /not_owner/);
  const row = (await db.query("select edit_token_hash, draft->>'letter' l from public.museums where id = 'mus_int_a'")).rows[0];
  assert.equal(row.edit_token_hash, sha("tok-one-123"), "owner unchanged");
  assert.equal(row.l, "", "content unchanged");
  const again = await save(db, "mus_int_a", "tok-one-123", { letter: "owner edit" });
  assert.equal(again.created, false);
});

test("007: a published museum's link cannot move, and a live edit updates draft and gift in one step", async () => {
  const db = await sqlDb();
  await save(db, "mus_int_p", "tok-pub-123", { slug: "int-pub" });
  await db.query("insert into public.qpay_invoices (id, museum_id, provider_invoice_id, tier, amount_mnt) values ('inv_p', 'mus_int_p', 'pi_p', '2d', 9900)");
  await db.query("select * from public.confirm_payment('pi_p', 'ch_p', 9900, 30, null)");
  await assert.rejects(save(db, "mus_int_p", "tok-pub-123", { slug: "int-other" }), /slug_locked/);
  const r = await save(db, "mus_int_p", "tok-pub-123", { slug: "int-pub", letter: "after payment" }, true);
  assert.equal(r.live, true);
  const pub = (await db.query("select config->>'letter' l, config->>'giftMode' g from public.published_museums where slug = 'int-pub'")).rows[0];
  assert.deepEqual(pub, { l: "after payment", g: "true" });
  // a tier change after payment does not go live
  const t = await save(db, "mus_int_p", "tok-pub-123", { slug: "int-pub", tier: "3d", letter: "3d" }, true);
  assert.equal(t.live, false);
  assert.equal((await db.query("select config->>'letter' l from public.published_museums where slug = 'int-pub'")).rows[0].l, "after payment");
});

test("007: a recent unpaid draft keeps its link; a stale one gives it up inside the same save", async () => {
  const db = await sqlDb();
  await save(db, "mus_int_h1", "tok-h1-123", { slug: "int-held" });
  await assert.rejects(save(db, "mus_int_h2", "tok-h2-123", { slug: "int-held" }), /slug_taken/);
  await db.exec("set lamour.migrating = 'on'; update public.museums set updated_at = now() - interval '4 days' where id = 'mus_int_h1'; reset lamour.migrating;");
  assert.equal((await save(db, "mus_int_h2", "tok-h2-123", { slug: "int-held" })).created, true);
  assert.equal((await db.query("select slug from public.museums where id = 'mus_int_h1'")).rows[0].slug, null);
});

test("007: anon and authenticated cannot call save_museum", async () => {
  const db = await sqlDb();
  for (const role of ["anon", "authenticated"]) {
    await assert.rejects(db.exec(`set role ${role}; select public.save_museum('x', '{}'::jsonb, '${sha("t")}', null, null, 3, false);`), /permission denied/);
    await db.exec("reset role;");
  }
});

/* ================= the app ================= */

const freePort = () => new Promise(r => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
async function startApp(env) {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, "node_modules/next/dist/bin/next"), "start", "-p", String(port)], {
    cwd: ROOT, env: { ...process.env, NODE_ENV: "production", NEXT_PUBLIC_APP_URL: `http://localhost:${port}`, MEDIA_STORAGE: "local",
      MEDIA_SIGNING_SECRET: "integrity-tests-" + randomUUID(), ADMIN_KEY: "integrity-admin-" + randomUUID(), ...env }, stdio: "ignore",
  });
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(`${base}/robots.txt`)).ok) return { base, stop: () => child.kill() }; } catch { /* starting */ }
    await new Promise(r => setTimeout(r, 250));
  }
  child.kill();
  throw new Error("app did not start");
}

async function stagingEnv() {
  const E = process.env, url = E.STAGING_SUPABASE_URL, key = E.STAGING_SUPABASE_SECRET_KEY || E.STAGING_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || key.startsWith("YOUR_")) return { skip: "staging credentials not set" };
  const { createClient } = await import("@supabase/supabase-js");
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const probe = await sb.rpc("save_museum", { p_id: "__probe__", p_draft: {}, p_token_hash: "0".repeat(64), p_phone: null, p_email: null, p_hold_days: 3, p_live: false });
  if (probe.error && /Could not find the function|does not exist/.test(probe.error.message)) return { skip: "migration 007 not applied on staging" };
  return {
    env: { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, LAMOUR_STORAGE: "" },
    cleanup: async () => {
      await sb.from("published_museums").delete().like("museum_id", "mus_int_%");
      await sb.from("qpay_invoices").delete().like("museum_id", "mus_int_%");
      await sb.from("museums").delete().like("id", "mus_int_%");
    },
  };
}

async function appScenario(t, { env, cleanup }) {
  const dir = mkdtempSync(path.join(tmpdir(), "lamour-int-"));
  const app = await startApp({ LAMOUR_DATA_DIR: dir, ...env });
  const post = (d, token) => fetch(app.base + "/api/museum", { method: "POST", headers: { "content-type": "application/json", origin: app.base, "x-real-ip": ip() }, body: JSON.stringify({ draft: d, editToken: token }) })
    .then(async r => ({ status: r.status, body: await r.json().catch(() => ({})) }));
  const open = (id, token) => fetch(`${app.base}/api/museum?id=${id}`, { headers: { "x-edit-token": token, "x-real-ip": ip() } }).then(r => r.status);
  try {
    await t.test("12 people creating the same new museum at once: exactly one owns it, nobody else can overwrite it", async () => {
      const id = `mus_int_${randomUUID().slice(0, 8)}`;
      const tokens = Array.from({ length: 12 }, (_, i) => `RACE${i}${randomUUID().replace(/-/g, "").slice(0, 20)}`);
      const res = await Promise.all(tokens.map((tok, i) => post(draft(id, { letter: `writer ${i}` }), tok)));
      const winners = tokens.filter((_, i) => res[i].status === 200);
      assert.equal(winners.length, 1, `statuses: ${res.map(r => r.status).join(",")}`);
      assert.ok(res.every(r => [200, 403].includes(r.status)), "losers are refused, not failed");
      assert.equal(await open(id, winners[0]), 200, "the winner owns it");
      for (const tok of tokens.filter(x => x !== winners[0])) assert.equal(await open(id, tok), 404);
    });

    await t.test("an old 10-character edit token keeps working", async () => {
      const id = `mus_int_${randomUUID().slice(0, 8)}`, old = "ABCDEFGHJK";
      assert.equal((await post(draft(id), old)).status, 200);
      assert.equal(await open(id, old), 200);
      assert.equal((await post(draft(id, { letter: "edited" }), old)).status, 200);
    });

    await t.test("a wrong token changes nothing", async () => {
      const id = `mus_int_${randomUUID().slice(0, 8)}`, tok = "OWNER" + randomUUID().slice(0, 21);
      assert.equal((await post(draft(id, { letter: "mine" }), tok)).status, 200);
      assert.equal((await post(draft(id, { letter: "hijack" }), "WRONG" + randomUUID().slice(0, 21))).status, 403);
      const r = await fetch(`${app.base}/api/museum?id=${id}`, { headers: { "x-edit-token": tok, "x-real-ip": ip() } }).then(r => r.json());
      assert.equal(r.draft.letter, "mine");
    });
    if (!env.NEXT_PUBLIC_SUPABASE_URL) {
      await t.test("a paid museum cannot be paid for again at the same tier (no double charge); an upgrade still can", async () => {
        const id = `mus_int_${randomUUID().slice(0, 8)}`, slug = `int-paid-${id.slice(-8)}`, tok = "PAID" + randomUUID().replace(/-/g, "").slice(0, 22);
        assert.equal((await post(draft(id, { slug }), tok)).status, 200);
        const file = path.join(dir, ".lamour-data", "db.json");
        const st = JSON.parse(readFileSync(file, "utf8")), now = new Date().toISOString();
        st.invoices[`inv_${id}`] = { id: `inv_${id}`, museum_id: id, provider_invoice_id: `pi_${id}`, provider_payment_id: `ch_${id}`, tier: "2d", amount_mnt: 9900, state: "paid", paid_at: now, created_at: now };
        st.published[slug] = { slug, museum_id: id, invoice_id: `inv_${id}`, tier: "2d", payment_state: "paid", config: { ...st.museums[id].draft, giftMode: true }, published_at: now };
        writeFileSync(file, JSON.stringify(st));
        const invoice = () => fetch(app.base + "/api/qpay", { method: "POST", headers: { "content-type": "application/json", origin: app.base, "x-real-ip": ip() }, body: JSON.stringify({ action: "create_invoice", museumId: id, editToken: tok }) });
        const again = await invoice();
        assert.equal(again.status, 409);
        assert.equal(Object.values(JSON.parse(readFileSync(file, "utf8")).invoices).filter(i => i.museum_id === id).length, 1, "no new invoice");
        // the store change made outside the app was seen at once (the JSON cache checks the file version)
        assert.equal((await post(draft(id, { slug, tier: "3d" }), tok)).status, 200);
        assert.notEqual((await invoice()).status, 409, "an upgrade to another tier is a new purchase");
      });
    }
  } finally {
    app.stop();
    await cleanup?.();
    rmSync(dir, { recursive: true, force: true });
  }
}

test("app: JSON store", { skip: !built && "run npm run build first" }, t => appScenario(t, { env: { LAMOUR_STORAGE: "json", NEXT_PUBLIC_SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "" } }));

test("app: Supabase staging", { skip: !built && "run npm run build first" }, async t => {
  const s = await stagingEnv();
  if (s.skip) return t.skip(s.skip);
  await appScenario(t, s);
});


test("storage outage during an upload: a clear error, no orphaned record, quota not used; works again after", { skip: !built && "run npm run build first" }, async () => {
  const { startMockS3 } = await import("./helpers/mock-s3.mjs");
  const s3 = await startMockS3();
  const dir = mkdtempSync(path.join(tmpdir(), "lamour-int-"));
  const app = await startApp({ LAMOUR_DATA_DIR: dir, LAMOUR_STORAGE: "json", NEXT_PUBLIC_SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "",
    MEDIA_STORAGE: "", R2_ENDPOINT: s3.url, R2_BUCKET_NAME: s3.bucket, R2_ACCESS_KEY_ID: "test", R2_SECRET_ACCESS_KEY: "test", R2_ACCOUNT_ID: "" });
  try {
    const id = `mus_int_${randomUUID().slice(0, 8)}`, tok = "OUTAGE" + randomUUID().replace(/-/g, "").slice(0, 20);
    const ok = await fetch(app.base + "/api/museum", { method: "POST", headers: { "content-type": "application/json", origin: app.base, "x-real-ip": ip() }, body: JSON.stringify({ draft: draft(id), editToken: tok }) });
    assert.equal(ok.status, 200);
    const png = Buffer.concat([Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"), Buffer.from([0, 0, 0, 32, 0, 0, 0, 24]), Buffer.alloc(500)]);
    const upload = () => fetch(app.base + "/api/upload", { method: "POST", body: png, headers: { "content-type": "image/png", origin: app.base, "x-museum-id": id, "x-edit-token": tok, "x-real-ip": ip() } });
    const media = () => Object.values(JSON.parse(readFileSync(path.join(dir, ".lamour-data", "db.json"), "utf8")).media || {}).filter(m => m.museum_id === id);
    s3.failPuts = true;
    const down = await upload();
    assert.equal(down.status, 500);
    assert.doesNotMatch(JSON.stringify(await down.json()), /503|r2|cloudflare|stack/i, "no internals in the answer");
    assert.equal(media().length, 0, "the reserved record was released");
    s3.failPuts = false;
    assert.equal((await upload()).status, 200);
    assert.equal(media().length, 1);
  } finally {
    app.stop();
    await s3.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("database unreachable: safe fixed answers, no internals, health reports it", { skip: !built && "run npm run build first" }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "lamour-int-"));
  // a closed local port stands in for a Supabase outage
  const app = await startApp({ LAMOUR_DATA_DIR: dir, LAMOUR_STORAGE: "", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:9", SUPABASE_SERVICE_ROLE_KEY: "sb_secret_outage_test_only" });
  try {
    const leaks = /127\.0\.0\.1|fetch failed|ECONNREFUSED|supabase|postgrest|stack|sb_secret/i;
    const gift = await fetch(`${app.base}/api/museum?slug=some-gift`, { headers: { "x-real-ip": ip() } });
    assert.equal(gift.status, 500);
    assert.doesNotMatch(await gift.text(), leaks);
    const save = await fetch(app.base + "/api/museum", { method: "POST", headers: { "content-type": "application/json", origin: app.base, "x-real-ip": ip() }, body: JSON.stringify({ draft: draft(`mus_int_${randomUUID().slice(0, 8)}`), editToken: "OUTAGE-TOKEN-123456" }) });
    assert.equal(save.status, 500);
    assert.doesNotMatch(await save.text(), leaks);
    const health = await fetch(app.base + "/api/health");
    assert.equal(health.status, 503);
    assert.deepEqual(await health.json(), { ok: false });
  } finally {
    app.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("database that hangs (accepts, never answers): a save ends with a safe error instead of waiting forever", { skip: !built && "run npm run build first" }, async () => {
  const sockets = [];
  const hang = net.createServer(s => sockets.push(s)).listen(0);
  await new Promise(r => hang.once("listening", r));
  const dir = mkdtempSync(path.join(tmpdir(), "lamour-int-"));
  const app = await startApp({ LAMOUR_DATA_DIR: dir, LAMOUR_STORAGE: "", NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${hang.address().port}`, SUPABASE_SERVICE_ROLE_KEY: "sb_secret_hang_test_only" });
  try {
    const t0 = Date.now();
    const save = await fetch(app.base + "/api/museum", { method: "POST", headers: { "content-type": "application/json", origin: app.base, "x-real-ip": ip() },
      body: JSON.stringify({ draft: draft(`mus_int_${randomUUID().slice(0, 8)}`), editToken: "HANG-TOKEN-1234567" }), signal: AbortSignal.timeout(60_000) });
    const took = Date.now() - t0;
    assert.ok([500, 503].includes(save.status), `status ${save.status}`);
    assert.doesNotMatch(await save.text(), /timeout|abort|127\.0\.0\.1|sb_secret/i);
    assert.ok(took < 30_000, `took ${took} ms`);
  } finally {
    app.stop();
    sockets.forEach(s => s.destroy());
    hang.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

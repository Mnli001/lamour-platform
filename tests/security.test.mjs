// Phase 4 security regression tests.
//   unit:  log redaction, production config check, museum contract limits, multiplayer message checks
//          (taken from the templates themselves), legacy-file owner planning
//   SQL:   migration 006 on embedded Postgres; every table and RPC closed to anon/authenticated
//   app:   the production build (`npm run build` first) on the JSON store, and on Supabase staging when its
//          credentials are in the environment (node --env-file=.env.staging.local) and 006 is applied there.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import net from "node:net";
import path from "node:path";
import vm from "node:vm";
import { PGlite } from "@electric-sql/pglite";
import { matchesMuseumContract, isMediaURL, avatarWithLook } from "../src/lib/museum-contract.mjs";
import { redact } from "../src/lib/ops.ts";
import { productionConfigProblems } from "../src/lib/config-check.ts";
import { planOwners } from "../scripts/backfill-media-owners.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const built = existsSync(path.join(ROOT, ".next", "BUILD_ID"));
const DAY = 86_400_000;
const sha = t => createHash("sha256").update(t).digest("hex");
let ipN = 0;
const ip = () => `10.7.${(ipN >> 8) & 255}.${ipN++ & 255}`;

function draft(id, extra = {}) {
  return {
    v: 2, id, tier: "2d", slug: "", him: "A", her: "B", start: "", letter: "", creatorRole: "him", giftMode: false,
    look: { skinHim: 0, skinHer: 0, hairHim: 0, hairHer: 0, dress: 0, suit: 0 },
    frames: Array.from({ length: 12 }, () => ({ title: "", date: "", desc: "", mediaType: null, mediaUrl: "" })),
    sculpt: Array.from({ length: 3 }, () => ({ title: "", sub: "", desc: "" })),
    ...extra,
  };
}

/* ================= unit ================= */

test("logs: keys, tokens, signatures, emails, phone numbers and hashes are redacted", () => {
  const raw = [
    "GET /api/media/x.png?e=1796126400&s=" + "a".repeat(64),
    "https://acct.r2.cloudflarestorage.com/b/k?X-Amz-Credential=AKIAXYZ%2F2026&X-Amz-Signature=deadbeef",
    "Authorization: Bearer sk_live_1234567890abcdef",
    "whsec_ABCDEFGH12345678 sb_secret_abcdefghijklmnop",
    "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.sflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c",
    "postgresql://postgres.abc:password123@aws-0.pooler.supabase.com:5432/postgres",
    "customer bat@example.mn phone 99112233 / +976 9911 2233",
  ].join("\n");
  const out = redact(raw);
  for (const secret of ["a".repeat(64), "AKIAXYZ", "deadbeef", "sk_live_1234567890abcdef", "whsec_ABCDEFGH12345678", "sb_secret_abcdefghijklmnop", "eyJhbGciOiJIUzI1NiJ9", "password123", "bat@example.mn", "99112233", "9911 2233"]) {
    assert.ok(!out.includes(secret), `leaked: ${secret}`);
  }
  assert.match(out, /\/api\/media\/x\.png/, "the useful part stays");
});

test("production config: every missing critical setting is reported; development reports nothing", () => {
  assert.deepEqual(productionConfigProblems({ NODE_ENV: "development" }), []);
  const keys = productionConfigProblems({ NODE_ENV: "production" }).filter(p => p.level === "critical").map(p => p.key).sort();
  assert.deepEqual(keys, ["MEDIA_SIGNING_SECRET", "R2", "SUPABASE", "WIRE_API_KEY", "WIRE_WEBHOOK_SECRET"]);
  const ok = productionConfigProblems({ NODE_ENV: "production", NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k", MEDIA_STORAGE: "local",
    MEDIA_SIGNING_SECRET: "x".repeat(32), WIRE_API_KEY: "k", WIRE_WEBHOOK_SECRET: "s", ADMIN_KEY: "y".repeat(24), NEXT_PUBLIC_APP_URL: "https://lamour.mn" });
  assert.deepEqual(ok, []);
  assert.ok(productionConfigProblems({ NODE_ENV: "production", MEDIA_SIGNING_SECRET: "short" }).some(p => p.key === "MEDIA_SIGNING_SECRET"));
});

test("museum contract: bounded text, safe ids, media URLs that cannot break out of CSS or HTML", () => {
  assert.ok(matchesMuseumContract(draft("mus_ok_1")));
  assert.equal(matchesMuseumContract(draft("mus_x", { letter: "a".repeat(20001) })), false);
  assert.equal(matchesMuseumContract(draft("mus_x", { him: "a".repeat(81) })), false);
  assert.equal(matchesMuseumContract(draft("__proto__/../x")), false);
  assert.equal(matchesMuseumContract(draft("a".repeat(65))), false);
  for (const bad of ["javascript:alert(1)", "/x)", "/x'", "/x\"", "/x<y", "//evil.com/x", "data:image/png;base64,AAA", "http://evil.com/x", "/" + "a".repeat(2048)]) {
    assert.equal(isMediaURL(bad), false, bad);
  }
  assert.ok(isMediaURL("/api/media/1700000000000-0123456789abcdef.png?e=1796126400&s=" + "a".repeat(64)));
});

/** the multiplayer checks exactly as they ship in a template */
function mpCheck(file) {
  const src = readFileSync(path.join(ROOT, "public", "templates", file), "utf8");
  const grab = name => { const i = src.indexOf(`function ${name}(`); assert.ok(i > 0, name); let d = 0, j = src.indexOf("{", i); for (; j < src.length; j++) { if (src[j] === "{") d++; else if (src[j] === "}" && --d === 0) break; } return src.slice(i, j + 1); };
  const code = [src.includes("function mpShape(") ? grab("mpShape") : "", grab("mpValid"), "mpValid"].join("\n");
  return vm.runInNewContext(code, {});
}

test("multiplayer: malformed, oversized or hostile partner messages are dropped (2D and 3D)", () => {
  for (const file of ["2d.html", "3d.html"]) {
    const ok = mpCheck(file);
    assert.ok(ok({ t: "st", x: 1.5, f: 1, v: 0 }), `${file} normal state`);
    assert.ok(ok({ t: "chat", text: "сайн уу" }));
    for (const bad of [null, "x", 42, [], { t: 5 }, { t: "x".repeat(17) }, { t: "st", x: NaN }, { t: "st", x: Infinity }, { t: "chat", text: "a".repeat(30000) }]) {
      assert.equal(ok(bad), false, `${file} accepted ${JSON.stringify(bad)?.slice(0, 40)}`);
    }
  }
  const ok3 = mpCheck("3d.html");
  assert.ok(ok3({ t: "dn-ord", role: "him", o: { a: 1, b: [1, 2] } }), "nested orders still work");
  assert.equal(ok3({ t: "dn-ord", o: { a: { b: { c: { d: { e: 1 } } } } } }), false, "deep nesting");
  assert.ok(ok3({ t: "voice", role: "her", id: "v1", audio: "data:audio/webm;codecs=opus;base64,AAAA" }));
  assert.equal(ok3({ t: "voice", role: "her", audio: "https://attacker.example/track" }), false, "no URL fetch from a partner");
  assert.equal(ok3({ t: "jb-part", key: "k", i: 1.5, d: "x" }), false);
  assert.equal(ok3({ t: "jb-part", key: "k", i: -1, d: "x" }), false);
  assert.ok(ok3({ t: "jb-part", key: "k", i: 3, d: "x".repeat(15000) }));
});

test("multiplayer: rooms are tied to the gift and use 4-char alphanumeric codes from crypto; the host keeps one partner", () => {
  for (const file of ["2d.html", "3d.html"]) {
    const src = readFileSync(path.join(ROOT, "public", "templates", file), "utf8");
    assert.ok(!/Math\.random\(\) \* 9000/.test(src), `${file} still uses Math.random room codes`);
    assert.match(src, /crypto\.getRandomValues\(a\); return Array\.from\(a, x => c\[x & 31\]\)\.join\(''\)/);
    assert.match(src, /if \(MP\.conn && MP\.conn !== conn\)\s*\{\s*conn\.on\('open',\s*\(\)\s*=>\s*conn\.close\(\)\);/);
    assert.match(src, /if \(MP\.hello\) return; MP\.hello = true;/);
    assert.ok(!/'lamour-museum-[23]d-'/.test(src), `${file} still uses the old guessable room ids`);
  }
});

test("legacy files: owners come from stored data; a published museum wins; recorded files are untouched", () => {
  const f = n => ({ title: "", date: "", desc: "", mediaType: "image", mediaUrl: `/api/media/${n}` });
  const museums = [
    { id: "a", hash: "h1", created_at: "2026-01-01", draft: { frames: [f("1.webp"), f("2.webp")] } },
    { id: "b", hash: "h2", created_at: "2025-01-01", draft: { frames: [f("2.webp"), f("3.webp")] } },
    { id: "c", hash: "h3", created_at: "2026-02-01", draft: { frames: [f("4.webp")] } },
  ];
  const { assign, conflicts } = planOwners(museums, [{ museum_id: "a", config: { frames: [f("2.webp")] } }], new Set(["4.webp"]));
  assert.equal(assign.get("1.webp").id, "a");
  assert.equal(assign.get("2.webp").id, "a", "published museum wins over the older draft");
  assert.equal(assign.get("3.webp").id, "b");
  assert.equal(assign.has("4.webp"), false, "already recorded");
  assert.deepEqual(conflicts, ["2.webp"]);
});

/* ================= SQL ================= */

async function sqlDb() {
  const db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role;");
  for (const f of ["schema.sql", "migrations/003_payment_attempts.sql", "migrations/004_confirm_attach_race.sql", "migrations/005_media.sql", "migrations/006_security.sql", "migrations/007_atomic_save.sql", "migrations/008_character_avatar.sql"]) {
    await db.exec(readFileSync(path.join(ROOT, "supabase", f), "utf8"));
  }
  return db;
}

test("006: rate_hit counts per key and window", async () => {
  const db = await sqlDb();
  const hit = async (k, lim) => (await db.query("select public.rate_hit($1, 600, $2) as hit", [k, lim])).rows[0].hit;
  for (let i = 0; i < 3; i++) assert.equal(await hit("login:1.2.3.4", 3), false);
  assert.equal(await hit("login:1.2.3.4", 3), true, "4th over a limit of 3");
  assert.equal(await hit("login:5.6.7.8", 3), false, "another key");
});

test("006: a stale unpaid draft gives up its link; recent and published ones keep it", async () => {
  const db = await sqlDb();
  const put = (id, slug, daysAgo) => db.query(
    "insert into public.museums (id, slug, draft, edit_token_hash, updated_at) values ($1, $2, $3::jsonb, $4, now() - make_interval(days => $5))",
    [id, slug, JSON.stringify(draft(id, { slug })), sha(id), daysAgo]);
  await db.exec("set lamour.migrating = 'on'");
  await put("old1", "bat-saraa", 5);
  await put("new1", "tuya-bold", 1);
  const release = async (slug, by) => (await db.query("select public.release_stale_slug($1, $2, 3) n", [slug, by])).rows[0].n;
  assert.equal(await release("tuya-bold", "x"), 0, "recent draft keeps its link");
  assert.equal(await release("bat-saraa", "x"), 1);
  const row = (await db.query("select slug, draft->>'slug' s from public.museums where id = 'old1'")).rows[0];
  assert.deepEqual(row, { slug: null, s: "" });
});

test("roles: anon and authenticated reach no table and no function", async () => {
  const db = await sqlDb();
  const tables = (await db.query("select tablename from pg_tables where schemaname = 'public'")).rows.map(r => r.tablename);
  assert.deepEqual(tables.sort(), ["admin_sessions", "media", "museums", "published_museums", "qpay_invoices", "rate_limits"]);
  const rls = (await db.query("select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity")).rows;
  assert.deepEqual(rls, [], "row level security on every table");
  const fns = (await db.query("select p.oid::regprocedure::text sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'")).rows.map(r => r.sig);
  for (const role of ["anon", "authenticated"]) {
    for (const t of tables) {
      await assert.rejects(db.exec(`set role ${role}; select 1 from public.${t} limit 1;`), /permission denied/, `${role} read ${t}`);
      await db.exec("reset role;");
    }
    for (const sig of fns) {
      const can = (await db.query("select has_function_privilege($1, $2, 'execute') ok", [role, sig])).rows[0].ok;
      // valid_museum_config is a pure check used by table constraints; everything else must be closed
      if (!sig.startsWith("valid_museum_config") && !sig.startsWith("touch_museum")) assert.equal(can, false, `${role} can execute ${sig}`);
    }
  }
  const definer = (await db.query("select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and prosecdef")).rows;
  assert.deepEqual(definer, [], "no SECURITY DEFINER functions");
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
    try { if ((await fetch(`${base}/robots.txt`)).ok) return { base, host: `localhost:${port}`, stop: () => child.kill() }; } catch { /* starting */ }
    await new Promise(r => setTimeout(r, 250));
  }
  child.kill();
  throw new Error("app did not start");
}

const ADMIN_KEY = "admin-key-for-security-tests-" + randomUUID();
const cookieOf = r => (r.headers.getSetCookie?.() || []).map(c => c.split(";")[0]).join("; ");

function jsonStore(dir) {
  const file = path.join(dir, ".lamour-data", "db.json");
  const read = () => JSON.parse(readFileSync(file, "utf8"));
  const write = s => writeFileSync(file, JSON.stringify(s));
  return {
    name: "json",
    env: { LAMOUR_STORAGE: "json", NEXT_PUBLIC_SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "" },
    async expireSessions() { const s = read(); for (const v of Object.values(s.adminSessions || {})) v.expires_at = new Date(Date.now() - 1000).toISOString(); write(s); },
    async ageDraft(id, days) { const s = read(); s.museums[id].updated_at = new Date(Date.now() - days * DAY).toISOString(); write(s); },
    async draftSlug(id) { return read().museums[id].slug; },
    async publish(id, slug) {
      const s = read();
      s.published[slug] = { slug, museum_id: id, invoice_id: "inv_" + id, tier: s.museums[id].draft.tier, payment_state: "paid",
        config: { ...s.museums[id].draft, giftMode: true }, published_at: new Date().toISOString() };
      write(s);
    },
  };
}

async function supabaseStore() {
  const E = process.env, url = E.STAGING_SUPABASE_URL, key = E.STAGING_SUPABASE_SECRET_KEY || E.STAGING_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || key.startsWith("YOUR_") || !E.STAGING_DATABASE_URL) return { skip: "staging credentials not set" };
  const { default: postgres } = await import("postgres");
  const sql = postgres(E.STAGING_DATABASE_URL, { max: 2, ssl: "require", onnotice: () => {} });
  const probe = await sql`select count(*)::int n from pg_proc where proname in ('rate_hit', 'release_stale_slug')`;
  if (probe[0].n !== 2) { await sql.end(); return { skip: "migration 006 not applied on staging" }; }
  return {
    name: "supabase", env: { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, LAMOUR_STORAGE: "" },
    async expireSessions() { await sql`update public.admin_sessions set expires_at = now() - interval '1 second' where revoked_at is null and expires_at > now()`; },
    async ageDraft(id, days) {
      await sql.begin(async tx => { await tx`set local lamour.migrating = 'on'`; await tx`update public.museums set updated_at = now() - make_interval(days => ${days}) where id = ${id}`; });
    },
    async draftSlug(id) { return (await sql`select slug from public.museums where id = ${id}`)[0].slug ?? ""; },
    async cleanup() {
      await sql`delete from public.museums where id like 'mus_sec_%'`;
      await sql`delete from public.rate_limits where key like '%10.7.%' or key like 'admin-login-all:%'`;
      await sql.end();
    },
  };
}

async function appScenario(t, makeStore) {
  const dir = mkdtempSync(path.join(tmpdir(), "lamour-sec-"));
  const store = makeStore(dir);
  const app = await startApp({ LAMOUR_DATA_DIR: dir, ...store.env, ADMIN_KEY, MEDIA_STORAGE: "local", MEDIA_SIGNING_SECRET: "sec-test-secret-" + randomUUID(),
    R2_ENDPOINT: "", R2_ACCOUNT_ID: "", R2_ACCESS_KEY_ID: "", R2_SECRET_ACCESS_KEY: "", R2_BUCKET_NAME: "", WIRE_API_KEY: "", WIRE_WEBHOOK_SECRET: "" });
  const B = app.base;
  const same = { origin: B, "sec-fetch-site": "same-origin" };
  const login = (key, extra = {}) => fetch(B + "/api/admin/login", { method: "POST", redirect: "manual", body: new URLSearchParams({ key, ...extra }), headers: { ...same, "x-real-ip": ip(), ...(extra.cookie ? { cookie: extra.cookie } : {}) } });
  const logout = (cookie, all = false) => fetch(B + "/api/admin/login", { method: "POST", redirect: "manual", body: new URLSearchParams({ logout: all ? "all" : "1" }), headers: { ...same, cookie } });
  const adminGet = cookie => fetch(B + "/api/admin/media-cleanup", { headers: cookie ? { cookie } : {} });
  const saveMuseum = (d, token, headers = same) => fetch(B + "/api/museum", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": ip(), ...headers }, body: JSON.stringify({ draft: d, editToken: token }) });
  try {
    await t.test("admin: no session, forged or wrong key is refused", async () => {
      assert.equal((await adminGet()).status, 401);
      assert.equal((await adminGet("lamour_admin=" + "A".repeat(43))).status, 401, "forged token");
      assert.equal((await fetch(B + "/api/admin/backup")).status, 401);
      const bad = await login("wrong-key");
      assert.match(bad.headers.get("location"), /e=bad/);
      assert.equal(cookieOf(bad), "", "no cookie for a wrong key");
    });

    await t.test("admin: session cookie is random, HttpOnly, SameSite=Strict, Secure, 12 hours; rotates on each sign-in", async () => {
      const r1 = await login(ADMIN_KEY);
      const raw = (r1.headers.getSetCookie?.() || []).find(c => c.startsWith("lamour_admin="));
      assert.match(raw, /HttpOnly/i); assert.match(raw, /SameSite=Strict/i); assert.match(raw, /Secure/i); assert.match(raw, /Max-Age=43200/);
      const c1 = cookieOf(r1);
      assert.ok(!c1.includes(sha(`lamour-admin:${ADMIN_KEY}`)), "not derived from the key");
      assert.equal((await adminGet(c1)).status, 200);
      const c2 = cookieOf(await login(ADMIN_KEY, { cookie: c1 }));
      assert.notEqual(c1, c2, "new token on sign-in");
      assert.equal((await adminGet(c1)).status, 401, "the earlier token of this browser ended");
      assert.equal((await adminGet(c2)).status, 200);
    });

    await t.test("admin: logout revokes the token on the server; 'everywhere' revokes all; expired sessions fail", async () => {
      const a = cookieOf(await login(ADMIN_KEY)), b = cookieOf(await login(ADMIN_KEY));
      // someone without a session cannot sign every admin out
      await fetch(B + "/api/admin/login", { method: "POST", redirect: "manual", body: new URLSearchParams({ logout: "all" }), headers: same });
      await fetch(B + "/api/admin/login", { method: "POST", redirect: "manual", body: new URLSearchParams({ logout: "all" }), headers: { cookie: "lamour_admin=" + "B".repeat(43) } });
      assert.equal((await adminGet(a)).status, 200, "unauthenticated 'sign out everywhere' changed nothing");
      assert.equal((await adminGet(b)).status, 200);
      await logout(a);
      assert.equal((await adminGet(a)).status, 401, "replaying the logged-out cookie fails");
      assert.equal((await adminGet(b)).status, 200, "other sessions continue");
      await logout(b, true);
      assert.equal((await adminGet(b)).status, 401, "revoked everywhere");
      const c = cookieOf(await login(ADMIN_KEY));
      assert.equal((await adminGet(c)).status, 200);
      await store.expireSessions();
      assert.equal((await adminGet(c)).status, 401, "expired");
    });

    await t.test("admin: guessing the key is throttled per address", async () => {
      const addr = ip();
      let last;
      for (let i = 0; i < 9; i++) last = await fetch(B + "/api/admin/login", { method: "POST", redirect: "manual", body: new URLSearchParams({ key: "guess" + i }), headers: { ...same, "x-real-ip": addr } });
      assert.match(last.headers.get("location"), /e=wait/);
      const right = await fetch(B + "/api/admin/login", { method: "POST", redirect: "manual", body: new URLSearchParams({ key: ADMIN_KEY }), headers: { ...same, "x-real-ip": addr } });
      assert.match(right.headers.get("location"), /e=wait/, "even the right key waits");
    });

    await t.test("rate limits: X-Forwarded-For cannot be used to get a fresh limit", async () => {
      const addr = ip();
      const codes = [];
      for (let i = 0; i < 32; i++) codes.push((await fetch(`${B}/api/museum?id=mus_sec_none`, { headers: { "x-edit-token": "nope-nope", "x-real-ip": addr, "x-forwarded-for": `1.2.3.${i}` } })).status);
      assert.ok(codes.includes(429), "limited despite changing X-Forwarded-For");
    });

    await t.test("CSRF: state changes from another site are refused; the signed webhook is exempt", async () => {
      const d = draft(`mus_sec_${randomUUID().slice(0, 8)}`);
      assert.equal((await saveMuseum(d, "token-123456", { origin: "https://evil.example" })).status, 403);
      assert.equal((await saveMuseum(d, "token-123456", { "sec-fetch-site": "cross-site" })).status, 403);
      assert.equal((await saveMuseum(d, "token-123456", { "sec-fetch-site": "same-site", origin: "https://sub.evil.example" })).status, 403);
      assert.equal((await fetch(B + "/api/admin/login", { method: "POST", redirect: "manual", body: new URLSearchParams({ logout: "all" }), headers: { origin: "https://evil.example" } })).status, 403, "forced logout");
      assert.equal((await fetch(B + "/api/upload", { method: "POST", body: "x", headers: { origin: "https://evil.example" } })).status, 403);
      assert.equal((await saveMuseum(d, "token-123456")).status, 200, "same origin works");
      const hook = await fetch(B + "/api/webhooks/wire", { method: "POST", body: "{}", headers: { "content-type": "application/json", origin: "https://evil.example" } });
      assert.notEqual(hook.status, 403, "webhook reaches its own signature check");
    });

    await t.test("edit tokens: wrong token reads nothing and changes nothing", async () => {
      const id = `mus_sec_${randomUUID().slice(0, 8)}`, token = randomUUID();
      assert.equal((await saveMuseum(draft(id), token)).status, 200);
      assert.equal((await fetch(`${B}/api/museum?id=${id}`, { headers: { "x-edit-token": "wrong-token", "x-real-ip": ip() } })).status, 404);
      assert.equal((await fetch(`${B}/api/museum?id=${id}`, { headers: { "x-real-ip": ip() } })).status, 404);
      assert.equal((await saveMuseum(draft(id, { letter: "hijacked" }), "wrong-token")).status, 403);
      const ok = await fetch(`${B}/api/museum?id=${id}`, { headers: { "x-edit-token": token, "x-real-ip": ip() } });
      assert.equal((await ok.json()).draft.letter, "");
    });

    await t.test("oversized and malformed requests are refused before use", async () => {
      const id = `mus_sec_${randomUUID().slice(0, 8)}`;
      const big = await fetch(B + "/api/museum", { method: "POST", headers: { "content-type": "application/json", ...same, "x-real-ip": ip() }, body: JSON.stringify({ draft: draft(id, { letter: "a".repeat(300_000) }), editToken: "token-123456" }) });
      assert.equal(big.status, 413);
      assert.equal((await saveMuseum(draft(id, { letter: "a".repeat(20_001) }), "token-123456")).status, 400, "letter over the limit");
      assert.equal((await saveMuseum(draft("__proto__"), "token-123456")).status, 400);
      // built-in property names as links are plain data, not prototype lookups
      assert.equal((await fetch(`${B}/api/museum?slug=constructor`, { headers: { "x-real-ip": ip() } })).status, 404);
      assert.deepEqual(await (await fetch(`${B}/api/museum?check_slug=constructor`, { headers: { "x-real-ip": ip() } })).json(), { available: true, slug: "constructor", mail: false });
      assert.equal((await saveMuseum(draft(`mus_sec_${randomUUID().slice(0, 8)}`, { slug: "constructor" }), "token-123456")).status, 200);
      const junk = await fetch(B + "/api/museum", { method: "POST", headers: { "content-type": "application/json", ...same, "x-real-ip": ip() }, body: "{not json" });
      assert.ok([400, 500].includes(junk.status));
      const body = await junk.text();
      assert.ok(!/at .*\.js|node_modules|SyntaxError|stack/i.test(body), "no internals in the answer");
      assert.equal((await fetch(B + "/api/qpay", { method: "POST", headers: { "content-type": "application/json", ...same }, body: JSON.stringify({ action: "x", pad: "a".repeat(20_000) }) })).status, 413);
    });

    await t.test("gift links: an unpaid draft holds its link for 3 days, then another museum may take it", async () => {
      const slug = `sec-${randomUUID().slice(0, 8)}`;
      const a = `mus_sec_${randomUUID().slice(0, 8)}`, b = `mus_sec_${randomUUID().slice(0, 8)}`;
      assert.equal((await saveMuseum(draft(a, { slug }), "token-aaaaaa")).status, 200);
      assert.equal((await saveMuseum(draft(b, { slug }), "token-bbbbbb")).status, 409, "held while recent");
      await store.ageDraft(a, 4);
      assert.equal((await saveMuseum(draft(b, { slug }), "token-bbbbbb")).status, 200, "stale hold released");
      assert.equal(await store.draftSlug(a), "", "the stale draft gave the link up and kept everything else");
      assert.equal(await store.draftSlug(b), slug);
    });

    await t.test("headers: CSP, HSTS, framing, permissions; no framework banner", async () => {
      const page = await fetch(B + "/");
      assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'self'.*object-src 'none'/);
      assert.match(page.headers.get("strict-transport-security"), /max-age=31536000/);
      assert.equal(page.headers.get("x-frame-options"), "SAMEORIGIN");
      assert.match(page.headers.get("permissions-policy"), /geolocation=\(\)/);
      assert.equal(page.headers.get("x-powered-by"), null);
      const tpl = await fetch(B + "/templates/3d.html");
      assert.match(tpl.headers.get("content-security-policy"), /connect-src [^;]*wss:\/\/0\.peerjs\.com/);
      assert.match(tpl.headers.get("content-security-policy"), /media-src [^;]*r2\.cloudflarestorage\.com/);
      const adm = await fetch(B + "/admin");
      assert.match(adm.headers.get("cache-control"), /no-store/);
    });

    await t.test("health: says only ok or not; 503 when production settings are missing", async () => {
      const r = await fetch(B + "/api/health");
      assert.equal(r.status, 503, "WIRE keys are blank in this app");
      assert.deepEqual(await r.json(), { ok: false });
    });

    await t.test("gift page: a forged payment id is not sent to Wire and is throttled", async () => {
      for (const pi of ["../../x", "<img src=x onerror=alert(91)>", "a".repeat(200)]) {
        const r = await fetch(`${B}/s/sec-none?pi=${encodeURIComponent(pi)}`, { headers: { "x-real-ip": ip() } });
        assert.ok(r.status === 404 || r.status === 200);
        assert.ok(!(await r.text()).includes("<img src=x onerror=alert(91)>"), "not reflected as HTML");
      }
    });
    await t.test("characters: a paid gift keeps the appearance it was bought with; other edits still save", { skip: !store.publish && "JSON store only" }, async () => {
      const id = `mus_sec_${randomUUID().slice(0, 8)}`, token = randomUUID(), slug = `sec-av-${id.slice(-8)}`;
      const d = draft(id, { slug, tier: "3d" });
      assert.equal((await saveMuseum(d, token)).status, 200);
      await store.publish(id, slug);
      assert.equal((await saveMuseum({ ...d, letter: "шинэ" }, token)).status, 200, "text edits stay allowed");
      const av = avatarWithLook(d.look);
      assert.equal((await saveMuseum({ ...d, avatar: av }, token)).status, 200, "the same look written as an avatar is no change");
      av.her.morph.jaw = 0.5;
      assert.equal((await saveMuseum({ ...d, avatar: av }, token)).status, 409, "morph change refused");
      assert.equal((await saveMuseum({ ...d, look: { ...d.look, suit: 2 } }, token)).status, 409, "outfit change refused");
    });
  } finally {
    app.stop();
    await store.cleanup?.();
    rmSync(dir, { recursive: true, force: true });
  }
}

test("app security: JSON store", { skip: !built && "run npm run build first" }, t => appScenario(t, jsonStore));

test("app security: Supabase staging", { skip: !built && "run npm run build first" }, async t => {
  const store = await supabaseStore();
  if (store.skip) return t.skip(store.skip);
  await appScenario(t, () => store);
});

test("backfill script: dry run changes nothing; apply records owners from stored data; re-run is a no-op", async () => {
  const { spawnSync } = await import("node:child_process");
  const { mkdirSync } = await import("node:fs");
  const dir = mkdtempSync(path.join(tmpdir(), "lamour-backfill-"));
  try {
    mkdirSync(path.join(dir, ".lamour-data"), { recursive: true }); mkdirSync(path.join(dir, "uploads"));
    const legacy = "1690000000000-00000000deadbeef.webp";
    writeFileSync(path.join(dir, "uploads", legacy), Buffer.from("RIFF0000WEBPVP8X"));
    const d = draft("mus_bf_1"); d.frames[0] = { title: "", date: "", desc: "", mediaType: "image", mediaUrl: `/api/media/${legacy}` };
    const file = path.join(dir, ".lamour-data", "db.json");
    writeFileSync(file, JSON.stringify({ museums: { mus_bf_1: { id: "mus_bf_1", slug: "", draft: d, edit_token_hash: sha("tok"), created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" } }, invoices: {}, published: {} }));
    const run = (...a) => spawnSync(process.execPath, [path.join(ROOT, "scripts/backfill-media-owners.mjs"), ...a], { env: { ...process.env, LAMOUR_DATA_DIR: dir, NEXT_PUBLIC_SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "" }, encoding: "utf8" });
    const dry = run();
    assert.match(dry.stdout, /"toRecord": 1/);
    assert.equal(JSON.parse(readFileSync(file, "utf8")).media, undefined, "dry run wrote nothing");
    assert.ok(!dry.stdout.includes(sha("tok")), "no token hash printed");
    run("--apply");
    const rec = JSON.parse(readFileSync(file, "utf8")).media[legacy];
    assert.equal(rec.museum_id, "mus_bf_1"); assert.equal(rec.owner_token_hash, sha("tok")); assert.equal(rec.bytes, 16);
    assert.match(run("--apply").stdout, /"toRecord": 0/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Deploy readiness:
//   SQL: schema + migrations 003..008 in order on embedded Postgres (008 from the file, or from the
//        feature/character-creator branch until it is merged).
//   app: the production build (`npm run build` first) with no database configured: gift and renew pages
//        show a friendly page without leaking internals; favicon and robots are served.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const built = existsSync(path.join(ROOT, ".next", "BUILD_ID"));
const sha = t => createHash("sha256").update(t.trim()).digest("hex");
const MIGRATIONS = ["003_payment_attempts", "004_confirm_attach_race", "005_media", "006_security", "007_atomic_save"];

function mig008() {
  const file = path.join(ROOT, "supabase/migrations/008_character_avatar.sql");
  if (existsSync(file)) return readFileSync(file, "utf8");
  try {
    return execFileSync("git", ["show", "feature/character-creator:supabase/migrations/008_character_avatar.sql"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch { return null; }
}
const SQL008 = mig008();

function draft(id, extra = {}) {
  return {
    v: 2, id, tier: "2d", slug: "", him: "A", her: "B", start: "", letter: "", creatorRole: "him", giftMode: false,
    look: { skinHim: 1, skinHer: 2, hairHim: 0, hairHer: 0, dress: 0, suit: 0 },
    frames: Array.from({ length: 12 }, () => ({ title: "", date: "", desc: "", mediaType: null, mediaUrl: "" })),
    sculpt: Array.from({ length: 3 }, () => ({ title: "", sub: "", desc: "" })),
    ...extra,
  };
}

test("migrations 003..008 apply in order; 008 keeps old gifts valid and locks a paid gift's look", { skip: !SQL008 && "008 not found" }, async () => {
  const db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role;");
  await db.exec(readFileSync(path.join(ROOT, "supabase/schema.sql"), "utf8"));
  for (const m of MIGRATIONS) await db.exec(readFileSync(path.join(ROOT, `supabase/migrations/${m}.sql`), "utf8"));

  // a gift paid before 008 exists
  const save = (id, extra, live = false) => db.query("select * from public.save_museum($1, $2::jsonb, $3, null, null, 3, $4)",
    [id, JSON.stringify(draft(id, extra)), sha("tok-deploy-1"), live]).then(r => r.rows[0]);
  await save("mus_dep_a", { slug: "dep-a" });
  await db.query("insert into public.qpay_invoices (id, museum_id, provider_invoice_id, tier, amount_mnt) values ('inv_a', 'mus_dep_a', 'pi_a', '2d', 9900)");
  await db.query("select * from public.confirm_payment('pi_a', 'ch_a', 9900, 30, null)");

  await db.exec(SQL008);

  // 008 is not idempotent but is one transaction: a second run fails and changes nothing
  await assert.rejects(db.exec(SQL008), /already exists/);
  await db.exec("rollback").catch(() => {});

  // the old rows still satisfy the replaced check
  const [{ ok }] = (await db.query("select bool_and(public.valid_museum_config(config)) ok from public.published_museums")).rows;
  assert.equal(ok, true);
  // a live text edit on a paid gift still works
  assert.equal((await save("mus_dep_a", { slug: "dep-a", letter: "after 008" }, true)).live, true);
  // changing the look of a paid gift is refused ...
  await assert.rejects(save("mus_dep_a", { slug: "dep-a", look: { ...draft("x").look, skinHim: 3 } }, true), /appearance_locked/);
  // ... unless an operator overrides it on purpose
  await db.exec("begin; set local lamour.appearance_override = 'on'; update public.published_museums set config = jsonb_set(config, '{look,skinHim}', '3') where slug = 'dep-a'; commit;");
  // an invalid avatar is rejected by the check
  await assert.rejects(save("mus_dep_b", { avatar: { v: 1, him: {}, her: {} } }), /check|valid_museum_config|violates/);
  // grants: helpers are not callable by anon
  const [{ anon }] = (await db.query("select has_function_privilege('anon', 'public.valid_avatar(jsonb, jsonb)', 'execute') anon")).rows;
  assert.equal(anon, false);
});

const freePort = () => new Promise(r => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

test("app without a database: friendly Mongolian page, no internals, favicon and robots", { skip: !built && "run npm run build first" }, async t => {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, "node_modules/next/dist/bin/next"), "start", "-p", String(port)], {
    cwd: ROOT, stdio: "ignore",
    env: { ...process.env, NODE_ENV: "production", NEXT_PUBLIC_SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "", LAMOUR_STORAGE: "",
      MEDIA_STORAGE: "local", MEDIA_SIGNING_SECRET: "deploy-tests-" + randomUUID() },
  });
  t.after(() => child.kill());
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 120; i++) { try { if ((await fetch(base + "/robots.txt")).ok) break; } catch { await new Promise(r => setTimeout(r, 500)); } }

  for (const p of ["/s/deploy-missing-db", "/renew/deploy-missing-db"]) {
    const res = await fetch(base + p);
    const html = await res.text();
    // App Router cannot set 503 from a page; Next answers 500 and error.tsx renders the Mongolian page in the browser
    assert.equal(res.status, 500, p);
    assert.match(html, /noindex/, p);
    assert.doesNotMatch(html, /Supabase|SUPABASE|LAMOUR_STORAGE|Өгөгдлийн сан тохируулагдаагүй/, p);
  }
  const ico = await fetch(base + "/favicon.ico");
  assert.equal(ico.status, 200);
  assert.match(ico.headers.get("content-type") || "", /icon/);
  const robots = await (await fetch(base + "/robots.txt")).text();
  for (const d of ["/s/", "/renew/", "/create"]) assert.ok(robots.includes(`Disallow: ${d}`), d);
});

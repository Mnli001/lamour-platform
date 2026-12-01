// Runs supabase/schema.sql and the JSON migration against a real (embedded) PostgreSQL.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { buildMigration } from "../scripts/migrate-json-to-postgres.mjs";

const SCHEMA = readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8");
const MIG003 = readFileSync(new URL("../supabase/migrations/003_payment_attempts.sql", import.meta.url), "utf8");
const MIG004 = readFileSync(new URL("../supabase/migrations/004_confirm_attach_race.sql", import.meta.url), "utf8");
const DAY = 86_400_000;
const hash = t => createHash("sha256").update(t).digest("hex");

async function freshDb() {
  const db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role;");
  await db.exec(SCHEMA);
  await db.exec(MIG003);
  await db.exec(MIG004);
  return db;
}

function draft(id, slug, tier = "3d", extra = {}) {
  return {
    v: 2, id, tier, slug, him: "Бат", her: "Сараа", start: "2024-01-01", letter: "Хайртай шүү '$' \"quote\"",
    creatorRole: "him", giftMode: false,
    look: { skinHim: 2, skinHer: 1, hairHim: 0, hairHer: 1, dress: 0, suit: 0, eyeHer: 4 },
    frames: Array.from({ length: 12 }, (_, i) => i === 0
      ? { title: "Анх", date: "2024-01-01", desc: "", mediaType: "image", mediaUrl: `/api/media/${id}.webp` }
      : { title: `#${i}`, date: "", desc: "", mediaType: null, mediaUrl: "" }),
    sculpt: Array.from({ length: 3 }, () => ({ title: "a", sub: "b", desc: "c" })),
    ...extra,
  };
}

/** A JSON store shaped like production: a published museum that was renewed, a pending invoice, a bare draft. */
function fixtureStore() {
  const now = Date.now(), at = ms => new Date(ms).toISOString();
  return {
    museums: {
      mus_a: { id: "mus_a", slug: "bat-saraa", draft: draft("mus_a", "bat-saraa", "3d", { theme: "newyear" }), edit_token_hash: hash("tokA"), recovery_phone: "99112233", created_at: at(now - 40 * DAY), updated_at: at(now - DAY) },
      mus_b: { id: "mus_b", slug: "", draft: draft("mus_b", "", "1d"), edit_token_hash: hash("tokB"), created_at: at(now), updated_at: at(now) },
    },
    invoices: {
      inv_1: { id: "inv_1", museum_id: "mus_a", provider_invoice_id: "pi_one", provider_payment_id: "ch_one", tier: "3d", amount_mnt: 14900, state: "paid", paid_at: at(now - 35 * DAY), created_at: at(now - 35 * DAY) },
      inv_2: { id: "inv_2", museum_id: "mus_a", provider_invoice_id: "pi_two", provider_payment_id: "ch_two", tier: "3d", amount_mnt: 7500, state: "paid", kind: "renew", paid_at: at(now - 6 * DAY), created_at: at(now - 6 * DAY) },
      inv_3: { id: "inv_3", museum_id: "mus_b", provider_invoice_id: "local_3", tier: "1d", amount_mnt: 4900, state: "pending", created_at: at(now) },
    },
    published: {
      "bat-saraa": { slug: "bat-saraa", museum_id: "mus_a", invoice_id: "inv_1", tier: "3d", payment_state: "paid", config: { ...draft("mus_a", "bat-saraa"), giftMode: true }, published_at: at(now - 35 * DAY), paid_until: at(now + 25 * DAY) },
    },
  };
}

const count = async (db, table) => (await db.query(`select count(*)::int n from public.${table}`)).rows[0].n;

test("schema applies to a fresh database", async () => {
  const db = await freshDb();
  assert.equal(await count(db, "museums"), 0);
});

test("migration keeps ids, slugs, token hashes, payments and dates; re-running changes nothing; rollback removes it", async () => {
  const store = fixtureStore();
  const m = buildMigration(store);
  assert.deepEqual(m.errors, []);
  assert.ok(m.warnings.some(w => w.includes("theme")), "unknown draft keys are reported");
  const db = await freshDb();
  await db.exec(m.sql);
  assert.deepEqual([await count(db, "museums"), await count(db, "qpay_invoices"), await count(db, "published_museums")], [2, 3, 1]);

  const a = (await db.query("select slug, edit_token_hash, recovery_phone, draft->>'letter' letter, draft ? 'theme' has_theme from public.museums where id = 'mus_a'")).rows[0];
  assert.deepEqual(a, { slug: "bat-saraa", edit_token_hash: hash("tokA"), recovery_phone: "99112233", letter: store.museums.mus_a.draft.letter, has_theme: false });
  assert.equal((await db.query("select slug from public.museums where id = 'mus_b'")).rows[0].slug, null);
  const inv = (await db.query("select id, kind, amount_mnt, state, provider_payment_id from public.qpay_invoices order by id")).rows;
  assert.deepEqual(inv.map(r => [r.id, r.kind, r.amount_mnt, r.state]), [["inv_1", "publish", 14900, "paid"], ["inv_2", "renew", 7500, "paid"], ["inv_3", "publish", 4900, "pending"]]);
  const pub = (await db.query("select invoice_id, paid_until, published_at from public.published_museums")).rows[0];
  assert.equal(pub.invoice_id, "inv_1");
  assert.equal(pub.paid_until.toISOString(), store.published["bat-saraa"].paid_until);
  assert.equal(pub.published_at.toISOString(), store.published["bat-saraa"].published_at);

  await db.exec(m.sql); // idempotent
  assert.equal(await count(db, "qpay_invoices"), 3);

  await db.exec(m.rollbackSql);
  assert.deepEqual([await count(db, "museums"), await count(db, "qpay_invoices"), await count(db, "published_museums")], [0, 0, 0]);
});

test("migration aborts as a whole when the database already holds different data", async () => {
  const m = buildMigration(fixtureStore());
  const db = await freshDb();
  await db.exec(`insert into public.museums (id, slug, draft, edit_token_hash) values ('mus_b', null, '${JSON.stringify(draft("mus_b", "", "1d")).replace(/'/g, "''")}', '${hash("someone-else")}')`);
  await assert.rejects(db.exec(m.sql), /museums differ|newer than this file/);
  await db.exec("rollback"); // what psql / the SQL editor does after an error inside a transaction
  assert.equal(await count(db, "museums"), 1, "nothing from the failed run is left behind");
});

test("dry run refuses broken data and writes no SQL", () => {
  const store = fixtureStore();
  store.museums.mus_b.edit_token_hash = "not-a-hash";
  store.published["bat-saraa"].invoice_id = "inv_3";
  const m = buildMigration(store);
  assert.equal(m.sql, null);
  assert.ok(m.errors.some(e => e.includes("edit_token_hash")));
  assert.ok(m.errors.some(e => e.includes("not a paid invoice")));
});

async function seedForPayment(db, tier = "2d") {
  await db.exec(buildMigration({
    museums: { mus_p: { id: "mus_p", slug: "pay-test", draft: draft("mus_p", "pay-test", tier), edit_token_hash: hash("t"), created_at: new Date().toISOString(), updated_at: new Date().toISOString() } },
    invoices: { inv_p: { id: "inv_p", museum_id: "mus_p", provider_invoice_id: "pi_pay", tier, amount_mnt: 9900, state: "pending", created_at: new Date().toISOString() } },
    published: {},
  }).sql);
}
const confirm = (db, pi, amount = 9900) => db.query("select * from public.confirm_payment($1, $2, $3, 30)", [pi, "ch_" + pi, amount]);

test("confirm_payment publishes once; repeated and interleaved calls change nothing", async () => {
  const db = await freshDb();
  await seedForPayment(db);
  const results = await Promise.all(Array.from({ length: 10 }, () => confirm(db, "pi_pay", 9900)));
  assert.ok(results.every(r => r.rows[0].slug === "pay-test"));
  assert.equal(await count(db, "published_museums"), 1);
  const p = (await db.query("select config->>'giftMode' gm, config->>'slug' slug, invoice_id from public.published_museums")).rows[0];
  assert.deepEqual(p, { gm: "true", slug: "pay-test", invoice_id: "inv_p" });
  assert.equal((await db.query("select state from public.qpay_invoices")).rows[0].state, "paid");
});

test("confirm_payment refuses a wrong amount and leaves the invoice pending", async () => {
  const db = await freshDb();
  await seedForPayment(db);
  await assert.rejects(confirm(db, "pi_pay", 100), /amount_mismatch/);
  assert.equal((await db.query("select state from public.qpay_invoices")).rows[0].state, "pending");
  assert.equal(await count(db, "published_museums"), 0);
  await assert.rejects(confirm(db, "pi_missing"), /invoice_not_found/);
});

test("a renewal adds one storage period exactly once, from the old end date", async () => {
  const db = await freshDb();
  await seedForPayment(db);
  await confirm(db, "pi_pay");
  const before = (await db.query("select published_at + interval '30 days' as e from public.published_museums")).rows[0].e;
  await db.exec("insert into public.qpay_invoices (id, museum_id, provider_invoice_id, tier, kind, amount_mnt) values ('inv_r', 'mus_p', 'pi_renew', '2d', 'renew', 4900)");
  await Promise.all([confirm(db, "pi_renew", 4900), confirm(db, "pi_renew", 4900), confirm(db, "pi_renew", 4900)]);
  const until = (await db.query("select paid_until from public.published_museums")).rows[0].paid_until;
  assert.equal(until.getTime() - before.getTime(), 30 * DAY);
});

test("media_is_open: closed museums lock their files, others do not", async () => {
  const db = await freshDb();
  await db.exec(buildMigration(fixtureStore()).sql);
  const open = async url => (await db.query("select public.media_is_open($1, 30) o", [url])).rows[0].o;
  assert.equal(await open("/api/media/mus_a.webp"), true, "renewed museum is open");
  assert.equal(await open("/api/media/nobody.webp"), true, "files no museum uses stay readable");
  await db.exec("update public.published_museums set paid_until = null, published_at = now() - interval '40 days'");
  assert.equal(await open("/api/media/mus_a.webp"), false);
});

test("constraints and access: bad rows are refused, anonymous roles read nothing", async () => {
  const db = await freshDb();
  const bad = (d, slug = null) => db.query("insert into public.museums (id, slug, draft, edit_token_hash) values ($1, $2, $3, $4)", [d.id, slug, d, hash("x")]);
  await assert.rejects(bad(draft("m1", "Bad Slug"), "Bad Slug"));
  await assert.rejects(bad(draft("m2", "", "1d", { theme: "x" })), /check constraint/);
  await assert.rejects(bad({ ...draft("m3", ""), look: { ...draft("m3", "").look, dress: 8 } }), /check constraint/);
  await db.exec(buildMigration(fixtureStore()).sql);
  await assert.rejects(db.exec("insert into public.published_museums (slug, museum_id, invoice_id, tier, config) select 'x', 'mus_b', 'inv_3', '1d', draft from public.museums where id = 'mus_b'"));
  await db.exec("set role anon");
  await assert.rejects(db.query("select * from public.published_museums"), /permission denied/);
  await assert.rejects(db.query("select public.media_is_open('x', 30)"), /permission denied/);
});

/* ---------- Phase 1.5 ---------- */
import { rowsToStore } from "../scripts/export-postgres-to-json.mjs";

const exportDb = async db => rowsToStore(
  (await db.query("select * from public.museums order by id")).rows,
  (await db.query("select * from public.qpay_invoices order by id")).rows,
  (await db.query("select * from public.published_museums order by slug")).rows,
);
/** what the migration is expected to keep: everything, minus draft keys outside the contract */
const KEYS = ["v", "id", "tier", "slug", "him", "her", "start", "letter", "creatorRole", "giftMode", "look", "frames", "sculpt"];
const expected = store => {
  const s = structuredClone(store);
  for (const m of Object.values(s.museums)) m.draft = Object.fromEntries(KEYS.map(k => [k, m.draft[k]]));
  return s;
};

test("every field survives JSON -> Postgres -> JSON", async () => {
  const store = fixtureStore();
  const db = await freshDb();
  await db.exec(buildMigration(store).sql);
  assert.deepEqual(await exportDb(db), expected(store));
});

test("a final copy taken during the freeze brings the database up to date", async () => {
  const store = fixtureStore();
  const db = await freshDb();
  await db.exec(buildMigration(store).sql);
  // after the first copy, the old site kept working: a payment landed, a draft was edited, a museum renewed
  const later = new Date(Date.now() + 1000).toISOString();
  Object.assign(store.invoices.inv_3, { state: "paid", provider_payment_id: "ch_three", paid_at: later });
  Object.assign(store.museums.mus_b, { updated_at: later });
  store.museums.mus_b.draft.letter = "edited during the freeze";
  store.published["bat-saraa"].paid_until = new Date(Date.now() + 55 * DAY).toISOString();
  await db.exec(buildMigration(store).sql);
  assert.deepEqual(await exportDb(db), expected(store));
});

test("once the database has live activity, re-running the migration or its rollback is refused", async () => {
  const store = fixtureStore();
  const m = buildMigration(store);
  const db = await freshDb();
  await db.exec(m.sql);
  await new Promise(r => setTimeout(r, 20));
  await db.exec("insert into public.qpay_invoices (museum_id, provider_invoice_id, tier, amount_mnt) values ('mus_b', 'pi_live', '1d', 4900)");
  await assert.rejects(db.exec(m.sql), /newer than this file/);
  await db.exec("rollback");
  await assert.rejects(db.exec(m.rollbackSql), /export it with/);
  await db.exec("rollback");
  assert.equal(await count(db, "qpay_invoices"), 4, "live data untouched");
  // the supported rollback: export everything, including the new invoice
  const out = await exportDb(db);
  assert.ok(Object.values(out.invoices).some(i => i.provider_invoice_id === "pi_live"));
  assert.deepEqual(buildMigration(out).errors, [], "the export is itself a valid store");
});

test("payment confirmation is all-or-nothing: a failure while publishing leaves the invoice pending", async () => {
  const db = await freshDb();
  await seedForPayment(db);
  await db.exec(`create function public.boom() returns trigger language plpgsql as $$ begin raise exception 'disk full'; end $$;
    create trigger boom before insert on public.published_museums for each row execute function public.boom();`);
  await assert.rejects(confirm(db, "pi_pay", 9900), /disk full/);
  assert.equal((await db.query("select state from public.qpay_invoices")).rows[0].state, "pending");
  assert.equal(await count(db, "published_museums"), 0);
  await db.exec("drop trigger boom on public.published_museums");
  await confirm(db, "pi_pay", 9900); // the retry (poll / webhook) then succeeds
  assert.equal(await count(db, "published_museums"), 1);
});

test("one provider payment cannot pay two invoices", async () => {
  const db = await freshDb();
  await seedForPayment(db);
  await confirm(db, "pi_pay");
  await db.exec("insert into public.qpay_invoices (id, museum_id, provider_invoice_id, tier, kind, amount_mnt) values ('inv_r2', 'mus_p', 'pi_r2', '2d', 'renew', 4900)");
  await assert.rejects(db.query("select * from public.confirm_payment('pi_r2', 'ch_pi_pay', 4900, 30)"), /duplicate key/);
  assert.equal((await db.query("select state from public.qpay_invoices where id = 'inv_r2'")).rows[0].state, "pending");
  assert.equal((await db.query("select paid_until from public.published_museums")).rows[0].paid_until, null);
});

test("renewing a museum that already closed counts the new period from today", async () => {
  const db = await freshDb();
  await seedForPayment(db);
  await confirm(db, "pi_pay");
  await db.exec("update public.published_museums set published_at = now() - interval '45 days'");
  await db.exec("insert into public.qpay_invoices (id, museum_id, provider_invoice_id, tier, kind, amount_mnt) values ('inv_r', 'mus_p', 'pi_renew', '2d', 'renew', 4900)");
  await confirm(db, "pi_renew", 4900);
  const until = (await db.query("select paid_until from public.published_museums")).rows[0].paid_until;
  assert.ok(Math.abs(until.getTime() - (Date.now() + 30 * DAY)) < 60_000);
});

/* ---------- Phase 2: payment attempts ---------- */
const begin = (db, museum = "mus_p", tier = "2d", kind = "publish", amount = 9900, mins = 50) =>
  db.query("select * from public.begin_payment_attempt($1, $2, $3, $4, $5)", [museum, tier, kind, amount, mins]).then(r => r.rows[0]);

test("payment attempts: repeated and interleaved starts share one attempt; a paid or old one is not reused", async () => {
  const db = await freshDb();
  await seedForPayment(db);
  await db.exec("delete from public.qpay_invoices"); // start without the seeded invoice
  const rows = await Promise.all(Array.from({ length: 8 }, () => begin(db)));
  assert.equal(new Set(rows.map(r => r.id)).size, 1);
  assert.deepEqual(rows.map(r => r.reused).filter(Boolean).length, 7);
  // a different tier or kind is a different purchase
  assert.notEqual((await begin(db, "mus_p", "3d", "publish", 14900)).id, rows[0].id);
  // once paid, the next purchase opens a new attempt
  await db.query("update public.qpay_invoices set provider_invoice_id = 'pi_a', state = 'paid', provider_payment_id = 'ch_a', paid_at = now() where id = $1", [rows[0].id]);
  assert.notEqual((await begin(db)).id, rows[0].id);
  // older than the reuse window: new attempt
  await db.exec("update public.qpay_invoices set created_at = now() - interval '2 hours' where state = 'pending'");
  const fresh = await begin(db);
  assert.equal(fresh.reused, false);
  await assert.rejects(begin(db, "nope"), /museum_not_found/);
});

test("a Wire payment whose provider id was never saved is matched by its invoice id and confirmed once", async () => {
  const db = await freshDb();
  await seedForPayment(db);
  await db.exec("delete from public.qpay_invoices");
  const a = await begin(db);
  assert.equal(a.provider_invoice_id, null);
  const run = () => db.query("select * from public.confirm_payment('pi_orphan', 'ch_orphan', 9900, 30, $1)", [a.id]);
  await Promise.all([run(), run(), run()]);
  const inv = (await db.query("select provider_invoice_id, state from public.qpay_invoices")).rows;
  assert.deepEqual(inv, [{ provider_invoice_id: "pi_orphan", state: "paid" }]);
  assert.equal(await count(db, "published_museums"), 1);
});

test("confirmation refuses a missing amount, a payment opened for another invoice, and a cancelled invoice", async () => {
  const db = await freshDb();
  await seedForPayment(db);
  await assert.rejects(db.query("select * from public.confirm_payment('pi_pay', 'ch', null, 30)"), /amount_missing/);
  await assert.rejects(db.query("select * from public.confirm_payment('pi_pay', 'ch', 9900, 30, 'some-other-invoice')"), /invoice_mismatch/);
  await db.exec("update public.qpay_invoices set state = 'cancelled'");
  await assert.rejects(confirm(db, "pi_pay"), /invoice_cancelled/);
  assert.equal(await count(db, "published_museums"), 0);
  // the development simulator (local_ ids) may confirm without an amount
  await db.exec("insert into public.qpay_invoices (id, museum_id, provider_invoice_id, tier, amount_mnt) values ('inv_s', 'mus_p', 'local_sim', '2d', 9900)");
  await db.query("select * from public.confirm_payment('local_sim', 'SIM', null, 30)");
  assert.equal(await count(db, "published_museums"), 1);
});

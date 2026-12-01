// Real SQL against the Supabase staging database, over many independent connections:
//   node --env-file=.env.staging.local --test tests/staging-sql.test.mjs   (needs STAGING_DATABASE_URL)
// Writes and removes rows whose ids start with "stgsql_". Never point it at production.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import postgres from "postgres";
import { buildMigration } from "../scripts/migrate-json-to-postgres.mjs";

const URL_ = process.env.STAGING_DATABASE_URL;
const skip = !(URL_ && !URL_.includes("YOUR_")) && "STAGING_DATABASE_URL not set";
const run = `stgsql_${Date.now().toString(36)}`;
const hash = t => createHash("sha256").update(t).digest("hex");
let sql;

function draft(id, slug, tier = "2d") {
  return {
    v: 2, id, tier, slug, him: "A", her: "B", start: "2024-02-14", letter: "Хайртай шүү '$' \"q\" $lamour", creatorRole: "her", giftMode: false,
    look: { skinHim: 1, skinHer: 2, hairHim: 3, hairHer: 4, dress: 7, suit: 5, eyeHer: 4, lipHer: 3 },
    frames: Array.from({ length: 12 }, (_, i) => i ? { title: `t${i}`, date: "", desc: "", mediaType: null, mediaUrl: "" }
      : { title: "Анх", date: "2024-02-14", desc: "д", mediaType: "video", mediaUrl: `/api/media/${id}.mp4` }),
    sculpt: Array.from({ length: 3 }, (_, i) => ({ title: `s${i}`, sub: "b", desc: "c" })),
  };
}

test.before(() => { if (!skip) sql = postgres(URL_, { max: 12, ssl: "require", onnotice: () => {} }); });
test.after(async () => {
  if (skip) return;
  await sql`delete from public.media where museum_id like ${run + "%"}`.catch(() => {});
  await sql`delete from public.published_museums where museum_id like ${run + "%"}`;
  await sql`delete from public.qpay_invoices where museum_id like ${run + "%"}`;
  await sql`delete from public.museums where id like ${run + "%"}`;
  await sql.end();
});

test("migration 003 is applied (payment attempts)", { skip }, async () => {
  const [{ n }] = await sql`select count(*)::int n from pg_proc where proname in ('begin_payment_attempt', 'confirm_payment')`;
  assert.equal(n, 2, "run: node --env-file=.env.staging.local scripts/apply-sql.mjs supabase/migrations/003_payment_attempts.sql");
});

test("the generated migrate.sql runs on staging, re-runs, refuses over live data, and rolls back", { skip }, async t => {
  const at = k => new Date(Date.now() - k * 86_400_000).toISOString();
  const id = `${run}_m`, slug = `${run.replace(/_/g, "-")}-m`;
  const store = {
    museums: { [id]: { id, slug, draft: draft(id, slug), edit_token_hash: hash(id), recovery_phone: "99112233", recovery_email: "a@b.mn", created_at: at(40), updated_at: at(1) } },
    invoices: {
      [`${id}_1`]: { id: `${id}_1`, museum_id: id, provider_invoice_id: `pi_${id}_1`, provider_payment_id: `ch_${id}_1`, tier: "2d", amount_mnt: 9900, state: "paid", paid_at: at(35), created_at: at(35) },
      [`${id}_2`]: { id: `${id}_2`, museum_id: id, provider_invoice_id: `pi_${id}_2`, provider_payment_id: `ch_${id}_2`, tier: "2d", amount_mnt: 4900, state: "paid", kind: "renew", paid_at: at(3), created_at: at(3) },
      [`${id}_3`]: { id: `${id}_3`, museum_id: id, tier: "2d", amount_mnt: 4900, state: "pending", kind: "renew", created_at: at(1) },
    },
    published: { [slug]: { slug, museum_id: id, invoice_id: `${id}_1`, tier: "2d", payment_state: "paid", config: { ...draft(id, slug), giftMode: true }, published_at: at(35), paid_until: at(-25) } },
  };
  const m = buildMigration(store);
  assert.deepEqual(m.errors, []);
  const one = await sql.reserve();
  // the reserved connection is released whatever happens, so a failure cannot hang the suite
  t.after(() => one.release());
  const exec = text => one.unsafe(text).simple().catch(async e => { await one.unsafe("rollback").catch(() => {}); throw e; });
  await exec(m.sql);
  await exec(m.sql); // repeatable
  const [mus] = await sql`select slug, edit_token_hash, recovery_phone, recovery_email, draft, created_at, updated_at from public.museums where id = ${id}`;
  assert.equal(mus.edit_token_hash, hash(id));
  assert.deepEqual(mus.draft, store.museums[id].draft);
  assert.equal(mus.updated_at.toISOString(), store.museums[id].updated_at);
  const invs = await sql`select id, provider_invoice_id, state, kind, amount_mnt from public.qpay_invoices where museum_id = ${id} order by id`;
  assert.deepEqual(invs.map(i => [i.id, i.provider_invoice_id, i.state, i.kind, i.amount_mnt]),
    [[`${id}_1`, `pi_${id}_1`, "paid", "publish", 9900], [`${id}_2`, `pi_${id}_2`, "paid", "renew", 4900], [`${id}_3`, null, "pending", "renew", 4900]]);
  const [pub] = await sql`select paid_until, config from public.published_museums where slug = ${slug}`;
  assert.equal(pub.paid_until.toISOString(), store.published[slug].paid_until);

  // live activity after the copy: both files refuse to touch it
  await sql`update public.museums set draft = jsonb_set(draft, '{letter}', '"edited live"') where id = ${id}`;
  await assert.rejects(exec(m.sql), /newer than this file/);
  await assert.rejects(exec(m.rollbackSql), /export it with/);
  const [live] = await sql`select draft->>'letter' l from public.museums where id = ${id}`;
  assert.equal(live.l, "edited live", "the live edit survived");
});

test("12 independent connections starting one payment share one attempt", { skip }, async () => {
  const id = `${run}_a`, slug = `${run.replace(/_/g, "-")}-a`;
  await sql`insert into public.museums (id, slug, draft, edit_token_hash) values (${id}, ${slug}, ${sql.json(draft(id, slug))}, ${hash(id)})`;
  const rows = await Promise.all(Array.from({ length: 12 }, () => sql`select * from public.begin_payment_attempt(${id}, '2d', 'publish', 9900, 50)`));
  assert.equal(new Set(rows.map(r => r[0].id)).size, 1);
  assert.equal(rows.filter(r => r[0].reused).length, 11);
});

test("12 independent connections confirming one payment, and 3 renewals x 4, each apply once", { skip }, async () => {
  const id = `${run}_c`, slug = `${run.replace(/_/g, "-")}-c`;
  await sql`insert into public.museums (id, slug, draft, edit_token_hash) values (${id}, ${slug}, ${sql.json(draft(id, slug))}, ${hash(id)})`;
  const [att] = await sql`select * from public.begin_payment_attempt(${id}, '2d', 'publish', 9900, 50)`;
  // the provider id was never stored: confirmation finds the invoice through the Wire metadata
  const confirm = (pi, amount, inv = null) => sql`select * from public.confirm_payment(${pi}, ${"ch_" + pi}, ${amount}, 30, ${inv})`;
  const res = await Promise.allSettled(Array.from({ length: 12 }, () => confirm(`pi_${id}`, 9900, att.id)));
  assert.deepEqual(res.filter(r => r.status === "rejected").map(r => r.reason.message), []);
  assert.equal((await sql`select count(*)::int n from public.published_museums where museum_id = ${id}`)[0].n, 1);
  const [{ published_at }] = await sql`select published_at from public.published_museums where museum_id = ${id}`;

  const renewals = [];
  for (let k = 0; k < 3; k++) {
    const [r] = await sql`insert into public.qpay_invoices (museum_id, provider_invoice_id, tier, kind, amount_mnt) values (${id}, ${`pi_${id}_r${k}`}, '2d', 'renew', 4900) returning provider_invoice_id`;
    renewals.push(r.provider_invoice_id);
  }
  const rr = await Promise.allSettled(renewals.flatMap(pi => Array.from({ length: 4 }, () => confirm(pi, 4900))));
  assert.deepEqual(rr.filter(r => r.status === "rejected").map(r => r.reason.message), []);
  const [{ paid_until }] = await sql`select paid_until from public.published_museums where museum_id = ${id}`;
  assert.equal(paid_until - published_at, 120 * 86_400_000);
});

test("a failure inside confirmation rolls the whole payment back", { skip }, async () => {
  const id = `${run}_f`, slug = `${run.replace(/_/g, "-")}-f`;
  await sql`insert into public.museums (id, slug, draft, edit_token_hash) values (${id}, ${slug}, ${sql.json(draft(id, slug))}, ${hash(id)})`;
  await sql`insert into public.qpay_invoices (museum_id, provider_invoice_id, tier, amount_mnt) values (${id}, ${`pi_${id}`}, '2d', 9900)`;
  // inside one transaction: a temporary trigger makes the publish step fail AFTER the invoice was marked
  // paid; the transaction (trigger included) is rolled back, and the invoice must still be pending
  const fn = `${run}_boom`;
  await assert.rejects(sql.begin(async tx => {
    await tx.unsafe(`create function public.${fn}() returns trigger language plpgsql as $$ begin raise exception 'publish failed'; end $$`);
    await tx.unsafe(`create trigger ${fn} before insert on public.published_museums for each row execute function public.${fn}()`);
    await tx`select * from public.confirm_payment(${`pi_${id}`}, 'ch_x', 9900, 30, null)`;
  }), /publish failed/);
  assert.equal((await sql`select count(*)::int n from pg_proc where proname = ${fn}`)[0].n, 0, "nothing of the failed transaction remains");
  const [inv] = await sql`select state, provider_payment_id from public.qpay_invoices where museum_id = ${id}`;
  assert.deepEqual(inv, { state: "pending", provider_payment_id: null });
  assert.equal((await sql`select count(*)::int n from public.published_museums where museum_id = ${id}`)[0].n, 0);
});

test("roles: anon and authenticated cannot read tables or run the payment functions", { skip }, async () => {
  for (const role of ["anon", "authenticated"]) {
    await assert.rejects(sql.begin(async tx => { await tx.unsafe(`set local role ${role}`); await tx`select 1 from public.qpay_invoices limit 1`; }), /permission denied/);
    await assert.rejects(sql.begin(async tx => { await tx.unsafe(`set local role ${role}`); await tx`select public.begin_payment_attempt('x', '1d', 'publish', 1, 1)`; }), /permission denied/);
    await assert.rejects(sql.begin(async tx => { await tx.unsafe(`set local role ${role}`); await tx`select public.confirm_payment('x', 'y', 1, 30, null)`; }), /permission denied/);
  }
});

test("migration 005: 12 independent connections uploading at once stay within the museum's quota", { skip }, async () => {
  const id = `${run}_q`;
  const name = k => `${Date.now() + k}-${hash(id + k).slice(0, 16)}.png`;
  const res = await Promise.all(Array.from({ length: 12 }, (_, k) =>
    sql`select public.reserve_media(${name(k)}, ${id}, ${hash("tok")}, 'image/png', 100, ${hash(String(k))}, 5, 100000) ok`));
  assert.equal(res.filter(r => r[0].ok).length, 5);
  assert.equal((await sql`select count(*)::int n from public.media where museum_id = ${id}`)[0].n, 5);
  for (const role of ["anon", "authenticated"]) {
    await assert.rejects(sql.begin(async tx => { await tx.unsafe(`set local role ${role}`); await tx`select 1 from public.media limit 1`; }), /permission denied/);
  }
});

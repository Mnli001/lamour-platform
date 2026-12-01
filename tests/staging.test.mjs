// Runs against a real Supabase STAGING project through supabase-js (PostgREST + RPC), with many
// independent clients at once. Skipped unless these are set (keep them in a git-ignored env file):
//   STAGING_SUPABASE_URL, STAGING_SUPABASE_SECRET_KEY (sb_secret_…), STAGING_SUPABASE_PUBLISHABLE_KEY (sb_publishable_…)
//   (the older service_role / anon JWT names STAGING_SUPABASE_SERVICE_ROLE_KEY / _ANON_KEY also work)
//   node --env-file=.env.staging.local --test tests/staging.test.mjs
// Never point it at production: it writes and deletes rows whose ids start with "stg_".
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const E = process.env, URL_ = E.STAGING_SUPABASE_URL;
const SERVICE = E.STAGING_SUPABASE_SECRET_KEY || E.STAGING_SUPABASE_SERVICE_ROLE_KEY, ANON = E.STAGING_SUPABASE_PUBLISHABLE_KEY || E.STAGING_SUPABASE_ANON_KEY;
const skip = !(URL_ && SERVICE && ANON && !SERVICE.startsWith("YOUR_")) && "staging credentials not set";
const client = key => createClient(URL_, key, { auth: { persistSession: false }, global: { headers: { "x-client-info": "lamour-staging-test" } } });
const run = `stg_${Date.now().toString(36)}`;
const DAY = 86_400_000;
const hash = t => createHash("sha256").update(t).digest("hex");

function draft(id, slug, tier = "2d") {
  return {
    v: 2, id, tier, slug, him: "A", her: "B", start: "", letter: "", creatorRole: "him", giftMode: false,
    look: { skinHim: 0, skinHer: 0, hairHim: 0, hairHer: 0, dress: 0, suit: 0 },
    frames: Array.from({ length: 12 }, (_, i) => i ? { title: "", date: "", desc: "", mediaType: null, mediaUrl: "" }
      : { title: "", date: "", desc: "", mediaType: "image", mediaUrl: `/api/media/${id}.webp` }),
    sculpt: Array.from({ length: 3 }, () => ({ title: "", sub: "", desc: "" })),
  };
}

let svc;
const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
async function museumWithInvoice(n, tier = "2d") {
  const id = `${run}_${n}`, slug = `${run.replace(/_/g, "-")}-${n}`;
  ok(await svc.from("museums").insert({ id, slug, draft: draft(id, slug, tier), edit_token_hash: hash(id) }));
  ok(await svc.from("qpay_invoices").insert({ id: `${id}_inv`, museum_id: id, provider_invoice_id: `pi_${id}`, tier, kind: "publish", amount_mnt: 9900 }));
  return { id, slug, pi: `pi_${id}` };
}
const confirmWith = (c, pi, amount = null) => c.rpc("confirm_payment", { p_provider_invoice_id: pi, p_provider_payment_id: `ch_${pi}`, p_paid_amount: amount, p_storage_days: 30 });
const clients = n => Array.from({ length: n }, () => client(SERVICE));

test.before(() => { if (!skip) svc = client(SERVICE); });
test.after(async () => {
  if (skip) return;
  await svc.from("published_museums").delete().like("museum_id", `${run}%`);
  await svc.from("qpay_invoices").delete().like("museum_id", `${run}%`);
  await svc.from("museums").delete().like("id", `${run}%`);
});

test("anon key: no table reads or writes, no RPC", { skip }, async () => {
  const anon = client(ANON);
  for (const t of ["museums", "qpay_invoices", "published_museums"]) {
    const { data, error } = await anon.from(t).select("*").limit(1);
    assert.ok(error || data.length === 0, `${t} readable with the anon key`);
    assert.ok((await anon.from(t).insert({})).error, `${t} writable with the anon key`);
  }
  assert.ok((await confirmWith(anon, "pi_x")).error, "confirm_payment callable with the anon key");
  assert.ok((await anon.rpc("media_is_open", { p_url: "/x", p_storage_days: 30 })).error, "media_is_open callable with the anon key");
});

test("12 independent connections confirming one payment publish it exactly once", { skip }, async () => {
  const m = await museumWithInvoice("pay");
  const res = await Promise.all(clients(12).map(c => confirmWith(c, m.pi, 9900)));
  assert.deepEqual(res.filter(r => r.error).map(r => r.error.message), []);
  assert.ok(res.every(r => r.data[0].slug === m.slug));
  const pub = ok(await svc.from("published_museums").select("invoice_id, config").eq("museum_id", m.id));
  assert.equal(pub.length, 1);
  assert.equal(pub[0].config.giftMode, true);
  assert.equal(ok(await svc.from("qpay_invoices").select("state").eq("id", `${m.id}_inv`))[0].state, "paid");
});

test("concurrent renewals each add exactly one period", { skip }, async () => {
  const m = await museumWithInvoice("renew");
  ok(await confirmWith(svc, m.pi));
  const base = Date.parse(ok(await svc.from("published_museums").select("published_at").eq("museum_id", m.id))[0].published_at) + 30 * DAY;
  const renewals = [1, 2, 3].map(k => `pi_${m.id}_r${k}`);
  ok(await svc.from("qpay_invoices").insert(renewals.map((pi, k) => ({ id: `${m.id}_r${k}`, museum_id: m.id, provider_invoice_id: pi, tier: "2d", kind: "renew", amount_mnt: 4900 }))));
  const res = await Promise.all(renewals.flatMap(pi => clients(4).map(c => confirmWith(c, pi, 4900))));
  assert.deepEqual(res.filter(r => r.error).map(r => r.error.message), []);
  const until = Date.parse(ok(await svc.from("published_museums").select("paid_until").eq("museum_id", m.id))[0].paid_until);
  assert.equal(until - base, 90 * DAY);
});

test("six connections claiming one slug: exactly one wins", { skip }, async () => {
  const slug = `${run.replace(/_/g, "-")}-dup`;
  const res = await Promise.all(clients(6).map((c, k) => c.from("museums").insert({ id: `${run}_dup${k}`, slug, draft: draft(`${run}_dup${k}`, slug), edit_token_hash: hash("d") })));
  assert.equal(res.filter(r => !r.error).length, 1);
  assert.ok(res.filter(r => r.error).every(r => r.error.code === "23505"));
});

test("failed confirmations change nothing: wrong amount, reused payment id", { skip }, async () => {
  const a = await museumWithInvoice("fa"), b = await museumWithInvoice("fb");
  assert.match((await confirmWith(svc, a.pi, 1)).error.message, /amount_mismatch/);
  ok(await confirmWith(svc, a.pi, 9900));
  const reuse = await svc.rpc("confirm_payment", { p_provider_invoice_id: b.pi, p_provider_payment_id: `ch_${a.pi}`, p_paid_amount: 9900, p_storage_days: 30 });
  assert.ok(reuse.error, "a payment id was accepted twice");
  assert.equal(ok(await svc.from("qpay_invoices").select("state").eq("id", `${b.id}_inv`))[0].state, "pending");
  assert.equal(ok(await svc.from("published_museums").select("slug").eq("museum_id", b.id)).length, 0);
});

test("expired museums lock their media; open ones do not", { skip }, async () => {
  const m = await museumWithInvoice("exp");
  ok(await confirmWith(svc, m.pi));
  const url = `/api/media/${m.id}.webp`;
  assert.equal(ok(await svc.rpc("media_is_open", { p_url: url, p_storage_days: 30 })), true);
  ok(await svc.from("published_museums").update({ published_at: new Date(Date.now() - 45 * DAY).toISOString() }).eq("museum_id", m.id));
  assert.equal(ok(await svc.rpc("media_is_open", { p_url: url, p_storage_days: 30 })), false);
});

test("synthetic customer data keeps every field through PostgREST and the rollback export", { skip }, async () => {
  const { rowsToStore } = await import("../scripts/export-postgres-to-json.mjs");
  const t = k => new Date(Date.now() - k * DAY).toISOString();
  const id = `${run}_mig`, slug = `${run.replace(/_/g, "-")}-mig`;
  const museum = { id, slug, draft: draft(id, slug), edit_token_hash: hash("mig"), recovery_phone: "99001122", recovery_email: "a@b.mn", created_at: t(40), updated_at: t(2) };
  const invoices = [
    { id: `${id}_i1`, museum_id: id, provider_invoice_id: `pi_${id}_1`, provider_payment_id: `ch_${id}_1`, tier: "2d", kind: "publish", amount_mnt: 9900, state: "paid", paid_at: t(35), created_at: t(35) },
    { id: `${id}_i2`, museum_id: id, provider_invoice_id: `pi_${id}_2`, provider_payment_id: null, tier: "2d", kind: "renew", amount_mnt: 4900, state: "pending", paid_at: null, created_at: t(1) },
  ];
  const pub = { slug, museum_id: id, invoice_id: `${id}_i1`, tier: "2d", payment_state: "paid", config: { ...draft(id, slug), giftMode: true }, published_at: t(35), paid_until: t(-25) };
  ok(await svc.from("museums").insert(museum));
  ok(await svc.from("qpay_invoices").insert(invoices));
  ok(await svc.from("published_museums").insert(pub));
  const back = rowsToStore(
    ok(await svc.from("museums").select("*").eq("id", id)),
    ok(await svc.from("qpay_invoices").select("*").eq("museum_id", id).order("id")),
    ok(await svc.from("published_museums").select("*").eq("museum_id", id)),
  );
  const m = back.museums[id];
  assert.deepEqual({ ...m, created_at: undefined, updated_at: undefined }, { ...museum, created_at: undefined, updated_at: undefined });
  assert.equal(m.created_at, museum.created_at);
  assert.deepEqual(back.invoices[`${id}_i1`], { ...invoices[0], kind: undefined, ...{} } && { id: `${id}_i1`, museum_id: id, provider_invoice_id: `pi_${id}_1`, provider_payment_id: `ch_${id}_1`, tier: "2d", amount_mnt: 9900, state: "paid", paid_at: invoices[0].paid_at, created_at: invoices[0].created_at });
  assert.equal(back.invoices[`${id}_i2`].kind, "renew");
  assert.deepEqual(back.published[slug], pub);
});

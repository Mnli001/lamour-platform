// Payment flow end to end: the production build (`npm run build` first) talking to a mock Wire.mn.
// Runs on the JSON store always, and also on the Supabase staging project when its credentials are in
// the environment (node --env-file=.env.staging.local) and migration 003 has been applied there.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { createHmac, randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import net from "node:net";
import path from "node:path";
import { startMockWire } from "./helpers/mock-wire.mjs";
import { promoActive, upgradePrice } from "../src/lib/promo.ts";
import { STORAGE_DAYS } from "../src/lib/site.ts";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const built = existsSync(path.join(ROOT, ".next", "BUILD_ID"));
const SECRET = "whsec_test_" + randomUUID();
const DAY = 86_400_000;
let ipN = 0;
const ip = () => `10.${(ipN >> 16) & 255}.${(ipN >> 8) & 255}.${ipN++ & 255}`;

// async: the mock Wire lives in this process and must keep answering while the script runs
const reconcile = site => new Promise(resolve => {
  const p = spawn(process.execPath, [path.join(ROOT, "scripts/reconcile-pending.mjs"), site, "1"], { env: { ...process.env, WIRE_API_KEY: wire.key, WIRE_BASE_URL: wire.url } });
  let out = ""; p.stdout.on("data", d => out += d); p.stderr.on("data", d => out += d);
  p.on("close", code => resolve({ code, out }));
});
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

function draft(id, slug, tier = "2d") {
  return {
    v: 2, id, tier, slug, him: "A", her: "B", start: "", letter: "", creatorRole: "him", giftMode: false,
    look: { skinHim: 0, skinHer: 0, hairHim: 0, hairHer: 0, dress: 0, suit: 0 },
    frames: Array.from({ length: 12 }, () => ({ title: "", date: "", desc: "", mediaType: null, mediaUrl: "" })),
    sculpt: Array.from({ length: 3 }, () => ({ title: "", sub: "", desc: "" })),
  };
}

/** a client of one running app */
function appClient(base) {
  const post = (p, body) => fetch(base + p, { method: "POST", headers: { "content-type": "application/json", "x-real-ip": ip() }, body: JSON.stringify(body) })
    .then(async r => ({ status: r.status, body: await r.json().catch(() => ({})) }));
  return {
    base,
    async museum(tier = "2d") {
      const id = `mus_pay_${randomUUID().slice(0, 8)}`, slug = id.replace(/_/g, "-"), token = randomUUID();
      const r = await post("/api/museum", { draft: draft(id, slug, tier), editToken: token });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      return { id, slug, token, save: d => post("/api/museum", { draft: d, editToken: token }) };
    },
    create: m => post("/api/qpay", { action: "create_invoice", museumId: m.id, editToken: m.token }),
    upgrade: m => post("/api/qpay", { action: "create_upgrade", museumId: m.id, editToken: m.token }),
    renew: slug => post("/api/qpay", { action: "create_renewal", slug }),
    check: pi => post("/api/qpay", { action: "check_payment", providerInvoiceId: pi }),
    simulate: pi => post("/api/qpay", { action: "simulate_paid", providerInvoiceId: pi }),
    webhook(event, { secret = SECRET, t = Math.floor(Date.now() / 1000), header } = {}) {
      const raw = JSON.stringify(event);
      const sig = header ?? `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex")}`;
      return fetch(base + "/api/webhooks/wire", { method: "POST", headers: { "content-type": "application/json", ...(sig ? { "WirePayment-Signature": sig } : {}) }, body: raw })
        .then(async r => ({ status: r.status, body: await r.json().catch(() => ({})) }));
    },
  };
}
const succeededEvent = pi => ({ id: "evt_" + randomUUID(), object: "event", type: "payment_intent.succeeded", created: Math.floor(Date.now() / 1000),
  data: { id: pi, object: "payment_intent", status: "succeeded", amount: 9900, currency: "MNT" } });

/* ---------- what each store holds, read straight from it ---------- */
function jsonStore(dir) {
  const read = () => JSON.parse(readFileSync(path.join(dir, ".lamour-data", "db.json"), "utf8"));
  return {
    name: "json",
    invoices: async museumId => Object.values(read().invoices).filter(i => i.museum_id === museumId),
    published: async museumId => Object.values(read().published).find(p => p.museum_id === museumId) ?? null,
  };
}
async function supabaseStore() {
  const E = process.env, url = E.STAGING_SUPABASE_URL, key = E.STAGING_SUPABASE_SECRET_KEY || E.STAGING_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || key.startsWith("YOUR_")) return { skip: "staging credentials not set" };
  const { createClient } = await import("@supabase/supabase-js");
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const probe = await sb.rpc("begin_payment_attempt", { p_museum_id: "__probe__", p_tier: "1d", p_kind: "publish", p_amount: 1, p_reuse_minutes: 1 });
  if (probe.error && !/museum_not_found/.test(probe.error.message)) return { skip: `migration 003 not applied on staging (${probe.error.code})` };
  return {
    name: "supabase", env: { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key },
    invoices: async museumId => (await sb.from("qpay_invoices").select("*").eq("museum_id", museumId)).data,
    published: async museumId => (await sb.from("published_museums").select("*").eq("museum_id", museumId).maybeSingle()).data,
    cleanup: async () => {
      await sb.from("published_museums").delete().like("museum_id", "mus_pay_%");
      await sb.from("qpay_invoices").delete().like("museum_id", "mus_pay_%");
      await sb.from("museums").delete().like("id", "mus_pay_%");
    },
  };
}

const wire = await startMockWire();
const baseEnv = { WIRE_BASE_URL: wire.url, WIRE_API_KEY: wire.key, WIRE_WEBHOOK_SECRET: SECRET, WIRE_TIMEOUT_MS: "800" };
const stores = [{ make: async () => { const dir = mkdtempSync(path.join(tmpdir(), "lamour-pay-")); return { ...jsonStore(dir), env: { LAMOUR_STORAGE: "json", LAMOUR_DATA_DIR: dir }, dir }; } }, { make: supabaseStore }];
const skipAll = !built && "run `npm run build` first";
test.after(() => wire.close());

for (const { make } of stores) {
  const store = skipAll ? { skip: skipAll } : await make();
  const skip = store.skip ?? false;
  const name = store.name ?? "supabase";
  let app, c;
  test.before(async () => { if (!skip) { app = await startApp({ ...baseEnv, ...store.env }); c = appClient(app.base); } });
  test.after(async () => { app?.stop(); await store.cleanup?.(); });
  const pisOf = m => [...wire.intents.values()].filter(p => p.metadata?.museum_id === m.id);

  test(`[${name}] concurrent and repeated checkout submissions open one Wire payment`, { skip }, async () => {
    const m = await c.museum();
    const res = await Promise.all(Array.from({ length: 8 }, () => c.create(m)));
    assert.deepEqual(res.map(r => r.status), res.map(() => 200));
    assert.equal(new Set(res.map(r => r.body.providerInvoiceId)).size, 1);
    const again = await c.create(m); // the buyer refreshes and presses pay again
    assert.equal(again.body.providerInvoiceId, res[0].body.providerInvoiceId);
    assert.equal(again.body.qrText, res[0].body.qrText);
    assert.match(again.body.qrText, /^000201/, "the QPay code bank apps scan, not a web link");
    assert.deepEqual(again.body.banks.map(b => b.name), ["Хаан банк", "Голомт банк"], "bank app links only; an https link is dropped");
    assert.equal(wire.intents.get(again.body.providerInvoiceId).selected_operator, "qpay");
    assert.equal(pisOf(m).length, 1);
    assert.equal((await store.invoices(m.id)).length, 1);
    assert.equal(again.body.canSimulate, false, "production never offers the simulator");
  });

  test(`[${name}] an expired Wire payment is replaced by a new one`, { skip }, async () => {
    const m = await c.museum();
    const a = await c.create(m);
    wire.cancel(a.body.providerInvoiceId);
    assert.equal((await c.check(a.body.providerInvoiceId)).body.state, "cancelled");
    const b = await c.create(m);
    assert.notEqual(b.body.providerInvoiceId, a.body.providerInvoiceId);
    const states = (await store.invoices(m.id)).map(i => i.state).sort();
    assert.deepEqual(states, ["cancelled", "pending"]);
  });

  test(`[${name}] duplicated, replayed and concurrent confirmations publish exactly once`, { skip }, async () => {
    const m = await c.museum();
    const pi = (await c.create(m)).body.providerInvoiceId;
    assert.equal((await c.check(pi)).body.state, "pending");
    wire.pay(pi);
    const ev = succeededEvent(pi);
    const res = await Promise.all([...Array.from({ length: 5 }, () => c.webhook(ev)), ...Array.from({ length: 5 }, () => c.check(pi))]);
    assert.deepEqual(res.map(r => r.status), res.map(() => 200));
    assert.ok(res.slice(5).every(r => r.body.paid === true && r.body.slug === m.slug));
    const inv = await store.invoices(m.id);
    assert.deepEqual(inv.map(i => i.state), ["paid"]);
    assert.ok(await store.published(m.id));
    assert.equal((await c.webhook(ev)).status, 200, "a late replay of the same event is harmless");
  });

  test(`[${name}] webhook authentication: missing, forged and stale signatures are refused`, { skip }, async () => {
    const ev = succeededEvent("pi_nothing");
    assert.equal((await c.webhook(ev, { header: "" })).status, 400);
    assert.equal((await c.webhook(ev, { secret: "whsec_wrong" })).status, 400);
    assert.equal((await c.webhook(ev, { t: Math.floor(Date.now() / 1000) - 600 })).status, 400);
    assert.equal((await c.webhook(ev, { header: "t=1,v1=zz" })).status, 400);
    assert.equal((await c.webhook({ type: "endpoint.verification" })).status, 200, "Wire's verification ping is accepted");
  });

  test(`[${name}] wrong, missing or foreign amounts and currencies never publish`, { skip }, async () => {
    for (const patch of [{ amount: 1 }, { amount: undefined }, { amount: 9900.5 }, { currency: "USD" }]) {
      const m = await c.museum();
      const pi = (await c.create(m)).body.providerInvoiceId;
      wire.pay(pi, patch);
      const r = await c.check(pi);
      assert.equal(r.status, 400, JSON.stringify(patch)); // a refusal the customer can read, not a crash
      assert.match(r.body.error, /дүн багцын үнэтэй таарахгүй|дүн буруу|валют буруу/, JSON.stringify(patch));
      assert.equal(await store.published(m.id), null, JSON.stringify(patch));
      assert.deepEqual((await store.invoices(m.id)).map(i => i.state), ["pending"]);
    }
  });

  test(`[${name}] a payment opened for another invoice is refused; a mid-checkout tier change still publishes at the paid tier`, { skip }, async () => {
    const a = await c.museum(), b = await c.museum();
    const pa = (await c.create(a)).body.providerInvoiceId;
    await c.create(b);
    const bInvoice = (await store.invoices(b.id))[0].id;
    wire.pay(pa, { metadata: { ...wire.intents.get(pa).metadata, invoice_id: bInvoice } });
    assert.match((await c.check(pa)).body.error, /өөр нэхэмжлэх/);
    assert.equal(await store.published(a.id), null);

    // Changing the draft from 2D to 3D while paying a 2D invoice must never grant 3D, and must never strand the paid customer.
    const t = await c.museum("2d");
    const pt = (await c.create(t)).body.providerInvoiceId;
    assert.equal((await t.save(draft(t.id, t.slug, "3d"))).status, 200);
    wire.pay(pt);
    const res = await c.check(pt);
    assert.equal(res.status, 200);
    assert.equal(res.body.paid, true);
    assert.equal(res.body.tier, "2d");
    const pub = await store.published(t.id);
    assert.ok(pub);
    assert.equal(pub.tier, "2d");
    assert.equal(pub.config.tier, "2d");
  });

  test(`[${name}] provider timeouts and outages: bounded retries, then a clear error, never a second payment`, { skip }, async () => {
    const m = await c.museum();
    wire.faults["POST /payment_intents"] = [{ mode: "hang" }, { mode: "500" }];
    const r1 = await c.create(m);
    assert.equal(r1.status, 200, "recovered within the retries");
    const m2 = await c.museum();
    wire.faults["POST /payment_intents"] = [{ mode: "500" }, { mode: "500" }, { mode: "500" }];
    const r2 = await c.create(m2);
    assert.equal(r2.status, 502);
    assert.match(r2.body.error, /түр ажиллахгүй/);
    assert.equal(pisOf(m2).length, 0);
    const r3 = await c.create(m2); // Wire is back
    assert.equal(r3.status, 200);
    const m3 = await c.museum();
    wire.faults["POST /payment_intents"] = [{ mode: "500-after-create" }];
    const r4 = await c.create(m3);
    assert.equal(r4.status, 200);
    assert.equal(pisOf(m3).length, 1, "a lost answer is replayed, not repeated");
  });

  test(`[${name}] Wire payment created but not saved locally: still confirmed when paid`, { skip }, async () => {
    const m = await c.museum();
    wire.faults["POST /payment_intents/:id/confirm"] = [{ mode: "500" }, { mode: "500" }, { mode: "500" }];
    assert.equal((await c.create(m)).status, 502);
    const [pi] = pisOf(m);
    assert.ok(pi, "the intent exists at Wire");
    assert.equal((await store.invoices(m.id))[0].provider_invoice_id ?? null, null, "but not on our invoice");
    wire.pay(pi.id);
    assert.equal((await c.webhook(succeededEvent(pi.id))).status, 200);
    assert.ok(await store.published(m.id));
  });

  test(`[${name}] concurrent renewals extend the museum exactly once`, { skip }, async () => {
    const m = await c.museum();
    const pi = (await c.create(m)).body.providerInvoiceId;
    wire.pay(pi);
    await c.check(pi);
    const before = await store.published(m.id);
    const rs = await Promise.all(Array.from({ length: 6 }, () => c.renew(m.slug)));
    assert.equal(new Set(rs.map(r => r.body.providerInvoiceId)).size, 1);
    const rpi = rs[0].body.providerInvoiceId;
    assert.equal(wire.intents.get(rpi).amount, 4900);
    wire.pay(rpi, { amount: 4900 });
    await Promise.all(Array.from({ length: 8 }, () => c.check(rpi)));
    await c.webhook({ ...succeededEvent(rpi), data: { id: rpi } });
    const after = await store.published(m.id);
    assert.equal(Date.parse(after.paid_until) - Date.parse(before.published_at), 2 * STORAGE_DAYS * DAY);
  });

  test(`[${name}] a paid 2D or 1D gift becomes a palace for the difference; its link, its time and older payments stay right`, { skip }, async () => {
    const m = await c.museum("2d");
    const upgrade = token => c.upgrade({ ...m, token: token ?? m.token });
    assert.equal((await upgrade()).status, 400, "nothing is paid for yet");
    const first = (await c.create(m)).body.providerInvoiceId;
    wire.pay(first); await c.check(first);
    assert.equal((await upgrade(randomUUID())).status, 404, "only its owner");
    const rpi = (await c.renew(m.slug)).body.providerInvoiceId;
    wire.pay(rpi, { amount: 4900 }); await c.check(rpi);
    const until = (await store.published(m.id)).paid_until;

    const up = await upgrade();
    assert.equal(up.status, 200, JSON.stringify(up.body));
    const price = upgradePrice("2d", promoActive());
    assert.equal(up.body.amountMnt, price); assert.equal(wire.intents.get(up.body.providerInvoiceId).amount, price); assert.ok(price <= 5000);
    assert.equal((await store.published(m.id)).tier, "2d", "not before the money");
    assert.equal((await upgrade()).body.providerInvoiceId, up.body.providerInvoiceId, "pressed twice, one payment");
    wire.pay(up.body.providerInvoiceId, { amount: price });
    await Promise.all(Array.from({ length: 4 }, () => c.check(up.body.providerInvoiceId)));
    const now = await store.published(m.id);
    assert.deepEqual([now.tier, now.config.tier, now.slug, Date.parse(now.paid_until)], ["3d", "3d", m.slug, Date.parse(until)]);

    // the first payment is asked about again (an old tab, a late webhook): the palace stays
    assert.equal((await c.check(first)).body.tier, "3d");
    await c.webhook(succeededEvent(first));
    assert.equal((await store.published(m.id)).tier, "3d");
    assert.equal((await upgrade()).body.alreadyPaid, true, "and it is not sold twice");
    assert.equal((await c.create(m)).status, 409, "nor sold down by an old draft");

    // the studio opens it as the palace, and what is changed there is live again
    const opened = await fetch(`${app.base}/api/museum?id=${m.id}`, { headers: { "x-edit-token": m.token, "x-real-ip": ip() } }).then(r => r.json());
    assert.equal(opened.draft.tier, "3d");
    assert.equal((await m.save({ ...opened.draft, letter: "шинэ" })).body.live, true);
  });

  test(`[${name}] production refuses the payment simulator`, { skip }, async () => {
    const m = await c.museum();
    const pi = (await c.create(m)).body.providerInvoiceId;
    assert.equal((await c.simulate(pi)).status, 400);
    assert.equal((await c.simulate("local_" + randomUUID())).status, 400);
    assert.equal(await store.published(m.id), null);
  });

  test(`[${name}] reconciliation confirms a payment nobody reported`, { skip }, async () => {
    const m = await c.museum();
    const pi = (await c.create(m)).body.providerInvoiceId;
    wire.pay(pi); // no webhook, no browser polling
    const r = await reconcile(app.base);
    assert.ok(await store.published(m.id), r.out);
  });
}

test("cutover: a payment that lands on the old store after the final copy is recovered on the new one", { skip: skipAll }, async () => {
  const dirA = mkdtempSync(path.join(tmpdir(), "lamour-old-")), dirB = mkdtempSync(path.join(tmpdir(), "lamour-new-"));
  const oldApp = await startApp({ ...baseEnv, LAMOUR_STORAGE: "json", LAMOUR_DATA_DIR: dirA });
  const c = appClient(oldApp.base);
  const m = await c.museum();
  const pi = (await c.create(m)).body.providerInvoiceId;
  // final copy taken (freeze); then the buyer pays and the webhook still reaches the old instance
  mkdirSync(path.join(dirB, ".lamour-data"), { recursive: true });
  writeFileSync(path.join(dirB, ".lamour-data", "db.json"), readFileSync(path.join(dirA, ".lamour-data", "db.json")));
  wire.pay(pi);
  assert.equal((await c.webhook(succeededEvent(pi))).status, 200);
  oldApp.stop();
  const newApp = await startApp({ ...baseEnv, LAMOUR_STORAGE: "json", LAMOUR_DATA_DIR: dirB });
  try {
    assert.equal(await jsonStore(dirB).published(m.id), null, "the new store missed it");
    await reconcile(newApp.base);
    assert.ok(await jsonStore(dirB).published(m.id), "reconciliation recovered it");
  } finally {
    newApp.stop();
    for (const d of [dirA, dirB]) rmSync(d, { recursive: true, force: true });
  }
});

test("webhook endpoint fails closed without its secret", { skip: skipAll }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "lamour-nosecret-"));
  const a = await startApp({ ...baseEnv, WIRE_WEBHOOK_SECRET: "", LAMOUR_STORAGE: "json", LAMOUR_DATA_DIR: dir });
  try {
    assert.equal((await appClient(a.base).webhook(succeededEvent("pi_x"))).status, 503);
  } finally {
    a.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

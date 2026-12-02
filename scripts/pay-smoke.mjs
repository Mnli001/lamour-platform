// Real-money payment smoke test against a deployed staging site that has PAYMENT_TEST_PRICE_MNT set.
//   node scripts/pay-smoke.mjs https://staging.example.com [1d|2d|3d]
// Creates a throwaway draft, opens its invoice, saves the QPay QR as a PNG, waits for a person to pay
// it in their bank app, then checks that the gift went live. The script never pays anything itself.
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import QRCode from "qrcode";

const MAX_TEST_MNT = 1000;
const base = (process.argv[2] || "").replace(/\/$/, "");
const tier = process.argv[3] || "1d";
if (!/^https?:\/\//.test(base) || !["1d", "2d", "3d"].includes(tier)) {
  console.error("usage: node scripts/pay-smoke.mjs <site url> [1d|2d|3d]");
  process.exit(2);
}

const post = (p, body) => fetch(base + p, { method: "POST", headers: { "content-type": "application/json", origin: base }, body: JSON.stringify(body) })
  .then(async r => ({ status: r.status, body: await r.json().catch(() => ({})) }));
const fail = msg => { console.error("FAIL:", msg); process.exit(1); };

const id = `mus_paytest_${randomUUID().slice(0, 8)}`, slug = id.replace(/_/g, "-"), editToken = randomUUID();
const draft = {
  v: 2, id, tier, slug, him: "Test", her: "Pay", start: "", letter: "Payment smoke test, safe to delete.", creatorRole: "him", giftMode: false,
  look: { skinHim: 0, skinHer: 0, hairHim: 0, hairHer: 0, dress: 0, suit: 0 },
  frames: Array.from({ length: 12 }, () => ({ title: "", date: "", desc: "", mediaType: null, mediaUrl: "" })),
  sculpt: Array.from({ length: 3 }, () => ({ title: "", sub: "", desc: "" })),
};

const saved = await post("/api/museum", { draft, editToken });
if (saved.status !== 200) fail(`draft not saved: ${saved.status} ${JSON.stringify(saved.body)}`);
const savedSlug = saved.body.slug || slug;

const inv = await post("/api/qpay", { action: "create_invoice", museumId: id, editToken });
if (inv.status !== 200) fail(`invoice not created: ${inv.status} ${JSON.stringify(inv.body)}`);
// Safety: never show a payable link for a real price. An unpaid intent expires at Wire after 1 h.
if (!(inv.body.amountMnt <= MAX_TEST_MNT)) fail(`amount is ${inv.body.amountMnt}₮, not a test price: is PAYMENT_TEST_PRICE_MNT set on this site? Nothing to pay.`);
if (!inv.body.qrText) fail("no QPay QR: the site has no WIRE_API_KEY (simulated payments only)");

const png = path.join(tmpdir(), `pay-smoke-${savedSlug}.png`);
await QRCode.toFile(png, inv.body.qrText, { width: 600, margin: 2 });
console.log(`\nGift ${savedSlug} (${tier}), invoice ${inv.body.providerInvoiceId}, amount ${inv.body.amountMnt}₮`);
console.log(`QPay QR (scan with a bank app): ${png}`);
console.log(`Bank apps: ${inv.body.banks.map(b => b.name).join(", ")}\n`);
console.log(await QRCode.toString(inv.body.qrText, { type: "terminal", small: true }));
console.log("Waiting for the payment (up to 30 min)…");

const deadline = Date.now() + 30 * 60_000;
let state = "pending";
while (Date.now() < deadline) {
  await new Promise(r => setTimeout(r, 5000));
  const c = await post("/api/qpay", { action: "check_payment", providerInvoiceId: inv.body.providerInvoiceId });
  if (c.status !== 200) { console.log(`  check ${c.status}, retrying`); continue; }
  state = c.body.state;
  if (state !== "pending") break;
}
if (state !== "paid") fail(`payment ended as "${state}"`);

const page = await fetch(`${base}/s/${savedSlug}`);
if (page.status !== 200) fail(`paid, but the gift page answers ${page.status}`);
console.log(`PASS: paid ${inv.body.amountMnt}₮ and ${base}/s/${savedSlug} is live.`);

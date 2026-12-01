#!/usr/bin/env node
/*
 * Makes sure no successful payment is lost (after a storage cutover, an outage or a missed webhook).
 * Lists the succeeded payments at Wire.mn for the last N days and asks the live site to confirm each one.
 * The site re-fetches every payment from Wire itself and confirms it in one database transaction, so
 * payments already confirmed are untouched and this script can never mark anything paid on its own.
 *
 *   node --env-file=<file with WIRE_API_KEY> scripts/reconcile-pending.mjs https://<site> [days=3]
 *
 * Safe to run any number of times. Exit 1 if any payment could not be confirmed (see the printed reason).
 */
const site = process.argv[2]?.replace(/\/$/, "");
const days = Number(process.argv[3] ?? 3);
const key = process.env.WIRE_API_KEY;
const base = process.env.WIRE_BASE_URL || "https://api.wire.mn/v1";
if (!site || !key || !(days > 0)) {
  console.error("usage: node --env-file=<secrets file> scripts/reconcile-pending.mjs https://<site> [days]");
  process.exit(2);
}

const since = Math.floor(Date.now() / 1000) - days * 86_400;
const succeeded = [];
// newest first; stop paging once past the window
for (let after = null; ;) {
  const url = `${base}/payment_intents?limit=100${after ? `&starting_after=${after}` : ""}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) { console.error(`Wire list failed: ${res.status}`); process.exit(1); }
  const page = await res.json();
  for (const pi of page.data) if (pi.created >= since && pi.status === "succeeded") succeeded.push(pi.id);
  const last = page.data.at(-1);
  if (!page.has_more || !last || last.created < since) break;
  after = last.id;
}

let confirmed = 0, failed = 0;
for (const id of succeeded) {
  const res = await fetch(`${site}/api/qpay`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "check_payment", providerInvoiceId: id }),
    signal: AbortSignal.timeout(30_000),
  }).catch(() => null);
  const body = res ? await res.json().catch(() => ({})) : {};
  if (res?.ok && body.paid) { confirmed++; console.log(`${id}: paid -> /s/${body.slug}`); }
  else { failed++; console.log(`${id}: NOT confirmed (${res ? res.status : "network"} ${body.error ?? body.state ?? ""})`); }
  await new Promise(r => setTimeout(r, 300)); // stay under the endpoint's rate limit
}
console.log(`succeeded at Wire in the last ${days} days: ${succeeded.length}; confirmed on the site: ${confirmed}; not confirmed: ${failed}`);
process.exit(failed ? 1 : 0);

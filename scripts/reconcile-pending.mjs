#!/usr/bin/env node
/*
 * After the storage cutover: asks the live site to re-check every payment still pending in the
 * database. A payment completed at Wire.mn while the old site was being switched off (its webhook or
 * return page answered by the old instance) is confirmed here; the server re-verifies each one with
 * Wire.mn itself, so this script can never mark anything paid on its own.
 *
 *   node --env-file=<secrets file> scripts/reconcile-pending.mjs https://<site>
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY only to list the pending invoices.
 * Safe to run any number of times.
 */
const site = process.argv[2]?.replace(/\/$/, "");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!site || !url || !key) {
  console.error("usage: node --env-file=<secrets file> scripts/reconcile-pending.mjs https://<site>");
  process.exit(2);
}
const { createClient } = await import("@supabase/supabase-js");
const sb = createClient(url, key, { auth: { persistSession: false } });
const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
const { data, error } = await sb.from("qpay_invoices").select("provider_invoice_id").eq("state", "pending").gte("created_at", since).like("provider_invoice_id", "pi_%");
if (error) { console.error(error.message); process.exit(1); }

let paid = 0, failed = 0;
for (const { provider_invoice_id } of data) {
  const res = await fetch(`${site}/api/qpay`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "check_payment", providerInvoiceId: provider_invoice_id }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) { failed++; console.log(`${provider_invoice_id}: ${res.status} ${body.error ?? ""}`); }
  else if (body.paid) { paid++; console.log(`${provider_invoice_id}: confirmed -> /s/${body.slug}`); }
  await new Promise(r => setTimeout(r, 300)); // stay under the endpoint's rate limit
}
console.log(`checked ${data.length}, newly confirmed or already paid ${paid}, errors ${failed}`);
process.exit(failed ? 1 : 0);

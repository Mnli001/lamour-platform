#!/usr/bin/env node
/*
 * Rollback that keeps customer data: writes the Supabase database back out as a db.json the JSON store
 * reads, including every museum, payment and renewal created after the migration.
 *
 *   node --env-file=<file with NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY> \
 *        scripts/export-postgres-to-json.mjs --out <dir>
 *
 * Run it with the site in LAMOUR_READ_ONLY=1, then point the app back at the JSON store
 * (remove the Supabase variables, set LAMOUR_STORAGE=json) with the exported file as LAMOUR_DATA_DIR/.lamour-data/db.json.
 * The output holds customer data, so --out must be outside the repo or in a git-ignored folder.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { refuseTrackedFolder, buildMigration } from "./migrate-json-to-postgres.mjs";

const iso = v => (v == null ? undefined : new Date(v).toISOString());

/** Pure: database rows -> the JSON store's shape. Exported for tests. */
export function rowsToStore(museums, invoices, published) {
  const store = { museums: {}, invoices: {}, published: {} };
  for (const m of museums) {
    store.museums[m.id] = {
      id: m.id, slug: m.slug ?? "", draft: m.draft, edit_token_hash: m.edit_token_hash,
      ...(m.recovery_phone ? { recovery_phone: m.recovery_phone } : {}),
      ...(m.recovery_email ? { recovery_email: m.recovery_email } : {}),
      created_at: iso(m.created_at), updated_at: iso(m.updated_at),
    };
  }
  for (const i of invoices) {
    store.invoices[i.id] = {
      id: i.id, museum_id: i.museum_id,
      ...(i.provider_invoice_id ? { provider_invoice_id: i.provider_invoice_id } : {}),
      ...(i.checkout_url ? { checkout_url: i.checkout_url } : {}),
      ...(i.provider_payment_id ? { provider_payment_id: i.provider_payment_id } : {}),
      tier: i.tier, amount_mnt: i.amount_mnt, state: i.state,
      ...(i.kind === "renew" ? { kind: "renew" } : {}),
      ...(i.paid_at ? { paid_at: iso(i.paid_at) } : {}),
      created_at: iso(i.created_at),
    };
  }
  for (const p of published) {
    store.published[p.slug] = {
      slug: p.slug, museum_id: p.museum_id, invoice_id: p.invoice_id, tier: p.tier, payment_state: "paid",
      config: p.config, published_at: iso(p.published_at),
      ...(p.paid_until ? { paid_until: iso(p.paid_until) } : {}),
    };
  }
  return store;
}

async function fetchAll(sb, table, columns) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from(table).select(columns).order(table === "published_museums" ? "slug" : "id").range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

if (process.argv[1] && path.basename(process.argv[1]) === "export-postgres-to-json.mjs") {
  const [flag, outDir] = process.argv.slice(2);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (flag !== "--out" || !outDir || !url || !key) {
    console.error("usage: node --env-file=<secrets file> scripts/export-postgres-to-json.mjs --out <dir>");
    process.exit(2);
  }
  refuseTrackedFolder(outDir);
  const { createClient } = await import("@supabase/supabase-js");
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const store = rowsToStore(
    await fetchAll(sb, "museums", "*"),
    await fetchAll(sb, "qpay_invoices", "*"),
    await fetchAll(sb, "published_museums", "*"),
  );
  // the exported file must itself pass the same checks a migration applies
  const check = buildMigration(store);
  for (const e of check.errors) console.log("ERROR:", e);
  if (check.errors.length) process.exit(1);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, "db.json"), JSON.stringify(store, null, 2));
  console.log(`museums ${check.counts.museums}, invoices ${check.counts.invoices}, published ${check.counts.published} -> ${path.join(outDir, "db.json")}`);
}

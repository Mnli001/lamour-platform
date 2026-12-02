#!/usr/bin/env node
/*
 * Moves the JSON store (.lamour-data/db.json) into the Supabase schema (supabase/schema.sql).
 *
 *   node scripts/migrate-json-to-postgres.mjs <db.json>               dry run: validate and report, writes nothing
 *   node scripts/migrate-json-to-postgres.mjs <db.json> --out <dir>   also writes migrate.sql and rollback.sql
 *
 * It never connects to a database. migrate.sql is one transaction: rows are written with their original
 * ids, slugs, token hashes, payment records and dates; a check at the end compares what is in the
 * database with what was in the file and aborts the whole transaction on any difference.
 * Re-running with a newer copy (the final copy taken during the cutover freeze) brings the database up
 * to that copy. Both files refuse to run once the database has activity newer than the file.
 * rollback.sql is only for a migration that never went live; after that, roll back with
 * scripts/export-postgres-to-json.mjs, which keeps everything created since. Output holds customer
 * data, so --out must be outside the repo or in a git-ignored folder. Exit code 1 on any error.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { matchesMuseumContract, isGiftSlug, PRICES_MNT, TIERS } from "../src/lib/museum-contract.mjs";
import { RENEW_PRICES_MNT } from "../src/lib/site.ts";

const CONTRACT_KEYS = ["v", "id", "tier", "slug", "him", "her", "start", "letter", "creatorRole", "giftMode", "look", "frames", "sculpt"];
const HASH = /^[0-9a-f]{64}$/;
const iso = v => typeof v === "string" && Number.isFinite(Date.parse(v));

/** Output holds customer data: inside the repo, only a folder git ignores is allowed. Exported for the export script. */
export function refuseTrackedFolder(dir) {
  const repo = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
  const target = path.resolve(dir);
  if (path.relative(repo, target).startsWith("..")) return;
  if (spawnSync("git", ["check-ignore", "-q", path.join(target, "probe.sql")], { cwd: repo }).status !== 0) {
    console.error(`Refusing to write customer data to ${target}: git would commit it. Use a folder outside the repo, or under .lamour-data/.`);
    process.exit(1);
  }
}

/** Pure: validates a parsed db.json and builds the SQL. Exported for tests. */
export function buildMigration(store) {
  const errors = [], warnings = [];
  const museums = Object.entries(store?.museums ?? {}), invoices = Object.entries(store?.invoices ?? {}), published = Object.entries(store?.published ?? {});
  const contractOnly = (d, where) => {
    const extra = Object.keys(d ?? {}).filter(k => !CONTRACT_KEYS.includes(k));
    if (extra.length) warnings.push(`${where}: dropped keys not in the contract: ${extra.join(", ")}`);
    return Object.fromEntries(CONTRACT_KEYS.map(k => [k, d?.[k]]));
  };

  const M = [], seenSlug = new Map();
  for (const [key, m] of museums) {
    const where = `museum ${key}`;
    if (!m || m.id !== key) { errors.push(`${where}: id does not match its key`); continue; }
    if (!matchesMuseumContract(m.draft)) errors.push(`${where}: draft does not match the museum contract`);
    if (m.draft?.id !== m.id) errors.push(`${where}: draft.id differs from id`);
    const slug = m.slug || null;
    if ((m.draft?.slug || null) !== slug) errors.push(`${where}: slug differs from draft.slug`);
    if (slug && !isGiftSlug(slug)) errors.push(`${where}: invalid slug "${slug}"`);
    if (slug && seenSlug.has(slug)) errors.push(`${where}: slug "${slug}" also used by ${seenSlug.get(slug)}`);
    if (slug) seenSlug.set(slug, m.id);
    if (!HASH.test(m.edit_token_hash ?? "")) errors.push(`${where}: edit_token_hash is not a sha-256 hex`);
    if (!iso(m.created_at) || !iso(m.updated_at)) warnings.push(`${where}: missing timestamps, using now()`);
    M.push({ id: m.id, slug, draft: contractOnly(m.draft, where), hash: m.edit_token_hash, phone: m.recovery_phone || null, email: m.recovery_email || null,
      created: iso(m.created_at) ? m.created_at : null, updated: iso(m.updated_at) ? m.updated_at : null });
  }
  const museumById = new Map(M.map(m => [m.id, m]));

  const I = [], seenProvider = new Set(), seenPayment = new Set();
  for (const [key, i] of invoices) {
    const where = `invoice ${key}`;
    if (!i || i.id !== key) { errors.push(`${where}: id does not match its key`); continue; }
    if (!museumById.has(i.museum_id)) errors.push(`${where}: museum ${i.museum_id} does not exist`);
    if (!TIERS.includes(i.tier)) errors.push(`${where}: invalid tier`);
    if (!["pending", "paid", "cancelled"].includes(i.state)) errors.push(`${where}: invalid state`);
    const kind = i.kind === "renew" ? "renew" : "publish";
    const expected = (kind === "renew" ? RENEW_PRICES_MNT : PRICES_MNT)[i.tier];
    const amount = Number.isInteger(i.amount_mnt) && i.amount_mnt > 0 ? i.amount_mnt : expected;
    if (amount !== i.amount_mnt) warnings.push(`${where}: amount_mnt missing, using the ${kind} price ${expected}`);
    // an attempt still being opened at Wire has no provider id yet; a paid one always has
    if (!i.provider_invoice_id && i.state === "paid") errors.push(`${where}: paid without provider_invoice_id`);
    if (i.provider_invoice_id && seenProvider.has(i.provider_invoice_id)) errors.push(`${where}: provider_invoice_id repeated`);
    if (i.provider_invoice_id) seenProvider.add(i.provider_invoice_id);
    if (i.checkout_url != null && !String(i.checkout_url).startsWith("https://")) errors.push(`${where}: checkout_url is not https`);
    if (i.provider_payment_id) {
      if (seenPayment.has(i.provider_payment_id)) errors.push(`${where}: provider_payment_id repeated`);
      seenPayment.add(i.provider_payment_id);
    }
    if (i.state === "paid" && (!iso(i.paid_at) || !i.provider_payment_id)) errors.push(`${where}: paid without paid_at or provider_payment_id`);
    I.push({ id: i.id, museum: i.museum_id, provider: i.provider_invoice_id || null, checkout: i.checkout_url || null, payment: i.provider_payment_id || null, tier: i.tier, kind, amount,
      state: i.state, paid: i.state === "paid" ? i.paid_at : null, created: iso(i.created_at) ? i.created_at : null });
  }
  const invoiceById = new Map(I.map(i => [i.id, i]));

  const P = [], seenMuseum = new Set();
  for (const [key, p] of published) {
    const where = `published ${key}`;
    if (!p || p.slug !== key) { errors.push(`${where}: slug does not match its key`); continue; }
    const mus = museumById.get(p.museum_id), inv = invoiceById.get(p.invoice_id);
    if (!mus) errors.push(`${where}: museum ${p.museum_id} does not exist`);
    else if (mus.slug !== p.slug) errors.push(`${where}: museum's slug is "${mus.slug}"`);
    if (seenMuseum.has(p.museum_id)) errors.push(`${where}: museum published twice`);
    seenMuseum.add(p.museum_id);
    if (!inv) errors.push(`${where}: invoice ${p.invoice_id} does not exist`);
    else if (inv.state !== "paid" || inv.museum !== p.museum_id || inv.tier !== p.tier) errors.push(`${where}: invoice is not a paid invoice of this museum and tier`);
    if (!matchesMuseumContract(p.config)) errors.push(`${where}: config does not match the museum contract`);
    if (p.config?.id !== p.museum_id || p.config?.slug !== p.slug || p.config?.tier !== p.tier || p.config?.giftMode !== true) errors.push(`${where}: config id/slug/tier/giftMode inconsistent`);
    if (!iso(p.published_at)) errors.push(`${where}: published_at missing`);
    if (p.paid_until != null && !(iso(p.paid_until) && Date.parse(p.paid_until) > Date.parse(p.published_at))) errors.push(`${where}: paid_until is not after published_at`);
    P.push({ slug: p.slug, museum: p.museum_id, invoice: p.invoice_id, tier: p.tier, config: contractOnly(p.config, where), published: p.published_at, until: p.paid_until ?? null });
  }

  // Phase 3 media records (needs migration 005). Files without a record are recorded again when their
  // museum is next opened, so these carry ownership over early rather than being the only copy of it.
  const D = [];
  for (const [key, d] of Object.entries(store?.media ?? {})) {
    const where = `media ${key}`;
    if (!d || d.name !== key || !/^[0-9]{10,16}-[0-9a-f]{16}\.(webp|jpg|png|gif|avif|mp4|webm|mov)$/.test(key)) { errors.push(`${where}: invalid name`); continue; }
    if (!museumById.has(d.museum_id) && !HASH.test(d.owner_token_hash ?? "")) errors.push(`${where}: no museum and no owner`);
    if (!HASH.test(d.owner_token_hash ?? "") || !HASH.test(d.sha256 ?? "") || !(d.bytes > 0) || !iso(d.created_at)) errors.push(`${where}: incomplete record`);
    D.push(d);
  }
  const counts = { museums: M.length, invoices: I.length, published: P.length, media: D.length };
  if (errors.length) return { errors, warnings, counts, sql: null, rollbackSql: null };

  // Literals: dollar quotes need no escaping; a tag that appears in the text itself is refused.
  const TAG = "$lamour$";
  const lit = v => {
    if (v === null || v === undefined) return "null";
    const s = typeof v === "string" ? v : JSON.stringify(v);
    if (s.includes(TAG)) throw new Error(`text contains ${TAG}`);
    return TAG + s + TAG;
  };
  const ts = v => (v ? `${lit(v)}::timestamptz` : "now()");
  const list = vals => vals.length ? vals.map(lit).join(", ") : "null";
  // The newest moment the file knows about. A database row after it means the site already runs on
  // Postgres, and re-running (or rolling back) would overwrite real customer activity.
  const stamps = [...M.flatMap(m => [m.created, m.updated]), ...I.flatMap(i => [i.created, i.paid]), ...P.map(p => p.published)].filter(Boolean);
  const asOf = lit(new Date(stamps.length ? Math.max(...stamps.map(Date.parse)) : 0).toISOString());
  const guard = msg => `do $guard$ begin if exists (select 1 from public.museums where updated_at > ${asOf}::timestamptz)` +
    ` or exists (select 1 from public.qpay_invoices where created_at > ${asOf}::timestamptz or paid_at > ${asOf}::timestamptz)` +
    ` or exists (select 1 from public.published_museums where published_at > ${asOf}::timestamptz)` +
    ` then raise exception '${msg}'; end if; end $guard$;`;

  const sql = [
    "-- Generated by scripts/migrate-json-to-postgres.mjs. One transaction; aborts entirely on any check failure.",
    "begin;",
    "lock table public.museums, public.qpay_invoices, public.published_museums in exclusive mode;",
    // a database built from an earlier schema.sql has a trigger that ignores this flag: bring it up to date
    "create or replace function public.touch_museum() returns trigger language plpgsql set search_path = '' as $fn$ begin if current_setting('lamour.migrating', true) is distinct from 'on' then new.updated_at := now(); end if; return new; end; $fn$;",
    "set local lamour.migrating = 'on';",
    guard("the database has activity newer than this file: do not overwrite it"),
    ...M.map(m => `insert into public.museums (id, slug, draft, edit_token_hash, recovery_phone, recovery_email, created_at, updated_at) values (${lit(m.id)}, ${lit(m.slug)}, ${lit(m.draft)}::jsonb, ${lit(m.hash)}, ${lit(m.phone)}, ${lit(m.email)}, ${ts(m.created)}, ${ts(m.updated)}) on conflict (id) do update set slug = excluded.slug, draft = excluded.draft, edit_token_hash = excluded.edit_token_hash, recovery_phone = excluded.recovery_phone, recovery_email = excluded.recovery_email, created_at = excluded.created_at, updated_at = excluded.updated_at;`),
    ...I.map(i => `insert into public.qpay_invoices (id, museum_id, provider_invoice_id, checkout_url, provider_payment_id, tier, kind, amount_mnt, state, paid_at, created_at) values (${lit(i.id)}, ${lit(i.museum)}, ${lit(i.provider)}, ${lit(i.checkout)}, ${lit(i.payment)}, ${lit(i.tier)}, ${lit(i.kind)}, ${i.amount}, ${lit(i.state)}, ${i.paid ? ts(i.paid) : "null"}, ${ts(i.created)}) on conflict (id) do update set provider_invoice_id = excluded.provider_invoice_id, checkout_url = excluded.checkout_url, provider_payment_id = excluded.provider_payment_id, amount_mnt = excluded.amount_mnt, state = excluded.state, paid_at = excluded.paid_at;`),
    ...P.map(p => `insert into public.published_museums (slug, museum_id, invoice_id, tier, payment_state, config, published_at, paid_until) values (${lit(p.slug)}, ${lit(p.museum)}, ${lit(p.invoice)}, ${lit(p.tier)}, 'paid', ${lit(p.config)}::jsonb, ${ts(p.published)}, ${p.until ? ts(p.until) : "null"}) on conflict (slug) do update set invoice_id = excluded.invoice_id, tier = excluded.tier, config = excluded.config, published_at = excluded.published_at, paid_until = excluded.paid_until;`),
    ...D.map(d => `insert into public.media (name, museum_id, owner_token_hash, mime, bytes, sha256, created_at, deleted_at) values (${lit(d.name)}, ${lit(d.museum_id)}, ${lit(d.owner_token_hash)}, ${lit(d.mime)}, ${Number(d.bytes)}, ${lit(d.sha256)}, ${ts(d.created_at)}, ${d.deleted_at ? ts(d.deleted_at) : "null"}) on conflict (name) do nothing;`),
    "do $check$ begin",
    M.length ? `  if (select count(*) from public.museums m join (values ${M.map(m => `(${lit(m.id)}, ${lit(m.hash)})`).join(", ")}) v(id, h) on m.id = v.id and m.edit_token_hash = v.h) <> ${M.length} then raise exception 'museums differ from the JSON file'; end if;` : "",
    I.length ? `  if (select count(*) from public.qpay_invoices i join (values ${I.map(i => `(${lit(i.id)}, ${lit(i.state)}, ${lit(i.museum)})`).join(", ")}) v(id, s, m) on i.id = v.id and i.state::text = v.s and i.museum_id = v.m) <> ${I.length} then raise exception 'invoices differ from the JSON file'; end if;` : "",
    P.length ? `  if (select count(*) from public.published_museums p join (values ${P.map(p => `(${lit(p.slug)}, ${lit(p.museum)}, ${lit(p.invoice)})`).join(", ")}) v(s, m, i) on p.slug = v.s and p.museum_id = v.m and p.invoice_id = v.i) <> ${P.length} then raise exception 'published museums differ from the JSON file'; end if;` : "",
    "end $check$;",
    "commit;",
    "",
  ].filter(Boolean).join("\n");

  const rollbackSql = [
    "-- Generated by scripts/migrate-json-to-postgres.mjs. Undoes a migration that never went live.",
    "-- After going live it refuses; use scripts/export-postgres-to-json.mjs, which keeps new data.",
    "begin;",
    "lock table public.museums, public.qpay_invoices, public.published_museums in exclusive mode;",
    guard("the database has activity newer than the migrated file: export it with scripts/export-postgres-to-json.mjs instead"),
    `delete from public.published_museums where slug in (${list(P.map(p => p.slug))});`,
    `delete from public.qpay_invoices where id in (${list(I.map(i => i.id))});`,
    `delete from public.museums where id in (${list(M.map(m => m.id))});`,
    "commit;",
    "",
  ].join("\n");

  return { errors, warnings, counts, sql, rollbackSql };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))) {
  const [file, flag, outDir] = process.argv.slice(2);
  if (!file || (flag && flag !== "--out") || (flag && !outDir)) {
    console.error("usage: node scripts/migrate-json-to-postgres.mjs <db.json> [--out <dir>]");
    process.exit(2);
  }
  const result = buildMigration(JSON.parse(readFileSync(file, "utf8")));
  console.log(`museums ${result.counts.museums}, invoices ${result.counts.invoices}, published ${result.counts.published}, media ${result.counts.media}`);
  for (const w of result.warnings) console.log("warning:", w);
  for (const e of result.errors) console.log("ERROR:", e);
  if (result.errors.length) { console.log("Nothing written. Fix the errors above first."); process.exit(1); }
  if (!outDir) { console.log("Dry run OK. Re-run with --out <dir> to write migrate.sql and rollback.sql."); process.exit(0); }
  refuseTrackedFolder(outDir);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, "migrate.sql"), result.sql);
  writeFileSync(path.join(outDir, "rollback.sql"), result.rollbackSql);
  console.log(`Wrote ${path.join(outDir, "migrate.sql")} and rollback.sql`);
}

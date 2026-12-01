#!/usr/bin/env node
/*
 * Runs one SQL file against the database in STAGING_DATABASE_URL (Supabase → Connect → Session pooler URI).
 * For staging only: production schema changes go through the Supabase SQL editor by a person.
 *
 *   node --env-file=.env.staging.local scripts/apply-sql.mjs supabase/migrations/003_payment_attempts.sql
 *
 * The file runs as written (its own begin/commit). Prints only the outcome, never the connection string.
 */
import { readFileSync } from "node:fs";
import postgres from "postgres";

const file = process.argv[2], url = process.env.STAGING_DATABASE_URL;
if (!file || !url || url.includes("YOUR_")) {
  console.error("usage: node --env-file=.env.staging.local scripts/apply-sql.mjs <file.sql>  (needs STAGING_DATABASE_URL)");
  process.exit(2);
}
const sql = postgres(url, { max: 1, ssl: "require", onnotice: () => {} });
try {
  await sql.unsafe(readFileSync(file, "utf8")).simple();
  console.log(`applied ${file}`);
} catch (err) {
  console.error(`failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await sql.end();
}

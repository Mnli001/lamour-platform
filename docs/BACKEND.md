# Backend: architecture, verified findings, measurements, rollback (Phase 6)

## Architecture

A modular monolith: Next.js route handlers → one data layer with two interchangeable stores (Supabase/Postgres, or a JSON file on the volume) → external providers (Wire.mn payments, Cloudflare R2 media). There are no new services, queues or caches outside the process.

```
src/app/api/*/route.ts     parse (bounded body, validation) → authorize → call the data layer → fixed responses
src/proxy.ts               CSRF (cross-site writes refused), security headers, CSP          (Phase 4)
src/lib/http.ts            bounded body reading, body error responses                        (Phase 4)
src/lib/admin.ts csrf.ts   admin sessions, cross-site checks                                 (Phase 4)
src/lib/rate-limit.ts      in memory + Postgres counters                                     (Phase 4)
src/lib/ops.ts             redacted logs, security events, backups, disk                     (Phase 4)
src/lib/config-check.ts    production configuration check (health)                           (Phase 4)
src/lib/wire.ts            payment provider: attempts, verification, webhooks                (Phase 2)
src/lib/r2.ts media-guard  storage provider, signed links, content checks                    (Phase 3)
src/lib/supabase.ts        re-exports the data layer (every existing import still works)
src/lib/db/
  core.ts                  Supabase client (per-call time limit, pause after a hang), shared errors
  json-store.ts            JSON file store: versioned cache, atomic write, write queue, backups
  museums.ts               drafts, gift links, ownership, published gifts
  payments.ts              payment attempts, provider ids, confirmation and publishing
  media.ts                 media ownership, quotas, cleanup
  admin.ts                 dashboard snapshot, admin sessions
supabase/                  schema.sql + migrations 003–007 (RLS on every table, service role only)
```

Before Phase 6 the data layer was one 902-line `supabase.ts`. It was split along its existing sections with no behaviour change, verified by the full suite before any fix was made.

## Verified findings (this phase)

| Severity | Finding | Evidence | Fix |
|---|---|---|---|
| Medium | **Ownership race on museum creation.** The route checked the token, then upserted in a second call. 12 concurrent creations of one new id all answered 200; the last write replaced the owner's token hash. | `tests/integrity.test.mjs` failed before the fix (`statuses: 200 ×12`) | `save_museum()` (migration 007): owner check, link rules, write and live gift update in one transaction under the row lock. JSON store does the same inside its write queue. Now exactly one creator wins; the others get 403. |
| Medium | **Repeat payment for a paid gift.** `create_invoice` did not check publication. Paying again charged twice and reset the storage period (renewed days lost). | code path; test added | Refused (409) when already paid at the same tier; a tier upgrade is still a new purchase. |
| Medium | **Requests hang indefinitely when the database hangs.** The Supabase client had no time limit. | test: a save waited more than 60 s (test aborted) | 8 s limit per call; after a timeout, calls fail at once for 10 s (no pile-up). The same request now ends in about 8–10 s with a fixed error. |
| Low | **JSON store parsed the whole file about 6 times per request.** Latency grows with the number of museums. | benchmark: edit p50 252 ms vs create 66 ms | Parsed once per file version (mtime/size/inode, one `stat` per call); writes work on a private copy. |
| Low | **Sequential database round trips** (token check twice, published lookup, separate link pre-check, separate live update). | benchmark on staging | One read for token + draft, published lookup in parallel, link check and live update folded into the save. |
| Low | **Draft and live gift could differ** if the process stopped between the two writes. | code path | Same transaction now (`p_live`). |
| Info | Refused database connection: the client retries reads 3 times (about 7 s). | measured | Kept: bounded, and it helps with short hiccups. |

Checked and found sound (with tests from earlier phases): payment confirmation only after server-side Wire verification (amount, currency, invoice) inside one locked transaction; webhook signature with a 5-minute window; duplicate and concurrent confirmations change nothing; uploads bounded and owned; signed media links; admin sessions revocable; `logout=all` needs a signed-in admin; RLS and grants on every table and function; every frequent query has an index.

## Measurements (`scripts/bench.mjs`, same parameters before and after)

Local production build on this machine. JSON store: 200 requests per call, 8 concurrent. Supabase staging + real R2: 100 per call, 8 concurrent. Times in ms.

| Call | JSON p50 before → after | JSON p95 | Supabase p50 before → after | Supabase p95 |
|---|---|---|---|---|
| Create museum | 66 → 81 | 172 → 105 | 325 → 328 | 392 → 458 |
| Edit own museum | 252 → 106 | 280 → 124 | 540 → 327 | 670 → 355 |
| Owner opens draft | 42 → 10 | 51 → 16 | 425 → 219 | 456 → 241 |
| Open missing gift | 16 → 10 | 23 → 15 | 218 → 214 | 303 → 247 |
| Upload 20 KB | 175 → 102 | 227 → 123 | 886 → 845 | 1438 → 1218 |

On staging each database round trip costs about 100 ms (network distance to the Supabase region), so removing round trips is what helps; create and upload are dominated by one write and the R2 upload. Single runs, one machine: treat differences under about 20% as noise. App memory after the JSON run: about 300 MB working set.

The benchmark creates `mus_bench_*` museums. After a staging run, delete them (and their `media` rows and R2 objects); a leftover newer row makes the JSON→Postgres migration test refuse to run, by design.

## Production requirements added by this phase

- Apply `supabase/migrations/007_atomic_save.sql` (after 006) **before** deploying this code on Supabase. Without it, every museum save fails (the app no longer has a fallback that skips the ownership lock).
- Nothing changes for the JSON store.

## Rollback

- Code: redeploy the previous commit. Migration 007 only adds a function; older code ignores it, so the database needs no rollback.
- To remove 007 anyway: `drop function public.save_museum(text, jsonb, text, text, text, integer, boolean);`, and only after the older code is running.
- Data written by the new code has the same shape as before (same tables and columns).

## Remaining technical debt

- Routes still call the data layer directly; a separate service layer was not added, because the routes are short and the rules now live in the database functions and `db/*`.
- In-process breaker and JSON cache are per instance (fine for one Railway instance; Supabase is the path to several).
- The `release_stale_slug` function (006) is no longer called; it can be dropped in a later migration.
- `unique (id, slug)` on museums plus the composite foreign key make PostgREST embedding ambiguous; queries use parallel calls instead.

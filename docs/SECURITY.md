# Security: architecture, production checklist, rotation, incident response

## Architecture after Phase 4

| Layer | Protection |
|---|---|
| Every request (`src/proxy.ts`; CSRF: `src/lib/csrf.ts`, called at the top of each POST route) | Cross-site POST refused (CSRF), using `Sec-Fetch-Site`/`Origin`. Exempt: the Wire and Telegram webhooks, checked by signature and secret, and the visit counter, which uses no cookie. CSP per page type, HSTS (production), `X-Frame-Options: SAMEORIGIN` + `frame-ancestors 'self'`, `Permissions-Policy` (camera/microphone/fullscreen for this site only), `nosniff`, `Referrer-Policy`, COOP. No `X-Powered-By`. |
| Admin (`src/lib/admin.ts`) | `ADMIN_KEY` is checked once (constant time). The browser then gets a random 256-bit session token (HttpOnly, Secure, SameSite=Strict, 12 h). Only its SHA-256 is stored (`admin_sessions`). Each sign-in issues a new token, logout revokes it on the server, and "sign out everywhere" revokes all. Sign-in is throttled per address (8 per 15 min) and globally (60 per hour). |
| Customers (edit token) | No accounts. The token stays in the link fragment (`#`), never in a query string, server log or Referer. It is sent in a header, stored as a SHA-256, and compared in constant time. New tokens are 130 bits; older 50-bit tokens still work. |
| Request bodies (`src/lib/http.ts`) | Size is capped before parsing: museum 256 KB, payment 16 KB, webhook 64 KB, admin 1–4 KB, uploads 15/35 MB, streamed. Text fields have length limits; ids and links are format-checked. |
| Rate limits (`src/lib/rate-limit.ts`) | In memory per instance, plus shared in Postgres (`rate_hit`, migration 006) when on Supabase. The client address comes only from `TRUSTED_IP_HEADER` (default `x-real-ip`, which Railway sets). `X-Forwarded-For` is ignored. |
| Errors and logs (`src/lib/ops.ts`) | Customers get fixed messages. Logs redact keys, tokens, signatures, JWTs, database URLs, emails, phone numbers and 64-hex hashes. Security events are one JSON line each (`level: "security"`), with the client address as a salted hash. |
| Database | RLS on every table. anon/authenticated have no table rights and execute no function. No `SECURITY DEFINER`; `search_path=''` everywhere. No dynamic SQL. |
| Media | Private R2 bucket with signed links and owner cookies (see [MEDIA.md](MEDIA.md)). Pre-Phase 3 files get owners once, from stored data (`scripts/backfill-media-owners.mjs`), never from a request. |
| Templates | Customer text always goes through `escapeHTML` or `textContent`. Media URLs allow only same-site paths or https, with no quotes or parentheses. postMessage checks both origin and source. |
| Multiplayer | Goes through this site's own relay (`/api/mp`), kept in memory. Room id = gift link + a 4-character code (32 letters and digits) from `crypto.getRandomValues`. A room keeps its host and its first guest: others are refused, and the same two get back in after a network drop. One address can open 40 rooms and try 40 codes in 10 minutes. A page that stops reading is dropped once 20 MB wait for it (64 KB each once all pages together have 64 MB waiting). Partner messages are checked for type, size (20 KB, voice 1.5 MB, song parts 16 KB), finite numbers and shallow nesting. Voice clips must be `data:audio`, so no URLs are fetched for a partner. |

### Rate limiting: options considered

| Option | Cost | Verdict |
|---|---|---|
| Redis (Railway add-on) | about $5+/month, one more service | not needed at one instance |
| Upstash Redis | free tier, then pay per request; new vendor and secrets | not needed |
| **Postgres (Supabase, already paid)** | $0; one RPC per limited request | **chosen** for shared limits |
| In memory | $0 | always on as the first layer; the only layer on the JSON store |

## Production checklist (do these before deploying Phase 4)

1. **Supabase migrations** in the SQL editor, in order: `005_media.sql`, `006_security.sql`. Check:
   `select count(*) from pg_proc where proname in ('reserve_media','rate_hit','release_stale_slug');` → 3.
2. **Freeze writes for the cutover**: `LAMOUR_READ_ONLY=1`. Then run `node scripts/backfill-media-owners.mjs` (dry run) and `--apply` with production variables, from a trusted machine. Unset read-only afterwards.
3. **R2 production bucket**:
   - Private, with no public access and no r2.dev URL.
   - API token limited to that bucket (Object Read & Write).
   - CORS: `GET`, `HEAD` and `PUT` (header `content-type`, for uploads) from the exact site origins, for example `https://lamour-platform-production.up.railway.app` and `https://lamour.mn`. Without it, 2D and 3D show no photos.
4. **Variables on Railway** (names only; values come from a password manager):

| Variable | Requirement |
|---|---|
| `MEDIA_SIGNING_SECRET` | 32+ random characters (`openssl rand -base64 48`) |
| `WIRE_WEBHOOK_SECRET` | from the Wire dashboard |
| `WIRE_API_KEY` | live secret key |
| `ADMIN_KEY` | 24+ random characters |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` | or `MEDIA_STORAGE=local` (volume) |
| `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | or `LAMOUR_STORAGE=json` |
| `NEXT_PUBLIC_APP_URL` | the public URL |
| `TRUSTED_IP_HEADER` | leave unset on Railway; `cf-connecting-ip` behind Cloudflare |

5. **After deploy**:
   - `/api/health` must answer `{"ok":true}`. A 503 means a critical setting is missing; the startup log names it, without its value.
   - Sign in to `/admin` once.
6. **Monitoring**:
   - Point an uptime monitor at `/api/health`.
   - In Railway logs, alert on `"level":"security"` lines with `admin_login_failed` (more than 20 an hour), `csrf_refused` and `admin_login_throttled`, and on `"type":"config"`.
7. **Backups**: Supabase daily backups (PITR on Pro). R2 objects carry SHA-256 metadata; use `--verify` monthly. Keep the volume's `db.json` daily copies while JSON is in use.

## Credential rotation

| Secret | How | Effect |
|---|---|---|
| `ADMIN_KEY` | Set a new value and redeploy. Then use "Бүх төхөөрөмжөөс гарах" (sign out everywhere), or `update admin_sessions set revoked_at = now() where revoked_at is null;` | Old sessions end at once (revoke); the old key stops working on redeploy. |
| `MEDIA_SIGNING_SECRET` | Set a new value and redeploy. | Signed media links (up to 7 h) and owner cookies stop working. Recipients reload and get new links; owners reopen the studio. Demo links an owner has shared (`/demo/<id>?v=`) stop for good: the studio gives a new one. No data changes. |
| `WIRE_WEBHOOK_SECRET` | Roll it in the Wire dashboard, set it on Railway, redeploy. | Webhooks in between fail. Return-page checks and `scripts/reconcile-pending.mjs` confirm any payment made meanwhile. |
| `WIRE_API_KEY` | Create a new key at Wire, set it, redeploy, then revoke the old one. | — |
| `R2_*` | Create a new bucket token, set it, redeploy, then delete the old token in Cloudflare. | — |
| `SUPABASE_SERVICE_ROLE_KEY` | Create a new secret key in Supabase (API Keys), set it, redeploy, then delete the old key. | — |
| Customer edit token (lost or leaked) | Not self-service yet. An admin sets a new `edit_token_hash` for that museum (SQL) and sends the owner a new link. | — |

## Incident response

1. **Contain**:
   - `LAMOUR_READ_ONLY=1` stops new drafts, uploads and invoices; confirmations keep working.
   - Rotate any secret that may be exposed (table above).
   - Revoke all admin sessions.
2. **Assess**:
   - Railway logs: `"level":"security"` lines (the hashed `who` groups one source's attempts) and `/admin` errors.
   - Supabase logs; R2 access via the Cloudflare dashboard.
3. **Recover**:
   - Database: Supabase restore, or `db.json` daily copies (admin backup download).
   - Media: R2, or the volume originals (`--pull` / `--verify`).
   - Payments: `scripts/reconcile-pending.mjs`.
4. **Tell affected customers** what happened and what they should do. Mongolian law on personal data applies to the recovery phone and email held in `museums`.
5. **Afterwards**: add a regression test for the cause to `tests/security.test.mjs`.

## Known limits (accepted for now)

- Script CSP uses `'unsafe-inline'`: every template is one inline script, and Next.js injects inline bootstrap. Every customer-text sink is escaped, and CSP still restricts all other sources. Moving to hashes or nonces is a follow-up.
- Multiplayer rooms live in one server process: a deploy or restart ends running sessions, and more than one instance would need a shared relay.
- Edit tokens are stored as unsalted SHA-256. New tokens have 130 bits, so a database leak cannot be brute-forced. The older 50-bit tokens could be, offline. Peppered hashing would mean rehashing tokens on next use, and media ownership records use the same hash.
- The global admin sign-in limit (60 per hour) lets someone flooding sign-in attempts keep the admin locked out for that hour. Normal operation is unaffected.
- Exported HTML files (download feature) run without the site's headers.

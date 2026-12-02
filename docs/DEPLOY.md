# Deploy checklist

Names only. Values live in the host's secret store, never in git. `/api/health` and the startup log
report what is missing (`src/lib/config-check.ts`).

## Environment variables (every `process.env` read in `src/`)

| Name | Production | Purpose |
|---|---|---|
| `NODE_ENV` | set by the host (`production`) | turns on the fail-closed checks |
| `NEXT_PUBLIC_SUPABASE_URL` | **required** (unless `LAMOUR_STORAGE=json`) | database |
| `SUPABASE_SERVICE_ROLE_KEY` | **required** (unless `LAMOUR_STORAGE=json`) | server-only database key; never prefix with `NEXT_PUBLIC_` |
| `LAMOUR_STORAGE` | optional | `json` = file store on the volume, only on purpose |
| `LAMOUR_DATA_DIR` | optional (required with JSON store or local media) | persistent volume path |
| `LAMOUR_READ_ONLY` | optional | `1` during a storage cutover |
| `R2_ACCESS_KEY_ID` | **required** (unless `MEDIA_STORAGE=local`) | private media bucket |
| `R2_SECRET_ACCESS_KEY` | **required** (unless `MEDIA_STORAGE=local`) | |
| `R2_BUCKET_NAME` | **required** (unless `MEDIA_STORAGE=local`) | |
| `R2_ACCOUNT_ID` or `R2_ENDPOINT` | **one required** (unless `MEDIA_STORAGE=local`) | |
| `MEDIA_STORAGE` | optional | `local` = files on the volume, only on purpose |
| `MEDIA_SERVE_FROM` | optional | `r2` only after `scripts/migrate-media-to-r2.mjs --verify` passes |
| `MEDIA_SIGNING_SECRET` | **required**, 32+ chars | signs media links and preview cookies |
| `WIRE_API_KEY` | **required** | payments |
| `WIRE_WEBHOOK_SECRET` | **required** | webhook signature; without it webhooks answer 503 |
| `WIRE_BASE_URL` | optional | Wire API origin override |
| `WIRE_TIMEOUT_MS` | optional | Wire call time limit |
| `ADMIN_KEY` | recommended, 24+ chars | `/admin`; under 12 chars the page stays locked |
| `NEXT_PUBLIC_APP_URL` | recommended | canonical origin for links, robots, sitemap; falls back to `https://lamour.mn` |
| `TRUSTED_IP_HEADER` | optional | client IP header set by the edge (default `x-real-ip`; Cloudflare: `cf-connecting-ip`) |

`NEXT_PUBLIC_*` values are baked in at build time: set them before `npm run build`.

## Database migrations

Run in this order, each once, by a person in the Supabase SQL editor (production) or with
`scripts/apply-sql.mjs` (staging only):

1. `supabase/schema.sql` (new database only)
2. `003_payment_attempts.sql`
3. `004_confirm_attach_race.sql`
4. `005_media.sql`
5. `006_security.sql`
6. `007_atomic_save.sql`
7. `008_character_avatar.sql`: ships with the character creator; apply only together with that code.

Each file is one transaction. None is idempotent (plain `create function` / `create table`): a second run
fails with "already exists" and changes nothing. 008 needs 007 (it replaces `valid_museum_config`
and adds a trigger on `published_museums`). After 008, changing a paid gift's appearance raises
`appearance_locked`, including through `save_museum(..., live)`. The app must handle that error.
`tests/deploy.test.mjs` applies 003 to 008 in order on embedded Postgres.

## Pre-deploy checks

- [ ] `npx tsc --noEmit`, `npm test` and `npm run build` pass on the commit being deployed
- [ ] every required variable above is set; `/api/health` shows no critical problem after deploy
- [ ] migrations applied up to the level the code expects (staging first, then production)
- [ ] the Wire webhook URL `https://<domain>/api/webhooks/wire` is registered
- [ ] the R2 bucket is private and its CORS allows GET from the site origin
- [ ] `/robots.txt` disallows `/s/`, `/renew/`, `/create`, `/api/`, `/admin`; `/sitemap.xml` lists only `/` and `/terms`
- [ ] `/favicon.ico` answers 200
- [ ] with the database down, `/s/<slug>` shows the Mongolian "service temporarily unavailable" page, with no error text

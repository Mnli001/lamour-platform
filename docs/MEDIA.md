# Customer media: storage, access, retention, recovery

## Where files live

| Mode | When | Files |
|---|---|---|
| `r2` | `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` and `R2_ACCOUNT_ID` (or `R2_ENDPOINT`) are set | a **private** R2 bucket, key `uploads/<name>`. The bucket has no public access and no public URL. |
| `local` | development, or production with `MEDIA_STORAGE=local` set on purpose | the volume, `LAMOUR_DATA_DIR/uploads/<name>` |

Production with neither refuses uploads (HTTP 500 and an error log). It never falls back to the volume silently.

Files already on the volume are served from there first, in either mode, so media uploaded before R2 keeps working.
With `MEDIA_SERVE_FROM=r2` reads go to the bucket even when a copy is still on the volume. Set it only after the migration has been verified (below).

## Who can open a file

Every read goes through `/api/media/<name>`:

- **Recipients**: `/api/museum?slug=` returns the published gift with each file link signed (`?e=&s=`, HMAC-SHA256 with `MEDIA_SIGNING_SECRET`). A link works for 6 to 7 hours and only for that one file.
- **The owner, in the studio**: an `HttpOnly`, `SameSite=Lax` cookie per museum (`lmo_<hash>`, path `/api/media`). It is set only after the edit token was checked: on upload, on save, and on opening the "edit later" link.
- **Anyone else**: 404. Knowing a file name is no longer enough.
- **A museum whose storage period ended**: 404 for everyone, the owner included. A renewal within 7 days makes the same links work again; after that the files are deleted (see Retention).

From the bucket, the app answers with a 302 to a pre-signed URL that works for 10 minutes. The bucket's CORS policy must allow `GET` and `HEAD` from the site's origin, because the templates load media with `crossOrigin="anonymous"`, and `PUT` with the header `content-type`, because the studio uploads straight to the bucket.

## Uploads

With R2 the browser sends the file straight to the bucket: `/api/upload/presign` records it and returns a
link for one file, and `/api/upload/confirm` then checks the stored size, type and first bytes. Only the museum's
own edit token can confirm or cancel, and a file that a draft or a gift shows cannot be cancelled (409).
If the direct way fails (a CORS rule without `PUT`, for example), or without R2, the file goes through the app as below.

The studio sends the file itself as the request body, with the `x-museum-id` and `x-edit-token` headers. The server:

1. Refuses a declared size over the limit (15 MB for images, 35 MB for video, 10 MB for audio) before reading anything. A request without a length gets 411.
2. Streams the body to a temp file while counting and hashing it, and stops at the limit, whatever the declared size.
3. Checks the first bytes against the type (PNG, JPEG, GIF, WebP, AVIF, MP4, MOV, WebM). Images must have readable dimensions within 12,000 px a side and 50 megapixels.
4. Names the file `<time>-<16 random hex>.<ext from the type>`. The user's file name is never used, so there is no path traversal and nothing is overwritten.
5. Records the file in the `media` table (005) with its museum, the edit token's hash, the type, size and SHA-256. This is one locked step per museum (`reserve_media`), so parallel uploads cannot exceed the quota: 60 files and 400 MB per museum.
6. Stores the file. If that fails, the record is removed again.

A saved museum takes files only from its own edit token. A save is refused when any frame points at a file recorded for another museum or token.

Files uploaded before this change have no record until `node scripts/backfill-media-owners.mjs` (dry run, then `--apply`) records them for the museum that showed them first. A request never does. Until then they open only through a gift's signed link, and cleanup, which goes by records, does not touch them.

## Retention and cleanup (`/api/admin/media-cleanup`, admin only)

- `GET` and `POST {}` are a dry run. They show what would happen and change nothing.
- Every row is read, page by page in a fixed order. If the database returns fewer rows than it counts, cleanup stops and changes nothing.
- `POST {"apply": true}`:
  - Sets aside files that no museum (draft or published, open or closed) names and that are older than **7 days**. This covers drafts still being edited.
  - Removes files that have been set aside for a further **30 days**. Before removing, it checks again that no museum names them, and before each file that nobody took it back into use.
  - A file counts as named however its address is written in the museum: plain, signed (`?e=&s=`) or with the site's address in front.
  - If a draft names a set-aside file again, the file is taken back into use on its next save.
- A closed museum can be renewed for **7 days** (`DELETE_AFTER_CLOSED_DAYS`). After that (plus 2 hours for a renewal payment already in progress) cleanup removes its files at once, renewal is refused (410) and the gift page says the photos were deleted. The museum's record and letter stay in the database. Two exceptions: while a renewal is opened but not confirmed the files wait up to 7 days for it, and files uploaded after the deadline (the owner is making the gift anew) follow the 7 + 30 days above.
- Cleanup runs by itself on the production server 3 minutes after start and then every 24 hours (`src/lib/daily-cleanup.ts`). The admin endpoint still works for a manual run.
- Logs record counts and errors only, never names, tokens or file contents.

## Moving the volume's files into R2

```
node scripts/migrate-media-to-r2.mjs              # dry run: lists, changes nothing
node scripts/migrate-media-to-r2.mjs --apply      # copies, checks size + SHA-256 of each object, writes the manifest
node scripts/migrate-media-to-r2.mjs --verify     # re-checks every object in the manifest
node scripts/migrate-media-to-r2.mjs --rollback   # removes from R2 only what this tool copied
```

- The run can be resumed. The manifest (`LAMOUR_DATA_DIR/media-migration.json`) lists each verified copy, and a re-run skips those.
- An object already in the bucket with different content stops the run and is left as it is.
- The originals on the volume are never changed or deleted. Removing them later needs explicit approval and a passing `--verify`.
- Rollback: unset `MEDIA_SERVE_FROM`. The app reads from the volume again. No data has to move.

Order of steps: configure R2 → deploy → `--apply` → `--verify` → `MEDIA_SERVE_FROM=r2` → watch → only then, with approval, free the volume.

## Backup and recovery

| What | Copy | Recovery |
|---|---|---|
| Media records (`media` table) | Supabase daily backups (and PITR on paid plans); JSON store: `db.json` plus daily copies in `.lamour-data/backups` | restore the database; missing records: `scripts/backfill-media-owners.mjs` |
| Files in R2 | the volume originals stay until a verified migration and an approved removal; after that, a second copy needs a scheduled `rclone sync` to another bucket (R2 has no object versioning) | copy back from that bucket with `rclone`, then `--verify` |
| Files on the volume | Railway volume backups (Pro plan); the R2 copy after migration | `--apply` in reverse is not needed: the app serves whichever copy exists |
| Checksums | every record and every R2 object carries the SHA-256 (`x-amz-meta-sha256`) | `--verify` finds damaged or missing objects |

## Staging

Use a separate bucket (for example `lamour-staging`) with its own API token limited to that bucket. Tests use generated files only and delete what they create.

`tests/media.test.mjs` always runs against a local stand-in for R2. With `R2_*` in `.env.staging.local` it also runs the "(REAL R2)" tests against the real bucket:

```
node --env-file=.env.staging.local --test tests/media.test.mjs
```

The tests refuse a bucket whose name does not contain "staging" or "test".

The bucket's CORS rule must list each site origin exactly. Without it, 2D and 3D gifts show no photos, because WebGL textures need CORS. The staging rule allows `http://localhost:3000` and `http://127.0.0.1:3000`. The production bucket needs the production origin(s) instead, for example `https://lamour-platform-production.up.railway.app` and the custom domain.

## Cost estimate (prices checked 2026-12-01)

R2 Standard: $0.015 per GB-month, Class A (writes) $4.50 per million, Class B (reads) $0.36 per million, egress free. Free each month: 10 GB, 1M Class A, 10M Class B.
Railway: volume $0.15 per GB-month, egress $0.05 per GB. Hobby volumes are capped at 5 GB.

Assumptions per customer:

- About 50 MB of media: 9 photos at about 250 KB (WebP 1280 px) and 3 videos at about 15 MB.
- About 15 uploads, re-uploads included.
- About 20 gift views a month, each loading all media once: about 1 GB a month and about 800 reads.

Files are deleted 7 days after a museum closes, so storage follows the number of open museums.

| Customers stored (and active per month) | R2 storage | R2 requests | R2 total / month | Media from the Railway volume instead |
|---|---|---|---|---|
| 100 | 5 GB → free tier | 1.5k writes, 80k reads → free | **$0** | 5 GB ($0.75) + 100 GB egress ($5) ≈ **$5.75**, at the Hobby 5 GB cap |
| 1,000 | 50 GB → $0.60 | 15k writes, 0.8M reads → free | **≈ $0.60** | $7.50 + 1 TB egress $50 ≈ **$57.50**, Pro plan needed |
| 10,000 | 500 GB → $7.35 | 150k writes, 8M reads → free | **≈ $7.35** | $75 + 10 TB egress $500 ≈ **$575** |

With R2, media bytes do not pass through Railway: the app only sends a small redirect. Railway's cost for media drops to near zero once `MEDIA_SERVE_FROM=r2` is set.

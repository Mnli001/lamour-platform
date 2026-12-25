import { getEmailConfig } from "@/lib/email";
import { NextResponse } from "next/server";
import { refuseCrossSite } from "@/lib/csrf";
import { pageOf, type ErrorAbout } from "@/lib/error-words";
import { logError } from "@/lib/ops";
import { appearanceKey, isMuseumData } from "@/lib/schema";
import {
  checkSlugAvailable,
  saveMuseumDraft,
  SlugTakenError,
  SlugLockedError,
  NotOwnerError,
  isReadOnly,
  READ_ONLY,
  getMuseumRecord,
  getPublishedInfo,
  getPublishedMuseumBySlug,
  getPublishedRow,
  tokenMatches,
  claimMedia,
  hashToken,
} from "@/lib/supabase";
import { mediaNamesIn, ownerCookieHeader, signMediaUrl } from "@/lib/media-guard";
import { demoViewKey } from "@/lib/demo-link";
// Files uploaded before Phase 3 are given their owners once, by scripts/backfill-media-owners.mjs, from
// the data as it was before any new save; a request can never claim an unrecorded file.
const NO_ADOPTION = async () => null;
import type { MuseumData } from "@/lib/schema";

/**
 * Opens this museum's draft media for the owner. Without MEDIA_SIGNING_SECRET (production misconfigured)
 * the draft is still saved; only media access stays closed, and the error is logged.
 */
async function setOwnerCookie(res: NextResponse, museumId: string): Promise<void> {
  try {
    res.headers.append("Set-Cookie", ownerCookieHeader(museumId));
  } catch (err) {
    await logError("Owner cookie not set:", err);
  }
}

/** The gift as a recipient receives it: each file link signed for a few hours. */
function withSignedMedia(m: MuseumData): MuseumData {
  return {
    ...m,
    frames: m.frames.map(f => (f.mediaUrl ? { ...f, mediaUrl: signMediaUrl(f.mediaUrl) } : f)),
    ...(m.ytMusic?.startsWith("/api/media/") ? { ytMusic: signMediaUrl(m.ytMusic) } : {}),
    ...(m.bgMusic?.startsWith("/api/media/") ? { bgMusic: signMediaUrl(m.bgMusic) } : {}),
    ...(m.speechAudio ? { speechAudio: signMediaUrl(m.speechAudio) } : {}),
  } as MuseumData;
}
import { isRateLimited, TOO_MANY } from "@/lib/rate-limit";
import { bodyErrorResponse, readJson } from "@/lib/http";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const checkSlug = searchParams.get("check_slug");
    const museumId = searchParams.get("museum_id");
    const slug = searchParams.get("slug");
    const id = searchParams.get("id");

    if (checkSlug) {
      if (await isRateLimited(req, "slug-check", 60, 10 * 60_000)) return NextResponse.json(TOO_MANY, { status: 429 });
      const available = await checkSlugAvailable(checkSlug, museumId || undefined);
      return NextResponse.json({ available, slug: checkSlug, mail: getEmailConfig().configured });
    }

    // Recipients only ever see paid, published snapshots.
    if (slug) {
      if (await isRateLimited(req, "gift-open", 120, 10 * 60_000)) return NextResponse.json(TOO_MANY, { status: 429 });
      const published = await getPublishedMuseumBySlug(slug);
      if (published) return NextResponse.json(withSignedMedia(published), { headers: { "Cache-Control": "private, max-age=120, stale-while-revalidate=300" } });
      return NextResponse.json({ error: "Музей олдсонгүй." }, { status: 404 });
    }

    // Drafts are private to whoever holds the edit token (used by the "edit later" link).
    if (id) {
      if (await isRateLimited(req, "museum-open", 30, 10 * 60_000)) return NextResponse.json(TOO_MANY, { status: 429 });
      const token = req.headers.get("x-edit-token");
      // one read for the token check and the draft; the published lookup runs alongside it
      const [record, published] = await Promise.all([getMuseumRecord(id), getPublishedInfo(id)]);
      if (!record || !tokenMatches(record.tokenHash, token)) {
        return NextResponse.json({ error: "Ноорог олдсонгүй эсвэл засварлах код буруу байна." }, { status: 404 });
      }
      // a paid gift is the version that was paid for, whatever its draft said when the money came
      const draft = record.draft && published ? { ...record.draft, tier: published.tier } : record.draft;
      if (!draft) return NextResponse.json({ error: "Ноорог олдсонгүй." }, { status: 404 });
      // files the cleanup set aside come back into use when their museum is opened again
      await claimMedia(id, record.tokenHash, mediaNamesIn(draft), NO_ADOPTION);
      const res = NextResponse.json({ draft, published, viewKey: demoViewKey(id, record.tokenHash) }, { headers: { "Cache-Control": "private, no-store" } });
      await setOwnerCookie(res, id);
      return res;
    }

    return NextResponse.json({ error: "Хайх параметр дутуу байна." }, { status: 400 });
  } catch (err: unknown) {
    await logError("Museum API GET error:", err, { page: pageOf(req) });
    return NextResponse.json({ error: "Серверийн алдаа." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const csrf = await refuseCrossSite(req);
  if (csrf) return csrf;
  if (isReadOnly()) return NextResponse.json(READ_ONLY, { status: 503 });
  const about: ErrorAbout = { page: pageOf(req) };
  try {
    if (await isRateLimited(req, "museum-save", 120, 10 * 60_000)) return NextResponse.json(TOO_MANY, { status: 429 });

    const body = (await readJson(req, 256 * 1024)) as Record<string, unknown>;
    const { draft, editToken, recoveryPhone, recoveryEmail } = body;

    if (!draft || !isMuseumData(draft)) {
      return NextResponse.json({ error: "Музейн мэдээлэл шаардлага хангахгүй байна." }, { status: 400 });
    }

    about.tier = draft.tier;
    about.bond = draft.bond ?? "couple";

    if (!editToken || typeof editToken !== "string" || editToken.trim().length < 6) {
      return NextResponse.json({ error: "Нууц засварлах код шаардлагатай." }, { status: 400 });
    }

    // A quick owner check, so a wrong token is refused before anything else runs. The save repeats it
    // under the museum's lock, together with the gift-link rules (see save_museum in migration 007).
    const [record, published] = await Promise.all([getMuseumRecord(draft.id), getPublishedInfo(draft.id)]);
    if (record && !tokenMatches(record.tokenHash, editToken)) {
      return NextResponse.json({ error: "Засварлах код буруу байна." }, { status: 403 });
    }

    // The characters were chosen before purchase; a paid gift keeps them (migration 008 enforces it too).
    const bought = published ? await getPublishedRow(published.slug) : null;
    if (bought && appearanceKey(bought.config) !== appearanceKey(draft)) {
      return NextResponse.json({ error: "Нийтлэгдсэн бэлгийн дүрийн гадаад төрхийг өөрчлөх боломжгүй." }, { status: 409 });
    }

    // every file the draft shows must be this museum's own upload
    if ((await claimMedia(draft.id, hashToken(editToken), mediaNamesIn(draft), NO_ADOPTION)).length) {
      return NextResponse.json({ error: "Зарим зураг энэ музейд хамаарахгүй байна. Тухайн зургийг дахин оруулаарай." }, { status: 403 });
    }

    // Edits to an already-paid museum go live in the same step, as long as the paid tier is unchanged.
    const saved = await saveMuseumDraft({
      draft,
      editToken,
      recoveryPhone: typeof recoveryPhone === "string" ? recoveryPhone.slice(0, 32) : undefined,
      recoveryEmail: typeof recoveryEmail === "string" ? recoveryEmail.slice(0, 254) : undefined,
      live: Boolean(published),
    });

    // viewKey: the owner shares the demo with it, never with the edit token
    const viewKey = demoViewKey(saved.id, hashToken(editToken));
    // the draft is saved either way; a link held by another museum answers 409 with a free one to offer
    const res = saved.slugTaken
      ? NextResponse.json({ ok: true, saved: true, viewKey, id: saved.id, slug: saved.slug, published, live: saved.live, error: new SlugTakenError().message, suggestion: saved.slugTaken.suggestion }, { status: 409 })
      : NextResponse.json({ ok: true, viewKey, id: saved.id, slug: saved.slug, published, live: saved.live });
    await setOwnerCookie(res, saved.id);
    return res;
  } catch (err: unknown) {
    // decided under the lock: another owner created this museum first, or the link is taken or locked
    if (err instanceof NotOwnerError) return NextResponse.json({ error: err.message }, { status: 403 });
    if (err instanceof SlugLockedError) return NextResponse.json({ error: err.message }, { status: 409 });
    if (err instanceof SlugTakenError) return NextResponse.json({ error: err.message }, { status: 409 });
    const bad = bodyErrorResponse(err);
    if (bad) return bad;
    await logError("Museum API POST error:", err, about);
    return NextResponse.json({ error: "Хадгалахад алдаа гарлаа." }, { status: 500 });
  }
}

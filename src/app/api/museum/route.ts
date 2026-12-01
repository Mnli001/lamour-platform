import { NextResponse } from "next/server";
import { logError } from "@/lib/ops";
import { isMuseumData } from "@/lib/schema";
import {
  checkSlugAvailable,
  saveMuseumDraft,
  SlugTakenError,
  isReadOnly,
  READ_ONLY,
  getMuseumById,
  getMuseumTokenHash,
  getPublishedInfo,
  getPublishedMuseumBySlug,
  updatePublishedConfig,
  verifyEditToken,
  claimMedia,
  hashToken,
} from "@/lib/supabase";
import { mediaNamesIn, ownerCookieHeader, signMediaUrl } from "@/lib/media-guard";
import { describeLocalFile } from "@/lib/r2";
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
  return { ...m, frames: m.frames.map(f => (f.mediaUrl ? { ...f, mediaUrl: signMediaUrl(f.mediaUrl) } : f)) } as MuseumData;
}
import { isRateLimited, TOO_MANY } from "@/lib/rate-limit";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const checkSlug = searchParams.get("check_slug");
    const museumId = searchParams.get("museum_id");
    const slug = searchParams.get("slug");
    const id = searchParams.get("id");

    if (checkSlug) {
      const available = await checkSlugAvailable(checkSlug, museumId || undefined);
      return NextResponse.json({ available, slug: checkSlug });
    }

    // Recipients only ever see paid, published snapshots.
    if (slug) {
      const published = await getPublishedMuseumBySlug(slug);
      if (published) return NextResponse.json(withSignedMedia(published), { headers: { "Cache-Control": "private, no-store" } });
      return NextResponse.json({ error: "Музей олдсонгүй." }, { status: 404 });
    }

    // Drafts are private to whoever holds the edit token (used by the "edit later" link).
    if (id) {
      if (isRateLimited(req, "museum-open", 30, 10 * 60_000)) return NextResponse.json(TOO_MANY, { status: 429 });
      if (!(await verifyEditToken(id, req.headers.get("x-edit-token")))) {
        return NextResponse.json({ error: "Ноорог олдсонгүй эсвэл засварлах код буруу байна." }, { status: 404 });
      }
      const draft = await getMuseumById(id);
      if (!draft) return NextResponse.json({ error: "Ноорог олдсонгүй." }, { status: 404 });
      // files uploaded before Phase 3 are recorded for this museum on first open, so the preview can show them
      await claimMedia(id, hashToken(req.headers.get("x-edit-token")!), mediaNamesIn(draft), describeLocalFile);
      const res = NextResponse.json({ draft, published: await getPublishedInfo(id) }, { headers: { "Cache-Control": "private, no-store" } });
      await setOwnerCookie(res, id);
      return res;
    }

    return NextResponse.json({ error: "Хайх параметр дутуу байна." }, { status: 400 });
  } catch (err: unknown) {
    await logError("Museum API GET error:", err);
    return NextResponse.json({ error: "Серверийн алдаа." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (isReadOnly()) return NextResponse.json(READ_ONLY, { status: 503 });
  try {
    if (isRateLimited(req, "museum-save", 120, 10 * 60_000)) return NextResponse.json(TOO_MANY, { status: 429 });

    const body = await req.json();
    const { draft, editToken, recoveryPhone, recoveryEmail } = body;

    if (!draft || !isMuseumData(draft)) {
      return NextResponse.json({ error: "Музейн мэдээлэл шаардлага хангахгүй байна." }, { status: 400 });
    }

    if (!editToken || typeof editToken !== "string" || editToken.trim().length < 6) {
      return NextResponse.json({ error: "Нууц засварлах код шаардлагатай." }, { status: 400 });
    }

    // An existing museum can only be changed with its original edit token.
    const exists = (await getMuseumTokenHash(draft.id)) !== undefined;
    if (exists && !(await verifyEditToken(draft.id, editToken))) {
      return NextResponse.json({ error: "Засварлах код буруу байна." }, { status: 403 });
    }

    // The printed QR card points at the published link, so it can never move.
    const published = exists ? await getPublishedInfo(draft.id) : null;
    if (published && draft.slug !== published.slug) {
      return NextResponse.json({ error: "Нийтлэгдсэн музейн холбоосыг өөрчлөх боломжгүй." }, { status: 409 });
    }

    if (draft.slug) {
      const available = await checkSlugAvailable(draft.slug, draft.id);
      if (!available) {
        return NextResponse.json({ error: `"${draft.slug}" холбоос өмнө нь ашиглагдсан байна. Өөр нэр сонгоно уу.` }, { status: 409 });
      }
    }

    // every file the draft shows must be this museum's own upload
    // only files the museum's already-saved draft shows may be adopted (pre-Phase 3 files have no owner record)
    const saved0 = exists ? await getMuseumById(draft.id) : null;
    const prior = new Set(saved0 ? mediaNamesIn(saved0) : []);
    const adopt = (name: string) => (prior.has(name) ? describeLocalFile(name) : Promise.resolve(null));
    if ((await claimMedia(draft.id, hashToken(editToken), mediaNamesIn(draft), adopt)).length) {
      return NextResponse.json({ error: "Зарим зураг энэ музейд хамаарахгүй байна. Тухайн зургийг дахин оруулна уу." }, { status: 403 });
    }

    const saved = await saveMuseumDraft({
      draft,
      editToken,
      recoveryPhone: typeof recoveryPhone === "string" ? recoveryPhone.slice(0, 32) : undefined,
      recoveryEmail: typeof recoveryEmail === "string" ? recoveryEmail.slice(0, 254) : undefined,
    });

    // Edits to an already-paid museum go live straight away, as long as the paid tier is unchanged.
    const live = Boolean(published && published.tier === draft.tier);
    if (live) await updatePublishedConfig(draft);

    const res = NextResponse.json({ ok: true, id: saved.id, slug: saved.slug, published, live });
    await setOwnerCookie(res, saved.id);
    return res;
  } catch (err: unknown) {
    // two people claiming the same free link at the same moment: the database keeps only one
    if (err instanceof SlugTakenError) return NextResponse.json({ error: err.message }, { status: 409 });
    await logError("Museum API POST error:", err);
    return NextResponse.json({ error: "Хадгалахад алдаа гарлаа." }, { status: 500 });
  }
}

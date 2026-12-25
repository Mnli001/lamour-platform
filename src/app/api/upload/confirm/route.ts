import { NextResponse } from "next/server";
import { refuseCrossSite } from "@/lib/csrf";
import { deleteObject, headObject, readObjectStart, storageMode } from "@/lib/r2";
import { MAX_AUDIO, MAX_IMAGE, MAX_VIDEO } from "@/lib/upload-limits";
import { imageSize, isMediaName, MAX_IMAGE_PIXELS, MAX_IMAGE_SIDE, ownerCookieHeader, sniffMatches } from "@/lib/media-guard";
import { cancelMedia, getMuseumTokenHash, getOwnMedia, hashToken, isReadOnly, READ_ONLY, setMediaBytes } from "@/lib/supabase";
import { isRateLimited, TOO_MANY } from "@/lib/rate-limit";
import { bodyErrorResponse, readJson } from "@/lib/http";
import { pageOf } from "@/lib/error-words";
import { logError } from "@/lib/ops";

const HEAD_BYTES = 64 * 1024; // enough for every image header we read
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * After a direct-to-R2 upload: checks that the file really landed and is what was announced, or gives it
 * up ("cancel"). Both act only on a file recorded for this museum and this edit token: file names are
 * visible to everyone who opens a gift, so a name alone proves nothing.
 */
export async function POST(req: Request) {
  const csrf = await refuseCrossSite(req);
  if (csrf) return csrf;
  if (isReadOnly()) return NextResponse.json(READ_ONLY, { status: 503 });

  try {
    // twice the upload limit: one upload may need a confirm and a cancel
    if (await isRateLimited(req, "upload-confirm", 120, 10 * 60_000)) return NextResponse.json(TOO_MANY, { status: 429 });

    const body = (await readJson(req, 4 * 1024)) as {
      museumId?: string;
      editToken?: string;
      name?: string;
      action?: "confirm" | "cancel";
    } | null;
    if (!body) return fail("Буруу хүсэлт байна.", 400);

    const museumId = String(body.museumId || "");
    const editToken = String(body.editToken || "");
    const name = String(body.name || "");
    if (!/^[\w-]{6,64}$/.test(museumId) || editToken.trim().length < 6 || !isMediaName(name)) {
      return fail("Музейн мэдээлэл буруу байна.", 400);
    }

    const tokenHash = hashToken(editToken);
    const [owner, row] = await Promise.all([getMuseumTokenHash(museumId), getOwnMedia(name, museumId, tokenHash)]);
    if (!row || (owner !== undefined && owner !== tokenHash)) return fail("Энэ музейд файл нэмэх эрхгүй байна.", 403);

    if (body.action === "cancel") {
      if ((await cancelMedia(name, museumId, tokenHash)) === "in_use") return fail("Энэ файл музейд ашиглагдаж байна.", 409);
      return NextResponse.json({ ok: true });
    }

    if (storageMode() !== "r2") return fail("R2 хадгалалт идэвхгүй байна.", 400);

    /** gives the upload up and removes the stored bytes, unless a draft or gift already shows the file */
    const refuse = async (error: string, status: number) => {
      if ((await cancelMedia(name, museumId, tokenHash)) === "ok") await deleteObject(name).catch(() => {});
      return fail(error, status);
    };

    let head = await headObject(name);
    if (!head) {
      await new Promise((r) => setTimeout(r, 400));
      head = await headObject(name);
    }
    if (!head || !Number.isFinite(head.bytes) || head.bytes <= 0) return refuse("Файл хадгалагдсангүй. Дахин оролдоорой.", 400);

    // the type is the one recorded when the upload link was given out, never what this request says
    const isVideo = row.mime.startsWith("video/");
    const isAudio = row.mime.startsWith("audio/");
    const limit = isVideo ? MAX_VIDEO : isAudio ? MAX_AUDIO : MAX_IMAGE;
    if (head.bytes > limit) {
      return refuse(isVideo ? "Бичлэгийн хэмжээ 35MB-аас ихгүй байх ёстой." : isAudio ? "Дуу хоолойн файлын хэмжээ 10MB-аас ихгүй байх ёстой." : "Зургийн хэмжээ 15MB-аас ихгүй байх ёстой.", 413);
    }

    // The content checks of /api/upload, on the bytes the bucket holds. (A picture whose size cannot be read
    // from its first bytes still passes here, as it always did.)
    const first = await readObjectStart(name, HEAD_BYTES);
    if (!sniffMatches(first, row.mime)) return refuse("Энэ файлыг таньж чадсангүй. Өөр файл сонгоорой.", 400);
    const size = isVideo || isAudio ? null : imageSize(first, row.mime);
    if (size && (!size.width || !size.height || size.width > MAX_IMAGE_SIDE || size.height > MAX_IMAGE_SIDE || size.width * size.height > MAX_IMAGE_PIXELS)) {
      return refuse("Зургийн хэмжээс хэт том байна.", 400);
    }
    if (head.bytes !== row.bytes) await setMediaBytes(name, head.bytes);

    const res = NextResponse.json({ url: `/api/media/${name}`, mediaType: isVideo ? "video" : isAudio ? "audio" : "image" });
    res.headers.append("Set-Cookie", ownerCookieHeader(museumId));
    return res;
  } catch (err: unknown) {
    const bad = bodyErrorResponse(err);
    if (bad) return bad;
    await logError("Upload confirm error:", err, { page: pageOf(req) });
    return fail("Файл баталгаажуулахад алдаа гарлаа.", 500);
  }
}

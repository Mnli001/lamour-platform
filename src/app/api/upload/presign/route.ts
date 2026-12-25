import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { refuseCrossSite } from "@/lib/csrf";
import { EXT_BY_MIME, isAllowedMediaMime, presignedPutUrl, storageMode } from "@/lib/r2";
import { MAX_AUDIO, MAX_IMAGE, MAX_VIDEO } from "@/lib/upload-limits";
import { newMediaName } from "@/lib/media-guard";
import { isRateLimited, TOO_MANY } from "@/lib/rate-limit";
import { getMuseumTokenHash, hashToken, isReadOnly, READ_ONLY, reserveMedia } from "@/lib/supabase";
import { bodyErrorResponse, readJson } from "@/lib/http";
import { pageOf } from "@/lib/error-words";
import { logError } from "@/lib/ops";

const MIME_BY_EXT: Record<string, string> = {
  ".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime",
  ".webp": "image/webp", ".png": "image/png", ".gif": "image/gif", ".avif": "image/avif", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".aac": "audio/aac", ".weba": "audio/webm", ".ogg": "audio/ogg", ".wav": "audio/wav",
};

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * Issues a short-lived pre-signed PUT URL so the browser can upload directly to Cloudflare R2
 * (1 hop instead of browser -> Railway -> R2). Returns `{ direct: false }` when storage is local.
 */
export async function POST(req: Request) {
  const csrf = await refuseCrossSite(req);
  if (csrf) return csrf;
  if (isReadOnly()) return NextResponse.json(READ_ONLY, { status: 503 });

  try {
    if (await isRateLimited(req, "upload", 60, 10 * 60_000) || await isRateLimited(req, "upload-day", 200, 24 * 3_600_000)) {
      return NextResponse.json(TOO_MANY, { status: 429 });
    }
    if (storageMode() !== "r2") {
      return NextResponse.json({ direct: false });
    }

    const body = (await readJson(req, 4 * 1024)) as {
      museumId?: string;
      editToken?: string;
      fileName?: string;
      contentType?: string;
      bytes?: number;
    } | null;
    if (!body) return fail("Буруу хүсэлт байна.", 400);

    const museumId = String(body.museumId || "");
    const editToken = String(body.editToken || "");
    if (!/^[\w-]{6,64}$/.test(museumId) || editToken.trim().length < 6) {
      return fail("Музейн мэдээлэл дутуу байна. Хуудсаа шинэчлээд дахин оролдоорой.", 400);
    }

    const declaredType = String(body.contentType || "").split(";")[0].trim().toLowerCase();
    const rawFileName = String(body.fileName || "");
    const ext = (rawFileName.toLowerCase().match(/\.[a-z0-9]+$/)?.[0]) || "";
    if (ext === ".heic" || ext === ".heif" || declaredType === "image/heic" || declaredType === "image/heif") {
      return fail("iPhone-ийн HEIC форматтай зураг дэмжигдэхгүй байна. Зургаа JPG/PNG болгох эсвэл скриншот авч оруулаарай.", 400);
    }
    const mime = isAllowedMediaMime(declaredType) ? declaredType : (MIME_BY_EXT[ext] || "");
    if (!mime) return fail("Зөвхөн зураг, видео эсвэл дуу хоолойн файл оруулаарай.", 400);

    const isVideo = mime.startsWith("video/");
    const isAudio = mime.startsWith("audio/");
    const limit = isVideo ? MAX_VIDEO : isAudio ? MAX_AUDIO : MAX_IMAGE;
    const bytes = Number(body.bytes);
    if (!Number.isFinite(bytes) || bytes <= 0) return fail("Файлын хэмжээ тодорхойгүй байна.", 400);
    if (bytes > limit) {
      return fail(isVideo ? "Бичлэгийн хэмжээ 35MB-аас ихгүй байх ёстой." : isAudio ? "Дуу хоолойн файлын хэмжээ 10MB-аас ихгүй байх ёстой." : "Зургийн хэмжээ 15MB-аас ихгүй байх ёстой.", 413);
    }

    const tokenHash = hashToken(editToken);
    const owner = await getMuseumTokenHash(museumId);
    if (owner !== undefined && owner !== tokenHash) return fail("Энэ музейд файл нэмэх эрхгүй байна.", 403);

    const name = newMediaName(EXT_BY_MIME[mime]);
    // media.sha256 has a DB CHECK (^[0-9a-f]{64}$); direct R2 uploads reserve a deterministic 64-hex digest.
    const sha256 = createHash("sha256").update(`direct:${name}:${bytes}`).digest("hex");
    const reserved = await reserveMedia({ name, museum_id: museumId, owner_token_hash: tokenHash, mime, bytes, sha256 });
    if (reserved === "not_owner") return fail("Энэ музейд файл нэмэх эрхгүй байна.", 403);
    if (reserved === "quota") return fail("Энэ музейд хэт олон файл орууллаа.", 429);

    const putUrl = presignedPutUrl(name, 900);
    return NextResponse.json({
      direct: true,
      putUrl,
      name,
      mime,
      mediaType: isVideo ? "video" : isAudio ? "audio" : "image",
    });
  } catch (err: unknown) {
    const bad = bodyErrorResponse(err);
    if (bad) return bad;
    await logError("Upload presign error:", err, { page: pageOf(req) });
    return NextResponse.json({ direct: false });
  }
}

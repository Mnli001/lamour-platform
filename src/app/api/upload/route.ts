import { NextResponse } from "next/server";
import { pageOf } from "@/lib/error-words";
import { refuseCrossSite } from "@/lib/csrf";
import { createHash, randomUUID } from "node:crypto";
import { createWriteStream, promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { EXT_BY_MIME, isAllowedMediaMime, storageMode, storeObject } from "@/lib/r2";
import { MAX_AUDIO, MAX_IMAGE, MAX_VIDEO } from "@/lib/upload-limits";
import { imageSize, MAX_IMAGE_PIXELS, MAX_IMAGE_SIDE, newMediaName, ownerCookieHeader, sniffMatches } from "@/lib/media-guard";
import { isRateLimited, TOO_MANY } from "@/lib/rate-limit";
import { getMuseumTokenHash, hashToken, isReadOnly, READ_ONLY, releaseMedia, reserveMedia } from "@/lib/supabase";
import { freeDiskBytes, logError, MIN_FREE_BYTES } from "@/lib/ops";

/*
 * The studio sends the file itself as the request body (not a form), with the museum and edit token in
 * headers. The body is streamed to a temp file while it is counted and hashed, so a file is never held
 * in memory and an oversized one is cut off at the limit, whatever its declared size.
 */
const HEAD_BYTES = 64 * 1024; // enough for every image header we read

const MIME_BY_EXT: Record<string, string> = {
  ".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime",
  ".webp": "image/webp", ".png": "image/png", ".gif": "image/gif", ".avif": "image/avif", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".aac": "audio/aac", ".weba": "audio/webm", ".ogg": "audio/ogg", ".wav": "audio/wav",
};

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const csrf = await refuseCrossSite(req);
  if (csrf) return csrf;
  if (isReadOnly()) return NextResponse.json(READ_ONLY, { status: 503 });
  let tmp = "";
  try {
    if (await isRateLimited(req, "upload", 60, 10 * 60_000) || await isRateLimited(req, "upload-day", 200, 24 * 3_600_000)) {
      return NextResponse.json(TOO_MANY, { status: 429 });
    }
    const museumId = req.headers.get("x-museum-id") || "";
    const editToken = req.headers.get("x-edit-token") || "";
    if (!/^[\w-]{6,64}$/.test(museumId) || editToken.trim().length < 6) {
      return fail("Музейн мэдээлэл дутуу байна. Хуудсаа шинэчлээд дахин оролдоорой.", 400);
    }
    // The type comes from the browser; a missing one is taken from the file name's ending. Either way the
    // bytes are checked against it below, and the stored name's ending comes from the type, never the name.
    const declaredType = (req.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const rawFileName = req.headers.get("x-file-name") || "";
    let decodedFileName = rawFileName;
    try { decodedFileName = decodeURIComponent(rawFileName); } catch {}
    const ext = (decodedFileName.toLowerCase().match(/\.[a-z0-9]+$/)?.[0]) || "";
    if (ext === ".heic" || ext === ".heif" || declaredType === "image/heic" || declaredType === "image/heif") {
      return fail("iPhone-ийн HEIC форматтай зураг дэмжигдэхгүй байна. Зургаа JPG/PNG болгох эсвэл скриншот авч оруулаарай.", 400);
    }
    const mime = isAllowedMediaMime(declaredType) ? declaredType : (MIME_BY_EXT[ext] || "");
    if (!mime) return fail("Зөвхөн зураг, видео эсвэл дуу хоолойн файл оруулаарай.", 400);
    const isVideo = mime.startsWith("video/");
    const isAudio = mime.startsWith("audio/");
    const limit = isVideo ? MAX_VIDEO : isAudio ? MAX_AUDIO : MAX_IMAGE;
    const tooBig = isVideo ? "Бичлэгийн хэмжээ 35MB-аас ихгүй байх ёстой." : isAudio ? "Дуу хоолойн файлын хэмжээ 10MB-аас ихгүй байх ёстой." : "Зургийн хэмжээ 15MB-аас ихгүй байх ёстой.";

    const declared = Number(req.headers.get("content-length"));
    if (!Number.isFinite(declared) || declared <= 0) return fail("Файлын хэмжээ тодорхойгүй байна.", 411);
    if (declared > limit) return fail(tooBig, 413);

    const tokenHash = hashToken(editToken);
    const owner = await getMuseumTokenHash(museumId);
    if (owner !== undefined && owner !== tokenHash) return fail("Энэ музейд файл нэмэх эрхгүй байна.", 403);
    if (storageMode() === "local") {
      const free = await freeDiskBytes();
      if (free !== null && free < MIN_FREE_BYTES) {
        await logError("Upload refused:", "less than 50MB free on the data disk");
        return fail("Файл түр хүлээн авах боломжгүй байна. Дараа дахин оролдоорой.", 503);
      }
    }
    if (!req.body) return fail("Файл сонгогдоогүй байна.", 400);

    // stream to disk, counting and hashing; stop at the limit
    tmp = path.join(tmpdir(), `lamour-up-${randomUUID()}`);
    const out = createWriteStream(tmp, { flags: "wx" });
    const hash = createHash("sha256");
    const head: Buffer[] = [];
    let bytes = 0, headLen = 0;
    const reader = req.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel().catch(() => {});
        out.destroy();
        return fail(tooBig, 413);
      }
      const chunk = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
      hash.update(chunk);
      if (headLen < HEAD_BYTES) { head.push(chunk.subarray(0, HEAD_BYTES - headLen)); headLen += Math.min(chunk.length, HEAD_BYTES - headLen); }
      if (!out.write(chunk)) await new Promise<void>(r => out.once("drain", () => r()));
    }
    await new Promise<void>((resolve, reject) => out.end((err?: Error | null) => (err ? reject(err) : resolve())));
    if (bytes === 0) return fail("Файл хоосон байна.", 400);

    const first = Buffer.concat(head);
    if (!sniffMatches(first, mime)) return fail("Энэ файлыг таньж чадсангүй. Өөр файл сонгоорой.", 400);
    if (!isVideo && !isAudio) {
      const size = imageSize(first, mime);
      if (mime !== "image/avif" && !size) return fail("Зургийг уншиж чадсангүй. Өөр зураг сонгоорой.", 400);
      if (size && (!size.width || !size.height || size.width > MAX_IMAGE_SIDE || size.height > MAX_IMAGE_SIDE || size.width * size.height > MAX_IMAGE_PIXELS)) {
        return fail("Зургийн хэмжээс хэт том байна.", 400);
      }
    }

    const name = newMediaName(EXT_BY_MIME[mime]);
    const sha256 = hash.digest("hex");
    const reserved = await reserveMedia({ name, museum_id: museumId, owner_token_hash: tokenHash, mime, bytes, sha256 });
    if (reserved === "not_owner") return fail("Энэ музейд файл нэмэх эрхгүй байна.", 403);
    if (reserved === "quota") return fail("Энэ музейд хэт олон файл орууллаа.", 429);
    try {
      await storeObject({ name, filePath: tmp, mime, bytes, sha256 });
    } catch (err) {
      await releaseMedia(name);
      throw err;
    }

    const res = NextResponse.json({ url: `/api/media/${name}`, mediaType: isVideo ? "video" : isAudio ? "audio" : "image" });
    res.headers.append("Set-Cookie", ownerCookieHeader(museumId));
    return res;
  } catch (err: unknown) {
    await logError("Upload route error:", err, { page: pageOf(req) });
    return fail("Файл хуулахад алдаа гарлаа. Дахин оролдоорой.", 500);
  } finally {
    if (tmp) await fs.rm(tmp, { force: true }).catch(() => {});
  }
}

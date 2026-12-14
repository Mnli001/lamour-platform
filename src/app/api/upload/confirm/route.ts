import { NextResponse } from "next/server";
import { refuseCrossSite } from "@/lib/csrf";
import { deleteObject, headObject, storageMode } from "@/lib/r2";
import { MAX_AUDIO, MAX_IMAGE, MAX_VIDEO } from "@/lib/upload-limits";
import { isMediaName, ownerCookieHeader } from "@/lib/media-guard";
import { getMuseumTokenHash, hashToken, isReadOnly, READ_ONLY, releaseMedia } from "@/lib/supabase";
import { logError } from "@/lib/ops";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * Verifies a direct-to-R2 PUT upload landed within size limits (or releases the reservation if cancelled/failed).
 */
export async function POST(req: Request) {
  const csrf = await refuseCrossSite(req);
  if (csrf) return csrf;
  if (isReadOnly()) return NextResponse.json(READ_ONLY, { status: 503 });

  try {
    const body = (await req.json().catch(() => null)) as {
      museumId?: string;
      editToken?: string;
      name?: string;
      mediaType?: "image" | "video" | "audio";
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
    const owner = await getMuseumTokenHash(museumId);
    if (owner !== undefined && owner !== tokenHash) return fail("Энэ музейд файл нэмэх эрхгүй байна.", 403);

    if (body.action === "cancel") {
      await releaseMedia(name).catch(() => {});
      return NextResponse.json({ ok: true });
    }

    if (storageMode() !== "r2") {
      await releaseMedia(name).catch(() => {});
      return fail("R2 хадгалалт идэвхгүй байна.", 400);
    }

    let head = await headObject(name);
    if (!head) {
      await new Promise((r) => setTimeout(r, 400));
      head = await headObject(name);
    }
    const isVideo = body.mediaType === "video" || /\.(mp4|webm|mov)$/i.test(name);
    const isAudio = body.mediaType === "audio" || /\.(mp3|m4a|ogg|wav|weba)$/i.test(name);
    const limit = isVideo ? MAX_VIDEO : isAudio ? MAX_AUDIO : MAX_IMAGE;
    if (!head || !Number.isFinite(head.bytes) || head.bytes <= 0) {
      await releaseMedia(name).catch(() => {});
      return fail("Файл хадгалагдсангүй. Дахин оролдоно уу.", 400);
    }
    if (head.bytes > limit) {
      await deleteObject(name).catch(() => {});
      await releaseMedia(name).catch(() => {});
      return fail(isVideo ? "Бичлэгийн хэмжээ 35MB-аас ихгүй байх ёстой." : isAudio ? "Дуу хоолойн файлын хэмжээ 10MB-аас ихгүй байх ёстой." : "Зургийн хэмжээ 15MB-аас ихгүй байх ёстой.", 413);
    }

    const res = NextResponse.json({ url: `/api/media/${name}`, mediaType: isVideo ? "video" : isAudio ? "audio" : "image" });
    res.headers.append("Set-Cookie", ownerCookieHeader(museumId));
    return res;
  } catch (err: unknown) {
    await logError("Upload confirm error:", err);
    return fail("Файл баталгаажуулахад алдаа гарлаа.", 500);
  }
}

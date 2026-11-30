import { NextResponse } from "next/server";
import { isAllowedMediaMime, uploadMedia } from "@/lib/r2";
import { promises as fs } from "node:fs";
import { isRateLimited, TOO_MANY } from "@/lib/rate-limit";
import { getMuseumTokenHash, verifyEditToken } from "@/lib/supabase";

const MUSEUM_FILE_CAP = 60; // 12 frames, re-uploads included
const MIN_FREE_BYTES = 2 * 1024 ** 3;
// shortcut: per-process counter, resets on restart; persist it if one museum should be capped across deploys.
const perMuseum = new Map<string, number>();

async function diskFull(): Promise<boolean> {
  try {
    const s = await fs.statfs(process.env.LAMOUR_DATA_DIR || process.cwd());
    return s.bavail * s.bsize < MIN_FREE_BYTES;
  } catch {
    return false;
  }
}

const MAX_IMAGE = 15 * 1024 * 1024;
const MAX_VIDEO = 35 * 1024 * 1024;

const MIME_BY_EXT: Record<string, string> = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".webp": "image/webp",
  ".png": "image/png",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

// Magic-byte check so a renamed HTML/script file can't be stored as "media".
function sniffMatches(buf: Buffer, mime: string): boolean {
  const hex = buf.subarray(0, 12).toString("hex");
  const ascii = buf.subarray(0, 12).toString("latin1");
  switch (mime) {
    case "image/jpeg": return hex.startsWith("ffd8ff");
    case "image/png": return hex.startsWith("89504e47");
    case "image/gif": return ascii.startsWith("GIF8");
    case "image/webp": return ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP";
    case "video/webm": return hex.startsWith("1a45dfa3");
    case "image/avif":
    case "video/mp4":
    case "video/quicktime": return ascii.slice(4, 8) === "ftyp" || ["moov", "mdat", "wide", "free"].includes(ascii.slice(4, 8));
    default: return false;
  }
}

export async function POST(req: Request) {
  try {
    if (isRateLimited(req, "upload", 60, 10 * 60_000) || isRateLimited(req, "upload-day", 200, 24 * 3_600_000)) {
      return NextResponse.json(TOO_MANY, { status: 429 });
    }

    // Reject oversized bodies before buffering them in memory.
    const declared = Number(req.headers.get("content-length") || 0);
    if (declared > MAX_VIDEO + 1024 * 1024) {
      return NextResponse.json({ error: "Бичлэгийн хэмжээ 35MB-аас ихгүй байх ёстой." }, { status: 413 });
    }

    const formData = await req.formData();
    const museumId = formData.get("museumId");
    const editToken = formData.get("editToken");
    if (typeof museumId !== "string" || !/^[\w-]{6,64}$/.test(museumId) || typeof editToken !== "string" || !editToken) {
      return NextResponse.json({ error: "Музейн мэдээлэл дутуу байна. Хуудсаа шинэчлээд дахин оролдоно уу." }, { status: 400 });
    }
    // A museum already saved on the server only takes files from its owner; a brand-new draft has nothing to check yet.
    if ((await getMuseumTokenHash(museumId)) && !(await verifyEditToken(museumId, editToken))) {
      return NextResponse.json({ error: "Энэ музейд файл нэмэх эрхгүй байна." }, { status: 403 });
    }
    if ((perMuseum.get(museumId) || 0) >= MUSEUM_FILE_CAP) {
      return NextResponse.json({ error: "Энэ музейд хэт олон файл орууллаа." }, { status: 429 });
    }
    if (await diskFull()) {
      console.error("Upload refused: less than 2GB free on the data disk");
      return NextResponse.json({ error: "Файл түр хүлээн авах боломжгүй байна. Дараа дахин оролдоно уу." }, { status: 503 });
    }

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Файл сонгогдоогүй байна." }, { status: 400 });
    }

    const ext = file.name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] || "";
    const mime = isAllowedMediaMime(file.type) ? file.type : (MIME_BY_EXT[ext] || "");
    if (!mime) {
      return NextResponse.json({ error: "Зөвхөн зураг эсвэл видео файл оруулна уу." }, { status: 400 });
    }
    const isVideo = mime.startsWith("video/");

    if (file.size > (isVideo ? MAX_VIDEO : MAX_IMAGE)) {
      return NextResponse.json({
        error: isVideo ? "Бичлэгийн хэмжээ 35MB-аас ихгүй байх ёстой." : "Зургийн хэмжээ 15MB-аас ихгүй байх ёстой.",
      }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!sniffMatches(buffer, mime)) {
      return NextResponse.json({ error: "Файлын агуулга зураг эсвэл видео биш байна." }, { status: 400 });
    }

    const url = await uploadMedia(buffer, mime);
    perMuseum.set(museumId, (perMuseum.get(museumId) || 0) + 1);
    return NextResponse.json({ url, mediaType: isVideo ? "video" : "image" });
  } catch (err: unknown) {
    console.error("Upload route error:", err);
    return NextResponse.json({ error: "Файл хуулахад алдаа гарлаа. Дахин оролдоно уу." }, { status: 500 });
  }
}

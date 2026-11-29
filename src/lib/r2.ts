import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { signV4, sha256Hex } from "./sigv4.mjs";

const R2_ACCOUNT_ID = process.env.R2_ACCOUNT_ID;
const R2_ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID;
const R2_SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY;
const R2_BUCKET_NAME = process.env.R2_BUCKET_NAME;
const R2_PUBLIC_URL = process.env.R2_PUBLIC_URL;

// The stored extension comes from the validated MIME type, never from the user's file name.
const EXT_BY_MIME: Record<string, string> = {
  "image/webp": ".webp",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/avif": ".avif",
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/quicktime": ".mov",
};

export function isAllowedMediaMime(mime: string): boolean {
  return mime in EXT_BY_MIME;
}

export async function uploadMedia(fileBuffer: Buffer, mimeType: string): Promise<string> {
  const ext = EXT_BY_MIME[mimeType];
  if (!ext) throw new Error("Unsupported media type");
  const uniqueName = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${ext}`;

  if (R2_ACCOUNT_ID && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY && R2_BUCKET_NAME && R2_PUBLIC_URL) {
    const key = `uploads/${uniqueName}`;
    const url = `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_BUCKET_NAME}/${key}`;
    const headers = signV4({
      method: "PUT",
      url,
      headers: { "content-type": mimeType },
      payloadHash: sha256Hex(fileBuffer),
      accessKeyId: R2_ACCESS_KEY_ID,
      secretAccessKey: R2_SECRET_ACCESS_KEY,
      region: "auto",
    });
    const res = await fetch(url, { method: "PUT", headers, body: new Uint8Array(fileBuffer) });
    if (!res.ok) {
      // Fail loudly: a silent local fallback would lose the file on the next deploy.
      throw new Error(`R2 upload failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
    }
    return `${R2_PUBLIC_URL.replace(/\/$/, "")}/${key}`;
  }

  if (process.env.VERCEL) {
    throw new Error("Vercel дээр R2 тохиргоо заавал хэрэгтэй (R2_* орчны хувьсагчид).");
  }

  // Local storage fallback (dev / single server with a persistent disk), served via /api/media/[filename]
  const uploadDir = path.join(process.env.LAMOUR_DATA_DIR || process.cwd(), "uploads");
  await fs.mkdir(uploadDir, { recursive: true });
  await fs.writeFile(path.join(uploadDir, uniqueName), fileBuffer);
  return `/api/media/${uniqueName}`;
}

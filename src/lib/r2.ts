import { createHash } from "node:crypto";
import { constants, createReadStream, promises as fs } from "node:fs";
import { Readable } from "node:stream";
import path from "node:path";
import { presignV4, signV4 } from "./sigv4.mjs";

/*
 * Where customer media lives.
 *   r2    — a PRIVATE Cloudflare R2 bucket (no public URL). Objects are only ever read through
 *           /api/media/<name>, which checks access and then redirects to a pre-signed URL valid for minutes.
 *   local — files on the server's volume (LAMOUR_DATA_DIR/uploads). Used in development, and in
 *           production only when MEDIA_STORAGE=local is set on purpose (the original Railway setup).
 * Files that already exist on the volume are always served from there first, so media uploaded before
 * R2 was configured keeps working, before and after it is copied to R2.
 */
const env = process.env;
const R2 = {
  account: env.R2_ACCOUNT_ID, key: env.R2_ACCESS_KEY_ID, secret: env.R2_SECRET_ACCESS_KEY, bucket: env.R2_BUCKET_NAME,
  // tests point this at a stand-in; normally the account's S3 endpoint
  endpoint: env.R2_ENDPOINT || (env.R2_ACCOUNT_ID ? `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : ""),
};
const REGION = "auto";
export const LOCAL_DIR = path.join(env.LAMOUR_DATA_DIR || process.cwd(), "uploads");

// The stored extension comes from the validated MIME type, never from the user's file name.
export const EXT_BY_MIME: Record<string, string> = {
  "image/webp": ".webp",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/avif": ".avif",
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/quicktime": ".mov",
  "audio/mpeg": ".mp3",
  "audio/mp4": ".m4a",
  "audio/x-m4a": ".m4a",
  "audio/aac": ".m4a",
  "audio/webm": ".weba",
  "audio/ogg": ".ogg",
  "audio/wav": ".wav",
  "audio/x-wav": ".wav",
};
export const MIME_BY_EXT: Record<string, string> = {
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".weba": "audio/webm",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
};

export function isAllowedMediaMime(mime: string): boolean {
  return mime in EXT_BY_MIME;
}

/** r2 when fully configured; local otherwise, which production must choose explicitly. */
export function storageMode(): "r2" | "local" {
  if (R2.key && R2.secret && R2.bucket && R2.endpoint) return "r2";
  if (env.NODE_ENV === "production" && env.MEDIA_STORAGE !== "local") {
    throw new Error("Медиа хадгалалт тохируулагдаагүй: R2_* хувьсагчид эсвэл MEDIA_STORAGE=local тохируулна уу.");
  }
  return "local";
}

const objectUrl = (name: string) => `${R2.endpoint}/${R2.bucket}/uploads/${name}`;
const auth = { accessKeyId: R2.key!, secretAccessKey: R2.secret!, region: REGION };

export function localPath(name: string): string {
  return path.join(LOCAL_DIR, name);
}
export async function localSize(name: string): Promise<number | null> {
  try {
    const st = await fs.stat(/*turbopackIgnore: true*/ localPath(name));
    return st.isFile() ? st.size : null;
  } catch {
    return null;
  }
}

/** Type, size and checksum of a file on the volume (used to record files uploaded before Phase 3). */
export async function describeLocalFile(name: string): Promise<{ mime: string; bytes: number; sha256: string } | null> {
  const bytes = await localSize(name);
  const mime = MIME_BY_EXT[path.extname(name).toLowerCase().replace(".jpeg", ".jpg").replace(".m4v", ".mp4")];
  if (!bytes || !mime) return null;
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(/*turbopackIgnore: true*/ localPath(name))) hash.update(chunk as Buffer);
  return { mime, bytes, sha256: hash.digest("hex") };
}

/** Stores a validated temp file under `name`, streaming it (never fully in memory), with bounded retries on transient R2 errors. */
export async function storeObject(p: { name: string; filePath: string; mime: string; bytes: number; sha256: string }): Promise<void> {
  if (storageMode() === "local") {
    await fs.mkdir(LOCAL_DIR, { recursive: true });
    // EXCL: an existing name is never overwritten
    await fs.copyFile(p.filePath, localPath(p.name), constants.COPYFILE_EXCL);
    return;
  }
  const url = objectUrl(p.name);
  let lastErr: Error = new Error("R2 upload failed");
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise(r => setTimeout(r, 400 * 2 ** (attempt - 1) + Math.random() * 200));
    const headers = signV4({
      method: "PUT", url, payloadHash: "UNSIGNED-PAYLOAD", ...auth,
      headers: { "content-type": p.mime, "content-length": String(p.bytes), "x-amz-meta-sha256": p.sha256 },
    });
    try {
      const res = await fetch(url, {
        method: "PUT", headers: { ...headers, "content-length": String(p.bytes) },
        body: Readable.toWeb(createReadStream(p.filePath)) as ReadableStream, duplex: "half",
        signal: AbortSignal.timeout(120_000),
      } as RequestInit);
      if (res.ok) return;
      lastErr = new Error(`R2 upload failed (${res.status})`);
      if (res.status !== 408 && res.status !== 429 && res.status < 500) throw lastErr;
    } catch (err) {
      if (err === lastErr) throw err;
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }
  throw lastErr;
}

/** Size and recorded checksum of an R2 object, or null when it is not there. */
export async function headObject(name: string): Promise<{ bytes: number; sha256: string | null } | null> {
  const url = objectUrl(name);
  const res = await fetch(url, { method: "HEAD", headers: signV4({ method: "HEAD", url, payloadHash: "UNSIGNED-PAYLOAD", ...auth }), signal: AbortSignal.timeout(30_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`R2 head failed (${res.status})`);
  return { bytes: Number(res.headers.get("content-length")), sha256: res.headers.get("x-amz-meta-sha256") };
}

/** The first `bytes` bytes of an R2 object, enough to check what kind of file it really is. */
export async function readObjectStart(name: string, bytes: number): Promise<Buffer> {
  const res = await fetch(presignedGetUrl(name, 60), { headers: { range: `bytes=0-${bytes - 1}` }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`R2 read failed (${res.status})`);
  return Buffer.from(await res.arrayBuffer()).subarray(0, bytes);
}

/** A pre-signed read URL for a private object, valid `seconds`. */
export function presignedGetUrl(name: string, seconds: number): string {
  return presignV4({ url: objectUrl(name), ...auth, expiresSeconds: seconds });
}

/** A pre-signed PUT URL for direct browser-to-R2 uploads, valid `seconds`. */
export function presignedPutUrl(name: string, seconds: number): string {
  return presignV4({ method: "PUT", url: objectUrl(name), ...auth, expiresSeconds: seconds });
}

/** Removes a file from wherever it is (cleanup only). */
export async function deleteObject(name: string): Promise<void> {
  await fs.rm(/*turbopackIgnore: true*/ localPath(name), { force: true });
  if (storageMode() !== "r2") return;
  const url = objectUrl(name);
  const res = await fetch(url, { method: "DELETE", headers: signV4({ method: "DELETE", url, payloadHash: "UNSIGNED-PAYLOAD", ...auth }), signal: AbortSignal.timeout(30_000) });
  if (!res.ok && res.status !== 404) throw new Error(`R2 delete failed (${res.status})`);
}

import { NextResponse } from "next/server";
import { createReadStream } from "node:fs";
import path from "node:path";
import { localPath, localSize, MIME_BY_EXT, presignedGetUrl, storageMode } from "@/lib/r2";
import { isMediaName, ownerCookieName, ownerCookieValid, signatureValid } from "@/lib/media-guard";
import { getMediaAccess, isMediaOpen } from "@/lib/supabase";
import { pageOf } from "@/lib/error-words";
import { logError } from "@/lib/ops";

/*
 * Every customer file is read through here. Access needs either
 *   - a signed link (?e=&s=), which only the published gift hands out, valid for a few hours, or
 *   - the owner cookie of the file's museum, set after its edit token was checked (studio preview).
 * A museum whose storage period ended serves nothing until it is renewed. Files on the volume are
 * streamed with Range support; files only in the private bucket get a short-lived pre-signed redirect.
 */
const MAX_STREAM_CHUNK = 2 * 1024 * 1024; // 2MB per open-ended Range response for fast video start
const PRESIGN_SECONDS = 600;
const NOT_FOUND = () => NextResponse.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "no-store" } });

function streamNodeFile(filePath: string, start?: number, end?: number): ReadableStream<Uint8Array> {
  const nodeStream = createReadStream(/*turbopackIgnore: true*/ filePath, start !== undefined && end !== undefined ? { start, end } : undefined);
  return new ReadableStream<Uint8Array>({
    start(controller) {
      nodeStream.on("data", (chunk) => controller.enqueue(new Uint8Array(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))));
      nodeStream.on("end", () => controller.close());
      nodeStream.on("error", (err) => controller.error(err));
    },
    cancel() {
      nodeStream.destroy();
    },
  });
}

function cookieValue(req: Request, name: string): string | undefined {
  for (const part of (req.headers.get("cookie") || "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return undefined;
}

export async function GET(req: Request, context: { params: Promise<{ filename: string }> }) {
  const { filename } = await context.params;
  if (!filename || !isMediaName(filename)) return NOT_FOUND();
  try {
    const url = new URL(req.url);
    const signed = signatureValid(filename, url.searchParams.get("e"), url.searchParams.get("s"));
    const access = await getMediaAccess(filename);
    let allowed: boolean;
    if (access) {
      allowed = !access.closed
        && (signed || ownerCookieValid(access.museumId, cookieValue(req, ownerCookieName(access.museumId))));
    } else {
      // a file from before Phase 3 that no save has recorded yet: only through a gift's signed link
      allowed = signed && (await isMediaOpen(`/api/media/${filename}`));
    }
    if (!allowed) return NOT_FOUND();

    // MEDIA_SERVE_FROM=r2 (set only after scripts/migrate-media-to-r2.mjs --verify passes) sends reads to the
    // bucket even while the originals are still on the volume; unsetting it is the rollback.
    const fromBucket = process.env.MEDIA_SERVE_FROM === "r2" && storageMode() === "r2";
    const size = fromBucket ? null : await localSize(filename);
    const headers: Record<string, string> = {
      "Cache-Control": signed ? "private, max-age=3600" : "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-site",
    };
    if (size === null) {
      if (storageMode() !== "r2" || (!access && !fromBucket)) return NOT_FOUND();
      return new NextResponse(null, {
        status: 302,
        headers: {
          ...headers,
          // Let browsers reuse the signed R2 redirect for 3 min (well within 10 min presign TTL) to avoid repeated Railway/DB hits during video seeking.
          "Cache-Control": signed ? "private, max-age=180" : "private, no-store",
          Location: presignedGetUrl(filename, PRESIGN_SECONDS),
        },
      });
    }

    const ext = path.extname(filename).toLowerCase();
    Object.assign(headers, { "Content-Type": MIME_BY_EXT[ext.replace(".jpeg", ".jpg").replace(".m4v", ".mp4")] || "application/octet-stream", "Accept-Ranges": "bytes" });
    const range = req.headers.get("range");
    if (range) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(range.trim());
      const start = match ? Number(match[1]) : NaN;
      const end = match?.[2] ? Math.min(Number(match[2]), size - 1) : Math.min(start + MAX_STREAM_CHUNK - 1, size - 1);
      if (!match || start >= size || start > end) {
        return new NextResponse(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}` } });
      }
      return new NextResponse(streamNodeFile(localPath(filename), start, end), {
        status: 206,
        headers: { ...headers, "Content-Length": String(end - start + 1), "Content-Range": `bytes ${start}-${end}/${size}` },
      });
    }
    return new NextResponse(streamNodeFile(localPath(filename)), { status: 200, headers: { ...headers, "Content-Length": String(size) } });
  } catch (err) {
    await logError("Media route error:", err, { page: pageOf(req) });
    return NextResponse.json({ error: "Server error" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

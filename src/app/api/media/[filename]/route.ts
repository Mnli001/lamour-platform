import { NextResponse } from "next/server";
import { createReadStream, promises as fs } from "node:fs";
import path from "node:path";
import { isMediaOpen } from "@/lib/supabase";

const MIME_BY_EXT: Record<string, string> = {
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
};

const MAX_STREAM_CHUNK = 2 * 1024 * 1024; // 2MB per open-ended Range response for fast video start

async function findFile(safeName: string): Promise<{ filePath: string; size: number } | null> {
  const candidates = [
    path.join(process.env.LAMOUR_DATA_DIR || process.cwd(), "uploads", safeName),
    path.join(process.cwd(), "public", "uploads", safeName),
  ];
  for (const filePath of candidates) {
    try {
      // Runtime uploads only; don't let the bundler trace the whole project into the server output.
      const stat = await fs.stat(/*turbopackIgnore: true*/ filePath);
      if (stat.isFile()) return { filePath, size: stat.size };
    } catch {
      // try next
    }
  }
  return null;
}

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

export async function GET(
  req: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  if (!filename || !/^[a-zA-Z0-9._-]+$/.test(filename) || filename.includes("..")) {
    return NextResponse.json({ error: "Invalid filename" }, { status: 400 });
  }

  const found = await findFile(filename);
  if (!found || !(await isMediaOpen(`/api/media/${filename}`))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const ext = path.extname(filename).toLowerCase();
  const contentType = MIME_BY_EXT[ext] || "application/octet-stream";
  const baseHeaders: Record<string, string> = {
    "Content-Type": contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=86400",
    "Access-Control-Allow-Origin": "*",
    "Cross-Origin-Resource-Policy": "cross-origin",
  };

  const range = req.headers.get("range");
  if (range) {
    const match = /^bytes=(\d+)-(\d*)$/.exec(range.trim());
    if (!match) {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${found.size}` },
      });
    }
    const start = Number(match[1]);
    const requestedEnd = match[2] ? Math.min(Number(match[2]), found.size - 1) : Math.min(start + MAX_STREAM_CHUNK - 1, found.size - 1);
    if (start >= found.size || start > requestedEnd) {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${found.size}` },
      });
    }

    const length = requestedEnd - start + 1;
    return new NextResponse(streamNodeFile(found.filePath, start, requestedEnd), {
      status: 206,
      headers: {
        ...baseHeaders,
        "Content-Length": String(length),
        "Content-Range": `bytes ${start}-${requestedEnd}/${found.size}`,
      },
    });
  }

  return new NextResponse(streamNodeFile(found.filePath), {
    status: 200,
    headers: {
      ...baseHeaders,
      "Content-Length": String(found.size),
    },
  });
}

/*
 * Request bodies are read with a byte limit: a declared length over it is refused before reading, and
 * a body that keeps coming is cut off at it. Route handlers have no built-in limit of their own.
 */
export class BodyError extends Error {
  constructor(readonly status: 400 | 411 | 413) {
    super(status === 413 ? "Хүсэлт хэт том байна." : "Хүсэлтийн өгөгдөл буруу байна.");
  }
}

export async function readBytes(req: Request, maxBytes: number): Promise<Buffer> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) throw new BodyError(413);
  if (!req.body) throw new BodyError(400);
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new BodyError(413);
    }
    parts.push(value);
  }
  return Buffer.concat(parts);
}

export async function readJson(req: Request, maxBytes: number): Promise<unknown> {
  const raw = await readBytes(req, maxBytes);
  try {
    return JSON.parse(raw.toString("utf8"));
  } catch {
    throw new BodyError(400);
  }
}

/** The answer for a BodyError, or null for anything else (which the route handles as a server error). */
export function bodyErrorResponse(err: unknown): Response | null {
  return err instanceof BodyError ? Response.json({ error: err.message }, { status: err.status }) : null;
}

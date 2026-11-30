// shortcut: per-instance memory, resets on restart; move to Redis/Upstash when running several instances.
const hits = new Map<string, number[]>();

// The first X-Forwarded-For entry is whatever the client sent; the last one is added by our own proxy.
// shortcut: assumes exactly one proxy (Railway). Behind Cloudflare, read cf-connecting-ip instead.
export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || req.headers.get("x-real-ip") || "unknown";
}

/** true when the caller exceeded `limit` requests in the last `windowMs`. */
export function isRateLimited(req: Request, bucket: string, limit: number, windowMs: number): boolean {
  const key = `${bucket}:${clientIp(req)}`;
  const now = Date.now();
  const recent = (hits.get(key) || []).filter(t => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 10_000) {
    for (const [k, v] of hits) if (now - v[v.length - 1] > windowMs) hits.delete(k);
  }
  return recent.length > limit;
}

export const TOO_MANY = { error: "Хэт олон хүсэлт илгээлээ. Түр хүлээгээд дахин оролдоно уу." };

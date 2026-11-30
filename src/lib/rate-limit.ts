// shortcut: per-instance memory, resets on restart; move to Redis/Upstash when running several instances.
const hits = new Map<string, number[]>();

// Railway overwrites X-Real-IP (and the first X-Forwarded-For hop) with the real client address; the last
// X-Forwarded-For hop is Railway's own edge, which changes per request. Checked on production 2026-11-30.
// shortcut: behind Cloudflare these become Cloudflare's address; read cf-connecting-ip then.
export function clientIp(req: Request): string {
  return req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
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

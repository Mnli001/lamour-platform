import { getSupabase } from "./supabase";
import { logError } from "./ops";

/*
 * Rate limits. Every instance counts in memory; with Supabase the counts are also shared in Postgres
 * (migration 006, `rate_hit`), so several instances or a restart do not reset them. No Redis needed.
 */
const hits = new Map<string, number[]>();

/**
 * The client address from the one header the hosting edge sets and overwrites. Railway sets X-Real-IP
 * (checked on production 2026-11-30). Behind Cloudflare set TRUSTED_IP_HEADER=cf-connecting-ip.
 * X-Forwarded-For is not read: its first hop is whatever the client claims.
 */
export function clientIp(req: Request): string {
  const header = (process.env.TRUSTED_IP_HEADER || "x-real-ip").toLowerCase();
  const value = (req.headers.get(header) || "").split(",")[0].trim();
  return /^[0-9a-fA-F:.]{2,45}$/.test(value) ? value : "unknown";
}

function memoryHit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) || []).filter(t => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 10_000) {
    for (const [k, v] of hits) if (now - v[v.length - 1] > windowMs) hits.delete(k);
  }
  return recent.length > limit;
}

let sharedBroken = false;
async function sharedHit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const sb = sharedBroken ? null : getSupabase();
  if (!sb) return false;
  const { data, error } = await sb.rpc("rate_hit", { p_key: key, p_window_seconds: Math.max(1, Math.round(windowMs / 1000)), p_limit: limit });
  if (error) {
    // migration 006 missing or the database unreachable: the in-memory limit still applies
    sharedBroken = /rate_hit|function|schema cache/i.test(error.message);
    await logError("Shared rate limit unavailable:", error.message);
    return false;
  }
  return data === true;
}

/** true when the caller exceeded `limit` requests in the last `windowMs`. `key` defaults to the client address. */
export async function isRateLimited(req: Request, bucket: string, limit: number, windowMs: number, key = clientIp(req)): Promise<boolean> {
  const k = `${bucket}:${key}`;
  if (memoryHit(k, limit, windowMs)) return true;
  return sharedHit(k, limit, windowMs);
}

export const TOO_MANY = { error: "Хэт олон хүсэлт илгээлээ. Түр хүлээгээд дахин оролдоно уу." };

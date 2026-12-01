import { createHmac, timingSafeEqual } from "node:crypto";

const TOLERANCE_S = 300;

/** WirePayment-Signature: t=<unix s>,v1=<hex HMAC-SHA256(secret, t + "." + raw body)>, at most 5 minutes old. */

export function wireSignatureValid(header: string | null, rawBody: string, secret: string, nowS = Math.floor(Date.now() / 1000)): boolean {
  if (!header) return false;
  const parts = header.split(",").map(p => p.trim().split("=") as [string, string]);
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  const signatures = parts.filter(([k, v]) => k === "v1" && /^[0-9a-f]{64}$/.test(v ?? "")).map(([, v]) => Buffer.from(v, "hex"));
  if (!Number.isInteger(t) || Math.abs(nowS - t) > TOLERANCE_S || signatures.length === 0) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest();
  return signatures.some(s => s.length === expected.length && timingSafeEqual(s, expected));
}


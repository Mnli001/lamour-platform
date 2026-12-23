import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/*
 * The key in a shared demo link (/demo/<id>?v=<key>). It opens the demo to look at and nothing else: it is made
 * from the stored hash of the edit token, so the token cannot be worked out from it, and no API accepts it.
 * The server secret keeps it from being guessed offline; without the secret the link still works.
 */
export function demoViewKey(museumId: string, tokenHash: string): string {
  return createHmac("sha256", process.env.MEDIA_SIGNING_SECRET || "lamour").update(`demo-view:${museumId}:${tokenHash}`).digest("hex").slice(0, 32);
}

export function demoViewKeyValid(museumId: string, tokenHash: string | undefined, key: unknown): boolean {
  if (!tokenHash || typeof key !== "string" || !key) return false;
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(key), digest(demoViewKey(museumId, tokenHash)));
}

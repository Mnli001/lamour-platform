import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE = "lamour_admin";

/** The admin page stays locked until ADMIN_KEY (12+ characters) is set in the environment. */
export function adminKeySet(): boolean {
  return (process.env.ADMIN_KEY || "").length >= 12;
}

/** The cookie holds a hash of the key, never the key itself. */
export function adminCookieValue(): string {
  return createHash("sha256").update(`lamour-admin:${process.env.ADMIN_KEY}`).digest("hex");
}

export function sameSecret(a: string, b: string): boolean {
  const x = createHash("sha256").update(a).digest();
  const y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y);
}

export async function isAdmin(): Promise<boolean> {
  if (!adminKeySet()) return false;
  const value = (await cookies()).get(ADMIN_COOKIE)?.value;
  return Boolean(value) && sameSecret(value!, adminCookieValue());
}

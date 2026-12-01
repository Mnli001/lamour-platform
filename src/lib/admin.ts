import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { adminSessionValid, createAdminSession, revokeAdminSessions } from "./supabase";

/*
 * Admin sign-in: ADMIN_KEY is checked once, then the browser holds a random session token (HttpOnly,
 * SameSite=Strict, Secure in production). Only the token's hash is stored. A session ends after
 * SESSION_HOURS, on logout, or when every session is revoked; a new sign-in always gets a new token.
 */
export const ADMIN_COOKIE = "lamour_admin";
export const SESSION_HOURS = 12;

/** The admin page stays locked until ADMIN_KEY (12+ characters) is set in the environment. */
export function adminKeySet(): boolean {
  return (process.env.ADMIN_KEY || "").length >= 12;
}

export function sameSecret(a: string, b: string): boolean {
  const x = createHash("sha256").update(a).digest();
  const y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y);
}

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** Starts a session and returns the cookie to set. */
export async function startAdminSession(): Promise<{ name: string; value: string; options: Record<string, unknown> }> {
  const token = randomBytes(32).toString("base64url");
  await createAdminSession(hashOf(token), new Date(Date.now() + SESSION_HOURS * 3_600_000));
  return {
    name: ADMIN_COOKIE,
    value: token,
    options: { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: SESSION_HOURS * 3600 },
  };
}

/** Ends the session in this browser's cookie, or every session. */
export async function endAdminSession(token: string | undefined, everywhere = false): Promise<void> {
  if (everywhere) return revokeAdminSessions();
  if (token && TOKEN.test(token)) await revokeAdminSessions(hashOf(token));
}

export async function isAdmin(): Promise<boolean> {
  if (!adminKeySet()) return false;
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!token || !TOKEN.test(token)) return false;
  return adminSessionValid(hashOf(token));
}

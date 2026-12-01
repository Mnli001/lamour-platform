import { NextResponse } from "next/server";
import { refuseCrossSite } from "@/lib/csrf";
import { ADMIN_COOKIE, adminKeySet, endAdminSession, isAdmin, sameSecret, startAdminSession } from "@/lib/admin";
import { isRateLimited } from "@/lib/rate-limit";
import { readBytes } from "@/lib/http";
import { securityEvent } from "@/lib/ops";

const back = (query = "") => new NextResponse(null, { status: 303, headers: { Location: `/admin${query}`, "Cache-Control": "no-store" } });

function cookieOf(req: Request): string | undefined {
  for (const part of (req.headers.get("cookie") || "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === ADMIN_COOKIE) return v.join("=");
  }
  return undefined;
}

export async function POST(req: Request) {
  const csrf = await refuseCrossSite(req);
  if (csrf) return csrf;
  let form: URLSearchParams;
  try {
    form = new URLSearchParams((await readBytes(req, 4096)).toString("utf8"));
  } catch {
    return back("?e=bad");
  }

  // Sign out here, or everywhere (every session, any browser).
  if (form.get("logout")) {
    const everywhere = form.get("logout") === "all";
    // ending everyone's sessions is an admin action; ending one's own needs only that cookie
    if (everywhere && !(await isAdmin())) {
      await securityEvent("admin_revoke_all_refused", req);
      return back("?e=bad");
    }
    await endAdminSession(cookieOf(req), everywhere);
    const res = back();
    res.cookies.delete(ADMIN_COOKIE);
    return res;
  }

  // per address, and across all addresses together, so a botnet cannot guess the key either
  if (await isRateLimited(req, "admin-login", 8, 15 * 60_000) || await isRateLimited(req, "admin-login-all", 60, 60 * 60_000, "all")) {
    await securityEvent("admin_login_throttled", req);
    return back("?e=wait");
  }
  const key = form.get("key");
  if (!adminKeySet() || typeof key !== "string" || key.length > 512 || !sameSecret(key, process.env.ADMIN_KEY!)) {
    await securityEvent("admin_login_failed", req);
    return back("?e=bad");
  }

  await endAdminSession(cookieOf(req)); // a sign-in never reuses an earlier token
  const session = await startAdminSession();
  const res = back();
  res.cookies.set(session.name, session.value, session.options);
  await securityEvent("admin_login", req);
  return res;
}

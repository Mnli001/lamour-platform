import { NextResponse } from "next/server";
import { ADMIN_COOKIE, adminCookieValue, adminKeySet, sameSecret } from "@/lib/admin";
import { isRateLimited } from "@/lib/rate-limit";

const back = (query = "") => new NextResponse(null, { status: 303, headers: { Location: `/admin${query}` } });

export async function POST(req: Request) {
  if (isRateLimited(req, "admin-login", 8, 15 * 60_000)) return back("?e=wait");
  const form = await req.formData();
  const key = form.get("key");

  if (form.get("logout")) {
    const res = back();
    res.cookies.delete(ADMIN_COOKIE);
    return res;
  }
  if (!adminKeySet() || typeof key !== "string" || !sameSecret(key, process.env.ADMIN_KEY!)) return back("?e=bad");

  const res = back();
  res.cookies.set(ADMIN_COOKIE, adminCookieValue(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 30 * 86_400,
  });
  return res;
}

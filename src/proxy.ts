import { NextResponse, type NextRequest } from "next/server";

/*
 * Runs before every request (Next.js 16 "proxy", formerly middleware):
 * Security headers for pages and templates, with a Content-Security-Policy suited to each kind of page.
 * It does not run for /api: Next.js buffers the body of every request a proxy sees (10 MB cap), which
 * would break large uploads. API routes set their own headers and check CSRF themselves (src/lib/csrf.ts).
 */

import { COMMON, cspFor } from "./lib/csp";

const dev = process.env.NODE_ENV !== "production";

export function proxy(req: NextRequest) {
  const res = NextResponse.next();
  for (const [k, v] of Object.entries(COMMON)) res.headers.set(k, v);
  if (!dev) res.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  res.headers.set("Content-Security-Policy", cspFor(req.nextUrl.pathname));
  if (req.nextUrl.pathname.startsWith("/admin")) {
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("X-Robots-Tag", "noindex");
  }
  return res;
}

export const config = {
  // pages and HTML templates; skip Next's hashed build files, /api (see above), and static assets/videos
  matcher: [
    "/((?!_next/static|_next/image|api/|videos/|assets/|templates/engine/|favicon\\.ico|robots\\.txt|sitemap\\.xml|lamour-logo\\.svg).*)",
  ],
};

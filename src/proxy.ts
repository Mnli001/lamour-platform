import { NextResponse, type NextRequest } from "next/server";

/*
 * Runs before every request (Next.js 16 "proxy", formerly middleware):
 * Security headers for pages and templates, with a Content-Security-Policy suited to each kind of page.
 * It does not run for /api: Next.js buffers the body of every request a proxy sees (10 MB cap), which
 * would break large uploads. API routes set their own headers and check CSRF themselves (src/lib/csrf.ts).
 */

const R2 = "https://*.r2.cloudflarestorage.com";
const dev = process.env.NODE_ENV !== "production";

// The 1D/2D/3D templates: one inline script each (vendored Three.js and PeerJS are inlined or local),
// Google Fonts, piano samples and recordings, media from the private bucket, PeerJS signalling.
const TEMPLATE_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'" + (dev ? " 'unsafe-eval'" : ""),
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  `img-src 'self' data: blob: ${R2}`,
  `media-src 'self' data: blob: ${R2} https://upload.wikimedia.org https://tonejs.github.io`,
  `connect-src 'self' data: blob: ${R2} https://tonejs.github.io https://upload.wikimedia.org https://0.peerjs.com wss://0.peerjs.com`,
  "worker-src 'self' blob:",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

// The Next.js pages (landing, studio, gift page, admin): their own scripts and styles, the templates in
// same-origin iframes, nothing from other sites. Inline scripts are Next's own bootstrap.
const APP_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'" + (dev ? " 'unsafe-eval'" : ""),
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  `img-src 'self' data: blob: ${R2}`,
  `media-src 'self' data: blob: ${R2}`,
  "connect-src 'self'" + (dev ? " ws: wss:" : ""),
  "frame-src 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const COMMON: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "SAMEORIGIN",
  "Cross-Origin-Opener-Policy": "same-origin",
  // camera and microphone: selfie and voice notes in the templates; nothing else is used
  "Permissions-Policy": "camera=(self), microphone=(self), fullscreen=(self), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), magnetometer=(), gyroscope=(), accelerometer=(), interest-cohort=()",
};

export function proxy(req: NextRequest) {
  const res = NextResponse.next();
  for (const [k, v] of Object.entries(COMMON)) res.headers.set(k, v);
  if (!dev) res.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  res.headers.set("Content-Security-Policy", req.nextUrl.pathname.startsWith("/templates/") ? TEMPLATE_CSP : APP_CSP);
  if (req.nextUrl.pathname.startsWith("/admin")) {
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("X-Robots-Tag", "noindex");
  }
  return res;
}

export const config = {
  // pages and templates; not Next's hashed build files, not /api (see above)
  matcher: ["/((?!_next/static|_next/image|api/).*)"],
};

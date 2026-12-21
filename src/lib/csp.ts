/*
 * Content-Security-Policy per kind of page (applied in src/proxy.ts). Kept apart from the proxy so tests can import it.
 */
const R2 = "https://*.r2.cloudflarestorage.com";
const dev = process.env.NODE_ENV !== "production";

// The 1D/2D/3D templates: one inline script each (vendored Three.js and PeerJS are inlined or local),
// Google Fonts, piano samples and recordings, media from the private bucket, PeerJS signalling.
// The IFrame API loads its versioned widget script from /s/player/.
const templateCsp = (is3D: boolean) => [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'" + (is3D ? " 'wasm-unsafe-eval' https://www.youtube.com/iframe_api https://www.youtube.com/s/player/" : "") + (dev ? " 'unsafe-eval'" : ""),
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  `img-src 'self' data: blob: ${R2}`,
  `media-src 'self' data: blob: ${R2} https://upload.wikimedia.org https://tonejs.github.io`,
  `connect-src 'self' data: blob: ${R2} https://tonejs.github.io https://upload.wikimedia.org https://0.peerjs.com wss://0.peerjs.com`,
  "worker-src 'self' blob:",
  "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");
const TEMPLATE_CSP = templateCsp(false);
// Only the 3D template decodes compressed GLB (Draco/meshopt/Basis WebAssembly); WASM compile only, never JS eval.
const TEMPLATE_3D_CSP = templateCsp(true);

// The Next.js pages (landing, studio, gift page, admin): their own scripts and styles, the templates in
// same-origin iframes, plus optional GA4 / Meta Pixel domains only when those env vars are explicitly enabled.
const GA_ENABLED = Boolean(process.env.NEXT_PUBLIC_GA_ID?.trim());
const PIXEL_ENABLED = Boolean(process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim());

const APP_SCRIPT_EXTRA = [
  GA_ENABLED ? "https://www.googletagmanager.com" : "",
  PIXEL_ENABLED ? "https://connect.facebook.net" : "",
].filter(Boolean).join(" ");

const APP_CONNECT_EXTRA = [
  GA_ENABLED ? "https://www.google-analytics.com https://region1.google-analytics.com https://www.googletagmanager.com" : "",
  PIXEL_ENABLED ? "https://www.facebook.com https://connect.facebook.net" : "",
].filter(Boolean).join(" ");

const APP_IMG_EXTRA = [
  GA_ENABLED ? "https://www.google-analytics.com" : "",
  PIXEL_ENABLED ? "https://www.facebook.com" : "",
].filter(Boolean).join(" ");

const APP_CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}${APP_SCRIPT_EXTRA ? ` ${APP_SCRIPT_EXTRA}` : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  `img-src 'self' data: blob: ${R2}${APP_IMG_EXTRA ? ` ${APP_IMG_EXTRA}` : ""}`,
  `media-src 'self' data: blob: ${R2}`,
  `connect-src 'self' ${R2}${dev ? " ws: wss:" : ""}${APP_CONNECT_EXTRA ? ` ${APP_CONNECT_EXTRA}` : ""}`,
  "frame-src 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

export const COMMON: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "SAMEORIGIN",
  "Cross-Origin-Opener-Policy": "same-origin",
  // camera and microphone: selfie and voice notes in the templates; nothing else is used
  "Permissions-Policy": "camera=(self), microphone=(self), fullscreen=(self), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), magnetometer=(), gyroscope=(), accelerometer=(), interest-cohort=()",
};

export function cspFor(path: string): string {
  if (path.startsWith("/templates/3d")) return TEMPLATE_3D_CSP;
  return path.startsWith("/templates/") ? TEMPLATE_CSP : APP_CSP;
}


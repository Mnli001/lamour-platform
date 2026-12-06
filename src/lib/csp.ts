/*
 * Content-Security-Policy per kind of page (applied in src/proxy.ts). Kept apart from the proxy so tests can import it.
 */
const R2 = "https://*.r2.cloudflarestorage.com";
const dev = process.env.NODE_ENV !== "production";

// The 1D/2D/3D templates: one inline script each (vendored Three.js and PeerJS are inlined or local),
// Google Fonts, piano samples and recordings, media from the private bucket, PeerJS signalling.
const templateCsp = (wasm: boolean) => [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'" + (wasm ? " 'wasm-unsafe-eval'" : "") + (dev ? " 'unsafe-eval'" : ""),
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  `img-src 'self' data: blob: ${R2}`,
  `media-src 'self' data: blob: ${R2} https://upload.wikimedia.org https://tonejs.github.io`,
  `connect-src 'self' data: blob: ${R2} https://tonejs.github.io https://upload.wikimedia.org https://0.peerjs.com wss://0.peerjs.com`,
  "worker-src 'self' blob:",
  ...(wasm ? ["frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com"] : []),
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");
const TEMPLATE_CSP = templateCsp(false);
// Only the 3D template decodes compressed GLB (Draco/meshopt/Basis WebAssembly); WASM compile only, never JS eval.
const TEMPLATE_3D_CSP = templateCsp(true);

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


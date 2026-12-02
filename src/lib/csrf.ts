import { securityEvent } from "./ops";

/*
 * CSRF: a state-changing request must come from this site. Browsers always send Sec-Fetch-Site and/or
 * Origin on such requests; a cross-site one is refused. A request with neither is not from a browser,
 * so it carries no ambient cookies to abuse. Called at the top of each POST route (not in proxy.ts:
 * the proxy would buffer every request body in memory, which breaks large uploads).
 */
export function crossSite(req: Request): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return true;
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  try {
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

/** A 403 for a cross-site request, or null to go on. */
export async function refuseCrossSite(req: Request): Promise<Response | null> {
  if (!crossSite(req)) return null;
  await securityEvent("csrf_refused", req);
  return Response.json({ error: "Хүсэлтийг хүлээн авах боломжгүй." }, { status: 403 });
}

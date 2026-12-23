import { NextResponse } from "next/server";
import { bodyErrorResponse, readJson } from "@/lib/http";
import { isRateLimited, TOO_MANY } from "@/lib/rate-limit";
import { recordVisit } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const BOT_RE = /bot|crawler|spider|headless|lighthouse|preview|facebookexternalhit|slurp|bingpreview/i;

export async function POST(req: Request) {
  try {
    const ua = req.headers.get("user-agent") || "";
    if (BOT_RE.test(ua)) {
      return NextResponse.json({ ok: true, ignored: "bot" });
    }

    // generous, because many phones can share one address; it only stops a script from filling the log
    if (await isRateLimited(req, "visit", 300, 10 * 60_000)) return NextResponse.json(TOO_MANY, { status: 429 });

    const body = (await readJson(req, 2 * 1024)) as {
      path?: unknown;
      visitorId?: unknown;
      source?: unknown;
      device?: unknown;
    } | null;

    if (!body || typeof body.path !== "string" || typeof body.visitorId !== "string") {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const device =
      body.device === "desktop" || body.device === "mobile"
        ? body.device
        : /mobile|android|iphone|ipad|ipod/i.test(ua)
          ? "mobile"
          : "desktop";

    await recordVisit({
      path: body.path,
      visitorId: body.visitorId,
      source: typeof body.source === "string" ? body.source : "direct",
      device,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return bodyErrorResponse(err) ?? NextResponse.json({ ok: false }, { status: 500 });
  }
}

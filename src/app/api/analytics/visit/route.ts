import { NextResponse } from "next/server";
import { recordVisit } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const BOT_RE = /bot|crawler|spider|headless|lighthouse|preview|facebookexternalhit|slurp|bingpreview/i;

export async function POST(req: Request) {
  try {
    const ua = req.headers.get("user-agent") || "";
    if (BOT_RE.test(ua)) {
      return NextResponse.json({ ok: true, ignored: "bot" });
    }

    const body = (await req.json().catch(() => null)) as {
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
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

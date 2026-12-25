import { NextResponse } from "next/server";
import { bodyErrorResponse, readJson } from "@/lib/http";
import { readSteps, saveSteps } from "@/lib/journey";
import { isRateLimited, TOO_MANY } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const BOT_RE = /bot|crawler|spider|headless|lighthouse|preview|facebookexternalhit|slurp|bingpreview/i;

/** How far a visitor has come, a few steps at a time (src/lib/steps.ts). */
export async function POST(req: Request) {
  try {
    if (BOT_RE.test(req.headers.get("user-agent") || "")) return NextResponse.json({ ok: true, ignored: "bot" });
    // generous, because many phones can share one address; it only stops a script from filling the log
    if (await isRateLimited(req, "step", 600, 10 * 60_000)) return NextResponse.json(TOO_MANY, { status: 429 });
    const rows = readSteps(await readJson(req, 8 * 1024));
    if (!rows) return NextResponse.json({ ok: false }, { status: 400 });
    await saveSteps(rows);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return bodyErrorResponse(err) ?? NextResponse.json({ ok: false }, { status: 500 });
  }
}

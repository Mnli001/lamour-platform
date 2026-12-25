import { NextResponse } from "next/server";
import { readFeedback, saveFeedback } from "@/lib/feedback";
import { bodyErrorResponse, readJson } from "@/lib/http";
import { pageOf } from "@/lib/error-words";
import { logError } from "@/lib/ops";
import { isRateLimited, TOO_MANY } from "@/lib/rate-limit";
import { notifyTelegramFeedback } from "@/lib/telegram";

export const dynamic = "force-dynamic";

/** A visitor's word or wish: kept, then told to the owner on Telegram at once. */
export async function POST(req: Request) {
  try {
    if (await isRateLimited(req, "feedback", 6, 10 * 60_000)) return NextResponse.json(TOO_MANY, { status: 429 });
    const f = readFeedback(await readJson(req, 8 * 1024));
    if (!f) return NextResponse.json({ error: "Арай дэлгэрэнгүй бичээрэй." }, { status: 400 });
    await saveFeedback(f);
    void notifyTelegramFeedback(f).catch(() => {});
    return NextResponse.json({ ok: true });
  } catch (err) {
    const known = bodyErrorResponse(err);
    if (known) return known;
    await logError("Feedback failed:", err, { page: pageOf(req) });
    return NextResponse.json({ error: "Илгээж чадсангүй. Дахиад оролдоорой." }, { status: 500 });
  }
}

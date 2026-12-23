import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getTelegramConfig, handleTelegramUpdate, type TelegramUpdate } from "@/lib/telegram";
import { readJson, BodyError, bodyErrorResponse } from "@/lib/http";
import { isRateLimited } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

function secretMatches(provided: string | null, expected: string): boolean {
  if (!expected) return true;
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Telegram Bot webhook endpoint: POST /api/telegram/webhook
 * Receives /today, /stats, /recent, /errors, /status, /help commands and inline button taps.
 */
export async function POST(req: Request) {
  const { token, webhookSecret } = getTelegramConfig();
  if (!token) {
    return NextResponse.json({ ok: false, error: "Not configured" }, { status: 503 });
  }
  if (!secretMatches(req.headers.get("x-telegram-bot-api-secret-token"), webhookSecret)) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }
  // Without TELEGRAM_WEBHOOK_SECRET anyone can post here (the start-up log warns about it). The bot keeps
  // working for the owner, but each address gets only a few commands, so it cannot be used to flood a chat.
  if (!webhookSecret && (await isRateLimited(req, "telegram", 30, 10 * 60_000))) {
    return NextResponse.json({ ok: false, error: "Too many requests" }, { status: 429 });
  }

  let update: TelegramUpdate;
  try {
    update = (await readJson(req, 64 * 1024)) as TelegramUpdate;
  } catch (err) {
    if (err instanceof BodyError) return bodyErrorResponse(err) ?? NextResponse.json({ ok: false }, { status: 400 });
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  try {
    await handleTelegramUpdate(update);
  } catch (err) {
    console.error("[telegram webhook]", err instanceof Error ? err.message : String(err));
  }
  // Always return 200 to Telegram so it does not retry the same command endlessly
  return NextResponse.json({ ok: true });
}

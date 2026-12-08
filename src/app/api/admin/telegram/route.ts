import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { refuseCrossSite } from "@/lib/csrf";
import { buildTodayReport, sendTelegramMessage, setupTelegramWebhook } from "@/lib/telegram";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const csrf = await refuseCrossSite(req);
  if (csrf) return csrf;
  if (!(await isAdmin())) {
    return NextResponse.json({ ok: false, error: "Зөвшөөрөлгүй хандалт." }, { status: 401 });
  }

  let body: { action?: string } = {};
  try {
    body = (await req.json()) as { action?: string };
  } catch {
    return NextResponse.json({ ok: false, error: "Буруу хүсэлт." }, { status: 400 });
  }

  if (body.action === "webhook") {
    const origin = (process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin).replace(/\/$/, "");
    const res = await setupTelegramWebhook(origin);
    if (!res.ok) {
      return NextResponse.json({ ok: false, error: res.error || "Webhook холбоход алдаа гарлаа." }, { status: 400 });
    }
    return NextResponse.json({
      ok: true,
      message: `Webhook амжилттай холбогдлоо (${res.webhookUrl}). Одоо Telegram бот руугаа /today эсвэл /start гэж бичээд шалгаарай.`,
    });
  }

  if (body.action === "report") {
    const report = await buildTodayReport("📊 L'AMOUR — Шууд тайлан");
    const res = await sendTelegramMessage(report, { withMenu: true });
    if (!res.ok) {
      return NextResponse.json({ ok: false, error: res.error || "Тайлан илгээхэд алдаа гарлаа." }, { status: 400 });
    }
    return NextResponse.json({ ok: true, message: "Тайлан Telegram руу амжилттай илгээгдлээ!" });
  }

  return NextResponse.json({ ok: false, error: "Тодорхойгүй үйлдэл." }, { status: 400 });
}

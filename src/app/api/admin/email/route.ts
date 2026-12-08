import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { refuseCrossSite } from "@/lib/csrf";
import { getEmailConfig, sendBroadcastEmail, sendEmail } from "@/lib/email";
import { listCustomerEmails } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const csrf = await refuseCrossSite(req);
  if (csrf) return csrf;
  if (!(await isAdmin())) {
    return NextResponse.json({ ok: false, error: "Зөвшөөрөлгүй хандалт." }, { status: 401 });
  }

  let body: { action?: string; subject?: string; message?: string; to?: string } = {};
  try {
    body = (await req.json()) as { action?: string; subject?: string; message?: string; to?: string };
  } catch {
    return NextResponse.json({ ok: false, error: "Буруу хүсэлт." }, { status: 400 });
  }

  const cfg = getEmailConfig();
  if (!cfg.configured) {
    return NextResponse.json(
      { ok: false, error: "Railway дээр GMAIL_SCRIPT_URL (эсвэл GMAIL_USER + GMAIL_APP_PASSWORD) хувьсагчаа эхлээд нэмнэ үү." },
      { status: 400 },
    );
  }

  if (body.action === "test") {
    const to = (body.to || cfg.user).trim();
    if (!to) {
      return NextResponse.json(
        { ok: false, error: "Тест имэйл хүлээн авах GMAIL_USER хаягаа Railway дээр оруулна уу." },
        { status: 400 },
      );
    }
    const res = await sendEmail({
      to,
      subject: "L'AMOUR — Gmail имэйл систем амжилттай холбогдлоо ✨",
      text: "Сайн байна уу! Таны L'AMOUR сайтын Gmail имэйл илгээх систем амжилттай ажиллаж байна.",
      html: `<div style="font-family:sans-serif;padding:20px;background:#1b1318;color:#f5ede6;border-radius:12px;">
        <h2 style="color:#d6b078;margin-top:0;">L'AMOUR — Имэйл систем бэлэн боллоо ✨</h2>
        <p>Таны Gmail SMTP холболт амжилттай ажиллаж байна. Одоо хэрэглэгчид төлбөр төлмөгц бэлгийн холбоос болон мэдээлэл автоматаар очно.</p>
      </div>`,
    });
    if (!res.ok) {
      return NextResponse.json({ ok: false, error: res.error || "Тест имэйл илгээж чадсангүй." }, { status: 400 });
    }
    return NextResponse.json({ ok: true, message: `Тест имэйл ${to} хаяг руу амжилттай илгээгдлээ!` });
  }

  if (body.action === "broadcast") {
    const subject = (body.subject || "").trim().slice(0, 140);
    const message = (body.message || "").trim().slice(0, 4000);
    if (!subject || !message) {
      return NextResponse.json({ ok: false, error: "Гарчиг болон мессежээ бүрэн бичнэ үү." }, { status: 400 });
    }
    const recipients = await listCustomerEmails();
    if (recipients.length === 0) {
      return NextResponse.json({ ok: false, error: "Одоогоор бүртгэгдсэн хэрэглэгчийн имэйл алга байна." }, { status: 400 });
    }
    const result = await sendBroadcastEmail({ recipients, subject, message });
    if (result.sent === 0) {
      return NextResponse.json({ ok: false, error: result.lastError || "Имэйл илгээж чадсангүй." }, { status: 400 });
    }
    return NextResponse.json({
      ok: true,
      message: `${result.sent} хэрэглэгч рүү амжилттай илгээлээ${result.failed > 0 ? ` (${result.failed} амжилтгүй)` : ""}!`,
    });
  }

  return NextResponse.json({ ok: false, error: "Тодорхойгүй үйлдэл." }, { status: 400 });
}

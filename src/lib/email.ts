import tls from "node:tls";
import type { Tier } from "./schema";
import { STORAGE_DAYS } from "./site";
import { getMuseumContact } from "./db/museums";
import { logError } from "./ops";

/*
 * Zero-dependency Gmail SMTP mailer (smtps://smtp.gmail.com:465) using Node's built-in `node:tls`.
 * Works 100% free with a personal Gmail + Google App Password — no custom domain required.
 */

export function getEmailConfig() {
  const user = (process.env.GMAIL_USER || "").trim();
  const pass = (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "").trim();
  const scriptUrl = (process.env.GMAIL_SCRIPT_URL || "").trim();
  const scriptSecret = (process.env.GMAIL_SCRIPT_SECRET || "").trim();
  const fromName = (process.env.EMAIL_FROM_NAME || "L'AMOUR Музей").trim();
  const mode: "script" | "smtp" | "none" = scriptUrl ? "script" : user && pass ? "smtp" : "none";
  return { user, pass, scriptUrl, scriptSecret, fromName, mode, configured: mode !== "none" };
}

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;

export function isValidEmail(email: string): boolean {
  const s = email.trim();
  return s.length <= 254 && !/[\r\n]/.test(s) && EMAIL_RE.test(s);
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function encodeHeaderUtf8(s: string): string {
  const clean = s.replace(/[\r\n]+/g, " ").trim();
  return `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?=`;
}

function wrapBase64(s: string): string {
  const b64 = Buffer.from(s, "utf8").toString("base64");
  return b64.match(/.{1,76}/g)?.join("\r\n") ?? "";
}

function buildMimeMessage(opts: {
  fromName: string;
  fromEmail: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}): string {
  const boundary = `lamour_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const date = new Date().toUTCString();
  const msgId = `<${Date.now()}.${Math.random().toString(36).slice(2)}@lamour.local>`;
  return [
    `From: ${encodeHeaderUtf8(opts.fromName)} <${opts.fromEmail}>`,
    `To: <${opts.to}>`,
    `Subject: ${encodeHeaderUtf8(opts.subject)}`,
    `Date: ${date}`,
    `Message-ID: ${msgId}`,
    `MIME-Version: 1.0`,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    ``,
    `--${boundary}`,
    `Content-Type: text/plain; charset="UTF-8"`,
    `Content-Transfer-Encoding: base64`,
    ``,
    wrapBase64(opts.text),
    ``,
    `--${boundary}`,
    `Content-Type: text/html; charset="UTF-8"`,
    `Content-Transfer-Encoding: base64`,
    ``,
    wrapBase64(opts.html),
    ``,
    `--${boundary}--`,
    ``,
  ].join("\r\n");
}

function smtpSendRaw(opts: {
  user: string;
  pass: string;
  to: string;
  raw: string;
}): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host: "smtp.gmail.com", port: 465, servername: "smtp.gmail.com" });
    let buf = "";
    let settled = false;
    let waiter: ((res: { code: number; text: string }) => void) | null = null;
    const queue: { code: number; text: string }[] = [];

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      if (err) reject(err);
      else resolve();
    };

    const timer = setTimeout(() => finish(new Error("Gmail SMTP timeout (15s)")), 15_000);

    socket.on("error", (err) => finish(err instanceof Error ? err : new Error(String(err))));
    socket.on("close", () => {
      if (!settled) finish(new Error("Gmail SMTP холболт тасарлаа"));
    });

    socket.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      const lines = buf.split("\r\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        if (!line) continue;
        // Multi-line SMTP replies have '-' at index 3 (e.g. 250-SIZE); final line has ' '
        if (/^\d{3} /.test(line)) {
          const item = { code: Number(line.slice(0, 3)), text: line };
          if (waiter) {
            const fn = waiter;
            waiter = null;
            fn(item);
          } else {
            queue.push(item);
          }
        }
      }
    });

    const readReply = () =>
      new Promise<{ code: number; text: string }>((res) => {
        const next = queue.shift();
        if (next) res(next);
        else waiter = res;
      });

    const cmd = async (line: string, expectedCodes: number[]) => {
      socket.write(`${line}\r\n`);
      const r = await readReply();
      if (!expectedCodes.includes(r.code)) {
        throw new Error(`SMTP ${r.code}: ${r.text}`);
      }
      return r;
    };

    (async () => {
      try {
        const greeting = await readReply();
        if (greeting.code !== 220) throw new Error(`SMTP greeting ${greeting.code}: ${greeting.text}`);
        await cmd("EHLO lamour.local", [250]);
        await cmd("AUTH LOGIN", [334]);
        await cmd(Buffer.from(opts.user, "utf8").toString("base64"), [334]);
        await cmd(Buffer.from(opts.pass, "utf8").toString("base64"), [235]);
        await cmd(`MAIL FROM:<${opts.user}>`, [250]);
        await cmd(`RCPT TO:<${opts.to}>`, [250, 251]);
        await cmd("DATA", [354]);
        socket.write(`${opts.raw}\r\n.\r\n`);
        const done = await readReply();
        if (done.code !== 250) throw new Error(`SMTP DATA ${done.code}: ${done.text}`);
        socket.write("QUIT\r\n");
        finish();
      } catch (err) {
        finish(err instanceof Error ? err : new Error(String(err)));
      }
    })();
  });
}

function describeErr(err: unknown): string {
  if (err instanceof AggregateError) {
    const parts = err.errors.map((e) => (e instanceof Error ? `${(e as NodeJS.ErrnoException).code || ""} ${e.message}`.trim() : String(e))).filter(Boolean);
    return parts.join("; ") || err.message || "AggregateError (SMTP port blocked)";
  }
  if (err instanceof Error) {
    const code = (err as NodeJS.ErrnoException).code;
    return [code, err.message].filter(Boolean).join(": ") || err.name;
  }
  return String(err);
}

export async function sendEmail(opts: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ ok: boolean; error?: string }> {
  const cfg = getEmailConfig();
  if (!cfg.configured) {
    return { ok: false, error: "GMAIL_SCRIPT_URL эсвэл GMAIL_USER + GMAIL_APP_PASSWORD тохируулагдаагүй байна." };
  }
  const to = opts.to.trim();
  if (!isValidEmail(to)) {
    return { ok: false, error: "Имэйл хаяг буруу форматтай байна." };
  }

  // Preferred on Railway (HTTPS port 443 is never blocked unlike SMTP port 465)
  if (cfg.mode === "script") {
    try {
      const res = await fetch(cfg.scriptUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to,
          subject: opts.subject,
          html: opts.html,
          text: opts.text,
          fromName: cfg.fromName,
          ...(cfg.scriptSecret ? { secret: cfg.scriptSecret } : {}),
        }),
        redirect: "follow",
        signal: AbortSignal.timeout(15_000),
      });
      const bodyText = await res.text();
      let parsed: { ok?: boolean; error?: string } | null = null;
      try {
        parsed = JSON.parse(bodyText) as { ok?: boolean; error?: string };
      } catch {
        parsed = null;
      }
      if (!res.ok || (parsed && parsed.ok === false)) {
        const msg = parsed?.error || `Apps Script HTTP ${res.status}: ${bodyText.slice(0, 160)}`;
        await logError("Gmail Script send error:", msg);
        return { ok: false, error: msg };
      }
      return { ok: true };
    } catch (err) {
      const msg = describeErr(err);
      await logError("Gmail Script send error:", msg);
      return { ok: false, error: msg };
    }
  }

  try {
    const raw = buildMimeMessage({
      fromName: cfg.fromName,
      fromEmail: cfg.user,
      to,
      subject: opts.subject,
      text: opts.text,
      html: opts.html,
    });
    await smtpSendRaw({ user: cfg.user, pass: cfg.pass, to, raw });
    return { ok: true };
  } catch (err) {
    const msg = describeErr(err);
    await logError("Gmail SMTP send error:", msg);
    return { ok: false, error: msg };
  }
}

function tierName(tier: Tier): string {
  return tier === "1d" ? "1D Дурсамжийн цомог" : tier === "2d" ? "2D Үлгэрийн музей" : "3D Хайрын ордон";
}

function wrapBrandedHtml(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="mn">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px 12px;background:#120d10;color:#f5ede6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:560px;margin:0 auto;background:#1b1318;border:1px solid rgba(214,176,120,0.28);border-radius:14px;overflow:hidden;">
    <div style="padding:26px 28px 18px;border-bottom:1px solid rgba(214,176,120,0.18);text-align:center;">
      <div style="font-size:11px;letter-spacing:4px;color:#d6b078;text-transform:uppercase;">L'AMOUR • ХАЙРЫН ДУРСАМЖИЙН МУЗЕЙ</div>
      <h1 style="margin:10px 0 0;font-size:22px;font-weight:600;color:#fff7ef;">${escapeHtml(title)}</h1>
    </div>
    <div style="padding:24px 28px;font-size:15px;line-height:1.65;color:#eadfd6;">
      ${bodyHtml}
    </div>
    <div style="padding:16px 28px;border-top:1px solid rgba(255,255,255,0.08);font-size:12px;color:#9e8e86;text-align:center;">
      Энэ имэйлийг L'AMOUR системээс автоматаар илгээлээ.
    </div>
  </div>
</body>
</html>`;
}

const emailedSales = new Set<string>();
const EDIT_TOKEN_TTL_MS = 2 * 60 * 60 * 1000;
const pendingEditTokens = new Map<string, { token: string; at: number }>();

/**
 * Temporarily holds a verified editToken in memory during checkout so the post-payment
 * confirmation email can include the owner's private edit link without ever storing raw tokens in DB.
 */
export function rememberEditToken(museumId: string, editToken: string): void {
  if (!museumId || !editToken) return;
  const now = Date.now();
  pendingEditTokens.set(museumId, { token: editToken, at: now });
  if (pendingEditTokens.size > 500) {
    for (const [k, v] of pendingEditTokens) {
      if (now - v.at > EDIT_TOKEN_TTL_MS || pendingEditTokens.size > 400) pendingEditTokens.delete(k);
    }
  }
}

function consumeEditToken(museumId: string): string | null {
  const entry = pendingEditTokens.get(museumId);
  if (!entry) return null;
  pendingEditTokens.delete(museumId);
  if (Date.now() - entry.at > EDIT_TOKEN_TTL_MS) return null;
  return entry.token;
}

/** Sends a branded confirmation email to the museum's saved recovery_email after payment or free coupon. */
export async function notifyCustomerEmail(p: {
  dedupeKey: string;
  museumId: string;
  slug: string;
  tier: Tier;
  amountMnt: number;
  kind: "publish" | "renew";
  couponCode?: string | null;
  editToken?: string | null;
}): Promise<void> {
  if (!getEmailConfig().configured) return;
  if (emailedSales.has(p.dedupeKey)) return;
  emailedSales.add(p.dedupeKey);
  if (emailedSales.size > 500) {
    const first = emailedSales.values().next().value;
    if (first) emailedSales.delete(first);
  }

  const contact = await getMuseumContact(p.museumId);
  if (!contact?.email || !isValidEmail(contact.email)) return;

  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://lamour-platform-production.up.railway.app").replace(/\/$/, "");
  const giftUrl = `${baseUrl}/s/${encodeURIComponent(p.slug)}`;
  const renewUrl = `${baseUrl}/renew/${encodeURIComponent(p.slug)}`;
  const token = p.kind === "publish" ? (p.editToken || consumeEditToken(p.museumId)) : null;
  const editUrl = token
    ? `${baseUrl}/create?m=${encodeURIComponent(p.museumId)}#t=${encodeURIComponent(token)}`
    : null;
  const pair = [contact.him, contact.her].filter(Boolean).join(" & ") || "Таны дурсамжийн музей";
  const amountText = p.amountMnt === 0 ? "Үнэгүй (100% хөнгөлөлт)" : `${p.amountMnt.toLocaleString("en-US")}₮`;

  const isRenew = p.kind === "renew";
  const subject = isRenew
    ? `L'AMOUR — «${pair}» музейн сунгалт баталгаажлаа`
    : `L'AMOUR — «${pair}» музей бэлэн боллоо!`;

  const title = isRenew ? "Музейн хугацаа амжилттай сунгагдлаа" : "Таны дурсамжийн музей нээгдлээ ✨";

  const editBlockHtml = editUrl
    ? `
    <div style="background:rgba(214,176,120,0.08);border:1px solid rgba(214,176,120,0.28);border-radius:10px;padding:12px 14px;margin:16px 0;font-size:13px;color:#e6d8ce;">
      <div style="font-weight:600;color:#f5e2c0;margin-bottom:4px;">Засварлах хувийн холбоос (зөвхөн өөртөө хадгалаарай):</div>
      <a href="${editUrl}" style="color:#e6c795;word-break:break-all;">${escapeHtml(editUrl)}</a>
      <div style="margin-top:6px;font-size:12px;color:#b8a89f;">Энэ холбоосоор аль ч төхөөрөмжөөс орж зураг, захидлаа хүссэн үедээ засаж болно. Хэнд ч бүү дамжуулаарай.</div>
    </div>`
    : "";

  const bodyHtml = `
    <p style="margin:0 0 14px;">Сайн байна уу! <b>${escapeHtml(pair)}</b> музейн ${isRenew ? "сунгалт" : "төлбөр"} амжилттай баталгаажлаа.</p>
    <div style="background:rgba(255,255,255,0.04);border:1px solid rgba(214,176,120,0.22);border-radius:10px;padding:14px 16px;margin:16px 0;">
      <div>• <b>Загвар:</b> ${escapeHtml(tierName(p.tier))}</div>
      <div>• <b>Төлбөр:</b> ${escapeHtml(amountText)}${p.couponCode ? ` (Код: <code>${escapeHtml(p.couponCode)}</code>)` : ""}</div>
      <div>• <b>Нээлттэй хугацаа:</b> ${STORAGE_DAYS} хоног</div>
    </div>
    <div style="text-align:center;margin:24px 0;">
      <a href="${giftUrl}" style="display:inline-block;background:#d6b078;color:#171014;text-decoration:none;font-weight:600;padding:13px 26px;border-radius:8px;font-size:15px;">
        Музейгээ нээх →
      </a>
    </div>
    <p style="margin:0 0 10px;font-size:13px;color:#cbbcb3;">
      <b>Бэлгийн холбоос:</b><br>
      <a href="${giftUrl}" style="color:#e6c795;word-break:break-all;">${escapeHtml(giftUrl)}</a>
    </p>
    ${editBlockHtml}
    <p style="margin:14px 0 0;font-size:13px;color:#a89890;">
      Дээрх бэлгийн холбоосыг хайртдаа илгээж хамтдаа үзээрэй. Хугацаа дуусахад <a href="${renewUrl}" style="color:#e6c795;">энд дарж</a> дахин сунгах боломжтой.
    </p>
  `;

  const text = [
    `L'AMOUR — ${title}`,
    ``,
    `${pair} музейн ${isRenew ? "сунгалт" : "төлбөр"} амжилттай баталгаажлаа.`,
    `Загвар: ${tierName(p.tier)}`,
    `Төлбөр: ${amountText}`,
    `Нээлттэй хугацаа: ${STORAGE_DAYS} хоног`,
    ``,
    `Бэлгийн холбоос: ${giftUrl}`,
    ...(editUrl ? [`Засварлах хувийн холбоос (зөвхөн өөртөө хадгалаарай): ${editUrl}`] : []),
    `Сунгах холбоос: ${renewUrl}`,
  ].join("\n");

  await sendEmail({
    to: contact.email,
    subject,
    html: wrapBrandedHtml(title, bodyHtml),
    text,
  });
}

/** Sends an announcement/update email from /admin to saved customer emails. */
export async function sendBroadcastEmail(opts: {
  recipients: string[];
  subject: string;
  message: string;
}): Promise<{ sent: number; failed: number; lastError?: string }> {
  const unique = Array.from(new Set(opts.recipients.map((e) => e.trim().toLowerCase()).filter(isValidEmail)));
  let sent = 0;
  let failed = 0;
  let lastError: string | undefined;

  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://lamour-platform-production.up.railway.app").replace(/\/$/, "");
  const paragraphs = opts.message
    .trim()
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px;">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  const html = wrapBrandedHtml(
    opts.subject,
    `${paragraphs}<div style="text-align:center;margin:22px 0 4px;"><a href="${baseUrl}" style="display:inline-block;background:#d6b078;color:#171014;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:8px;font-size:14px;">L'AMOUR руу орох →</a></div>`,
  );

  const quotaRe = /quota|too many times|limit exceeded|daily limit/i;
  for (let i = 0; i < unique.length; i++) {
    const to = unique[i];
    const res = await sendEmail({ to, subject: opts.subject, html, text: `${opts.message.trim()}\n\n${baseUrl}` });
    if (res.ok) {
      sent += 1;
    } else {
      failed += 1;
      lastError = res.error;
      if (res.error && quotaRe.test(res.error)) {
        failed += unique.length - i - 1;
        lastError = "Өнөөдрийн үнэгүй Gmail илгээх хязгаар (~100 имэйл) дууссан байна. Маргааш үлдсэн хаяг руу үргэлжлүүлнэ үү.";
        break;
      }
    }
    if (i < unique.length - 1) {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  return { sent, failed, lastError };
}

import { getDetailedSalesStats, ubDateKey, type TierBreakdown } from "./db/admin";
import { errorWords, type ErrorAbout, type ErrorWords } from "./error-words";
import { diskSpace, recentErrors } from "./ops";
import { FAQS } from "@/components/landing/content";
import { recentFeedback, wishOf, type Feedback } from "./feedback";
import { FEW_PEOPLE, getJourney, HITCH_WORDS, howLong, PART_WORDS, WAY_WORDS, type Journey, type Person, type Split } from "./journey";
import type { Tier } from "./schema";

export interface TelegramUpdate {
  update_id?: number;
  message?: {
    message_id?: number;
    text?: string;
    chat?: { id?: number | string; first_name?: string; username?: string };
  };
  callback_query?: {
    id?: string;
    data?: string;
    message?: { chat?: { id?: number | string } };
  };
}

export function getTelegramConfig() {
  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatIds = (process.env.TELEGRAM_CHAT_ID || "")
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const webhookSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || "").trim();
  return { token, chatIds, webhookSecret };
}

export function isTelegramConfigured(): boolean {
  const { token, chatIds } = getTelegramConfig();
  return Boolean(token && chatIds.length > 0);
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function mnt(n: number): string {
  return `${Math.round(n).toLocaleString("en-US")}₮`;
}

function tierLabel(t: Tier): string {
  return t === "1d" ? "1D Цомог" : t === "2d" ? "2D Музей" : "3D Ордон";
}

function formatUbTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms + 8 * 3_600_000).toISOString().replace("T", " ").slice(0, 16);
}

function formatBreakdown(b: TierBreakdown): string {
  return [
    `  • <b>1D:</b> ${b["1d"].count} ш — ${mnt(b["1d"].revenueMnt)}`,
    `  • <b>2D:</b> ${b["2d"].count} ш — ${mnt(b["2d"].revenueMnt)}`,
    `  • <b>3D:</b> ${b["3d"].count} ш — ${mnt(b["3d"].revenueMnt)}`,
  ].join("\n");
}

const MENU_MARKUP = {
  inline_keyboard: [
    [{ text: "🔎 Хүмүүс хаана больж байна?", callback_data: "/where" }],
    [
      { text: "📊 Өнөөдөр", callback_data: "/today" },
      { text: "💰 Нийт статистик", callback_data: "/stats" },
    ],
    [
      { text: "🧾 Сүүлийн захиалгууд", callback_data: "/recent" },
      { text: "🚨 Алдаанууд", callback_data: "/errors" },
    ],
    [
      { text: "💬 Санал хүсэлт", callback_data: "/feedback" },
      { text: "🖥 Серверийн төлөв", callback_data: "/status" },
    ],
  ],
};

async function telegramApi<T = unknown>(
  method: string,
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; result?: T; description?: string }> {
  const { token } = getTelegramConfig();
  if (!token) return { ok: false, description: "TELEGRAM_BOT_TOKEN тохируулагдаагүй байна." };
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
    return { ok: Boolean(res.ok && json.ok), result: json.result, description: json.description || `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, description: err instanceof Error ? err.message : String(err) };
  }
}

export async function sendTelegramMessage(
  text: string,
  opts: { chatId?: string; withMenu?: boolean } = {},
): Promise<{ ok: boolean; error?: string }> {
  const { token, chatIds } = getTelegramConfig();
  if (!token) return { ok: false, error: "TELEGRAM_BOT_TOKEN тохируулагдаагүй байна." };
  const targets = opts.chatId ? [opts.chatId] : chatIds;
  if (targets.length === 0) return { ok: false, error: "TELEGRAM_CHAT_ID тохируулагдаагүй байна." };

  let lastError: string | undefined;
  let anyOk = false;
  for (const chatId of targets) {
    const r = await telegramApi("sendMessage", {
      chat_id: chatId,
      text: text.slice(0, 4000),
      parse_mode: "HTML",
      disable_web_page_preview: true,
      ...(opts.withMenu ? { reply_markup: MENU_MARKUP } : {}),
    });
    if (r.ok) anyOk = true;
    else lastError = r.description;
  }
  return anyOk ? { ok: true } : { ok: false, error: lastError || "Илгээж чадсангүй." };
}

export async function setupTelegramWebhook(
  origin: string,
): Promise<{ ok: boolean; webhookUrl?: string; error?: string }> {
  const { token, webhookSecret } = getTelegramConfig();
  if (!token) return { ok: false, error: "TELEGRAM_BOT_TOKEN тохируулагдаагүй байна." };
  const webhookUrl = `${origin.replace(/\/$/, "")}/api/telegram/webhook`;
  const r = await telegramApi("setWebhook", {
    url: webhookUrl,
    allowed_updates: ["message", "callback_query"],
    ...(webhookSecret ? { secret_token: webhookSecret } : {}),
  });
  if (!r.ok) return { ok: false, error: r.description };
  await telegramApi("setMyCommands", {
    commands: [
      { command: "today", description: "Өнөөдрийн борлуулалт ба тойм" },
      { command: "stats", description: "Нийт орлого ба хувилбаруудын задаргаа" },
      { command: "where", description: "Хүмүүс юу үзээд, хаана больж байна" },
      { command: "recent", description: "Сүүлийн 10 худалдан авалт" },
      { command: "feedback", description: "Сүүлийн 10 санал, хүсэлт" },
      { command: "errors", description: "Сүүлийн серверийн алдаанууд" },
      { command: "status", description: "Сервер, DB, диск, төлбөрийн төлөв" },
      { command: "help", description: "Бүх командын жагсаалт" },
    ],
  });
  return { ok: true, webhookUrl };
}

export async function buildTodayReport(title = "📊 L'AMOUR — Өдрийн тайлан"): Promise<string> {
  const [stats, errs, way] = await Promise.all([getDetailedSalesStats(), recentErrors(300), getJourney(1).catch(() => null)]);
  const late = stats.lateYesterday;
  const todayErrs = errs.filter((e) => ubDateKey(e.at) === stats.todayDateUb);
  const openCount = stats.published.filter((p) => !p.closed).length;
  const closedCount = stats.published.length - openCount;

  const lines = [
    `<b>${escapeHtml(title)}</b>`,
    `📅 Огноо (УБ): <b>${stats.todayDateUb}</b>`,
    "",
    `<b>🛒 Өнөөдрийн борлуулалт:</b>`,
    `• Нийт: <b>${stats.todayPaidCount}</b> захиалга (${stats.todayRenewals} сунгалт)`,
    `• Орлого: <b>${mnt(stats.todayRevenueMnt)}</b>`,
    formatBreakdown(stats.todayByTier),
    ...(late.count ? [`• Өчигдөр 21:00–24:00 цагт, тайлан явсны дараа: <b>${late.count}</b> захиалга, <b>${mnt(late.revenueMnt)}</b>`] : []),
    "",
    ...(way ? todayWay(way) : []),
    `<b>💰 Бүх цаг үеийн нийт:</b>`,
    `• Нийт захиалга: <b>${stats.paidCount}</b>${stats.freeCount ? ` (үүнээс ${stats.freeCount} нь үнэгүй кодоор, 0₮)` : ""} | Нийт орлого: <b>${mnt(stats.revenueMnt)}</b>`,
    `• Музей: <b>${openCount}</b> нээлттэй / <b>${closedCount}</b> хаалттай / <b>${stats.drafts}</b> ноорог`,
    ...todayUnpaidLines(stats.stuck, stats.todayDateUb),
    ...(todayErrs.length ? [] : ["• Өнөөдөр алдаа гараагүй"]),
  ];

  if (todayErrs.length > 0) {
    const groups = groupErrors(todayErrs);
    lines.push("", "<b>Өнөөдөр гарсан алдаа:</b>");
    for (const g of groups.slice(0, 3)) {
      const quiet = isOver(g.last);
      lines.push(`${quiet ? "⚪" : WEIGHT_MARK[g.w.weight]} ${escapeHtml(g.w.title)}${timesOf(g.times)}\n   сүүлд <b>${formatUbTime(g.last).slice(11)}</b> цагт (${howLongAgo(g.last)})${quiet ? ", түүнээс хойш гараагүй" : ""}`);
    }
    lines.push(`${groups.length > 3 ? `Бас ${groups.length - 3} төрөл. ` : ""}Дэлгэрэнгүй: /errors`);
  }
  return lines.join("\n");
}

/** Somebody opened a payment and did not pay it: whose gift, which version, when. Nothing is wrong with the site. */
function unpaidLines(stuck: { slug: string; tier: Tier; createdAt: string }[]): string[] {
  if (!stuck.length) return [`• Төлөөгүй орхисон захиалга: <b>0</b>`];
  return [
    `• Төлөөгүй орхисон захиалга: <b>${stuck.length}</b>`,
    ...stuck.slice(0, 3).map((o) => `   – ${escapeHtml(o.slug)}, ${o.tier.toUpperCase()}, ${dayAndHour(o.createdAt, o.createdAt)}`),
    ...(stuck.length > 3 ? [`   – бас ${stuck.length - 3}`] : []),
  ];
}

/** Asked for a code and paid none, not even a newer one. */
const leftUnpaid = <T extends { paidLater: boolean }>(all: T[]): T[] => all.filter((o) => !o.paidLater);

/** In the daily report only what is new: an order left unpaid weeks ago is not told again every evening. */
function todayUnpaidLines(all: { slug: string; tier: Tier; createdAt: string; paidLater: boolean }[], today: string): string[] {
  const stuck = leftUnpaid(all), now = stuck.filter((o) => ubDateKey(o.createdAt) === today), older = stuck.length - now.length;
  return [
    `• Өнөөдөр төлөөгүй орхисон: <b>${now.length}</b>${older ? ` (өмнөх өдрүүдээс ${older}, /stats)` : ""}`,
    ...(now.length ? unpaidLines(now).slice(1) : []),
  ];
}

/** The day's visitors in two lines; the rest is one press away. */
function todayWay(j: Journey): string[] {
  if (!j.people) return [];
  const top = j.stops[0];
  return [
    `<b>👥 Өнөөдөр сайтаар орсон хүн:</b> ${j.people}`,
    `• Хийх хуудсыг нээсэн: <b>${j.way[1].people}</b> | Нэрээ бичсэн: <b>${j.way[2].people}</b> | Музейгээ үзсэн: <b>${j.way[5].people}</b> | Төлбөрийн хуудас үзсэн: <b>${j.way[7].people}</b>`,
    ...(top !== undefined ? [`• Олонх нь: ${WAY_WORDS[top].stopped} (${j.way[top].stopped})`] : []),
    `• Дэлгэрэнгүй: /where`,
    "",
  ];
}

const SOURCES: Record<string, string> = { direct: "Шууд", instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", google: "Google", youtube: "YouTube", telegram: "Telegram", messenger: "Messenger" };
const sourceName = (s: string) => SOURCES[s] ?? s;

/** "Өнөөдөр 14:20 · утас · Instagram / нэр → зураг → больсон (3 мин)" */
function personLine(p: Person): string {
  const at = p.reached === WAY_WORDS.length - 1 ? "✅ төлсөн" : p.here ? `одоо энд: ${WAY_WORDS[p.reached].step}` : WAY_WORDS[p.reached].stopped;
  return `• ${dayAndHour(p.last, p.last)}, ${p.phone ? "утас" : "компьютер"}, ${escapeHtml(sourceName(p.source))}${p.tier ? `, ${p.tier.toUpperCase()}` : ""}\n   ${at}${p.seconds ? ` (${howLong(p.seconds)})` : ""}`;
}

/** What people went into, how far they came, where they stopped and what the site had to tell them there. */
export async function buildWhereReport(asked = 7): Promise<string> {
  const days = asked === 1 || asked === 30 ? asked : 7;
  const j = await getJourney(days);
  const period = days === 1 ? "өнөөдөр" : `сүүлийн ${days} хоног`;
  const head = `<b>🔎 Хүмүүс хаана больж байна?</b> (${period})`;
  if (!j.people) return `${head}\n\nОдоогоор тоологдсон хүн алга.${j.since ? "" : " Алхмуудыг дөнгөж тоолж эхэлсэн тул хүн ормогц энд гарна."}`;

  const splits = (title: string, all: Split[], name: (s: Split) => string) =>
    all.length ? [`<b>${title}</b>`, ...all.slice(0, 5).map((s) => `• ${name(s)}: ${s.people} хүн, ${s.made} хийсэн, ${s.paid} төлсөн`)].join("\n") : "";
  const parts = [
    [
      head,
      ...(j.since > "" && days > 1 ? [`Тоолж эхэлсэн өдөр: ${j.since}`] : []),
      `👥 <b>${j.people}</b> хүн: ${j.phones} утсаар, ${j.people - j.phones} компьютероор${j.here ? `. Одоо ${j.here} хүн үзэж байна` : ""}`,
      ...(j.receivers ? [`🎁 Бас ${j.receivers} хүн бэлэг нээж үзсэн`] : []),
      ...(j.people < FEW_PEOPLE ? ["⚠️ Хүн цөөхөн байгаа тул эрт дүгнэж болохгүй."] : []),
    ].join("\n"),
    ["<b>👣 Хэд нь хаана хүрсэн бэ</b>", ...j.way.map((w, i) => `${i + 1}. ${WAY_WORDS[i].step}: <b>${w.people}</b>`)].join("\n"),
    j.stops.length
      ? ["<b>⛔ Хамгийн олон хүн больсон газар</b>", ...j.stops.slice(0, 3).map((i) => `<b>${j.way[i].stopped} хүн:</b> ${WAY_WORDS[i].stopped}${j.way[i].seconds ? ` (ихэвчлэн ${howLong(j.way[i].seconds)} үзсэн)` : ""}\n   💭 Магадгүй: ${WAY_WORDS[i].maybe}`)].join("\n")
      : "",
    j.hitches.length
      ? ["<b>😕 Хаана гацаж байна</b>", ...j.hitches.slice(0, 5).map((h) => `• ${HITCH_WORDS[h.key]}: ${h.people} хүн${h.gone ? `, үүнээс <b>${h.gone}</b> нь цааш яваагүй` : ", бүгд цааш явсан"}`)].join("\n")
      : "",
    j.homeEnds.length ? ["<b>🏠 Нүүр хуудаснаас гарсан хүмүүс хаана хүртэл үзсэн</b>", ...j.homeEnds.slice(0, 4).map((e) => `• ${PART_WORDS[e.part]}: ${e.people}`)].join("\n") : "",
    j.faq.length ? ["<b>❓ Хамгийн их уншсан асуулт</b>", ...j.faq.slice(0, 3).map((q) => `• ${escapeHtml(FAQS[q.index]?.q ?? "")}: ${q.people}`)].join("\n") : "",
    j.examples.length ? `<b>👀 Жишээ үзсэн:</b> ${j.examples.map((e) => `${e.tier.toUpperCase()} ${e.people}`).join(", ")}` : "",
    splits("🎨 Аль хувилбар", j.tiers, (s) => s.key.toUpperCase()),
    splits("📣 Хаанаас орсон", j.sources, (s) => escapeHtml(sourceName(s.key))),
    ["<b>🚶 Сүүлийн хүмүүс</b>", ...j.latest.slice(0, 5).map(personLine)].join("\n"),
  ].filter(Boolean);
  let text = "";
  for (const p of parts) {
    if (text.length + p.length > 3900) break; // a message cut in the middle of a tag is refused
    text += (text ? "\n\n" : "") + p;
  }
  return text;
}

export async function buildFullStatsReport(): Promise<string> {
  const stats = await getDetailedSalesStats();
  const openCount = stats.published.filter((p) => !p.closed).length;
  const closedCount = stats.published.length - openCount;
  return [
    `<b>💰 L'AMOUR — Нийт статистик</b>`,
    "",
    `<b>Нийт орлого:</b> <b>${mnt(stats.revenueMnt)}</b>`,
    `<b>Нийт төлөгдсөн:</b> ${stats.paidCount} (үүнээс сунгалт: ${stats.totalRenewals}, үнэгүй кодоор: ${stats.freeCount})`,
    "",
    `<b>Хувилбараар (нийт):</b>`,
    formatBreakdown(stats.totalByTier),
    "",
    `<b>Өнөөдөр (${stats.todayDateUb}):</b> ${stats.todayPaidCount} ш — <b>${mnt(stats.todayRevenueMnt)}</b>`,
    `<b>Музейн тоо:</b> ${openCount} нээлттэй, ${closedCount} хаалттай, ${stats.drafts} ноорог`,
    ...unpaidLines(leftUnpaid(stats.stuck)),
  ].join("\n");
}

export async function buildRecentOrdersReport(): Promise<string> {
  const stats = await getDetailedSalesStats();
  if (stats.recentOrders.length === 0) {
    return "<b>🧾 Сүүлийн захиалгууд</b>\nОдоогоор баталгаажсан захиалга алга байна.";
  }
  const lines = ["<b>🧾 Сүүлийн 10 худалдан авалт</b>", ""];
  for (const o of stats.recentOrders) {
    const kind = o.kind === "renew" ? "🔄 Сунгалт" : "✨ Шинэ";
    const coupon = o.couponCode ? ` [купон: ${escapeHtml(o.couponCode)}]` : "";
    lines.push(
      `• <b>${escapeHtml(o.slug)}</b> — ${tierLabel(o.tier)} — <b>${mnt(o.amountMnt)}</b> (${kind}${coupon})\n  <code>${formatUbTime(o.paidAt)}</code>`,
    );
  }
  return lines.join("\n");
}

type Told = Awaited<ReturnType<typeof recentErrors>>[number];

/** The same trouble on the same day is one line, however many times it came. Newest first, as recentErrors gives them. */
function groupErrors(errs: Told[]): { w: ErrorWords; first: string; last: string; times: number }[] {
  const groups = new Map<string, { w: ErrorWords; first: string; last: string; times: number }>();
  for (const e of errs) {
    const w = errorWords(e.where, e.msg, e.about);
    const key = [ubDateKey(e.at), w.title, w.place, w.cause].join("|");
    const g = groups.get(key);
    if (g) {
      g.first = e.at;
      g.times++;
    } else groups.set(key, { w, first: e.at, last: e.at, times: 1 });
  }
  return [...groups.values()];
}

/** "18 минутын өмнө": an old error must not pass for one that is happening now. */
function howLongAgo(iso: string, now = Date.now()): string {
  const min = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  if (min < 1) return "дөнгөж сая";
  if (min < 60) return `${min} минутын өмнө`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} цагийн өмнө`;
  return `${Math.floor(min / (24 * 60))} өдрийн өмнө`;
}

/** "Өнөөдөр 12:11–12:12", "12 сарын 19, 22:21" */
function dayAndHour(first: string, last: string): string {
  const day = ubDateKey(last), at = formatUbTime(last).slice(11), from = formatUbTime(first).slice(11);
  const hours = from === at ? at : `${from}–${at}`;
  if (day === ubDateKey(new Date().toISOString())) return `Өнөөдөр ${hours}`;
  if (day === ubDateKey(new Date(Date.now() - 86_400_000).toISOString())) return `Өчигдөр ${hours}`;
  const [, month, date] = day.split("-").map(Number);
  return `${month} сарын ${date}, ${hours}`;
}

/** Nothing of the kind for an hour: it is over, and must not look like one that is happening now. */
const isOver = (last: string): boolean => Date.now() - Date.parse(last) > 3_600_000;

const timesOf = (n: number) => (n > 1 ? ` · ${n} удаа` : "");

export async function buildErrorsReport(): Promise<string> {
  const errs = await recentErrors(300);
  if (errs.length === 0) {
    return "<b>✅ Алдааны лог цэвэр байна</b>\nСүүлийн үед бүртгэгдсэн алдаа алга.";
  }
  const parts = [`<b>🚨 Өмнө гарсан алдаанууд</b>\nХамгийн сүүлийнх нь ${howLongAgo(errs[0].at)} гарсан.`];
  let size = 0;
  const told = new Set<string>();
  for (const g of groupErrors(errs).slice(0, 10)) {
    // newest first: the same trouble on an earlier day did come again
    const again = told.has(g.w.title), quiet = isOver(g.last);
    told.add(g.w.title);
    const part = [
      `${quiet ? "⚪" : WEIGHT_MARK[g.w.weight]} <b>${escapeHtml(g.w.title)}</b>${timesOf(g.times)}`,
      `🕐 ${dayAndHour(g.first, g.last)} (${howLongAgo(g.last)})${quiet && !again ? ", түүнээс хойш гараагүй" : ""}`,
      `📍 ${escapeHtml(g.w.place)}`,
      `❓ ${escapeHtml(g.w.cause)}`,
    ].join("\n");
    if ((size += part.length) > 3500) break; // a message cut in the middle of a tag is refused
    parts.push(part);
  }
  return parts.join("\n\n");
}

export async function buildStatusReport(): Promise<string> {
  const [stats, disk, errs] = await Promise.all([getDetailedSalesStats(), diskSpace(), recentErrors(300)]);
  const freeGb = disk ? (disk.free / 1024 ** 3).toFixed(2) : "—";
  const totalGb = disk ? (disk.total / 1024 ** 3).toFixed(2) : "—";
  const uptimeMin = Math.floor(process.uptime() / 60);
  const r2Ok = Boolean(
    process.env.R2_BUCKET_NAME &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      (process.env.R2_ACCOUNT_ID || process.env.R2_ENDPOINT),
  );
  const wireOk = Boolean(process.env.WIRE_API_KEY);
  const adminOk = Boolean(process.env.ADMIN_KEY);
  const todayErrs = errs.filter((e) => ubDateKey(e.at) === stats.todayDateUb);

  return [
    `<b>🖥 L'AMOUR — Серверийн төлөв</b>`,
    "",
    `• Өгөгдлийн сан: <b>${stats.storageMode === "supabase" ? "Supabase Postgres ✅" : "Local JSON ⚠️"}</b>`,
    `• Cloudflare R2: <b>${r2Ok ? "Холбогдсон ✅" : "Тохируулаагүй ⚠️"}</b>`,
    `• Wire.mn QPay: <b>${wireOk ? "Идэвхтэй ✅" : "Тест горим ⚠️"}</b>`,
    `• Админ нууц үг: <b>${adminOk ? "Идэвхтэй ✅" : "Тохируулаагүй ⚠️"}</b>`,
    `• Дискний сул зай: <b>${freeGb} GB / ${totalGb} GB</b>`,
    `• Ажилласан хугацаа: <b>${Math.floor(uptimeMin / 60)}ц ${uptimeMin % 60}м</b>`,
    `• Төлөөгүй орхисон захиалга: <b>${leftUnpaid(stats.stuck).length}</b>`,
    `• Өнөөдрийн алдаа: <b>${todayErrs.length}</b>${todayErrs.length ? ` (сүүлд ${formatUbTime(todayErrs[0].at).slice(11)} цагт, ${howLongAgo(todayErrs[0].at)})` : ""}`,
  ].join("\n");
}

export function buildHelpReport(): string {
  return [
    `<b>🤖 L'AMOUR Админ Бот — Командууд</b>`,
    "",
    `/today — Өнөөдрийн борлуулалт, хувилбар ба орлого`,
    `/stats — Бүх цаг үеийн нийт орлого ба задаргаа`,
    `/where — Хүмүүс юу үзээд, хаана больж байна (7 хоног)`,
    `/where 1 — Зөвхөн өнөөдөр · /where 30 — Сүүлийн 30 хоног`,
    `/recent — Сүүлийн 10 худалдан авалт`,
    `/feedback — Сүүлийн 10 санал, хүсэлт`,
    `/errors — Өмнө гарсан алдаанууд, хэдэн удаа, хэзээ`,
    `/status — Сервер, DB, R2, Wire.mn, дискний төлөв`,
    `/help — Энэ тусламжийн цэс`,
  ].join("\n");
}

const notifiedSales = new Set<string>();
const lastErrorAt = new Map<string, { at: number; more: number }>();

export async function notifyTelegramSale(p: {
  dedupeKey: string;
  slug: string;
  tier: Tier;
  amountMnt: number;
  kind: "publish" | "renew";
  couponCode?: string | null;
  freeCoupon?: boolean;
  museumId?: string;
}): Promise<void> {
  if (!isTelegramConfigured()) return;
  if (notifiedSales.has(p.dedupeKey)) return;
  notifiedSales.add(p.dedupeKey);
  if (notifiedSales.size > 500) {
    const first = notifiedSales.values().next().value;
    if (first) notifiedSales.delete(first);
  }

  const wish = p.museumId && p.kind === "publish" ? await wishOf(p.museumId) : undefined;
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://lamour-museum.com").replace(/\/$/, "");
  const header = p.freeCoupon
    ? "🎟 <b>Шинэ музей (100% купон)</b>"
    : p.kind === "renew"
      ? "🔄 <b>Шинэ сунгалт баталгаажлаа!</b>"
      : "🎉 <b>Шинэ худалдан авалт!</b>";

  const lines = [
    header,
    "",
    `• Хувилбар: <b>${tierLabel(p.tier)}</b>`,
    `• Дүн: <b>${mnt(p.amountMnt)}</b>`,
    `• Музей: <a href="${baseUrl}/s/${encodeURIComponent(p.slug)}">/s/${escapeHtml(p.slug)}</a>`,
    ...(p.couponCode ? [`• Купон: <code>${escapeHtml(p.couponCode)}</code>`] : []),
    `• Цаг (УБ): <code>${formatUbTime(new Date().toISOString())}</code>`,
    ...(wish ? ["", "🎁 <b>Нэмүүлэхийг хүссэн зүйл:</b>", escapeHtml(wish.text), ...(wish.contact ? [`• Холбоо барих: <b>${escapeHtml(wish.contact)}</b>`] : [])] : []),
  ];
  await sendTelegramMessage(lines.join("\n"));
}

function feedbackLines(f: Feedback): string[] {
  return [
    escapeHtml(f.text),
    ...(f.contact ? [`• Холбоо барих: <b>${escapeHtml(f.contact)}</b>`] : []),
    ...(f.names || f.tier ? [`• Музей: ${escapeHtml(f.names ?? "")}${f.tier ? ` (${tierLabel(f.tier)})` : ""}`] : []),
  ];
}

/** Told one by one while they come at a human pace; a flood stays in the list only (/feedback). */
const FEEDBACK_PER_HOUR = 40;
let toldAt: number[] = [];

export async function notifyTelegramFeedback(f: Feedback): Promise<void> {
  if (!isTelegramConfigured()) return;
  const now = Date.now();
  toldAt = toldAt.filter((t) => now - t < 3_600_000);
  if (toldAt.length >= FEEDBACK_PER_HOUR) return;
  toldAt.push(now);
  const last = toldAt.length === FEEDBACK_PER_HOUR;
  await sendTelegramMessage([
    f.kind === "wish" ? "🎁 <b>Ертөнцдөө нэг зүйл нэмүүлье гэж байна</b>" : "💬 <b>Шинэ санал хүсэлт</b>",
    "",
    ...feedbackLines(f),
    ...(f.kind === "wish" ? ["• Төлсөн үед нь энэ хүсэлтийг захиалгын мэдэгдэлтэй хамт дахин явуулна"] : [`• Хуудас: <code>${escapeHtml(f.page ?? "/")}</code>`]),
    `• Цаг (УБ): <code>${formatUbTime(f.at)}</code>`,
    ...(last ? ["", "⚠️ Энэ цагт хэт олон ирлээ. Дараагийнхыг /feedback гэж хараарай."] : []),
  ].join("\n"));
}

export async function buildFeedbackReport(): Promise<string> {
  const all = await recentFeedback(10);
  if (all.length === 0) return "<b>💬 Санал хүсэлт</b>\nОдоогоор ирсэн зүйл алга.";
  const parts = [`<b>💬 Сүүлийн ${all.length} санал, хүсэлт</b>`];
  let size = 0;
  for (const f of all) {
    const text = f.text.length > 300 ? `${f.text.slice(0, 300)}…` : f.text;
    const part = `${f.kind === "wish" ? "🎁" : "💬"} <code>${formatUbTime(f.at)}</code>\n${feedbackLines({ ...f, text }).join("\n")}`;
    if ((size += part.length) > 3500) break; // a message cut in the middle of a tag is refused
    parts.push(part);
  }
  return parts.join("\n\n");
}

const WEIGHT_MARK = { red: "🔴", orange: "🟠", yellow: "🟡" } as const;

/** Where, who was hurt, why, what to do; the technical line last. The same error is told once in five minutes, with how often it came meanwhile. */
export async function notifyTelegramError(where: string, msg: string, about?: ErrorAbout): Promise<void> {
  if (!isTelegramConfigured()) return;
  const key = `${where}:${msg.slice(0, 80)}`;
  const now = Date.now();
  const prev = lastErrorAt.get(key);
  if (prev && now - prev.at < 5 * 60_000) {
    prev.more++;
    return;
  }
  if (lastErrorAt.size > 200) lastErrorAt.clear();
  lastErrorAt.set(key, { at: now, more: 0 });

  const w = errorWords(where, msg, about);
  const text = [
    `${WEIGHT_MARK[w.weight]} <b>${escapeHtml(w.title)}</b>`,
    "",
    `📍 <b>Хаана:</b> ${escapeHtml(w.place)}`,
    `👤 <b>Юу болсон:</b> ${escapeHtml(w.effect)}`,
    `❓ <b>Яагаад:</b> ${escapeHtml(w.cause)}`,
    `👉 <b>Та:</b> ${escapeHtml(w.todo)}`,
    `🕐 ${formatUbTime(new Date().toISOString())}${prev?.more ? ` · өмнөх мэдэгдлээс хойш ${prev.more} удаа давтагдсан` : ""}`,
    "",
    `<code>${escapeHtml(`${where} ${msg.slice(0, 350)}`)}</code>`,
  ].join("\n");
  await sendTelegramMessage(text);
}

export async function handleTelegramUpdate(update: TelegramUpdate): Promise<void> {
  const { chatIds } = getTelegramConfig();
  const isCallback = Boolean(update.callback_query);
  const rawChatId = isCallback ? update.callback_query?.message?.chat?.id : update.message?.chat?.id;
  if (rawChatId === undefined || rawChatId === null) return;
  const chatId = String(rawChatId);

  if (update.callback_query?.id) {
    void telegramApi("answerCallbackQuery", { callback_query_id: update.callback_query.id });
  }

  const rawText = (isCallback ? update.callback_query?.data : update.message?.text) || "";
  const cmd = rawText.trim().split(/\s+/)[0].split("@")[0].toLowerCase();

  // If TELEGRAM_CHAT_ID is not set yet, reply with the user's Chat ID on /start so setup takes 10 seconds
  if (chatIds.length === 0) {
    await sendTelegramMessage(
      `👋 Сайн байна уу!\n\nТаны Telegram Chat ID: <code>${escapeHtml(chatId)}</code>\n\nҮүнийг Railway → Variables хэсэгт <code>TELEGRAM_CHAT_ID=${escapeHtml(chatId)}</code> гэж нэмээд серверээ дахин асаагаарай.`,
      { chatId },
    );
    return;
  }

  if (!chatIds.includes(chatId)) {
    await sendTelegramMessage("⛔ Энэ бот зөвхөн L'AMOUR админд зориулагдсан.", { chatId });
    return;
  }

  let reply: string;
  if (cmd === "/today" || cmd === "/start") reply = await buildTodayReport();
  else if (cmd === "/stats") reply = await buildFullStatsReport();
  else if (cmd === "/where") reply = await buildWhereReport(Number(rawText.trim().split(/\s+/)[1]));
  else if (cmd === "/recent") reply = await buildRecentOrdersReport();
  else if (cmd === "/feedback") reply = await buildFeedbackReport();
  else if (cmd === "/errors") reply = await buildErrorsReport();
  else if (cmd === "/status") reply = await buildStatusReport();
  else reply = buildHelpReport();

  await sendTelegramMessage(reply, { chatId, withMenu: true });
}

let dailySchedulerStarted = false;

/** Sends the daily summary automatically at 21:00 Ulaanbaatar time (UTC+8). */
export function scheduleDailyTelegramReport(): void {
  if (dailySchedulerStarted) return;
  dailySchedulerStarted = true;

  const scheduleNext = () => {
    const now = Date.now();
    const ubNow = new Date(now + 8 * 3_600_000);
    const targetUb = Date.UTC(ubNow.getUTCFullYear(), ubNow.getUTCMonth(), ubNow.getUTCDate(), 21, 0, 0) - 8 * 3_600_000;
    const delayMs = targetUb > now ? targetUb - now : targetUb + 24 * 3_600_000 - now;

    const timer = setTimeout(async () => {
      try {
        if (isTelegramConfigured()) {
          const report = await buildTodayReport("🌙 L'AMOUR — Өдрийн нэгдсэн тайлан (21:00)");
          await sendTelegramMessage(report, { withMenu: true });
        }
      } catch (err) {
        console.error("[telegram daily report]", err instanceof Error ? err.message : String(err));
      } finally {
        scheduleNext();
      }
    }, delayMs);
    timer.unref?.();
  };

  scheduleNext();
}

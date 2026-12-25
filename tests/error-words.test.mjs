// An error reaches the owner in plain words: where, who was hurt, why, what to do. Nothing personal goes with it.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { appModule, cleanEnv, ROOT } from "./helpers/app-modules.mjs";

const dir = mkdtempSync(path.join(tmpdir(), "lamour-errors-"));
cleanEnv({ LAMOUR_DATA_DIR: dir, NEXT_PUBLIC_SUPABASE_URL: "http://db.test", SUPABASE_SERVICE_ROLE_KEY: "k", TELEGRAM_BOT_TOKEN: "test-token", TELEGRAM_CHAT_ID: "42", MEDIA_SIGNING_SECRET: "s".repeat(40), WIRE_API_KEY: "w" });
const { errorWords, pageOf } = await appModule("src/lib/error-words.ts");
const { logError } = await appModule("src/lib/ops.ts");
const tg = await appModule("src/lib/telegram.ts");
test.after(() => rmSync(dir, { recursive: true, force: true }));
const settle = () => new Promise(r => setTimeout(r, 60));

const files = d => readdirSync(d).flatMap(n => { const f = path.join(d, n); return statSync(f).isDirectory() ? files(f) : /\.tsx?$/.test(n) ? [f] : []; });

test("every place that reports an error has words of its own", () => {
  const names = files(path.join(ROOT, "src")).flatMap(f => [...readFileSync(f, "utf8").matchAll(/logError\("([^"]+)"/g)].map(m => m[1]));
  assert.ok(names.length >= 22, `found ${names.length}`);
  for (const n of names) {
    const w = errorWords(n, "x", {});
    assert.notEqual(w.title, "Сайтад алдаа гарлаа", `${n}: add it to PLACES in src/lib/error-words.ts`);
    for (const k of ["title", "place", "effect", "cause", "todo"]) assert.ok(w[k] && !/undefined/.test(w[k]), `${n}.${k}`);
  }
});

test("the cause is told apart: the database left behind, a short silence, our own refusal", () => {
  const left = errorWords("Museum API POST error:", 'new row for relation "museums" violates check constraint "museums_draft_check"');
  assert.match(left.cause, /өгөгдлийн сан нь шинэчлэгдээгүй/); assert.match(left.todo, /Яаралтай/);
  assert.match(errorWords("Museum API POST error:", "TypeError: fetch failed").todo, /өөрөө арилдаг/);
  const paid = errorWords("QPay / Wire API error:", "Wire.mn unreachable network", { doing: "create_invoice", tier: "3d" });
  assert.equal(paid.title, "Төлбөрийн QR үүссэнгүй"); assert.match(paid.cause, /Wire\.mn/); assert.match(paid.place, /3D Ордон/);
  const no = errorWords("QPay / Wire API error:", "Энэ хямдралын кодын хугацаа дууссан байна.", { doing: "create_invoice" });
  assert.equal(no.weight, "yellow"); assert.match(no.cause, /хугацаа дууссан/);
  const money = errorWords("Wire webhook error:", "Төлсөн дүн багцын үнэтэй таарахгүй байна.");
  assert.equal(money.weight, "red"); assert.match(money.todo, /төлөөгүй орхисон захиалга/);
  assert.notEqual(errorWords("QPay / Wire API error:", "x", { doing: "constructor", page: "toString" }).title, undefined);
});

test("only the kind of page is kept from the address, never the gift's link", () => {
  const from = r => pageOf(new Request("http://x/", { headers: r ? { referer: r } : {} }));
  assert.equal(from("https://lamour-museum.com/s/bat-saraa?pi=pi_1"), "/s");
  assert.equal(from("https://lamour-museum.com/"), "/");
  assert.equal(from("https://lamour-museum.com/bat-saraa"), undefined);
  assert.equal(from(""), undefined);
});

test("a gift the database refuses: one clear message, the repeats counted, nothing about the people", async t => {
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const u = String(url?.url ?? url);
    if (u.includes("api.telegram.org")) { sent.push(JSON.parse(init.body).text); return Response.json({ ok: true, result: {} }); }
    if (u.includes("/rpc/save_museum")) return Response.json({ code: "23514", message: 'new row for relation "museums" violates check constraint "museums_draft_check"' }, { status: 400 });
    if (u.includes("/rpc/")) return Response.json(false);
    return Response.json([]);
  });
  const { POST } = await appModule("src/app/api/museum/route.ts");
  const draft = { v: 2, id: "mus_secret1", tier: "3d", slug: "", him: "Батболд", her: "Сараа", start: "", letter: "Нууц үг", creatorRole: "him", bond: "friends", giftMode: false,
    look: { skinHim: 0, skinHer: 0, hairHim: 0, hairHer: 0, dress: 0, suit: 0 },
    frames: Array.from({ length: 12 }, () => ({ title: "", date: "", desc: "", mediaType: null, mediaUrl: "" })), sculpt: Array.from({ length: 3 }, () => ({ title: "", sub: "", desc: "" })) };
  const save = () => POST(new Request("http://localhost/api/museum", { method: "POST", headers: { "content-type": "application/json", referer: "http://localhost/try?tier=3d" }, body: JSON.stringify({ draft, editToken: "token-secret" }) }));
  for (let i = 0; i < 3; i++) assert.equal((await save()).status, 500);
  await settle();
  assert.equal(sent.length, 1);
  assert.match(sent[0], /🔴 <b>Бэлэг хадгалагдсангүй<\/b>/);
  assert.match(sent[0], /Үнэгүй туршиж хийх хуудас · 3D Ордон · Найзууд/);
  assert.match(sent[0], /шинэчлэгдээгүй/);
  assert.doesNotMatch(sent[0], /Батболд|Сараа|Нууц|secret/);

  const now = Date.now();
  t.mock.method(Date, "now", () => now + 6 * 60_000);
  await tg.notifyTelegramError("Museum API POST error:", 'new row for relation "museums" violates check constraint "museums_draft_check"');
  assert.match(sent[1], /2 удаа давтагдсан/);

  assert.match(await tg.buildErrorsReport(), /Бэлэг хадгалагдсангүй[\s\S]*3D Ордон/);
});

test("a line written before this still reads, and marks in a message cannot break it", async t => {
  const sent = [];
  t.mock.method(globalThis, "fetch", async (_u, init) => { sent.push(JSON.parse(init.body).text); return Response.json({ ok: true, result: {} }); });
  await logError("Page failed:", new Error("<b>oops & co"), { page: "/s" });
  await settle();
  assert.match(sent[0], /Бэлгийн хуудас нээгдсэнгүй/);
  assert.match(sent[0], /&lt;b&gt;oops &amp; co/);
  assert.equal(errorWords("Museum API GET error:", "x", undefined).title, "Бэлэг нээгдсэнгүй");
});

test("/errors: the same trouble is one line a day, with Ulaanbaatar's hour and how long ago it was", async t => {
  // half past twelve on 25 December in Ulaanbaatar
  t.mock.method(Date, "now", () => Date.parse("2026-12-25T04:30:00Z"));
  const RealDate = Date;
  t.mock.method(globalThis, "Date", class extends RealDate { constructor(...a) { super(...(a.length ? a : [RealDate.now()])); } });
  const refused = 'new row for relation "museums" violates check constraint "museums_draft_check"';
  const line = (at, where, msg) => JSON.stringify({ at, where, msg });
  mkdirSync(path.join(dir, ".lamour-data"), { recursive: true });
  const log = path.join(dir, ".lamour-data", "errors.log");
  writeFileSync(log, [
    line("2026-12-10T11:49:00Z", "Upload route error:", "x"),
    ...[1, 2, 3].map(() => line("2026-12-19T14:21:00Z", "Museum API POST error:", refused)),
    line("2026-12-24T15:50:00Z", "Feedback failed:", "x"), // ten to midnight of the 24th there
    line("2026-12-25T04:11:05Z", "Museum API POST error:", refused),
    line("2026-12-25T04:11:40Z", "Museum API POST error:", refused),
    line("2026-12-25T04:12:10Z", "Museum API POST error:", refused),
  ].join("\n") + "\n");
  const text = await tg.buildErrorsReport();
  assert.match(text, /Хамгийн сүүлийнх нь 17 минутын өмнө/);
  assert.match(text, /Бэлэг хадгалагдсангүй<\/b> · 3 удаа\n🕐 Өнөөдөр 12:11–12:12 \(17 минутын өмнө\)/);
  assert.match(text, /🕐 Өчигдөр 23:50 \(12 цагийн өмнө\)/);
  assert.match(text, /🕐 12 сарын 19, 22:21 \(5 өдрийн өмнө\)/);
  assert.equal(text.match(/🕐/g).length, 4);
  if (process.env.SHOW) console.log(text);

  writeFileSync(log, Array.from({ length: 300 }, (_, i) => line(new RealDate(Date.now() - (300 - i) * 90_000_000).toISOString(), "Museum API POST error:", refused)).join("\n") + "\n");
  assert.ok((await tg.buildErrorsReport()).length < 4000, "Telegram takes 4096 characters");
});

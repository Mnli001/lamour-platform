// What a visitor writes is kept, reaches the owner's Telegram once, and can neither flood it nor break it.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { appModule, cleanEnv } from "./helpers/app-modules.mjs";

const dir = mkdtempSync(path.join(tmpdir(), "lamour-feedback-")), file = path.join(dir, ".lamour-data", "feedback.jsonl");
cleanEnv({ LAMOUR_DATA_DIR: dir, LAMOUR_STORAGE: "json", TELEGRAM_BOT_TOKEN: "test-token", TELEGRAM_CHAT_ID: "42" });
const route = await appModule("src/app/api/feedback/route.ts");
const tg = await appModule("src/lib/telegram.ts");
const { FEEDBACK_MAX } = await appModule("src/lib/feedback-limits.ts");
test.after(() => rmSync(dir, { recursive: true, force: true }));

let ip = 0;
const send = (body, from = `10.9.0.${++ip}`) => route.POST(new Request("http://localhost/api/feedback", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": from }, body: typeof body === "string" ? body : JSON.stringify(body) })).then(r => r.status);
const settle = () => new Promise(r => setTimeout(r, 30));
/** a stand-in for Telegram: nothing leaves this computer */
const bot = (t, answer = () => Response.json({ ok: true, result: {} })) => { const sent = []; t.mock.method(globalThis, "fetch", async (url, init) => { sent.push({ url: String(url), ...JSON.parse(init.body) }); return answer(); }); return sent; };

test("a word is kept and told at once, with its contact and nothing that could break the message", async t => {
  const sent = bot(t);
  assert.equal(await send({ kind: "word", text: " Илүү <b>олон</b> дуу & бүжиг нэм ", contact: "@bat\n<i>", page: "/try" }), 200);
  await settle();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].chat_id, "42");
  assert.match(sent[0].text, /Шинэ санал хүсэлт/);
  assert.match(sent[0].text, /Илүү &lt;b&gt;олон&lt;\/b&gt; дуу &amp; бүжиг нэм/);
  assert.match(sent[0].text, /@bat &lt;i&gt;/);
  assert.equal(JSON.parse(readFileSync(file, "utf8").trim()).text, "Илүү <b>олон</b> дуу & бүжиг нэм");
});

test("a wish says whose museum it is for, and is told again with the sale", async t => {
  const sent = bot(t);
  assert.equal(await send({ kind: "wish", text: "Манай нохойг нэмээрэй", contact: "99112233", museumId: "mus-1", names: "Бат & Сараа", tier: "3d" }), 200);
  await settle();
  assert.match(sent[0].text, /нэг зүйл нэмүүлье/);
  assert.match(sent[0].text, /Бат &amp; Сараа \(3D Ордон\)/);
  await tg.notifyTelegramSale({ dedupeKey: "a", slug: "bat-saraa", tier: "3d", amountMnt: 11920, kind: "publish", museumId: "mus-1" });
  assert.match(sent[1].text, /Манай нохойг нэмээрэй[\s\S]*99112233/);
  await tg.notifyTelegramSale({ dedupeKey: "b", slug: "other", tier: "1d", amountMnt: 3920, kind: "publish", museumId: "mus-2" });
  assert.doesNotMatch(sent[2].text, /нохой/, "another museum's sale says nothing of it");
});

test("empty, too long and broken messages are refused and never told", async t => {
  const sent = bot(t);
  assert.deepEqual([await send({ kind: "word", text: "  " }), await send({ kind: "word", text: "я".repeat(FEEDBACK_MAX + 1) }), await send({ kind: "other", text: "сайн байна" }), await send("not json"), await send("null"), await send({ kind: "word", text: "a".repeat(9000) })], [400, 400, 400, 400, 400, 413]);
  await settle();
  assert.equal(sent.length, 0);
});

test("nothing is lost while Telegram cannot be reached; the owner reads it later with /feedback", async t => {
  bot(t, () => { throw new Error("offline"); });
  assert.equal(await send({ kind: "word", text: "Энэ үг алга болохгүй" }), 200);
  await settle();
  appendFileSync(file, '{"kind":"wo'); // a crash mid-write
  t.mock.restoreAll();
  const sent = bot(t);
  await tg.handleTelegramUpdate({ message: { chat: { id: 42 }, text: "/feedback" } });
  assert.match(sent[0].text, /Энэ үг алга болохгүй/);
  assert.ok(sent[0].text.indexOf("Энэ үг") < sent[0].text.indexOf("нохой"), "the newest first");
  await tg.handleTelegramUpdate({ message: { chat: { id: 7 }, text: "/feedback" } });
  assert.doesNotMatch(sent[1].text, /Энэ үг/, "nobody else can read them");
});

test("the list always fits in one message, however long the words are", async t => {
  writeFileSync(file, Array.from({ length: 12 }, () => JSON.stringify({ at: new Date().toISOString(), kind: "word", text: "<&>".repeat(200) })).join("\n") + "\n");
  const report = await tg.buildFeedbackReport();
  assert.ok(report.length <= 4000);
  assert.equal(report.match(/<code>/g).length, report.match(/<\/code>/g).length);
});

test("one address sends six in ten minutes; many addresses together cannot flood the chat", async t => {
  const sent = bot(t), codes = [];
  for (let i = 0; i < 7; i++) codes.push(await send({ kind: "word", text: `үг ${i}` }, "10.9.9.9"));
  assert.deepEqual([codes[5], codes[6]], [200, 429]);
  for (let i = 0; i < 60; i++) assert.equal(await send({ kind: "word", text: `олон үг ${i}` }), 200);
  await settle();
  assert.ok(sent.length < 45, `${sent.length} messages`);
  assert.match(sent.at(-1).text, /хэт олон ирлээ/);
  assert.match(readFileSync(file, "utf8"), /олон үг 59/, "the rest are kept");
});

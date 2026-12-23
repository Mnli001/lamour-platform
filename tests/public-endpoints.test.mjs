// PL-11: the two endpoints anyone can post to, the visit log and the Telegram webhook, take only so much.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { appModule, cleanEnv } from "./helpers/app-modules.mjs";
import { productionConfigProblems } from "../src/lib/config-check.ts";

const dir = mkdtempSync(path.join(tmpdir(), "lamour-public-")), data = path.join(dir, ".lamour-data");
cleanEnv({ LAMOUR_DATA_DIR: dir, LAMOUR_STORAGE: "json", TELEGRAM_BOT_TOKEN: "test-token", TELEGRAM_CHAT_ID: "42" });
const visit = await appModule("src/app/api/analytics/visit/route.ts");
const telegram = await appModule("src/app/api/telegram/webhook/route.ts");
const { getVisitStats } = await appModule("src/lib/supabase.ts");
test.after(() => rmSync(dir, { recursive: true, force: true }));

const send = (route, body, ip, headers = {}) => route.POST(new Request("http://localhost/api", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": ip, ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) })).then(r => r.status);
const view = (visitorId, p = "/") => ({ path: p, visitorId, source: "instagram", device: "mobile" });

test("visits: kept apart from the customers' data file, together with the ones logged there before", async () => {
  mkdirSync(data, { recursive: true });
  const before = JSON.stringify({ museums: {}, invoices: {}, published: {}, visits: [{ path: "/try", visitor_id: "old", source: "direct", device: "desktop", created_at: new Date().toISOString() }] });
  writeFileSync(path.join(data, "db.json"), before);
  assert.deepEqual(await Promise.all(["a", "b", "a"].map(v => send(visit, view(v), "10.8.0.1"))), [200, 200, 200]);
  assert.equal(readFileSync(path.join(data, "db.json"), "utf8"), before, "db.json is not rewritten by a page view");
  writeFileSync(path.join(data, "visits.jsonl"), readFileSync(path.join(data, "visits.jsonl"), "utf8") + '{"path":"/cut'); // a crash mid-write
  const s = await getVisitStats();
  assert.deepEqual([s.totalViews, s.totalVisitors, s.todayViews], [4, 3, 4]);
});

test("visits: limited per address and in size", async () => {
  assert.equal(await send(visit, { ...view("x"), path: "/" + "a".repeat(5000) }, "10.8.0.2"), 413);
  assert.equal(await send(visit, "not json", "10.8.0.2"), 400);
  assert.equal(await send(visit, { path: 5 }, "10.8.0.2"), 400);
  const codes = [];
  for (let i = 0; i < 301; i++) codes.push(await send(visit, view("flood"), "10.8.0.3"));
  assert.deepEqual([codes[299], codes[300]], [200, 429]);
  assert.equal(await send(visit, view("someone"), "10.8.0.4"), 200, "others are still counted");
});

test("visits: a file full of long lines is halved once, not rewritten at every visit", async () => {
  const file = path.join(data, "visits.jsonl"), line = JSON.stringify({ path: "/" + "я".repeat(119), visitor_id: "v".repeat(64), source: "s".repeat(48), device: "mobile", created_at: new Date().toISOString(), pad: "p".repeat(800) }) + "\n";
  writeFileSync(file, line.repeat(Math.ceil(4.1 * 1024 * 1024 / Buffer.byteLength(line)))); // fewer than 10,000 lines
  assert.equal(await send(visit, view("newest"), "10.8.0.5"), 200);
  const lines = readFileSync(file, "utf8").trim().split("\n");
  assert.ok(statSync(file).size <= 2 * 1024 * 1024);
  assert.equal(JSON.parse(lines[0]).visitor_id, "v".repeat(64), "the first line kept is a whole one");
  assert.equal(JSON.parse(lines.at(-1)).visitor_id, "newest");
});

test("telegram: a wrong signature is refused; without a secret each address is limited, and the start-up check says so", async t => {
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, init) => { sent.push([String(url), init?.body]); return Response.json({ ok: true, result: {} }); });
  const cmd = { message: { chat: { id: 42 }, text: "/help" } };
  const codes = [];
  for (let i = 0; i < 31; i++) codes.push(await send(telegram, cmd, "10.8.1.1"));
  assert.deepEqual([codes[0], codes[29], codes[30]], [200, 200, 429]);
  assert.equal(sent.length, 30, "no message leaves for the refused one");
  process.env.TELEGRAM_WEBHOOK_SECRET = "s".repeat(32);
  assert.equal(await send(telegram, cmd, "10.8.1.2"), 403);
  assert.equal(await send(telegram, cmd, "10.8.1.2", { "x-telegram-bot-api-secret-token": "s".repeat(32) }), 200);
  assert.equal(await send(telegram, cmd, "10.8.1.1", { "x-telegram-bot-api-secret-token": "s".repeat(32) }), 200, "signed commands are not limited");
  const keys = env => productionConfigProblems({ NODE_ENV: "production", TELEGRAM_BOT_TOKEN: "t", ...env }).map(p => p.key);
  assert.ok(keys({}).includes("TELEGRAM_WEBHOOK_SECRET"));
  assert.ok(!keys({ TELEGRAM_WEBHOOK_SECRET: "s" }).includes("TELEGRAM_WEBHOOK_SECRET"));
  assert.equal(existsSync(path.join(data, "errors.log")), false);
});

test("limits: one home's IPv6 network is one address, IPv4 stays as it is", async () => {
  const { addressKey } = await appModule("src/lib/rate-limit.ts");
  assert.equal(addressKey("10.8.0.2"), "10.8.0.2");
  assert.equal(addressKey("::ffff:10.8.0.2"), "::ffff:10.8.0.2");
  const home = addressKey("2001:db8:1:2::1");
  assert.equal(home, "2001:db8:1:2::/64");
  for (const same of ["2001:0DB8:0001:0002:aaaa:bbbb:cccc:dddd", "2001:db8:1:2:0:0:0:9"]) assert.equal(addressKey(same), home, same);
  assert.notEqual(addressKey("2001:db8:1:3::1"), home);
  assert.equal(addressKey("2001:db8::1"), "2001:db8:0:0::/64");
  for (const bad of ["", "x", "10.8.0.2, 1.1.1.1", "a".repeat(60)]) assert.equal(addressKey(bad), "unknown", bad);
});

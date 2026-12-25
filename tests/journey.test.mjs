// How far people come and where they stop: only names from steps.ts are kept, and nobody is counted as gone who went on.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { appModule, cleanEnv } from "./helpers/app-modules.mjs";

const dir = mkdtempSync(path.join(tmpdir(), "lamour-steps-"));
cleanEnv({ LAMOUR_DATA_DIR: dir, LAMOUR_STORAGE: "json", MEDIA_SIGNING_SECRET: "s".repeat(40) });
const { readSteps, saveSteps, summarizeSteps, WAY_WORDS } = await appModule("src/lib/journey.ts");
const { WAY } = await appModule("src/lib/steps.ts");
const { POST } = await appModule("src/app/api/analytics/step/route.ts");
const tg = await appModule("src/lib/telegram.ts");
test.after(() => rmSync(dir, { recursive: true, force: true }));

const NOW = Date.parse("2026-12-25T12:00:00Z"), HOUR = 3_600_000;
const walk = (v, steps, { ago = 5 * HOUR, m = 1, f = "instagram" } = {}) =>
  steps.map((x, i) => ({ at: new Date(NOW - ago + i * 1000).toISOString(), v, m, f, ...(typeof x === "string" ? { s: x } : x) }));
const page = d => ({ s: "page", d }), hitch = d => ({ s: "hitch", d });

test("only known steps are kept, and never a word somebody typed", () => {
  const body = steps => ({ visitorId: "visitor-1", source: "ig", device: "mobile", steps });
  const rows = readSteps(body([page("home"), page("/s/bat-saraa"), { s: "names", d: "Бат", t: "3d", him: "Бат" }, { s: "faq", d: "Сараа" }, { s: "nothing" }, hitch("Болд"), { s: "left", d: "try", n: 9e9 }, null]), NOW);
  assert.deepEqual(rows.map(r => r.s), ["page", "names", "left"]);
  assert.doesNotMatch(JSON.stringify(rows), /Бат|Сараа|Болд|bat-/);
  assert.equal(rows[1].t, "3d"); assert.equal(rows[2].n, 3600); assert.equal(rows[0].f, "instagram");
  for (const bad of [null, {}, { visitorId: "<b>", steps: [] }, { visitorId: "visitor-1", steps: Array(41).fill(page("home")) }]) assert.equal(readSteps(bad), null);
});

test("each person stops at the furthest step they came to", () => {
  assert.equal(WAY.length, WAY_WORDS.length);
  const j = summarizeSteps([
    ...walk("a", [page("home"), { s: "saw", d: "exhibits" }, { s: "saw", d: "receiving" }, { s: "left", d: "home", n: 40 }]),
    ...walk("b", [page("try"), hitch("no_giver"), "names", { s: "photo", t: "3d" }, page("home")]),
    ...walk("c", [page("home"), page("try"), { s: "photo", t: "2d" }, hitch("upload_cut")], { m: 0, f: "direct" }),
    ...walk("d", [page("try"), "made", "demo", "buy", "checkout", { s: "qr", t: "3d" }, "bank", { s: "paid", t: "3d" }, "owner"]),
    ...walk("e", [page("try"), "names"], { ago: 5 * 60_000 }), // still here
    ...walk("f", [page("gift")]), ...walk("g", [page("create"), "owner"]),
    ...walk("h", ["checkout", "qr", "bank", page("create"), "owner"]), // paid in the bank's app, came back later
    ...walk("old", [page("home")], { ago: 9 * 24 * HOUR }),
  ], 7, NOW);
  assert.deepEqual([j.people, j.here, j.receivers, j.owners, j.phones], [6, 1, 1, 1, 5]);
  assert.deepEqual(j.way.map(w => w.people), [6, 5, 5, 4, 2, 2, 2, 2, 2, 2]);
  assert.deepEqual(j.way.map(w => w.stopped), [1, 0, 0, 2, 0, 0, 0, 0, 0, 0]);
  assert.equal(j.stops[0], 3); assert.equal(j.way[0].seconds, 40); assert.deepEqual(j.homeEnds, [{ part: "exhibits", people: 1 }]);
  assert.deepEqual(j.hitches, [{ key: "upload_cut", people: 1, gone: 1 }, { key: "no_giver", people: 1, gone: 0 }]);
  assert.equal(j.since, "2026-12-16"); assert.equal(j.tiers.find(t => t.key === "3d").paid, 1); assert.equal(j.bankLeft, 0);
});

test("the endpoint writes them down, the report is one Telegram can take", async () => {
  const send = (body, ua = "iPhone") => POST(new Request("http://x.test/api/analytics/step", { method: "POST", headers: { "user-agent": ua, "x-real-ip": "10.9.0.1" }, body: JSON.stringify(body) }));
  assert.match(await tg.buildWhereReport(), /тоологдсон хүн алга/);
  assert.equal((await send({ visitorId: "robot-1", steps: [page("home")] }, "Googlebot")).status, 200);
  assert.equal(existsSync(path.join(dir, ".lamour-data", "steps.jsonl")), false);
  assert.equal((await send({ visitorId: "x" })).status, 400);
  assert.equal((await send({ visitorId: "visitor-2", source: "direct", device: "mobile", steps: [{ ...page("home"), ago: 500 }, { s: "faq", d: "2" }] })).status, 200);
  assert.equal(readFileSync(path.join(dir, ".lamour-data", "steps.jsonl"), "utf8").trim().split("\n").length, 2);
  // a busy month: every part of the report is full
  const at = Date.now() - 2 * HOUR, { HITCHES } = await appModule("src/lib/steps.ts");
  await saveSteps(Array.from({ length: 300 }, (_, i) => [page("home"), ...WAY.slice(2, 2 + (i % 9)).map(s => ({ s, t: "3d" })), hitch(HITCHES[i % HITCHES.length])].map((x, k) => ({ at: new Date(at + k).toISOString(), v: `many-${i}`, m: 1, f: `<b>${i % 7}`, ...x }))).flat());
  for (const days of [undefined, NaN, 1, 30]) {
    const text = await tg.buildWhereReport(days);
    assert.ok(text.length < 4000, String(text.length)); assert.doesNotMatch(text, /undefined|NaN|<b><b>|<b>\d<\/b><\/b>/);
    assert.equal(text.split("<b>").length, text.split("</b>").length);
  }
  assert.match(await tg.buildTodayReport(), /Өнөөдөр сайтаар орсон хүн/);
});

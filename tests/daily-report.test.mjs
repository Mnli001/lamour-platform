// The evening message to the owner: every number means what its words say, and nothing old passes for something new.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { appModule, cleanEnv } from "./helpers/app-modules.mjs";

const dir = mkdtempSync(path.join(tmpdir(), "lamour-daily-")), data = path.join(dir, ".lamour-data");
cleanEnv({ LAMOUR_DATA_DIR: dir, LAMOUR_STORAGE: "json", MEDIA_SIGNING_SECRET: "s".repeat(40) });
// 25 December 2026, 21:00 in Ulaanbaatar
const at = text => new Date(`${text}+08:00`).toISOString();
test.mock.timers.enable({ apis: ["Date"], now: Date.parse(at("2026-12-25T21:00:00")) });

const inv = (id, museum_id, tier, amount_mnt, state, when) => [id, { id, museum_id, tier, amount_mnt, state, created_at: at(when), ...(state === "paid" && { paid_at: at(when) }) }];
mkdirSync(data, { recursive: true });
writeFileSync(path.join(data, "db.json"), JSON.stringify({
  museums: Object.fromEntries(["a", "b", "c", "free", "left", "late", "old"].map(id => [id, { id, slug: `gift-${id}` }])),
  invoices: Object.fromEntries([
    inv("1", "a", "1d", 3577, "paid", "2026-12-25T10:00:00"), inv("2", "b", "1d", 3577, "paid", "2026-12-25T14:00:00"), inv("3", "c", "2d", 7227, "paid", "2026-12-25T18:00:00"),
    inv("0", "c", "3d", 10877, "pending", "2026-12-25T17:50:00"), // asked for 3D first, then paid 2D
    inv("4", "free", "3d", 0, "paid", "2026-12-20T10:00:00"), inv("5", "late", "2d", 7227, "paid", "2026-12-24T22:30:00"), inv("6", "late", "1d", 3577, "paid", "2026-12-24T20:30:00"),
    inv("7", "left", "2d", 7227, "pending", "2026-12-25T15:00:00"), inv("8", "old", "3d", 14900, "pending", "2026-11-29T23:37:00"),
  ]),
  published: {},
}));
const failed = when => JSON.stringify({ at: at(when), where: "Museum API POST error", msg: 'violates check constraint "museums_draft_check"' }) + "\n";
const errors = (...whens) => writeFileSync(path.join(data, "errors.log"), whens.map(failed).join(""));
const { buildTodayReport, buildFullStatsReport, buildStatusReport, buildErrorsReport } = await appModule("src/lib/telegram.ts");
const report = async () => (await buildTodayReport()).replace(/<\/?\w+>/g, "");
test.after(() => { test.mock.timers.reset(); rmSync(dir, { recursive: true, force: true }); });

test("the money, the free order and what was sold after yesterday's report", async () => {
  const text = await report();
  assert.match(text, /Нийт: 3 захиалга/); assert.match(text, /Орлого: 14,381₮/);
  assert.match(text, /Нийт захиалга: 6 \(үүнээс 1 нь үнэгүй кодоор, 0₮\) \| Нийт орлого: 25,185₮/);
  assert.match(text, /Өчигдөр 21:00–24:00 цагт, тайлан явсны дараа: 1 захиалга, 7,227₮/);
});

test("today's unpaid orders only; one paid with a newer code is not among them", async () => {
  const text = await report();
  assert.match(text, /Өнөөдөр төлөөгүй орхисон: 1 \(өмнөх өдрүүдээс 1, \/stats\)/);
  assert.match(text, /gift-left/); assert.doesNotMatch(text, /gift-old|gift-c/);
});

test("/stats and /status tell the same numbers", async () => {
  errors("2026-12-25T12:11:00", "2026-12-25T12:12:00");
  assert.match(await buildFullStatsReport(), /үнэгүй кодоор: 1\)[\s\S]*орхисон захиалга: <b>2</);
  assert.match(await buildStatusReport(), /орхисон захиалга: <b>2<\/b>\n• Өнөөдрийн алдаа: <b>2<\/b> \(сүүлд 12:12 цагт, 8 цагийн өмнө\)/);
  rmSync(path.join(data, "errors.log"));
});

test("/errors marks what is over, and only the last time of a trouble is called its last", async () => {
  errors("2026-12-24T12:00:00", "2026-12-25T12:11:00", "2026-12-25T12:12:00");
  const over = await buildErrorsReport();
  assert.doesNotMatch(over, /🔴/); assert.equal(over.split("түүнээс хойш гараагүй").length, 2);
  assert.match(over, /12:11–12:12 \(8 цагийн өмнө\), түүнээс хойш гараагүй/);
  errors("2026-12-25T20:50:00");
  const fresh = await buildErrorsReport();
  assert.match(fresh, /🔴/); assert.doesNotMatch(fresh, /түүнээс хойш/);
  rmSync(path.join(data, "errors.log"));
});

test("an error that is over says so; a fresh one stays red; a clean day is told as clean", async () => {
  assert.match(await report(), /Өнөөдөр алдаа гараагүй/);
  errors("2026-12-24T12:00:00", "2026-12-25T12:11:00", "2026-12-25T12:11:30", "2026-12-25T12:12:00");
  assert.match(await report(), /⚪ Бэлэг хадгалагдсангүй · 3 удаа\n\s+сүүлд 12:12 цагт \(8 цагийн өмнө\), түүнээс хойш гараагүй/);
  errors("2026-12-25T20:50:00");
  const text = await report();
  assert.match(text, /🔴 Бэлэг хадгалагдсангүй\n\s+сүүлд 20:50 цагт \(10 минутын өмнө\)/); assert.doesNotMatch(text, /түүнээс хойш/);
});

// SI-3: the sale lives in src/lib/promo.ts only, ends by itself, and shows what the server's coupon will charge.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { appModule, cleanEnv, ROOT } from "./helpers/app-modules.mjs";

const dir = mkdtempSync(path.join(tmpdir(), "lamour-promo-"));
cleanEnv({ LAMOUR_DATA_DIR: dir, LAMOUR_STORAGE: "json" });
const { PROMO, promoActive, shownPrice, fmtMnt } = await appModule("src/lib/promo.ts");
const { PRICES_MNT } = await appModule("src/lib/museum-contract.mjs");
test.after(() => rmSync(dir, { recursive: true, force: true }));

test("the sale runs to the last second of December in Ulaanbaatar, then stops", () => {
  assert.equal(promoActive(Date.parse("2026-12-31T23:59:59+08:00")), true);
  assert.equal(promoActive(Date.parse("2027-01-01T00:00:00+08:00")), false);
  assert.equal(promoActive(Date.parse("2026-12-31T16:00:00Z")), false, "midnight in Ulaanbaatar, not in London");
});

test("shown sale prices are what the coupon charges on the server", async () => {
  const { calculateDiscountedMnt, createCustomCoupon, validateCoupon } = await appModule("src/lib/db/coupons.ts");
  await createCustomCoupon({ code: PROMO.code, discountPercent: PROMO.percent, maxUses: null, expiresAt: null });
  const { valid, coupon } = await validateCoupon(PROMO.code);
  assert.ok(valid);
  for (const tier of ["1d", "2d", "3d"]) {
    assert.equal(shownPrice(tier, true), calculateDiscountedMnt(PRICES_MNT[tier], coupon.discount_percent), tier);
    assert.equal(shownPrice(tier, false), PRICES_MNT[tier]);
  }
  assert.equal(fmtMnt(shownPrice("3d", true)), "11,920₮");
});

test("a page shows the old price only while the sale runs", async () => {
  const { PromoProvider, Price, usePromo } = await appModule("src/components/Promo.tsx");
  const Banner = () => { const p = usePromo(); return p ? createElement("b", null, p.label) : null; };
  const page = initial => renderToStaticMarkup(createElement(PromoProvider, { initial }, createElement(Banner), createElement(Price, { tier: "2d" })));
  const on = page(true), off = page(false);
  assert.ok(on.includes("7,920₮") && on.includes("9,900₮") && on.includes(PROMO.label));
  assert.ok(off.includes("9,900₮") && !off.includes("7,920₮") && !/<s[ >]/.test(off) && !off.includes(PROMO.label));
});

test("no page keeps a price or the sale code of its own", () => {
  const files = readdirSync(path.join(ROOT, "src"), { recursive: true }).filter(f => /\.tsx?$/.test(f) && !/^(app\/(api|admin)|lib)\//.test(f));
  assert.ok(files.length > 20);
  for (const f of files) assert.doesNotMatch(readFileSync(path.join(ROOT, "src", f), "utf8"), /WELCOME20|\b(3,920|7,920|11,920|4,900|9,900|14,900)\b/, f);
});

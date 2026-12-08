import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Resolve extensionless TypeScript imports (e.g. "./core" -> "./core.ts") inside src/ for Node's test runner
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !path.extname(specifier) &&
      context.parentURL?.startsWith("file://") &&
      context.parentURL.includes("/src/")
    ) {
      const base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
      for (const ext of [".ts", ".tsx", ".mjs", ".js"]) {
        if (existsSync(base + ext)) return nextResolve(pathToFileURL(base + ext).href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

// Isolate local JSON store in a temp dir before importing db modules
const tempDir = mkdtempSync(path.join(tmpdir(), "lamour-coupons-test-"));
process.env.LAMOUR_DATA_DIR = tempDir;
delete process.env.SUPABASE_URL;
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const coupons = await import("../src/lib/db/coupons.ts");
const payments = await import("../src/lib/db/payments.ts");
const museums = await import("../src/lib/db/museums.ts");

after(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

function sampleDraft(id, extra = {}) {
  return {
    v: 2,
    id,
    tier: "3d",
    slug: "",
    him: "Bat",
    her: "Saraa",
    start: "2024-01-01",
    letter: "Hi",
    creatorRole: "him",
    giftMode: false,
    look: { skinHim: 0, skinHer: 0, hairHim: 0, hairHer: 0, dress: 0, suit: 0 },
    frames: Array.from({ length: 12 }, () => ({ title: "", date: "", desc: "", mediaType: null, mediaUrl: "" })),
    sculpt: Array.from({ length: 3 }, () => ({ title: "", sub: "", desc: "" })),
    ...extra,
  };
}

describe("Coupon utilities & formatting", () => {
  it("generates uppercase letters followed by trailing digits", () => {
    for (let i = 0; i < 20; i++) {
      const code = coupons.generateRandomCouponCode();
      assert.match(code, /^[A-HJ-NP-Z]{5}[0-9]{4}$/, `unexpected format: ${code}`);
    }
  });

  it("calculates discounted MNT accurately including 100% free", () => {
    assert.equal(coupons.calculateDiscountedMnt(14900, 20), 11920);
    assert.equal(coupons.calculateDiscountedMnt(9900, 50), 4950);
    assert.equal(coupons.calculateDiscountedMnt(4900, 100), 0);
    assert.equal(coupons.calculateDiscountedMnt(4900, 99), 49);
  });
});

describe("Coupon JSON store CRUD, validation & redemption", () => {
  const museumId = "mus_cpn_json_1";
  const slug = "bat-saraa-coupon";

  before(async () => {
    await museums.saveMuseumDraft({
      id: museumId,
      draft: sampleDraft(museumId, { slug }),
      editToken: "tok-json-1",
    });
  });

  it("creates batch random coupons and lists them as active", async () => {
    const created = await coupons.createBatchCoupons({ discountPercent: 25, count: 5 });
    assert.equal(created.length, 5);
    const unique = new Set(created.map(c => c.code));
    assert.equal(unique.size, 5);
    for (const c of created) {
      assert.equal(c.discount_percent, 25);
      assert.equal(c.max_uses, 1);
      assert.equal(c.used_count, 0);
      assert.equal(coupons.couponStatus(c), "active");
    }
  });

  it("creates a custom coupon, rejects duplicates, and validates cleanly", async () => {
    const row = await coupons.createCustomCoupon({ code: " valentine20 ", discountPercent: 20, maxUses: 1 });
    assert.equal(row.code, "VALENTINE20");
    await assert.rejects(
      () => coupons.createCustomCoupon({ code: "VALENTINE20", discountPercent: 10 }),
      (err) => err instanceof coupons.CouponError && err.status === 409,
    );

    const check = await coupons.validateCoupon("valentine20");
    assert.equal(check.valid, true);
    if (check.valid) assert.equal(check.coupon.discount_percent, 20);
  });

  it("marks a partial-discount coupon used only after payment is confirmed", async () => {
    const c = await coupons.createCustomCoupon({ code: "HALF50", discountPercent: 50, maxUses: 1 });
    const amountMnt = coupons.calculateDiscountedMnt(14900, c.discount_percent);

    const attempt = await payments.beginPaymentAttempt({
      museumId,
      tier: "3d",
      kind: "publish",
      amountMnt,
      reuseMinutes: 50,
      couponCode: c.code,
    });
    await payments.attachProviderToAttempt({
      invoiceId: attempt.id,
      providerInvoiceId: `local_${attempt.id}`,
      checkoutUrl: null,
    });

    // Still active before payment is confirmed
    const beforePay = await coupons.validateCoupon("HALF50");
    assert.equal(beforePay.valid, true);

    // Confirm payment
    const res = await payments.confirmQPayPaymentAndPublish({
      providerInvoiceId: `local_${attempt.id}`,
      providerPaymentId: `SIM_${attempt.id}`,
      paidAmountMnt: amountMnt,
    });
    assert.equal(res.slug, slug);

    // Now marked used
    const afterPay = await coupons.validateCoupon("HALF50");
    assert.equal(afterPay.valid, false);
    if (!afterPay.valid) assert.equal(afterPay.reason, "coupon_used");

    const all = await coupons.listCoupons();
    const updated = all.find(x => x.code === "HALF50");
    assert.ok(updated);
    assert.equal(updated.used_count, 1);
    assert.equal(updated.last_museum_slug, slug);
    assert.equal(coupons.couponStatus(updated), "used");
  });

  it("publishes immediately with a 100% free coupon and consumes it atomically", async () => {
    const freeId = "mus_cpn_free_1";
    const freeSlug = "free-gift-museum";
    await museums.saveMuseumDraft({
      id: freeId,
      draft: sampleDraft(freeId, { tier: "2d", slug: freeSlug }),
      editToken: "tok-free-1",
    });
    await coupons.createCustomCoupon({ code: "FREE100", discountPercent: 100, maxUses: 1 });

    const pub = await coupons.publishWithFreeCoupon({
      museumId: freeId,
      tier: "2d",
      couponCode: "FREE100",
    });
    assert.equal(pub.slug, freeSlug);
    assert.equal(pub.tier, "2d");

    // Second use is refused
    await assert.rejects(
      () => coupons.publishWithFreeCoupon({ museumId: freeId, tier: "2d", couponCode: "FREE100" }),
      (err) => err instanceof payments.PaymentRefusal,
    );

    const status = await coupons.validateCoupon("FREE100");
    assert.equal(status.valid, false);
    if (!status.valid) assert.equal(status.reason, "coupon_used");
  });

  it("supports disabling and deleting unused coupons", async () => {
    await coupons.createCustomCoupon({ code: "PAUSE10", discountPercent: 10, maxUses: null });
    const paused = await coupons.setCouponDisabled("PAUSE10", true);
    assert.equal(paused?.disabled, true);
    const check = await coupons.validateCoupon("PAUSE10");
    assert.equal(check.valid, false);
    if (!check.valid) assert.equal(check.reason, "coupon_disabled");

    const deleted = await coupons.deleteCoupon("PAUSE10");
    assert.equal(deleted, true);
  });
});

describe("SQL migration 009_coupons.sql on embedded Postgres (PGlite)", () => {
  async function sqlDb() {
    const db = new PGlite();
    await db.exec("create role anon; create role authenticated; create role service_role;");
    for (const f of [
      "schema.sql",
      "migrations/003_payment_attempts.sql",
      "migrations/004_confirm_attach_race.sql",
      "migrations/005_media.sql",
      "migrations/006_security.sql",
      "migrations/007_atomic_save.sql",
      "migrations/008_character_avatar.sql",
      "migrations/009_coupons.sql",
      "migrations/010_payment_hardening.sql",
    ]) {
      await db.exec(readFileSync(path.join(ROOT, "supabase", f), "utf8"));
    }
    return db;
  }

  it("marks partial coupon used on confirm_payment and redeems 100% free coupon atomically", async () => {
    const db = await sqlDb();
    const sha = (t) => createHash("sha256").update(t).digest("hex");

    // 1. Partial coupon (20%) flow
    await db.query(
      "select * from public.save_museum($1, $2::jsonb, $3, null, null, 3, false)",
      ["mus_sql_1", JSON.stringify(sampleDraft("mus_sql_1", { tier: "3d", slug: "sql-part" })), sha("tok-sql-1")],
    );
    await db.query("insert into public.coupons (code, discount_percent, max_uses) values ('SAVE20', 20, 1)");
    const att = (await db.query("select * from public.begin_payment_attempt('mus_sql_1', '3d', 'publish', 11920, 50, 'SAVE20')")).rows[0];
    assert.equal(att.reused, false);
    // Calling again with same coupon reuses attempt; without coupon opens a new one
    const reused = (await db.query("select * from public.begin_payment_attempt('mus_sql_1', '3d', 'publish', 11920, 50, 'SAVE20')")).rows[0];
    assert.equal(reused.id, att.id);
    assert.equal(reused.reused, true);

    // Another museum cannot claim the same max_uses=1 partial coupon while mus_sql_1 has an active pending invoice
    await db.query(
      "select * from public.save_museum($1, $2::jsonb, $3, null, null, 3, false)",
      ["mus_sql_1b", JSON.stringify(sampleDraft("mus_sql_1b", { tier: "3d", slug: "sql-part-b" })), sha("tok-sql-1b")],
    );
    await assert.rejects(
      db.query("select * from public.begin_payment_attempt('mus_sql_1b', '3d', 'publish', 11920, 50, 'SAVE20')"),
      /coupon_used/,
    );

    await db.query("update public.qpay_invoices set provider_invoice_id = 'pi_sql_1' where id = $1", [att.id]);
    const conf = (await db.query("select * from public.confirm_payment('pi_sql_1', 'ch_sql_1', 11920, 30, $1)", [att.id])).rows[0];
    assert.equal(conf.slug, "sql-part");
    const cpn1 = (await db.query("select used_count, last_museum_slug from public.coupons where code = 'SAVE20'")).rows[0];
    assert.deepEqual(cpn1, { used_count: 1, last_museum_slug: "sql-part" });

    // 2. 100% free coupon flow
    await db.query(
      "select * from public.save_museum($1, $2::jsonb, $3, null, null, 3, false)",
      ["mus_sql_2", JSON.stringify(sampleDraft("mus_sql_2", { tier: "2d", slug: "sql-free" })), sha("tok-sql-2")],
    );
    await db.query("insert into public.coupons (code, discount_percent, max_uses) values ('VIPFREE', 100, 1)");
    const freeRes = (await db.query("select * from public.redeem_free_coupon('mus_sql_2', '2d', 'VIPFREE')")).rows[0];
    assert.equal(freeRes.slug, "sql-free");
    const cpn2 = (await db.query("select used_count, last_museum_slug from public.coupons where code = 'VIPFREE'")).rows[0];
    assert.deepEqual(cpn2, { used_count: 1, last_museum_slug: "sql-free" });

    // Second redemption fails with coupon_used
    await assert.rejects(
      db.query("select * from public.redeem_free_coupon('mus_sql_2', '2d', 'VIPFREE')"),
      /coupon_used/,
    );

    // 3. RLS / permissions: anon & authenticated cannot touch coupons or redeem_free_coupon
    for (const role of ["anon", "authenticated"]) {
      await assert.rejects(db.exec(`set role ${role}; select * from public.coupons;`), /permission denied/);
      await db.exec("reset role;");
      await assert.rejects(db.exec(`set role ${role}; select * from public.redeem_free_coupon('x', '2d', 'VIPFREE');`), /permission denied/);
      await db.exec("reset role;");
    }
  });
});

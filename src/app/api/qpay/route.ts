import { NextResponse } from "next/server";
import { refuseCrossSite } from "@/lib/csrf";
import { PRICES_MNT, type Tier } from "@/lib/schema";
import {
  calculateDiscountedMnt,
  confirmQPayPaymentAndPublish,
  getMuseumRecord,
  getPublishedInfo,
  hasFriendsRoom,
  normalizeCouponCode,
  publishWithFreeCoupon,
  tokenMatches,
  getPublishedStatus,
  isReadOnly,
  READ_ONLY,
  PaymentRefusal,
  validateCoupon,
} from "@/lib/supabase";
import { canSimulatePayments, startPaymentAttempt, verifyWirePaymentAndPublish, WireError } from "@/lib/wire";
import { isRateLimited, TOO_MANY } from "@/lib/rate-limit";
import { BodyError, bodyErrorResponse, readJson } from "@/lib/http";
import { fivePrice, fiveUpgradePrice, promoActive, upgradePrice } from "@/lib/promo";
import { RENEW_PRICES_MNT } from "@/lib/site";
import { pageOf, type ErrorAbout } from "@/lib/error-words";
import { logError } from "@/lib/ops";
import { chargeMnt } from "@/lib/test-price";

const appUrl = (req: Request) => (process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin).replace(/\/$/, "");

/** Mongolian message for a provider failure; the details go to the error log, not to the browser. */
function providerFailure(err: WireError) {
  if (err.code === "not_configured") return NextResponse.json({ error: "Төлбөрийн систем тохируулагдаагүй байна." }, { status: 503 });
  return NextResponse.json({ error: "Төлбөрийн систем түр ажиллахгүй байна. Хэдэн минутын дараа дахин оролдоорой." }, { status: 502 });
}

export async function POST(req: Request) {
  const csrf = await refuseCrossSite(req);
  if (csrf) return csrf;
  const about: ErrorAbout = { page: pageOf(req) };
  try {
    const body = (await readJson(req, 16 * 1024).catch(e => { if (e instanceof BodyError && e.status === 413) throw e; return {}; })) as Record<string, unknown>;
    const { action } = body as { action?: string };
    if (typeof action === "string") about.doing = action.slice(0, 40);

    if ((action === "create_invoice" || action === "create_renewal") && isReadOnly()) return NextResponse.json(READ_ONLY, { status: 503 });

    // 0. VALIDATE COUPON CODE (read-only preview before creating an invoice).
    if (action === "validate_coupon") {
      if (await isRateLimited(req, "coupon", 20, 10 * 60_000)) return NextResponse.json(TOO_MANY, { status: 429 });
      const rawCode = typeof body.couponCode === "string" ? body.couponCode : "";
      const rawTier = typeof body.tier === "string" ? body.tier : "";
      if (!(rawTier in PRICES_MNT)) {
        return NextResponse.json({ error: "Загварын төрөл буруу байна." }, { status: 400 });
      }
      const tier = rawTier as Tier;
      const check = await validateCoupon(rawCode);
      if (!check.valid) return NextResponse.json({ error: check.error }, { status: 400 });
      const originalMnt = chargeMnt(PRICES_MNT[tier]);
      const finalMnt = calculateDiscountedMnt(originalMnt, check.coupon.discount_percent);
      return NextResponse.json({
        ok: true,
        code: check.coupon.code,
        discountPercent: check.coupon.discount_percent,
        originalMnt,
        finalMnt,
      });
    }

    // 1. PAY FOR A MUSEUM. Tier, slug and price come from the saved draft, never from the request.
    if (action === "create_invoice") {
      if (await isRateLimited(req, "invoice", 10, 10 * 60_000)) return NextResponse.json(TOO_MANY, { status: 429 });
      const { museumId, editToken, couponCode: rawCoupon } = body as { museumId?: string; editToken?: string; couponCode?: string };
      const wantsFive = body.five === true;
      if (!museumId || typeof museumId !== "string") {
        return NextResponse.json({ error: "Нэхэмжлэх үүсгэх мэдээлэл дутуу байна." }, { status: 400 });
      }
      // Only the museum's owner may open a payment for it (and learn its slug/tier).
      const [record, published] = await Promise.all([getMuseumRecord(museumId), getPublishedInfo(museumId)]);
      if (!record || !tokenMatches(record.tokenHash, editToken)) {
        return NextResponse.json({ error: "Музей олдсонгүй эсвэл засварлах код буруу байна." }, { status: 404 });
      }
      if (typeof editToken === "string" && editToken.trim()) {
        void import("@/lib/email").then((m) => m.rememberEditToken(museumId, editToken.trim())).catch(() => {});
      }
      const draft = record.draft;
      if (!draft || !draft.slug) {
        return NextResponse.json({ error: "Музейг эхлээд хадгалж, холбоосоо сонгоорой." }, { status: 400 });
      }
      const { tier, slug } = draft;
      about.tier = tier;
      // Already paid for this tier: a second payment would charge the customer twice and restart the
      // storage period. A tier below the paid one would take away what was bought. (A tier above it is paid normally;
      // the pages offer it for the difference, see create_upgrade.)
      if (published && published.tier >= tier) {
        return NextResponse.json({ error: "Энэ музейн төлбөр аль хэдийн төлөгдсөн байна.", published: true, slug: published.slug }, { status: 409 });
      }
      // the palace with a room for five has its own price, already lowered while the sale runs: no coupon on top
      const five = wantsFive && tier === "3d";
      const baseMnt = chargeMnt(five ? fivePrice(promoActive()) : PRICES_MNT[tier]);
      let amountMnt = baseMnt;
      let appliedCouponCode: string | null = null;
      if (!five && typeof rawCoupon === "string" && rawCoupon.trim()) {
        const check = await validateCoupon(rawCoupon);
        if (!check.valid) return NextResponse.json({ error: check.error }, { status: 400 });
        appliedCouponCode = normalizeCouponCode(check.coupon.code);
        amountMnt = calculateDiscountedMnt(baseMnt, check.coupon.discount_percent);
      }
      // 100% discount coupon: publish immediately in one atomic transaction without Wire/QPay.
      if (amountMnt === 0 && appliedCouponCode) {
        const result = await publishWithFreeCoupon({ museumId, tier, couponCode: appliedCouponCode });
        void import("@/lib/telegram")
          .then((m) =>
            m.notifyTelegramSale({
              dedupeKey: `free:${museumId}:${result.slug}`,
              slug: result.slug,
              tier,
              amountMnt: 0,
              kind: "publish",
              couponCode: appliedCouponCode,
              museumId,
              freeCoupon: true,
            }),
          )
          .catch(() => {});
        void import("@/lib/email")
          .then((m) =>
            m.notifyCustomerEmail({
              dedupeKey: `free:${museumId}:${result.slug}`,
              museumId,
              slug: result.slug,
              tier,
              amountMnt: 0,
              kind: "publish",
              couponCode: appliedCouponCode,
              editToken: typeof editToken === "string" ? editToken.trim() : null,
            }),
          )
          .catch(() => {});
        return NextResponse.json({ ok: true, alreadyPaid: true, freeCoupon: true, amountMnt: 0, ...result });
      }
      const checkout = await startPaymentAttempt({
        museumId, tier, kind: "publish", amountMnt, slug, appUrl: appUrl(req), couponCode: appliedCouponCode, five,
        description: `L'AMOUR Музей (${tier.toUpperCase()}${five ? ", 5 найз" : ""}) - ${slug}`,
      });
      return NextResponse.json({
        ok: true, ...checkout, amountMnt, tier, slug, couponCode: appliedCouponCode,
        isWire: Boolean(checkout.qrText), canSimulate: canSimulatePayments(),
      });
    }

    // 1b. TURN A PAID 1D OR 2D GIFT INTO A PALACE, or add the room of five to any gift. Its owner pays the difference; the link, photos and words stay.
    if (action === "create_upgrade") {
      if (await isRateLimited(req, "invoice", 10, 10 * 60_000)) return NextResponse.json(TOO_MANY, { status: 429 });
      const { museumId, editToken } = body as { museumId?: string; editToken?: string };
      const [record, published] = typeof museumId === "string" && museumId ? await Promise.all([getMuseumRecord(museumId), getPublishedInfo(museumId)]) : [null, null];
      if (!museumId || !record || !tokenMatches(record.tokenHash, editToken)) {
        return NextResponse.json({ error: "Музей олдсонгүй эсвэл засварлах код буруу байна." }, { status: 404 });
      }
      if (!published) return NextResponse.json({ error: "Энэ бэлэг хараахан төлөгдөөгүй байна. Загвараа шууд 3D болгоод төлөөрэй." }, { status: 400 });
      const five = body.five === true;
      if (published.tier === "3d" && (!five || (await hasFriendsRoom(museumId)))) return NextResponse.json({ ok: true, alreadyPaid: true, slug: published.slug, tier: "3d" });
      const status = await getPublishedStatus(published.slug);
      if (!status || status.closed) return NextResponse.json({ error: "Энэ музейн хугацаа дууссан байна. Эхлээд хугацааг нь сунгаарай." }, { status: 409 });
      const amountMnt = chargeMnt((five ? fiveUpgradePrice : upgradePrice)(published.tier, promoActive()));
      const checkout = await startPaymentAttempt({
        museumId, tier: "3d", kind: "publish", amountMnt, slug: published.slug, appUrl: appUrl(req), five,
        description: `L'AMOUR ${five ? "3D, 5 найз" : "3D"} болгох (одоо ${published.tier.toUpperCase()}) - ${published.slug}`,
      });
      return NextResponse.json({ ok: true, ...checkout, amountMnt, tier: "3d", slug: published.slug, canSimulate: canSimulatePayments() });
    }

    // 1c. WHAT ITS OWNER HAS: the version, and whether the room of five comes with it.
    if (action === "package") {
      if (await isRateLimited(req, "package", 60, 10 * 60_000)) return NextResponse.json(TOO_MANY, { status: 429 });
      const { museumId, editToken } = body as { museumId?: string; editToken?: string };
      const [record, published] = typeof museumId === "string" && museumId ? await Promise.all([getMuseumRecord(museumId), getPublishedInfo(museumId)]) : [null, null];
      if (!museumId || !record || !published || !tokenMatches(record.tokenHash, editToken)) return NextResponse.json({ error: "Музей олдсонгүй." }, { status: 404 });
      return NextResponse.json({ ok: true, tier: published.tier, five: published.tier === "3d" && (await hasFriendsRoom(museumId)) });
    }

    // 2. RENEW a published museum (open or closed). Anyone with the gift link may pay; it only extends.
    if (action === "create_renewal") {
      if (await isRateLimited(req, "invoice", 10, 10 * 60_000)) return NextResponse.json(TOO_MANY, { status: 429 });
      const slug = typeof body.slug === "string" ? body.slug : "";
      const status = slug ? await getPublishedStatus(slug) : null;
      if (!status) return NextResponse.json({ error: "Музей олдсонгүй." }, { status: 404 });
      if (status.deleted) return NextResponse.json({ error: "Сунгах хугацаа дууссан тул энэ музейн зураг, бичлэг устсан байна." }, { status: 410 });
      const amountMnt = chargeMnt(RENEW_PRICES_MNT[status.tier]);
      const checkout = await startPaymentAttempt({
        museumId: status.museumId, tier: status.tier, kind: "renew", amountMnt, slug, appUrl: appUrl(req),
        description: `L'AMOUR сунгалт (${status.tier.toUpperCase()}) - ${slug}`,
      });
      return NextResponse.json({ ok: true, ...checkout, amountMnt, canSimulate: canSimulatePayments() });
    }

    // 3. PAYMENT STATUS — always asked of Wire.mn by the server.
    if (action === "check_payment") {
      if (await isRateLimited(req, "check-payment", 240, 10 * 60_000)) return NextResponse.json(TOO_MANY, { status: 429 });
      const { providerInvoiceId } = body as { providerInvoiceId?: unknown };
      if (!providerInvoiceId || typeof providerInvoiceId !== "string") {
        return NextResponse.json({ error: "Нэхэмжлэхийн дугаар олдсонгүй." }, { status: 400 });
      }
      return NextResponse.json({ ok: true, ...(await verifyWirePaymentAndPublish(providerInvoiceId)) });
    }

    // 4. SIMULATED PAYMENT — development only, and only for simulated (local_…) invoices.
    if (action === "simulate_paid") {
      const { providerInvoiceId } = body as { providerInvoiceId?: unknown };
      if (!canSimulatePayments() || typeof providerInvoiceId !== "string" || !providerInvoiceId.startsWith("local_")) {
        return NextResponse.json({ error: "Тодорхойгүй үйлдэл." }, { status: 400 });
      }
      const result = await confirmQPayPaymentAndPublish({ providerInvoiceId, providerPaymentId: `SIM_${providerInvoiceId}` });
      return NextResponse.json({ ok: true, paid: true, state: "paid", ...result });
    }

    return NextResponse.json({ error: "Тодорхойгүй үйлдэл." }, { status: 400 });
  } catch (err: unknown) {
    await logError("QPay / Wire API error:", err, about);
    if (err instanceof WireError) return providerFailure(err);
    if (err instanceof PaymentRefusal) return NextResponse.json({ error: err.message }, { status: 400 });
    const bad = bodyErrorResponse(err);
    if (bad) return bad;
    // details stay in the log; customers get a fixed message
    return NextResponse.json({ error: "Төлбөрийн алдаа гарлаа. Дахин оролдоорой." }, { status: 500 });
  }
}

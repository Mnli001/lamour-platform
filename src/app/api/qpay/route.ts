import { NextResponse } from "next/server";
import { PRICES_MNT } from "@/lib/schema";
import {
  createQPayInvoiceRecord,
  createRenewalInvoiceRecord,
  confirmQPayPaymentAndPublish,
  getMuseumById,
  getPublishedStatus,
  verifyEditToken,
  isReadOnly,
  READ_ONLY,
} from "@/lib/supabase";
import { canSimulatePayments, verifyWirePaymentAndPublish, wireFetch, wireKey } from "@/lib/wire";
import { isRateLimited, TOO_MANY } from "@/lib/rate-limit";
import { RENEW_PRICES_MNT } from "@/lib/site";
import { logError } from "@/lib/ops";

/**
 * Opens a Wire.mn payment intent and checkout page for `amountMnt`. After paying, the buyer lands on
 * /s/<slug>?pi=…, which verifies the payment with Wire before showing anything.
 * Without a Wire key (development) it returns a local id that "simulate paid" can confirm.
 */
async function startCheckout(
  req: Request,
  p: { amountMnt: number; description: string; metadata: Record<string, string>; slug: string; idemKey: string }
): Promise<{ providerInvoiceId: string; checkoutUrl: string | null } | NextResponse> {
  if (!wireKey()) {
    if (canSimulatePayments()) return { providerInvoiceId: `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, checkoutUrl: null };
    await logError("WIRE_API_KEY тохируулагдаагүй байна.", "missing key");
    return NextResponse.json({ error: "Төлбөрийн систем тохируулагдаагүй байна." }, { status: 503 });
  }

  const piRes = await wireFetch("/payment_intents", {
    method: "POST",
    headers: { "Idempotency-Key": p.idemKey },
    body: JSON.stringify({ amount: p.amountMnt, currency: "MNT", description: p.description, metadata: p.metadata }),
  });
  if (!piRes.ok) {
    await logError("Wire.mn payment_intent failed:", `${piRes.status} ${(await piRes.text()).slice(0, 200)}`);
    return NextResponse.json({ error: "Төлбөрийн систем түр ажиллахгүй байна. Дахин оролдоно уу." }, { status: 502 });
  }
  const providerInvoiceId: string = (await piRes.json()).id;

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin).replace(/\/$/, "");
  const csRes = await wireFetch("/checkout/sessions", {
    method: "POST",
    headers: { "Idempotency-Key": `cs_${p.idemKey}` },
    body: JSON.stringify({
      payment_intent: providerInvoiceId,
      success_url: `${appUrl}/s/${p.slug}?pi=${encodeURIComponent(providerInvoiceId)}`,
    }),
  });
  const checkoutUrl: string | null = csRes.ok ? (await csRes.json()).url || null : null;
  if (!checkoutUrl) {
    await logError("Wire.mn checkout session failed:", `status ${csRes.status}`);
    return NextResponse.json({ error: "Төлбөрийн хуудас үүсгэж чадсангүй. Дахин оролдоно уу." }, { status: 502 });
  }
  return { providerInvoiceId, checkoutUrl };
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { action } = body;

    // 1. CREATE INVOICE (via Wire.mn / QPay)
    if ((action === "create_invoice" || action === "create_renewal") && isReadOnly()) return NextResponse.json(READ_ONLY, { status: 503 });

    if (action === "create_invoice") {
      if (isRateLimited(req, "invoice", 10, 10 * 60_000)) return NextResponse.json(TOO_MANY, { status: 429 });

      const { museumId, editToken } = body as { museumId?: string; editToken?: string };
      if (!museumId || typeof museumId !== "string") {
        return NextResponse.json({ error: "Нэхэмжлэх үүсгэх мэдээлэл дутуу байна." }, { status: 400 });
      }
      // Only the museum's owner may open an invoice for it (and learn its slug/tier).
      if (!(await verifyEditToken(museumId, editToken))) {
        return NextResponse.json({ error: "Музей олдсонгүй эсвэл засварлах код буруу байна." }, { status: 404 });
      }

      // Tier and slug come from the saved draft, never from the client request.
      const draft = await getMuseumById(museumId);
      if (!draft || !draft.slug) {
        return NextResponse.json({ error: "Музейг эхлээд хадгалж, холбоосоо сонгоно уу." }, { status: 400 });
      }
      const { tier, slug } = draft;
      const amountMnt = PRICES_MNT[tier];

      const checkout = await startCheckout(req, {
        amountMnt,
        description: `L'AMOUR Музей (${tier.toUpperCase()}) - ${slug}`,
        metadata: { museumId, slug, tier },
        slug,
        idemKey: `lamour_${museumId}_${Date.now()}`,
      });
      if (checkout instanceof NextResponse) return checkout;

      const { invoiceId } = await createQPayInvoiceRecord({ museumId, tier, providerInvoiceId: checkout.providerInvoiceId });

      return NextResponse.json({
        ok: true,
        invoiceId,
        providerInvoiceId: checkout.providerInvoiceId,
        checkoutUrl: checkout.checkoutUrl,
        amountMnt,
        tier,
        slug,
        qrText: checkout.checkoutUrl,
        isWire: Boolean(checkout.checkoutUrl),
        canSimulate: canSimulatePayments(),
      });
    }

    // 2. RENEW: another storage period for a museum that was published (open or already closed).
    // Anyone holding the gift link may pay for it; paying only ever extends the museum.
    if (action === "create_renewal") {
      if (isRateLimited(req, "invoice", 10, 10 * 60_000)) return NextResponse.json(TOO_MANY, { status: 429 });
      const slug = typeof body.slug === "string" ? body.slug : "";
      const status = slug ? await getPublishedStatus(slug) : null;
      if (!status) return NextResponse.json({ error: "Музей олдсонгүй." }, { status: 404 });
      const amountMnt = RENEW_PRICES_MNT[status.tier];

      const checkout = await startCheckout(req, {
        amountMnt,
        description: `L'AMOUR сунгалт (${status.tier.toUpperCase()}) - ${slug}`,
        metadata: { slug, tier: status.tier, kind: "renew" },
        slug,
        idemKey: `lamour_renew_${slug}_${Date.now()}`,
      });
      if (checkout instanceof NextResponse) return checkout;

      await createRenewalInvoiceRecord(slug, checkout.providerInvoiceId);
      return NextResponse.json({
        ok: true,
        providerInvoiceId: checkout.providerInvoiceId,
        checkoutUrl: checkout.checkoutUrl,
        qrText: checkout.checkoutUrl,
        amountMnt,
        canSimulate: canSimulatePayments(),
      });
    }

    // 3. CHECK PAYMENT STATUS (verified server-side with Wire.mn)
    if (action === "check_payment") {
      if (isRateLimited(req, "check-payment", 240, 10 * 60_000)) return NextResponse.json(TOO_MANY, { status: 429 });
      const { providerInvoiceId } = body;
      if (!providerInvoiceId || typeof providerInvoiceId !== "string") {
        return NextResponse.json({ error: "Нэхэмжлэхийн дугаар олдсонгүй." }, { status: 400 });
      }
      const result = await verifyWirePaymentAndPublish(providerInvoiceId);
      return NextResponse.json({ ok: true, ...result });
    }

    // 4. SIMULATE PAYMENT (development only)
    if (action === "simulate_paid") {
      if (!canSimulatePayments()) {
        return NextResponse.json({ error: "Тодорхойгүй үйлдэл." }, { status: 400 });
      }
      const { providerInvoiceId } = body;
      if (!providerInvoiceId || typeof providerInvoiceId !== "string") {
        return NextResponse.json({ error: "Нэхэмжлэхийн дугаар олдсонгүй." }, { status: 400 });
      }
      const result = await confirmQPayPaymentAndPublish({
        providerInvoiceId,
        providerPaymentId: `SIM_${providerInvoiceId}`,
      });
      return NextResponse.json({ ok: true, paid: true, ...result });
    }

    return NextResponse.json({ error: "Тодорхойгүй үйлдэл." }, { status: 400 });
  } catch (err: unknown) {
    await logError("QPay / Wire API error:", err);
    const message = err instanceof Error ? err.message : "Төлбөрийн алдаа гарлаа.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

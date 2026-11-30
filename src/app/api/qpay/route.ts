import { NextResponse } from "next/server";
import { PRICES_MNT } from "@/lib/schema";
import { createQPayInvoiceRecord, confirmQPayPaymentAndPublish, getMuseumById, verifyEditToken } from "@/lib/supabase";
import { canSimulatePayments, verifyWirePaymentAndPublish, wireFetch, wireKey } from "@/lib/wire";
import { isRateLimited, TOO_MANY } from "@/lib/rate-limit";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { action } = body;

    // 1. CREATE INVOICE (via Wire.mn / QPay)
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
      const canSimulate = canSimulatePayments();

      let providerInvoiceId: string;
      let checkoutUrl: string | null = null;

      if (wireKey()) {
        const idempotencyKey = `lamour_${museumId}_${Date.now()}`;
        const piRes = await wireFetch("/payment_intents", {
          method: "POST",
          headers: { "Idempotency-Key": idempotencyKey },
          body: JSON.stringify({
            amount: amountMnt,
            currency: "MNT",
            description: `L'AMOUR Музей (${tier.toUpperCase()}) - ${slug}`,
            metadata: { museumId, slug, tier },
          }),
        });
        if (!piRes.ok) {
          console.error("Wire.mn payment_intent failed:", piRes.status, await piRes.text());
          return NextResponse.json({ error: "Төлбөрийн систем түр ажиллахгүй байна. Дахин оролдоно уу." }, { status: 502 });
        }
        providerInvoiceId = (await piRes.json()).id;

        const appUrl = (process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin).replace(/\/$/, "");
        const csRes = await wireFetch("/checkout/sessions", {
          method: "POST",
          headers: { "Idempotency-Key": `cs_${idempotencyKey}` },
          body: JSON.stringify({
            payment_intent: providerInvoiceId,
            // The return page verifies this payment intent with Wire before showing the gift.
            success_url: `${appUrl}/s/${slug}?pi=${encodeURIComponent(providerInvoiceId)}`,
          }),
        });
        if (csRes.ok) checkoutUrl = (await csRes.json()).url || null;
        if (!checkoutUrl) {
          console.error("Wire.mn checkout session failed:", csRes.status);
          return NextResponse.json({ error: "Төлбөрийн хуудас үүсгэж чадсангүй. Дахин оролдоно уу." }, { status: 502 });
        }
      } else if (canSimulate) {
        providerInvoiceId = `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      } else {
        console.error("WIRE_API_KEY тохируулагдаагүй байна.");
        return NextResponse.json({ error: "Төлбөрийн систем тохируулагдаагүй байна." }, { status: 503 });
      }

      const { invoiceId } = await createQPayInvoiceRecord({ museumId, tier, providerInvoiceId });

      return NextResponse.json({
        ok: true,
        invoiceId,
        providerInvoiceId,
        checkoutUrl,
        amountMnt,
        tier,
        slug,
        qrText: checkoutUrl,
        isWire: Boolean(checkoutUrl),
        canSimulate,
      });
    }

    // 2. CHECK PAYMENT STATUS (verified server-side with Wire.mn)
    if (action === "check_payment") {
      if (isRateLimited(req, "check-payment", 240, 10 * 60_000)) return NextResponse.json(TOO_MANY, { status: 429 });
      const { providerInvoiceId } = body;
      if (!providerInvoiceId || typeof providerInvoiceId !== "string") {
        return NextResponse.json({ error: "Нэхэмжлэхийн дугаар олдсонгүй." }, { status: 400 });
      }
      const result = await verifyWirePaymentAndPublish(providerInvoiceId);
      return NextResponse.json({ ok: true, ...result });
    }

    // 3. SIMULATE PAYMENT (development only)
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
    console.error("QPay / Wire API error:", err);
    const message = err instanceof Error ? err.message : "Төлбөрийн алдаа гарлаа.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

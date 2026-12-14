import { NextResponse } from "next/server";
import { bodyErrorResponse, readBytes } from "@/lib/http";
import { PaymentRefusal } from "@/lib/supabase";
import { verifyWirePaymentAndPublish, wireSignatureValid } from "@/lib/wire";
import { logError } from "@/lib/ops";

/**
 * Wire.mn webhook (https://docs.wire.mn/docs/guides/webhooks). Register https://<domain>/api/webhooks/wire
 * in the Wire dashboard and put the endpoint secret (whsec_…) in WIRE_WEBHOOK_SECRET.
 *
 * Every delivery carries  WirePayment-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, t + "." + raw body)>.
 * Unsigned, wrongly signed or stale (more than 5 minutes) deliveries are refused with 400, which Wire does
 * not retry. Without a secret the endpoint is closed (503, which Wire retries until it is configured).
 *
 * Even a correctly signed event is only a hint: the payment is fetched from Wire with our secret key and
 * confirmed in one database transaction, so duplicated, replayed, delayed or out-of-order events change
 * nothing beyond the first confirmation.
 */
const PAYMENT_EVENTS = new Set(["payment_intent.succeeded", "payment_intent.payment_failed", "payment_intent.canceled"]);

export async function POST(req: Request) {
  const secret = process.env.WIRE_WEBHOOK_SECRET;
  if (!secret) {
    await logError("Wire webhook refused:", "WIRE_WEBHOOK_SECRET is not set");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 503 });
  }

  let raw: string;
  try {
    raw = (await readBytes(req, 64 * 1024)).toString("utf8"); // Wire events are a few KB
  } catch (err) {
    return bodyErrorResponse(err) ?? NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  if (!wireSignatureValid(req.headers.get("wirepayment-signature"), raw, secret)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  let event: { id?: unknown; type?: unknown; data?: { id?: unknown } };
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // endpoint.verification pings, refunds and anything else: acknowledged, nothing to do
  const id = event.data?.id;
  if (typeof event.type !== "string" || !PAYMENT_EVENTS.has(event.type) || typeof id !== "string" || !id.startsWith("pi_")) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  try {
    const result = await verifyWirePaymentAndPublish(id);
    return NextResponse.json({ ok: true, state: result.state });
  } catch (err) {
    await logError("Wire webhook error:", err);
    // Permanent business-rule refusals (wrong amount, cancelled invoice, etc.) should be acknowledged so Wire
    // does not retry them for hours; only transient DB/network errors return 500 to trigger Wire retries.
    if (err instanceof PaymentRefusal) {
      return NextResponse.json({ ok: true, refused: true });
    }
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}

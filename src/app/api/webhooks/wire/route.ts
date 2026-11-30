import { NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { verifyWirePaymentAndPublish } from "@/lib/wire";
import { logError } from "@/lib/ops";

/**
 * Wire.mn webhook: register https://<your-domain>/api/webhooks/wire?secret=<WIRE_WEBHOOK_SECRET>
 * in the Wire.mn dashboard.
 *
 * The body is never trusted on its own: we only take the payment intent id from it and
 * re-fetch that payment from Wire.mn with our secret key before publishing anything.
 */

function secretMatches(req: Request): boolean {
  const expected = process.env.WIRE_WEBHOOK_SECRET;
  if (!expected) return true; // Safe without it too: every payment is re-verified with Wire.mn.
  const given = new URL(req.url).searchParams.get("secret") || req.headers.get("x-webhook-secret") || "";
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

function paymentIntentIds(body: unknown): string[] {
  const b = (body ?? {}) as Record<string, any>;
  const obj = b.data?.object ?? b.data ?? b;
  const candidates = [obj?.id, obj?.payment_intent, obj?.payment_intent_id, b.payment_intent, b.id];
  return [...new Set(candidates.filter((v): v is string => typeof v === "string" && v.startsWith("pi_")))];
}

export async function POST(req: Request) {
  if (!secretMatches(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const ids = paymentIntentIds(body);
  if (ids.length === 0) return NextResponse.json({ ok: true, ignored: true });

  try {
    const results = [];
    for (const id of ids) results.push({ id, ...(await verifyWirePaymentAndPublish(id)) });
    return NextResponse.json({ ok: true, results });
  } catch (err) {
    await logError("Wire webhook error:", err);
    // 500 lets Wire.mn retry later (e.g. database briefly unavailable).
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}

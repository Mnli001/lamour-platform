import { confirmQPayPaymentAndPublish } from "./supabase";
import type { Tier } from "./schema";

const WIRE_BASE_URL = "https://api.wire.mn/v1";

export function wireKey(): string {
  return process.env.WIRE_API_KEY || "";
}

/** Dev-only "simulate paid" switch. Never on in production unless explicitly enabled. */
export function canSimulatePayments(): boolean {
  if (process.env.NODE_ENV !== "production") return true;
  return process.env.LAMOUR_ALLOW_SIMULATE === "1" && !wireKey().startsWith("sk_live");
}

export async function wireFetch(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${WIRE_BASE_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${wireKey()}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
    cache: "no-store",
  });
}

interface PaymentIntent {
  id: string;
  status: string;
  amount?: number;
  latest_charge?: string;
}

/**
 * The only place a payment is trusted: we ask Wire.mn ourselves with our secret key,
 * so a forged webhook body or client request can never publish an unpaid gift.
 */
export async function verifyWirePaymentAndPublish(
  paymentIntentId: string
): Promise<{ paid: false } | { paid: true; slug: string; museumId: string; tier: Tier }> {
  if (!wireKey() || !/^pi_[A-Za-z0-9_]+$/.test(paymentIntentId)) return { paid: false };

  const res = await wireFetch(`/payment_intents/${encodeURIComponent(paymentIntentId)}`);
  if (!res.ok) throw new Error(`Wire.mn payment_intent lookup failed (${res.status})`);
  const pi = (await res.json()) as PaymentIntent;
  if (pi.id !== paymentIntentId || pi.status !== "succeeded") return { paid: false };

  const result = await confirmQPayPaymentAndPublish({
    providerInvoiceId: pi.id,
    // Deterministic id keeps retries (poll + webhook + return page) idempotent.
    providerPaymentId: pi.latest_charge || `wire_${pi.id}`,
    paidAmountMnt: typeof pi.amount === "number" ? pi.amount : undefined,
  });
  return { paid: true, ...result };
}

import {
  attachProviderToAttempt,
  beginPaymentAttempt,
  cancelPaymentAttempt,
  confirmQPayPaymentAndPublish,
  PaymentRefusal,
} from "./supabase";
import type { Tier } from "./schema";

/* Wire.mn (https://docs.wire.mn): PaymentIntent + hosted checkout session, amounts in whole MNT,
   Idempotency-Key required on every POST and replayed for 48 h, intents expire unpaid after 1 h. */

const WIRE_BASE_URL = process.env.WIRE_BASE_URL || "https://api.wire.mn/v1";
const TIMEOUT_MS = Number(process.env.WIRE_TIMEOUT_MS) || 10_000;
const ATTEMPTS = 3;
/** A pending attempt younger than this is reused; Wire cancels unpaid intents after 60 minutes. */
const REUSE_MINUTES = 50;

export function wireKey(): string {
  return process.env.WIRE_API_KEY || "";
}

/** The development-only "simulate paid" switch. There is no way to turn it on in production. */
export function canSimulatePayments(): boolean {
  return process.env.NODE_ENV !== "production";
}

/** Wire said no, or could not be reached after the bounded retries. `status` 0 = network/timeout. */
export class WireError extends Error {
  constructor(public status: number, public code: string) {
    super(`Wire.mn ${status || "unreachable"}${code ? ` ${code}` : ""}`);
  }
}

// Worth retrying: the request may not have run, or may be replayed safely under the same key.
const RETRYABLE = new Set([0, 408, 409, 424, 429, 500, 502, 503, 504]);

/**
 * One Wire API call with a 10 s timeout and up to 3 tries, backing off 0.4 s, 0.8 s (+ jitter).
 * POSTs always carry an Idempotency-Key, so a retry can never create a second object.
 */
export async function wireRequest<T>(path: string, init: { method?: "GET" | "POST"; body?: unknown; idempotencyKey?: string } = {}): Promise<T> {
  const method = init.method ?? "GET";
  if (method === "POST" && !init.idempotencyKey) throw new Error("Wire POST without an Idempotency-Key");
  let last: WireError = new WireError(0, "");
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    if (attempt) await new Promise(r => setTimeout(r, 400 * 2 ** (attempt - 1) + Math.random() * 200));
    let res: Response;
    try {
      res = await fetch(`${WIRE_BASE_URL}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${wireKey()}`,
          "Content-Type": "application/json",
          ...(init.idempotencyKey ? { "Idempotency-Key": init.idempotencyKey } : {}),
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      last = new WireError(0, "network");
      continue;
    }
    if (res.ok) return (await res.json()) as T;
    const code = await res.json().then((j: { error?: { code?: string } }) => j?.error?.code ?? "", () => "");
    last = new WireError(res.status, code);
    // 409 is only a retry case while the first request with this key is still running
    if (!RETRYABLE.has(res.status) || (res.status === 409 && code !== "idempotency_in_flight")) throw last;
  }
  throw last;
}

interface PaymentIntent {
  id: string;
  status: "new" | "requires_payment_method" | "requires_action" | "requires_capture" | "processing" | "succeeded" | "canceled" | string;
  amount?: unknown;
  currency?: unknown;
  metadata?: Record<string, unknown> | null;
  latest_charge?: string;
}
const PAYABLE = new Set(["new", "requires_payment_method", "requires_action", "requires_capture", "processing"]);

/**
 * Local lifecycle, from Wire's status:
 *   pending   — new / requires_payment_method / requires_action / requires_capture / processing
 *   paid      — succeeded, verified (amount, currency, invoice) and confirmed in one DB transaction
 *   cancelled — canceled at Wire (by us or expired unpaid); a later purchase opens a new attempt
 */
export type PaymentState =
  | { paid: true; state: "paid"; slug: string; museumId: string; tier: Tier }
  | { paid: false; state: "pending" | "cancelled" };

/**
 * The only place a payment is trusted: we fetch it from Wire ourselves with our secret key, so a
 * forged webhook or client request can never publish anything. The amount must be present, whole
 * MNT and equal to the invoice; the currency must be MNT; the invoice it was opened for (metadata)
 * must be the invoice it is confirmed against. Repeats change nothing (see confirm_payment).
 */
export async function verifyWirePaymentAndPublish(paymentIntentId: string): Promise<PaymentState> {
  if (!wireKey() || !/^pi_[A-Za-z0-9_]+$/.test(paymentIntentId)) return { paid: false, state: "pending" };
  const pi = await wireRequest<PaymentIntent>(`/payment_intents/${encodeURIComponent(paymentIntentId)}`);
  if (pi.id !== paymentIntentId) throw new Error("Wire.mn returned a different payment intent");
  const invoiceId = typeof pi.metadata?.invoice_id === "string" ? pi.metadata.invoice_id : undefined;

  if (pi.status === "canceled") {
    await cancelPaymentAttempt({ providerInvoiceId: pi.id, invoiceId });
    return { paid: false, state: "cancelled" };
  }
  if (pi.status !== "succeeded") return { paid: false, state: "pending" };

  if (typeof pi.amount !== "number" || !Number.isInteger(pi.amount) || pi.amount <= 0) {
    throw new PaymentRefusal("Wire.mn-ээс ирсэн төлбөрийн дүн буруу байна.");
  }
  if (pi.currency !== "MNT") throw new PaymentRefusal("Wire.mn-ээс ирсэн валют буруу байна.");

  const result = await confirmQPayPaymentAndPublish({
    providerInvoiceId: pi.id,
    // Deterministic id keeps retries (poll + webhook + return page) idempotent.
    providerPaymentId: pi.latest_charge || `wire_${pi.id}`,
    paidAmountMnt: pi.amount,
    invoiceId,
  });
  return { paid: true, state: "paid", ...result };
}

/**
 * Opens (or reuses) the payment for one purchase and returns its checkout page.
 * The attempt row is written before Wire is called; its id is the Idempotency-Key and the
 * intent's metadata.invoice_id. Double clicks, retries, refreshes and lost responses therefore all
 * land on the same Wire payment; a new purchase is possible once it is paid, cancelled or 50 min old.
 */
export async function startPaymentAttempt(p: {
  museumId: string; tier: Tier; kind: "publish" | "renew"; amountMnt: number; slug: string; description: string; appUrl: string;
}): Promise<{ providerInvoiceId: string; checkoutUrl: string | null; alreadyPaid?: boolean }> {
  for (let round = 0; round < 2; round++) {
    const attempt = await beginPaymentAttempt({ museumId: p.museumId, tier: p.tier, kind: p.kind, amountMnt: p.amountMnt, reuseMinutes: REUSE_MINUTES });

    if (!wireKey()) {
      if (!canSimulatePayments()) throw new WireError(0, "not_configured");
      const providerInvoiceId = attempt.providerInvoiceId ?? `local_${attempt.id}`;
      if (!attempt.providerInvoiceId) await attachProviderToAttempt({ invoiceId: attempt.id, providerInvoiceId, checkoutUrl: null });
      return { providerInvoiceId, checkoutUrl: null };
    }

    // A reused attempt: ask for its current status (a replayed POST would return the original one).
    const pi = attempt.providerInvoiceId
      ? await wireRequest<PaymentIntent>(`/payment_intents/${encodeURIComponent(attempt.providerInvoiceId)}`)
      : await wireRequest<PaymentIntent>("/payment_intents", {
      method: "POST",
      idempotencyKey: `lamour-pi-${attempt.id}`,
      body: {
        amount: p.amountMnt,
        currency: "MNT",
        description: p.description.slice(0, 200),
        metadata: { app: "lamour", invoice_id: attempt.id, museum_id: p.museumId, tier: p.tier, kind: p.kind },
      },
    });
    if (pi.status === "succeeded") {
      const state = await verifyWirePaymentAndPublish(pi.id);
      if (state.paid) return { providerInvoiceId: pi.id, checkoutUrl: null, alreadyPaid: true };
    }
    if (!PAYABLE.has(pi.status)) {
      // expired or cancelled at Wire: close this attempt and open a fresh one
      await cancelPaymentAttempt({ providerInvoiceId: pi.id, invoiceId: attempt.id });
      continue;
    }

    let checkoutUrl = attempt.checkoutUrl;
    if (!checkoutUrl) {
      const session = await wireRequest<{ url?: string }>("/checkout/sessions", {
        method: "POST",
        idempotencyKey: `lamour-cs-${attempt.id}`,
        body: { payment_intent: pi.id, success_url: `${p.appUrl}/s/${p.slug}?pi=${encodeURIComponent(pi.id)}` },
      });
      if (!session.url?.startsWith("https://")) throw new WireError(502, "checkout_url_missing");
      checkoutUrl = session.url;
    }
    await attachProviderToAttempt({ invoiceId: attempt.id, providerInvoiceId: pi.id, checkoutUrl });
    return { providerInvoiceId: pi.id, checkoutUrl };
  }
  throw new WireError(502, "attempt_cancelled_twice");
}

export { wireSignatureValid } from "./wire-signature";

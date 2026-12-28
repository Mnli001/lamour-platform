/* Payments: attempts, provider ids, confirmation and publishing. */
import { randomUUID } from "node:crypto";
import type { MuseumData, Tier } from "../schema";
import { extendedUntil, STORAGE_DAYS } from "../site";
import { dbError, getSupabase } from "./core";
import { mutateStore, saveLocalStore } from "./json-store";

/**
 * The open payment attempt for this museum, tier and kind, or a new one. Concurrent calls for one
 * museum get the same attempt (row lock in Postgres, the store queue in JSON).
 */
export async function beginPaymentAttempt(p: { museumId: string; tier: Tier; kind: "publish" | "renew"; amountMnt: number; reuseMinutes: number; couponCode?: string | null }):
  Promise<{ id: string; providerInvoiceId: string | null; checkoutUrl: string | null; reused: boolean }> {
  const couponCode = p.couponCode ?? null;
  const sb = getSupabase();
  if (sb) {
    const rpcArgs: Record<string, unknown> = {
      p_museum_id: p.museumId, p_tier: p.tier, p_kind: p.kind, p_amount: p.amountMnt, p_reuse_minutes: p.reuseMinutes,
    };
    if (couponCode) rpcArgs.p_coupon_code = couponCode;
    const { data, error } = await sb.rpc("begin_payment_attempt", rpcArgs);
    if (error) {
      if (CONFIRM_ERRORS[error.message]) throw new PaymentRefusal(CONFIRM_ERRORS[error.message]);
      dbError(error);
    }
    const row = Array.isArray(data) ? data[0] : data;
    return { id: row.id, providerInvoiceId: row.provider_invoice_id ?? null, checkoutUrl: row.checkout_url ?? null, reused: row.reused };
  }
  return mutateStore(async store => {
    if (!store.museums[p.museumId]) throw new PaymentRefusal(CONFIRM_ERRORS.museum_not_found);
    const since = Date.now() - p.reuseMinutes * 60_000;
    const open = Object.values(store.invoices)
      .filter(i => i.museum_id === p.museumId && (i.kind ?? "publish") === p.kind && i.tier === p.tier && i.amount_mnt === p.amountMnt
        && (i.coupon_code ?? null) === couponCode
        && i.state === "pending" && Date.parse(i.created_at) > since)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (open) return { id: open.id, providerInvoiceId: open.provider_invoice_id ?? null, checkoutUrl: open.checkout_url ?? null, reused: true };
    if (couponCode) {
      const cpn = store.coupons?.[couponCode];
      if (!cpn) throw new PaymentRefusal(CONFIRM_ERRORS.coupon_not_found);
      if (cpn.disabled) throw new PaymentRefusal(CONFIRM_ERRORS.coupon_disabled);
      if (cpn.expires_at && Date.parse(cpn.expires_at) <= Date.now()) throw new PaymentRefusal(CONFIRM_ERRORS.coupon_expired);
      if (cpn.max_uses !== null) {
        const activePending = Object.values(store.invoices).filter(
          i => i.coupon_code === couponCode && i.state === "pending" && i.museum_id !== p.museumId && Date.parse(i.created_at) > since,
        ).length;
        if (cpn.used_count + activePending >= cpn.max_uses) throw new PaymentRefusal(CONFIRM_ERRORS.coupon_used);
      }
    }
    const id = randomUUID();
    store.invoices[id] = {
      id, museum_id: p.museumId, tier: p.tier, amount_mnt: p.amountMnt, state: "pending",
      ...(p.kind === "renew" ? { kind: "renew" as const } : {}),
      ...(couponCode ? { coupon_code: couponCode } : {}),
      created_at: new Date().toISOString(),
    };
    await saveLocalStore(store);
    return { id, providerInvoiceId: null, checkoutUrl: null, reused: false };
  });
}

/** The column is missing until migration 018 has run: a palace then simply comes with its room, as before. */
const noPackColumn = (e: { code?: string }) => e.code === "42703" || e.code === "PGRST204";

/** Writes down whether a 3D payment buys the palace for two or the one with the room of five. */
export async function setAttemptPack(invoiceId: string, five: boolean): Promise<void> {
  const sb = getSupabase();
  if (sb) {
    const { error } = await sb.from("qpay_invoices").update({ pack: five ? null : "two" }).eq("id", invoiceId).eq("state", "pending");
    if (error && !noPackColumn(error)) dbError(error);
    return;
  }
  await mutateStore(async store => {
    const inv = store.invoices[invoiceId];
    if (!inv || inv.state !== "pending") return;
    if (five) delete inv.pack;
    else inv.pack = "two";
    await saveLocalStore(store);
  });
}

/** Whether a room for five comes with this museum's palace: unless every payment that made it 3D was for two. */
export async function hasFriendsRoom(museumId: string): Promise<boolean> {
  const sb = getSupabase();
  let paid: { pack?: string | null }[];
  if (sb) {
    const { data, error } = await sb.from("qpay_invoices").select("pack").eq("museum_id", museumId).eq("tier", "3d").eq("kind", "publish").eq("state", "paid");
    if (error) {
      if (noPackColumn(error)) return true;
      dbError(error);
    }
    paid = data ?? [];
  } else {
    const { getLocalStore } = await import("./json-store");
    paid = Object.values((await getLocalStore()).invoices).filter(i => i.museum_id === museumId && i.tier === "3d" && i.kind !== "renew" && i.state === "paid");
  }
  return !paid.length || paid.some(i => i.pack !== "two");
}

/** Records what Wire returned for an attempt. Never moves an attempt to a different Wire payment. */
export async function attachProviderToAttempt(p: { invoiceId: string; providerInvoiceId: string; checkoutUrl: string | null }): Promise<void> {
  const sb = getSupabase();
  if (sb) {
    const { error } = await sb.from("qpay_invoices")
      .update({ provider_invoice_id: p.providerInvoiceId, checkout_url: p.checkoutUrl })
      .eq("id", p.invoiceId)
      .or(`provider_invoice_id.is.null,provider_invoice_id.eq.${p.providerInvoiceId}`);
    if (error) dbError(error);
    return;
  }
  await mutateStore(async store => {
    const inv = store.invoices[p.invoiceId];
    if (!inv || (inv.provider_invoice_id && inv.provider_invoice_id !== p.providerInvoiceId)) return;
    inv.provider_invoice_id = p.providerInvoiceId;
    inv.checkout_url = p.checkoutUrl;
    await saveLocalStore(store);
  });
}

/** Wire cancelled the payment (expired unpaid): close the attempt so the next purchase opens a new one. */
export async function cancelPaymentAttempt(p: { providerInvoiceId: string; invoiceId?: string }): Promise<void> {
  const sb = getSupabase();
  if (sb) {
    const q = sb.from("qpay_invoices").update({ state: "cancelled" }).eq("state", "pending");
    const { error } = p.invoiceId
      ? await q.eq("id", p.invoiceId).or(`provider_invoice_id.is.null,provider_invoice_id.eq.${p.providerInvoiceId}`)
      : await q.eq("provider_invoice_id", p.providerInvoiceId);
    if (error) dbError(error);
    return;
  }
  await mutateStore(async store => {
    const inv = (p.invoiceId && store.invoices[p.invoiceId]) || Object.values(store.invoices).find(i => i.provider_invoice_id === p.providerInvoiceId);
    if (!inv || inv.state !== "pending" || (inv.provider_invoice_id && inv.provider_invoice_id !== p.providerInvoiceId)) return;
    inv.state = "cancelled";
    await saveLocalStore(store);
  });
}

/** Fast DB-only check for an already-settled (paid or cancelled) payment attempt to avoid unnecessary Wire API calls. */
export async function getSettledPaymentAttempt(providerInvoiceId: string): Promise<
  | { state: "paid"; slug: string; museumId: string; tier: Tier }
  | { state: "cancelled" }
  | null
> {
  const sb = getSupabase();
  if (sb) {
    const { data: inv, error } = await sb
      .from("qpay_invoices")
      .select("id, museum_id, tier, kind, state")
      .eq("provider_invoice_id", providerInvoiceId)
      .maybeSingle();
    if (error) dbError(error);
    if (!inv || inv.state === "pending") return null;
    if (inv.state === "cancelled") return { state: "cancelled" };
    if (inv.state === "paid") {
      const q = sb.from("published_museums").select("slug");
      const { data: pub, error: pubErr } = inv.kind === "renew"
        ? await q.eq("museum_id", inv.museum_id).maybeSingle()
        : await q.eq("invoice_id", inv.id).maybeSingle();
      if (pubErr) dbError(pubErr);
      if (pub?.slug) return { state: "paid", slug: pub.slug, museumId: inv.museum_id, tier: inv.tier as Tier };
      // paid once, and the gift has become a palace since: that stands, this payment is not carried out again
      const now = await publishedNow(inv.museum_id);
      if (now) return { state: "paid", slug: now.slug, museumId: inv.museum_id, tier: now.tier };
    }
    return null;
  }
  const { getLocalStore } = await import("./json-store");
  const store = await getLocalStore();
  const inv = Object.values(store.invoices).find(i => i.provider_invoice_id === providerInvoiceId);
  if (!inv || inv.state === "pending") return null;
  if (inv.state === "cancelled") return { state: "cancelled" };
  if (inv.state === "paid") {
    const pub = inv.kind === "renew"
      ? Object.values(store.published).find(p => p.museum_id === inv.museum_id)
      : Object.values(store.published).find(p => p.invoice_id === inv.id);
    if (pub) return { state: "paid", slug: pub.slug, museumId: inv.museum_id, tier: pub.tier };
    const now = await publishedNow(inv.museum_id);
    if (now) return { state: "paid", slug: now.slug, museumId: inv.museum_id, tier: now.tier };
  }
  return null;
}

/** What the museum is now, whichever payment made it so. */
async function publishedNow(museumId: string): Promise<{ slug: string; tier: Tier; published_at: string; paid_until?: string | null } | null> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb.from("published_museums").select("slug, tier, published_at, paid_until").eq("museum_id", museumId).maybeSingle();
    if (error) dbError(error);
    return data as { slug: string; tier: Tier; published_at: string; paid_until?: string | null } | null;
  }
  const { getLocalStore } = await import("./json-store");
  return Object.values((await getLocalStore()).published).find(p => p.museum_id === museumId) ?? null;
}

/** An upgrade starts a new period; one already paid for longer than that is kept. */
const longerUntil = (before: { published_at: string; paid_until?: string | null } | null | undefined) =>
  before?.paid_until && Date.parse(before.paid_until) > Date.now() + STORAGE_DAYS * 86_400_000 ? before.paid_until : undefined;

function assertPublishable(params: { draft: MuseumData | undefined; slug: string | null | undefined }) {
  const { draft, slug } = params;
  if (!draft || !slug) throw new PaymentRefusal(CONFIRM_ERRORS.museum_not_ready);
}

/** A payment the rules refuse (wrong amount, other invoice...): its message is safe to show the customer. */
export class PaymentRefusal extends Error {}

/** Messages for the reasons confirm_payment() / begin_payment_attempt() refuse, same wording as the JSON path. */
const CONFIRM_ERRORS: Record<string, string> = {
  invoice_not_found: "Төлбөрийн нэхэмжлэх олдсонгүй.",
  invoice_cancelled: "Нэхэмжлэх цуцлагдсан байна.",
  museum_not_found: "Музей олдсонгүй.",
  museum_not_ready: "Музейн тохиргоо олдсонгүй.",
  amount_mismatch: "Төлсөн дүн багцын үнэтэй таарахгүй байна.",
  amount_missing: "Төлбөрийн дүн ирээгүй байна.",
  invoice_mismatch: "Төлбөр өөр нэхэмжлэхэд зориулагдсан байна.",
  tier_changed: "Төлбөр төлсний дараа багц өөрчлөгдсөн байна. Дэмжлэгтэй холбогдоорой.",
  slug_taken: "Энэ холбоос өмнө нь ашиглагдсан байна.",
  coupon_not_found: "Ийм хямдралын код олдсонгүй.",
  coupon_disabled: "Энэ хямдралын код идэвхгүй болсон байна.",
  coupon_expired: "Энэ хямдралын кодын хугацаа дууссан байна.",
  coupon_used: "Энэ хямдралын кодыг аль хэдийн ашигласан байна.",
};

export async function confirmQPayPaymentAndPublish(params: {
  providerInvoiceId: string;
  providerPaymentId: string;
  /** Amount reported by the payment provider; checked against the invoice. Required unless simulated (local_…). */
  paidAmountMnt?: number;
  /** The invoice the provider payment was opened for (Wire metadata.invoice_id). */
  invoiceId?: string;
}): Promise<{ slug: string; museumId: string; tier: Tier }> {
  const { providerInvoiceId, providerPaymentId, paidAmountMnt, invoiceId } = params;
  const now = new Date().toISOString();

  const sb = getSupabase();
  if (sb) {
    const { data: opened } = await sb.from("qpay_invoices").select("museum_id, kind, state").eq("provider_invoice_id", providerInvoiceId).maybeSingle();
    const keep = opened && opened.kind !== "renew" && opened.state === "pending" ? longerUntil(await publishedNow(opened.museum_id)) : undefined;
    // One transaction with row locks: see confirm_payment() in supabase/schema.sql.
    const { data, error } = await sb.rpc("confirm_payment", {
      p_provider_invoice_id: providerInvoiceId,
      p_provider_payment_id: providerPaymentId,
      p_paid_amount: paidAmountMnt ?? null,
      p_storage_days: STORAGE_DAYS,
      p_invoice_id: invoiceId ?? null,
    });
    if (error) throw CONFIRM_ERRORS[error.message] ? new PaymentRefusal(CONFIRM_ERRORS[error.message]) : new Error(error.message);
    const row = Array.isArray(data) ? data[0] : data;
    if (keep) {
      const { error: late } = await sb.from("published_museums").update({ paid_until: keep }).eq("museum_id", row.museum_id).is("paid_until", null);
      if (late) dbError(late);
    }
    return { slug: row.slug, museumId: row.museum_id, tier: row.tier };
  }

  // Local fallback
  return mutateStore(async store => {
    let inv = Object.values(store.invoices).find(i => i.provider_invoice_id === providerInvoiceId);
    // a Wire payment whose provider id was never saved: match it by the invoice it was opened for
    if (!inv && invoiceId && store.invoices[invoiceId] && !store.invoices[invoiceId].provider_invoice_id) {
      inv = store.invoices[invoiceId];
      inv.provider_invoice_id = providerInvoiceId;
    }
    if (!inv) throw new PaymentRefusal(CONFIRM_ERRORS.invoice_not_found);
    if (invoiceId && inv.id !== invoiceId) throw new PaymentRefusal(CONFIRM_ERRORS.invoice_mismatch);
    if (inv.state === "cancelled") throw new PaymentRefusal(CONFIRM_ERRORS.invoice_cancelled);
    if (paidAmountMnt === undefined && !providerInvoiceId.startsWith("local_")) throw new PaymentRefusal(CONFIRM_ERRORS.amount_missing);

    if (inv.kind === "renew") {
      const pub = Object.values(store.published).find(p => p.museum_id === inv.museum_id);
      if (!pub) throw new PaymentRefusal(CONFIRM_ERRORS.museum_not_found);
      // Extend once, on the pending -> paid step; later polls and webhooks for the same payment change nothing.
      if (inv.state !== "paid") {
        if (paidAmountMnt !== undefined && paidAmountMnt !== inv.amount_mnt) throw new PaymentRefusal(CONFIRM_ERRORS.amount_mismatch);
        inv.state = "paid";
        inv.provider_payment_id = providerPaymentId;
        inv.paid_at = now;
        pub.paid_until = extendedUntil(pub);
        if (inv.coupon_code && store.coupons?.[inv.coupon_code]) {
          store.coupons[inv.coupon_code].used_count += 1;
          store.coupons[inv.coupon_code].last_used_at = now;
          store.coupons[inv.coupon_code].last_museum_slug = pub.slug;
        }
        await saveLocalStore(store);
      }
      return { slug: pub.slug, museumId: inv.museum_id, tier: inv.tier };
    }

    if (inv.state === "paid") {
      const pub = Object.values(store.published).find(p => p.invoice_id === inv.id);
      if (pub) return { slug: pub.slug, museumId: inv.museum_id, tier: pub.tier };
      const later = Object.values(store.published).find(p => p.museum_id === inv.museum_id);
      if (later) return { slug: later.slug, museumId: inv.museum_id, tier: later.tier };
    }

    const mus = store.museums[inv.museum_id];
    if (paidAmountMnt !== undefined && paidAmountMnt !== inv.amount_mnt) throw new PaymentRefusal(CONFIRM_ERRORS.amount_mismatch);
    assertPublishable({ draft: mus?.draft, slug: mus?.slug });

    if (inv.state !== "paid") {
      inv.state = "paid";
      inv.provider_payment_id = providerPaymentId;
      inv.paid_at = now;
      if (inv.coupon_code && store.coupons?.[inv.coupon_code]) {
        store.coupons[inv.coupon_code].used_count += 1;
        store.coupons[inv.coupon_code].last_used_at = now;
        store.coupons[inv.coupon_code].last_museum_slug = mus.slug;
      }
    }

    const before = store.published[mus.slug];
    const until = longerUntil(before);
    // two payments were open and the cheaper one came last: the finer version stays ("1d" < "2d" < "3d")
    const tier = before && before.tier > inv.tier ? before.tier : inv.tier;
    store.published[mus.slug] = {
      slug: mus.slug,
      museum_id: mus.id,
      invoice_id: inv.id,
      tier,
      payment_state: "paid",
      // Always force the paid tier so a mid-checkout draft edit never strands a paid customer or grants a higher tier.
      config: { ...mus.draft, tier, giftMode: true, slug: mus.slug },
      published_at: now,
      ...(until ? { paid_until: until } : {}),
    };

    await saveLocalStore(store);
    return { slug: mus.slug, museumId: mus.id, tier };
  });
}

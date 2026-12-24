/* Coupon codes: batch random generation, custom codes, validation, and 100% free publish. */
import { randomInt, randomUUID } from "node:crypto";
import { PROMO, promoActive } from "../promo";
import type { Tier } from "../schema";
import { dbError, getSupabase } from "./core";
import { getLocalStore, mutateStore, saveLocalStore } from "./json-store";
import { PaymentRefusal } from "./payments";

export interface CouponRow {
  code: string;
  discount_percent: number;
  max_uses: number | null;
  used_count: number;
  expires_at: string | null;
  disabled: boolean;
  last_used_at: string | null;
  last_museum_slug: string | null;
  created_at: string;
}

export type CouponStatus = "active" | "used" | "expired" | "disabled";

const COUPON_RE = /^[A-Z0-9-]{3,32}$/;
// Unambiguous uppercase letters (no I, O) + digits at the end, e.g. HKMPR4829
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGITS = "0123456789";

export function normalizeCouponCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

export function isValidCouponFormat(code: string): boolean {
  return COUPON_RE.test(code) && /[A-Z0-9]/.test(code);
}

/** Generates a single uppercase code with random letters followed by trailing digits (e.g. HKMPR4829). */
export function generateRandomCouponCode(letterCount = 5, digitCount = 4): string {
  let out = "";
  for (let i = 0; i < letterCount; i++) out += LETTERS[randomInt(LETTERS.length)];
  for (let i = 0; i < digitCount; i++) out += DIGITS[randomInt(DIGITS.length)];
  return out;
}

export function calculateDiscountedMnt(baseMnt: number, discountPercent: number): number {
  if (discountPercent >= 100) return 0;
  if (discountPercent <= 0) return baseMnt;
  return Math.max(1, Math.round((baseMnt * (100 - discountPercent)) / 100));
}

export function couponStatus(c: Pick<CouponRow, "disabled" | "max_uses" | "used_count" | "expires_at">, nowMs = Date.now()): CouponStatus {
  if (c.disabled) return "disabled";
  if (c.max_uses !== null && c.used_count >= c.max_uses) return "used";
  if (c.expires_at && Date.parse(c.expires_at) <= nowMs) return "expired";
  return "active";
}

export class CouponError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const COUPON_ERRORS: Record<string, string> = {
  coupon_not_found: "Ийм хямдралын код олдсонгүй.",
  coupon_disabled: "Энэ хямдралын код идэвхгүй болсон байна.",
  coupon_expired: "Энэ хямдралын кодын хугацаа дууссан байна.",
  coupon_used: "Энэ хямдралын кодыг аль хэдийн ашигласан байна.",
  coupon_not_free: "Энэ код 100% хөнгөлөлт биш байна.",
  museum_not_ready: "Музейн тохиргоо олдсонгүй.",
  tier_changed: "Багц өөрчлөгдсөн байна. Хуудсаа шинэчлээд дахин оролдоорой.",
  slug_taken: "Энэ холбоос өмнө нь ашиглагдсан байна.",
};

function validateDiscount(discountPercent: number) {
  if (!Number.isInteger(discountPercent) || discountPercent < 1 || discountPercent > 100) {
    throw new CouponError("invalid_discount", "Хөнгөлөлтийн хувь 1-ээс 100 хүртэл бүхэл тоо байна.");
  }
}

function validateMaxUses(maxUses: number | null) {
  if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 100_000)) {
    throw new CouponError("invalid_max_uses", "Ашиглах тоо 1-ээс дээш бүхэл тоо байна.");
  }
}

function normalizeExpiresAt(expiresAt?: string | null): string | null {
  if (!expiresAt) return null;
  const trimmed = expiresAt.trim();
  if (!trimmed) return null;
  // Accept YYYY-MM-DD as end of that day in Ulaanbaatar (+08:00), or full ISO string
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T23:59:59+08:00` : trimmed;
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) throw new CouponError("invalid_expiry", "Дуусах огноо буруу байна.");
  return new Date(parsed).toISOString();
}

export async function listCoupons(limit = 500): Promise<CouponRow[]> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb
      .from("coupons")
      .select("code, discount_percent, max_uses, used_count, expires_at, disabled, last_used_at, last_museum_slug, created_at")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) dbError(error);
    return (data ?? []) as CouponRow[];
  }
  const store = await getLocalStore();
  return Object.values(store.coupons ?? {})
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit);
}

export async function createCustomCoupon(p: {
  code: string;
  discountPercent: number;
  maxUses?: number | null;
  expiresAt?: string | null;
}): Promise<CouponRow> {
  const code = normalizeCouponCode(p.code);
  if (!isValidCouponFormat(code)) {
    throw new CouponError("invalid_code", "Код нь 3–32 тэмдэгттэй том латин үсэг, тоо эсвэл зураас байна.");
  }
  validateDiscount(p.discountPercent);
  const maxUses = p.maxUses === undefined ? 1 : p.maxUses;
  validateMaxUses(maxUses);
  const expiresAt = normalizeExpiresAt(p.expiresAt);
  const now = new Date().toISOString();

  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb
      .from("coupons")
      .insert({
        code,
        discount_percent: p.discountPercent,
        max_uses: maxUses,
        expires_at: expiresAt,
      })
      .select("code, discount_percent, max_uses, used_count, expires_at, disabled, last_used_at, last_museum_slug, created_at")
      .single();
    if (error) {
      if (error.code === "23505") throw new CouponError("duplicate_code", `"${code}" код аль хэдийн үүссэн байна.`, 409);
      dbError(error);
    }
    return data as CouponRow;
  }

  return mutateStore(async store => {
    store.coupons ??= Object.create(null);
    if (store.coupons![code]) throw new CouponError("duplicate_code", `"${code}" код аль хэдийн үүссэн байна.`, 409);
    const row: CouponRow = {
      code,
      discount_percent: p.discountPercent,
      max_uses: maxUses,
      used_count: 0,
      expires_at: expiresAt,
      disabled: false,
      last_used_at: null,
      last_museum_slug: null,
      created_at: now,
    };
    store.coupons![code] = row;
    await saveLocalStore(store);
    return row;
  });
}

export async function createBatchCoupons(p: {
  discountPercent: number;
  count: number;
  maxUses?: number | null;
  expiresAt?: string | null;
}): Promise<CouponRow[]> {
  validateDiscount(p.discountPercent);
  if (!Number.isInteger(p.count) || p.count < 1 || p.count > 100) {
    throw new CouponError("invalid_count", "Нэг дор 1-ээс 100 ширхэг код үүсгэх боломжтой.");
  }
  const maxUses = p.maxUses === undefined ? 1 : p.maxUses;
  validateMaxUses(maxUses);
  const expiresAt = normalizeExpiresAt(p.expiresAt);
  const now = new Date().toISOString();

  const sb = getSupabase();
  if (sb) {
    // Generate unique codes in memory; retry any rare collision against DB
    const created: CouponRow[] = [];
    for (let attempt = 0; attempt < 5 && created.length < p.count; attempt++) {
      const needed = p.count - created.length;
      const batch = new Set<string>();
      while (batch.size < needed) batch.add(generateRandomCouponCode());
      const rows = [...batch].map(code => ({
        code,
        discount_percent: p.discountPercent,
        max_uses: maxUses,
        expires_at: expiresAt,
      }));
      const { data, error } = await sb
        .from("coupons")
        .upsert(rows, { onConflict: "code", ignoreDuplicates: true })
        .select("code, discount_percent, max_uses, used_count, expires_at, disabled, last_used_at, last_museum_slug, created_at");
      if (error) dbError(error);
      if (data) created.push(...(data as CouponRow[]));
    }
    return created;
  }

  return mutateStore(async store => {
    store.coupons ??= Object.create(null);
    const created: CouponRow[] = [];
    let guard = 0;
    while (created.length < p.count && guard < p.count * 10) {
      guard++;
      const code = generateRandomCouponCode();
      if (store.coupons![code]) continue;
      const row: CouponRow = {
        code,
        discount_percent: p.discountPercent,
        max_uses: maxUses,
        used_count: 0,
        expires_at: expiresAt,
        disabled: false,
        last_used_at: null,
        last_museum_slug: null,
        created_at: now,
      };
      store.coupons![code] = row;
      created.push(row);
    }
    await saveLocalStore(store);
    return created;
  });
}

export async function setCouponDisabled(codeRaw: string, disabled: boolean): Promise<CouponRow | null> {
  const code = normalizeCouponCode(codeRaw);
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb
      .from("coupons")
      .update({ disabled })
      .eq("code", code)
      .select("code, discount_percent, max_uses, used_count, expires_at, disabled, last_used_at, last_museum_slug, created_at")
      .maybeSingle();
    if (error) dbError(error);
    return (data as CouponRow | null) ?? null;
  }
  return mutateStore(async store => {
    const row = store.coupons?.[code];
    if (!row) return null;
    row.disabled = disabled;
    await saveLocalStore(store);
    return { ...row };
  });
}

export async function deleteCoupon(codeRaw: string): Promise<boolean> {
  const code = normalizeCouponCode(codeRaw);
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb.from("coupons").delete().eq("code", code).select("code");
    if (error) dbError(error);
    return Boolean(data && data.length > 0);
  }
  return mutateStore(async store => {
    if (!store.coupons?.[code]) return false;
    delete store.coupons[code];
    await saveLocalStore(store);
    return true;
  });
}

/** The coupon of the running sale, made when nobody has made it yet, so the pages never show a price the server refuses. */
async function saleCoupon(code: string): Promise<CouponRow | null> {
  if (code !== PROMO.code || !promoActive()) return null;
  try {
    return await createCustomCoupon({ code, discountPercent: PROMO.percent, maxUses: null, expiresAt: new Date(PROMO.endsAt).toISOString() });
  } catch (err) {
    // two customers at the same moment: the other one has just made it
    if (err instanceof CouponError && err.code === "duplicate_code") return (await listCoupons()).find((c) => c.code === code) ?? null;
    throw err;
  }
}

export async function validateCoupon(codeRaw: string): Promise<
  | { valid: true; coupon: CouponRow }
  | { valid: false; reason: string; error: string }
> {
  const code = normalizeCouponCode(codeRaw);
  if (!isValidCouponFormat(code)) {
    return { valid: false, reason: "coupon_not_found", error: COUPON_ERRORS.coupon_not_found };
  }

  let row: CouponRow | null = null;
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb
      .from("coupons")
      .select("code, discount_percent, max_uses, used_count, expires_at, disabled, last_used_at, last_museum_slug, created_at")
      .eq("code", code)
      .maybeSingle();
    if (error) dbError(error);
    row = (data as CouponRow | null) ?? null;
  } else {
    const store = await getLocalStore();
    row = store.coupons?.[code] ?? null;
  }
  row ??= await saleCoupon(code);

  if (!row) return { valid: false, reason: "coupon_not_found", error: COUPON_ERRORS.coupon_not_found };
  const status = couponStatus(row);
  if (status === "disabled") return { valid: false, reason: "coupon_disabled", error: COUPON_ERRORS.coupon_disabled };
  if (status === "used") return { valid: false, reason: "coupon_used", error: COUPON_ERRORS.coupon_used };
  if (status === "expired") return { valid: false, reason: "coupon_expired", error: COUPON_ERRORS.coupon_expired };
  return { valid: true, coupon: row };
}

/** Atomically redeems a 100% free coupon and publishes the museum without calling Wire/QPay. */
export async function publishWithFreeCoupon(p: {
  museumId: string;
  tier: Tier;
  couponCode: string;
}): Promise<{ slug: string; museumId: string; tier: Tier }> {
  const code = normalizeCouponCode(p.couponCode);
  const now = new Date().toISOString();

  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb.rpc("redeem_free_coupon", {
      p_museum_id: p.museumId,
      p_tier: p.tier,
      p_coupon_code: code,
    });
    if (error) {
      if (COUPON_ERRORS[error.message]) throw new PaymentRefusal(COUPON_ERRORS[error.message]);
      throw new Error(error.message);
    }
    const row = Array.isArray(data) ? data[0] : data;
    return { slug: row.slug, museumId: row.museum_id, tier: row.tier };
  }

  return mutateStore(async store => {
    const mus = store.museums[p.museumId];
    if (!mus || !mus.draft || !mus.slug) throw new PaymentRefusal(COUPON_ERRORS.museum_not_ready);
    if (mus.draft.tier !== p.tier) throw new PaymentRefusal(COUPON_ERRORS.tier_changed);

    const cpn = store.coupons?.[code];
    if (!cpn) throw new PaymentRefusal(COUPON_ERRORS.coupon_not_found);
    if (cpn.disabled) throw new PaymentRefusal(COUPON_ERRORS.coupon_disabled);
    if (cpn.discount_percent !== 100) throw new PaymentRefusal(COUPON_ERRORS.coupon_not_free);
    if (cpn.expires_at && Date.parse(cpn.expires_at) <= Date.now()) throw new PaymentRefusal(COUPON_ERRORS.coupon_expired);
    if (cpn.max_uses !== null && cpn.used_count >= cpn.max_uses) throw new PaymentRefusal(COUPON_ERRORS.coupon_used);

    const existingPub = store.published[mus.slug];
    if (existingPub && existingPub.museum_id !== mus.id) throw new PaymentRefusal(COUPON_ERRORS.slug_taken);

    const invId = randomUUID();
    store.invoices[invId] = {
      id: invId,
      museum_id: mus.id,
      provider_invoice_id: `coupon_${invId}`,
      provider_payment_id: `coupon_${invId}`,
      tier: p.tier,
      amount_mnt: 0,
      state: "paid",
      coupon_code: cpn.code,
      paid_at: now,
      created_at: now,
    };

    store.published[mus.slug] = {
      slug: mus.slug,
      museum_id: mus.id,
      invoice_id: invId,
      tier: p.tier,
      payment_state: "paid",
      config: { ...mus.draft, giftMode: true, slug: mus.slug },
      published_at: now,
    };

    cpn.used_count += 1;
    cpn.last_used_at = now;
    cpn.last_museum_slug = mus.slug;

    await saveLocalStore(store);
    return { slug: mus.slug, museumId: mus.id, tier: p.tier };
  });
}

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash, timingSafeEqual } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { MuseumData, Tier } from "./schema";
import { isMuseumData, PRICES_MNT } from "./schema";
import { closesAt, extendedUntil, isClosed, RENEW_PRICES_MNT, STORAGE_DAYS } from "./site";
import { DATA_DIR, dailyBackup } from "./ops";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
// Server writes need the service role; the anon key is blocked by RLS and would fail silently.
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

let clientInstance: SupabaseClient | null = null;

/**
 * The Supabase client, or null when the app runs on the local JSON store.
 * Production never falls back to JSON by accident: it needs Supabase, or LAMOUR_STORAGE=json set on purpose.
 */
export function getSupabase(): SupabaseClient | null {
  if (supabaseUrl && !supabaseKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY тохируулагдаагүй байна.");
  }
  if (!supabaseUrl || !supabaseKey) {
    if (process.env.NODE_ENV === "production" && process.env.LAMOUR_STORAGE !== "json") {
      throw new Error("Өгөгдлийн сан тохируулагдаагүй: Supabase-ийн хувьсагчдыг эсвэл LAMOUR_STORAGE=json тохируулна уу.");
    }
    return null;
  }
  if (!clientInstance) {
    clientInstance = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false },
    });
  }
  return clientInstance;
}

/**
 * LAMOUR_READ_ONLY=1 during a storage cutover: new drafts, uploads and invoices wait, while payments
 * already started can still be confirmed, so the final copy of the data misses nothing.
 */
export const READ_ONLY = { error: "Сайтад засвар хийгдэж байна. Хэдэн минутын дараа дахин оролдоно уу." };
export function isReadOnly(): boolean {
  return process.env.LAMOUR_READ_ONLY === "1";
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token.trim()).digest("hex");
}

/** Thrown when a gift link is already taken; routes answer 409. */
export class SlugTakenError extends Error {
  constructor() {
    super("Энэ холбоос өмнө нь ашиглагдсан байна. Өөр нэр сонгоно уу.");
  }
}

const CONTRACT_KEYS = ["v", "id", "tier", "slug", "him", "her", "start", "letter", "creatorRole", "giftMode", "look", "frames", "sculpt"] as const;
/** Only the contract's keys reach the database, which rejects anything else. */
function contractOnly(d: MuseumData): MuseumData {
  return Object.fromEntries(CONTRACT_KEYS.map(k => [k, d[k]])) as unknown as MuseumData;
}

function dbError(error: { message: string; code?: string } | null): never {
  if (error?.code === "23505" && /museums_slug_key|published_museums_pkey/.test(error.message)) throw new SlugTakenError();
  throw new Error(error?.message || "Өгөгдлийн сангийн алдаа.");
}

/* --------------------------------------------------------------------------
   Local JSON store (development, and production until the Supabase cutover)
-------------------------------------------------------------------------- */
interface LocalStore {
  museums: Record<string, {
    id: string;
    slug: string;
    draft: MuseumData;
    edit_token_hash: string;
    recovery_phone?: string;
    recovery_email?: string;
    created_at: string;
    updated_at: string;
  }>;
  invoices: Record<string, {
    id: string;
    museum_id: string;
    provider_invoice_id: string;
    provider_payment_id?: string;
    tier: Tier;
    amount_mnt: number;
    state: "pending" | "paid" | "cancelled";
    /** "renew" buys another storage period for an already published museum. */
    kind?: "renew";
    paid_at?: string;
    created_at: string;
  }>;
  published: Record<string, {
    slug: string;
    museum_id: string;
    invoice_id: string;
    tier: Tier;
    payment_state: "paid";
    config: MuseumData;
    published_at: string;
    /** Set by renewals; the museum stays open until then. */
    paid_until?: string;
  }>;
}

// LAMOUR_DATA_DIR points at a persistent volume in production (e.g. Railway volume at /data).
const LOCAL_STORE_DIR = DATA_DIR;
const LOCAL_STORE_FILE = path.join(LOCAL_STORE_DIR, "db.json");

async function getLocalStore(): Promise<LocalStore> {
  let raw: string;
  try {
    raw = await fs.readFile(LOCAL_STORE_FILE, "utf-8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return { museums: {}, invoices: {}, published: {} };
    throw err;
  }
  // A damaged file must stop the request: treating it as empty would let the next save erase every museum.
  return JSON.parse(raw);
}

async function saveLocalStore(store: LocalStore): Promise<void> {
  await fs.mkdir(LOCAL_STORE_DIR, { recursive: true });
  // Write a temp file and rename it over the original, so a crash mid-write never leaves half a file.
  const tmp = `${LOCAL_STORE_FILE}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(store, null, 2), "utf-8");
  // Windows refuses to replace a file another request is reading at that instant; Linux never does.
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.rename(tmp, LOCAL_STORE_FILE);
      break;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (attempt >= 8 || (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES")) throw err;
      await new Promise(r => setTimeout(r, 15 * (attempt + 1)));
    }
  }
  await dailyBackup(LOCAL_STORE_FILE);
}

/**
 * Read-modify-write of the JSON store, one at a time. Without this, two requests that overlap
 * both read the old file and the second save silently drops the first one's change.
 * shortcut: in-process queue, correct for the single Railway instance; Supabase replaces it at scale.
 */
let storeQueue: Promise<unknown> = Promise.resolve();
function mutateStore<T>(fn: (store: LocalStore) => Promise<T> | T): Promise<T> {
  const run = storeQueue.then(async () => {
    const store = await getLocalStore();
    return fn(store);
  });
  storeQueue = run.catch(() => undefined);
  return run;
}

/* --------------------------------------------------------------------------
   Database Abstraction Methods
-------------------------------------------------------------------------- */

export async function checkSlugAvailable(slug: string, currentMuseumId?: string): Promise<boolean> {
  if (!slug) return false;
  const sb = getSupabase();
  if (sb) {
    const { data: pub, error: pubErr } = await sb.from("published_museums").select("museum_id").eq("slug", slug).maybeSingle();
    if (pubErr) dbError(pubErr);
    if (pub && pub.museum_id !== currentMuseumId) return false;
    const { data: drafts, error } = await sb.from("museums").select("id").eq("slug", slug);
    if (error) dbError(error);
    return !drafts || drafts.every(d => d.id === currentMuseumId);
  }

  // Local fallback
  const store = await getLocalStore();
  if (store.published[slug] && store.published[slug].museum_id !== currentMuseumId) return false;
  for (const m of Object.values(store.museums)) {
    if (m.slug === slug && m.id !== currentMuseumId) return false;
  }
  return true;
}

export async function saveMuseumDraft(params: {
  draft: MuseumData;
  editToken: string;
  recoveryPhone?: string;
  recoveryEmail?: string;
}): Promise<{ id: string; slug: string }> {
  const { draft, editToken, recoveryPhone, recoveryEmail } = params;
  const tokenHash = hashToken(editToken);
  const now = new Date().toISOString();

  const sb = getSupabase();
  if (sb) {
    // Recovery contacts are only written when given, so a later save without them keeps the old ones.
    const { error } = await sb.from("museums").upsert({
      id: draft.id,
      slug: draft.slug || null,
      draft: contractOnly(draft),
      edit_token_hash: tokenHash,
      ...(recoveryPhone ? { recovery_phone: recoveryPhone } : {}),
      ...(recoveryEmail ? { recovery_email: recoveryEmail } : {}),
      updated_at: now,
    }, { onConflict: "id" });
    if (error) dbError(error);
    return { id: draft.id, slug: draft.slug };
  }

  // Local fallback
  return mutateStore(async store => {
    // checked again under the lock: the route's earlier check can race with another save
    if (draft.slug && (Object.values(store.museums).some(m => m.slug === draft.slug && m.id !== draft.id)
      || (store.published[draft.slug] && store.published[draft.slug].museum_id !== draft.id))) throw new SlugTakenError();
    const existing = store.museums[draft.id];
    store.museums[draft.id] = {
      id: draft.id,
      slug: draft.slug,
      draft,
      edit_token_hash: tokenHash,
      recovery_phone: recoveryPhone || existing?.recovery_phone,
      recovery_email: recoveryEmail || existing?.recovery_email,
      created_at: existing ? existing.created_at : now,
      updated_at: now,
    };
    await saveLocalStore(store);
    return { id: draft.id, slug: draft.slug };
  });
}

/** undefined = museum does not exist yet. */
export async function getMuseumTokenHash(id: string): Promise<string | undefined> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb.from("museums").select("edit_token_hash").eq("id", id).maybeSingle();
    if (error) dbError(error);
    return data?.edit_token_hash ?? undefined;
  }
  const store = await getLocalStore();
  return store.museums[id]?.edit_token_hash;
}

export async function getMuseumById(id: string): Promise<MuseumData | null> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb.from("museums").select("draft").eq("id", id).maybeSingle();
    if (error) dbError(error);
    return data && isMuseumData(data.draft) ? data.draft : null;
  }

  const store = await getLocalStore();
  return store.museums[id]?.draft ?? null;
}

async function getPublishedRow(slug: string): Promise<{ config: MuseumData; published_at: string; paid_until?: string } | null> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb.from("published_museums").select("config, published_at, paid_until").eq("slug", slug).maybeSingle();
    if (error) dbError(error);
    if (!data || !isMuseumData(data.config)) return null;
    return { config: data.config, published_at: data.published_at, paid_until: data.paid_until ?? undefined };
  }

  const store = await getLocalStore();
  const row = store.published[slug];
  return row ? { config: row.config, published_at: row.published_at, paid_until: row.paid_until } : null;
}

/** A published museum that is still within its storage period; closed ones read as missing. */
export async function getPublishedMuseumBySlug(slug: string): Promise<MuseumData | null> {
  const row = await getPublishedRow(slug);
  return row && !isClosed(row) ? row.config : null;
}

/**
 * false only when the file belongs to museums that have all closed. Files no museum mentions yet
 * (just uploaded, draft not saved) stay readable so the studio preview keeps working.
 */
export async function isMediaOpen(fileUrl: string): Promise<boolean> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb.rpc("media_is_open", { p_url: fileUrl, p_storage_days: STORAGE_DAYS });
    if (error) dbError(error);
    return data !== false;
  }
  // shortcut: scans the whole JSON store per request; fine for hundreds of museums, Supabase indexes it.
  const store = await getLocalStore();
  const closed = new Set(Object.values(store.published).filter(p => isClosed(p)).map(p => p.museum_id));
  let usedByClosed = false;
  for (const m of Object.values(store.museums)) {
    if (!JSON.stringify(m.draft).includes(fileUrl)) continue;
    if (!closed.has(m.id)) return true;
    usedByClosed = true;
  }
  return !usedByClosed;
}

/** A museum that was ever published, open or closed: when it closes and which tier it is. */
export async function getPublishedStatus(slug: string): Promise<{ tier: Tier; names: string; closesAt: string; closed: boolean; daysLeft: number } | null> {
  const row = await getPublishedRow(slug);
  if (!row) return null;
  const end = closesAt(row).getTime();
  return { tier: row.config.tier, names: `${row.config.him} & ${row.config.her}`, closesAt: new Date(end).toISOString(), closed: isClosed(row), daysLeft: Math.max(0, Math.ceil((end - Date.now()) / 86_400_000)) };
}

/** Opens a renewal invoice for an already published museum. Price comes from the published tier only. */
export async function createRenewalInvoiceRecord(slug: string, providerInvoiceId: string): Promise<{ amountMnt: number }> {
  const sb = getSupabase();
  if (sb) {
    const { data: pub, error } = await sb.from("published_museums").select("museum_id, tier").eq("slug", slug).maybeSingle();
    if (error) dbError(error);
    if (!pub) throw new Error("Музей олдсонгүй.");
    const amountMnt = RENEW_PRICES_MNT[pub.tier as Tier];
    const { error: insErr } = await sb.from("qpay_invoices").insert({
      museum_id: pub.museum_id, provider_invoice_id: providerInvoiceId, tier: pub.tier, kind: "renew", amount_mnt: amountMnt, state: "pending",
    });
    if (insErr) dbError(insErr);
    return { amountMnt };
  }
  return mutateStore(async store => {
    const pub = store.published[slug];
    if (!pub) throw new Error("Музей олдсонгүй.");
    const amountMnt = RENEW_PRICES_MNT[pub.tier];
    const id = `inv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    store.invoices[id] = {
      id,
      museum_id: pub.museum_id,
      provider_invoice_id: providerInvoiceId,
      tier: pub.tier,
      amount_mnt: amountMnt,
      state: "pending",
      kind: "renew",
      created_at: new Date().toISOString(),
    };
    await saveLocalStore(store);
    return { amountMnt };
  });
}

export interface AdminSnapshot {
  drafts: number;
  published: { slug: string; tier: Tier; publishedAt: string; closesAt: string; closed: boolean; renewals: number }[];
  paidCount: number;
  revenueMnt: number;
  stuck: { slug: string; tier: Tier; createdAt: string; kind: string }[];
}

type InvoiceRow = { museum_id: string; tier: Tier; amount_mnt: number; state: string; kind?: string | null; created_at: string };
type PublishedRow = { slug: string; museum_id: string; tier: Tier; published_at: string; paid_until?: string | null };

/** Same numbers from either store. */
function summarize(museums: { id: string; slug: string | null }[], invoices: InvoiceRow[], published: PublishedRow[]): AdminSnapshot {
  const paid = invoices.filter(i => i.state === "paid");
  const slugOf = (museumId: string) => museums.find(m => m.id === museumId)?.slug || museumId;
  const rows = published
    .map(p => {
      const period = { published_at: p.published_at, paid_until: p.paid_until ?? undefined };
      return {
        slug: p.slug,
        tier: p.tier,
        publishedAt: p.published_at,
        closesAt: closesAt(period).toISOString(),
        closed: isClosed(period),
        renewals: paid.filter(i => i.kind === "renew" && i.museum_id === p.museum_id).length,
      };
    })
    .sort((a, b) => a.closesAt.localeCompare(b.closesAt));
  const publishedIds = new Set(published.map(p => p.museum_id));
  // Pending for over 15 minutes: either abandoned, or paid at Wire and never confirmed here.
  const stuck = invoices
    .filter(i => i.state === "pending" && Date.now() - Date.parse(i.created_at) > 15 * 60_000)
    .map(i => ({ slug: slugOf(i.museum_id), tier: i.tier, createdAt: i.created_at, kind: i.kind || "publish" }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 50);
  return {
    drafts: museums.filter(m => !publishedIds.has(m.id)).length,
    published: rows,
    paidCount: paid.length,
    revenueMnt: paid.reduce((sum, i) => sum + i.amount_mnt, 0),
    stuck,
  };
}

/** Everything the admin page shows. Throws when the store cannot be read (the health check relies on that). */
export async function getAdminSnapshot(): Promise<AdminSnapshot> {
  const sb = getSupabase();
  if (sb) {
    // shortcut: loads every row; fine for thousands of museums, move to SQL aggregates beyond that.
    const [m, i, p] = await Promise.all([
      sb.from("museums").select("id, slug"),
      sb.from("qpay_invoices").select("museum_id, tier, amount_mnt, state, kind, created_at"),
      sb.from("published_museums").select("slug, museum_id, tier, published_at, paid_until"),
    ]);
    for (const r of [m, i, p]) if (r.error) dbError(r.error);
    return summarize(m.data ?? [], (i.data ?? []) as InvoiceRow[], (p.data ?? []) as PublishedRow[]);
  }
  const store = await getLocalStore();
  return summarize(Object.values(store.museums), Object.values(store.invoices), Object.values(store.published));
}

export function localStoreFile(): string {
  return LOCAL_STORE_FILE;
}

export async function createQPayInvoiceRecord(params: {
  museumId: string;
  tier: Tier;
  providerInvoiceId: string;
}): Promise<{ invoiceId: string; amountMnt: number }> {
  const { museumId, tier, providerInvoiceId } = params;
  const amountMnt = PRICES_MNT[tier];
  const now = new Date().toISOString();

  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb.from("qpay_invoices").insert({
      museum_id: museumId,
      tier,
      kind: "publish",
      amount_mnt: amountMnt,
      provider_invoice_id: providerInvoiceId,
      state: "pending",
      created_at: now,
    }).select("id").single();
    if (error || !data) dbError(error);
    return { invoiceId: data.id, amountMnt };
  }

  return mutateStore(async store => {
    const invoiceId = `inv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    store.invoices[invoiceId] = {
      id: invoiceId,
      museum_id: museumId,
      provider_invoice_id: providerInvoiceId,
      tier,
      amount_mnt: amountMnt,
      state: "pending",
      created_at: now,
    };
    await saveLocalStore(store);
    return { invoiceId, amountMnt };
  });
}

function assertPublishable(params: { invTier: Tier; draft: MuseumData | undefined; slug: string | null | undefined; paidAmountMnt?: number }) {
  const { invTier, draft, slug, paidAmountMnt } = params;
  if (paidAmountMnt !== undefined && paidAmountMnt !== PRICES_MNT[invTier]) {
    throw new Error("Төлсөн дүн багцын үнэтэй таарахгүй байна.");
  }
  if (!draft || !slug) throw new Error("Музейн тохиргоо олдсонгүй.");
  if (draft.tier !== invTier) {
    throw new Error("Төлбөр төлсний дараа багц өөрчлөгдсөн байна. Дэмжлэгтэй холбогдоно уу.");
  }
}

/** Messages for the reasons confirm_payment() refuses, same wording as the JSON path. */
const CONFIRM_ERRORS: Record<string, string> = {
  invoice_not_found: "Төлбөрийн нэхэмжлэх олдсонгүй.",
  invoice_cancelled: "Нэхэмжлэх цуцлагдсан байна.",
  museum_not_found: "Музей олдсонгүй.",
  museum_not_ready: "Музейн тохиргоо олдсонгүй.",
  amount_mismatch: "Төлсөн дүн багцын үнэтэй таарахгүй байна.",
  tier_changed: "Төлбөр төлсний дараа багц өөрчлөгдсөн байна. Дэмжлэгтэй холбогдоно уу.",
  slug_taken: "Энэ холбоос өмнө нь ашиглагдсан байна.",
};

export async function confirmQPayPaymentAndPublish(params: {
  providerInvoiceId: string;
  providerPaymentId: string;
  /** Amount reported by the payment provider; checked against the invoice. */
  paidAmountMnt?: number;
}): Promise<{ slug: string; museumId: string; tier: Tier }> {
  const { providerInvoiceId, providerPaymentId, paidAmountMnt } = params;
  const now = new Date().toISOString();

  const sb = getSupabase();
  if (sb) {
    // One transaction with row locks: see confirm_payment() in supabase/schema.sql.
    const { data, error } = await sb.rpc("confirm_payment", {
      p_provider_invoice_id: providerInvoiceId,
      p_provider_payment_id: providerPaymentId,
      p_paid_amount: paidAmountMnt ?? null,
      p_storage_days: STORAGE_DAYS,
    });
    if (error) throw new Error(CONFIRM_ERRORS[error.message] || error.message);
    const row = Array.isArray(data) ? data[0] : data;
    return { slug: row.slug, museumId: row.museum_id, tier: row.tier };
  }

  // Local fallback
  return mutateStore(async store => {
    const inv = Object.values(store.invoices).find(i => i.provider_invoice_id === providerInvoiceId);
    if (!inv) throw new Error("Төлбөрийн нэхэмжлэх олдсонгүй.");
    if (inv.state === "cancelled") throw new Error("Нэхэмжлэх цуцлагдсан байна.");

    if (inv.kind === "renew") {
      const pub = Object.values(store.published).find(p => p.museum_id === inv.museum_id);
      if (!pub) throw new Error("Музей олдсонгүй.");
      // Extend once, on the pending -> paid step; later polls and webhooks for the same payment change nothing.
      if (inv.state !== "paid") {
        if (paidAmountMnt !== undefined && paidAmountMnt !== RENEW_PRICES_MNT[inv.tier]) {
          throw new Error("Төлсөн дүн сунгалтын үнэтэй таарахгүй байна.");
        }
        inv.state = "paid";
        inv.provider_payment_id = providerPaymentId;
        inv.paid_at = now;
        pub.paid_until = extendedUntil(pub);
        await saveLocalStore(store);
      }
      return { slug: pub.slug, museumId: inv.museum_id, tier: inv.tier };
    }

    if (inv.state === "paid") {
      const pub = Object.values(store.published).find(p => p.invoice_id === inv.id);
      if (pub) return { slug: pub.slug, museumId: inv.museum_id, tier: inv.tier };
    }

    const mus = store.museums[inv.museum_id];
    assertPublishable({ invTier: inv.tier, draft: mus?.draft, slug: mus?.slug, paidAmountMnt });

    if (inv.state !== "paid") {
      inv.state = "paid";
      inv.provider_payment_id = providerPaymentId;
      inv.paid_at = now;
    }

    store.published[mus.slug] = {
      slug: mus.slug,
      museum_id: mus.id,
      invoice_id: inv.id,
      tier: inv.tier,
      payment_state: "paid",
      config: { ...mus.draft, giftMode: true, slug: mus.slug },
      published_at: now,
    };

    await saveLocalStore(store);
    return { slug: mus.slug, museumId: mus.id, tier: inv.tier };
  });
}

/* --------------------------------------------------------------------------
   Ownership + editing after publication
-------------------------------------------------------------------------- */

/** true only when the museum exists and `token` is its edit token. */
export async function verifyEditToken(museumId: string, token: unknown): Promise<boolean> {
  if (typeof token !== "string" || !token.trim()) return false;
  const stored = await getMuseumTokenHash(museumId);
  if (!stored) return false;
  const given = Buffer.from(hashToken(token));
  const want = Buffer.from(stored);
  return given.length === want.length && timingSafeEqual(given, want);
}

export async function getPublishedInfo(museumId: string): Promise<{ slug: string; tier: Tier } | null> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb.from("published_museums").select("slug, tier").eq("museum_id", museumId).maybeSingle();
    if (error) dbError(error);
    return data ? { slug: data.slug, tier: data.tier } : null;
  }
  const store = await getLocalStore();
  const pub = Object.values(store.published).find(p => p.museum_id === museumId);
  return pub ? { slug: pub.slug, tier: pub.tier } : null;
}

/** Push an owner's saved edits to the live gift. Caller has checked slug and tier are unchanged. */
export async function updatePublishedConfig(draft: MuseumData): Promise<void> {
  const config: MuseumData = { ...draft, giftMode: true };
  const sb = getSupabase();
  if (sb) {
    const { error } = await sb.from("published_museums").update({ config: contractOnly(config) }).eq("museum_id", draft.id);
    if (error) dbError(error);
    return;
  }
  await mutateStore(async store => {
    const pub = store.published[draft.slug];
    if (pub && pub.museum_id === draft.id) {
      pub.config = config;
      await saveLocalStore(store);
    }
  });
}

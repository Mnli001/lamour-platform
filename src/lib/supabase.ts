import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { MuseumData, Tier } from "./schema";
import { isMuseumData, PRICES_MNT } from "./schema";
import { closesAt, extendedUntil, isClosed, RENEW_PRICES_MNT, STORAGE_DAYS } from "./site";
import { DATA_DIR, dailyBackup, logError } from "./ops";
import { mediaNamesIn } from "./media-guard";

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
    /** absent while the attempt is being opened at Wire */
    provider_invoice_id?: string;
    provider_payment_id?: string;
    checkout_url?: string | null;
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
  /** Phase 3: every stored file, its museum and size (absent in stores written before it). */
  media?: Record<string, MediaRow>;
  /** Phase 4: admin sessions by token hash. */
  adminSessions?: Record<string, { created_at: string; expires_at: string; revoked_at?: string | null }>;
}

// LAMOUR_DATA_DIR points at a persistent volume in production (e.g. Railway volume at /data).
const LOCAL_STORE_DIR = DATA_DIR;
const LOCAL_STORE_FILE = path.join(LOCAL_STORE_DIR, "db.json");

async function getLocalStore(): Promise<LocalStore> {
  let raw: string;
  try {
    raw = await fs.readFile(LOCAL_STORE_FILE, "utf-8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return { museums: Object.create(null), invoices: Object.create(null), published: Object.create(null) };
    throw err;
  }
  // A damaged file must stop the request: treating it as empty would let the next save erase every museum.
  const store = JSON.parse(raw) as LocalStore;
  // Maps keyed by customer-chosen ids and links have no prototype, so a key like "constructor" or
  // "__proto__" is just a missing entry, never a built-in property.
  const bare = <T,>(o: Record<string, T> | undefined) => Object.assign(Object.create(null) as Record<string, T>, o || {});
  store.museums = bare(store.museums);
  store.invoices = bare(store.invoices);
  store.published = bare(store.published);
  if (store.media) store.media = bare(store.media);
  if (store.adminSessions) store.adminSessions = bare(store.adminSessions);
  return store;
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

/** Days an unpaid draft keeps its gift link without being saved again; then another museum may take it. */
export const SLUG_HOLD_DAYS = 3;
const holdCutoff = () => new Date(Date.now() - SLUG_HOLD_DAYS * 86_400_000).toISOString();

export async function checkSlugAvailable(slug: string, currentMuseumId?: string): Promise<boolean> {
  if (!slug) return false;
  const sb = getSupabase();
  if (sb) {
    const { data: pub, error: pubErr } = await sb.from("published_museums").select("museum_id").eq("slug", slug).maybeSingle();
    if (pubErr) dbError(pubErr);
    if (pub && pub.museum_id !== currentMuseumId) return false;
    // a published museum holds its link for good (checked above); an unpaid draft only while recent
    const { data: drafts, error } = await sb.from("museums").select("id, updated_at").eq("slug", slug);
    if (error) dbError(error);
    return !drafts || drafts.every(d => d.id === currentMuseumId || d.updated_at < holdCutoff());
  }

  // Local fallback
  const store = await getLocalStore();
  if (store.published[slug] && store.published[slug].museum_id !== currentMuseumId) return false;
  const publishedIds = new Set(Object.values(store.published).map(p => p.museum_id));
  for (const m of Object.values(store.museums)) {
    if (m.slug === slug && m.id !== currentMuseumId && (publishedIds.has(m.id) || m.updated_at >= holdCutoff())) return false;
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
    if (draft.slug) {
      const { error: relErr } = await sb.rpc("release_stale_slug", { p_slug: draft.slug, p_museum_id: draft.id, p_hold_days: SLUG_HOLD_DAYS });
      // without migration 006 a stale hold simply stays (the unique link still protects everyone)
      if (relErr) await logError("Stale link release unavailable:", relErr.message);
    }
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
    if (draft.slug) {
      if (store.published[draft.slug] && store.published[draft.slug].museum_id !== draft.id) throw new SlugTakenError();
      const publishedIds = new Set(Object.values(store.published).map(p => p.museum_id));
      for (const m of Object.values(store.museums)) {
        if (m.slug !== draft.slug || m.id === draft.id) continue;
        if (publishedIds.has(m.id) || m.updated_at >= holdCutoff()) throw new SlugTakenError();
        m.slug = ""; m.draft = { ...m.draft, slug: "" }; // a stale unpaid draft gives the link up
      }
    }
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
export async function getPublishedStatus(slug: string): Promise<{ museumId: string; tier: Tier; names: string; closesAt: string; closed: boolean; daysLeft: number } | null> {
  const row = await getPublishedRow(slug);
  if (!row) return null;
  const end = closesAt(row).getTime();
  return { museumId: row.config.id, tier: row.config.tier, names: `${row.config.him} & ${row.config.her}`, closesAt: new Date(end).toISOString(), closed: isClosed(row), daysLeft: Math.max(0, Math.ceil((end - Date.now()) / 86_400_000)) };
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

/**
 * The open payment attempt for this museum, tier and kind, or a new one. Concurrent calls for one
 * museum get the same attempt (row lock in Postgres, the store queue in JSON).
 */
export async function beginPaymentAttempt(p: { museumId: string; tier: Tier; kind: "publish" | "renew"; amountMnt: number; reuseMinutes: number }):
  Promise<{ id: string; providerInvoiceId: string | null; checkoutUrl: string | null; reused: boolean }> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb.rpc("begin_payment_attempt", {
      p_museum_id: p.museumId, p_tier: p.tier, p_kind: p.kind, p_amount: p.amountMnt, p_reuse_minutes: p.reuseMinutes,
    });
    if (error) dbError(error);
    const row = Array.isArray(data) ? data[0] : data;
    return { id: row.id, providerInvoiceId: row.provider_invoice_id ?? null, checkoutUrl: row.checkout_url ?? null, reused: row.reused };
  }
  return mutateStore(async store => {
    if (!store.museums[p.museumId]) throw new PaymentRefusal(CONFIRM_ERRORS.museum_not_found);
    const since = Date.now() - p.reuseMinutes * 60_000;
    const open = Object.values(store.invoices)
      .filter(i => i.museum_id === p.museumId && (i.kind ?? "publish") === p.kind && i.tier === p.tier && i.amount_mnt === p.amountMnt
        && i.state === "pending" && Date.parse(i.created_at) > since)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (open) return { id: open.id, providerInvoiceId: open.provider_invoice_id ?? null, checkoutUrl: open.checkout_url ?? null, reused: true };
    const id = randomUUID();
    store.invoices[id] = {
      id, museum_id: p.museumId, tier: p.tier, amount_mnt: p.amountMnt, state: "pending",
      ...(p.kind === "renew" ? { kind: "renew" as const } : {}), created_at: new Date().toISOString(),
    };
    await saveLocalStore(store);
    return { id, providerInvoiceId: null, checkoutUrl: null, reused: false };
  });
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

function assertPublishable(params: { invTier: Tier; draft: MuseumData | undefined; slug: string | null | undefined }) {
  const { invTier, draft, slug } = params;
  if (!draft || !slug) throw new PaymentRefusal(CONFIRM_ERRORS.museum_not_ready);
  if (draft.tier !== invTier) {
    throw new PaymentRefusal("Төлбөр төлсний дараа багц өөрчлөгдсөн байна. Дэмжлэгтэй холбогдоно уу.");
  }
}

/** A payment the rules refuse (wrong amount, other invoice...): its message is safe to show the customer. */
export class PaymentRefusal extends Error {}

/** Messages for the reasons confirm_payment() refuses, same wording as the JSON path. */
const CONFIRM_ERRORS: Record<string, string> = {
  invoice_not_found: "Төлбөрийн нэхэмжлэх олдсонгүй.",
  invoice_cancelled: "Нэхэмжлэх цуцлагдсан байна.",
  museum_not_found: "Музей олдсонгүй.",
  museum_not_ready: "Музейн тохиргоо олдсонгүй.",
  amount_mismatch: "Төлсөн дүн багцын үнэтэй таарахгүй байна.",
  amount_missing: "Төлбөрийн дүн ирээгүй байна.",
  invoice_mismatch: "Төлбөр өөр нэхэмжлэхэд зориулагдсан байна.",
  tier_changed: "Төлбөр төлсний дараа багц өөрчлөгдсөн байна. Дэмжлэгтэй холбогдоно уу.",
  slug_taken: "Энэ холбоос өмнө нь ашиглагдсан байна.",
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
        await saveLocalStore(store);
      }
      return { slug: pub.slug, museumId: inv.museum_id, tier: inv.tier };
    }

    if (inv.state === "paid") {
      const pub = Object.values(store.published).find(p => p.invoice_id === inv.id);
      if (pub) return { slug: pub.slug, museumId: inv.museum_id, tier: inv.tier };
    }

    const mus = store.museums[inv.museum_id];
    if (paidAmountMnt !== undefined && paidAmountMnt !== inv.amount_mnt) throw new PaymentRefusal(CONFIRM_ERRORS.amount_mismatch);
    assertPublishable({ invTier: inv.tier, draft: mus?.draft, slug: mus?.slug });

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

/* --------------------------------------------------------------------------
   Media records (Phase 3): who owns each file, quotas, cleanup
-------------------------------------------------------------------------- */
export interface MediaRow {
  name: string;
  museum_id: string;
  owner_token_hash: string;
  mime: string;
  bytes: number;
  sha256: string;
  created_at: string;
  deleted_at?: string | null;
}
export type MediaInfo = Pick<MediaRow, "mime" | "bytes" | "sha256">;

/** Per museum: 12 frames plus re-uploads. Files replaced in the studio count until cleanup sets them aside. */
export const MEDIA_MAX_FILES = 60;
export const MEDIA_MAX_BYTES = 400 * 1024 * 1024;

/** Records an upload within the museum's quota, atomically. */
export async function reserveMedia(row: Omit<MediaRow, "created_at" | "deleted_at">): Promise<"ok" | "quota" | "not_owner"> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb.rpc("reserve_media", {
      p_name: row.name, p_museum_id: row.museum_id, p_token_hash: row.owner_token_hash, p_mime: row.mime,
      p_bytes: row.bytes, p_sha256: row.sha256, p_max_files: MEDIA_MAX_FILES, p_max_bytes: MEDIA_MAX_BYTES,
    });
    if (error) {
      if (/not_owner/.test(error.message)) return "not_owner";
      dbError(error);
    }
    return data === true ? "ok" : "quota";
  }
  return mutateStore(async store => {
    const museum = store.museums[row.museum_id];
    if (museum && museum.edit_token_hash !== row.owner_token_hash) return "not_owner";
    const live = Object.values(store.media || {}).filter(m => m.museum_id === row.museum_id && !m.deleted_at);
    if (live.length + 1 > MEDIA_MAX_FILES || live.reduce((n, m) => n + m.bytes, 0) + row.bytes > MEDIA_MAX_BYTES) return "quota";
    (store.media ||= Object.create(null) as Record<string, MediaRow>)[row.name] = { ...row, created_at: new Date().toISOString(), deleted_at: null };
    await saveLocalStore(store);
    return "ok";
  });
}

/** Removes the record of an upload that could not be stored. */
export async function releaseMedia(name: string): Promise<void> {
  const sb = getSupabase();
  if (sb) {
    const { error } = await sb.from("media").delete().eq("name", name);
    if (error) dbError(error);
    return;
  }
  await mutateStore(async store => {
    if (!store.media?.[name]) return;
    delete store.media[name];
    await saveLocalStore(store);
  });
}

export async function getMediaRow(name: string): Promise<MediaRow | null> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb.from("media").select("*").eq("name", name).maybeSingle();
    if (error) dbError(error);
    return data ? { ...data, bytes: Number(data.bytes) } : null;
  }
  return (await getLocalStore()).media?.[name] ?? null;
}

/** A published museum past its storage period. Drafts and open museums are not closed. */
export async function isMuseumClosed(museumId: string): Promise<boolean> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb.from("published_museums").select("published_at, paid_until").eq("museum_id", museumId).maybeSingle();
    if (error) dbError(error);
    return Boolean(data) && isClosed({ published_at: data!.published_at, paid_until: data!.paid_until ?? undefined });
  }
  const row = Object.values((await getLocalStore()).published).find(p => p.museum_id === museumId);
  return Boolean(row) && isClosed(row!);
}

/**
 * Before a draft is saved: every file it points at must belong to this museum and this edit token.
 * Returns the names that belong to someone else (the save is refused). Files uploaded before Phase 3
 * have no record yet; `adopt` describes them from the volume and they are recorded for this museum.
 * Files set aside by cleanup are taken back into use.
 */
export async function claimMedia(museumId: string, tokenHash: string, names: string[], adopt: (name: string) => Promise<MediaInfo | null>): Promise<string[]> {
  if (!names.length) return [];
  const mine = (r: MediaRow) => r.museum_id === museumId && r.owner_token_hash === tokenHash;
  const sb = getSupabase();
  if (sb) {
    const read = async () => {
      const { data, error } = await sb.from("media").select("*").in("name", names);
      if (error) dbError(error);
      return new Map((data as MediaRow[]).map(r => [r.name, r]));
    };
    let rows = await read();
    const missing = names.filter(n => !rows.has(n));
    if (missing.length) {
      const adopted = [];
      for (const name of missing) {
        const info = await adopt(name);
        if (info) adopted.push({ name, museum_id: museumId, owner_token_hash: tokenHash, ...info });
      }
      if (adopted.length) {
        // first claim wins; a parallel claim by another museum shows up in the re-read
        const { error } = await sb.from("media").upsert(adopted, { onConflict: "name", ignoreDuplicates: true });
        if (error) dbError(error);
        rows = await read();
      }
    }
    const foreign = [...rows.values()].filter(r => !mine(r)).map(r => r.name);
    const restore = [...rows.values()].filter(r => mine(r) && r.deleted_at).map(r => r.name);
    if (!foreign.length && restore.length) {
      const { error } = await sb.from("media").update({ deleted_at: null }).in("name", restore);
      if (error) dbError(error);
    }
    return foreign;
  }
  const infos = new Map<string, MediaInfo | null>();
  const known = (await getLocalStore()).media || {};
  for (const n of names) if (!known[n]) infos.set(n, await adopt(n));
  return mutateStore(async store => {
    const media = (store.media ||= Object.create(null) as Record<string, MediaRow>);
    let changed = false;
    for (const [name, info] of infos) {
      if (info && !media[name]) {
        media[name] = { name, museum_id: museumId, owner_token_hash: tokenHash, ...info, created_at: new Date().toISOString(), deleted_at: null };
        changed = true;
      }
    }
    const foreign = names.filter(n => media[n] && !mine(media[n]));
    if (!foreign.length) {
      for (const n of names) if (media[n]?.deleted_at) { media[n].deleted_at = null; changed = true; }
    }
    if (changed) await saveLocalStore(store);
    return foreign;
  });
}

/** Days an unreferenced upload is kept (a draft still being edited), then days it waits aside before removal. */
export const MEDIA_GRACE_DAYS = 7;
export const MEDIA_PURGE_DAYS = 30;

export interface MediaCleanupPlan {
  setAside: string[];
  restore: string[];
  purge: { name: string; bytes: number }[];
  referenced: number;
  total: number;
}

/**
 * What cleanup would do now. A file named by any museum, draft or published, open or closed, is never
 * touched (a closed museum can be renewed). Others are set aside after the grace period and removed
 * only after a further wait, so a draft that comes back in time gets its files back.
 */
export async function planMediaCleanup(now = Date.now()): Promise<MediaCleanupPlan> {
  const referenced = new Set<string>();
  let rows: MediaRow[];
  const sb = getSupabase();
  if (sb) {
    // shortcut: reads every draft; fine for tens of thousands of museums, move to SQL (jsonb) beyond that.
    const [m, p, r] = await Promise.all([
      sb.from("museums").select("draft"),
      sb.from("published_museums").select("config"),
      sb.from("media").select("name, bytes, created_at, deleted_at"),
    ]);
    for (const x of [m, p, r]) if (x.error) dbError(x.error);
    for (const row of m.data ?? []) mediaNamesIn(row.draft).forEach(n => referenced.add(n));
    for (const row of p.data ?? []) mediaNamesIn(row.config).forEach(n => referenced.add(n));
    rows = (r.data ?? []).map(x => ({ ...x, bytes: Number(x.bytes) })) as MediaRow[];
  } else {
    const store = await getLocalStore();
    for (const m of Object.values(store.museums)) mediaNamesIn(m.draft).forEach(n => referenced.add(n));
    for (const p of Object.values(store.published)) mediaNamesIn(p.config).forEach(n => referenced.add(n));
    rows = Object.values(store.media || {});
  }
  const age = (iso: string) => (now - Date.parse(iso)) / 86_400_000;
  return {
    setAside: rows.filter(r => !r.deleted_at && !referenced.has(r.name) && age(r.created_at) > MEDIA_GRACE_DAYS).map(r => r.name),
    restore: rows.filter(r => r.deleted_at && referenced.has(r.name)).map(r => r.name),
    purge: rows.filter(r => r.deleted_at && !referenced.has(r.name) && age(r.deleted_at) > MEDIA_PURGE_DAYS).map(r => ({ name: r.name, bytes: r.bytes })),
    referenced: referenced.size,
    total: rows.length,
  };
}

/** Applies a plan made a moment ago. Removal re-checks references first, so a file saved meanwhile stays. */
export async function applyMediaCleanup(plan: MediaCleanupPlan, removeObject: (name: string) => Promise<void>, now = Date.now()): Promise<{ removed: string[] }> {
  const sb = getSupabase();
  const setDeleted = async (names: string[], value: string | null) => {
    if (!names.length) return;
    if (sb) {
      const { error } = await sb.from("media").update({ deleted_at: value }).in("name", names);
      if (error) dbError(error);
      return;
    }
    await mutateStore(async store => {
      for (const n of names) if (store.media?.[n]) store.media[n].deleted_at = value;
      await saveLocalStore(store);
    });
  };
  await setDeleted(plan.setAside, new Date(now).toISOString());
  await setDeleted(plan.restore, null);
  const stillGone = new Set((await planMediaCleanup(now)).purge.map(p => p.name));
  const removed: string[] = [];
  for (const { name } of plan.purge) {
    if (!stillGone.has(name)) continue;
    await removeObject(name);
    if (sb) {
      const { error } = await sb.from("media").delete().eq("name", name).not("deleted_at", "is", null);
      if (error) dbError(error);
    } else {
      await mutateStore(async store => {
        if (store.media?.[name]?.deleted_at) delete store.media[name];
        await saveLocalStore(store);
      });
    }
    removed.push(name);
  }
  return { removed };
}

/* --------------------------------------------------------------------------
   Admin sessions (Phase 4): random token in the cookie, its hash here
-------------------------------------------------------------------------- */
export async function createAdminSession(idHash: string, expiresAt: Date): Promise<void> {
  const sb = getSupabase();
  if (sb) {
    const { error } = await sb.from("admin_sessions").insert({ id_hash: idHash, expires_at: expiresAt.toISOString() });
    if (error) dbError(error);
    return;
  }
  await mutateStore(async store => {
    const now = Date.now();
    const sessions = (store.adminSessions ||= Object.create(null) as NonNullable<LocalStore["adminSessions"]>);
    for (const [k, v] of Object.entries(sessions)) if (Date.parse(v.expires_at) < now) delete sessions[k];
    sessions[idHash] = { created_at: new Date(now).toISOString(), expires_at: expiresAt.toISOString(), revoked_at: null };
    await saveLocalStore(store);
  });
}

/** true for a session that exists, has not expired and was not revoked. */
export async function adminSessionValid(idHash: string): Promise<boolean> {
  const sb = getSupabase();
  let row: { expires_at: string; revoked_at?: string | null } | null | undefined;
  if (sb) {
    const { data, error } = await sb.from("admin_sessions").select("expires_at, revoked_at").eq("id_hash", idHash).maybeSingle();
    if (error) dbError(error);
    row = data;
  } else {
    row = (await getLocalStore()).adminSessions?.[idHash];
  }
  return Boolean(row) && !row!.revoked_at && Date.parse(row!.expires_at) > Date.now();
}

/** Revokes one session, or every session when `idHash` is omitted. */
export async function revokeAdminSessions(idHash?: string): Promise<void> {
  const at = new Date().toISOString();
  const sb = getSupabase();
  if (sb) {
    let q = sb.from("admin_sessions").update({ revoked_at: at }).is("revoked_at", null);
    if (idHash) q = q.eq("id_hash", idHash);
    const { error } = await q;
    if (error) dbError(error);
    return;
  }
  await mutateStore(async store => {
    for (const [k, v] of Object.entries(store.adminSessions || {})) if ((!idHash || k === idHash) && !v.revoked_at) v.revoked_at = at;
    await saveLocalStore(store);
  });
}

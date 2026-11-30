import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash, timingSafeEqual } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { MuseumData, Tier } from "./schema";
import { isMuseumData, PRICES_MNT } from "./schema";
import { closesAt, extendedUntil, isClosed, RENEW_PRICES_MNT } from "./site";
import { DATA_DIR, dailyBackup } from "./ops";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
// Server writes need the service role; the anon key is blocked by RLS and would fail silently.
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

let clientInstance: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  if (supabaseUrl && !supabaseKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY тохируулагдаагүй байна.");
  }
  if (!supabaseUrl || !supabaseKey) {
    if (process.env.NODE_ENV === "production") {
      console.warn("Supabase тохируулаагүй: өгөгдөл .lamour-data/db.json-д хадгалагдаж байна (redeploy үед устна).");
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

export function hashToken(token: string): string {
  return createHash("sha256").update(token.trim()).digest("hex");
}

/* --------------------------------------------------------------------------
   Local Dev Fallback Store (stored in .lamour-data/ for zero-config dev)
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
  await fs.rename(tmp, LOCAL_STORE_FILE);
  await dailyBackup(LOCAL_STORE_FILE);
}

/* --------------------------------------------------------------------------
   Database Abstraction Methods
-------------------------------------------------------------------------- */

export async function checkSlugAvailable(slug: string, currentMuseumId?: string): Promise<boolean> {
  if (!slug) return false;
  const sb = getSupabase();
  if (sb) {
    // Check in published_museums
    const { data: pub } = await sb.from("published_museums").select("museum_id").eq("slug", slug).maybeSingle();
    if (pub && pub.museum_id !== currentMuseumId) return false;

    // Check in drafts
    const query = sb.from("museums").select("id, slug").eq("slug", slug);
    const { data: drafts } = await query;
    if (!drafts || drafts.length === 0) return true;
    if (currentMuseumId && drafts.every(d => d.id === currentMuseumId)) return true;
    return false;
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
    const { error } = await sb.from("museums").upsert({
      id: draft.id,
      slug: draft.slug || null,
      draft,
      edit_token_hash: tokenHash,
      recovery_phone: recoveryPhone || null,
      recovery_email: recoveryEmail || null,
      updated_at: now,
    }, { onConflict: "id" });

    if (error) throw new Error(error.message);
    return { id: draft.id, slug: draft.slug };
  }

  // Local fallback
  const store = await getLocalStore();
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
}

/** undefined = museum does not exist yet. */
export async function getMuseumTokenHash(id: string): Promise<string | undefined> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb.from("museums").select("edit_token_hash").eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    return data?.edit_token_hash ?? undefined;
  }
  const store = await getLocalStore();
  return store.museums[id]?.edit_token_hash;
}

export async function getMuseumById(id: string): Promise<MuseumData | null> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb.from("museums").select("draft").eq("id", id).maybeSingle();
    if (error || !data) return null;
    return isMuseumData(data.draft) ? data.draft : null;
  }

  const store = await getLocalStore();
  return store.museums[id]?.draft ?? null;
}

async function getPublishedRow(slug: string): Promise<{ config: MuseumData; published_at: string; paid_until?: string } | null> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb.from("published_museums").select("config, published_at").eq("slug", slug).maybeSingle();
    if (error || !data || !isMuseumData(data.config)) return null;
    return { config: data.config, published_at: data.published_at };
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
  // shortcut: Supabase is not wired in production; add a config->>'frames' lookup before switching to it.
  if (getSupabase()) return true;
  // shortcut: scans the whole JSON store per request; fine for hundreds of museums, index it beyond that.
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
  // shortcut: renewals are only stored in the local JSON store that production runs on; add a kind column before Supabase.
  if (getSupabase()) throw new Error("Сунгалт энэ санд хараахан ажиллахгүй байна.");
  const store = await getLocalStore();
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
}

export interface AdminSnapshot {
  drafts: number;
  published: { slug: string; tier: Tier; publishedAt: string; closesAt: string; closed: boolean; renewals: number }[];
  paidCount: number;
  revenueMnt: number;
  stuck: { slug: string; tier: Tier; createdAt: string; kind: string }[];
}

/** Everything the admin page shows, from the local store. null when running on Supabase. */
export async function getAdminSnapshot(): Promise<AdminSnapshot | null> {
  if (getSupabase()) return null;
  const store = await getLocalStore();
  const invoices = Object.values(store.invoices);
  const paid = invoices.filter(i => i.state === "paid");
  const slugOf = (museumId: string) => store.museums[museumId]?.slug || museumId;
  const published = Object.values(store.published)
    .map(p => ({
      slug: p.slug,
      tier: p.tier,
      publishedAt: p.published_at,
      closesAt: closesAt(p).toISOString(),
      closed: isClosed(p),
      renewals: paid.filter(i => i.kind === "renew" && i.museum_id === p.museum_id).length,
    }))
    .sort((a, b) => a.closesAt.localeCompare(b.closesAt));
  const publishedIds = new Set(Object.values(store.published).map(p => p.museum_id));
  // Pending for over 15 minutes: either abandoned, or paid at Wire and never confirmed here.
  const stuck = invoices
    .filter(i => i.state === "pending" && Date.now() - Date.parse(i.created_at) > 15 * 60_000)
    .map(i => ({ slug: slugOf(i.museum_id), tier: i.tier, createdAt: i.created_at, kind: i.kind || "publish" }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 50);
  return {
    drafts: Object.keys(store.museums).filter(id => !publishedIds.has(id)).length,
    published,
    paidCount: paid.length,
    revenueMnt: paid.reduce((sum, i) => sum + i.amount_mnt, 0),
    stuck,
  };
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
      provider_invoice_id: providerInvoiceId,
      state: "pending",
      created_at: now,
    }).select("id").single();

    if (error || !data) throw new Error(error?.message || "Failed to create invoice");
    return { invoiceId: data.id, amountMnt };
  }

  const store = await getLocalStore();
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

export async function confirmQPayPaymentAndPublish(params: {
  providerInvoiceId: string;
  providerPaymentId: string;
  /** Amount reported by the payment provider; checked against the tier price. */
  paidAmountMnt?: number;
}): Promise<{ slug: string; museumId: string; tier: Tier }> {
  const { providerInvoiceId, providerPaymentId, paidAmountMnt } = params;
  const now = new Date().toISOString();

  const sb = getSupabase();
  if (sb) {
    const { data: inv, error: invErr } = await sb
      .from("qpay_invoices")
      .select("id, museum_id, tier, state")
      .eq("provider_invoice_id", providerInvoiceId)
      .maybeSingle();
    if (invErr || !inv) throw new Error("Төлбөрийн нэхэмжлэх олдсонгүй.");
    if (inv.state === "cancelled") throw new Error("Нэхэмжлэх цуцлагдсан байна.");

    // Already published by an earlier poll/webhook: return it unchanged.
    if (inv.state === "paid") {
      const { data: pub } = await sb.from("published_museums").select("slug").eq("invoice_id", inv.id).maybeSingle();
      if (pub) return { slug: pub.slug, museumId: inv.museum_id, tier: inv.tier };
    }

    const { data: mus, error: musErr } = await sb
      .from("museums")
      .select("id, slug, draft")
      .eq("id", inv.museum_id)
      .maybeSingle();
    if (musErr) throw new Error(musErr.message);
    assertPublishable({ invTier: inv.tier, draft: mus?.draft as MuseumData | undefined, slug: mus?.slug, paidAmountMnt });

    if (inv.state !== "paid") {
      const { error: upErr } = await sb.from("qpay_invoices").update({
        state: "paid",
        provider_payment_id: providerPaymentId,
        paid_at: now,
      }).eq("id", inv.id).eq("state", "pending");
      if (upErr) throw new Error("Нэхэмжлэхийг шинэчлэхэд алдаа гарлаа: " + upErr.message);
    }

    const publishedConfig: MuseumData = { ...(mus!.draft as MuseumData), giftMode: true, slug: mus!.slug };
    const { error: pubErr } = await sb.from("published_museums").upsert({
      slug: mus!.slug,
      museum_id: mus!.id,
      invoice_id: inv.id,
      tier: inv.tier,
      payment_state: "paid",
      config: publishedConfig,
      published_at: now,
    }, { onConflict: "slug" });
    if (pubErr) throw new Error("Музейг нийтлэхэд алдаа гарлаа: " + pubErr.message);

    return { slug: mus!.slug, museumId: mus!.id, tier: inv.tier };
  }

  // Local fallback
  const store = await getLocalStore();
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
    if (error) throw new Error(error.message);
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
    const { error } = await sb.from("published_museums").update({ config }).eq("museum_id", draft.id);
    if (error) throw new Error(error.message);
    return;
  }
  const store = await getLocalStore();
  const pub = store.published[draft.slug];
  if (pub && pub.museum_id === draft.id) {
    pub.config = config;
    await saveLocalStore(store);
  }
}

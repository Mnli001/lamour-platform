/* Admin: the dashboard snapshot and admin sessions. */
import type { Tier } from "../schema";
import { closesAt, isClosed } from "../site";
import { dbError, getSupabase } from "./core";
import { getLocalStore, mutateStore, saveLocalStore, type LocalStore } from "./json-store";

export interface AdminSnapshot {
  drafts: number;
  published: { slug: string; tier: Tier; publishedAt: string; closesAt: string; closed: boolean; renewals: number }[];
  paidCount: number;
  revenueMnt: number;
  /** paidLater: the same gift was paid with a newer code, so nobody walked away */
  stuck: { slug: string; tier: Tier; createdAt: string; kind: string; paidLater: boolean }[];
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
    .map(i => ({ slug: slugOf(i.museum_id), tier: i.tier, createdAt: i.created_at, kind: i.kind || "publish", paidLater: paid.some(p => p.museum_id === i.museum_id && p.created_at > i.created_at) }))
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

export interface TierBreakdown {
  "1d": { count: number; revenueMnt: number };
  "2d": { count: number; revenueMnt: number };
  "3d": { count: number; revenueMnt: number };
}

export interface PaidOrderSummary {
  slug: string;
  tier: Tier;
  amountMnt: number;
  kind: "publish" | "renew";
  couponCode: string | null;
  paidAt: string;
}

export interface DetailedSalesStats extends AdminSnapshot {
  todayDateUb: string;
  todayPaidCount: number;
  todayRevenueMnt: number;
  todayRenewals: number;
  todayByTier: TierBreakdown;
  totalByTier: TierBreakdown;
  totalRenewals: number;
  /** paid in all time with a code of 100 %: an order without money */
  freeCount: number;
  /** after yesterday's report went out at 21:00 and before midnight: in no report otherwise */
  lateYesterday: { count: number; revenueMnt: number };
  recentOrders: PaidOrderSummary[];
  storageMode: "supabase" | "local";
}

type DetailedInvoiceRow = InvoiceRow & { paid_at?: string | null; coupon_code?: string | null };

function emptyBreakdown(): TierBreakdown {
  return {
    "1d": { count: 0, revenueMnt: 0 },
    "2d": { count: 0, revenueMnt: 0 },
    "3d": { count: 0, revenueMnt: 0 },
  };
}

/** YYYY-MM-DD in Ulaanbaatar time (UTC+8). */
export function ubDateKey(date: Date | string = new Date()): string {
  const ms = typeof date === "string" ? Date.parse(date) : date.getTime();
  if (!Number.isFinite(ms)) return "";
  return new Date(ms + 8 * 3_600_000).toISOString().slice(0, 10);
}

/** Full sales & tier breakdown for Telegram daily reports and bot commands. */
export async function getDetailedSalesStats(): Promise<DetailedSalesStats> {
  const sb = getSupabase();
  let museums: { id: string; slug: string | null }[];
  let invoices: DetailedInvoiceRow[];
  let published: PublishedRow[];
  let storageMode: "supabase" | "local";

  if (sb) {
    storageMode = "supabase";
    const [m, i, p] = await Promise.all([
      sb.from("museums").select("id, slug"),
      sb.from("qpay_invoices").select("museum_id, tier, amount_mnt, state, kind, created_at, paid_at, coupon_code"),
      sb.from("published_museums").select("slug, museum_id, tier, published_at, paid_until"),
    ]);
    for (const r of [m, i, p]) if (r.error) dbError(r.error);
    museums = m.data ?? [];
    invoices = (i.data ?? []) as DetailedInvoiceRow[];
    published = (p.data ?? []) as PublishedRow[];
  } else {
    storageMode = "local";
    const store = await getLocalStore();
    museums = Object.values(store.museums);
    invoices = Object.values(store.invoices) as DetailedInvoiceRow[];
    published = Object.values(store.published);
  }

  const base = summarize(museums, invoices, published);
  const todayDateUb = ubDateKey();
  const slugOf = (museumId: string) =>
    published.find(p => p.museum_id === museumId)?.slug ||
    museums.find(m => m.id === museumId)?.slug ||
    museumId;

  const todayByTier = emptyBreakdown();
  const totalByTier = emptyBreakdown();
  let todayPaidCount = 0;
  let todayRevenueMnt = 0;
  let todayRenewals = 0;
  let totalRenewals = 0;
  let freeCount = 0;
  const midnight = Date.parse(`${todayDateUb}T00:00:00+08:00`);
  const lateYesterday = { count: 0, revenueMnt: 0 };

  const paid = invoices.filter(i => i.state === "paid");
  for (const inv of paid) {
    const tier = inv.tier in totalByTier ? inv.tier : "2d";
    const kind: "publish" | "renew" = inv.kind === "renew" ? "renew" : "publish";
    const ts = inv.paid_at || inv.created_at;
    const isToday = ubDateKey(ts) === todayDateUb;

    totalByTier[tier].count += 1;
    totalByTier[tier].revenueMnt += inv.amount_mnt;
    if (kind === "renew") totalRenewals += 1;
    if (inv.amount_mnt === 0) freeCount += 1;
    const at = Date.parse(ts);
    if (at < midnight && at >= midnight - 3 * 3_600_000) {
      lateYesterday.count += 1;
      lateYesterday.revenueMnt += inv.amount_mnt;
    }

    if (isToday) {
      todayPaidCount += 1;
      todayRevenueMnt += inv.amount_mnt;
      todayByTier[tier].count += 1;
      todayByTier[tier].revenueMnt += inv.amount_mnt;
      if (kind === "renew") todayRenewals += 1;
    }
  }

  const recentOrders: PaidOrderSummary[] = paid
    .map(inv => ({
      slug: slugOf(inv.museum_id),
      tier: inv.tier,
      amountMnt: inv.amount_mnt,
      kind: (inv.kind === "renew" ? "renew" : "publish") as "publish" | "renew",
      couponCode: inv.coupon_code ?? null,
      paidAt: inv.paid_at || inv.created_at,
    }))
    .sort((a, b) => b.paidAt.localeCompare(a.paidAt))
    .slice(0, 10);

  return {
    ...base,
    todayDateUb,
    todayPaidCount,
    todayRevenueMnt,
    todayRenewals,
    todayByTier,
    totalByTier,
    totalRenewals,
    freeCount,
    lateYesterday,
    recentOrders,
    storageMode,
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

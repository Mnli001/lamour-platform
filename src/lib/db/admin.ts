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

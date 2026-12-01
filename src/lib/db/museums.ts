/* Museums: drafts, gift links, published gifts, ownership. */
import { timingSafeEqual } from "node:crypto";
import type { MuseumData, Tier } from "../schema";
import { isMuseumData } from "../schema";
import { closesAt, isClosed, STORAGE_DAYS } from "../site";
import { logError } from "../ops";
import { contractOnly, dbError, getSupabase, hashToken, SlugTakenError } from "./core";
import { getLocalStore, mutateStore, saveLocalStore } from "./json-store";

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

/** The museum exists and belongs to another edit token: nothing was written. Routes answer 403. */
export class NotOwnerError extends Error {
  constructor() {
    super("Засварлах код буруу байна.");
  }
}
/** A paid gift keeps the characters it was bought with (migration 008 trigger). Routes answer 409. */
export class AppearanceLockedError extends Error {
  constructor() {
    super("Нийтлэгдсэн бэлгийн дүрийн гадаад төрхийг өөрчлөх боломжгүй.");
  }
}
/** A paid gift's link is on its QR card and never moves. Routes answer 409. */
export class SlugLockedError extends Error {
  constructor() {
    super("Нийтлэгдсэн музейн холбоосыг өөрчлөх боломжгүй.");
  }
}

/**
 * Saves a draft in one locked step: the owner check, the gift-link rules, the write, and (with `live`)
 * the update of the paid gift all happen together, so two requests can never interleave between them.
 * A new museum belongs to the first token that saves it; a later save with another token changes nothing.
 */
export async function saveMuseumDraft(params: {
  draft: MuseumData;
  editToken: string;
  recoveryPhone?: string;
  recoveryEmail?: string;
  /** also update the published gift, when it is paid and the tier is unchanged */
  live?: boolean;
}): Promise<{ id: string; slug: string; created: boolean; live: boolean }> {
  const { draft, editToken, recoveryPhone, recoveryEmail, live = false } = params;
  const tokenHash = hashToken(editToken);
  const now = new Date().toISOString();

  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb.rpc("save_museum", {
      p_id: draft.id, p_draft: contractOnly(draft), p_token_hash: tokenHash,
      p_phone: recoveryPhone || null, p_email: recoveryEmail || null, p_hold_days: SLUG_HOLD_DAYS, p_live: live,
    });
    if (error) {
      if (/not_owner/.test(error.message)) throw new NotOwnerError();
      if (/slug_locked/.test(error.message)) throw new SlugLockedError();
      if (/appearance_locked/.test(error.message)) throw new AppearanceLockedError();
      if (/slug_taken/.test(error.message)) throw new SlugTakenError();
      dbError(error);
    }
    const row = Array.isArray(data) ? data[0] : data;
    return { id: draft.id, slug: draft.slug, created: Boolean(row?.created), live: Boolean(row?.live) };
  }

  return mutateStore(async store => {
    const existing = store.museums[draft.id];
    if (existing && existing.edit_token_hash !== tokenHash) throw new NotOwnerError();
    const pub = Object.values(store.published).find(p => p.museum_id === draft.id);
    if (pub && draft.slug !== pub.slug) throw new SlugLockedError();
    if (draft.slug) {
      if (store.published[draft.slug] && store.published[draft.slug].museum_id !== draft.id) throw new SlugTakenError();
      const publishedIds = new Set(Object.values(store.published).map(p => p.museum_id));
      for (const m of Object.values(store.museums)) {
        if (m.slug !== draft.slug || m.id === draft.id) continue;
        if (publishedIds.has(m.id) || m.updated_at >= holdCutoff()) throw new SlugTakenError();
        m.slug = ""; m.draft = { ...m.draft, slug: "" }; // a stale unpaid draft gives the link up
      }
    }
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
    const wentLive = Boolean(live && pub && pub.tier === draft.tier);
    if (wentLive) pub!.config = { ...draft, giftMode: true };
    await saveLocalStore(store);
    return { id: draft.id, slug: draft.slug, created: !existing, live: wentLive };
  });
}

/** One read for the owner checks: the token hash and the draft, or null when the museum does not exist. */
export async function getMuseumRecord(id: string): Promise<{ tokenHash: string; draft: MuseumData | null } | null> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb.from("museums").select("edit_token_hash, draft").eq("id", id).maybeSingle();
    if (error) dbError(error);
    return data ? { tokenHash: data.edit_token_hash, draft: isMuseumData(data.draft) ? data.draft : null } : null;
  }
  const m = (await getLocalStore()).museums[id];
  return m ? { tokenHash: m.edit_token_hash, draft: m.draft } : null;
}

/** Constant-time comparison of a presented edit token with a stored hash. */
export function tokenMatches(storedHash: string | undefined, token: unknown): boolean {
  if (!storedHash || typeof token !== "string" || !token.trim()) return false;
  const given = Buffer.from(hashToken(token)), want = Buffer.from(storedHash);
  return given.length === want.length && timingSafeEqual(given, want);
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

export async function getPublishedRow(slug: string): Promise<{ config: MuseumData; published_at: string; paid_until?: string } | null> {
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

/* --------------------------------------------------------------------------
   Ownership + editing after publication
-------------------------------------------------------------------------- */

/** true only when the museum exists and `token` is its edit token. */
export async function verifyEditToken(museumId: string, token: unknown): Promise<boolean> {
  if (typeof token !== "string" || !token.trim()) return false;
  return tokenMatches(await getMuseumTokenHash(museumId), token);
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

/* Museums: drafts, gift links, published gifts, ownership. */
import { randomBytes, timingSafeEqual } from "node:crypto";
import type { MuseumData, Tier } from "../schema";
import { isMuseumData } from "../schema";
import { closesAt, isClosed, isDeleted, STORAGE_DAYS } from "../site";
import { logError } from "../ops";
import { allRows, contractOnly, dbError, getSupabase, hashToken, SlugTakenError } from "./core";
import { getLocalStore, mutateStore, saveLocalStore, type LocalStore } from "./json-store";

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

  return !localSlugHeld(await getLocalStore(), slug, currentMuseumId);
}

/** JSON store: another museum's paid gift or recent unpaid draft holds this link. */
function localSlugHeld(store: LocalStore, slug: string, museumId?: string): boolean {
  if (store.published[slug] && store.published[slug].museum_id !== museumId) return true;
  const publishedIds = new Set(Object.values(store.published).map(p => p.museum_id));
  return Object.values(store.museums).some(m => m.slug === slug && m.id !== museumId && (publishedIds.has(m.id) || m.updated_at >= holdCutoff()));
}

/** A free link close to `slug`: bat-saraa-2 ... -9, then a short random suffix. Free when checked, not reserved. */
export async function suggestFreeSlug(slug: string, isFree: (s: string) => boolean | Promise<boolean>): Promise<string> {
  const base = (slug.replace(/-\d+$/, "") || "gift").slice(0, 56).replace(/-+$/, "");
  for (let n = 2; n <= 9; n++) if (await isFree(`${base}-${n}`)) return `${base}-${n}`;
  for (;;) {
    const s = `${base}-${randomBytes(3).toString("hex")}`;
    if (await isFree(s)) return s;
  }
}

/** The museum exists and belongs to another edit token: nothing was written. Routes answer 403. */
export class NotOwnerError extends Error {
  constructor() {
    super("Засварлах код буруу байна.");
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
 * A link held by another museum never blocks the save: the draft is saved without a link and
 * `slugTaken` carries a free suggestion (the route answers 409 with it).
 */
export async function saveMuseumDraft(params: {
  draft: MuseumData;
  editToken: string;
  recoveryPhone?: string;
  recoveryEmail?: string;
  /** also update the published gift, when it is paid and the tier is unchanged */
  live?: boolean;
}): Promise<{ id: string; slug: string; created: boolean; live: boolean; slugTaken?: { suggestion: string } }> {
  const { editToken, recoveryPhone, recoveryEmail, live = false } = params;
  let { draft } = params;
  const tokenHash = hashToken(editToken);
  const now = new Date().toISOString();

  const sb = getSupabase();
  if (sb) {
    const rpc = async (d: MuseumData) => {
      const { data, error } = await sb.rpc("save_museum", {
        p_id: d.id, p_draft: contractOnly(d), p_token_hash: tokenHash,
        p_phone: recoveryPhone || null, p_email: recoveryEmail || null, p_hold_days: SLUG_HOLD_DAYS, p_live: live,
      });
      if (error) {
        if (/not_owner/.test(error.message)) throw new NotOwnerError();
        if (/slug_locked/.test(error.message)) throw new SlugLockedError();
        if (/slug_taken/.test(error.message)) throw new SlugTakenError();
        dbError(error); // a unique-key race on the link also becomes SlugTakenError here
      }
      return Array.isArray(data) ? data[0] : data;
    };
    let row, slugTaken: { suggestion: string } | undefined;
    try {
      row = await rpc(draft);
    } catch (err) {
      if (!(err instanceof SlugTakenError)) throw err;
      // the content always saves; only the link waits (the RPC repeats the owner check under its lock)
      const wanted = draft.slug;
      draft = { ...draft, slug: "" };
      row = await rpc(draft);
      slugTaken = { suggestion: await suggestFreeSlug(wanted, s => checkSlugAvailable(s, draft.id)) };
    }
    return { id: draft.id, slug: draft.slug, created: Boolean(row?.created), live: Boolean(row?.live), slugTaken };
  }

  return mutateStore(async store => {
    const existing = store.museums[draft.id];
    if (existing && existing.edit_token_hash !== tokenHash) throw new NotOwnerError();
    const pub = Object.values(store.published).find(p => p.museum_id === draft.id);
    if (pub && draft.slug !== pub.slug) throw new SlugLockedError();
    let slugTaken: { suggestion: string } | undefined;
    if (draft.slug && localSlugHeld(store, draft.slug, draft.id)) {
      // the content always saves; only the link waits
      slugTaken = { suggestion: await suggestFreeSlug(draft.slug, s => !localSlugHeld(store, s, draft.id)) };
      draft = { ...draft, slug: "" };
    } else if (draft.slug) {
      for (const m of Object.values(store.museums)) {
        if (m.slug === draft.slug && m.id !== draft.id) { m.slug = ""; m.draft = { ...m.draft, slug: "" }; } // a stale unpaid draft gives the link up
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
    return { id: draft.id, slug: draft.slug, created: !existing, live: wentLive, slugTaken };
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
    const frames = m.draft && Array.isArray(m.draft.frames) ? m.draft.frames : [];
    const hit = frames.some(f => typeof f.mediaUrl === "string" && (f.mediaUrl === fileUrl || f.mediaUrl.includes(fileUrl)));
    if (!hit) continue;
    if (!closed.has(m.id)) return true;
    usedByClosed = true;
  }
  return !usedByClosed;
}

/** The addresses of every 3D gift. Whether one is still open is asked when it is used. */
export async function list3dSlugs(): Promise<string[]> {
  const sb = getSupabase();
  if (sb) return (await allRows<{ slug: string; tier: Tier }>(sb, "published_museums", "slug", "slug, tier")).filter(p => p.tier === "3d").map(p => p.slug);
  return Object.values((await getLocalStore()).published).filter(p => p.tier === "3d").map(p => p.slug);
}

/** A museum that was ever published, open or closed: when it closes and which tier it is. */
export async function getPublishedStatus(slug: string): Promise<{ museumId: string; tier: Tier; names: string; closesAt: string; closed: boolean; deleted: boolean; daysLeft: number } | null> {
  const row = await getPublishedRow(slug);
  if (!row) return null;
  const end = closesAt(row).getTime();
  return { museumId: row.config.id, tier: row.config.tier, names: `${row.config.him} & ${row.config.her}`, closesAt: new Date(end).toISOString(), closed: isClosed(row), deleted: isDeleted(row), daysLeft: Math.max(0, Math.ceil((end - Date.now()) / 86_400_000)) };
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

/** Reads the museum owner's saved contact email/phone and couple names (for confirmation emails). */
export async function getMuseumContact(museumId: string): Promise<{ email: string | null; phone: string | null; him: string; her: string } | null> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb.from("museums").select("recovery_email, recovery_phone, draft").eq("id", museumId).maybeSingle();
    if (error) dbError(error);
    if (!data) return null;
    const d = (data.draft ?? {}) as { him?: string; her?: string };
    return {
      email: typeof data.recovery_email === "string" && data.recovery_email.trim() ? data.recovery_email.trim() : null,
      phone: typeof data.recovery_phone === "string" && data.recovery_phone.trim() ? data.recovery_phone.trim() : null,
      him: typeof d.him === "string" ? d.him : "",
      her: typeof d.her === "string" ? d.her : "",
    };
  }
  const m = (await getLocalStore()).museums[museumId];
  if (!m) return null;
  return {
    email: m.recovery_email?.trim() || null,
    phone: m.recovery_phone?.trim() || null,
    him: m.draft?.him || "",
    her: m.draft?.her || "",
  };
}

/** Lists all unique customer email addresses collected before checkout (for /admin announcements). */
export async function listCustomerEmails(): Promise<string[]> {
  const sb = getSupabase();
  const emails = new Set<string>();
  if (sb) {
    const { data, error } = await sb.from("museums").select("recovery_email").not("recovery_email", "is", null);
    if (error) dbError(error);
    for (const row of data ?? []) {
      const e = typeof row.recovery_email === "string" ? row.recovery_email.trim().toLowerCase() : "";
      if (e && e.includes("@")) emails.add(e);
    }
    return Array.from(emails);
  }
  for (const m of Object.values((await getLocalStore()).museums)) {
    const e = m.recovery_email?.trim().toLowerCase() || "";
    if (e && e.includes("@")) emails.add(e);
  }
  return Array.from(emails);
}

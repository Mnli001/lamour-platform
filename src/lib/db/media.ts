/* Media records: ownership, quotas, cleanup. */
import { deletesAt, isClosed, isDeleted } from "../site";
import type { MuseumData } from "../schema";
import { allRows, dbError, getSupabase } from "./core";
import { getLocalStore, mutateStore, saveLocalStore } from "./json-store";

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

const NAME_IN_TEXT = /(?<![\w-])[A-Za-z0-9][\w-]*\.(?:webp|jpe?g|png|gif|avif|mp4|m4v|webm|mov|mp3|m4a|ogg|wav|weba)/g;
/**
 * Every file name written anywhere in a draft or gift, however its address is spelled: signed (?e=&s=), with
 * the site's own origin, or in a field this version does not know. Used only to keep files. Who may use a file
 * goes by mediaNamesIn, which is strict.
 */
function namesAnywhere(doc: unknown): string[] {
  return JSON.stringify(doc ?? null).match(NAME_IN_TEXT) ?? [];
}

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

/** The record of a file only when both the museum and the edit token are the ones that uploaded it. */
export async function getOwnMedia(name: string, museumId: string, tokenHash: string): Promise<MediaRow | null> {
  const row = await getMediaRow(name);
  return row && row.museum_id === museumId && row.owner_token_hash === tokenHash ? row : null;
}

/**
 * The owner gives up an upload. Like any unused file it is set aside, not erased: it leaves the quota now,
 * and cleanup removes the record together with the stored file MEDIA_PURGE_DAYS later. A file that the
 * museum's draft or its published gift shows is never touched ("in_use").
 * With Supabase the check and the write are two calls; a save landing between them loses nothing, because
 * a file set aside is still served and cleanup takes it back into use when a museum names it.
 */
export async function cancelMedia(name: string, museumId: string, tokenHash: string): Promise<"ok" | "not_owner" | "in_use"> {
  const at = new Date().toISOString();
  const sb = getSupabase();
  if (sb) {
    if (!(await getOwnMedia(name, museumId, tokenHash))) return "not_owner";
    const [m, p] = await Promise.all([
      sb.from("museums").select("draft").eq("id", museumId).maybeSingle(),
      sb.from("published_museums").select("config").eq("museum_id", museumId).maybeSingle(),
    ]);
    for (const r of [m, p]) if (r.error) dbError(r.error);
    if (namesAnywhere([m.data?.draft, p.data?.config]).includes(name)) return "in_use";
    const { error } = await sb.from("media").update({ deleted_at: at }).eq("name", name).eq("museum_id", museumId).eq("owner_token_hash", tokenHash);
    if (error) dbError(error);
    return "ok";
  }
  return mutateStore(async store => {
    const row = store.media?.[name];
    if (!row || row.museum_id !== museumId || row.owner_token_hash !== tokenHash) return "not_owner";
    const shown = [store.museums[museumId]?.draft, ...Object.values(store.published).filter(p => p.museum_id === museumId).map(p => p.config)];
    if (namesAnywhere(shown).includes(name)) return "in_use";
    row.deleted_at = at;
    await saveLocalStore(store);
    return "ok";
  });
}

/** The size the bucket reports for a direct upload, so the quota counts what was sent, not what was declared. */
export async function setMediaBytes(name: string, bytes: number): Promise<void> {
  const sb = getSupabase();
  if (sb) {
    const { error } = await sb.from("media").update({ bytes }).eq("name", name);
    if (error) dbError(error);
    return;
  }
  await mutateStore(async store => {
    if (!store.media?.[name]) return;
    store.media[name].bytes = bytes;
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

let mediaAccessRpcMissing = false;
/**
 * Single-query lookup of a media file's museum_id and whether that museum is closed.
 * Uses get_media_access() RPC (migration 010) to halve DB round-trips per media request,
 * falling back cleanly to getMediaRow + isMuseumClosed if migration 010 is not yet applied.
 */
export async function getMediaAccess(name: string): Promise<{ museumId: string; closed: boolean } | null> {
  const sb = getSupabase();
  if (sb && !mediaAccessRpcMissing) {
    const { data, error } = await sb.rpc("get_media_access", { p_name: name });
    if (!error) {
      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.museum_id) return null;
      const closed = Boolean(row.published_at) && isClosed({ published_at: row.published_at, paid_until: row.paid_until ?? undefined });
      return { museumId: row.museum_id, closed };
    }
    if (/get_media_access|function|schema cache/i.test(error.message)) {
      mediaAccessRpcMissing = true;
    } else {
      dbError(error);
    }
  }
  const row = await getMediaRow(name);
  if (!row) return null;
  return { museumId: row.museum_id, closed: await isMuseumClosed(row.museum_id) };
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
  /** Files of museums closed and not renewed within DELETE_AFTER_CLOSED_DAYS; part of `purge`, removed without waiting. */
  expired: string[];
  referenced: number;
  total: number;
}

/** A renewal opened just before the deadline may still be paid (Wire cancels unpaid ones after 60 min). */
const RENEWAL_IN_FLIGHT_MS = 2 * 3_600_000;
/** One paid in time may be confirmed late (Wire or this server down): its museum's files wait this long for it. */
const RENEWAL_UNCONFIRMED_MS = 7 * 86_400_000;

/**
 * What cleanup would do now. A file named by any museum, draft or published, open or closed less than
 * DELETE_AFTER_CLOSED_DAYS, is never touched. Files of a museum past that window are removed at once, except
 * while a renewal is still unconfirmed, and except those uploaded after it: the owner is making the gift anew.
 * Other unnamed files are set aside after the grace period and removed only after a further wait, so a
 * draft that comes back in time gets its files back. Throws, and so changes nothing, when the database did
 * not hand over every row: a museum missing from the answer would make its files look unused.
 */
export async function planMediaCleanup(now = Date.now()): Promise<MediaCleanupPlan> {
  const referenced = new Set<string>();
  /** museums past the renewal window, with the moment it ended */
  const gone = new Map<string, number>();
  const markGone = (p: { museum_id: string; published_at: string; paid_until?: string | null }) => {
    const period = { published_at: p.published_at, paid_until: p.paid_until ?? undefined };
    if (isDeleted(period, now - RENEWAL_IN_FLIGHT_MS)) gone.set(p.museum_id, deletesAt(period).getTime());
  };
  const keepUnconfirmed = (invoices: { museum_id: string; kind?: string; state: string; created_at: string }[]) => {
    for (const i of invoices) if (i.kind === "renew" && i.state === "pending" && now - Date.parse(i.created_at) < RENEWAL_UNCONFIRMED_MS) gone.delete(i.museum_id);
  };
  let rows: MediaRow[];
  const sb = getSupabase();
  if (sb) {
    // shortcut: reads every draft; fine for tens of thousands of museums, move to SQL (jsonb) beyond that.
    // The files are read first: one uploaded and saved while this runs is then simply not in the plan.
    const files = await allRows<MediaRow>(sb, "media", "name", "name, museum_id, bytes, created_at, deleted_at");
    const [m, p] = await Promise.all([
      allRows<{ id: string; draft: MuseumData }>(sb, "museums", "id", "id, draft"),
      allRows<{ slug: string; museum_id: string; published_at: string; paid_until: string | null; config: MuseumData }>(sb, "published_museums", "slug", "slug, museum_id, published_at, paid_until, config"),
    ]);
    p.forEach(markGone);
    if (gone.size) keepUnconfirmed(await allRows<{ id: string; museum_id: string; kind: string; state: string; created_at: string }>(sb, "qpay_invoices", "id", "id, museum_id, kind, state, created_at"));
    for (const row of m) if (!gone.has(row.id)) namesAnywhere(row.draft).forEach(n => referenced.add(n));
    for (const row of p) if (!gone.has(row.museum_id)) namesAnywhere(row.config).forEach(n => referenced.add(n));
    rows = files.map(x => ({ ...x, bytes: Number(x.bytes) }));
  } else {
    const store = await getLocalStore();
    Object.values(store.published).forEach(markGone);
    keepUnconfirmed(Object.values(store.invoices));
    for (const m of Object.values(store.museums)) if (!gone.has(m.id)) namesAnywhere(m.draft).forEach(n => referenced.add(n));
    for (const p of Object.values(store.published)) if (!gone.has(p.museum_id)) namesAnywhere(p.config).forEach(n => referenced.add(n));
    rows = Object.values(store.media || {});
  }
  const age = (iso: string) => (now - Date.parse(iso)) / 86_400_000;
  const expired = rows.filter(r => gone.has(r.museum_id) && !(Date.parse(r.created_at) > gone.get(r.museum_id)!) && !referenced.has(r.name));
  const expiredNames = new Set(expired.map(r => r.name));
  const live = rows.filter(r => !expiredNames.has(r.name));
  return {
    setAside: live.filter(r => !r.deleted_at && !referenced.has(r.name) && age(r.created_at) > MEDIA_GRACE_DAYS).map(r => r.name),
    restore: live.filter(r => r.deleted_at && referenced.has(r.name)).map(r => r.name),
    purge: [...expired, ...live.filter(r => r.deleted_at && !referenced.has(r.name) && age(r.deleted_at) > MEDIA_PURGE_DAYS)].map(r => ({ name: r.name, bytes: r.bytes })),
    expired: [...expiredNames],
    referenced: referenced.size,
    total: rows.length,
  };
}

/**
 * Applies a plan made a moment ago. Removal re-checks references first, and right before each file whether it is
 * still set aside (a long list takes minutes), so a file saved or opened again meanwhile stays.
 */
export async function applyMediaCleanup(plan: MediaCleanupPlan, removeObject: (name: string) => Promise<void>, now = Date.now()): Promise<{ removed: string[] }> {
  const sb = getSupabase();
  const setDeleted = async (names: string[], value: string | null) => {
    if (!names.length) return;
    if (sb) {
      // the names travel in the request address, so a long list goes in parts
      for (let i = 0; i < names.length; i += 100) {
        const { error } = await sb.from("media").update({ deleted_at: value }).in("name", names.slice(i, i + 100));
        if (error) dbError(error);
      }
      return;
    }
    await mutateStore(async store => {
      for (const n of names) if (store.media?.[n]) store.media[n].deleted_at = value;
      await saveLocalStore(store);
    });
  };
  // expired files are marked first: removal below only deletes rows that are marked
  await setDeleted([...plan.setAside, ...plan.expired], new Date(now).toISOString());
  await setDeleted(plan.restore, null);
  const stillGone = new Set((await planMediaCleanup(now)).purge.map(p => p.name));
  const removed: string[] = [];
  for (const { name } of plan.purge) {
    if (!stillGone.has(name) || !(await getMediaRow(name))?.deleted_at) continue;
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

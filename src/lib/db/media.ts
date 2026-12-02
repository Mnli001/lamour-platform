/* Media records: ownership, quotas, cleanup. */
import { isClosed } from "../site";
import { mediaNamesIn } from "../media-guard";
import { dbError, getSupabase } from "./core";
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

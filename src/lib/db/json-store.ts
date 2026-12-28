import { promises as fs } from "node:fs";
import path from "node:path";
import type { MuseumData, Tier } from "../schema";
import { DATA_DIR, dailyBackup } from "../ops";
import type { MediaRow } from "./media";
import type { CouponRow } from "./coupons";
import type { SiteVisitRow } from "./visits";

/* --------------------------------------------------------------------------
   Local JSON store (development, and production until the Supabase cutover)
-------------------------------------------------------------------------- */
export interface LocalStore {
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
    coupon_code?: string | null;
    /** a 3D gift for two; without it the room of five comes along, as with every palace sold before there were two packages */
    pack?: "two";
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
  /** Promo / discount coupon codes keyed by uppercase code. */
  coupons?: Record<string, CouponRow>;
  /** Page views logged before they moved to visits.jsonl (see visits.ts); read, never added to. */
  visits?: SiteVisitRow[];
}

// LAMOUR_DATA_DIR points at a persistent volume in production (e.g. Railway volume at /data).
const LOCAL_STORE_DIR = DATA_DIR;
const LOCAL_STORE_FILE = path.join(LOCAL_STORE_DIR, "db.json");

const emptyStore = (): LocalStore => ({ museums: Object.create(null), invoices: Object.create(null), published: Object.create(null) });

function parseStore(raw: string): LocalStore {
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
  if (store.coupons) store.coupons = bare(store.coupons);
  return store;
}

/*
 * The file is parsed once per version, not once per call: one request used to read and parse the whole
 * file about six times. A version is the file's mtime, size and inode, checked with one stat per call,
 * so a change by anything else (a restore, a script) is picked up at once.
 * shortcut: two different writes within the same millisecond with equal size look alike; only this
 * process writes, through the queue below, so that cannot happen in practice.
 */
let cache: { version: string; raw: string; store: LocalStore | null } | null = null;
const versionOf = (st: { mtimeMs: number; size: number; ino: number }) => `${st.mtimeMs}:${st.size}:${st.ino}`;

async function readRaw(): Promise<{ version: string; raw: string } | null> {
  let st;
  try {
    st = await fs.stat(LOCAL_STORE_FILE);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") { cache = null; return null; }
    throw err;
  }
  const version = versionOf(st);
  if (cache?.version === version) return cache;
  const raw = await fs.readFile(LOCAL_STORE_FILE, "utf-8");
  cache = { version, raw, store: null };
  return cache;
}

/** The current store, shared between readers: treat it as read-only (writes go through mutateStore). */
export async function getLocalStore(): Promise<LocalStore> {
  const r = await readRaw();
  if (!r) return emptyStore();
  if (cache && cache.version === r.version) return (cache.store ??= parseStore(r.raw));
  return parseStore(r.raw);
}

/** A private copy to change and save; the shared one stays as it was if the write fails. */
async function getWritableStore(): Promise<LocalStore> {
  const r = await readRaw();
  return r ? parseStore(r.raw) : emptyStore();
}

export async function saveLocalStore(store: LocalStore): Promise<void> {
  await fs.mkdir(LOCAL_STORE_DIR, { recursive: true });
  // Write a temp file and rename it over the original, so a crash mid-write never leaves half a file.
  const tmp = `${LOCAL_STORE_FILE}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  const raw = JSON.stringify(store, null, 2);
  await fs.writeFile(tmp, raw, "utf-8");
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
  // the written text becomes the cached version, so the next read does not go back to the disk
  cache = { version: versionOf(await fs.stat(LOCAL_STORE_FILE)), raw, store: null };
  await dailyBackup(LOCAL_STORE_FILE);
}

/**
 * Read-modify-write of the JSON store, one at a time. Without this, two requests that overlap
 * both read the old file and the second save silently drops the first one's change.
 * shortcut: in-process queue, correct for the single Railway instance; Supabase replaces it at scale.
 */
let storeQueue: Promise<unknown> = Promise.resolve();
export function mutateStore<T>(fn: (store: LocalStore) => Promise<T> | T): Promise<T> {
  const run = storeQueue.then(async () => {
    const store = await getWritableStore();
    return fn(store);
  });
  storeQueue = run.catch(() => undefined);
  return run;
}

export function localStoreFile(): string {
  return LOCAL_STORE_FILE;
}

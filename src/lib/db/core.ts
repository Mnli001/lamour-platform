/* Database client, shared errors and helpers used by every store module. */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import type { MuseumData } from "../schema";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
// Server writes need the service role; the anon key is blocked by RLS and would fail silently.
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

let clientInstance: SupabaseClient | null = null;

export const DB_TIMEOUT_MS = 8000;
/*
 * After the database times out (hangs), calls fail at once for DB_PAUSE_MS instead of each
 * waiting again: one request makes several calls, and every request in flight would wait too.
 * shortcut: per instance; fine for one or a few instances.
 */
const DB_PAUSE_MS = 10_000;
let dbDownUntil = 0;
const timedFetch: typeof fetch = async (input, init) => {
  if (Date.now() < dbDownUntil) throw new Error("database unavailable (paused after a failure)");
  const limit = AbortSignal.timeout(DB_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, limit]) : limit });
  } catch (err) {
    // only our own time limit (a hanging database) pauses calls; a single refused or reset connection
    // is left to the client's bounded retries, so one network blip never stops everyone for 10 s
    if (limit.aborted) dbDownUntil = Date.now() + DB_PAUSE_MS;
    throw err;
  }
};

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
      // Every database call ends within DB_TIMEOUT_MS per attempt. Without it, a database that hangs
      // (no answer, no refusal) holds each request open indefinitely and they pile up on the server.
      global: { fetch: timedFetch },
    });
  }
  return clientInstance;
}

/**
 * LAMOUR_READ_ONLY=1 during a storage cutover: new drafts, uploads and invoices wait, while payments
 * already started can still be confirmed, so the final copy of the data misses nothing.
 */
export const READ_ONLY = { error: "Сайтад засвар хийгдэж байна. Хэдэн минутын дараа дахин оролдоорой." };
export function isReadOnly(): boolean {
  return process.env.LAMOUR_READ_ONLY === "1";
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token.trim()).digest("hex");
}

/** Thrown when a gift link is already taken; routes answer 409. */
export class SlugTakenError extends Error {
  constructor() {
    super("Энэ холбоос өмнө нь ашиглагдсан байна. Өөр нэр сонгоорой.");
  }
}

const CONTRACT_KEYS = ["v", "id", "tier", "slug", "him", "her", "start", "letter", "creatorRole", "giftMode", "look", "frames", "sculpt", "avatar", "speechAudio", "ytMusic", "bgMusic", "bgMusicName", "bond", "cast"] as const;
const LOOK_KEYS = new Set(["skinHim", "skinHer", "hairHim", "hairHer", "dress", "suit", "eyeHim", "eyeHer", "browHim", "browHer", "hairStyleHim", "hairStyleHer", "lipHer"]);
/** Only the contract's keys reach the database, which rejects anything else. */
export function contractOnly(d: MuseumData): MuseumData {
  const out = Object.fromEntries(CONTRACT_KEYS.filter(k => d[k] !== undefined).map(k => [k, d[k]])) as Record<string, unknown>;
  if (d.look && typeof d.look === "object") {
    out.look = Object.fromEntries(Object.entries(d.look).filter(([k, v]) => LOOK_KEYS.has(k) && v !== undefined));
  }
  if (Array.isArray(d.frames)) {
    out.frames = d.frames.map(f => ({ title: f.title, date: f.date, desc: f.desc, mediaUrl: f.mediaUrl, mediaType: f.mediaType }));
  }
  if (Array.isArray(d.sculpt)) {
    out.sculpt = d.sculpt.map(s => ({ title: s.title, sub: s.sub, desc: s.desc }));
  }
  return out as unknown as MuseumData;
}

export function dbError(error: { message: string; code?: string } | null): never {
  if (error?.code === "23505" && /museums_slug_key|published_museums_pkey/.test(error.message)) throw new SlugTakenError();
  throw new Error(error?.message || "Өгөгдлийн сангийн алдаа.");
}

const PAGE_ROWS = 500;
/**
 * Every row of a table, read page by page in the order of its unique text column `key`. The database
 * cuts one long answer short without saying so (1,000 rows by default on Supabase), so reading goes on
 * until a page comes back empty, and fewer rows than the table held at the start is an error.
 * (More rows are fine: they were added meanwhile.)
 */
export async function allRows<T>(sb: SupabaseClient, table: string, key: keyof T & string, columns: string): Promise<T[]> {
  const { count, error } = await sb.from(table).select(key, { count: "exact", head: true });
  if (error) dbError(error);
  const rows: T[] = [];
  for (;;) {
    let page = sb.from(table).select(columns).order(key).limit(PAGE_ROWS);
    if (rows.length) page = page.gt(key, rows[rows.length - 1][key]);
    const { data, error: pageError } = await page;
    if (pageError) dbError(pageError);
    if (!data?.length) break;
    rows.push(...(data as T[]));
  }
  if (count === null || rows.length < count) throw new Error(`${table}: read ${rows.length} of ${count ?? "unknown"} rows`);
  return rows;
}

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

const CONTRACT_KEYS = ["v", "id", "tier", "slug", "him", "her", "start", "letter", "creatorRole", "giftMode", "look", "frames", "sculpt", "avatar", "speechAudio", "ytMusic", "bgMusic", "bgMusicName"] as const;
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

/* Database client, shared errors and helpers used by every store module. */
﻿import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import type { MuseumData } from "../schema";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
// Server writes need the service role; the anon key is blocked by RLS and would fail silently.
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

let clientInstance: SupabaseClient | null = null;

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

const CONTRACT_KEYS = ["v", "id", "tier", "slug", "him", "her", "start", "letter", "creatorRole", "giftMode", "look", "frames", "sculpt"] as const;
/** Only the contract's keys reach the database, which rejects anything else. */
export function contractOnly(d: MuseumData): MuseumData {
  return Object.fromEntries(CONTRACT_KEYS.map(k => [k, d[k]])) as unknown as MuseumData;
}

export function dbError(error: { message: string; code?: string } | null): never {
  if (error?.code === "23505" && /museums_slug_key|published_museums_pkey/.test(error.message)) throw new SlugTakenError();
  throw new Error(error?.message || "Өгөгдлийн сангийн алдаа.");
}

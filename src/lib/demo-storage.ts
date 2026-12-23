import type { MuseumData, Role } from "./schema";
import { isMuseumData } from "./schema";

/*
 * What /try and /demo keep in this browser: the unfinished quick demo, and the edit tokens of demos made here.
 * A token proves ownership, so it stays here and never sits in the address people copy and send.
 */
const TRY_KEY = "lamour:try:v1";
const TOKENS_KEY = "lamour:demo-tokens:v1";
// under MEDIA_GRACE_DAYS: photos of a demo that was never saved are set aside after 7 days
const TRY_DAYS = 6;
const MAX_TOKENS = 12;

export interface StoredTry {
  draft: MuseumData;
  editToken: string;
  savedAt: number;
  /** Who gives the gift; missing until the visitor has answered, because the draft itself always names someone. */
  giver?: Role;
}

export function loadTry(): StoredTry | null {
  try {
    const s = JSON.parse(window.localStorage.getItem(TRY_KEY) || "null") as StoredTry | null;
    if (!s || !isMuseumData(s.draft) || typeof s.editToken !== "string" || s.editToken.length < 6) return null;
    return Date.now() - s.savedAt < TRY_DAYS * 86_400_000 ? s : null;
  } catch {
    return null;
  }
}

export function saveTry(s: StoredTry): void {
  try {
    window.localStorage.setItem(TRY_KEY, JSON.stringify(s));
  } catch {}
}

/** With an id, clears only that museum's draft (it was bought, so the next demo starts fresh). */
export function clearTry(museumId?: string): void {
  try {
    if (museumId && loadTry()?.draft.id !== museumId) return;
    window.localStorage.removeItem(TRY_KEY);
  } catch {}
}

function tokens(): [string, string][] {
  try {
    const v = JSON.parse(window.localStorage.getItem(TOKENS_KEY) || "[]");
    return Array.isArray(v) ? v.filter((e) => Array.isArray(e) && typeof e[0] === "string" && typeof e[1] === "string") : [];
  } catch {
    return [];
  }
}

/** false when this browser stores nothing (private mode); the caller then carries the token itself. */
export function rememberDemoToken(museumId: string, token: string): boolean {
  try {
    window.localStorage.setItem(TOKENS_KEY, JSON.stringify([[museumId, token], ...tokens().filter(([id]) => id !== museumId)].slice(0, MAX_TOKENS)));
    return demoToken(museumId) === token;
  } catch {
    return false;
  }
}

export function demoToken(museumId: string): string {
  return tokens().find(([id]) => id === museumId)?.[1] ?? "";
}

/*
 * What is written in the last check before paying (DemoViewer), until it is saved. A phone may throw the page away while
 * someone looks for a date or a photo, and the letter is the one thing nobody writes twice.
 */
const CHECK_KEY = "lamour:demo-check:v1";

export interface CheckForm {
  him: string;
  her: string;
  start: string;
  giver: Role;
  letter: string;
}

/** `was` is the letter the museum had then; if it has been changed elsewhere since, the newer one counts. */
export function loadCheck(museumId: string, was: string): CheckForm | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(CHECK_KEY) || "null");
    if (v?.id !== museumId || v.was !== was) return null;
    const { him, her, start, giver, letter } = v.form;
    return [him, her, start, letter].every((t) => typeof t === "string") && (giver === "him" || giver === "her") ? { him, her, start, giver, letter } : null;
  } catch {
    return null;
  }
}

/** null once it is saved on the server. */
export function saveCheck(museumId: string, was: string, form: CheckForm | null): void {
  try {
    if (form) window.localStorage.setItem(CHECK_KEY, JSON.stringify({ id: museumId, was, form }));
    else window.localStorage.removeItem(CHECK_KEY);
  } catch {}
}

/*
 * Payments opened in this browser, as lib/use-payment-poll.ts keeps them: "lamour:pay:<museum>:<tier>:<code>". The code can
 * change while the buyer is at the bank (the sale ends, or a reload has it refused), so they are looked up without it.
 */
const PAY_KEY = "lamour:pay:";

function paymentKeys(museumId: string, tier: string): string[] {
  try {
    return Object.keys(window.localStorage).filter((k) => k.startsWith(`${PAY_KEY}${museumId}:${tier}:`));
  } catch {
    return [];
  }
}

/** The newest payment opened for a museum in the last hour (after that Wire cancels it), as a key for loadPending(). */
export function openPaymentKey(museumId: string, tier: string): string | null {
  let found: string | null = null;
  let newest = Date.now() - 60 * 60_000;
  for (const key of paymentKeys(museumId, tier)) {
    try {
      const at = Number(JSON.parse(window.localStorage.getItem(key) || "null")?.at);
      if (at > newest) [found, newest] = [key.slice(PAY_KEY.length), at];
    } catch {}
  }
  return found;
}

export function forgetPayments(museumId: string, tier: string): void {
  for (const key of paymentKeys(museumId, tier)) {
    try {
      window.localStorage.removeItem(key);
    } catch {}
  }
}

export function forgetDemoToken(museumId: string): void {
  try {
    window.localStorage.setItem(TOKENS_KEY, JSON.stringify(tokens().filter(([id]) => id !== museumId)));
  } catch {}
}

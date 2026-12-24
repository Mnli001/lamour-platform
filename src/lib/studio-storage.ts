import type { MuseumData } from "./schema";
import { isMuseumData } from "./schema";

/** What the studio keeps in this browser so a refresh or a return visit never loses work. */
export interface StoredStudio {
  draft: MuseumData;
  editToken: string;
  phone: string;
  email: string;
  step: number;
  /** Slug of the live gift once paid; null while still a draft. */
  publishedSlug: string | null;
  savedAt: number;
}

const KEY = "lamour:studio:v1";

export function loadStoredStudio(): StoredStudio | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as StoredStudio;
    if (!isMuseumData(s.draft) || typeof s.editToken !== "string" || s.editToken.length < 6) return null;
    return s;
  } catch {
    return null;
  }
}

export function saveStoredStudio(s: StoredStudio): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Storage full or blocked (private mode): the studio still works, just without resume.
  }
}

/** The same museum was changed outside the studio (its demo page): the studio's copy follows, so it never puts older work back. */
export function updateStoredStudio(museumId: string, change: Partial<Pick<StoredStudio, "draft" | "publishedSlug">>): void {
  const s = loadStoredStudio();
  if (s?.draft.id === museumId) saveStoredStudio({ ...s, ...change, savedAt: Date.now() });
}

export function clearStoredStudio(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {}
}

/** Private link that reopens this museum in the studio on any device. The token stays in the URL fragment, which browsers never send to servers. */
export function editLink(origin: string, museumId: string, editToken: string): string {
  return `${origin}/create?m=${encodeURIComponent(museumId)}#t=${encodeURIComponent(editToken)}`;
}

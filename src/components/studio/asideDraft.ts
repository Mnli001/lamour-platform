import { isMuseumData } from "@/lib/schema";
import { loadStoredStudio, saveStoredStudio, type StoredStudio } from "@/lib/studio-storage";

/*
 * The studio keeps one museum in this browser. Opening an edit link puts another one there, so the one that was being
 * made is set aside here first and offered back. Its edit token goes with it, and never leaves this browser.
 */
const ASIDE_KEY = "lamour:studio:aside:v1";

/** Something would be lost: a photo, a letter, names of their own, or the key to a gift that is already paid for. */
export function worthKeeping(s: StoredStudio): boolean {
  const d = s.draft;
  return Boolean(s.publishedSlug) || d.frames.some((f) => f.mediaUrl || f.desc.trim()) || Boolean(d.letter.trim()) || (Boolean(d.him.trim() && d.her.trim()) && !(d.him === "Бат" && d.her === "Сараа"));
}

export function loadAside(): StoredStudio | null {
  try {
    const s = JSON.parse(window.localStorage.getItem(ASIDE_KEY) || "null") as StoredStudio | null;
    return s && isMuseumData(s.draft) && typeof s.editToken === "string" && s.editToken.length >= 6 ? s : null;
  } catch {
    return null;
  }
}

function keep(s: StoredStudio | null) {
  try {
    if (s) window.localStorage.setItem(ASIDE_KEY, JSON.stringify(s));
    else window.localStorage.removeItem(ASIDE_KEY);
  } catch {}
}

/** Called just before `openedId` takes the studio's only place. */
export function setAsideFor(openedId: string): void {
  const before = loadStoredStudio();
  if (before && before.draft.id !== openedId && worthKeeping(before)) keep(before);
  else if (loadAside()?.draft.id === openedId) keep(null);
}

/** Puts the kept museum back and sets the present one aside in its place, so going back and forth loses nothing. */
export function swapAside(current: StoredStudio): boolean {
  const kept = loadAside();
  if (!kept) return false;
  keep(worthKeeping(current) ? current : null);
  saveStoredStudio(kept);
  return loadStoredStudio()?.draft.id === kept.draft.id;
}

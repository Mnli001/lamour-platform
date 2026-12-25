import type { Bond, Frame, MuseumData } from "@/lib/schema";

/*
 * The studio's rules, free of React and the browser: names to links, validation, who goes where.
 * Type-only imports keep this file loadable by `node --test` directly.
 */

const LATIN: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "ye", ё: "yo", ж: "j", з: "z",
  и: "i", й: "i", к: "k", л: "l", м: "m", н: "n", о: "o", ө: "u", п: "p",
  р: "r", с: "s", т: "t", у: "u", ү: "u", ф: "f", х: "kh", ц: "ts", ч: "ch",
  ш: "sh", щ: "sh", ъ: "", ы: "y", ь: "i", э: "e", ю: "yu", я: "ya",
};

export function cyrillicToLatinSlug(text: string): string {
  return text
    .toLowerCase()
    .split("")
    .map((c) => LATIN[c] ?? c)
    .join("")
    .replace(/[^a-z0-9]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function autoSlug(him: string, her: string): string {
  return [cyrillicToLatinSlug(him), cyrillicToLatinSlug(her)].filter(Boolean).join("-");
}

/** Renames one of the couple; the link follows the names until someone edits it by hand. */
export function renameCouple(d: MuseumData, who: "him" | "her", name: string): MuseumData {
  const next = { ...d, [who]: name };
  const followsNames = !d.slug || d.slug === autoSlug(d.him, d.her);
  return { ...next, slug: followsNames ? autoSlug(next.him, next.her) : d.slug };
}

/**
 * 26 characters from an unambiguous 32-letter alphabet (130 bits), from the CSPRNG.
 * Tokens made earlier (10 characters, ~50 bits) keep working: the server only compares hashes.
 */
export function newEditToken(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(26));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export function newMuseumId(): string {
  return `mus_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * What the visitor is told: a sentence of ours, or `lost` for anything the browser says by itself. Each browser has its own
 * English words for a broken line ("Failed to fetch", "Load failed"), and an answer that is no JSON has some too.
 */
export function ourWords(err: unknown, lost: string): string {
  return err instanceof Error && err.name === "Error" && err.message ? err.message : lost;
}

/** The letter with a piece added at its end, on a line of its own; null when it would no longer fit. */
export function addToLetter(letter: string, piece: string, max: number): string | null {
  const before = letter.trim() ? `${letter.replace(/\s+$/, "")}\n` : "";
  return before.length + piece.length > max ? null : before + piece;
}

export function patchFrame(d: MuseumData, index: number, patch: Partial<Frame>): MuseumData {
  const frames = [...d.frames];
  frames[index] = { ...frames[index], ...patch } as Frame;
  return { ...d, frames };
}

export interface CheckItem {
  ok: boolean;
  /** filled, but still in our sample words: it holds nothing up, and it is not called done either */
  sample?: boolean;
  label: string;
  fixStep: number;
}

/** What must be in place before publishing, and the step that fixes each. */
export function publishChecklist(d: MuseumData, untouched: string[] = []): CheckItem[] {
  const photoCount = d.frames.filter((f) => Boolean(f.mediaUrl)).length;
  return [
    { ok: Boolean(d.him.trim() && d.her.trim()), sample: untouched.includes("нэр"), label: "Та хоёрын нэр", fixStep: 2 },
    { ok: Boolean(d.start), sample: untouched.includes("танилцсан өдөр"), label: "Танилцсан өдөр", fixStep: 2 },
    // two words of their own are a letter too
    { ok: Boolean(d.letter.trim()), sample: untouched.includes("захидал"), label: "Захидал", fixStep: 2 },
    { ok: photoCount > 0, label: `Зураг, бичлэг (${photoCount} / 12)`, fixStep: 3 },
  ];
}

/** The sample letter as it read before 2026-12-23. Drafts saved on phones still hold it, and it must not pass for someone's own words. */
export const OLD_SAMPLE_LETTER =
  "Хайрт минь, чамтай учирснаас хойш миний өдөр бүр өөр өнгөтэй, илүү гоё болсон. Энэ жижигхэн музейд хоёулангийнх нь хамгийн гоё дурсамжуудыг цуглууллаа. Үргэлж дэргэд минь байгаарай. Хайртай шүү.";

/** The sample letter of two friends. */
export const PAL_SAMPLE_LETTER =
  "Чамтай найзууд болсноос хойш миний өдрүүд илүү хөгжилтэй болсон. Хамт инээж байсан, хамт төөрч байсан, хамт давж гарсан бүхнийг энд цуглууллаа. Чам шиг найзтай байгаадаа баярладаг шүү. Цаашдаа ч ингээд л хамт явъя.";

/** Couple or friends. Our own sample letter changes with the answer; a letter somebody wrote never does. */
export function withBond(d: MuseumData, bond: Bond, coupleLetter: string): MuseumData {
  const letter = isSampleLetter(d.letter, coupleLetter) ? (bond === "friends" ? PAL_SAMPLE_LETTER : coupleLetter) : d.letter;
  return { ...d, bond, letter, cast: bond === "friends" ? d.cast : undefined };
}

/** True for our own sample letter, as it reads now or as it read in earlier drafts. */
export function isSampleLetter(letter: string, sample: string): boolean {
  return [sample, OLD_SAMPLE_LETTER, PAL_SAMPLE_LETTER].some((own) => letter.trim() === own.trim());
}

/** Things a studio draft still says in our words rather than the couple's; publishing is allowed, but the buyer should know. */
export function untouchedParts(d: Pick<MuseumData, "start" | "letter">, defaults: { start: string; letter: string }): string[] {
  return [
    ...(d.start === defaults.start ? ["танилцсан өдөр"] : []),
    ...(isSampleLetter(d.letter, defaults.letter) ? ["захидал"] : []),
  ];
}

/** True while a quick demo still says something the couple did not write: their names, the date or the letter. */
export function needsFinalCheck(d: Pick<MuseumData, "him" | "her" | "start" | "letter">, defaults: { him: string; her: string; start: string; letter: string }): boolean {
  return !d.him.trim() || !d.her.trim() || !d.start || !d.letter.trim()
    || (d.him === defaults.him && d.her === defaults.her)
    || d.start === defaults.start
    || isSampleLetter(d.letter, defaults.letter);
}

/** The frames a batch of files goes into: the empty, non-uploading ones, in order, at most 12. */
export function batchTargets(frames: Frame[], count: number, busy?: ReadonlySet<number>): number[] {
  const out: number[] = [];
  for (let i = 0; i < frames.length && out.length < Math.min(count, 12); i++) {
    if (!frames[i]?.mediaUrl && !busy?.has(i)) out.push(i);
  }
  return out;
}

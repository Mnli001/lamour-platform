import type { Frame, MuseumData } from "@/lib/schema";

/*
 * The studio's rules, free of React and the browser: names to links, validation, preset fill.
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

/** Fills only untouched titles and descriptions with the gallery presets, in order. */
export function fillFineArt(frames: Frame[], presets: { title: string; desc: string }[], defaultDesc: string): Frame[] {
  return frames.map((f, i) => {
    const preset = presets[i % presets.length];
    return {
      ...f,
      title: f.title && !f.title.startsWith("Дурсамж #") ? f.title : preset.title,
      desc: f.desc && f.desc !== defaultDesc ? f.desc : preset.desc,
    };
  });
}

export function patchFrame(d: MuseumData, index: number, patch: Partial<Frame>): MuseumData {
  const frames = [...d.frames];
  frames[index] = { ...frames[index], ...patch } as Frame;
  return { ...d, frames };
}

export interface CheckItem {
  ok: boolean;
  label: string;
  fixStep: number;
}

/** What must be in place before publishing, and the step that fixes each. */
export function publishChecklist(d: MuseumData): CheckItem[] {
  const photoCount = d.frames.filter((f) => Boolean(f.mediaUrl)).length;
  return [
    { ok: Boolean(d.him.trim() && d.her.trim()), label: "Та хоёрын нэр", fixStep: 2 },
    { ok: Boolean(d.start), label: "Танилцсан өдөр", fixStep: 2 },
    { ok: d.letter.trim().length >= 20, label: "Захидал", fixStep: 2 },
    { ok: photoCount > 0, label: `Зураг, бичлэг (${photoCount} / 12)`, fixStep: 3 },
  ];
}

/** The frames a batch of files goes into: the empty, non-uploading ones, in order, at most 12. */
export function batchTargets(frames: Frame[], count: number, busy?: ReadonlySet<number>): number[] {
  const out: number[] = [];
  for (let i = 0; i < frames.length && out.length < Math.min(count, 12); i++) {
    if (!frames[i]?.mediaUrl && !busy?.has(i)) out.push(i);
  }
  return out;
}

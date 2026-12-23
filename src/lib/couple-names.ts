import { giftPeople } from "./feel.mjs";
import type { Role, Tier } from "./schema";

/* Names typed on the home page, handed to /try. Kept in this browser tab only, so they never land in a URL or a visit log. */
const KEY = "lamour-hero-choice";

export interface HeroChoice {
  him: string;
  her: string;
  tier: Tier;
}

export function saveHeroChoice(choice: HeroChoice) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(choice));
  } catch {}
}

/** Taken once: a later reload of /try shows what was typed there, not the older home page choice. */
export function takeHeroChoice(): HeroChoice | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || "null");
    sessionStorage.removeItem(KEY);
    if (!v || typeof v.him !== "string" || typeof v.her !== "string" || !["1d", "2d", "3d"].includes(v.tier)) return null;
    return { him: v.him.slice(0, 24), her: v.her.slice(0, 24), tier: v.tier };
  } catch {
    return null;
  }
}

/** What a chat shows under a gift's address, spoken to the person who receives it. It gives away neither the photos nor the version. */
export function giftPreview(gift: { him: string; her: string; creatorRole: Role }): { title: string; description: string } {
  const { to, from } = giftPeople(gift);
  const cut = (name: string) => (name.length > 40 ? `${name.slice(0, 39).trimEnd()}…` : name);
  return {
    title: to ? `${cut(to)}, энэ чамд` : "Энэ чамд",
    description: from ? `${cut(from)} чамд нэг юм бэлджээ.` : "Чамд нэг юм бэлджээ.",
  };
}

/** "12-р сарын 27-нд", by the clock of Ulaanbaatar; "" when the date is missing or wrong. */
export function dayInWords(iso: string | null | undefined): string {
  const at = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(at)) return "";
  const local = new Date(at + 8 * 3_600_000);
  return `${local.getUTCMonth() + 1}-р сарын ${local.getUTCDate()}-нд`;
}

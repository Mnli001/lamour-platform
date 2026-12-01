import { matchesMuseumContract } from "./museum-contract.mjs";
export { PRICES_MNT, isGiftSlug, LOOK_LIMITS, OPTIONAL_LOOK_LIMITS, TEXT_LIMITS } from "./museum-contract.mjs";

export type Tier = "1d" | "2d" | "3d";
export type Role = "him" | "her";
export type Look = Record<"skinHim" | "skinHer" | "hairHim" | "hairHer" | "dress" | "suit", number> &
  Partial<Record<"eyeHim" | "eyeHer" | "browHim" | "browHer" | "hairStyleHim" | "hairStyleHer" | "lipHer", number>>;
export type Frame = { title: string; date: string; desc: string } & (
  | { mediaType: null; mediaUrl: "" | null }
  | { mediaType: "image" | "video"; mediaUrl: string }
);
export interface Sculpture { title: string; sub: string; desc: string }
export interface MuseumData {
  v: 2;
  id: string;
  tier: Tier;
  slug: string;
  him: string;
  her: string;
  start: string;
  letter: string;
  creatorRole: Role;
  giftMode: boolean;
  look: Look;
  frames: Frame[];
  sculpt: Sculpture[];
}
export type PreviewMessage = { type: "lamour-data"; data: MuseumData };
export type PreviewReady = { type: "lamour-ready"; tier: Tier };

export function isMuseumData(value: unknown): value is MuseumData {
  return matchesMuseumContract(value);
}

export function parseMuseumData(value: unknown): MuseumData {
  if (!isMuseumData(value)) throw new TypeError("Музейн мэдээллийн бүтэц буруу байна.");
  return value;
}

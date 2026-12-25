import { matchesMuseumContract } from "./museum-contract.mjs";
export { PRICES_MNT, isGiftSlug, LOOK_LIMITS, OPTIONAL_LOOK_LIMITS, AVATAR_LIMITS, OUTFIT_LIMITS, AVATAR_MORPHS, avatarWithLook, appearanceKey, personOf } from "./museum-contract.mjs";

export type Tier = "1d" | "2d" | "3d";
export type Role = "him" | "her";
export type Bond = "couple" | "friends";
export type Cast = "mm" | "ff";
export type Look = Record<"skinHim" | "skinHer" | "hairHim" | "hairHer" | "dress" | "suit", number> &
  Partial<Record<"eyeHim" | "eyeHer" | "browHim" | "browHer" | "hairStyleHim" | "hairStyleHer" | "lipHer", number>>;
export type Morph = "height" | "build" | "head" | "faceWidth" | "jaw" | "cheek" | "eyeSize" | "eyeTilt" | "eyeGap" |
  "noseWidth" | "noseLength" | "lipFull" | "browHeight";
export interface Character {
  base: "m1" | "f1"; asset: 1; preset: number; skin: number; hairStyle: number; hairColor: number; eye: number;
  lid: number; brow: number; lip: number; beard: number; blush: number; outfit: number; morph: Record<Morph, number>;
}
export interface Avatar { v: 1; him: Character; her: Character }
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
  /** Who the two are to each other. Gifts made before friends existed have no bond and stay a couple's. */
  bond?: Bond;
  /** Two friends who are both men or both women. Without it: a man and a woman. */
  cast?: Cast;
  giftMode: boolean;
  look: Look;
  avatar?: Avatar;
  speechAudio?: string | null;
  ytMusic?: string | null;
  bgMusic?: string | null;
  bgMusicName?: string | null;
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

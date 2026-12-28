import type { MuseumData } from "./schema";
import { giftRoomCode, signMediaUrl } from "./media-guard";
import { getPublishedMuseumBySlug, hasFriendsRoom, list3dSlugs } from "./supabase";

/* The friends' room that comes with a 3D gift bought with it (hasFriendsRoom). Its code is worked out from the gift's address, so nothing about it is stored. */

const g = globalThis as unknown as { __lamourGiftRooms?: { slugs: Map<string, string>; readAt: number } };
const known = (g.__lamourGiftRooms ??= { slugs: new Map<string, string>(), readAt: 0 });
/** Somebody trying codes must not have the whole list read again every time. */
const READ_EVERY_MS = 5_000;

export function roomOfGift(slug: string): string {
  const code = giftRoomCode(slug);
  known.slugs.set(code, slug);
  return code;
}

/** The open 3D gift a room belongs to; null for a free room. */
export async function giftOfRoom(code: string): Promise<MuseumData | null> {
  if (!known.slugs.has(code) && Date.now() - known.readAt > READ_EVERY_MS) {
    known.readAt = Date.now();
    for (const slug of await list3dSlugs()) roomOfGift(slug);
  }
  const slug = known.slugs.get(code);
  const gift = slug ? await getPublishedMuseumBySlug(slug) : null;
  return gift?.tier === "3d" && (await hasFriendsRoom(gift.id)) ? gift : null;
}

/** What friends see of the gift: the names over the door and what hangs on the walls. Never its letter, its voice, its song or its address. */
export const roomView = (gift: MuseumData) => ({
  names: `${gift.him} & ${gift.her}`,
  frames: gift.frames.map((f) => (f.mediaUrl && f.mediaType ? { type: f.mediaType, url: signMediaUrl(f.mediaUrl), title: f.title } : null)),
});

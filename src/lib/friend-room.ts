/** How long friends can play together for free. It is counted from the second friend coming in, so waiting costs nothing. */
export const FREE_ROOM_MINUTES = 15;

/** The secret in the link of a friends' room. No 0/O and 1/I, so it can also be read out loud. */
export const ROOM_CODE_RE = /^[A-HJ-NP-Z2-9]{8}$/;
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 of them: a byte divides evenly

export function newRoomCode(): string {
  return [...crypto.getRandomValues(new Uint8Array(8))].map((b) => LETTERS[b % 32]).join("");
}

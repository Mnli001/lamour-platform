export const TIERS = ["1d", "2d", "3d"];
export const PRICES_MNT = Object.freeze({ "1d": 4900, "2d": 9900, "3d": 14900 });
export const LOOK_LIMITS = { skinHim: 5, skinHer: 5, hairHim: 5, hairHer: 5, dress: 8, suit: 6 };
export const OPTIONAL_LOOK_LIMITS = {
  eyeHim: 5,
  eyeHer: 5,
  browHim: 4,
  browHer: 4,
  hairStyleHim: 4,
  hairStyleHer: 4,
  lipHer: 4
};

export function isGiftSlug(value) {
  return typeof value === "string" && value.length <= 64 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

function record(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Generous caps, far above what the studio produces; they bound what one request can store.
export const TEXT_LIMITS = { id: 64, slug: 64, him: 80, her: 80, start: 10, letter: 20000, title: 200, date: 40, desc: 4000, sub: 200 };
function textFields(value, keys) {
  return record(value) && keys.every(key => typeof value[key] === "string" && value[key].length <= (TEXT_LIMITS[key] ?? 4000));
}

export function isMediaURL(value) {
  // quotes and parentheses are refused too, so a URL can never break out of a CSS url(...)
  if (typeof value !== "string" || !value || value.length > 2048 || /[\s\\<>"'()\x00-\x1f]/.test(value)) return false;
  if (value.startsWith("/")) return !value.startsWith("//");
  try {
    const url = new URL(value);
    if (url.username || url.password) return false;
    return url.protocol === "https:" ||
      (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  } catch {
    return false;
  }
}

function isFrame(frame) {
  if (!textFields(frame, ["title", "date", "desc"])) return false;
  if (frame.mediaType === null) return frame.mediaUrl === "" || frame.mediaUrl === null;
  return ["image", "video"].includes(frame.mediaType) && isMediaURL(frame.mediaUrl);
}

export function matchesMuseumContract(data) {
  if (!textFields(data, ["id", "slug", "him", "her", "start", "letter"])) return false;
  if (data.v !== 2 || !/^[\w-]{1,64}$/.test(data.id) || ["__proto__", "constructor", "prototype"].includes(data.id) || !TIERS.includes(data.tier)) return false;
  if (data.slug !== "" && !isGiftSlug(data.slug)) return false;
  if (!["him", "her"].includes(data.creatorRole) || typeof data.giftMode !== "boolean") return false;
  if (!record(data.look) || !Object.entries(LOOK_LIMITS).every(([key, limit]) =>
    Number.isInteger(data.look[key]) && data.look[key] >= 0 && data.look[key] < limit)) return false;
  if (!Object.entries(OPTIONAL_LOOK_LIMITS).every(([key, limit]) =>
    data.look[key] === undefined || (Number.isInteger(data.look[key]) && data.look[key] >= 0 && data.look[key] < limit))) return false;
  if (data.start !== "") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.start)) return false;
    const date = new Date(data.start + "T00:00:00Z");
    if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== data.start) return false;
  }
  return Array.isArray(data.frames) && data.frames.length === 12 && Array.from(data.frames).every(isFrame) &&
    Array.isArray(data.sculpt) && data.sculpt.length === 3 &&
    Array.from(data.sculpt).every(s => textFields(s, ["title", "sub", "desc"]));
}

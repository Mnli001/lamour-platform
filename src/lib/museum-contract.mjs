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

/* Character config v1. Integer fields index the template's palettes and styles; morphs are -1..1 offsets
   from the base mesh. Fields shared with `look` must mirror it, so 1D/2D and older readers stay correct. */
export const AVATAR_VERSION = 1;
export const AVATAR_BASES = { him: "m1", her: "f1" };
export const AVATAR_LIMITS = { preset: 12, skin: 5, hairStyle: 4, hairColor: 5, eye: 5, lid: 3, brow: 4, lip: 4, beard: 4, blush: 4 };
export const OUTFIT_LIMITS = { him: 6, her: 8 };
export const AVATAR_MORPHS = ["height", "build", "head", "faceWidth", "jaw", "cheek", "eyeSize", "eyeTilt", "eyeGap",
  "noseWidth", "noseLength", "lipFull", "browHeight"];
const AVATAR_KEYS = ["base", "asset", ...Object.keys(AVATAR_LIMITS), "outfit", "morph"];
// avatar field <- look field, per character
const MIRROR = {
  him: { skin: "skinHim", hairColor: "hairHim", hairStyle: "hairStyleHim", eye: "eyeHim", brow: "browHim", outfit: "suit" },
  her: { skin: "skinHer", hairColor: "hairHer", hairStyle: "hairStyleHer", eye: "eyeHer", brow: "browHer", lip: "lipHer", outfit: "dress" }
};

/** The avatar `look` describes (old gifts have no avatar), or `avatar` with its look-mirrored fields taken from `look`. */
export function avatarWithLook(look, avatar) {
  const out = { v: AVATAR_VERSION };
  for (const role of ["him", "her"]) {
    const prev = avatar?.[role];
    const c = { base: AVATAR_BASES[role], asset: 1, preset: 0, skin: 0, hairStyle: 0, hairColor: 0, eye: 0,
      lid: 1, brow: 0, lip: 0, beard: 0, blush: 0, outfit: 0, ...prev,
      morph: Object.fromEntries(AVATAR_MORPHS.map(k => [k, prev?.morph?.[k] ?? 0])) };
    for (const [a, l] of Object.entries(MIRROR[role])) c[a] = look[l] ?? 0;
    out[role] = c;
  }
  return out;
}

/** Two friends may both be men or both be women; without an answer the first is a man and the second a woman, as in every gift before. */
export const CASTS = ["mm", "ff"];
// the clothes of the one who is not a man in the first place or a woman in the second: the same number, another wardrobe,
// ordered so that two friends who chose nothing do not wear the same
const OTHER_WEAR = { him: [5, 6, 7, 2, 3, 4], her: [3, 4, 2, 5, 0, 1] };
const OWN_WEAR = { him: [0, 1, 2, 3, 4, 5], her: [0, 1, 2, 3, 4, 5, 6, 7] };
/** Who stands in one of the two places: a woman or not, the dresses or suits to choose from (places in that palette), and the one worn.
 * @param {{ bond?: string, cast?: string, look: Record<string, number> }} data @param {"him" | "her"} role @returns {{ fem: boolean, wardrobe: number[], wear: number }} */
export function personOf(data, role) {
  const same = data.bond === "friends" ? data.cast : undefined, chosen = data.look[role === "him" ? "suit" : "dress"];
  const fem = same ? same === "ff" : role === "her", wardrobe = (fem === (role === "her") ? OWN_WEAR : OTHER_WEAR)[role];
  return { fem, wardrobe, wear: wardrobe[chosen % wardrobe.length] };
}

/** Everything that decides how the two characters look, in a fixed key order: equal strings mean equal appearance. */
export function appearanceKey(data) {
  const av = data.avatar ?? avatarWithLook(data.look);
  return JSON.stringify(["him", "her"].map(role =>
    [...AVATAR_KEYS.slice(0, -1).map(k => av[role][k]), AVATAR_MORPHS.map(k => av[role].morph[k])]));
}

function isCharacter(c, role, look) {
  if (!record(c) || Object.keys(c).length !== AVATAR_KEYS.length || !AVATAR_KEYS.every(k => k in c)) return false;
  if (c.base !== AVATAR_BASES[role] || c.asset !== 1) return false;
  const limits = { ...AVATAR_LIMITS, outfit: OUTFIT_LIMITS[role] };
  if (!Object.entries(limits).every(([k, lim]) => Number.isInteger(c[k]) && c[k] >= 0 && c[k] < lim)) return false;
  if (role === "her" && c.beard !== 0) return false;
  if (!Object.entries(MIRROR[role]).every(([a, l]) => c[a] === (look[l] ?? 0))) return false;
  const m = c.morph;
  return record(m) && Object.keys(m).length === AVATAR_MORPHS.length &&
    AVATAR_MORPHS.every(k => typeof m[k] === "number" && m[k] >= -1 && m[k] <= 1);
}

function isAvatar(av, look) {
  return record(av) && Object.keys(av).length === 3 && av.v === AVATAR_VERSION &&
    isCharacter(av.him, "him", look) && isCharacter(av.her, "her", look);
}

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

export function isYouTubeRef(value) {
  if (typeof value !== "string") return false;
  const s = value.trim();
  if (!s || s.length > 256 || /[\s\\<>"'()\x00-\x1f]/.test(s)) return false;
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return true;
  try {
    const u = new URL(s.startsWith("http") ? s : "https://" + s);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const h = u.hostname.replace(/^www\./, "").toLowerCase();
    if (h === "youtu.be") return /^[a-zA-Z0-9_-]{11}$/.test(u.pathname.replace(/^\//, "").split("/")[0]);
    if (h === "youtube.com" || h === "m.youtube.com" || h === "music.youtube.com" || h === "youtube-nocookie.com") {
      const v = u.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return true;
      const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})/);
      return Boolean(m);
    }
    return false;
  } catch {
    return false;
  }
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
  if (data.bond !== undefined && !["couple", "friends"].includes(data.bond)) return false; // no bond: a couple, as in every gift before friends
  if (data.cast !== undefined && !CASTS.includes(data.cast)) return false;
  if (!["him", "her"].includes(data.creatorRole) || typeof data.giftMode !== "boolean") return false;
  if (!record(data.look) || !Object.entries(LOOK_LIMITS).every(([key, limit]) =>
    Number.isInteger(data.look[key]) && data.look[key] >= 0 && data.look[key] < limit)) return false;
  if (!Object.entries(OPTIONAL_LOOK_LIMITS).every(([key, limit]) =>
    data.look[key] === undefined || (Number.isInteger(data.look[key]) && data.look[key] >= 0 && data.look[key] < limit))) return false;
  if (data.avatar !== undefined && !isAvatar(data.avatar, data.look)) return false;
  if (data.speechAudio !== undefined && data.speechAudio !== null && data.speechAudio !== "" && !isMediaURL(data.speechAudio)) return false;
  if (data.ytMusic !== undefined && data.ytMusic !== null && data.ytMusic !== "" && !isYouTubeRef(data.ytMusic) &&
      !(typeof data.ytMusic === "string" && /^\/api\/media\/[a-zA-Z0-9_-]{1,81}\.mp3(?:\?e=\d+&s=[\w-]+)?$/.test(data.ytMusic))) return false;
  if (data.bgMusic !== undefined && data.bgMusic !== null && data.bgMusic !== "" &&
      !(typeof data.bgMusic === "string" && /^\/api\/media\/[a-zA-Z0-9_-]{1,81}\.(mp3|m4a|ogg|wav)(?:\?e=\d+&s=[\w-]+)?$/.test(data.bgMusic))) return false;
  if (data.bgMusicName !== undefined && data.bgMusicName !== null && (typeof data.bgMusicName !== "string" || data.bgMusicName.length > 120)) return false;
  if (data.start !== "") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.start)) return false;
    const date = new Date(data.start + "T00:00:00Z");
    if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== data.start) return false;
  }
  return Array.isArray(data.frames) && data.frames.length === 12 && Array.from(data.frames).every(isFrame) &&
    Array.isArray(data.sculpt) && data.sculpt.length === 3 &&
    Array.from(data.sculpt).every(s => textFields(s, ["title", "sub", "desc"]));
}

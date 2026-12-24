import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/*
 * Media access rules that need no database: file names, content checks, signed links, owner cookies.
 * Kept free of app imports so the tests can load it directly.
 */

/** A stored file name: time-random.ext, chosen by the server. Anything else is refused. */
export const MEDIA_NAME = /^[0-9]{10,16}-[0-9a-f]{16}\.(webp|jpg|png|gif|avif|mp4|webm|mov|mp3|m4a|ogg|wav|weba)$/;
// files uploaded before Phase 3 were named the same way; older ones (if any) only need to be safe
const LEGACY_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,80}\.(webp|jpg|jpeg|png|gif|avif|mp4|m4v|webm|mov|mp3|m4a|ogg|wav|weba)$/;

export function isMediaName(name: string): boolean {
  return MEDIA_NAME.test(name) || LEGACY_NAME.test(name);
}

export function newMediaName(ext: string): string {
  return `${Date.now()}-${randomBytes(8).toString("hex")}${ext}`;
}

/**
 * This site's own media link, with or without the signature it was once given. mediaNamesIn (who owns the file) and
 * signMediaUrl (who may open it) must read links the same way, or a draft could get a link to a file that was never checked.
 */
const OWN_MEDIA = /^\/api\/media\/([^/?#]+)(?:\?[^#]*)?$/;

/** The stored names a museum's frames and speech audio point at (only this site's own media). */
export function mediaNamesIn(draft: { frames?: { mediaUrl?: string | null }[]; speechAudio?: string | null; ytMusic?: string | null; bgMusic?: string | null }): string[] {
  const names = new Set<string>();
  for (const f of draft.frames || []) {
    const m = OWN_MEDIA.exec(f?.mediaUrl || "");
    if (m && isMediaName(m[1])) names.add(m[1]);
  }
  for (const audio of [draft.speechAudio, draft.ytMusic, draft.bgMusic]) {
    const match = OWN_MEDIA.exec(audio || "");
    if (match && isMediaName(match[1])) names.add(match[1]);
  }
  return [...names];
}

/* ---------- content checks ---------- */

/** The first bytes must match the claimed type, so a renamed page or script is never stored as media. */
export function sniffMatches(head: Buffer, mime: string): boolean {
  const hex = head.subarray(0, 12).toString("hex");
  const ascii = head.subarray(0, 12).toString("latin1");
  const box = ascii.slice(4, 8), brand = ascii.slice(8, 12);
  switch (mime) {
    case "image/jpeg": return hex.startsWith("ffd8ff");
    case "image/png": return hex.startsWith("89504e470d0a1a0a");
    case "image/gif": return ascii.startsWith("GIF87a") || ascii.startsWith("GIF89a");
    case "image/webp": return ascii.startsWith("RIFF") && brand === "WEBP";
    case "image/avif": return box === "ftyp" && /^avi[fs]$/.test(brand);
    case "video/webm":
    case "audio/webm": return hex.startsWith("1a45dfa3");
    case "video/mp4":
    case "video/quicktime": return box === "ftyp" && !/^avi[fs]$/.test(brand) || ["moov", "mdat", "wide", "free"].includes(box);
    case "audio/mpeg": return ascii.startsWith("ID3") || (head.length >= 2 && head[0] === 0xff && (head[1] & 0xe0) === 0xe0);
    case "audio/mp4":
    case "audio/x-m4a": return box === "ftyp" || ["moov", "mdat", "wide", "free"].includes(box);
    case "audio/aac": return (head.length >= 2 && head[0] === 0xff && (head[1] & 0xf0) === 0xf0) || box === "ftyp";
    case "audio/ogg": return ascii.startsWith("OggS");
    case "audio/wav":
    case "audio/x-wav": return ascii.startsWith("RIFF") && brand === "WAVE";
    default: return false;
  }
}

/** Width and height from an image header, or null when the header cannot be read. */
export function imageSize(buf: Buffer, mime: string): { width: number; height: number } | null {
  try {
    if (mime === "image/png") return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    if (mime === "image/gif") return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
    if (mime === "image/webp") {
      const kind = buf.toString("latin1", 12, 16);
      if (kind === "VP8 ") return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
      if (kind === "VP8L") {
        const b = buf.readUInt32LE(21);
        return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
      }
      if (kind === "VP8X") return { width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
      return null;
    }
    if (mime === "image/jpeg") {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) return null;
        const marker = buf[i + 1];
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
        // start-of-frame markers carry the size (C4 = Huffman table, C8/CC = not frames)
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
          return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
        }
        i += 2 + buf.readUInt16BE(i + 2);
      }
      return null;
    }
  } catch {
    return null;
  }
  return null; // avif: its size sits deep in the container; the type and byte limits still apply
}

/** Larger images are refused: decoding them would exhaust a phone's memory (decompression bombs). */
export const MAX_IMAGE_PIXELS = 50_000_000;
export const MAX_IMAGE_SIDE = 12_000;

/* ---------- signed links and owner cookies ---------- */

function secret(): string {
  const s = process.env.MEDIA_SIGNING_SECRET || "";
  if (s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") throw new Error("MEDIA_SIGNING_SECRET (32+ тэмдэгт) тохируулагдаагүй байна.");
  return "lamour-development-media-secret-not-for-production";
}
const mac = (data: string) => createHmac("sha256", secret()).update(data).digest("hex");
/**
 * The friends' room of a 3D gift: always the same letters for the same gift, and nobody can work them out from its address,
 * nor the address from them. The address opens the letter; this one opens only the room.
 */
const ROOM_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const giftRoomCode = (slug: string) => [...createHmac("sha256", secret()).update(`room:${slug}`).digest().subarray(0, 8)].map(b => ROOM_LETTERS[b % 32]).join("");
function same(a: string, b: string): boolean {
  const x = createHash("sha256").update(a).digest(), y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y);
}

/** Recipient links last a few hours, rounded to the hour so a browser can cache them meanwhile. */
export const SIGNED_HOURS = 6;
export function signMediaUrl(url: string, now = Date.now()): string {
  const m = OWN_MEDIA.exec(url);
  if (!m) return url;
  const e = Math.ceil((now + SIGNED_HOURS * 3_600_000) / 3_600_000) * 3600;
  return `/api/media/${m[1]}?e=${e}&s=${mac(`media:${m[1]}:${e}`)}`;
}
export function signatureValid(name: string, e: string | null, s: string | null, now = Date.now()): boolean {
  if (!e || !s || !/^\d{9,11}$/.test(e) || Number(e) * 1000 < now) return false;
  return same(s, mac(`media:${name}:${e}`));
}

/** A museum's owner gets a cookie (after proving the edit token) that opens that museum's draft media. */
export function ownerCookieName(museumId: string): string {
  return `lmo_${createHash("sha256").update(museumId).digest("hex").slice(0, 16)}`;
}
export function ownerCookieValue(museumId: string): string {
  return mac(`owner:${museumId}`);
}
export function ownerCookieValid(museumId: string, value: string | undefined): boolean {
  return Boolean(value) && same(value!, ownerCookieValue(museumId));
}
export function ownerCookieHeader(museumId: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${ownerCookieName(museumId)}=${ownerCookieValue(museumId)}; Path=/api/media; Max-Age=${60 * 86400}; HttpOnly; SameSite=Lax${secure}`;
}

import { CARDS, type CardId } from "./gift-card-designs";
import { H, READ, W } from "./gift-card-kit";
import type { Tier } from "./schema";

const images = new Map<string, Promise<HTMLImageElement>>();
export function loadCardImage(src: string): Promise<HTMLImageElement> {
  const known = images.get(src);
  if (known) return known;
  const img = new Image();
  const ready = new Promise<HTMLImageElement>((resolve, reject) => {
    img.onload = () => resolve(img);
    img.onerror = () => {
      images.delete(src);
      reject(new Error(`Gift card picture failed: ${src}`));
    };
  });
  img.src = src;
  images.set(src, ready);
  return ready;
}

/** A photo picked from the phone, made small enough to be drawn quickly. It stays in this browser. */
export async function readCardPhoto(file: File): Promise<HTMLImageElement> {
  const open = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("This photo cannot be opened"));
      img.src = src;
    });
  const url = URL.createObjectURL(file);
  try {
    const img = await open(url);
    const k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No canvas");
    // a see-through picture gets paper behind it, not black
    ctx.fillStyle = "#fffaf0";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await open(canvas.toDataURL("image/jpeg", 0.92));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Two names on one line while they are short; a longer pair stands on two, the "&" beginning the second. */
function nameLines(him: string, her: string): string[] {
  const names = [him.trim(), her.trim()].filter(Boolean);
  if (names.length < 2) return names;
  return names.join("").length <= 9 ? [names.join(" & ")] : [names[0], `& ${names[1]}`];
}

export interface RenderGiftCardParams {
  /** Destination encoded inside the QR code. */
  qrUrl: string;
  /** The address printed small on the card (defaults to qrUrl without protocol). */
  displayUrl?: string;
  him: string;
  her: string;
  start?: string;
  /** whose world the card shows */
  tier: Tier;
  card: CardId;
  /** a photo of their own for the cards that have a place for one; it never leaves the device */
  photo?: HTMLImageElement | null;
  /** which part of that photo stays, 0..1 */
  focus?: number | null;
  /** 1 for the card itself, less for the small ones it is chosen by */
  scale?: number;
}

/**
 * Renders the 1800x1200 card, printed to its very edge, and returns a JPEG data URL. Each card carries the two names,
 * the day it began, and the code that opens the gift.
 */
export async function renderGiftCardDataUrl(params: RenderGiftCardParams): Promise<string> {
  const { qrUrl, displayUrl, him, her, start, tier, scale = 1 } = params;
  const card = CARDS.find((c) => c.id === params.card) ?? CARDS[0];
  const own = card.photo ? params.photo : null;
  const css = getComputedStyle(document.documentElement);
  const display = `${css.getPropertyValue("--font-display").trim() || "Georgia"}, Georgia, serif`;
  const sans = `${css.getPropertyValue("--font-sans").trim() || "sans-serif"}, sans-serif`;
  const names = nameLines(him, her);
  const since = start ? `${start.replaceAll("-", ".")} өдрөөс хамтдаа` : "";

  // everything is loaded first: from the first stroke to the last nothing waits
  const [picture, QRCode] = await Promise.all([
    own ?? loadCardImage(card.picture(tier)),
    import("qrcode").then((m) => m.default),
    // a face nothing on the page has used yet would silently become Georgia here
    Promise.all([document.fonts.load(`italic 600 100px ${display}`, `${names.join("")}&${READ.join("")}`), document.fonts.load(`500 30px ${sans}`, "0123 өдрөөс"), document.fonts.load(`400 30px ${sans}`, "lamour/s"), document.fonts.ready]).catch(() => {}),
  ]);

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.scale(scale, scale);
  ctx.imageSmoothingQuality = "high";
  card.draw({
    ctx,
    scale,
    picture,
    own: Boolean(own),
    focus: params.focus ?? null,
    qr: QRCode.create(qrUrl, { errorCorrectionLevel: "Q" }).modules,
    tier,
    names,
    since,
    address: (displayUrl || qrUrl).replace(/^https?:\/\//, ""),
    serif: (size) => `italic 600 ${size}px ${display}`,
    sans: (size, weight = 400) => `${weight} ${size}px ${sans}`,
  });
  const url = canvas.toDataURL("image/jpeg", scale < 1 ? 0.86 : 0.94);
  // gives the memory back at once: phones are short of it
  canvas.width = canvas.height = 0;
  return url;
}

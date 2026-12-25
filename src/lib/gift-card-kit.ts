import type { Tier } from "./schema";

/** What every gift card is drawn with: the paper, the names, the code. The cards themselves are in gift-card-designs. */

export const W = 1800;
export const H = 1200;
export const INK = "#2a0d14";
export const WINE = "#8a2038";
export const CREAM = "#fffaf0";
export type Metal = readonly [string, string, string];
export const GOLD: Metal = ["#e6c67c", "#b58638", "#8d6122"];
export const GOLD_LIGHT: Metal = ["#fff0c4", "#efd08a", "#d3a655"];

/** Everything a card is drawn from, loaded before the first stroke. */
export interface Kit {
  ctx: CanvasRenderingContext2D;
  /** how much smaller than 1800x1200 the canvas is: shadows do not shrink by themselves */
  scale: number;
  /** the world of the gift, a bouquet, or a photo of their own */
  picture: HTMLImageElement;
  /** the picture is their own photo */
  own: boolean;
  /** which part of their own photo stays where it does not fit (0..1, along the side that is cut); the usual place if not moved */
  focus: number | null;
  qr: Modules;
  tier: Tier;
  names: string[];
  since: string;
  address: string;
  /** the serif, italic, at a size */
  serif: (size: number) => string;
  sans: (size: number, weight?: number) => string;
}

/** Fills the box with the picture; `fx`, `fy` (0..1) say which part of what is cut off stays. */
export function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, fx: number, fy: number, close = 1) {
  const k = Math.max(w / img.width, h / img.height) * close;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(img, x + (w - img.width * k) * fx, y + (h - img.height * k) * fy, img.width * k, img.height * k);
  ctx.restore();
}

/** The largest size, down to a floor, at which every line fits. */
export function fitText(ctx: CanvasRenderingContext2D, lines: string[], font: (size: number) => string, max: number, maxWidth: number, min = 20): number {
  let size = max;
  for (; size > min; size -= 2) {
    ctx.font = font(size);
    if (lines.every((l) => ctx.measureText(l).width <= maxWidth)) break;
  }
  ctx.font = font(size);
  return size;
}

export function traceArch(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const r = w / 2;
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + r);
  ctx.arc(x + r, y + r, r, Math.PI, 0, false);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}

export function goldAcross(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c: Metal) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, c[0]);
  g.addColorStop(0.4, c[1]);
  g.addColorStop(0.7, c[0]);
  g.addColorStop(1, c[2]);
  return g;
}

/** The heart as a path, `w` wide, standing on (cx, top). */
export function traceHeart(ctx: CanvasRenderingContext2D, cx: number, top: number, w: number) {
  const u = w / 2;
  ctx.beginPath();
  ctx.moveTo(cx, top + u * 0.42);
  ctx.bezierCurveTo(cx - u * 0.28, top - u * 0.16, cx - u, top - u * 0.1, cx - u, top + u * 0.56);
  ctx.bezierCurveTo(cx - u, top + u * 1.08, cx - u * 0.42, top + u * 1.4, cx, top + u * 1.78);
  ctx.bezierCurveTo(cx + u * 0.42, top + u * 1.4, cx + u, top + u * 1.08, cx + u, top + u * 0.56);
  ctx.bezierCurveTo(cx + u, top - u * 0.1, cx + u * 0.28, top - u * 0.16, cx, top + u * 0.42);
  ctx.closePath();
}

export function shadow(k: Kit, color: string, blur: number, x = 0, y = 0) {
  k.ctx.shadowColor = color;
  k.ctx.shadowBlur = blur * k.scale;
  k.ctx.shadowOffsetX = x * k.scale;
  k.ctx.shadowOffsetY = y * k.scale;
}

/** The same scatter every time: a card must not change between looking at it and saving it. */
export function dice(seed: number) {
  let a = seed;
  return () => {
    a = (a * 16807) % 2147483647;
    return a / 2147483647;
  };
}

/** Fills the card from corner to corner, with a grain too fine to notice. */
export function drawPaper(ctx: CanvasRenderingContext2D, top: string, bottom: string, grain = "rgba(120,80,50,0.04)") {
  const paper = ctx.createLinearGradient(0, 0, W, H);
  paper.addColorStop(0, top);
  paper.addColorStop(1, bottom);
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = grain;
  for (let i = 0; i < 1400; i++) ctx.fillRect((i * 7919) % W, (i * 6271) % H, 2, 2);
}

/** Light that falls on a spot and fades out in its own colour. `rgb` is "r,g,b". */
export function drawGlow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, alpha: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${alpha})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

export function drawHeart(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, color: string | CanvasGradient) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0.35);
  ctx.bezierCurveTo(-0.55, -0.1, -1.05, 0.45, 0, 1.15);
  ctx.bezierCurveTo(1.05, 0.45, 0.55, -0.1, 0, 0.35);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Draws the official L'AMOUR arched L'A monogram crest cleanly at (x, y) with width `size`. */
export function drawLamourCrest(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, foil: Metal) {
  const s = size / 80;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);

  const grad = ctx.createLinearGradient(0, 0, 80, 82);
  grad.addColorStop(0, foil[0]);
  grad.addColorStop(0.5, foil[1]);
  grad.addColorStop(1, foil[2]);
  ctx.strokeStyle = grad;

  // Outer museum arch
  ctx.lineWidth = 2.0;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke(new Path2D("M12 76V34C12 18.5 24.5 6 40 6C55.5 6 68 18.5 68 34V76H12Z"));

  // Inner arch hairline
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 0.9;
  ctx.stroke(new Path2D("M16.5 72V35C16.5 21.8 27 11 40 11C53 11 63.5 21.8 63.5 35V72"));
  ctx.restore();

  // Interlocking Serif L
  ctx.lineWidth = 2.6;
  ctx.lineCap = "square";
  ctx.stroke(new Path2D("M26 27H32.5M29.2 27V57H43.5V52.5"));

  // Delicate apostrophe
  ctx.lineWidth = 1.9;
  ctx.lineCap = "round";
  ctx.stroke(new Path2D("M36.5 24.5C37.3 25.8 36.8 27.8 35.4 29"));

  // Interlocking Serif A
  ctx.lineWidth = 2.4;
  ctx.lineCap = "square";
  ctx.stroke(new Path2D("M36 57L46.5 29L56.5 57M39.8 47.5H52.5M33.5 57H39M53.5 57H59"));

  ctx.restore();
}

export type Modules = { size: number; get: (row: number, col: number) => number };

/** The code in whole squares, dark on light, with a heart in its middle. The clear rim around it is the caller's paper. */
export function drawCode(ctx: CanvasRenderingContext2D, qr: Modules, x: number, y: number, size: number) {
  const cell = size / qr.size;
  ctx.fillStyle = INK;
  for (let r = 0; r < qr.size; r++) {
    for (let c = 0; c < qr.size; c++) {
      if (!qr.get(r, c)) continue;
      const x0 = Math.round(x + c * cell);
      const y0 = Math.round(y + r * cell);
      ctx.fillRect(x0, y0, Math.round(x + (c + 1) * cell) - x0, Math.round(y + (r + 1) * cell) - y0);
    }
  }
  const cx = x + size / 2;
  const cy = y + size / 2;
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.082, 0, Math.PI * 2);
  ctx.fill();
  drawHeart(ctx, cx, cy - size * 0.043, size * 0.056, WINE);
}

/** The code on its own light sheet. (x, y) is the corner of the code, the sheet is `pad` wider on each side. */
export function drawCodeSheet(k: Kit, x: number, y: number, size: number, pad = 32, line?: string | CanvasGradient) {
  const { ctx } = k;
  ctx.save();
  if (!line) shadow(k, "rgba(40,10,20,0.3)", 40, 0, 16);
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.roundRect(x - pad, y - pad, size + pad * 2, size + pad * 2, 28);
  ctx.fill();
  ctx.restore();
  if (line) {
    ctx.strokeStyle = line;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  drawCode(ctx, k.qr, x, y, size);
}

/** The address in short lines, the gift's own part from the second on, so that it can be read off a small card and typed. */
export function drawAddress(k: Kit, x: number, bottom: number, maxWidth: number, color = "rgba(42,13,20,0.68)") {
  const { ctx } = k;
  const cut = k.address.lastIndexOf("/") + 1;
  let lines: string[] = [];
  let size = 28;
  for (; size > 12; size -= 1) {
    ctx.font = k.sans(size);
    lines = [k.address.slice(0, cut)];
    let line = "";
    // a long one goes on after a hyphen
    for (const part of k.address.slice(cut).match(/[^-]+-?/g) ?? []) {
      if (line && ctx.measureText(line + part).width > maxWidth) {
        lines.push(line);
        line = "";
      }
      line += part;
    }
    lines.push(line);
    if (lines.length <= 3 && lines.every((l) => ctx.measureText(l).width <= maxWidth)) break;
  }
  ctx.fillStyle = color;
  lines.forEach((l, i) => ctx.fillText(l, x, bottom - (lines.length - 1 - i) * size * 1.25));
}

/** The address on one line. */
export function drawAddressLine(k: Kit, x: number, y: number, maxWidth: number, color = "rgba(42,13,20,0.66)") {
  fitText(k.ctx, [k.address], (s) => k.sans(s), 26, maxWidth, 12);
  k.ctx.fillStyle = color;
  k.ctx.fillText(k.address, x, y);
}

export const READ = ["Утасныхаа камераар", "уншуулаарай"];

/** What to do with the code, in two lines from `y` down. */
export function drawRead(k: Kit, x: number, y: number, maxWidth: number, color = INK, max = 50) {
  const size = fitText(k.ctx, READ, k.serif, max, maxWidth);
  k.ctx.fillStyle = color;
  k.ctx.fillText(READ[0], x, y);
  k.ctx.fillText(READ[1], x, y + size * 1.08);
}

/** Names, one under another, around `middleY`. Returns where the last line stands. */
export function drawNames(k: Pick<Kit, "ctx" | "names" | "serif">, x: number, middleY: number, max: number, maxWidth: number): number {
  const size = fitText(k.ctx, k.names, k.serif, max, maxWidth, 22);
  const step = size * 0.96;
  const first = middleY - ((k.names.length - 1) * step) / 2 + size * 0.28;
  k.names.forEach((line, i) => k.ctx.fillText(line, x, first + i * step));
  return first + (k.names.length - 1) * step;
}

/** The names on one line wherever they can still be large there, else on two. */
export function drawNamesAcross(k: Kit, x: number, middleY: number, max: number, maxWidth: number): number {
  const joined = [k.names.join(" ")];
  if (fitText(k.ctx, joined, k.serif, max, maxWidth, 22) >= max * 0.5) return drawNames({ ...k, names: joined }, x, middleY, max, maxWidth);
  return drawNames(k, x, middleY, max * 0.64, maxWidth);
}

export function drawSince(k: Kit, x: number, y: number, color: string, size = 38) {
  if (!k.since) return;
  k.ctx.fillStyle = color;
  k.ctx.font = k.sans(size, 500);
  k.ctx.fillText(k.since, x, y);
}

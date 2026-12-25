import {
  CREAM, GOLD, GOLD_LIGHT, H, INK, W, WINE,
  dice, drawAddress, drawAddressLine, drawCode, drawCodeSheet, drawCover, drawGlow, drawHeart, drawLamourCrest, drawNames,
  drawNamesAcross, drawPaper, drawRead, drawSince, fitText, goldAcross, shadow, traceArch, traceHeart, type Kit, type Metal,
} from "./gift-card-kit";
import type { Tier } from "./schema";

export type CardId = "window" | "night" | "polaroid" | "heart" | "ticket" | "peony" | "rose" | "tulip" | "sakura" | "letter" | "moon" | "snow" | "velvet" | "simple";

export interface CardDesign {
  id: CardId;
  label: string;
  /** it has a place for a photo of their own */
  photo?: boolean;
  picture: (tier: Tier) => string;
  draw: (k: Kit) => void;
}

const tall = (t: Tier) => `/hero/live-${t}-tall-lit.webp?v=2`;
const wide = (t: Tier) => `/hero/live-${t}-wide-lit.webp?v=2`;
const flower = (name: string) => () => `/hero/flower-${name}.webp`;

/** Where the world of each version stands in its pictures: how close to look, and which part (0..1 across and down) stays. */
type Look = [close: number, x: number, y: number];
const TALL: Record<Tier, Look> = { "1d": [1.2, 0.5, 0.42], "2d": [1.22, 0.36, 0.34], "3d": [1.06, 0.5, 0.45] };
const SQUARE: Record<Tier, Look> = { "1d": [1, 0.5, 0.45], "2d": [1, 0.5, 0.34], "3d": [1, 0.5, 0.46] };
const WORLD_X: Record<Tier, number> = { "1d": 0.44, "2d": 0.49, "3d": 0.49 };

/** The picture in its frame. Of their own photo the upper middle stays, where faces are. */
function fill(k: Kit, look: Record<Tier, Look>, x: number, y: number, w: number, h: number) {
  const [close, fx, fy] = k.own ? [1, k.focus ?? 0.5, k.focus ?? 0.35] : look[k.tier];
  drawCover(k.ctx, k.picture, x, y, w, h, fx, fy, close);
}

/** An arched window on cream paper, and the world of the gift behind it. */
function drawWindow(k: Kit) {
  const { ctx } = k;
  drawPaper(ctx, "#fffcf5", "#f6ecda");
  const [x, y, w] = [96, 84, 640];
  const h = H - y * 2;
  const gold = goldAcross(ctx, x, y, w, h, GOLD);
  ctx.save();
  shadow(k, "rgba(60,25,20,0.35)", 46, 10, 22);
  traceArch(ctx, x, y, w, h);
  ctx.fillStyle = "#1a0a20";
  ctx.fill();
  ctx.restore();
  ctx.save();
  traceArch(ctx, x, y, w, h);
  ctx.clip();
  fill(k, TALL, x, y, w, h);
  ctx.restore();
  ctx.strokeStyle = gold;
  ctx.lineWidth = 7;
  traceArch(ctx, x, y, w, h);
  ctx.stroke();
  ctx.lineWidth = 2;
  traceArch(ctx, x - 18, y - 18, w + 36, h + 36);
  ctx.stroke();

  const left = 846;
  const right = W - 104;
  drawLamourCrest(ctx, right - 84, 88, 84, GOLD);
  ctx.textAlign = "left";
  ctx.fillStyle = INK;
  const base = drawNames(k, left, 370, 200, right - left);
  drawSince(k, left + 4, base + 104, WINE);
  const code = 372;
  const codeX = right - 30 - code;
  drawCodeSheet(k, codeX, H - 114 - code, code, 30, gold);
  drawRead(k, left + 2, H - 240, codeX - 70 - left);
  drawAddress(k, left + 4, H - 92, codeX - 60 - left);
}

/** The gift's world at night from edge to edge: the names in its sky, the code on a lit door. */
function drawNight(k: Kit) {
  const { ctx } = k;
  const midX = 610;
  if (k.own) {
    ctx.fillStyle = "#1a080f";
    ctx.fillRect(0, 0, W, H);
    drawCover(ctx, k.picture, 0, 0, 1330, H, k.focus ?? 0.5, k.focus ?? 0.35);
    const edge = ctx.createLinearGradient(1000, 0, 1330, 0);
    edge.addColorStop(0, "rgba(26,8,15,0)");
    edge.addColorStop(1, "rgba(26,8,15,1)");
    ctx.fillStyle = edge;
    ctx.fillRect(1000, 0, 332, H);
  } else {
    const size = Math.max(W / k.picture.width, H / k.picture.height);
    const across = k.picture.width * size;
    ctx.drawImage(k.picture, Math.min(0, Math.max(W - across, midX - across * WORLD_X[k.tier])), 0, across, k.picture.height * size);
  }
  const dusk = (x0: number, y0: number, x1: number, y1: number, alpha: number) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, "rgba(12,5,26,0)");
    g.addColorStop(1, `rgba(12,5,26,${alpha})`);
    ctx.fillStyle = g;
    ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) || W, Math.abs(y1 - y0) || H);
  };
  dusk(0, 560, 0, 0, 0.72);
  dusk(980, 0, W, 0, 0.6);
  dusk(0, H - 260, 0, H, 0.8);

  ctx.textAlign = "center";
  ctx.save();
  ctx.fillStyle = goldAcross(ctx, 100, 80, 1000, 260, GOLD_LIGHT);
  shadow(k, "rgba(255,196,96,0.75)", 34);
  drawNamesAcross(k, midX, 190, 190, 1000);
  ctx.restore();
  drawSince(k, midX, H - 76, CREAM);

  const [w, y] = [500, 96];
  const x = W - 96 - w;
  const h = H - y * 2;
  const mid = x + w / 2;
  ctx.save();
  shadow(k, "rgba(255,190,96,0.6)", 90);
  traceArch(ctx, x, y, w, h);
  const door = ctx.createLinearGradient(0, y, 0, y + h);
  door.addColorStop(0, "#fffdf7");
  door.addColorStop(1, "#fbeed4");
  ctx.fillStyle = door;
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = goldAcross(ctx, x, y, w, h, GOLD);
  ctx.lineWidth = 2.5;
  traceArch(ctx, x + 16, y + 16, w - 32, h - 32);
  ctx.stroke();
  drawLamourCrest(ctx, mid - 46, y + 82, 92, GOLD);
  drawCode(ctx, k.qr, mid - 192, y + 250, 384);
  drawRead(k, mid, y + 738, w - 80);
  drawAddress(k, mid, y + h - 62, w - 84);
}

/** An instant photo on a table in daylight, with the day written under it. */
function drawPolaroid(k: Kit) {
  const { ctx } = k;
  drawPaper(ctx, "#f3eadc", "#dccbb4", "rgba(110,80,50,0.07)");
  drawGlow(ctx, 420, 160, 1100, "255,252,240", 0.75);
  const sheet = (angle: number, picture: boolean) => {
    ctx.save();
    ctx.translate(500, 596);
    ctx.rotate(angle);
    ctx.save();
    shadow(k, "rgba(70,40,25,0.36)", 44, 12, 26);
    ctx.fillStyle = "#fffefa";
    ctx.fillRect(-390, -480, 780, 940);
    ctx.restore();
    ctx.fillStyle = "#d8c6ad";
    ctx.fillRect(-342, -432, 684, 700);
    if (picture) {
      fill(k, SQUARE, -342, -432, 684, 700);
      ctx.textAlign = "center";
      if (k.since) {
        ctx.fillStyle = "#5a2a33";
        fitText(ctx, [k.since], k.serif, 60, 640);
        ctx.fillText(k.since, 0, 386);
      } else drawHeart(ctx, 0, 322, 56, WINE);
      ctx.fillStyle = "rgba(236,205,170,0.82)";
      ctx.rotate(-0.04);
      ctx.fillRect(-120, -520, 240, 74);
    }
    ctx.restore();
  };
  sheet(0.085, false);
  sheet(-0.055, true);

  const mid = 1370;
  ctx.textAlign = "center";
  ctx.fillStyle = INK;
  drawNames(k, mid, 300, 156, 700);
  drawCodeSheet(k, mid - 190, 530, 380);
  drawRead(k, mid, 1018, 640);
  drawAddressLine(k, mid, 1136, 640);
}

/** A heart cut out of red paper. */
function drawHeartCard(k: Kit) {
  const { ctx } = k;
  drawPaper(ctx, "#c93a52", "#84162f", "rgba(255,220,210,0.05)");
  drawGlow(ctx, 520, 420, 900, "255,170,160", 0.4);
  const [cx, top, w] = [520, 150, 900];
  ctx.save();
  shadow(k, "rgba(60,0,15,0.5)", 60, 0, 28);
  traceHeart(ctx, cx, top, w);
  ctx.strokeStyle = CREAM;
  ctx.lineJoin = "round";
  ctx.lineWidth = 44;
  ctx.stroke();
  ctx.restore();
  ctx.save();
  traceHeart(ctx, cx, top, w);
  ctx.clip();
  fill(k, { "1d": [1.05, 0.5, 0.46], "2d": [1.05, 0.4, 0.36], "3d": [1.05, 0.5, 0.5] }, cx - w / 2, top - 40, w, w);
  ctx.restore();
  const mid = 1390;
  ctx.textAlign = "center";
  ctx.fillStyle = CREAM;
  const base = drawNames(k, mid, 268, 164, 680);
  drawSince(k, mid, base + 86, "#ffdcc9");
  drawCodeSheet(k, mid - 190, 566, 380);
  drawRead(k, mid, 1040, 640, CREAM, 46);
  drawAddressLine(k, mid, 1146, 640, "rgba(255,244,235,0.86)");
}

/** A ticket for a journey back, with its stub. */
function drawTicket(k: Kit) {
  const { ctx } = k;
  drawPaper(ctx, "#eab9ad", "#cf8e88", "rgba(255,240,230,0.06)");
  drawGlow(ctx, 500, 200, 1100, "255,238,224", 0.6);
  const [x, y, w, h, tear, r] = [84, 120, W - 168, H - 240, 1192, 44];
  const outline = () => {
    ctx.beginPath();
    ctx.moveTo(x + 40, y);
    ctx.lineTo(tear - r, y);
    ctx.arc(tear, y, r, Math.PI, 0, true);
    ctx.lineTo(x + w - 40, y);
    ctx.arcTo(x + w, y, x + w, y + 40, 40);
    ctx.lineTo(x + w, y + h - 40);
    ctx.arcTo(x + w, y + h, x + w - 40, y + h, 40);
    ctx.lineTo(tear + r, y + h);
    ctx.arc(tear, y + h, r, 0, Math.PI, true);
    ctx.lineTo(x + 40, y + h);
    ctx.arcTo(x, y + h, x, y + h - 40, 40);
    ctx.lineTo(x, y + 40);
    ctx.arcTo(x, y, x + 40, y, 40);
    ctx.closePath();
  };
  ctx.save();
  shadow(k, "rgba(90,25,30,0.4)", 54, 0, 26);
  outline();
  ctx.fillStyle = CREAM;
  ctx.fill();
  ctx.restore();
  ctx.save();
  outline();
  ctx.clip();
  fill(k, k.own ? SQUARE : { "1d": [1, 0.47, 0.5], "2d": [1, 0.48, 0.5], "3d": [1, 0.49, 0.6] }, x, y, tear - x, 474);
  ctx.restore();
  ctx.save();
  ctx.setLineDash([2, 22]);
  ctx.lineCap = "round";
  ctx.lineWidth = 9;
  ctx.strokeStyle = "#cf948c";
  ctx.beginPath();
  ctx.moveTo(tear, y + r + 26);
  ctx.lineTo(tear, y + h - r - 14);
  ctx.stroke();
  ctx.restore();

  ctx.textAlign = "left";
  ctx.fillStyle = INK;
  const base = drawNamesAcross(k, x + 64, 772, 150, tear - x - 130);
  ctx.strokeStyle = "rgba(138,32,56,0.3)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 66, Math.max(base + 50, 866));
  ctx.lineTo(tear - 70, Math.max(base + 50, 866));
  ctx.stroke();
  ctx.fillStyle = WINE;
  fitText(ctx, ["Дурсамж руугаа орох тасалбар"], k.serif, 54, tear - x - 130);
  ctx.fillText("Дурсамж руугаа орох тасалбар", x + 66, Math.max(base + 116, 940));
  drawSince(k, x + 68, Math.max(base + 176, 1000), "rgba(42,13,20,0.72)", 34);
  const mid = (tear + x + w) / 2 + 6;
  ctx.textAlign = "center";
  drawLamourCrest(ctx, mid - 42, y + 72, 84, GOLD);
  drawCode(ctx, k.qr, mid - 190, y + 212, 380);
  drawRead(k, mid, y + 688, 430, INK, 46);
  drawAddress(k, mid, y + h - 60, 420);
}

/** A bouquet laid on paper of its colour, like a note that came with flowers. */
function drawBouquet(k: Kit, o: { paper: [string, string]; ink: string; accent: string; quiet: string; crest: Metal; right?: boolean; angle: number; size: number; y: number; shine: number }) {
  const { ctx } = k;
  drawPaper(ctx, o.paper[0], o.paper[1]);
  const at = o.right ? W - 330 : 330;
  drawGlow(ctx, at + (o.right ? -190 : 190), 380, 1000, o.right ? "255,120,110" : "255,255,255", o.right ? 0.3 : 0.85);
  ctx.save();
  ctx.translate(at, o.y);
  ctx.rotate(o.angle);
  shadow(k, o.right ? "rgba(0,0,0,0.6)" : "rgba(90,25,45,0.42)", 50, o.right ? -26 : 26, 40);
  const bw = o.size;
  const bh = (bw * k.picture.height) / k.picture.width;
  ctx.drawImage(k.picture, -bw / 2, -bh * 0.44, bw, bh);
  // the bouquet was painted for the night: here it stands in daylight
  ctx.shadowColor = "transparent";
  ctx.globalCompositeOperation = "soft-light";
  ctx.drawImage(k.picture, -bw / 2, -bh * 0.44, bw, bh);
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = o.shine;
  ctx.drawImage(k.picture, -bw / 2, -bh * 0.44, bw, bh);
  ctx.restore();

  const mid = o.right ? 530 : 1270;
  ctx.textAlign = "center";
  ctx.fillStyle = o.ink;
  const base = drawNames(k, mid, k.since ? 262 : 290, 176, 860);
  drawSince(k, mid, base + 88, o.accent);
  drawCodeSheet(k, mid - 192, 578, 384, 34);
  const line = "Утасныхаа камераар уншуулаарай";
  ctx.fillStyle = o.ink;
  fitText(ctx, [line], k.serif, 50, 860);
  ctx.fillText(line, mid, H - 134);
  // clear of the crest in the corner
  drawAddressLine(k, mid, H - 78, 700, o.quiet);
  drawLamourCrest(ctx, o.right ? 76 : W - 152, H - 152, 76, o.crest);
}

/** Cherry blossom over the corner of pale paper. */
function drawSakura(k: Kit) {
  const { ctx } = k;
  drawPaper(ctx, "#fdf6f4", "#f3e0e6");
  drawGlow(ctx, 1200, 240, 1000, "255,255,255", 0.9);
  const next = dice(77);
  const bark = (points: number[][], width: number) => {
    ctx.strokeStyle = "#5b3a3c";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let i = 1; i < points.length; i++) {
      ctx.lineWidth = Math.max(4, width * (1 - i / (points.length + 1)));
      ctx.beginPath();
      ctx.moveTo(points[i - 1][0], points[i - 1][1]);
      ctx.lineTo(points[i][0], points[i][1]);
      ctx.stroke();
    }
  };
  const curve = (a: number[], b: number[], c: number[], n = 26) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n;
      const u = 1 - t;
      return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]];
    });
  const limbs = [
    curve([-40, 330], [330, 330], [800, 96]),
    curve([210, 312], [430, 440], [640, 430]),
    curve([110, 326], [250, 560], [180, 830]),
    curve([400, 262], [470, 120], [640, -20]),
    curve([210, 520], [380, 610], [440, 760]),
  ];
  limbs.forEach((l, i) => bark(l, i === 0 ? 34 : 20));
  const blossom = (x: number, y: number, r: number, turn: number, tone: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    shadow(k, "rgba(150,60,90,0.22)", 14, 3, 6);
    const petal = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
    petal.addColorStop(0, ["#e8799c", "#ee8fae", "#f3a5bd"][tone]);
    petal.addColorStop(0.55, ["#f7b9cb", "#fac9d7", "#fdd9e2"][tone]);
    petal.addColorStop(1, "#fff1f4");
    ctx.fillStyle = petal;
    for (let i = 0; i < 5; i++) {
      ctx.rotate((Math.PI * 2) / 5);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-r * 0.62, -r * 0.3, -r * 0.5, -r * 1.02, -r * 0.1, -r);
      ctx.lineTo(0, -r * 0.88);
      ctx.lineTo(r * 0.1, -r);
      ctx.bezierCurveTo(r * 0.5, -r * 1.02, r * 0.62, -r * 0.3, 0, 0);
      ctx.fill();
      ctx.shadowColor = "transparent";
    }
    ctx.strokeStyle = "#c24b72";
    ctx.fillStyle = "#e9b64c";
    ctx.lineWidth = Math.max(1, r * 0.035);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const l = r * (0.3 + (i % 3) * 0.06);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * l, Math.sin(a) * l);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(Math.cos(a) * l, Math.sin(a) * l, r * 0.055, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };
  for (const limb of limbs) {
    for (let i = 5; i < limb.length; i += 1) {
      if (next() < 0.25) continue;
      const [x, y] = limb[i];
      blossom(x + (next() - 0.5) * 100, y + (next() - 0.5) * 92, 30 + next() * 34, next() * 6, Math.floor(next() * 3));
    }
  }
  for (let i = 0; i < 26; i++) {
    ctx.save();
    ctx.translate(120 + next() * 1640, 420 + next() * 760);
    ctx.rotate(next() * 6);
    ctx.fillStyle = `rgba(240,150,178,${0.3 + next() * 0.4})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, 7 + next() * 8, 5 + next() * 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.textAlign = "center";
  ctx.fillStyle = INK;
  const base = drawNames(k, 1270, 330, 184, 880);
  drawSince(k, 1270, base + 92, WINE);
  drawCodeSheet(k, W - 116 - 372, H - 116 - 372, 372);
  ctx.textAlign = "right";
  drawRead(k, W - 560, H - 268, 520);
  drawAddress(k, W - 560, H - 92, 480);
}

/** A letter drawn out of its envelope. */
function drawLetter(k: Kit) {
  const { ctx } = k;
  drawPaper(ctx, "#e8d8c3", "#cbb08f", "rgba(110,70,40,0.06)");
  drawGlow(ctx, 600, 100, 1200, "255,248,230", 0.75);
  const [x, w, top] = [150, W - 300, 590];
  ctx.save();
  shadow(k, "rgba(70,30,20,0.4)", 50, 0, 18);
  ctx.fillStyle = "#7d1c33";
  ctx.beginPath();
  ctx.moveTo(x, top);
  ctx.lineTo(W / 2, 40);
  ctx.lineTo(x + w, top);
  ctx.lineTo(x + w, H + 80);
  ctx.lineTo(x, H + 80);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.save();
  shadow(k, "rgba(50,10,20,0.4)", 34, 0, 8);
  ctx.fillStyle = "#fffdf6";
  ctx.beginPath();
  ctx.roundRect(230, 64, W - 460, H, 14);
  ctx.fill();
  ctx.restore();
  ctx.textAlign = "center";
  drawLamourCrest(ctx, 604 - 40, 116, 80, GOLD);
  ctx.fillStyle = INK;
  const base = drawNames(k, 604, 382, 150, 640);
  drawSince(k, 604, base + 80, WINE, 34);
  drawCode(ctx, k.qr, 1063, 98, 374);
  drawRead(k, 1250, 520, 480, INK, 44);
  drawAddress(k, 1250, 678, 420);
  const front = (points: number[][], a: string, b: string) => {
    ctx.save();
    shadow(k, "rgba(50,5,20,0.45)", 26, 0, -4);
    const g = ctx.createLinearGradient(0, 700, 0, H);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    ctx.fillStyle = g;
    ctx.beginPath();
    points.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  front([[x, top], [W / 2 + 20, 1010], [x, H + 80]], "#a52a45", "#8c1f38");
  front([[x + w, top], [W / 2 - 20, 1010], [x + w, H + 80]], "#a52a45", "#8c1f38");
  front([[x, H + 80], [W / 2, 900], [x + w, H + 80]], "#b93450", "#98233e");
  drawSeal(k, W / 2, 976, 74);
}

/** A drop of gold wax with a heart pressed into it. */
function drawSeal(k: Kit, cx: number, cy: number, r: number) {
  const { ctx } = k;
  ctx.save();
  shadow(k, "rgba(30,5,10,0.5)", 22, 4, 10);
  const wax = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r * 1.15);
  wax.addColorStop(0, "#f6d896");
  wax.addColorStop(0.65, "#c8963f");
  wax.addColorStop(1, "#8d6122");
  ctx.fillStyle = wax;
  ctx.beginPath();
  for (let i = 0; i <= 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const q = r * (1 + Math.sin(a * 5) * 0.04 + Math.cos(a * 7 + 1.1) * 0.028);
    ctx.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q);
  }
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "rgba(110,70,20,0.55)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.74, 0, Math.PI * 2);
  ctx.stroke();
  drawHeart(ctx, cx, cy - r * 0.44, r * 0.56, "#8a5a18");
  ctx.restore();
}

function stars(k: Kit, seed: number, n: number, bottom: number) {
  const { ctx } = k;
  const next = dice(seed);
  for (let i = 0; i < n; i++) {
    const [x, y, r] = [next() * W, next() * bottom, 0.8 + next() * next() * 4.2];
    ctx.fillStyle = `rgba(255,244,214,${0.35 + next() * 0.65})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (r > 3.2) {
      ctx.strokeStyle = "rgba(255,240,200,0.55)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x - r * 4, y);
      ctx.lineTo(x + r * 4, y);
      ctx.moveTo(x, y - r * 4);
      ctx.lineTo(x, y + r * 4);
      ctx.stroke();
    }
  }
}

/** Rolling ground from one side to the other, down to the foot of the card. */
function ground(ctx: CanvasRenderingContext2D, y: number, swell: number, shift: number, color: string | CanvasGradient) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 30) ctx.lineTo(x, y + Math.sin(x / 270 + shift) * swell + Math.sin(x / 113 + shift * 2) * swell * 0.3);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
}

function pine(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, color: string) {
  ctx.fillStyle = color;
  for (let i = 0; i < 4; i++) {
    const top = y - h + i * h * 0.2;
    const half = h * (0.1 + i * 0.055);
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x + half, top + h * 0.34);
    ctx.lineTo(x - half, top + h * 0.34);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillRect(x - h * 0.02, y - h * 0.08, h * 0.04, h * 0.1);
}

/** The code on a full moon over dark hills. */
function drawMoon(k: Kit) {
  const { ctx } = k;
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#0b1036");
  sky.addColorStop(0.6, "#2c2260");
  sky.addColorStop(1, "#6a3b78");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  stars(k, 41, 210, 900);
  const [mx, my, r] = [1290, 530, 446];
  drawGlow(ctx, mx, my, 900, "255,226,170", 0.5);
  ctx.save();
  shadow(k, "rgba(255,232,186,0.9)", 90);
  const moon = ctx.createRadialGradient(mx - 130, my - 150, 60, mx, my, r);
  moon.addColorStop(0, "#fffdf4");
  moon.addColorStop(0.75, "#fdf1d4");
  moon.addColorStop(1, "#f0d8a6");
  ctx.fillStyle = moon;
  ctx.beginPath();
  ctx.arc(mx, my, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = "rgba(206,170,110,0.2)";
  for (const [dx, dy, q] of [[-330, -110, 46], [-300, 90, 28], [330, -40, 40], [300, 130, 58], [-60, -370, 34], [110, -340, 22]]) {
    ctx.beginPath();
    ctx.arc(mx + dx, my + dy, q, 0, Math.PI * 2);
    ctx.fill();
  }
  ground(ctx, 1010, 46, 0.6, "#241743");
  const next = dice(9);
  for (let i = 0; i < 17; i++) pine(ctx, 20 + i * 112 + next() * 50, 1085 + next() * 20, 90 + next() * 110, "#170e30");
  ground(ctx, 1088, 28, 2.4, "#140b29");
  ctx.textAlign = "center";
  drawCode(ctx, k.qr, mx - 195, my - 318, 390);
  drawRead(k, mx, my + 142, 520, INK, 50);
  drawAddress(k, mx, my + 306, 440);
  ctx.save();
  ctx.fillStyle = goldAcross(ctx, 90, 300, 700, 400, GOLD_LIGHT);
  shadow(k, "rgba(255,196,96,0.6)", 30);
  const base = drawNames(k, 440, 480, 160, 690);
  ctx.restore();
  drawSince(k, 440, base + 100, CREAM);
  drawLamourCrest(ctx, 398, 104, 84, GOLD_LIGHT);
}

/** A bright winter morning. */
function drawSnow(k: Kit) {
  const { ctx } = k;
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#bcd6ee");
  sky.addColorStop(0.7, "#eaf3fb");
  sky.addColorStop(1, "#ffffff");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  drawGlow(ctx, 500, 330, 900, "255,250,240", 0.9);
  const next = dice(23);
  for (let i = 0; i < 15; i++) pine(ctx, next() * W, 900 + next() * 30, 130 + next() * 120, "rgba(130,165,195,0.45)");
  ground(ctx, 880, 34, 1.2, "#e3eef8");
  for (let i = 0; i < 11; i++) pine(ctx, (i < 6 ? next() * 300 : W - next() * 420), 1010 + next() * 40, 210 + next() * 190, `rgba(48,88,112,${0.75 + next() * 0.25})`);
  const hill = ctx.createLinearGradient(0, 960, 0, H);
  hill.addColorStop(0, "#ffffff");
  hill.addColorStop(1, "#d9e8f5");
  ground(ctx, 1000, 34, 3.4, hill);
  const flake = (x: number, y: number, r: number, alpha: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(next());
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.lineWidth = Math.max(2, r * 0.06);
    ctx.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -r);
      for (const s of [0.45, 0.7]) {
        ctx.moveTo(0, -r * s);
        ctx.lineTo(r * 0.2, -r * (s + 0.18));
        ctx.moveTo(0, -r * s);
        ctx.lineTo(-r * 0.2, -r * (s + 0.18));
      }
      ctx.stroke();
    }
    ctx.restore();
  };
  for (const [x, y, r] of [[150, 170, 92], [980, 110, 60], [1660, 230, 104], [90, 560, 54], [1040, 620, 70], [1705, 690, 58], [420, 90, 40]]) flake(x, y, r, 0.95);
  for (let i = 0; i < 130; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.5 + next() * 0.5})`;
    ctx.beginPath();
    ctx.arc(next() * W, next() * H, 2 + next() * 7, 0, Math.PI * 2);
    ctx.fill();
  }
  const ink = "#1d3a55";
  ctx.textAlign = "center";
  ctx.fillStyle = ink;
  const base = drawNames(k, 560, 440, 176, 860);
  drawSince(k, 560, base + 96, "#a3243f");
  const mid = 1370;
  ctx.save();
  shadow(k, "rgba(40,80,120,0.35)", 50, 0, 20);
  ctx.fillStyle = "#fffefb";
  ctx.beginPath();
  ctx.roundRect(mid - 250, 170, 500, 740, 36);
  ctx.fill();
  ctx.restore();
  drawCode(ctx, k.qr, mid - 200, 220, 400);
  drawRead(k, mid, 702, 430, ink, 48);
  drawAddress(k, mid, 868, 420, "rgba(29,58,85,0.8)");
}

/** Dark velvet with gold rules: the classic one. */
function drawVelvet(k: Kit) {
  const { ctx } = k;
  drawPaper(ctx, "#4a1122", "#1f060e", "rgba(255,220,200,0.03)");
  drawGlow(ctx, 560, 300, 1100, "190,60,80", 0.4);
  const gold = goldAcross(ctx, 0, 0, W, H, GOLD_LIGHT);
  ctx.strokeStyle = gold;
  for (const [inset, width] of [[44, 4], [62, 1.5]]) {
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.roundRect(inset, inset, W - inset * 2, H - inset * 2, 30);
    ctx.stroke();
  }
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(1136, 62);
  ctx.lineTo(1136, H - 62);
  ctx.stroke();
  drawSeal(k, 1136, H / 2, 64);
  ctx.textAlign = "center";
  drawLamourCrest(ctx, 540, 136, 116, GOLD_LIGHT);
  ctx.fillStyle = gold;
  const base = drawNames(k, 598, 600, 184, 900);
  drawSince(k, 598, Math.max(base + 116, 850), "#f7dfc4");
  const mid = 1462;
  drawCodeSheet(k, mid - 182, 250, 364, 30);
  drawRead(k, mid, 768, 450, CREAM);
  drawAddress(k, mid, H - 142, 450, "rgba(255,240,222,0.8)");
}

/** White paper, two names, one large "&". */
function drawSimple(k: Kit) {
  const { ctx } = k;
  drawPaper(ctx, "#ffffff", "#faf6ee", "rgba(120,80,50,0.02)");
  const names = k.names.length > 1 ? [k.names[0], k.names[1].replace(/^& /, "")] : k.names[0]?.includes(" & ") ? k.names[0].split(" & ") : k.names;
  ctx.textAlign = "center";
  ctx.fillStyle = goldAcross(ctx, 200, 200, 800, 800, ["#f4dfae", "#e2bf74", "#cda052"]);
  ctx.font = k.serif(1000);
  if (names.length > 1) ctx.fillText("&", 590, 880);
  else drawHeart(ctx, 590, 170, 560, ctx.fillStyle);
  ctx.fillStyle = INK;
  fitText(ctx, names, k.serif, 170, 860, 22);
  if (names.length > 1) {
    ctx.textAlign = "left";
    ctx.fillText(names[0], 120, 330);
    ctx.textAlign = "right";
    ctx.fillText(names[1], 1080, 930);
  } else ctx.fillText(names[0] ?? "", 590, 660);
  ctx.textAlign = "left";
  drawSince(k, 124, H - 96, WINE, 36);
  const mid = 1470;
  ctx.textAlign = "center";
  drawLamourCrest(ctx, mid - 42, 128, 84, GOLD);
  drawCode(ctx, k.qr, mid - 200, 330, 400);
  drawRead(k, mid, 836, 500);
  drawAddress(k, mid, H - 100, 480);
}

/** Fourteen different cards, not one card in fourteen colours. The first is what a new gift gets. */
export const CARDS: CardDesign[] = [
  { id: "window", label: "Цонх", photo: true, picture: tall, draw: drawWindow },
  { id: "night", label: "Шөнө", photo: true, picture: wide, draw: drawNight },
  { id: "polaroid", label: "Полароид", photo: true, picture: tall, draw: drawPolaroid },
  { id: "heart", label: "Зүрх", photo: true, picture: tall, draw: drawHeartCard },
  { id: "ticket", label: "Тасалбар", photo: true, picture: wide, draw: drawTicket },
  { id: "sakura", label: "Сакура", picture: tall, draw: drawSakura },
  { id: "peony", label: "Цээнэ", picture: flower("peony"), draw: (k) => drawBouquet(k, { paper: ["#fff7f5", "#f6dcda"], ink: INK, accent: WINE, quiet: "rgba(42,13,20,0.62)", crest: ["#d99aa0", "#b8606f", "#8a2038"], angle: 0.3, size: 980, y: 560, shine: 0.22 }) },
  { id: "rose", label: "Сарнай", picture: flower("rose"), draw: (k) => drawBouquet(k, { paper: ["#4d0f1e", "#22060d"], ink: "#fbe6bd", accent: "#ffc9b8", quiet: "rgba(255,238,220,0.78)", crest: GOLD_LIGHT, right: true, angle: -0.28, size: 1000, y: 570, shine: 0.1 }) },
  { id: "tulip", label: "Алтанзул", picture: flower("tulip"), draw: (k) => drawBouquet(k, { paper: ["#fffaea", "#f7e3b8"], ink: "#3b1a0c", accent: "#a8451a", quiet: "rgba(59,26,12,0.66)", crest: GOLD, angle: 0.24, size: 940, y: 560, shine: 0.16 }) },
  { id: "letter", label: "Захидал", picture: tall, draw: drawLetter },
  { id: "moon", label: "Сар", picture: tall, draw: drawMoon },
  { id: "snow", label: "Цас", picture: tall, draw: drawSnow },
  { id: "velvet", label: "Хилэн", picture: tall, draw: drawVelvet },
  { id: "simple", label: "Энгийн", picture: tall, draw: drawSimple },
];

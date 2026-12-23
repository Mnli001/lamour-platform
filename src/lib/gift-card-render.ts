export type CardThemeId = "ivory" | "velvet" | "blush";

export interface CardTheme {
  id: CardThemeId;
  label: string;
  swatch: string;
  bgOuter: string;
  paperTop: string;
  paperBot: string;
  ink: string;
  muted: string;
  accent: string;
  foilA: string;
  foilB: string;
  foilC: string;
  qrBg: string;
  qrInk: string;
  sealA: string;
  sealB: string;
  sealInk: string;
  floralA: string;
  floralB: string;
  dark: boolean;
}

export const CARD_THEMES: Record<CardThemeId, CardTheme> = {
  ivory: {
    id: "ivory",
    label: "Хааны урилга",
    swatch: "linear-gradient(135deg,#fbf6ec,#dfc184)",
    bgOuter: "#efe6d8",
    paperTop: "#fdfaf3",
    paperBot: "#f4ead8",
    ink: "#260b11",
    muted: "rgba(38,11,17,0.62)",
    accent: "#7c1a2e",
    foilA: "#e6c67c",
    foilB: "#b58638",
    foilC: "#8d6122",
    qrBg: "#fffdf9",
    qrInk: "#260b11",
    sealA: "#a3223a",
    sealB: "#5a0e1d",
    sealInk: "#f7dfb0",
    floralA: "rgba(181,134,56,0.52)",
    floralB: "rgba(124,26,46,0.38)",
    dark: false,
  },
  velvet: {
    id: "velvet",
    label: "Шөнийн хилэн",
    swatch: "linear-gradient(135deg,#380d19,#150409)",
    bgOuter: "#110408",
    paperTop: "#2c0a14",
    paperBot: "#17050a",
    ink: "#fdf5e6",
    muted: "rgba(253,245,230,0.68)",
    accent: "#f2d28b",
    foilA: "#fae6b1",
    foilB: "#d4a44e",
    foilC: "#9d6e26",
    qrBg: "#fdf9f1",
    qrInk: "#260b11",
    sealA: "#d8a852",
    sealB: "#8f611c",
    sealInk: "#260b11",
    floralA: "rgba(242,210,139,0.45)",
    floralB: "rgba(227,160,175,0.28)",
    dark: true,
  },
  blush: {
    id: "blush",
    label: "Сарнайн захидал",
    swatch: "linear-gradient(135deg,#fdf2f0,#e8b8b8)",
    bgOuter: "#f1e3e2",
    paperTop: "#fff8f7",
    paperBot: "#f7e5e3",
    ink: "#3a121c",
    muted: "rgba(58,18,28,0.62)",
    accent: "#9a2d47",
    foilA: "#e7b9a8",
    foilB: "#c38372",
    foilC: "#985848",
    qrBg: "#fffdfd",
    qrInk: "#3a121c",
    sealA: "#c2556b",
    sealB: "#7d2438",
    sealInk: "#fff4ed",
    floralA: "rgba(195,131,114,0.55)",
    floralB: "rgba(154,45,71,0.34)",
    dark: false,
  },
};

const W = 1800;
const H = 1200;

function fitText(ctx: CanvasRenderingContext2D, text: string, family: string, max: number, maxWidth: number, weight = ""): number {
  let size = max;
  do {
    ctx.font = `${weight ? weight + " " : ""}${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 4;
  } while (size > 44);
  return size;
}

function traceShapedCard(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arc(x + w, y, r, Math.PI, Math.PI * 0.5, true);
  ctx.lineTo(x + w, y + h - r);
  ctx.arc(x + w, y + h, r, Math.PI * 1.5, Math.PI, true);
  ctx.lineTo(x + r, y + h);
  ctx.arc(x, y + h, r, 0, Math.PI * 1.5, true);
  ctx.lineTo(x, y + r);
  ctx.arc(x, y, r, Math.PI * 0.5, 0, true);
  ctx.closePath();
}

function drawSparkle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string | CanvasGradient) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? r : r * 0.24;
    const px = cx + Math.cos(a) * rad;
    const py = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawHeart(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, color: string | CanvasGradient) {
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

function drawBotanicalSprig(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  scale: number,
  stemColor: string,
  petalColor: string,
  flip = 1
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale * flip, scale);

  ctx.strokeStyle = stemColor;
  ctx.lineWidth = 2.4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(45, -24, 115, -18, 185, -62);
  ctx.stroke();

  const leaves: [number, number, number, number][] = [
    [36, -15, -0.85, 22],
    [52, -17, 0.55, 20],
    [88, -22, -0.78, 25],
    [106, -24, 0.45, 23],
    [142, -37, -0.82, 22],
    [156, -42, 0.35, 19],
  ];
  for (const [lx, ly, la, ls] of leaves) {
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(la);
    ctx.fillStyle = stemColor;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(ls * 0.55, -ls * 0.42, ls, 0);
    ctx.quadraticCurveTo(ls * 0.55, ls * 0.42, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(190, -65);
  ctx.rotate(-0.45);
  ctx.fillStyle = petalColor;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.ellipse(i * 6, -4, 9, 15, i * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.restore();
}

function drawCornerFlourish(ctx: CanvasRenderingContext2D, cx: number, cy: number, sx: number, sy: number, foil: CanvasGradient) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(sx, sy);
  ctx.strokeStyle = foil;
  ctx.lineWidth = 2.2;
  ctx.lineCap = "round";

  ctx.beginPath();
  ctx.moveTo(0, 68);
  ctx.bezierCurveTo(0, 26, 26, 0, 68, 0);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(14, 54);
  ctx.bezierCurveTo(14, 28, 28, 14, 54, 14);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(22, 22);
  ctx.bezierCurveTo(46, 20, 52, 42, 34, 46);
  ctx.bezierCurveTo(22, 48, 20, 34, 30, 32);
  ctx.stroke();

  drawSparkle(ctx, 16, 16, 7, foil);
  ctx.restore();
}

function drawWaxSeal(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, theme: CardTheme) {
  ctx.save();
  ctx.shadowColor = "rgba(18,4,8,0.42)";
  ctx.shadowBlur = 22;
  ctx.shadowOffsetX = 4;
  ctx.shadowOffsetY = 9;

  const grad = ctx.createRadialGradient(cx - r * 0.28, cy - r * 0.28, r * 0.1, cx, cy, r * 1.12);
  grad.addColorStop(0, theme.sealA);
  grad.addColorStop(0.7, theme.sealB);
  grad.addColorStop(1, "#2a050d");
  ctx.fillStyle = grad;
  ctx.beginPath();
  const lobes = 24;
  for (let i = 0; i <= lobes; i++) {
    const a = (i / lobes) * Math.PI * 2;
    const wobble = 1 + Math.sin(a * 5) * 0.045 + Math.cos(a * 7 + 1.1) * 0.032;
    const px = cx + Math.cos(a) * r * wobble;
    const py = cy + Math.sin(a) * r * wobble;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "rgba(255,235,200,0.34)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = "rgba(0,0,0,0.28)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.66, 0, Math.PI * 2);
  ctx.stroke();

  drawHeart(ctx, cx, cy - r * 0.34, r * 0.42, theme.sealInk);
  ctx.restore();
}

/** Draws the official L'AMOUR arched L'A monogram crest cleanly at (x, y) with width `size`. */
function drawLamourCrest(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, theme: CardTheme) {
  const s = size / 80;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);

  const grad = ctx.createLinearGradient(0, 0, 80, 82);
  grad.addColorStop(0, theme.foilA);
  grad.addColorStop(0.5, theme.foilB);
  grad.addColorStop(1, theme.foilC);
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

/** Two names on one line while they are short; a longer pair stands on two, the "&" beginning the second. */
function nameLines(him: string, her: string): string[] {
  const names = [him.trim(), her.trim()].filter(Boolean);
  if (names.length < 2) return names;
  return names.join("").length <= 12 ? [names.join(" & ")] : [names[0], `& ${names[1]}`];
}

export interface RenderGiftCardParams {
  /** Destination encoded inside the QR code. */
  qrUrl: string;
  /** The address printed small at the foot of the card (defaults to qrUrl without protocol). */
  displayUrl?: string;
  him: string;
  her: string;
  start?: string;
  themeId: CardThemeId;
  canvas?: HTMLCanvasElement | null;
}

/**
 * Renders the 1800x1200 card and returns a PNG data URL. On the left the two names and the day it began, with free
 * paper under them for a line written by hand; on the right the arch with the code that opens the gift.
 */
export async function renderGiftCardDataUrl(params: RenderGiftCardParams): Promise<string> {
  const { qrUrl, displayUrl, him, her, start, themeId } = params;
  const canvas = params.canvas || document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  canvas.width = W;
  canvas.height = H;

  const theme = CARD_THEMES[themeId];
  const css = getComputedStyle(document.documentElement);
  const display = `${css.getPropertyValue("--font-display").trim() || "Georgia"}, Georgia, serif`;
  const sans = `${css.getPropertyValue("--font-sans").trim() || "sans-serif"}, sans-serif`;
  const lines = nameLines(him, her);
  // a face nothing on the page has used yet would silently become Georgia here
  try {
    await Promise.all([document.fonts.load(`italic 600 100px ${display}`, `${lines.join("")}&`), document.fonts.load(`500 30px ${sans}`, "0123 өдрөөс"), document.fonts.ready]);
  } catch {}

  // 1. The table it lies on
  ctx.fillStyle = theme.bgOuter;
  ctx.fillRect(0, 0, W, H);
  const bgGlow = ctx.createRadialGradient(W * 0.5, H * 0.45, 120, W * 0.5, H * 0.5, W * 0.65);
  bgGlow.addColorStop(0, theme.dark ? "rgba(180,115,50,0.14)" : "rgba(255,255,255,0.45)");
  bgGlow.addColorStop(1, theme.dark ? "rgba(180,115,50,0)" : "rgba(255,255,255,0)");
  ctx.fillStyle = bgGlow;
  ctx.fillRect(0, 0, W, H);

  // 2. The paper, with its cut corners and gold rules
  const padX = 56;
  const padY = 48;
  const cardW = W - padX * 2;
  const cardH = H - padY * 2;

  ctx.save();
  ctx.shadowColor = theme.dark ? "rgba(0,0,0,0.68)" : "rgba(42,18,22,0.22)";
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 18;
  traceShapedCard(ctx, padX, padY, cardW, cardH, 54);
  const paperGrad = ctx.createLinearGradient(padX, padY, padX + cardW, padY + cardH);
  paperGrad.addColorStop(0, theme.paperTop);
  paperGrad.addColorStop(1, theme.paperBot);
  ctx.fillStyle = paperGrad;
  ctx.fill();
  ctx.restore();

  ctx.save();
  traceShapedCard(ctx, padX, padY, cardW, cardH, 54);
  ctx.clip();

  const sheen = ctx.createRadialGradient(padX + cardW * 0.25, padY + cardH * 0.2, 40, padX + cardW * 0.35, padY + cardH * 0.4, cardW * 0.75);
  sheen.addColorStop(0, theme.dark ? "rgba(255,220,160,0.09)" : "rgba(255,255,255,0.65)");
  // fades out in its own colour: towards transparent black the paper would turn grey
  sheen.addColorStop(1, theme.dark ? "rgba(255,220,160,0)" : "rgba(255,255,255,0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(padX, padY, cardW, cardH);

  ctx.fillStyle = theme.dark ? "rgba(255,235,200,0.035)" : "rgba(120,80,50,0.032)";
  for (let i = 0; i < 650; i++) {
    const px = padX + ((i * 7919) % cardW);
    const py = padY + ((i * 6271) % cardH);
    ctx.fillRect(px, py, 2, 2);
  }

  const foil = ctx.createLinearGradient(padX, padY, padX + cardW, padY + cardH);
  foil.addColorStop(0, theme.foilA);
  foil.addColorStop(0.45, theme.foilB);
  foil.addColorStop(0.75, theme.foilA);
  foil.addColorStop(1, theme.foilC);

  traceShapedCard(ctx, padX + 26, padY + 26, cardW - 52, cardH - 52, 42);
  ctx.strokeStyle = foil;
  ctx.lineWidth = 3.2;
  ctx.stroke();

  traceShapedCard(ctx, padX + 40, padY + 40, cardW - 80, cardH - 80, 34);
  ctx.strokeStyle = foil;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  drawCornerFlourish(ctx, padX + 62, padY + 62, 1, 1, foil);
  drawCornerFlourish(ctx, padX + cardW - 62, padY + 62, -1, 1, foil);
  drawCornerFlourish(ctx, padX + 62, padY + cardH - 62, 1, -1, foil);
  drawCornerFlourish(ctx, padX + cardW - 62, padY + cardH - 62, -1, -1, foil);

  const splitX = 1112;

  // 3. Left: the crest, the two names, the day it began. Everything stands on one axis.
  const leftCX = (padX + 40 + splitX) / 2;
  const leftMaxW = splitX - padX - 40 - 150;
  const crest = 74;
  drawLamourCrest(ctx, leftCX - crest / 2, padY + 86, crest, theme);

  ctx.textAlign = "center";
  const nameSize = Math.min(...lines.map((line) => fitText(ctx, line, display, lines.length > 1 ? 178 : 196, leftMaxW, "italic 600")), 196);
  const lineH = nameSize * 0.94;
  ctx.font = `italic 600 ${nameSize}px ${display}`;
  ctx.fillStyle = theme.ink;
  // the block is centred on 42% of the height; small letters sit about a third of the size above their baseline
  const firstY = H * 0.42 - ((lines.length - 1) * lineH) / 2 + nameSize * 0.3;
  lines.forEach((line, i) => ctx.fillText(line, leftCX, firstY + i * lineH));

  const sprigY = firstY + (lines.length - 1) * lineH + Math.max(84, nameSize * 0.5);
  drawHeart(ctx, leftCX, sprigY - 13, 15, foil);
  drawBotanicalSprig(ctx, leftCX + 36, sprigY + 6, 0.2, 0.86, theme.floralA, theme.floralB, 1);
  drawBotanicalSprig(ctx, leftCX - 36, sprigY + 6, -0.2, 0.86, theme.floralA, theme.floralB, -1);

  if (start) {
    ctx.fillStyle = theme.accent;
    ctx.font = `500 30px ${sans}`;
    ctx.fillText(`${start.replaceAll("-", ".")} өдрөөс хамтдаа`, leftCX, sprigY + 84);
  }

  ctx.fillStyle = theme.muted;
  ctx.font = `400 22px ${sans}`;
  ctx.fillText((displayUrl || qrUrl).replace(/^https?:\/\//, ""), leftCX, H - padY - 98);

  // 4. Right: the arch with the code, and the seal on its foot
  const archCX = splitX + (padX + cardW - 40 - splitX) / 2 - 14;
  const archW = 470;
  const archX = archCX - archW / 2;
  const archTopY = padY + 138;
  const archBotY = H - padY - 138;

  const traceArch = (inset: number) => {
    const x = archX + inset;
    const w = archW - inset * 2;
    const r = w / 2;
    const top = archTopY + inset;
    const bot = archBotY - inset;
    ctx.beginPath();
    ctx.moveTo(x, bot);
    ctx.lineTo(x, top + r);
    ctx.arc(x + r, top + r, r, Math.PI, 0, false);
    ctx.lineTo(x + w, bot);
    ctx.closePath();
  };

  ctx.save();
  ctx.shadowColor = theme.dark ? "rgba(0,0,0,0.5)" : "rgba(38,11,17,0.14)";
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  traceArch(0);
  ctx.fillStyle = theme.dark ? "rgba(255,248,236,0.06)" : "rgba(255,253,249,0.92)";
  ctx.fill();
  ctx.restore();

  traceArch(0);
  ctx.strokeStyle = foil;
  ctx.lineWidth = 3.5;
  ctx.stroke();

  traceArch(12);
  ctx.strokeStyle = foil;
  ctx.lineWidth = 1.3;
  ctx.stroke();

  drawSparkle(ctx, archCX, archTopY + 92, 18, foil);

  // dark on light on every paper, with a clear rim: phones need both to find the code
  const qrSize = 392;
  const qrPad = 11;
  const qrX = archCX - qrSize / 2;
  const qrY = archTopY + 178;

  ctx.fillStyle = theme.qrBg;
  ctx.beginPath();
  ctx.roundRect(qrX - qrPad, qrY - qrPad, qrSize + qrPad * 2, qrSize + qrPad * 2, 18);
  ctx.fill();

  const QRCode = (await import("qrcode")).default;
  const qr = await QRCode.toDataURL(qrUrl, {
    width: qrSize,
    margin: 1,
    errorCorrectionLevel: "H",
    color: { dark: theme.qrInk, light: theme.qrBg },
  });
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("QR image failed"));
    img.src = qr;
  });
  ctx.drawImage(img, qrX, qrY, qrSize, qrSize);

  ctx.save();
  ctx.fillStyle = theme.qrBg;
  ctx.beginPath();
  ctx.arc(archCX, qrY + qrSize / 2, 27, 0, Math.PI * 2);
  ctx.fill();
  drawHeart(ctx, archCX, qrY + qrSize / 2 - 13, 17, theme.qrInk === "#3a121c" ? theme.sealA : "#a3223a");
  ctx.restore();

  ctx.fillStyle = theme.ink;
  ctx.font = `italic 600 36px ${display}`;
  ctx.fillText("Утасныхаа камераар", archCX, qrY + qrSize + 86);
  ctx.fillText("уншуулаарай", archCX, qrY + qrSize + 128);

  drawWaxSeal(ctx, archX + 18, archBotY - 20, 60, theme);

  ctx.restore();

  traceShapedCard(ctx, padX, padY, cardW, cardH, 54);
  ctx.strokeStyle = theme.dark ? "rgba(242,210,139,0.45)" : "rgba(181,134,56,0.4)";
  ctx.lineWidth = 2;
  ctx.stroke();

  return canvas.toDataURL("image/png");
}

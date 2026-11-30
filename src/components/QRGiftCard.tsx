"use client";
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";

interface QRGiftCardProps {
  slug: string;
  him: string;
  her: string;
  start?: string;
  tier?: string;
  /** Private link that reopens this museum in the studio. */
  editUrl?: string;
}

const W = 1500;
const H = 1000;

/** Shrinks the font until the text fits the given width. */
function fitText(ctx: CanvasRenderingContext2D, text: string, family: string, max: number, maxWidth: number): number {
  let size = max;
  do {
    ctx.font = `${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 4;
  } while (size > 40);
  return size;
}

export default function QRGiftCard({ slug, him, her, start, editUrl }: QRGiftCardProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dataUrl, setDataUrl] = useState("");
  const [copied, setCopied] = useState<"gift" | "edit" | null>(null);
  const [origin, setOrigin] = useState("");

  useEffect(() => setOrigin(window.location.origin), []);
  const giftUrl = origin ? `${origin}/s/${slug}` : "";

  useEffect(() => {
    if (!giftUrl) return;
    let cancelled = false;

    (async () => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx) return;
      canvas.width = W;
      canvas.height = H;

      // Use the site's own typefaces on the card; wait so the first render isn't a fallback font.
      const css = getComputedStyle(document.documentElement);
      const display = `${css.getPropertyValue("--font-display").trim() || "Georgia"}, Georgia, serif`;
      const sans = `${css.getPropertyValue("--font-sans").trim() || "sans-serif"}, sans-serif`;
      try {
        await document.fonts.ready;
      } catch {}

      const ink = "#23090e";
      const wall = "#6b1524";
      const gilt = "#9c7a3c";

      // Ivory stock: prints cleanly on any printer and doesn't drown it in ink.
      ctx.fillStyle = "#fbf7ef";
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = gilt;
      ctx.lineWidth = 3;
      ctx.strokeRect(42, 42, W - 84, H - 84);
      ctx.lineWidth = 1;
      ctx.strokeRect(56, 56, W - 112, H - 112);

      ctx.textAlign = "left";
      ctx.fillStyle = "rgba(35,9,14,0.62)";
      ctx.font = `30px ${sans}`;
      ctx.fillText("L'AMOUR, хайрын дурсамжийн музей", 120, 170);

      const names = `${him || "…"} & ${her || "…"}`;
      const size = fitText(ctx, names, display, 150, W - 240);
      ctx.fillStyle = ink;
      ctx.font = `${size}px ${display}`;
      ctx.fillText(names, 116, 170 + size * 1.02);

      if (start) {
        ctx.fillStyle = wall;
        ctx.font = `34px ${display}`;
        ctx.fillText(`${start.replaceAll("-", ".")} өдрөөс хамтдаа`, 120, 170 + size * 1.02 + 70);
      }

      // QR, bottom right
      const qrSize = 330;
      const qrX = W - 120 - qrSize;
      const qrY = H - 120 - qrSize;
      const qr = await QRCode.toDataURL(giftUrl, { width: qrSize, margin: 0, errorCorrectionLevel: "M", color: { dark: ink, light: "#fbf7ef" } });
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("QR image failed"));
        img.src = qr;
      });
      if (cancelled) return;
      ctx.drawImage(img, qrX, qrY, qrSize, qrSize);

      // Invitation, bottom left
      ctx.fillStyle = ink;
      ctx.font = `44px ${display}`;
      ctx.fillText("Камераараа уншуулаад", 120, H - 290);
      ctx.fillText("бидний музейд зочлоорой.", 120, H - 234);
      ctx.fillStyle = "rgba(35,9,14,0.62)";
      ctx.font = `28px ${sans}`;
      ctx.fillText(giftUrl.replace(/^https?:\/\//, ""), 120, H - 130);

      setDataUrl(canvas.toDataURL("image/png"));
    })().catch((err) => console.error("Gift card render failed", err));

    return () => {
      cancelled = true;
    };
  }, [giftUrl, him, her, start]);

  function downloadPNG() {
    if (!dataUrl) return;
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `lamour-${slug || "museum"}.png`;
    a.click();
  }

  function printCard() {
    if (!dataUrl) return;
    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(
      `<!DOCTYPE html><html><head><title>L'AMOUR бэлгийн карт</title><style>` +
        `@page{margin:12mm}body{margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh}` +
        `img{width:150mm;height:auto}</style></head><body><img src="${dataUrl}" onload="window.print()" /></body></html>`
    );
    win.document.close();
  }

  async function copy(which: "gift" | "edit", text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      setTimeout(() => setCopied(null), 2500);
    } catch {
      window.prompt("Холбоосыг хуулж авна уу:", text);
    }
  }

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: `${him} & ${her}`, text: "Бидний дурсамжийн музей", url: giftUrl });
        return;
      } catch {
        // cancelled by the user: fall through to copy
      }
    }
    copy("gift", giftUrl);
  }

  return (
    <div className="space-y-8 max-w-2xl">
      <div>
        <h3 className="font-serif text-3xl text-ivory">Музей тань нийтлэгдлээ</h3>
        <p className="mt-2 text-base text-blush leading-relaxed">
          Картаа хэвлээд бэлэгтэйгээ хамт өгөх эсвэл холбоосыг нь илгээгээрэй.
        </p>
      </div>

      <canvas ref={canvasRef} className="hidden" />

      {dataUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={dataUrl} alt={`${him} & ${her} музейн QR бэлгийн карт`} className="w-full max-w-xl shadow-[0_24px_50px_-18px_rgba(0,0,0,0.9)]" />
      ) : (
        <div className="w-full max-w-xl aspect-[3/2] bg-paper/10 flex items-center justify-center text-sm text-blush">Карт бэлтгэж байна…</div>
      )}

      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={downloadPNG} disabled={!dataUrl} className="btn btn-gilt px-5 py-3 text-sm">
          Картыг татах
        </button>
        <button type="button" onClick={printCard} disabled={!dataUrl} className="btn btn-line px-5 py-3 text-sm">
          Хэвлэх
        </button>
        <button type="button" onClick={share} className="btn btn-line px-5 py-3 text-sm">
          {copied === "gift" ? "Холбоос хуулагдлаа" : "Холбоосыг илгээх"}
        </button>
        <a href={giftUrl || "#"} target="_blank" rel="noopener noreferrer" className="btn btn-line px-5 py-3 text-sm">
          Музейг нээх
        </a>
      </div>

      <dl className="border-t border-white/12 text-sm">
        <div className="py-4 border-b border-white/12">
          <dt className="text-mute">Бэлгийн холбоос</dt>
          <dd className="mt-1 text-ivory break-all">{giftUrl}</dd>
        </div>
        {editUrl && (
          <div className="py-4 border-b border-white/12">
            <dt className="text-mute">Засварлах хувийн холбоос</dt>
            <dd className="mt-1 text-blush leading-relaxed">
              Энэ холбоосоор дараа нь ямар ч төхөөрөмжөөс орж зураг, захидлаа шинэчилнэ. Зөвхөн өөртөө хадгалаарай: холбоостой хүн бүр
              музейг засаж чадна.
            </dd>
            <dd className="mt-3">
              <button type="button" onClick={() => copy("edit", editUrl)} className="btn btn-line px-4 py-2.5 text-sm">
                {copied === "edit" ? "Хуулагдлаа" : "Засварлах холбоосыг хуулах"}
              </button>
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";
import { CARD_THEMES, renderGiftCardDataUrl, type CardTheme, type CardThemeId } from "@/lib/gift-card-render";

/** The card to put into a hand, lying alone in the light: three papers to choose from, one button to keep it, one link to print it. */
export default function QRGiftCard({ slug, him, her, start }: {
  slug: string;
  him: string;
  her: string;
  start?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [themeId, setThemeId] = useState<CardThemeId>("ivory");
  const [dataUrl, setDataUrl] = useState("");
  const [origin, setOrigin] = useState("");

  useEffect(() => setOrigin(window.location.origin), []);
  const giftUrl = origin ? `${origin}/s/${slug}` : "";

  useEffect(() => {
    if (!giftUrl) return;
    let cancelled = false;
    renderGiftCardDataUrl({
      qrUrl: giftUrl,
      him,
      her,
      start,
      themeId,
      canvas: canvasRef.current,
    })
      .then((url) => {
        if (!cancelled && url) setDataUrl(url);
      })
      .catch((err) => console.error("Gift card render failed", err));
    return () => {
      cancelled = true;
    };
  }, [giftUrl, him, her, start, themeId]);

  async function downloadPNG() {
    if (!dataUrl) return;
    const fileName = `lamour-${slug || "museum"}-${themeId}.png`;
    const isTouch = typeof navigator !== "undefined" && ((navigator.maxTouchPoints || 0) > 0 || "ontouchstart" in window);
    if (isTouch && typeof navigator.share === "function" && typeof File === "function") {
      try {
        const blob = await fetch(dataUrl).then((r) => r.blob());
        const file = new File([blob], fileName, { type: blob.type || "image/png" });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: `${him || "L'AMOUR"} & ${her || "Музей"}` });
          return;
        }
      } catch (err) {
        if (err && typeof err === "object" && "name" in err && err.name === "AbortError") return;
      }
    }
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = fileName;
    a.click();
  }

  function printCard() {
    if (!dataUrl) return;
    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(
      `<!DOCTYPE html><html><head><title>L'AMOUR бэлгийн карт</title><style>` +
        `@page{margin:10mm}body{margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#fff}` +
        `img{width:160mm;height:auto}</style></head><body><img src="${dataUrl}" onload="window.print()" /></body></html>`
    );
    win.document.close();
  }

  return (
    <div className="relative isolate pt-3 text-center">
      <div aria-hidden="true" className="warm-pool left-1/2 top-[38%] -z-10 -translate-x-1/2 -translate-y-1/2" />
      <canvas ref={canvasRef} className="hidden" />

      <div className="relative left-1/2 aspect-[3/2] w-[calc(100%+24px)] max-w-[640px] -translate-x-1/2">
        {dataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={dataUrl}
            alt={`${him} & ${her}: QR-тай бэлгийн карт`}
            className="rise-in h-full w-full rotate-[-1.5deg] rounded-lg shadow-[0_30px_60px_-24px_rgba(0,0,0,0.85)]"
          />
        ) : (
          <p role="status" className="flex h-full items-center justify-center text-[0.9375rem] text-blush">Картыг чинь зурж байна…</p>
        )}
      </div>

      <div className="mt-6 flex justify-center gap-1" role="radiogroup" aria-label="Картны цаас">
        {(Object.values(CARD_THEMES) as CardTheme[]).map((t) => {
          const active = t.id === themeId;
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={t.label}
              title={t.label}
              onClick={() => setThemeId(t.id)}
              className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full"
            >
              <span
                aria-hidden="true"
                className={`h-7 w-7 rounded-full transition-shadow duration-300 ${active ? "shadow-[0_0_0_3px_#120509,0_0_0_5px_#f2dca6]" : "shadow-[0_0_0_1px_rgba(242,220,166,0.4)]"}`}
                style={{ background: t.swatch }}
              />
            </button>
          );
        })}
      </div>

      <button type="button" onClick={downloadPNG} disabled={!dataUrl} className="btn btn-gilt mt-4 min-h-14 w-full max-w-sm px-6 text-base">
        Картаа хадгалах
      </button>
      <div className="mt-1.5">
        <button type="button" onClick={printCard} disabled={!dataUrl} className="min-h-11 cursor-pointer px-4 text-[0.9375rem] text-blush link-quiet hover:text-gilt-hi disabled:opacity-50">
          Хэвлэх
        </button>
      </div>
    </div>
  );
}

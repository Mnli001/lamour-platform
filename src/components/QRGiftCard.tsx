"use client";
import { useEffect, useRef, useState } from "react";
import { CARD_THEMES, renderGiftCardDataUrl, type CardTheme, type CardThemeId } from "@/lib/gift-card-render";

interface QRGiftCardProps {
  slug: string;
  him: string;
  her: string;
  start?: string;
  tier?: string;
  email?: string;
  /** Private link that reopens this museum in the studio. */
  editUrl?: string;
}

export default function QRGiftCard({ slug, him, her, start, tier, email, editUrl }: QRGiftCardProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [themeId, setThemeId] = useState<CardThemeId>("ivory");
  const [dataUrl, setDataUrl] = useState("");
  const [copied, setCopied] = useState<"gift" | "edit" | null>(null);
  const [origin, setOrigin] = useState("");

  useEffect(() => setOrigin(window.location.origin), []);
  const giftUrl = origin ? `${origin}/s/${slug}` : "";

  useEffect(() => {
    if (!giftUrl) return;
    let cancelled = false;
    renderGiftCardDataUrl({
      qrUrl: giftUrl,
      title: `${him || "Бат"} & ${her || "Сараа"}`,
      start,
      tier,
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
  }, [giftUrl, him, her, start, tier, themeId]);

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

  const cleanEmail = email?.trim() || "";

  return (
    <div className="space-y-7 max-w-2xl">
      <div role="status" className="border border-emerald-400/40 bg-emerald-500/12 px-4 py-3.5 text-sm text-emerald-100 space-y-1">
        <div className="font-medium text-emerald-200">
          {cleanEmail
            ? `✓ Төлбөр баталгаажлаа — ${cleanEmail} хаяг руу шууд илгээлээ!`
            : "✓ Төлбөр амжилттай баталгаажлаа!"}
        </div>
        <p className="text-xs text-emerald-200/80">
          {cleanEmail
            ? "Бэлгийн холбоос болон засах линк и-мэйл рүү очсон (Spam хавтсаа давхар шалгаарай). Найдвартай байхын тулд доорх хоёр холбоосыг одоо шууд хуулж эсвэл скриншот авч хадгалаарай."
            : "Найдвартай байхын тулд доорх бэлгийн холбоос болон засах линкийг одоо шууд хуулж эсвэл скриншот авч хадгалаарай."}
        </p>
      </div>

      <div>
        <h3 className="font-serif text-3xl text-ivory">Музей бэлэн боллоо!</h3>
        <p className="mt-2 text-base text-blush leading-relaxed">
          Дуртай загвараа сонгоод картаа хэвлэж бэлэгтэйгээ өгөөрэй, эсвэл шууд холбоосоор нь явуулж болно.
        </p>
      </div>

      {/* 3 Luxury Stationery Themes */}
      <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="Картны загвар сонгох">
        {(Object.values(CARD_THEMES) as CardTheme[]).map((t) => {
          const active = t.id === themeId;
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setThemeId(t.id)}
              className={`flex items-center gap-2.5 px-4 py-2.5 text-sm border transition-all cursor-pointer ${
                active
                  ? "border-gilt-hi bg-gilt/15 text-ivory shadow-[0_0_20px_rgba(217,184,114,0.18)]"
                  : "border-white/15 bg-white/5 text-blush hover:border-gilt/50 hover:text-ivory"
              }`}
            >
              <span
                className="w-4 h-4 rounded-full border border-white/30 shrink-0"
                style={{ background: t.swatch }}
                aria-hidden="true"
              />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      <canvas ref={canvasRef} className="hidden" />

      {dataUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={dataUrl}
          alt={`${him} & ${her} музейн QR бэлгийн карт`}
          className="w-full max-w-2xl rounded-lg shadow-[0_28px_60px_-18px_rgba(0,0,0,0.92)]"
        />
      ) : (
        <div className="w-full max-w-2xl aspect-[3/2] bg-paper/10 flex items-center justify-center text-sm text-blush">
          Урилгын карт урлаж байна…
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={downloadPNG} disabled={!dataUrl} className="btn btn-gilt px-5 py-3 text-sm">
          Картыг татах (HD PNG)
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
            <dt className="text-mute">Засах хувийн холбоос • Дараа нь ч зураг нэмж болно</dt>
            <dd className="mt-1 text-blush leading-relaxed">
              Шинэ зураг, дурсамж нэмэх бол аль ч утас, компьютерээс энэ холбоосоор ороод засаж болно. Холбоостой хүн бүр өөрчилж чадах тул зөвхөн өөртөө хадгалаарай.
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

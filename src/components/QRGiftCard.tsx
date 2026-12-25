"use client";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { CARDS, type CardId } from "@/lib/gift-card-designs";
import { readCardPhoto, renderGiftCardDataUrl } from "@/lib/gift-card-render";
import type { Tier } from "@/lib/schema";

/** The small cards are drawn like the large one, with the same names on them. */
const SMALL = 0.16;

/** The card to put into a hand, lying alone in the light: many to choose from, one button to keep it, one link to print it. */
export default function QRGiftCard({ slug, tier, him, her, start }: {
  slug: string;
  tier: Tier;
  him: string;
  her: string;
  start?: string;
}) {
  const photoInput = useRef<HTMLInputElement>(null);
  const [cardId, setCardId] = useState<CardId>("window");
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  /** where their photo was moved to, 0..1; null while it stands where it was put */
  const [focus, setFocus] = useState<number | null>(null);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [dataUrl, setDataUrl] = useState("");
  const [small, setSmall] = useState<Partial<Record<CardId, string>>>({});
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [origin, setOrigin] = useState("");

  useEffect(() => setOrigin(window.location.origin), []);
  const giftUrl = origin ? `${origin}/s/${slug}` : "";
  const card = CARDS.find((c) => c.id === cardId) ?? CARDS[0];
  // a card with no place for a photo is not drawn again when the photo changes
  const shownPhoto = card.photo ? photo : null;
  const shownFocus = shownPhoto ? focus : null;

  useEffect(() => {
    if (!giftUrl) return;
    let cancelled = false;
    setFailed(false);
    const draw = () =>
      renderGiftCardDataUrl({ qrUrl: giftUrl, him, her, start, tier, card: cardId, photo: shownPhoto, focus: shownFocus })
        .then((url) => {
          if (!cancelled && url) setDataUrl(url);
        })
        .catch((err) => {
          console.error("Gift card render failed", err);
          if (!cancelled) {
            // never the card of another choice under this one's name
            setDataUrl("");
            setFailed(true);
          }
        });
    // while the photo is being moved, only the places where the finger rests are drawn
    const t = setTimeout(draw, shownFocus === null ? 0 : 60);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [giftUrl, him, her, start, tier, cardId, shownPhoto, shownFocus, attempt]);

  const ready = Boolean(dataUrl);
  useEffect(() => {
    if (!giftUrl || !ready) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      // one after another, with a breath between them: the page stays quick under the finger
      for (const c of CARDS) {
        if (cancelled) return;
        try {
          const url = await renderGiftCardDataUrl({ qrUrl: giftUrl, him, her, start, tier, card: c.id, photo, focus, scale: SMALL });
          if (cancelled) return;
          setSmall((s) => ({ ...s, [c.id]: url }));
        } catch {}
        await new Promise((r) => setTimeout(r, 20));
      }
    }, focus === null ? 0 : 500);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [giftUrl, him, her, start, tier, photo, focus, ready]);

  async function pickPhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // the same photo can be picked again after it was taken off
    e.target.value = "";
    if (!file) return;
    setPhotoFailed(false);
    try {
      setPhoto(await readCardPhoto(file));
      setFocus(null);
    } catch {
      setPhotoFailed(true);
    }
  }

  async function saveCard() {
    if (!dataUrl) return;
    const fileName = `lamour-${slug || "museum"}-${cardId}.jpg`;
    const isTouch = typeof navigator !== "undefined" && ((navigator.maxTouchPoints || 0) > 0 || "ontouchstart" in window);
    if (isTouch && typeof navigator.share === "function" && typeof File === "function") {
      try {
        const blob = await fetch(dataUrl).then((r) => r.blob());
        const file = new File([blob], fileName, { type: blob.type || "image/jpeg" });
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

      <div className="relative left-1/2 aspect-[3/2] w-[calc(100%+24px)] max-w-[640px] -translate-x-1/2">
        {dataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={dataUrl}
            alt={`${him} & ${her}: QR-тай бэлгийн карт, ${card.label}`}
            className="rise-in h-full w-full rotate-[-1.5deg] rounded-lg shadow-[0_30px_60px_-24px_rgba(0,0,0,0.85)]"
          />
        ) : failed ? (
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="h-full w-full cursor-pointer px-6 text-[0.9375rem] text-blush">
            Картыг зурж чадсангүй. <span className="text-gilt-hi link-quiet">Дахин оролдох</span>
          </button>
        ) : (
          <p role="status" className="flex h-full items-center justify-center text-[0.9375rem] text-blush">Картыг чинь зурж байна…</p>
        )}
      </div>

      <input ref={photoInput} type="file" accept="image/*" onChange={pickPhoto} className="hidden" aria-label="Картан дээр тавих зураг" />
      {/* the row keeps its height on cards without a photo, so nothing below jumps */}
      <div className="mt-5 flex min-h-11 items-center justify-center gap-6 text-[0.9375rem]">
        {card.photo ? (
          <>
            <button type="button" onClick={() => photoInput.current?.click()} className="min-h-11 cursor-pointer text-gilt-hi link-quiet hover:text-ivory">
              {photo ? "Зургаа солих" : "Өөрсдийн зургаа тавих"}
            </button>
            {photo && (
              <button type="button" onClick={() => setPhoto(null)} className="min-h-11 cursor-pointer text-blush link-quiet hover:text-gilt-hi">Зургаа авах</button>
            )}
          </>
        ) : (
          <span className="text-sm text-mute">{CARDS.length} загвараас сонгоорой.</span>
        )}
      </div>
      {shownPhoto && (
        <label className="mx-auto mb-2 flex min-h-11 max-w-xs items-center gap-4 text-sm text-blush">
          <span className="shrink-0">Зургаа зөөх</span>
          <input type="range" min={0} max={100} value={Math.round((focus ?? 0.5) * 100)} onChange={(e) => setFocus(Number(e.target.value) / 100)} className="h-11 w-full cursor-pointer accent-[#d3ae63]" />
        </label>
      )}
      {photoFailed && <p role="status" className="text-sm text-blush">Энэ зургийг нээж чадсангүй. Өөр зураг сонгоод үзээрэй.</p>}

      <div className="-mx-6 mt-2 flex snap-x gap-2.5 overflow-x-auto px-6 pb-2 pt-1.5 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-5 sm:gap-x-3 sm:gap-y-4 sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden" role="radiogroup" aria-label="Картны загвар">
        {CARDS.map((c) => {
          const active = c.id === cardId;
          return (
            <button key={c.id} type="button" role="radio" aria-checked={active} onClick={() => setCardId(c.id)} className="group w-[6.75rem] shrink-0 cursor-pointer snap-center text-center sm:w-auto">
              <span
                aria-hidden="true"
                className={`block aspect-[3/2] w-full overflow-hidden rounded-lg bg-black/30 transition-shadow duration-300 ${active ? "shadow-[0_0_0_2px_#120509,0_0_0_4px_#f2dca6]" : "shadow-[0_0_0_1px_rgba(242,220,166,0.3)] group-hover:shadow-[0_0_0_1px_rgba(242,220,166,0.8)]"}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {small[c.id] && <img src={small[c.id]} alt="" className="h-full w-full object-cover" />}
              </span>
              <span className={`mt-2 block text-sm ${active ? "text-gilt-hi" : "text-blush"}`}>{c.label}</span>
            </button>
          );
        })}
      </div>

      <button type="button" onClick={saveCard} disabled={!dataUrl} className="btn btn-gilt mt-5 min-h-14 w-full max-w-sm px-6 text-base">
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

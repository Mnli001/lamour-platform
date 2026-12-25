"use client";
import { useEffect, useRef, useState } from "react";
import type { CardId } from "@/lib/gift-card-designs";
import type { Tier } from "@/lib/schema";
import CardStrip from "../CardStrip";
import { useOnScreen } from "./Trailers";

/** Every design in the order it is shown, with the world its picture is taken from. The first lies in front, the last behind it on the left. */
const SHOWN: Record<CardId, { label: string; tier: Tier }> = {
  heart: { label: "Зүрх", tier: "2d" },
  night: { label: "Шөнө", tier: "3d" },
  peony: { label: "Цээнэ", tier: "3d" },
  polaroid: { label: "Полароид", tier: "2d" },
  moon: { label: "Сар", tier: "3d" },
  letter: { label: "Захидал", tier: "3d" },
  sakura: { label: "Сакура", tier: "3d" },
  window: { label: "Цонх", tier: "3d" },
  tulip: { label: "Алтанзул", tier: "3d" },
  ticket: { label: "Тасалбар", tier: "1d" },
  velvet: { label: "Хилэн", tier: "3d" },
  snow: { label: "Цас", tier: "3d" },
  simple: { label: "Энгийн", tier: "3d" },
  rose: { label: "Сарнай", tier: "3d" },
};
const IDS = Object.keys(SHOWN) as CardId[];
const LIST = IDS.map((id) => ({ id, label: SHOWN[id].label }));
export const CARD_COUNT = IDS.length;

/** how long each card lies in front before the next one comes */
const REST = 3400;

type Art = Partial<Record<CardId, { of: string; url: string }>>;

/** The cards fanned out in the light with the two names on them. They come forward one by one until a hand chooses. */
export default function GiftCards({ him, her, start }: { him: string; her: string; start?: string }) {
  const [box, near] = useOnScreen<HTMLDivElement>(0, false, "700px");
  const [deck, inView] = useOnScreen<HTMLDivElement>(0.5);
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  const [large, setLarge] = useState<Art>({});
  const [small, setSmall] = useState<Partial<Record<CardId, string>>>({});
  const touch = useRef<{ x: number; y: number } | null>(null);
  const of = `${him}|${her}|${start ?? ""}`;
  const n = IDS.length;

  // drawing is heavy: only near the screen, once the typing pauses, and only the card in front and its neighbours
  useEffect(() => {
    if (!near) return;
    const wanted = [0, 1, n - 1].map((d) => IDS[(at + d) % n]).filter((id) => large[id]?.of !== of);
    if (!wanted.length) return;
    let active = true;
    const t = setTimeout(async () => {
      try {
        const { renderGiftCardDataUrl } = await import("@/lib/gift-card-render");
        const wide = (deck.current?.clientWidth ?? 600) * Math.min(window.devicePixelRatio || 1, 2);
        const origin = window.location.origin;
        const url = await renderGiftCardDataUrl({ qrUrl: `${origin}/templates/3d.html?demo=1`, displayUrl: `${origin}/s/ta-hoyor`, him, her, start, tier: SHOWN[wanted[0]].tier, card: wanted[0], scale: Math.min(1, Math.max(0.4, wide / 1800)) });
        // the next one that is missing is drawn when this one is in its place
        if (active && url) setLarge((a) => ({ ...a, [wanted[0]]: { of, url } }));
      } catch {}
    }, large[wanted[0]] ? 180 : 0);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [near, at, of, him, her, start, large, n, deck]);

  const ready = [0, 1, n - 1].every((d) => large[IDS[(at + d) % n]]?.of === of);
  const begun = useRef("");
  useEffect(() => {
    if (!near || !ready || begun.current === of) return;
    let active = true;
    (async () => {
      const { renderGiftCardDataUrl } = await import("@/lib/gift-card-render");
      for (const id of IDS) {
        if (!active) return;
        try {
          const url = await renderGiftCardDataUrl({ qrUrl: `${window.location.origin}/s/ta-hoyor`, him, her, start, tier: SHOWN[id].tier, card: id, scale: 0.16 });
          if (!active) return;
          setSmall((s) => ({ ...s, [id]: url }));
        } catch {}
        await new Promise((r) => setTimeout(r, 30));
      }
      begun.current = of;
    })().catch(() => {});
    return () => {
      active = false;
    };
  }, [near, ready, of, him, her, start]);

  useEffect(() => {
    if (held || !inView || !ready || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => setAt((i) => (i + 1) % n), REST);
    return () => clearTimeout(t);
  }, [held, inView, ready, at, n]);

  function go(to: number) {
    setHeld(true);
    setAt((to + n) % n);
  }

  return (
    <div ref={box}>
      <div className="gift-card">
        <div
          ref={deck}
          className="card-deck"
          onTouchStart={(e) => {
            touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
          }}
          onTouchEnd={(e) => {
            const from = touch.current;
            touch.current = null;
            if (!from) return;
            const dx = e.changedTouches[0].clientX - from.x;
            if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(e.changedTouches[0].clientY - from.y)) go(at + (dx < 0 ? 1 : -1));
          }}
        >
          {IDS.map((id, i) => {
            // -2..2 around the front: the outer two wait unseen, so that every card comes and goes smoothly
            const d = ((i - at + n + 2) % n) - 2;
            // chosen from far down the row: its small picture stands in until it is drawn
            const url = large[id]?.url ?? small[id];
            if (d > 2 || !url) return null;
            return (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={id}
                src={url}
                alt={d === 0 ? `${him} & ${her}: QR-тай бэлгийн карт, ${SHOWN[id].label}` : ""}
                aria-hidden={d !== 0}
                data-place={d}
                width={1800}
                height={1200}
                draggable={false}
                onClick={Math.abs(d) === 1 ? () => go(i) : undefined}
              />
            );
          })}
        </div>
      </div>
      <CardStrip cards={LIST} small={small} value={IDS[at]} onPick={(id) => go(IDS.indexOf(id))} className="-mx-5 mt-14 px-5 sm:mx-0 sm:mt-20 sm:grid-cols-7 sm:px-0" />
    </div>
  );
}

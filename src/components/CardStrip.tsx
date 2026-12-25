"use client";
import { useEffect, useRef } from "react";
import type { CardId } from "@/lib/gift-card-designs";

/** The small cards a design is chosen by: a row under the finger on a phone, all of them in view from 640 px up. */
export default function CardStrip({ cards, small, value, onPick, className }: {
  cards: { id: CardId; label: string }[];
  /** the picture of each, once it is drawn */
  small: Partial<Record<CardId, string>>;
  value: CardId;
  onPick: (id: CardId) => void;
  /** how far the row reaches past the text on a phone, and its columns on a wide screen */
  className: string;
}) {
  const row = useRef<HTMLDivElement>(null);

  // the chosen one is kept in sight; only the row moves, never the page
  useEffect(() => {
    const el = row.current;
    const chosen = el?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (el && chosen) el.scrollTo({ left: chosen.offsetLeft - (el.clientWidth - chosen.offsetWidth) / 2, behavior: "smooth" });
  }, [value]);

  return (
    <div ref={row} className={`relative flex gap-2.5 overflow-x-auto pb-2 pt-1.5 [scrollbar-width:none] sm:grid sm:gap-x-3 sm:gap-y-4 sm:overflow-visible [&::-webkit-scrollbar]:hidden ${className}`} role="radiogroup" aria-label="Картны загвар">
      {cards.map((c) => {
        const active = c.id === value;
        return (
          <button key={c.id} type="button" role="radio" aria-checked={active} onClick={() => onPick(c.id)} className="group w-[6.75rem] shrink-0 cursor-pointer text-center sm:w-auto">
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
  );
}

"use client";

import { setFive, useFive } from "@/lib/five";
import { fivePrice, fmtMnt, shownPrice } from "@/lib/promo";
import { usePromo } from "./Promo";

/** The 3D palace's two packages side by side: for the two of them, or with a room for five friends. */
export default function FiveChoice({ className = "" }: { className?: string }) {
  const five = useFive();
  const onSale = usePromo() !== null;
  const ways = [
    { on: false, name: "Хоёулаа", price: shownPrice("3d", onSale), old: shownPrice("3d", false) },
    { on: true, name: "5 найзтай", price: fivePrice(onSale), old: fivePrice(false) },
  ];
  return (
    <div role="radiogroup" aria-label="3D Ордны багц" className={`grid grid-cols-2 gap-1.5 ${className}`}>
      {ways.map((w) => (
        <button
          key={w.name}
          type="button"
          role="radio"
          aria-checked={five === w.on}
          onClick={() => setFive(w.on)}
          className={`min-h-[3.25rem] cursor-pointer rounded-xl border px-2 py-1.5 text-center transition-colors ${five === w.on ? "border-gilt-hi bg-gilt/15 text-ivory shadow-[0_0_24px_-8px_rgba(255,196,110,0.8)]" : "border-gilt/30 bg-wall-deep/60 text-ivory/80 hover:border-gilt/70"}`}
        >
          <span className="block text-sm font-medium leading-tight">{w.on && <span aria-hidden="true">★ </span>}{w.name}</span>
          <span className="mt-0.5 block text-[15px] leading-tight tabular-nums text-gilt-hi">
            {fmtMnt(w.price)}
            {onSale && <s className="ml-1.5 text-[12px] text-mute"><span className="sr-only">Үндсэн үнэ </span>{fmtMnt(w.old)}</s>}
          </span>
        </button>
      ))}
    </div>
  );
}

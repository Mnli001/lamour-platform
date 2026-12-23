"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Tier } from "@/lib/schema";
import { fmtMnt, PROMO, promoActive, shownPrice } from "@/lib/promo";

const OnSale = createContext(false);

/**
 * `initial` is what the server saw when it made the page, so the first browser render always matches it.
 * A page kept from before the end date corrects itself right after, and an open page does so at midnight.
 */
export function PromoProvider({ initial, children }: { initial: boolean; children: ReactNode }) {
  const [on, setOn] = useState(initial);
  useEffect(() => {
    const check = () => setOn(promoActive());
    check();
    const left = PROMO.endsAt - Date.now();
    if (left <= 0 || left > 2 ** 31 - 1) return;
    const id = setTimeout(check, left + 50);
    return () => clearTimeout(id);
  }, []);
  return <OnSale.Provider value={on}>{children}</OnSale.Provider>;
}

/** The running sale, or null when there is none. */
export function usePromo() {
  return useContext(OnSale) ? PROMO : null;
}

/** A tier's price as the visitor pays it, with the old price crossed out while the sale runs. */
export function Price({ tier, className = "", oldClassName = "text-[13px] text-mute" }: { tier: Tier; className?: string; oldClassName?: string }) {
  const onSale = useContext(OnSale);
  return (
    <span>
      <span className={className}>{fmtMnt(shownPrice(tier, onSale))}</span>
      {onSale && (
        <s className={`block ${oldClassName}`}>
          <span className="sr-only">Үндсэн үнэ </span>
          {fmtMnt(shownPrice(tier, false))}
        </s>
      )}
    </span>
  );
}

export function usePrice(tier: Tier): string {
  return fmtMnt(shownPrice(tier, useContext(OnSale)));
}

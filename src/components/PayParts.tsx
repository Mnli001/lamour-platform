import type { ReactNode } from "react";
import type { Tier } from "@/lib/schema";
import { PLATE_V, worldPlate } from "./NightPalace";

/** What is being paid for: their own world with every light on, and their names over it. */
export function PaidFor({ tier, names, what, lit = true }: { tier: Tier; names: string; what: string; lit?: boolean }) {
  return (
    <div className="relative isolate flex aspect-video flex-col [@media(max-height:500px)]:aspect-[16/5] justify-end overflow-hidden rounded-[1.25rem] px-5 pb-4 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`${worldPlate(tier)}-wide-lit.webp?v=${PLATE_V}`} alt="" className={`absolute inset-0 -z-10 h-full w-full object-cover object-[50%_40%] ${lit ? "" : "brightness-[0.35] saturate-50"}`} />
      <span className="absolute inset-0 -z-10 bg-gradient-to-t from-[rgba(10,3,6,0.92)] via-[rgba(10,3,6,0.35)] via-45% to-transparent" />
      <p className="font-display text-[1.875rem] font-medium leading-[1.05] text-balance text-ivory [overflow-wrap:anywhere] [text-shadow:0_2px_20px_rgba(10,3,6,0.9)]">{names}</p>
      <p className="mt-1 text-[0.9375rem] text-gilt-hi">{what}</p>
    </div>
  );
}

/** The open invoice is waited for here: one light and one sentence, or, after a long while, a way to ask again. */
export function WaitingForMoney({ slow, onRetry, children }: { slow: boolean; onRetry: () => void; children?: ReactNode }) {
  return (
    <p role="status" className="flex items-start gap-3 text-[0.9375rem] leading-relaxed text-blush">
      <span className={`mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full bg-gilt-hi ${slow ? "" : "night-breath"}`} aria-hidden="true" />
      {slow ? (
        <span>
          Төлбөр хараахан ирээгүй байна. Төлсөн бол{" "}
          <button type="button" onClick={onRetry} className="cursor-pointer py-1 text-gilt-hi link-quiet">дахин шалгаарай</button>. {children}
        </span>
      ) : (
        <span>Төлбөр ормогц өөрөө нээгдэнэ.</span>
      )}
    </p>
  );
}

/** Red is kept for this alone: the money did not go through. */
export function PayError({ children }: { children: ReactNode }) {
  return <p role="alert" className="border-l-2 border-rose-400 pl-3 text-[0.9375rem] leading-relaxed text-rose-100">{children}</p>;
}

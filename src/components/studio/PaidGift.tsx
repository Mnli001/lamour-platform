"use client";

import type { Tier } from "@/lib/schema";
import GiveGift, { useFirstShow } from "../GiveGift";
import { LitPalace } from "../GiftReady";

/** Step 5 once the museum is paid for: the same moment as after a demo, inside the studio's column. */
export default function PaidGift({ tier, ...gift }: { tier: Tier; slug: string; him: string; her: string; start?: string; email?: string; editUrl?: string; owner: { museumId: string; editToken: string }; onUpgraded: () => void }) {
  const first = useFirstShow(gift.slug);
  return (
    <div className="relative isolate -mx-5 -mb-10 -mt-7 overflow-clip px-5 pb-6 pt-[19rem] sm:-m-8 sm:px-8 sm:pt-[22rem]">
      <LitPalace tier={tier} him={gift.him} her={gift.her} first={first} className="absolute inset-x-0 top-0 -z-10 h-[27rem] sm:h-[31rem]" namesClassName="absolute inset-x-0 top-2 h-40 w-full" />
      <GiveGift tier={tier} {...gift} delay={first ? 2.2 : 0} />
    </div>
  );
}

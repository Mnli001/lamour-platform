"use client";

import { useEffect } from "react";
import type { Tier } from "@/lib/schema";
import GiftReady from "./GiftReady";
import { NightCurtain, worldPlate } from "./NightPalace";
import { useDemoOwner } from "./useDemoOwner";

/** A demo that has been paid for: its owner finds the gift card and links again, anyone else goes to the gift. */
export default function DemoPublished({ viewKey, oldToken, ...gift }: {
  id: string;
  slug: string;
  tier: Tier;
  him: string;
  her: string;
  start: string;
  viewKey: string;
  oldToken: string;
}) {
  const { token } = useDemoOwner(gift.id, viewKey, oldToken);

  useEffect(() => {
    if (token === "") window.location.replace(`/s/${encodeURIComponent(gift.slug)}`);
  }, [token, gift.slug]);

  if (token) return <GiftReady token={token} {...gift} />;
  return (
    <div className="relative h-[100dvh]">
      <NightCurtain lifted={false} plate={worldPlate(gift.tier)} />
    </div>
  );
}

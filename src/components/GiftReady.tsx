"use client";

import { useEffect, useState } from "react";
import { clearTry } from "@/lib/demo-storage";
import { starLabel } from "@/lib/star-names.mjs";
import { editLink, loadStoredStudio, updateStoredStudio } from "@/lib/studio-storage";
import GiveGift, { useFirstShow } from "./GiveGift";
import type { Tier } from "@/lib/schema";
import { NightPalace, SkyNames, worldPlate } from "./NightPalace";

/** The lights stay off this long, so that they can be seen coming on. */
const DARK_MS = 600;

/** Their own world after paying: dark, then every light, their names and one heart. Later visits find it lit and at rest. */
export function LitPalace({ tier, him, her, first, className = "", namesClassName }: {
  tier: Tier;
  him: string;
  her: string;
  /** null while the browser is asked whether this gift was shown here before */
  first: boolean | null;
  className?: string;
  namesClassName: string;
}) {
  const [lit, setLit] = useState(false);
  useEffect(() => {
    if (first === null) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = setTimeout(() => setLit(true), first && !calm ? DARK_MS : 0);
    return () => clearTimeout(t);
  }, [first]);

  return (
    <div className={`overflow-hidden ${className}`}>
      <NightPalace glow={lit ? 1 : 0} plate={worldPlate(tier)} />
      <div className="night-dusk absolute inset-0" />
      {tier !== "3d" && <div className={`names-dusk ${namesClassName}`} aria-hidden="true" />}
      <SkyNames label={starLabel(him, her)} active={lit} centerY={0.5} salute={first ? "one" : "none"} className={namesClassName} />
    </div>
  );
}

/** The whole screen after a demo is paid for, and again whenever its owner comes back to the demo's address. */
export default function GiftReady({ id, tier, token, slug, him, her, start, email }: {
  id: string;
  tier: Tier;
  token: string;
  slug: string;
  him: string;
  her: string;
  start: string;
  email?: string;
}) {
  const first = useFirstShow(slug);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    clearTry(id);
    updateStoredStudio(id, { publishedSlug: slug });
    window.scrollTo(0, 0);
    setOrigin(window.location.origin);
  }, [id, slug]);

  /** the page is made again by the server, which now finds a palace; the copy in this browser follows */
  function upgraded() {
    const kept = loadStoredStudio();
    if (kept?.draft.id === id) updateStoredStudio(id, { draft: { ...kept.draft, tier: "3d" } });
    window.location.reload();
  }

  return (
    <main className="night relative isolate min-h-[100dvh] overflow-clip text-ivory">
      <h1 className="sr-only">{him} &amp; {her}</h1>
      <LitPalace tier={tier} him={him} her={her} first={first} className="absolute inset-x-0 top-0 -z-10 h-[78svh]" namesClassName="absolute inset-x-0 top-[2svh] h-[28svh] w-full" />
      <div className="mx-auto max-w-2xl px-5 pt-[50svh] pb-16 lg:pt-[56svh]">
        <GiveGift slug={slug} tier={tier} him={him} her={her} start={start} email={email} editUrl={editLink(origin, id, token)} owner={{ museumId: id, editToken: token }} onUpgraded={upgraded} delay={first ? 2.2 : 0} />
      </div>
    </main>
  );
}

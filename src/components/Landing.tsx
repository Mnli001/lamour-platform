"use client";

import { useCallback, useEffect, useState } from "react";
import type { Bond, Tier } from "@/lib/schema";
import { trackEvent } from "@/lib/analytics";
import { saveHeroChoice } from "@/lib/couple-names";
import { loadStoredStudio } from "@/lib/studio-storage";
import DemoModal from "./DemoModal";
import { worthKeeping } from "./studio/asideDraft";
import { usePromo } from "./Promo";
import { HeroSection } from "./landing/Hero";
import ReceivingSection from "./landing/ReceivingSection";
import UnfadingFlowerSection from "./landing/UnfadingFlowerSection";
import {
  ClosingSection,
  ExhibitsSection,
  FaqSection,
  GiftSection,
  SaleLine,
  SiteHeader,
  type Resume,
} from "./landing/sections";

/** The public home page. Holds the hero's choices (tier, names) and the open demo; sections live in ./landing. */
export default function Landing() {
  const [heroTier, setHeroTier] = useState<Tier>("3d");
  const [bond, setBond] = useState<Bond>("couple");
  const [him, setHim] = useState("");
  const [her, setHer] = useState("");
  const [demoTier, setDemoTier] = useState<Tier | null>(null);
  const [resume, setResume] = useState<Resume>(null);

  const onSale = usePromo() !== null;

  const openDemo = (t: Tier) => {
    trackEvent("demo_open", { tier: t });
    setDemoTier(t);
  };

  // Every link to /try takes the names and the version along, like the hero's own button.
  const carry = useCallback((t?: Tier) => saveHeroChoice({ him: him.trim(), her: her.trim(), tier: t ?? heroTier, bond }), [him, her, heroTier, bond]);

  useEffect(() => {
    const stored = loadStoredStudio();
    // a builder that was only looked into is nothing to go back to
    if (stored && worthKeeping(stored)) {
      setResume({
        names: [stored.draft.him, stored.draft.her].filter(Boolean).join(" & "),
        published: Boolean(stored.publishedSlug),
      });
    }
  }, []);

  return (
    <div className="night min-h-screen text-ivory">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:top-2 focus:left-2 focus:bg-paper focus:text-ink focus:px-3 focus:py-2">
        Гол агуулга руу очих
      </a>

      {/* the sale line and the bar lie over the sky of the first scene */}
      <SaleLine />
      <SiteHeader resume={resume} onTry={carry} />

      <main id="main" className={`overflow-x-hidden ${onSale ? "-mt-[5.75rem] lg:-mt-[6.5rem]" : "-mt-14 lg:-mt-[4.25rem]"}`}>
        <HeroSection
          him={him}
          setHim={setHim}
          her={her}
          setHer={setHer}
          bond={bond}
          setBond={setBond}
          heroTier={heroTier}
          setHeroTier={setHeroTier}
          demoOpen={demoTier !== null}
          openDemo={openDemo}
          resume={resume}
        />
        <ReceivingSection from={him} demoOpen={demoTier !== null} />
        <ExhibitsSection onTry={carry} demoOpen={demoTier !== null} openDemo={openDemo} />
        <GiftSection him={him} her={her} onTry={carry} />
        <UnfadingFlowerSection demoOpen={demoTier !== null} openDemo={openDemo} />
        <FaqSection />
      </main>

      <ClosingSection tier={heroTier} him={him} her={her} friends={bond === "friends"} demoOpen={demoTier !== null} resume={resume} onTry={carry} />

      {demoTier && <DemoModal tier={demoTier} onTry={carry} onClose={() => setDemoTier(null)} />}
    </div>
  );
}

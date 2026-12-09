"use client";

import { useEffect, useState } from "react";
import type { Tier } from "@/lib/schema";
import { trackEvent } from "@/lib/analytics";
import { loadStoredStudio } from "@/lib/studio-storage";
import Analytics from "./Analytics";
import DemoModal from "./DemoModal";
import { createHref } from "./landing/content";
import {
  ClosingSection,
  ExhibitsSection,
  FaqSection,
  GiftSection,
  HeroSection,
  HighlightsStrip,
  HowSection,
  SiteFooter,
  SiteHeader,
  type Resume,
} from "./landing/sections";

/** The public home page. Holds the hero's choices (tier, names) and the open demo; sections live in ./landing. */
export default function Landing() {
  const [heroTier, setHeroTier] = useState<Tier>("3d");
  const [him, setHim] = useState("");
  const [her, setHer] = useState("");
  const [demoTier, setDemoTier] = useState<Tier | null>(null);
  const [resume, setResume] = useState<Resume>(null);

  const openDemo = (t: Tier) => {
    trackEvent("demo_open", { tier: t });
    setDemoTier(t);
  };

  useEffect(() => {
    const stored = loadStoredStudio();
    if (stored) {
      setResume({
        names: [stored.draft.him, stored.draft.her].filter(Boolean).join(" & "),
        published: Boolean(stored.publishedSlug),
      });
    }
  }, []);

  const coupleLabel = him.trim() || her.trim() ? `${him.trim() || "…"} & ${her.trim() || "…"}` : "Та хоёрын нэр";

  return (
    <div className="min-h-screen bg-wall text-ivory overflow-x-hidden">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:top-2 focus:left-2 focus:bg-paper focus:text-ink focus:px-3 focus:py-2">
        Гол агуулга руу очих
      </a>

      <SiteHeader resume={resume} />

      <main id="main">
        <HeroSection
          heroTier={heroTier}
          setHeroTier={setHeroTier}
          demoOpen={demoTier !== null}
          openDemo={openDemo}
          resume={resume}
        />
        <HighlightsStrip />
        <ExhibitsSection him={him} her={her} demoOpen={demoTier !== null} openDemo={openDemo} />
        <HowSection />
        <GiftSection him={him} setHim={setHim} her={her} setHer={setHer} heroTier={heroTier} coupleLabel={coupleLabel} />
        <FaqSection />
        <ClosingSection ctaHref={resume ? "/create" : createHref(heroTier, him, her)} resume={resume} openDemo={openDemo} />
      </main>

      <SiteFooter />
      <Analytics />

      {demoTier && <DemoModal tier={demoTier} onClose={() => setDemoTier(null)} />}
    </div>
  );
}

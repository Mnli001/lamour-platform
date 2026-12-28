import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { flushSync } from "react-dom";
import type { Bond, Tier } from "@/lib/schema";
import { trackEvent } from "@/lib/analytics";
import { nameLabels, saveHeroChoice } from "@/lib/couple-names";
import { fmtMnt, shownPrice } from "@/lib/promo";
import { createStarNames, starLabel } from "@/lib/star-names.mjs";
import { TALL } from "../NightPalace";
import BondChoice from "../BondChoice";
import FiveChoice from "../FiveChoice";
import { usePromo } from "../Promo";
import { Air, AIR } from "./Air";
import { EXHIBITS, TERMS, TIERS } from "./content";
import { useOnScreen } from "./Trailers";
import { LiveWorld, warmWorlds } from "./Worlds";
import type { Resume } from "./sections";

type Sky = ReturnType<typeof createStarNames>;

const SAMPLE = "Бат & Сараа";

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** What their memories become, in the words of each version. */
const BECOMES: Record<Tier, string> = { "1d": "амьд цомог болно", "2d": "амьд музей болно", "3d": "амьд ордон болно" };

/** The first screen: the world of the chosen version lights up and the stars write the visitor's own names above it. */
export function HeroSection({
  him,
  setHim,
  her,
  setHer,
  bond,
  setBond,
  heroTier,
  setHeroTier,
  demoOpen,
  openDemo,
  resume,
}: {
  him: string;
  setHim: (v: string) => void;
  her: string;
  setHer: (v: string) => void;
  bond: Bond;
  setBond: (b: Bond) => void;
  heroTier: Tier;
  setHeroTier: (t: Tier) => void;
  demoOpen: boolean;
  openDemo: (t: Tier) => void;
  resume: Resume;
}) {
  const [section, onScreen] = useOnScreen<HTMLElement>(0.05, true);
  const canvas = useRef<HTMLCanvasElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const himInput = useRef<HTMLInputElement>(null);
  const herInput = useRef<HTMLInputElement>(null);
  const sky = useRef<Sky | null>(null);
  const written = useRef("");
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const label = starLabel(him, her) || SAMPLE;
  const latest = useRef(label);
  const friends = useRef(false);
  const [typing, setTyping] = useState(false);
  /** The names are a treat for those who want it, not a form everyone meets first. */
  const [naming, setNaming] = useState(false);
  const running = onScreen && !demoOpen;
  const onSale = usePromo() !== null;
  const names = nameLabels({ bond, tier: heroTier, cast: "mm" });

  useEffect(() => {
    latest.current = label;
  }, [label]);

  useEffect(() => {
    friends.current = bond === "friends";
  }, [bond]);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !title.current) return;
    let alive = true;
    const font = getComputedStyle(title.current).fontFamily;
    const tall = window.matchMedia(TALL).matches;
    const begin = performance.now();
    const salute = () => {
      const s = sky.current;
      if (!s) return;
      s.launch(0.5, tall ? 0.2 : 0.2, { scale: tall ? 1 : 1.7 });
      s.launch(tall ? 0.2 : 0.2, 0.3, { delay: 0.35, scale: tall ? 0.6 : 1.1 });
      s.launch(tall ? 0.8 : 0.8, 0.27, { delay: 0.6, scale: tall ? 0.6 : 1.1 });
      s.launch(0.34, 0.14, { delay: 1.1, scale: tall ? 0.5 : 0.9, heart: false });
      s.launch(0.68, 0.13, { delay: 1.35, scale: tall ? 0.5 : 0.9, heart: false });
    };
    const ready = document.fonts?.load ? document.fonts.load(`600 80px ${font}`, SAMPLE) : Promise.resolve();
    Promise.race([ready, new Promise((r) => setTimeout(r, 1500))])
      .catch(() => {})
      .then(() => {
        if (!alive) return;
        const maxSize = tall ? Math.min(74, window.innerWidth * 0.19) : Math.min(158, window.innerWidth * 0.105, window.innerHeight * 0.18);
        sky.current = createStarNames(el, {
          font,
          // under the fixed header, above the palace flags
          centerY: Math.max(tall ? 0.225 : 0.215, (108 + maxSize * 0.62) / Math.max(1, el.clientHeight)),
          maxSize,
          star: () => friends.current,
          onFormed: salute,
        });
        // the names arrive while the lights are still spreading
        setTimeout(() => {
          if (!alive) return;
          written.current = latest.current;
          sky.current?.write(latest.current);
        }, Math.max(0, 1000 - (performance.now() - begin)));
      });
    return () => {
      alive = false;
      sky.current?.destroy();
      sky.current = null;
    };
  }, []);

  // On a phone the keyboard hides the sky, so the stars wait until typing is done.
  useEffect(() => {
    if (!sky.current || written.current === label) return;
    if (typing && window.matchMedia("(pointer: coarse)").matches) return;
    const id = setTimeout(() => {
      written.current = label;
      sky.current?.write(label);
    }, typing ? 320 : 60);
    return () => clearTimeout(id);
  }, [label, typing]);

  useEffect(() => {
    if (running) sky.current?.resume();
    else sky.current?.pause();
    if (!running) return;
    const id = setInterval(() => {
      if (document.hidden) return;
      const left = Math.random() < 0.5;
      sky.current?.launch(left ? 0.08 + Math.random() * 0.18 : 0.74 + Math.random() * 0.18, 0.16 + Math.random() * 0.2, { scale: window.innerWidth < 640 ? 0.55 : 0.95, heart: Math.random() < 0.6 });
    }, 6500);
    return () => clearInterval(id);
  }, [running]);

  // Another version: the stars let go of the names, its lights come on, and the names are written again over the new world.
  const world = useRef(heroTier);
  useEffect(() => {
    if (world.current === heroTier) return;
    world.current = heroTier;
    if (calm()) return;
    sky.current?.write("");
    const id = setTimeout(() => {
      written.current = latest.current;
      sky.current?.write(latest.current);
    }, 1500);
    return () => clearTimeout(id);
  }, [heroTier]);

  useEffect(() => {
    const id = setTimeout(() => warmWorlds(TIERS), 4000);
    return () => clearTimeout(id);
  }, []);

  const doneTyping = () => {
    setTyping(false);
    if (window.matchMedia("(pointer: coarse)").matches && written.current !== latest.current) {
      window.scrollTo({ top: 0, behavior: calm() ? "auto" : "smooth" });
    }
  };
  const onNameKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (e.currentTarget !== herInput.current && !her.trim()) herInput.current?.focus();
    else e.currentTarget.blur();
  };

  return (
    <section ref={section} id="top" className="relative isolate min-h-[100svh] flex flex-col bg-wall overflow-hidden">
      <div className={`hero-plate hero-air hero-air-${heroTier} absolute inset-x-0 top-0 overflow-hidden`}>
        <LiveWorld tier={heroTier} running={running} position="hero-place" />
        <div className="lg:hidden">
          <Air key={heroTier} kind={AIR[heroTier]} count={12} />
        </div>
        <div className="hero-dusk absolute inset-0 pointer-events-none" />
      </div>
      <canvas
        ref={canvas}
        aria-hidden="true"
        onPointerDown={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          swipe.current = { x: e.clientX, y: e.clientY };
          sky.current?.burst((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, r.width < 640 ? 0.6 : 1);
        }}
        onPointerUp={(e) => {
          const from = swipe.current;
          swipe.current = null;
          if (!from || e.pointerType === "mouse") return;
          const dx = e.clientX - from.x;
          if (Math.abs(dx) < 44 || Math.abs(dx) < Math.abs(e.clientY - from.y) * 1.4) return;
          setHeroTier(TIERS[(TIERS.indexOf(heroTier) + (dx < 0 ? 1 : TIERS.length - 1)) % TIERS.length]);
        }}
        onPointerCancel={() => (swipe.current = null)}
        className="hero-plate absolute inset-x-0 top-0 w-full z-10 touch-pan-y"
      />
      {/* on a phone the worlds also change under the finger */}
      <div className="hero-swipe lg:hidden" aria-hidden="true">
        <svg width="12" height="22" viewBox="0 0 12 22" fill="none"><path d="M10 2L2 11L10 20" stroke="currentColor" strokeWidth="1.5" /></svg>
        <svg width="12" height="22" viewBox="0 0 12 22" fill="none"><path d="M2 2L10 11L2 20" stroke="currentColor" strokeWidth="1.5" /></svg>
      </div>

      {/* Sky and palace stay clear of text */}
      <div className="flex-1 min-h-[min(27rem,54svh)] lg:min-h-[min(34rem,57svh)] pointer-events-none" aria-hidden="true" />

      <div className="hero-words relative z-20 w-full max-w-7xl mx-auto px-5 sm:px-8 pb-5 sm:pb-10 grid lg:grid-cols-12 gap-3.5 sm:gap-6 lg:gap-12 lg:items-end pointer-events-none">
        <div className="lg:col-span-6 text-center lg:text-left">
          <h1
            ref={title}
            className="rise-in font-display font-medium text-[clamp(1.95rem,8.8vw,2.4rem)] leading-[1.02] sm:text-6xl lg:text-[4.6rem] lg:leading-[0.96] text-ivory tracking-tight [text-shadow:0_2px_30px_rgba(10,3,6,0.9)]"
          >
            Та хоёрын дурсамж
            <span key={heroTier} className="hero-becomes block pb-1 italic font-normal text-gilt-grad [text-shadow:none]">{BECOMES[heroTier]}</span>
          </h1>
          <p
            style={{ "--d": "0.12s" } as React.CSSProperties}
            className="hero-sub rise-in text-balance mt-2.5 sm:mt-4 mx-auto lg:mx-0 max-w-lg text-[0.92rem] sm:text-lg leading-snug sm:leading-relaxed text-ivory/85"
          >
            {bond === "friends" ? "Найздаа" : "Хайртдаа"} өгөх бэлэг. Зургаа оруулаад, холбоосыг нь явуулна. Нээхэд нь дурсамж чинь угтана.
          </p>
        </div>

        <div
          style={{ "--d": "0.22s" } as React.CSSProperties}
          className="rise-in lg:col-span-6 pointer-events-auto w-full max-w-xl mx-auto lg:mr-0 lg:rounded-2xl lg:border lg:border-gilt/25 lg:bg-wall-deep/70 lg:backdrop-blur-xl lg:p-5"
        >
          <div role="radiogroup" aria-label="Музейн загвар сонгох" className="grid grid-cols-3 gap-1.5">
            {TIERS.map((t) => {
              const active = t === heroTier;
              return (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setHeroTier(t)}
                  className={`world-pick relative isolate overflow-hidden rounded-xl border px-1.5 pb-1.5 pt-9 text-center cursor-pointer sm:pt-12 ${active ? "is-on border-gilt-hi text-ivory" : "border-gilt/25 text-ivory/85 hover:border-gilt/60 hover:text-ivory"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/hero/live-${t}-card.webp?v=2`} alt="" width={330} height={220} className="absolute inset-0 -z-10 h-full w-full object-cover" />
                  <span className="block text-[13px] sm:text-sm font-medium leading-tight">{EXHIBITS[t].name}</span>
                  <span className="block text-[11.5px] sm:text-[13px] leading-tight text-ivory/80">{EXHIBITS[t].how}</span>
                  <span className="mt-0.5 block text-[13px] leading-tight tabular-nums text-gilt-hi">{fmtMnt(shownPrice(t, onSale))}</span>
                </button>
              );
            })}
          </div>

          {heroTier === "3d" && <FiveChoice className="rise-in mt-2" />}

          <div className="mt-2.5 grid grid-cols-[1.45fr_1fr] sm:grid-cols-[1.25fr_1fr] gap-2">
            <Link
              href={resume ? "/create" : "/try"}
              onClick={() => {
                saveHeroChoice({ him: him.trim(), her: her.trim(), tier: heroTier, bond });
                trackEvent("studio_start", { tier: heroTier, hasNames: Boolean(him.trim() || her.trim()), from: "hero_cta" });
              }}
              className="btn btn-gilt hero-cta !rounded-full px-3 sm:px-6 py-3.5 text-base whitespace-nowrap"
            >
              <span>{resume ? "Үргэлжлүүлэх" : "Үнэгүй турших"}</span>
              <span aria-hidden="true">→</span>
            </Link>
            <button
              type="button"
              onClick={() => openDemo(heroTier)}
              className="min-h-11 inline-flex items-center justify-center gap-2 rounded-full border border-gilt/40 bg-wall-deep/60 text-ivory px-3 sm:px-5 py-2.5 text-sm whitespace-nowrap hover:border-gilt-hi hover:bg-wall-deep/85 transition-colors cursor-pointer"
            >
              <svg width="13" height="13" viewBox="0 0 14 14" fill="currentColor" className="text-gilt-hi" aria-hidden="true">
                <path d="M3.5 2.2L11.5 7L3.5 11.8V2.2Z" />
              </svg>
              <span>Жишээ үзэх<span className="hidden sm:inline"> · {EXHIBITS[heroTier].name}</span></span>
            </button>
          </div>

          {!resume && (
            <>
              <p className="mt-2.5 text-balance text-center text-[13px] leading-snug text-blush sm:text-sm">Хийж үзэх үнэгүй. Таалагдвал {TERMS.toLowerCase()}</p>
              {naming ? (
                <div className="rise-in mt-2.5">
                  <BondChoice value={bond} onChange={setBond} className="mb-2.5" />
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      ref={himInput}
                      value={him}
                      onChange={(e) => setHim(e.target.value)}
                      onFocus={() => setTyping(true)}
                      onBlur={doneTyping}
                      onKeyDown={onNameKey}
                      maxLength={24}
                      autoComplete="off"
                      enterKeyHint="next"
                      aria-label={names.him}
                      placeholder={names.him}
                      className="field !bg-wall-deep/75 !border-gilt/45 !py-3 !text-base"
                    />
                    <input
                      ref={herInput}
                      value={her}
                      onChange={(e) => setHer(e.target.value)}
                      onFocus={() => setTyping(true)}
                      onBlur={doneTyping}
                      onKeyDown={onNameKey}
                      maxLength={24}
                      autoComplete="off"
                      enterKeyHint="done"
                      aria-label={names.her}
                      placeholder={names.her}
                      className="field !bg-wall-deep/75 !border-gilt/45 !py-3 !text-base"
                    />
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    // at once: a phone opens its keyboard only within the tap itself
                    flushSync(() => setNaming(true));
                    himInput.current?.focus();
                  }}
                  className="mx-auto flex min-h-11 cursor-pointer items-center text-sm text-gilt-hi link-quiet hover:text-ivory"
                >
                  Хоёр нэрээ тэнгэрт бичиж үзэх
                </button>
              )}
            </>
          )}

          {resume && (
            <p className="mt-3 text-center text-[13px] sm:text-sm text-blush/90">
              {resume.names ? `«${resume.names}» ` : ""}
              {resume.published ? resume.names ? "музей чинь нээлттэй байна. " : "Музей чинь нээлттэй байна. " : resume.names ? "хадгалсан ноорог чинь бэлэн байна. " : "Хадгалсан ноорог чинь бэлэн байна. "}
              <Link href="/create" className="text-gilt-hi underline underline-offset-4 hover:text-ivory">
                {resume.published ? "Засах" : "Үргэлжлүүлэх"}
              </Link>
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

import { memo, useEffect, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import type { Tier } from "@/lib/schema";
import { trackEvent } from "@/lib/analytics";
import { saveHeroChoice } from "@/lib/couple-names";
import { fmtMnt, shownPrice } from "@/lib/promo";
import { createStarNames, starLabel } from "@/lib/star-names.mjs";
import { Plate, PLATE, PLATE_V, TALL } from "../NightPalace";
import { usePromo } from "../Promo";
import { EXHIBITS, TIERS } from "./content";
import { attachAndPlay, useOnScreen } from "./Trailers";
import type { Resume } from "./sections";

type Sky = ReturnType<typeof createStarNames>;

const SAMPLE = "Бат & Сараа";

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Dark palace, then the lights spread out from the door. The film only fades in once it is really playing. */
const PalaceNight = memo(function PalaceNight({ running }: { running: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState("");
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const saver = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (calm() || saver) return;
    const mq = window.matchMedia(TALL);
    const pick = () => {
      setPlaying(false);
      setSrc(`${PLATE}-${mq.matches ? "tall" : "wide"}.mp4?v=${PLATE_V}`);
    };
    pick();
    mq.addEventListener("change", pick);
    return () => mq.removeEventListener("change", pick);
  }, []);

  useEffect(() => {
    if (!src) return;
    const play = () => attachAndPlay(video.current, src, 1, running && !document.hidden);
    play();
    document.addEventListener("visibilitychange", play);
    window.addEventListener("pointerdown", play, { passive: true, once: true });
    return () => {
      document.removeEventListener("visibilitychange", play);
      window.removeEventListener("pointerdown", play);
    };
  }, [src, running]);

  const cover = "absolute inset-0 w-full h-full object-cover object-[50%_30%]";
  return (
    <div className="hero-plate absolute inset-x-0 top-0 overflow-hidden pointer-events-none select-none" aria-hidden="true">
      <Plate kind="dark" className={cover} />
      <div className="hero-lit absolute inset-0">
        <Plate kind="lit" className={cover} />
        {src && (
          <video
            ref={video}
            loop
            muted
            playsInline
            disablePictureInPicture
            onPlaying={() => setPlaying(true)}
            className={`${cover} transition-opacity duration-1000 ${playing ? "opacity-100" : "opacity-0"}`}
          />
        )}
      </div>
      <div className="hero-dusk absolute inset-0" />
    </div>
  );
});

/** The first screen: a night palace lights up and the stars write the visitor's own names above it. */
export function HeroSection({
  him,
  setHim,
  her,
  setHer,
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
  heroTier: Tier;
  setHeroTier: (t: Tier) => void;
  demoOpen: boolean;
  openDemo: (t: Tier) => void;
  resume: Resume;
}) {
  const [section, onScreen] = useOnScreen<HTMLElement>(0.05, true);
  const canvas = useRef<HTMLCanvasElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const herInput = useRef<HTMLInputElement>(null);
  const sky = useRef<Sky | null>(null);
  const written = useRef("");
  const label = starLabel(him, her) || SAMPLE;
  const latest = useRef(label);
  const [typing, setTyping] = useState(false);
  const running = onScreen && !demoOpen;
  const onSale = usePromo() !== null;

  useEffect(() => {
    latest.current = label;
  }, [label]);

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
      <PalaceNight running={running} />
      <canvas
        ref={canvas}
        aria-hidden="true"
        onPointerDown={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          sky.current?.burst((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, r.width < 640 ? 0.6 : 1);
        }}
        className="hero-plate absolute inset-x-0 top-0 w-full z-10 touch-pan-y"
      />

      {/* Sky and palace stay clear of text */}
      <div className="flex-1 min-h-[min(24.5rem,55svh)] lg:min-h-[min(34rem,57svh)] pointer-events-none" aria-hidden="true" />

      <div className="relative z-20 w-full max-w-7xl mx-auto px-5 sm:px-8 pb-7 sm:pb-10 grid lg:grid-cols-12 gap-6 lg:gap-12 lg:items-end pointer-events-none">
        <div className="lg:col-span-6 text-center lg:text-left">
          <h1
            ref={title}
            className="rise-in font-display font-medium text-[2.5rem] leading-[1] sm:text-6xl lg:text-[4.6rem] lg:leading-[0.96] text-ivory tracking-tight [text-shadow:0_2px_30px_rgba(10,3,6,0.9)]"
          >
            Та хоёрын дурсамж
            <span className="block pb-1 italic font-normal text-gilt-grad [text-shadow:none]">амьд музей болно</span>
          </h1>
          <p
            style={{ "--d": "0.12s" } as React.CSSProperties}
            className="hero-sub rise-in mt-2.5 sm:mt-4 mx-auto lg:mx-0 max-w-lg text-[0.92rem] sm:text-lg leading-snug sm:leading-relaxed text-ivory/85"
          >
            Зураг, захидлаа оруулаад өөрөө бүтээнэ. Хайрт чинь <span className="whitespace-nowrap">QR-ыг</span> нь уншуулаад шууд дотор нь орно.
          </p>
        </div>

        <div
          style={{ "--d": "0.22s" } as React.CSSProperties}
          className="rise-in lg:col-span-6 pointer-events-auto w-full max-w-xl mx-auto lg:mr-0 lg:rounded-2xl lg:border lg:border-gilt/25 lg:bg-wall-deep/70 lg:backdrop-blur-xl lg:p-5"
        >
          <p className="hidden sm:block mb-2.5 text-sm text-gilt-hi">Хоёр нэрээ бичээрэй. Тэнгэрт одоор бичигдэнэ.</p>
          <div className="grid grid-cols-2 gap-2.5">
            <input
              value={him}
              onChange={(e) => setHim(e.target.value)}
              onFocus={() => setTyping(true)}
              onBlur={doneTyping}
              onKeyDown={onNameKey}
              maxLength={24}
              autoComplete="off"
              enterKeyHint="next"
              aria-label="Залуугийн нэр"
              placeholder="Залуугийн нэр"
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
              aria-label="Бүсгүйн нэр"
              placeholder="Бүсгүйн нэр"
              className="field !bg-wall-deep/75 !border-gilt/45 !py-3 !text-base"
            />
          </div>

          <div role="radiogroup" aria-label="Музейн загвар сонгох" className="mt-2.5 grid grid-cols-3 gap-1.5">
            {TIERS.map((t) => {
              const active = t === heroTier;
              return (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setHeroTier(t)}
                  className={`min-h-11 rounded-xl border px-2 py-1.5 text-center transition-colors cursor-pointer ${
                    active ? "border-gilt-hi bg-gilt/20 text-ivory" : "border-gilt/20 bg-wall-deep/60 text-blush/80 hover:border-gilt/50 hover:text-ivory"
                  }`}
                >
                  <span className="block text-[13px] sm:text-sm font-medium leading-tight">{EXHIBITS[t].name}</span>
                  <span className="block text-[13px] leading-tight tabular-nums text-gilt-hi">{fmtMnt(shownPrice(t, onSale))}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-2.5 grid sm:grid-cols-[1.25fr_1fr] gap-2.5">
            <Link
              href={resume ? "/create" : "/try"}
              onClick={() => {
                saveHeroChoice({ him: him.trim(), her: her.trim(), tier: heroTier });
                trackEvent("studio_start", { tier: heroTier, hasNames: Boolean(him.trim() || her.trim()), from: "hero_cta" });
              }}
              className="btn btn-gilt hero-cta !rounded-full px-6 py-3.5 text-base"
            >
              <span>{resume ? "Музейгээ үргэлжлүүлэх" : "Үнэгүй турших"}</span>
              <span aria-hidden="true">→</span>
            </Link>
            <button
              type="button"
              onClick={() => openDemo(heroTier)}
              className="min-h-11 inline-flex items-center justify-center gap-2 rounded-full border border-gilt/40 bg-wall-deep/60 text-ivory px-5 py-2.5 text-sm hover:border-gilt-hi hover:bg-wall-deep/85 transition-colors cursor-pointer"
            >
              <svg width="13" height="13" viewBox="0 0 14 14" fill="currentColor" className="text-gilt-hi" aria-hidden="true">
                <path d="M3.5 2.2L11.5 7L3.5 11.8V2.2Z" />
              </svg>
              <span>Жишээ үзэх · {EXHIBITS[heroTier].name}</span>
            </button>
          </div>

          {resume && (
            <p className="mt-3 text-center text-[13px] sm:text-sm text-blush/90">
              {resume.names ? `«${resume.names}» ` : ""}
              {resume.published ? "музей чинь нээлттэй байна. " : "хадгалсан ноорог чинь бэлэн байна. "}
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

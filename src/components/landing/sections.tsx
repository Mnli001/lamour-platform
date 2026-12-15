import { memo, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { PRICES_MNT, type Tier } from "@/lib/schema";
import { CARD_THEMES, renderGiftCardDataUrl, type CardTheme, type CardThemeId } from "@/lib/gift-card-render";
import { CONTACT_INSTAGRAM } from "@/lib/site";
import { trackEvent } from "@/lib/analytics";
import LamourLogo, { LamourCrest } from "../LamourLogo";
import { createHref, DWELL_MS, EXHIBITS, FAQS, GIFT_POINTS, NAV, STEPS, TIERS } from "./content";
import { FramedTrailer, HeroBackdropVideo, useOnScreen } from "./Trailers";

export type Resume = { names: string; published: boolean } | null;

function Reveal({ children, className = "" }: { children: ReactNode; className?: string }) {
  const [ref, visible] = useOnScreen<HTMLDivElement>(0.08, false);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (visible) setShown(true);
  }, [visible]);
  return (
    <div ref={ref} data-visible={shown} className={`reveal ${className}`}>
      {children}
    </div>
  );
}

const PROMO_CODE = "WELCOME20";

function PromoCopyButton({ compact = false }: { compact?: boolean }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(PROMO_CODE).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title="Купон кодыг хуулах"
      className={`inline-flex items-center gap-1.5 rounded-full border border-gilt/50 bg-wall-deep/70 text-gilt-hi font-mono font-semibold tracking-wider hover:border-gilt-hi hover:bg-gilt/20 transition-colors cursor-pointer ${
        compact ? "px-2.5 py-0.5 text-[11px]" : "px-3.5 py-1 text-xs"
      }`}
    >
      <span>{copied ? "Хуулагдлаа ✓" : PROMO_CODE}</span>
      {!copied && (
        <svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="opacity-80">
          <rect x="5" y="5" width="9" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
          <path d="M11 3.5V3A1.5 1.5 0 0 0 9.5 1.5H3A1.5 1.5 0 0 0 1.5 3v6.5A1.5 1.5 0 0 0 3 11h.5" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      )}
    </button>
  );
}

/** Floating translucent velvet-glass navigation bar with December 20% promo bar. */
export function SiteHeader({ resume }: { resume: Resume }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`fixed top-0 inset-x-0 z-40 transition-all duration-300 ${
        scrolled
          ? "bg-wall-deep/82 backdrop-blur-xl border-b border-gilt/15 shadow-[0_12px_40px_-18px_rgba(0,0,0,0.85)]"
          : "bg-gradient-to-b from-wall-deep/75 to-transparent border-b border-transparent"
      }`}
    >
      {/* December 20% OFF promo strip */}
      <div className="bg-gradient-to-r from-[#2c0916] via-[#54132a] to-[#2c0916] border-b border-gilt/25 px-3 py-1.5 text-center">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11px] sm:text-xs text-ivory/95">
          <span>
            <span className="text-gilt-hi mr-1" aria-hidden="true">✦</span>
            12-р сарыг дуустал <strong className="text-gilt-hi font-semibold">20% хямдралтай</strong>
          </span>
          <span className="hidden sm:inline text-gilt/40" aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="text-blush/90">Код:</span>
            <PromoCopyButton compact />
          </span>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 sm:h-20 flex items-center justify-between gap-4">
        <a href="#top" aria-label="L'AMOUR нүүр хуудас" className="shrink-0">
          <LamourLogo size="md" withSubtitle hideSubtitleOnMobile />
        </a>

        <nav aria-label="Үндсэн цэс" className="hidden md:flex items-center gap-9 text-xs tracking-[0.18em] uppercase text-blush/85">
          {NAV.map(([href, label]) => (
            <a key={href} href={href} className="hover:text-ivory transition-colors">
              {label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          <Link
            href={resume ? "/create" : "/try"}
            className="inline-flex items-center justify-center rounded-full bg-gradient-to-b from-[#efdcab] to-[#d3ae63] text-ink font-semibold px-4 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-sm tracking-wide hover:brightness-105 transition-all whitespace-nowrap shadow-[0_8px_24px_-10px_rgba(0,0,0,0.85)]"
          >
            <span className="sm:hidden">{resume ? "Үргэлжлүүлэх" : "Үнэгүй турших"}</span>
            <span className="hidden sm:inline">{resume ? "Музейгээ үргэлжлүүлэх" : "15 сек үнэгүй турших"}</span>
          </Link>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            aria-label="Цэс"
            className="md:hidden p-2 -mr-2 text-ivory/85 hover:text-ivory cursor-pointer"
          >
            <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
              <path d={menuOpen ? "M5 5L17 17M17 5L5 17" : "M3 7H19M3 15H19"} stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </button>
        </div>
      </div>
      {menuOpen && (
        <nav
          id="mobile-menu"
          aria-label="Гар утасны цэс"
          className="md:hidden bg-wall-deep/95 backdrop-blur-xl border-t border-gilt/15 px-6 py-4 flex flex-col gap-1 text-sm tracking-wide"
        >
          {NAV.map(([href, label]) => (
            <a key={href} href={href} onClick={() => setMenuOpen(false)} className="py-3 text-blush hover:text-ivory border-b border-white/5 last:border-0">
              {label}
            </a>
          ))}
        </nav>
      )}
    </header>
  );
}

/** Full-bleed cinematic Hero: no clunky forms — pure atmosphere, typography, and instant demo/create CTAs. */
export function HeroSection({
  heroTier,
  setHeroTier,
  demoOpen,
  openDemo,
  resume,
}: {
  heroTier: Tier;
  setHeroTier: (t: Tier) => void;
  demoOpen: boolean;
  openDemo: (t: Tier) => void;
  resume: Resume;
}) {
  const running = !demoOpen;

  return (
    <section id="top" className="relative min-h-[92svh] flex flex-col justify-between bg-wall-deep overflow-hidden">
      <HeroBackdropVideo tier={heroTier} onTier={setHeroTier} hold={demoOpen} />

      {/* Top spacer for fixed header + promo bar */}
      <div className="h-28 sm:h-32 shrink-0" aria-hidden="true" />

      {/* Centered editorial headline + primary CTAs */}
      <div className="relative z-30 max-w-5xl mx-auto px-5 sm:px-8 py-12 sm:py-16 text-center">
        <div className="rise-in inline-flex items-center gap-2.5 rounded-full border border-gilt/30 bg-wall-deep/55 backdrop-blur-md px-4 py-1.5 text-[11px] sm:text-xs tracking-[0.22em] uppercase text-gilt-hi">
          <span className="w-1.5 h-1.5 rounded-full bg-gilt-hi" aria-hidden="true" />
          Хайрын дурсамжийн музей
        </div>

        <h1
          style={{ "--d": "0.08s" } as React.CSSProperties}
          className="rise-in mt-6 font-display text-[2.85rem] leading-[1.03] sm:text-6xl lg:text-[5rem] lg:leading-[1.01] text-ivory tracking-tight drop-shadow-[0_12px_36px_rgba(0,0,0,0.65)]"
        >
          Та хоёрын дурсамж
          <span className="block text-gilt-grad">амьд музей болно</span>
        </h1>

        <p
          style={{ "--d": "0.16s" } as React.CSSProperties}
          className="rise-in mt-6 mx-auto max-w-xl text-base sm:text-lg leading-relaxed text-ivory/80"
        >
          Зураг, бичлэг, нууц захидлаа оруулаад 5 минутад өөрсдийн 3D ордноо бүтээ. Хайрт тань QR картаа уншуулаад шууд дотор нь орж аялна.
        </p>

        <div
          style={{ "--d": "0.24s" } as React.CSSProperties}
          className="rise-in mt-9 flex flex-col sm:flex-row items-center justify-center gap-3.5"
        >
          <Link
            href={resume ? "/create" : "/try"}
            onClick={() => trackEvent("studio_start", { tier: heroTier, from: "hero_cta" })}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 rounded-full bg-gradient-to-b from-[#efdcab] to-[#d3ae63] text-ink font-semibold px-8 py-4 text-sm sm:text-base tracking-wide hover:brightness-105 transition-all shadow-[0_18px_44px_-12px_rgba(217,184,114,0.45)]"
          >
            <span>{resume ? "Музейгээ үргэлжлүүлэх" : "15 сек үнэгүй турших"}</span>
            <span aria-hidden="true">→</span>
          </Link>

          <button
            type="button"
            onClick={() => openDemo(heroTier)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 rounded-full border border-gilt/40 bg-wall-deep/55 backdrop-blur-md text-ivory px-7 py-4 text-sm sm:text-base hover:border-gilt-hi hover:bg-wall-deep/80 transition-all cursor-pointer"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" className="text-gilt-hi" aria-hidden="true">
              <path d="M3.5 2.2L11.5 7L3.5 11.8V2.2Z" />
            </svg>
            <span>{EXHIBITS[heroTier].tab} жишээ үзэх</span>
          </button>
        </div>

        {resume && (
          <p className="rise-in mt-5 text-xs sm:text-sm text-blush/90" style={{ "--d": "0.3s" } as React.CSSProperties}>
            {resume.names ? `«${resume.names}» ` : ""}
            {resume.published ? "музей чинь нээлттэй байна — " : "хадгалсан ноорог чинь бэлэн байна — "}
            <Link href="/create" className="text-gilt-hi underline underline-offset-4 hover:text-ivory">
              {resume.published ? "Засах" : "Үргэлжлүүлэх"}
            </Link>
          </p>
        )}
      </div>

      {/* Bottom cinema switcher bar */}
      <div className="relative z-30 w-full max-w-3xl mx-auto px-5 sm:px-8 pb-8 sm:pb-10">
        <div
          role="tablist"
          aria-label="Музейн загвар сонгох"
          className="grid grid-cols-3 gap-2 rounded-2xl border border-gilt/20 bg-wall-deep/65 backdrop-blur-xl p-1.5"
        >
          {TIERS.map((t) => {
            const active = t === heroTier;
            const disc = Math.round(PRICES_MNT[t] * 0.8);
            return (
              <button
                key={t}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setHeroTier(t)}
                className={`relative overflow-hidden rounded-xl px-3 py-2.5 sm:py-3 text-left transition-colors cursor-pointer ${
                  active ? "bg-white/[0.08] text-ivory" : "text-blush/70 hover:text-ivory hover:bg-white/[0.03]"
                }`}
              >
                <span className="block text-xs sm:text-sm font-medium leading-tight">{EXHIBITS[t].tab}</span>
                <span className="mt-0.5 flex items-baseline gap-1.5 text-[11px] tabular-nums">
                  <span className="text-gilt-hi font-semibold">{disc.toLocaleString("en-US")}₮</span>
                  <span className="hidden sm:inline text-mute line-through">{PRICES_MNT[t].toLocaleString("en-US")}₮</span>
                </span>
                {active && (
                  <span
                    key={`${t}-${running}`}
                    className={`absolute inset-x-0 bottom-0 h-[2px] bg-gilt-hi ${running ? "tab-fill" : ""}`}
                    style={{ "--dwell": `${DWELL_MS}ms` } as React.CSSProperties}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/** Quiet luxury highlight strip immediately below Hero. */
export const HighlightsStrip = memo(function HighlightsStrip() {
  const items = [
    ["360°", "Чөлөөтэй алхах 3D ордон"],
    ["2 хүн", "Хоёр утаснаас зэрэг уулзана"],
    ["5 мин", "Зургаа оруулаад л бэлэн"],
    ["QR карт", "Апп татахгүй шууд нээнэ"],
  ];
  return (
    <div className="bg-wall border-y border-gilt/12">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 py-8 sm:py-10 grid grid-cols-2 lg:grid-cols-4 gap-y-6 gap-x-8">
        {items.map(([k, v]) => (
          <div key={k} className="text-center lg:text-left lg:border-l lg:first:border-l-0 border-gilt/15 lg:pl-8 lg:first:pl-0">
            <div className="font-display text-2xl sm:text-3xl text-gilt-hi">{k}</div>
            <div className="mt-1 text-xs sm:text-sm text-mute">{v}</div>
          </div>
        ))}
      </div>
    </div>
  );
});

/** Editorial tier showcase: flagship 3D full-width card + sleek 2D & 1D twin cards. */
export function ExhibitsSection({ him, her, demoOpen, openDemo }: { him: string; her: string; demoOpen: boolean; openDemo: (t: Tier) => void }) {
  const flagship = EXHIBITS["3d"];
  const others: Tier[] = ["2d", "1d"];

  return (
    <section id="exhibits" className="wall px-5 sm:px-8 py-24 sm:py-32">
      <div className="max-w-7xl mx-auto">
        <Reveal className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs tracking-[0.22em] uppercase text-gilt-hi/90">Цуглуулга</p>
            <h2 className="mt-3 font-display text-4xl sm:text-5xl lg:text-[3.5rem] leading-[1.06] text-ivory">
              Гурван ертөнц, нэг түүх
            </h2>
          </div>
          <p className="text-sm sm:text-base text-blush/85 max-w-md leading-relaxed">
            Зураг, захиагаа нэг удаа оруулахад гурвууланд нь шууд таарна. Хийж байхдаа аль нь таалагдсанаа сольж үзээд сонгоорой.
          </p>
        </Reveal>

        <Reveal className="mt-8">
          <div className="inline-flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-gilt/30 bg-gradient-to-r from-[#3a0c1d]/75 via-[#280814]/85 to-[#3a0c1d]/75 px-4 sm:px-5 py-3 text-xs sm:text-sm text-ivory/95">
            <span className="text-gilt-hi" aria-hidden="true">✦</span>
            <span>
              12-р сарыг дуустал төлбөр дээрээ <strong className="text-gilt-hi font-semibold">20% хямдрал</strong> аваарай:
            </span>
            <PromoCopyButton />
          </div>
        </Reveal>

        {/* Flagship 3D Card */}
        <Reveal className="mt-14">
          <article className="lux-card rounded-2xl p-5 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div className="lg:col-span-7">
              <FramedTrailer tier="3d" hold={demoOpen} onOpen={openDemo} aspect="aspect-[16/10]" />
            </div>
            <div className="lg:col-span-5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-gilt/35 bg-gilt/10 px-3.5 py-1 text-[11px] tracking-[0.16em] uppercase text-gilt-hi">
                Хамгийн их сонгогддог
              </span>
              <div className="mt-4 flex items-baseline justify-between gap-4">
                <h3 className="font-display text-3xl sm:text-4xl text-ivory">{flagship.name}</h3>
                <div className="text-right shrink-0 tabular-nums">
                  <span className="font-display text-3xl sm:text-4xl text-gilt-hi">
                    {Math.round(PRICES_MNT["3d"] * 0.8).toLocaleString("en-US")}₮
                  </span>
                  <span className="block text-xs text-mute line-through">
                    {PRICES_MNT["3d"].toLocaleString("en-US")}₮
                  </span>
                </div>
              </div>
              <p className="mt-1.5 text-xs tracking-widest uppercase text-mute">{flagship.tab} · {flagship.kind}</p>
              <p className="mt-4 text-sm sm:text-base leading-relaxed text-blush/90">{flagship.summary}</p>
              <ul className="mt-6 space-y-2.5 text-sm text-ivory/85 border-t border-gilt/15 pt-5">
                {flagship.features.map((f) => (
                  <li key={f} className="flex items-start gap-3">
                    <span className="text-gilt-hi/75 mt-0.5 text-xs" aria-hidden="true">—</span>
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link
                  href={createHref("3d", him, her)}
                  className="inline-flex items-center justify-center rounded-full bg-ivory text-ink font-semibold px-6 py-3 text-sm hover:bg-gilt-hi transition-colors"
                >
                  3D ордон бүтээх
                </Link>
                <button
                  type="button"
                  onClick={() => openDemo("3d")}
                  className="inline-flex items-center justify-center rounded-full border border-gilt/35 px-6 py-3 text-sm text-ivory hover:border-gilt-hi hover:bg-gilt/10 transition-colors cursor-pointer"
                >
                  Дотор нь орох
                </button>
              </div>
            </div>
          </article>
        </Reveal>

        {/* 2D & 1D Twin Cards */}
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-2 gap-8">
          {others.map((t) => {
            const ex = EXHIBITS[t];
            const orig = PRICES_MNT[t];
            const disc = Math.round(orig * 0.8);
            return (
              <Reveal key={t}>
                <article className="lux-card rounded-2xl p-5 sm:p-7 h-full flex flex-col">
                  <FramedTrailer tier={t} hold={demoOpen} onOpen={openDemo} aspect="aspect-[16/10]" />
                  <div className="mt-6 flex-1 flex flex-col">
                    <div className="flex items-baseline justify-between gap-4">
                      <h3 className="font-display text-2xl sm:text-3xl text-ivory">{ex.name}</h3>
                      <div className="text-right shrink-0 tabular-nums">
                        <span className="font-display text-2xl sm:text-3xl text-gilt-hi">{disc.toLocaleString("en-US")}₮</span>
                        <span className="block text-xs text-mute line-through">{orig.toLocaleString("en-US")}₮</span>
                      </div>
                    </div>
                    <p className="mt-1 text-xs tracking-widest uppercase text-mute">{ex.tab} · {ex.kind}</p>
                    <p className="mt-3 text-sm sm:text-base leading-relaxed text-blush/85">{ex.summary}</p>
                    <ul className="mt-5 space-y-2 text-sm text-ivory/80 border-t border-gilt/12 pt-4">
                      {ex.features.map((f) => (
                        <li key={f} className="flex items-start gap-2.5">
                          <span className="text-gilt-hi/70 mt-0.5 text-xs" aria-hidden="true">—</span>
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-6 pt-2 flex flex-wrap gap-3">
                      <Link
                        href={createHref(t, him, her)}
                        className="inline-flex items-center justify-center rounded-full bg-ivory text-ink font-semibold px-5 py-2.5 text-sm hover:bg-gilt-hi transition-colors"
                      >
                        Энэ загвараар хийх
                      </Link>
                      <button
                        type="button"
                        onClick={() => openDemo(t)}
                        className="inline-flex items-center justify-center rounded-full border border-gilt/30 px-5 py-2.5 text-sm text-ivory hover:border-gilt-hi hover:bg-gilt/10 transition-colors cursor-pointer"
                      >
                        Туршиж үзэх
                      </button>
                    </div>
                  </div>
                </article>
              </Reveal>
            );
          })}
        </div>

        {/* Sleek Future Edition Banner */}
        <Reveal className="mt-8">
          <article className="lux-card rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-center">
            <figure className="relative lg:col-span-5 aspect-video lg:aspect-auto lg:h-full overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/assets/3d-plus-rotunda.webp"
                alt="3D-PLUS ордны бөмбөгөр танхим, усан оргилуур"
                width={960}
                height={540}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-wall-deep/85 via-wall-deep/15 to-transparent" aria-hidden="true" />
              <figcaption className="absolute left-5 bottom-4 inline-flex items-center gap-2 rounded-full bg-wall-deep/75 backdrop-blur-md border border-gilt/30 px-3.5 py-1 text-xs tracking-[0.16em] uppercase text-gilt-hi">
                Тун удахгүй
              </figcaption>
            </figure>
            <div className="lg:col-span-7 p-6 sm:p-9">
              <span className="text-[11px] tracking-[0.22em] uppercase text-gilt-hi/80">Дараагийн шинэчлэл</span>
              <h3 className="mt-2 font-display text-2xl sm:text-3xl text-ivory">3D-PLUS Edition</h3>
              <p className="mt-2.5 text-sm sm:text-base leading-relaxed text-blush/85 max-w-xl">
                Илүү том, илүү бодит орчин — кино танхим, лааны гэрэлтэй ресторан, дурантай тагт, нууц цэцэрлэгтэй шинэ 3D ордон удахгүй нээгдэнэ.
              </p>
            </div>
          </article>
        </Reveal>
      </div>
    </section>
  );
}

/** 3-step luxury connected timeline with time badges and direct /try CTA. */
export const HowSection = memo(function HowSection() {
  return (
    <section id="how" className="wall-deep px-5 sm:px-8 py-24 sm:py-32 border-t border-gilt/12 relative overflow-hidden">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gilt/35 to-transparent" aria-hidden="true" />
      <div className="max-w-7xl mx-auto">
        <Reveal className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs tracking-[0.22em] uppercase text-gilt-hi/90">Хэрхэн ажилладаг вэ</p>
            <h2 className="mt-3 font-display text-4xl sm:text-5xl leading-[1.08] text-ivory">
              Ердөө <span className="text-gilt-grad">3 алхмаар</span> бэлэн болно
            </h2>
          </div>
          <p className="text-sm sm:text-base text-blush/80 max-w-md leading-relaxed">
            Ямар ч бүртгэл, урт маягт шаардлагагүй — утаснаасаа зургаа сонгоод 15 секундэд өөрсдийн Demo-г шууд үзнэ.
          </p>
        </Reveal>

        <div className="relative mt-14">
          <div
            className="hidden md:block absolute top-11 left-[16%] right-[16%] h-px bg-gradient-to-r from-gilt/20 via-gilt/60 to-gilt/20 pointer-events-none"
            aria-hidden="true"
          />
          <ol className="grid grid-cols-1 md:grid-cols-3 gap-6 relative z-10">
            {STEPS.map((s, i) => (
              <Reveal key={s.title}>
                <li className="lux-card rounded-2xl p-6 sm:p-8 h-full flex flex-col justify-between relative overflow-hidden group">
                  <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gilt/40 to-transparent opacity-60 group-hover:opacity-100 transition-opacity" aria-hidden="true" />
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-gilt/50 bg-[#18070c] font-display text-lg text-gilt-hi shadow-[0_0_24px_rgba(217,184,114,0.2)]">
                        0{i + 1}
                      </span>
                      <span className="rounded-full border border-gilt/30 bg-gilt/10 px-3 py-1 text-[11px] font-medium tracking-wider uppercase text-gilt-hi">
                        {s.badge}
                      </span>
                    </div>
                    <h3 className="mt-6 font-display text-2xl text-ivory">{s.title}</h3>
                    <p className="mt-3 text-sm sm:text-base leading-relaxed text-blush/85">{s.body}</p>
                  </div>
                </li>
              </Reveal>
            ))}
          </ol>
        </div>

        <Reveal className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-3.5">
          <Link
            href="/try"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#efdcab] to-[#d3ae63] text-ink font-semibold px-8 py-4 text-sm sm:text-base hover:brightness-105 transition-all shadow-[0_14px_36px_-12px_rgba(217,184,114,0.45)]"
          >
            <span>15 сек үнэгүй Demo хийж үзэх</span>
            <span aria-hidden="true">→</span>
          </Link>
          <Link
            href="/create?tier=3d"
            className="w-full sm:w-auto inline-flex items-center justify-center rounded-full border border-gilt/35 px-7 py-4 text-sm text-ivory hover:border-gilt-hi hover:bg-gilt/10 transition-colors"
          >
            Бүрэн Студи рүү орох
          </Link>
        </Reveal>
      </div>
    </section>
  );
});

/** Interactive Couture QR Gift Card + Live Name Personalizer (moved out of Hero so Hero stays cinematic). */
export function GiftSection({
  him,
  setHim,
  her,
  setHer,
  heroTier,
  coupleLabel,
}: {
  him: string;
  setHim: (v: string) => void;
  her: string;
  setHer: (v: string) => void;
  heroTier: Tier;
  coupleLabel: string;
}) {
  const [themeId, setThemeId] = useState<CardThemeId>("ivory");
  const [cardUrl, setCardUrl] = useState("");

  useEffect(() => {
    let active = true;
    const origin = window.location.origin;
    renderGiftCardDataUrl({
      qrUrl: `${origin}/templates/3d.html?demo=1`,
      displayUrl: `${origin.replace(/^https?:\/\//, "")}/s/ta-hoyor`,
      title: coupleLabel,
      tier: "3d",
      themeId,
    })
      .then((url) => {
        if (active && url) setCardUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [coupleLabel, themeId]);

  return (
    <section id="gift" className="wall px-5 sm:px-8 py-24 sm:py-32 border-t border-gilt/12">
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
        <Reveal className="lg:col-span-6 flex flex-col items-center gap-6">
          <div className="relative w-full max-w-[33rem]">
            <div className="absolute -inset-6 rounded-[2rem] bg-[radial-gradient(60%_60%_at_50%_50%,rgba(217,184,114,0.18),transparent_72%)] pointer-events-none" aria-hidden="true" />
            <div className="relative -rotate-1 hover:rotate-0 transition-transform duration-700 ease-[var(--ease-curtain)]">
              {cardUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={cardUrl}
                  alt="Жишээ 3D музейг нээх L'AMOUR хэвлэлийн QR бэлгийн карт"
                  width={1800}
                  height={1200}
                  className="w-full h-auto rounded-2xl shadow-[0_44px_90px_-24px_rgba(0,0,0,0.95)] block"
                />
              ) : (
                <div
                  className="w-full aspect-[3/2] rounded-2xl border border-gilt/20 bg-white/[0.03] flex items-center justify-center text-sm text-blush"
                  aria-hidden="true"
                >
                  Картыг урлаж байна…
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-2" role="radiogroup" aria-label="Картны 3 загвар">
            {(Object.values(CARD_THEMES) as CardTheme[]).map((item) => {
              const active = item.id === themeId;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setThemeId(item.id)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs border transition-all cursor-pointer ${
                    active
                      ? "border-gilt-hi bg-gilt/15 text-ivory"
                      : "border-white/15 bg-white/[0.03] text-blush hover:border-gilt/50 hover:text-ivory"
                  }`}
                >
                  <span className="w-3 h-3 rounded-full border border-white/30" style={{ background: item.swatch }} aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </Reveal>

        <Reveal className="lg:col-span-6">
          <p className="text-xs tracking-[0.22em] uppercase text-gilt-hi/90">Хэвлэх QR бэлгийн карт</p>
          <h2 className="mt-3 font-display text-4xl sm:text-5xl leading-[1.08] text-ivory">Хайртдаа ингэж бэлэглэнэ</h2>
          <p className="mt-4 text-sm sm:text-base text-blush/85 leading-relaxed max-w-xl">
            Доор өөрсдийн нэрээ бичээд карт дээр хэрхэн харагдахыг шууд шалгаарай. Хажуугийн QR код жинхэнэ шүү — утсаараа уншуулаад үзэж болно.
          </p>

          {/* Live Name Personalizer right where it makes visual magic */}
          <form
            action="/create"
            onSubmit={(e) => {
              e.preventDefault();
              trackEvent("studio_start", { tier: heroTier, hasNames: Boolean(him.trim() || her.trim()), from: "gift_card" });
              window.location.assign(createHref(heroTier, him, her));
            }}
            className="mt-7 lux-card rounded-2xl p-5 max-w-xl"
          >
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs tracking-wide text-mute">
                Залуугийн нэр
                <input
                  value={him}
                  onChange={(e) => setHim(e.target.value)}
                  maxLength={24}
                  autoComplete="off"
                  placeholder="Бат"
                  className="field mt-1.5"
                />
              </label>
              <label className="block text-xs tracking-wide text-mute">
                Бүсгүйн нэр
                <input
                  value={her}
                  onChange={(e) => setHer(e.target.value)}
                  maxLength={24}
                  autoComplete="off"
                  placeholder="Сараа"
                  className="field mt-1.5"
                />
              </label>
            </div>
            <button
              type="submit"
              className="mt-4 w-full inline-flex items-center justify-center rounded-full bg-ivory text-ink font-semibold px-6 py-3.5 text-sm hover:bg-gilt-hi transition-colors cursor-pointer"
            >
              {him.trim() && her.trim() ? `${him.trim()} & ${her.trim()} — музейгээ бүтээх →` : "Энэ нэрээрээ музейгээ бүтээх →"}
            </button>
          </form>

          <ul className="mt-8 space-y-4 max-w-xl">
            {GIFT_POINTS.map(([title, body]) => (
              <li key={title} className="border-l border-gilt/35 pl-4">
                <p className="font-display text-xl text-ivory">{title}</p>
                <p className="mt-0.5 text-sm text-blush/80 leading-relaxed">{body}</p>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}

/** Minimal editorial FAQ accordion. */
export const FaqSection = memo(function FaqSection() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  return (
    <section id="faq" className="wall-deep px-5 sm:px-8 py-24 sm:py-32 border-t border-gilt/12">
      <div className="max-w-3xl mx-auto">
        <Reveal>
          <p className="text-xs tracking-[0.22em] uppercase text-gilt-hi/90">Тусламж</p>
          <h2 className="mt-3 font-display text-4xl sm:text-5xl leading-tight text-ivory">Түгээмэл асуултууд</h2>
        </Reveal>
        <div className="mt-12 border-t border-gilt/20">
          {FAQS.map((item, idx) => {
            const open = openFaq === idx;
            return (
              <div key={item.q} className="faq-accordion border-b border-gilt/20" data-open={open}>
                <h3>
                  <button
                    type="button"
                    id={`faq-q-${idx}`}
                    aria-expanded={open}
                    aria-controls={`faq-a-${idx}`}
                    onClick={() => setOpenFaq(open ? null : idx)}
                    className="w-full py-6 flex items-center justify-between gap-6 text-left cursor-pointer group"
                  >
                    <span className="text-base sm:text-lg text-ivory group-hover:text-gilt-hi transition-colors">{item.q}</span>
                    <svg className="faq-mark shrink-0 text-gilt-hi" width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                      <path d="M9 2V16M2 9H16" stroke="currentColor" strokeWidth="1.5" />
                    </svg>
                  </button>
                </h3>
                <div id={`faq-a-${idx}`} role="region" aria-labelledby={`faq-q-${idx}`} className="faq-accordion-content">
                  <div>
                    <p className="pb-6 text-sm sm:text-base leading-relaxed text-blush/85 max-w-2xl">{item.a}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
});

/** Monumental luxury closing invitation. */
export function ClosingSection({ ctaHref, resume, openDemo }: { ctaHref: string; resume: Resume; openDemo: (t: Tier) => void }) {
  return (
    <section className="wall px-5 sm:px-8 py-28 sm:py-36 text-center border-t border-gilt/12 relative overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(50%_60%_at_50%_50%,rgba(217,184,114,0.12),transparent_70%)] pointer-events-none" aria-hidden="true" />
      <Reveal className="relative z-10 max-w-3xl mx-auto">
        <LamourCrest className="w-14 h-14 mx-auto" />
        <h2 className="mt-7 font-display text-4xl sm:text-6xl leading-[1.06] text-ivory">
          Өөрсдийн музейгээ <span className="text-gilt-grad">өнөөдөр бүтээгээрэй</span>
        </h2>
        <p className="mt-5 text-sm sm:text-lg text-blush/85 leading-relaxed max-w-xl mx-auto">
          Эхлээд үнэгүй хийгээд дотор нь орж шалгаарай. Яг таалагдсан үедээ л QPay-ээр нээгээд хайртдаа бэлэглээрэй.
        </p>
        <div className="mt-10 flex flex-col sm:flex-row justify-center gap-3.5">
          <Link
            href={ctaHref}
            className="inline-flex items-center justify-center rounded-full bg-ivory text-ink font-semibold px-8 py-4 text-sm sm:text-base hover:bg-gilt-hi transition-colors shadow-[0_18px_44px_-12px_rgba(0,0,0,0.9)]"
          >
            {resume ? "Музейгээ үргэлжлүүлэх" : "Үнэгүй хийж эхлэх →"}
          </Link>
          <button
            type="button"
            onClick={() => openDemo("3d")}
            className="inline-flex items-center justify-center rounded-full border border-gilt/35 px-8 py-4 text-sm sm:text-base text-ivory hover:border-gilt-hi hover:bg-gilt/10 transition-colors cursor-pointer"
          >
            3D жишээ үзэх
          </button>
        </div>
      </Reveal>
    </section>
  );
}

export const SiteFooter = memo(function SiteFooter() {
  return (
    <footer className="bg-wall-deep border-t border-gilt/15 px-5 sm:px-8 py-10">
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-6 text-xs sm:text-sm text-mute">
        <LamourLogo size="sm" withSubtitle />
        <nav aria-label="Хөлийн цэс" className="flex flex-wrap justify-center gap-x-7 gap-y-2">
          {NAV.map(([href, label]) => (
            <a key={href} href={href} className="hover:text-ivory transition-colors">
              {label}
            </a>
          ))}
        </nav>
        <div className="flex flex-wrap justify-center gap-x-6 gap-y-2">
          <a href="/terms" className="hover:text-ivory transition-colors">
            Нөхцөл ба нууцлал
          </a>
          {CONTACT_INSTAGRAM && (
            <a href={`https://instagram.com/${CONTACT_INSTAGRAM}`} target="_blank" rel="noopener noreferrer" className="hover:text-ivory transition-colors">
              Instagram
            </a>
          )}
          <span>© 2026 L&apos;AMOUR</span>
        </div>
      </div>
    </footer>
  );
});

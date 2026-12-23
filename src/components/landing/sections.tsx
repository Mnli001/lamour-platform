import { memo, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import type { Tier } from "@/lib/schema";
import { renderGiftCardDataUrl } from "@/lib/gift-card-render";
import { CONTACT_INSTAGRAM } from "@/lib/site";
import { starLabel } from "@/lib/star-names.mjs";
import LamourLogo from "../LamourLogo";
import { SkyNames } from "../NightPalace";
import { Price, usePromo } from "../Promo";
import { EXHIBITS, FAQS, FAQS_IN_VIEW, NAV, STEPS } from "./content";
import { useOnScreen, WorldWindow } from "./Trailers";
import { LiveWorld } from "./Worlds";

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

/** The first line of the page. It scrolls away; the checkout takes the discount off by itself. */
export function SaleLine() {
  const promo = usePromo();
  if (!promo) return null;
  return (
    <p className="relative z-30 flex h-9 items-center justify-center whitespace-nowrap px-3 text-sm text-gilt-hi [text-shadow:0_1px_8px_rgba(10,3,6,0.9)]">
      {promo.label} {promo.percent}% хямдралтай
    </p>
  );
}

/** Goes out of the way while reading down and returns when scrolling up. */
export function SiteHeader({ resume, onTry }: { resume: Resume; onTry: () => void }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [atTop, setAtTop] = useState(true);
  const [away, setAway] = useState(false);
  /** No more than one gold button on a screen: this one gives way to any other. */
  const [alone, setAlone] = useState(false);

  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      setAtTop(y < 60);
      if (Math.abs(y - last) < 6) return;
      setAway(y > last && y > 120);
      last = y;
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const seen = new Set<Element>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) seen.add(e.target);
        else seen.delete(e.target);
      }
      setAlone(seen.size === 0);
    });
    document.querySelectorAll("main .btn-gilt, [data-last-scene]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <header
      className={`sticky top-0 z-40 transition-[translate,background-color] duration-[260ms] ease-curtain has-[:focus-visible]:translate-y-0 ${
        away && !menuOpen ? "-translate-y-full" : ""
      } ${atTop && !menuOpen ? "" : "bg-wall/92"}`}
    >
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-5 sm:px-8 lg:h-[4.25rem]">
        <a href="#top" aria-label="L'AMOUR нүүр хуудас" className="inline-flex min-h-11 shrink-0 items-center">
          <LamourLogo size="md" withSubtitle hideSubtitleOnMobile />
        </a>

        <nav aria-label="Үндсэн цэс" className="hidden items-center gap-4 whitespace-nowrap text-[0.9375rem] text-blush md:flex lg:gap-9">
          {NAV.map(([href, label]) => (
            <a key={href} href={href} className="inline-flex min-h-11 items-center transition-colors hover:text-ivory">
              {label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          <Link
            href={resume ? "/create" : "/try"}
            onClick={() => onTry()}
            inert={!alone}
            className={`btn btn-gilt min-h-11 whitespace-nowrap px-4 text-sm sm:px-5 ${alone ? "" : "opacity-0"}`}
          >
            {resume ? "Үргэлжлүүлэх" : "Үнэгүй турших"}
          </Link>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            aria-label="Цэс"
            className="-mr-2 flex h-11 w-11 cursor-pointer items-center justify-center text-ivory/85 hover:text-ivory md:hidden"
          >
            <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
              <path d={menuOpen ? "M5 5L17 17M17 5L5 17" : "M3 7H19M3 15H19"} stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </button>
        </div>
      </div>
      {menuOpen && (
        <nav id="mobile-menu" aria-label="Гар утасны цэс" className="absolute inset-x-0 top-full flex flex-col bg-wall/92 px-6 pb-5 text-[1.0625rem] md:hidden">
          {NAV.map(([href, label]) => (
            <a key={href} href={href} onClick={() => setMenuOpen(false)} className="flex min-h-12 items-center text-ivory/85 hover:text-ivory">
              {label}
            </a>
          ))}
        </nav>
      )}
    </header>
  );
}

/** What drifts in the air of each world: sparks of the candles, petals of the tree, snow over the palace. Placed by number, so the server and the browser agree. */
const Air = memo(function Air({ kind, count = 14 }: { kind: "spark" | "petal" | "snow"; count?: number }) {
  const [box, near] = useOnScreen<HTMLDivElement>(0);
  return (
    <div ref={box} data-running={near} className={`air air-${kind}`} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <i key={i} style={{ left: `${(i * 61.8 + 7) % 100}%`, top: `${(i * 38.2 + 5) % 92}%`, animationDelay: `${-((i * 2.7) % 13)}s`, animationDuration: `${10 + ((i * 3.1) % 7)}s`, scale: `${0.6 + ((i * 0.37) % 0.8)}` }} />
      ))}
    </div>
  );
});

const AIR = { "1d": "spark", "2d": "petal", "3d": "snow" } as const;

/** One version, standing in the light of its own world: the picture behind it reaches both edges of the screen and melts into the night above and below. */
function Chapter({ tier, className = "", children }: { tier: Tier; className?: string; children: ReactNode }) {
  return (
    <div className={`chapter chapter-${tier}`}>
      <div className="chapter-world" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/hero/live-${tier}-air.webp?v=2`} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
      </div>
      <Air kind={AIR[tier]} />
      <div className={`relative mx-auto max-w-7xl px-5 sm:px-8 ${className}`}>{children}</div>
    </div>
  );
}

/** One of the three versions: a window, its name, one line, its price and the way to try it. Nothing else is asked for here. */
function World({ tier, gold = false, shape, words, demoOpen, onTry, openDemo }: {
  tier: Tier;
  /** the one gold button of the scene */
  gold?: boolean;
  /** where the picture and the words stand on a wide screen */
  shape: string;
  words: string;
  demoOpen: boolean;
  onTry: (t: Tier) => void;
  openDemo: (t: Tier) => void;
}) {
  const ex = EXHIBITS[tier];
  return (
    <article className="contents">
      {/* on a phone the picture reaches both edges of the screen */}
      <div className={`relative -mx-5 sm:mx-0 ${shape}`}>
        <WorldWindow tier={tier} alwaysTall={tier === "1d"} hold={demoOpen} onOpen={openDemo} className={`chapter-window aspect-[4/5] sm:rounded-3xl ${tier === "3d" ? "sm:aspect-video" : tier === "2d" ? "sm:aspect-[16/10]" : ""}`} />
      </div>
      <Reveal className={`mt-6 ${words}`}>
        <div>
          <h3 className="chapter-name font-display text-[2.75rem] leading-none lg:text-[4rem]">{ex.name}</h3>
          <p className="mt-2.5 max-w-md text-[1.0625rem] leading-relaxed text-blush lg:mt-4 lg:text-lg">{ex.line}</p>
        </div>
        <div>
          <div className={`mt-5 flex items-center justify-between gap-4 ${gold ? "lg:mt-0 lg:justify-end lg:gap-9" : "lg:mt-7 lg:justify-start lg:gap-9"}`}>
            <p className="font-display text-[1.75rem] leading-none text-gilt-hi lg:text-4xl">
              <Price tier={tier} oldClassName="mt-1 font-sans text-[0.8125rem] text-mute" />
            </p>
            <Link href="/try" onClick={() => onTry(tier)} className={`btn ${gold ? "btn-gilt" : "btn-line"} min-h-[3.25rem] px-8 text-base`}>
              Үнэгүй турших
            </Link>
          </div>
          <details className={`group mt-2 text-[0.9375rem] ${gold ? "lg:text-right" : ""}`}>
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center text-mute transition-colors hover:text-gilt-hi [&::-webkit-details-marker]:hidden">
              <span className="link-quiet">Дотор нь юу байдаг вэ?</span>
            </summary>
            <p className={`max-w-md pb-1 leading-relaxed text-blush ${gold ? "lg:ml-auto" : ""}`}>{ex.inside}</p>
          </details>
        </div>
      </Reveal>
    </article>
  );
}

/** The three versions as three windows: the palace across the whole wall, the museum at the left, the album at the right. */
export function ExhibitsSection({ demoOpen, onTry, openDemo }: { demoOpen: boolean; onTry: (t: Tier) => void; openDemo: (t: Tier) => void }) {
  const ways = { demoOpen, onTry, openDemo };
  return (
    <section id="exhibits" className="relative pt-14 lg:pt-[5.5rem]">
      <Reveal className="px-5 text-center">
        <h2 className="scene-title">
          Гурван ертөнц, <span className="block sm:inline italic text-gilt-grad pr-1">нэг түүх</span>
        </h2>
        <p className="scene-text mt-4">Зургаа нэг удаа оруулаад гурвууланг нь сольж үзээрэй.</p>
      </Reveal>

      <Chapter tier="3d">
        <World tier="3d" gold shape="" words="lg:mt-8 lg:grid lg:grid-cols-[1fr_auto] lg:items-start lg:gap-16" {...ways} />
      </Chapter>
      <Chapter tier="2d" className="grid items-center lg:grid-cols-12 lg:gap-x-14">
        <World tier="2d" shape="lg:col-span-7" words="lg:col-span-5 lg:mt-0" {...ways} />
      </Chapter>
      <Chapter tier="1d" className="grid items-center lg:grid-cols-12 lg:gap-x-14">
        <World tier="1d" shape="lg:col-span-5 lg:col-start-8 lg:row-start-1" words="lg:col-span-5 lg:col-start-2 lg:row-start-1 lg:mt-0" {...ways} />
      </Chapter>

      <p className="px-5 pb-10 text-center text-sm text-mute">Илүү том 3D-PLUS ордон тун удахгүй.</p>
    </section>
  );
}

/** The card that is given, and the three steps to it, as one scene. The names come from the first screen. */
export function GiftSection({ him, her, onTry }: { him: string; her: string; onTry: () => void }) {
  const [cardUrl, setCardUrl] = useState("");
  const [section, near] = useOnScreen<HTMLElement>(0, false, "700px");
  const typed = him.trim() || her.trim();
  const left = typed ? him.trim() : "Бат";
  const right = typed ? her.trim() : "Сараа";

  // drawing the card is heavy: only near the screen, and once the typing pauses
  useEffect(() => {
    if (!near) return;
    let active = true;
    const origin = window.location.origin;
    const t = setTimeout(() => {
      renderGiftCardDataUrl({ qrUrl: `${origin}/templates/3d.html?demo=1`, displayUrl: `${origin}/s/ta-hoyor`, him: left, her: right, themeId: "ivory" })
        .then((url) => {
          if (active && url) setCardUrl(url);
        })
        .catch(() => {});
    }, 180);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [near, left, right]);

  return (
    <section ref={section} id="gift" className="scene chapter-1d isolate">
      <div className="chapter-world chapter-table" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/hero/live-1d-air.webp?v=2" alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
      </div>
      <Reveal className="text-center">
        <h2 className="scene-title">
          Хайртдаа ингэж <span className="italic text-gilt-grad pr-1">бэлэглэнэ</span>
        </h2>
      </Reveal>

      <Reveal className="relative mx-auto mt-10 max-w-[760px] lg:mt-14">
        <div className="warm-pool left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 lg:scale-x-150" aria-hidden="true" />
        <Air kind="spark" count={18} />
        <div className="gift-card relative -mx-2 aspect-[3/2] sm:mx-0">
          {cardUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={cardUrl} alt="QR-тай бэлгийн карт. Дээрх QR нь жишээ музейг нээнэ." width={1800} height={1200} className="rise-in block h-full w-full rounded-xl shadow-[0_40px_80px_-28px_rgba(0,0,0,0.9)] lg:rounded-2xl" />
          )}
        </div>
      </Reveal>
      <p className="relative mt-9 text-center text-sm text-mute lg:mt-14">Дээрх QR нь жишээ музейг нээнэ.</p>

      <div id="how" className="scroll-mt-24 pt-9 lg:pt-14">
        <Reveal>
          <h3 className="sr-only">Яаж хийх вэ</h3>
          <ol className="steps mx-auto grid w-fit gap-y-7 md:w-full md:max-w-5xl md:grid-cols-3">
            {STEPS.map((step) => (
              <li key={step} className="relative pl-9 text-xl leading-snug text-ivory md:px-4 md:pt-9 md:text-center">
                {step}
              </li>
            ))}
          </ol>
        </Reveal>

        <Reveal className="mt-10 flex flex-col items-center gap-2 lg:mt-14">
          <Link href="/try" onClick={() => onTry()} className="btn btn-gilt w-full px-10 text-base sm:w-auto">
            Үнэгүй турших
          </Link>
          <Link href="/create?tier=3d" className="inline-flex min-h-11 items-center text-center text-sm text-mute link-quiet hover:text-ivory">
            Бүгдийг нь өөрөө тааруулах
          </Link>
        </Reveal>
      </div>
    </section>
  );
}

/** Four questions in view, the first already answered; the rest wait under one more row. */
export const FaqSection = memo(function FaqSection() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [all, setAll] = useState(false);
  const row = "flex w-full min-h-[3.75rem] cursor-pointer items-center justify-between gap-6 py-4 text-left text-[1.0625rem] leading-snug transition-colors hover:text-gilt-hi";
  const mark = (
    <svg className="faq-mark shrink-0 text-gilt" width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path d="M9 2V16M2 9H16" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
  return (
    <section id="faq" className="scene">
      <div className="mx-auto max-w-[40rem]">
        <Reveal>
          <h2 className="scene-title text-center">Асуух зүйл байна уу?</h2>
        </Reveal>
        <div className="mt-8 divide-y divide-gilt/12 sm:mt-12">
          {(all ? FAQS : FAQS.slice(0, FAQS_IN_VIEW)).map((item, idx) => {
            const open = openFaq === idx;
            return (
              <div key={item.q} className="faq-accordion" data-open={open}>
                <h3>
                  <button type="button" id={`faq-q-${idx}`} aria-expanded={open} aria-controls={`faq-a-${idx}`} onClick={() => setOpenFaq(open ? null : idx)} className={`${row} text-ivory`}>
                    {item.q}
                    {mark}
                  </button>
                </h3>
                <div id={`faq-a-${idx}`} role="region" aria-labelledby={`faq-q-${idx}`} className="faq-accordion-content" inert={!open}>
                  <div>
                    <p className="pb-6 pr-6 text-[1.0625rem] leading-relaxed text-blush">{item.a}</p>
                  </div>
                </div>
              </div>
            );
          })}
          {!all && (
            <button type="button" onClick={() => setAll(true)} className={`${row} text-mute`}>
              Бусад асуулт
              {mark}
            </button>
          )}
        </div>
      </div>
    </section>
  );
});

/**
 * The evening ends where it began. First only the night and the world of the chosen version, still dark; its lights come on, the names are written,
 * and when they are, one sentence and the way in appear on the snow under the steps. The page ends in the same picture.
 */
export function ClosingSection({ tier, him, her, demoOpen, resume, onTry }: {
  /** the version chosen on the first screen */
  tier: Tier;
  him: string;
  her: string;
  demoOpen: boolean;
  resume: Resume;
  onTry: () => void;
}) {
  const [section, visible] = useOnScreen<HTMLElement>(0.45);
  const [scene, near] = useOnScreen<HTMLDivElement>(0.05);
  const [lit, setLit] = useState(false);
  const [spoken, setSpoken] = useState(false);
  useEffect(() => {
    if (visible) setLit(true);
  }, [visible]);
  useEffect(() => {
    if (!lit) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = setTimeout(() => setSpoken(true), calm ? 0 : 3000);
    return () => clearTimeout(t);
  }, [lit]);

  return (
    <div ref={scene} data-last-scene className="relative isolate flex min-h-[120svh] flex-col overflow-hidden text-center lg:min-h-[130svh]">
      <div className="absolute inset-0 -z-10">
        {/* the tree and the album stand lower than the palace, so the names keep a dark sky of their own, and the two under the tree stand above the words */}
        <div className={`absolute inset-x-0 bottom-0 ${tier === "3d" ? "top-0" : "closing-low top-[15%]"} ${tier === "2d" ? "lg:bottom-[15%]" : ""}`}>
          <LiveWorld tier={tier} lit={lit} running={near && !demoOpen} lazy />
        </div>
        <div className="closing-dusk absolute inset-0" />
      </div>
      <SkyNames label={starLabel(him, her) || "Та хоёр"} active={lit && !demoOpen} centerY={0.52} className="absolute inset-x-0 top-[14svh] h-[34svh] w-full lg:top-[17svh]" />
      <section ref={section} aria-labelledby="closing-words" className="relative px-5 pt-[80svh] lg:pt-[82svh]">
        {/* in the page from the start: only its light waits, and a key press brings it at once */}
        <div className={`transition-opacity duration-[900ms] has-[:focus-visible]:opacity-100 ${spoken ? "" : "opacity-0"}`}>
          <h2 id="closing-words" className="scene-title [text-shadow:0_2px_30px_rgba(10,3,6,0.9)]">
            Гэрлийг нь <span className="block italic text-gilt-grad pr-1 sm:inline">өнөөдөр асаагаарай</span>
          </h2>
          <Link href={resume ? "/create" : "/try"} onClick={() => onTry()} className="btn btn-gilt mt-7 w-full max-w-sm px-10 text-base">
            {resume ? "Үргэлжлүүлэх" : "Үнэгүй турших"}
          </Link>
        </div>
      </section>
      <SiteFooter />
    </div>
  );
}

const SiteFooter = memo(function SiteFooter() {
  const link = "inline-flex min-h-11 items-center transition-colors hover:text-ivory";
  return (
    <footer className="mt-auto px-5 pt-10 pb-5 text-sm text-mute sm:px-8">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-x-8 lg:flex-row">
        <LamourLogo size="sm" />
        <nav aria-label="Хөлийн цэс" className="flex flex-wrap justify-center gap-x-6">
          {NAV.map(([href, label]) => (
            <a key={href} href={href} className={link}>
              {label}
            </a>
          ))}
          <a href="/terms" className={link}>
            Нөхцөл ба нууцлал
          </a>
          {CONTACT_INSTAGRAM && (
            <a href={`https://instagram.com/${CONTACT_INSTAGRAM}`} target="_blank" rel="noopener noreferrer" className={link}>
              Instagram
            </a>
          )}
        </nav>
        <span>© 2026 L&apos;AMOUR</span>
      </div>
    </footer>
  );
});

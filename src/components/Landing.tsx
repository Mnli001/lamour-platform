"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import type { Tier } from "../lib/schema";
import { loadStoredStudio } from "../lib/studio-storage";
import { CONTACT_INSTAGRAM, STORAGE_DAYS } from "../lib/site";
import DemoModal from "./DemoModal";
import LamourLogo, { LamourCrest } from "./LamourLogo";

interface Exhibit {
  id: Tier;
  tab: string;
  name: string;
  kind: string;
  summary: string;
  features: string[];
}

const EXHIBITS: Record<Tier, Exhibit> = {
  "1d": {
    id: "1d",
    tab: "1D Цомог",
    name: "Дурсамжийн цомог",
    kind: "Доош гүйлгэдэг дөрвөн танхим",
    summary: "Гэрэл зураг, лацтай захидал, төгөлдөр хуурын аялгуутай намуухан цомог.",
    features: ["12 зураг эсвэл 20 секундийн бичлэг", "Лац нь хагарч нээгддэг захидал", "Хамт байсан хоногийн тоолуур"],
  },
  "2d": {
    id: "2d",
    tab: "2D Музей",
    name: "Үлгэрийн музей",
    kind: "Хажуу тийш алхдаг дөрвөн өрөө",
    summary: "Та хоёрын дүр гар гараасаа хөтлөлцөн алхаж, зургуудаа үзэж, вальс бүжиглэнэ.",
    features: ["Өөрсдийн төрхөөр урласан хоёр дүр", "Хоёр утаснаас зэрэг орж, хамт алхаж, чатлах", "12 дурсамж, гурван баримал, нууц захидал"],
  },
  "3d": {
    id: "3d",
    tab: "3D Ордон",
    name: "Гурван хэмжээст ордон",
    kind: "360° эргэдэг камертай ордон",
    summary: "Болор лааны гэрэлтэй танхим, одтой дэнж. Дотор нь чөлөөтэй алхаж, вальс бүжиглэнэ.",
    features: ["Бүрэн 3D ордон, чөлөөт камер", "Вальс, тэврэлт, гар үнсэх хөдөлгөөн", "Хоёр утаснаас зэрэг орж, хамт алхаж, чатлах", "12 дурсамж, гурван баримал, нууц захидал"],
  },
};
const TIERS: Tier[] = ["1d", "2d", "3d"];
const DWELL_MS = 8000;

const STEPS = [
  { title: "Дурсамжаа оруулна", body: "Та хоёрын нэр, танилцсан өдөр, захидал, 12 хүртэлх зураг эсвэл 20 секундийн бичлэг." },
  { title: "Дотор нь орж шалгана", body: "Музей таны оруулснаар шууд бүтнэ. Сэтгэлд хүрэхгүй бол засна, загвараа ч сольж болно." },
  { title: "QR картаа авна", body: "QPay-ээр төлмөгц хувийн холбоос, хэвлэх QR карт бэлэн болно. Дараа нь ч зураг нэмж, засаж болно." },
];

const FAQS = [
  {
    q: "Төлбөрийг хэзээ төлөх вэ?",
    a: "Бүтээх, урьдчилан үзэх нь үнэгүй. Музейгээ нийтэлж, холбоос болон QR картаа авах үедээ л нэг удаа төлнө. Үнийг төлбөрийн алхамд харуулна.",
  },
  {
    q: "Яаж төлөх вэ?",
    a: "QPay-ээр. Дэлгэц дээрх QR-ыг уншуулах эсвэл төлбөрийн хуудсыг нээж төлнө. Төлбөр баталгаажмагц музей автоматаар нийтлэгдэнэ.",
  },
  {
    q: "Нийтэлсний дараа засаж болох уу?",
    a: "Болно. Нийтлэхэд танд засварлах хувийн холбоос өгнө. Түүгээр орж зураг, захидлаа шинэчлэхэд музейд шууд тусна. Музейн холбоос, QR карт хэвээр үлдэнэ.",
  },
  {
    q: "Музей хэр удаан нээлттэй байх вэ?",
    a: `Нийтлэгдсэн өдрөөс хойш ${STORAGE_DAYS} хоног. Энэ хугацаанд холбоос, QR карт ажиллаж, та засаж шинэчилж болно. Хүсвэл дахин ${STORAGE_DAYS} хоногоор сунгаж болно.`,
  },
  {
    q: "Асуудал гарвал төлбөрөө буцааж авах уу?",
    a: "Манай талын техникийн алдаанаас болж музей нийтлэгдээгүй эсвэл холбоос ажиллахгүй бол 7 хоногийн дотор мэдэгдээрэй. Засна, засаж чадахгүй бол бүтэн буцаана.",
  },
  {
    q: "Хуудсаа хаавал ноорог маань алга болох уу?",
    a: "Үгүй. Ноорог энэ төхөөрөмжийн хөтөч дээр автоматаар хадгалагдана. Буцаж ирээд үргэлжлүүлээрэй.",
  },
  {
    q: "Хайрт маань юм суулгах хэрэгтэй юу?",
    a: "Үгүй. QR эсвэл холбоосоор утасны хөтөч дээр шууд нээгдэнэ.",
  },
];

function createHref(tier: Tier, him: string, her: string) {
  const q = new URLSearchParams({ tier });
  if (him.trim()) q.set("him", him.trim());
  if (her.trim()) q.set("her", her.trim());
  if (him.trim() || her.trim()) q.set("new", "1");
  return `/create?${q}`;
}

function useOnScreen<T extends Element>(threshold = 0.25, initial = false) {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return setVisible(true);
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return [ref, visible] as const;
}

/**
 * The hero: all three museums take turns on one screen, 1D then 2D then 3D,
 * so a visitor sees what they are buying before reading a word.
 */
function TrailerStage({
  tier,
  onTier,
  hold,
  onOpen,
}: {
  tier: Tier;
  onTier: (t: Tier) => void;
  hold: boolean;
  onOpen: () => void;
}) {
  const [stageRef, visible] = useOnScreen<HTMLDivElement>(0.3, true); // top of the page: play at once, don't wait for the observer
  const videos = useRef<Record<Tier, HTMLVideoElement | null>>({ "1d": null, "2d": null, "3d": null });
  // A film is only fetched once its turn comes, then stays loaded.
  const [loaded, setLoaded] = useState<Record<Tier, boolean>>({ "1d": false, "2d": false, "3d": false });
  const running = visible && !hold;

  useEffect(() => {
    setLoaded((l) => (l[tier] ? l : { ...l, [tier]: true }));
  }, [tier]);

  useEffect(() => {
    for (const t of TIERS) {
      const v = videos.current[t];
      if (!v) continue;
      if (t === tier && running) {
        v.currentTime = 0;
        v.play().catch(() => {});
      } else {
        v.pause();
      }
    }
  }, [tier, running, loaded]);

  useEffect(() => {
    if (!running) return;
    const id = setTimeout(() => onTier(TIERS[(TIERS.indexOf(tier) + 1) % TIERS.length]), DWELL_MS);
    return () => clearTimeout(id);
  }, [tier, running, onTier]);

  return (
    <div ref={stageRef} className="picture-light">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${EXHIBITS[tier].name}: жишээ музейд орох`}
        className="frame group relative block w-full text-left cursor-pointer"
      >
        <span className="canvas block aspect-[16/10]">
          {TIERS.map((t) => (
            <video
              key={t}
              ref={(el) => {
                videos.current[t] = el;
              }}
              poster={`/videos/poster-${t}.jpg?v=11`}
              loop
              muted
              playsInline
              preload={loaded[t] ? "auto" : "none"}
              aria-hidden={t !== tier}
              className={`stage-film absolute inset-0 w-full h-full object-cover ${t === tier ? "opacity-100" : "opacity-0"}`}
            >
              {loaded[t] && <source src={`/videos/trailer-${t}.mp4?v=11`} type="video/mp4" />}
            </video>
          ))}
          <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-3 sm:p-4 bg-gradient-to-t from-black/80 to-transparent">
            <span>
              <span className="block font-display text-xl sm:text-2xl text-ivory leading-tight">{EXHIBITS[tier].name}</span>
              <span className="block text-xs sm:text-sm text-blush">{EXHIBITS[tier].kind}</span>
            </span>
            <span className="btn btn-gilt px-3.5 py-2 text-xs sm:text-sm shrink-0">Дотогш орох</span>
          </span>
        </span>
      </button>

      <div role="tablist" aria-label="Музейн загвар" className="relative mt-4 grid grid-cols-3 gap-2 sm:gap-3">
        {TIERS.map((t) => {
          const active = t === tier;
          return (
            <button
              key={t}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => onTier(t)}
              className={`relative pt-3 pb-1 text-left cursor-pointer transition-colors ${active ? "text-ivory" : "text-mute hover:text-ivory"}`}
            >
              <span className="absolute inset-x-0 top-0 h-px bg-gilt/30" aria-hidden="true" />
              {active && (
                <span
                  key={`${t}-${running}`}
                  className={`absolute inset-x-0 top-0 h-0.5 bg-gilt-hi ${running ? "tab-fill" : ""}`}
                  style={{ "--dwell": `${DWELL_MS}ms` } as React.CSSProperties}
                  aria-hidden="true"
                />
              )}
              <span className="block text-sm sm:text-base font-medium">{EXHIBITS[t].tab}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A trailer hung in a gilt frame. Plays while on screen. */
function FramedTrailer({ tier, onOpen }: { tier: Tier; onOpen: () => void }) {
  const [boxRef, visible] = useOnScreen<HTMLDivElement>(0.3);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (visible) v.play().catch(() => {});
    else v.pause();
  }, [visible]);

  return (
    <div ref={boxRef} className="picture-light">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${EXHIBITS[tier].name}: дотогш орж үзэх`}
        className="frame group relative block w-full text-left cursor-pointer"
      >
        <span className="canvas block aspect-[16/10]">
          <video
            ref={video}
            poster={`/videos/poster-${tier}.jpg?v=11`}
            loop
            muted
            playsInline
            preload="none"
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 ease-[var(--ease-curtain)] group-hover:scale-[1.025]"
          >
            <source src={`/videos/trailer-${tier}.mp4?v=11`} type="video/mp4" />
          </video>
          <span className="absolute left-3 bottom-3 btn btn-gilt px-3.5 py-2 text-xs opacity-0 translate-y-1 transition duration-200 group-hover:opacity-100 group-hover:translate-y-0 group-focus-visible:opacity-100 group-focus-visible:translate-y-0">
            Дотогш орж үзэх
          </span>
        </span>
      </button>
    </div>
  );
}

export default function Landing() {
  const [heroTier, setHeroTier] = useState<Tier>("1d");
  const [him, setHim] = useState("");
  const [her, setHer] = useState("");
  const [demoTier, setDemoTier] = useState<Tier | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [resume, setResume] = useState<{ names: string; published: boolean } | null>(null);
  const [demoQr, setDemoQr] = useState("");

  useEffect(() => {
    const stored = loadStoredStudio();
    if (stored) {
      setResume({
        names: [stored.draft.him, stored.draft.her].filter(Boolean).join(" & "),
        published: Boolean(stored.publishedSlug),
      });
    }
    // The sample card's QR is real: it opens the 3D demo museum.
    QRCode.toDataURL(`${window.location.origin}/templates/3d.html?demo=1`, {
      width: 220,
      margin: 0,
      color: { dark: "#23090e", light: "#fbf7ef" },
    })
      .then(setDemoQr)
      .catch(() => {});
  }, []);

  const coupleLabel = him.trim() || her.trim() ? `${him.trim() || "…"} & ${her.trim() || "…"}` : "Та хоёрын нэр";
  const nav = [
    ["#exhibits", "Гурван загвар"],
    ["#how", "Яаж бүтдэг вэ"],
    ["#gift", "Бэлэглэх мөч"],
    ["#faq", "Асуулт"],
  ];

  return (
    <div className="min-h-screen bg-wall text-ivory overflow-x-hidden">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:top-2 focus:left-2 focus:bg-paper focus:text-ink focus:px-3 focus:py-2">
        Гол агуулга руу очих
      </a>

      <header className="sticky top-0 z-40 bg-wall-deep/90 backdrop-blur-md border-b border-gilt/20">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-4">
          <a href="#top" aria-label="L'AMOUR нүүр хуудас" className="shrink-0">
            <LamourLogo size="md" withSubtitle hideSubtitleOnMobile />
          </a>

          <nav aria-label="Үндсэн цэс" className="hidden md:flex items-center gap-8 text-sm text-blush">
            {nav.map(([href, label]) => (
              <a key={href} href={href} className="hover:text-gilt-hi transition-colors">
                {label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2.5">
            <Link href={resume ? "/create" : "/create?tier=3d"} className="btn btn-gilt px-4 sm:px-5 py-2.5 text-sm whitespace-nowrap">
              <span className="sm:hidden">{resume ? "Үргэлжлүүлэх" : "Бүтээх"}</span>
              <span className="hidden sm:inline">{resume ? "Музейгээ үргэлжлүүлэх" : "Музей бүтээх"}</span>
            </Link>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              aria-label="Цэс"
              className="md:hidden p-2 -mr-2 text-blush hover:text-ivory cursor-pointer"
            >
              <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
                <path d={menuOpen ? "M5 5L17 17M17 5L5 17" : "M3 7H19M3 15H19"} stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </button>
          </div>
        </div>
        {menuOpen && (
          <nav id="mobile-menu" aria-label="Гар утасны цэс" className="md:hidden border-t border-gilt/20 px-5 py-3 flex flex-col text-base">
            {nav.map(([href, label]) => (
              <a key={href} href={href} onClick={() => setMenuOpen(false)} className="py-2.5 text-blush hover:text-ivory">
                {label}
              </a>
            ))}
          </nav>
        )}
      </header>

      <main id="main">
        {/* HERO: the three museums play in turn; the visitor's names go on the brass plate */}
        <section id="top" className="wall px-5 sm:px-8 pt-10 pb-16 sm:pt-14 sm:pb-24">
          <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-x-12 gap-y-8 items-center">
            <div className="lg:col-span-5 lg:self-end">
              <p className="text-sm text-gilt-hi">Хосуудад зориулсан хувийн музей</p>
              <h1 className="mt-3 font-display text-[2.6rem] leading-[1.06] sm:text-6xl xl:text-[4.25rem] xl:leading-[1.03] text-ivory">
                Та хоёрын дурсамж <span className="text-gilt-grad">музей болно</span>
              </h1>
              <p className="mt-5 text-base sm:text-lg leading-relaxed text-blush max-w-[32rem]">
                Зураг, бичлэг, захидлаа оруулахад та хоёрын нэртэй музей бүтнэ. Хайрт тань QR картаа уншуулаад дотор нь орж,
                дурсамжуудаараа алхана.
              </p>
            </div>

            <div className="lg:col-start-6 lg:col-span-7 lg:row-start-1 lg:row-span-2 lights-up">
              <TrailerStage tier={heroTier} onTier={setHeroTier} hold={demoTier !== null} onOpen={() => setDemoTier(heroTier)} />
            </div>

            <div className="lg:col-span-5 lg:self-start">
              <form
                action="/create"
                className="panel p-5 sm:p-6 max-w-[30rem]"
                onSubmit={(e) => {
                  e.preventDefault();
                  window.location.assign(createHref(heroTier, him, her));
                }}
              >
                <p className="font-display text-xl text-ivory">Та хоёрын нэрээр эхлүүлнэ</p>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <label className="block text-sm text-blush">
                    Залуугийн нэр
                    <input value={him} onChange={(e) => setHim(e.target.value)} maxLength={24} autoComplete="off" placeholder="Бат" className="field mt-1.5" />
                  </label>
                  <label className="block text-sm text-blush">
                    Бүсгүйн нэр
                    <input value={her} onChange={(e) => setHer(e.target.value)} maxLength={24} autoComplete="off" placeholder="Сараа" className="field mt-1.5" />
                  </label>
                </div>
                <button type="submit" className="btn btn-gilt mt-4 w-full px-5 py-4 text-base">
                  {him.trim() && her.trim() ? `${him.trim()} & ${her.trim()}: музейгээ бүтээх` : "Музейгээ үнэгүй бүтээж эхлэх"}
                </button>
                <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-blush">
                  <li>Бүтээх, үзэх үнэгүй</li>
                  <li>Хэвлэх QR карттай</li>
                </ul>
              </form>

              {resume && (
                <p className="mt-4 text-sm text-blush">
                  {resume.names ? `«${resume.names}» ` : ""}
                  {resume.published ? "музей тань нийтлэгдсэн байна. " : "ноорог тань хадгалагдсан байна. "}
                  <Link href="/create" className="link-quiet text-gilt-hi">
                    {resume.published ? "Засварлах" : "Үргэлжлүүлэх"}
                  </Link>
                </p>
              )}
            </div>
          </div>
        </section>

        {/* EXHIBITS: hung salon-style, the largest room largest */}
        <section id="exhibits" className="px-5 sm:px-8 py-16 sm:py-24 border-t border-gilt/15">
          <div className="max-w-7xl mx-auto">
            <div className="max-w-2xl">
              <h2 className="font-display text-4xl sm:text-5xl leading-tight">Гурван загвар, нэг түүх</h2>
              <p className="mt-4 text-base sm:text-lg text-blush leading-relaxed">
                Оруулсан зураг, захидал тань гурвууланд нь адилхан ажиллана. Бүтээх явцдаа хүссэн үедээ сольж үзээрэй.
              </p>
            </div>

            <div className="mt-14 grid grid-cols-1 lg:grid-cols-12 gap-x-12 gap-y-16 items-start">
              {(["3d", "2d", "1d"] as Tier[]).map((t) => {
                const ex = EXHIBITS[t];
                const big = t === "3d";
                return (
                  <article key={t} className={big ? "lg:col-span-7 lg:row-span-2" : "lg:col-span-5"}>
                    <FramedTrailer tier={t} onOpen={() => setDemoTier(t)} />
                    <div className={`relative mt-6 ${big ? "sm:flex sm:gap-8" : ""}`}>
                      <div className="flex-1">
                        <div className="flex items-baseline justify-between gap-4">
                          <h3 className={`font-display ${big ? "text-3xl sm:text-4xl" : "text-2xl sm:text-3xl"}`}>{ex.name}</h3>
                        </div>
                        <p className="mt-1 text-sm text-gilt-hi">{ex.tab}, {ex.kind.toLowerCase()}</p>
                        <p className="mt-3 text-base leading-relaxed text-ivory/90 max-w-[34rem]">{ex.summary}</p>
                      </div>
                      <div className={big ? "sm:w-[17rem] mt-4 sm:mt-1" : "mt-4"}>
                        <ul className="text-sm text-blush space-y-1.5">
                          {ex.features.map((f) => (
                            <li key={f} className="pl-4 relative before:absolute before:left-0 before:top-[0.6em] before:w-1.5 before:h-px before:bg-gilt">
                              {f}
                            </li>
                          ))}
                        </ul>
                        <div className="mt-5 flex flex-wrap gap-3">
                          <Link href={createHref(t, him, her)} className="btn btn-gilt px-4 py-2.5 text-sm">
                            Энэ загвараар бүтээх
                          </Link>
                          <button type="button" onClick={() => setDemoTier(t)} className="btn btn-line px-4 py-2.5 text-sm">
                            Орж үзэх
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* HOW: a real sequence, so it is numbered */}
        <section id="how" className="wall-deep px-5 sm:px-8 py-16 sm:py-24 border-t border-gilt/15">
          <div className="max-w-7xl mx-auto">
            <h2 className="font-display text-4xl sm:text-5xl leading-tight max-w-2xl">Гурван алхмаар бэлэн болно</h2>
            <ol className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-10 md:gap-0">
              {STEPS.map((s, i) => (
                <li key={s.title} className="md:px-8 md:first:pl-0 md:last:pr-0 md:border-l md:first:border-l-0 border-gilt/25">
                  <p className="font-display text-7xl text-gilt-grad leading-none" aria-hidden="true">
                    {i + 1}
                  </p>
                  <h3 className="mt-4 font-display text-2xl text-ivory">{s.title}</h3>
                  <p className="mt-2 text-base leading-relaxed text-blush max-w-[26rem]">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* GIFT MOMENT */}
        <section id="gift" className="wall px-5 sm:px-8 py-16 sm:py-24 border-t border-gilt/15">
          <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6 flex justify-center">
              {/* Sample of the printable card. The QR is live and opens the 3D demo. */}
              <div className="placard relative w-full max-w-[26rem] aspect-[3/2] p-6 sm:p-7 flex flex-col justify-between -rotate-2 shadow-[0_40px_80px_-24px_rgba(0,0,0,0.95)]">
                <div className="absolute inset-2 border border-gilt-lo/60 pointer-events-none" aria-hidden="true" />
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm text-ink/60">L&apos;AMOUR, хайрын дурсамжийн музей</p>
                    <p className="mt-2 font-display text-3xl sm:text-4xl leading-none break-words">{coupleLabel}</p>
                  </div>
                  <LamourCrest tone="ink" className="w-10 h-10 shrink-0" />
                </div>
                <div className="flex items-end justify-between gap-4">
                  <p className="text-sm text-ink/70 max-w-[12rem] leading-snug">Камераараа уншуулаад бидний музейд зочлоорой.</p>
                  {demoQr ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={demoQr} alt="Жишээ 3D музейг нээх QR код" width={104} height={104} className="w-24 h-24" />
                  ) : (
                    <span className="w-24 h-24 bg-ink/10" aria-hidden="true" />
                  )}
                </div>
                <span className="wax-seal-emblem absolute -right-3 -top-3 w-12 h-12 rounded-full" aria-hidden="true" />
              </div>
            </div>

            <div className="lg:col-span-6">
              <h2 className="font-display text-4xl sm:text-5xl leading-tight">Бэлгээ ингэж гардуулна</h2>
              <p className="mt-4 text-base sm:text-lg text-blush leading-relaxed max-w-[34rem]">
                Төлбөр баталгаажмагц ийм карт бэлэн болно. Хэвлээд цэцэг, бэлэгтэйгээ хамт өгөх эсвэл холбоосоор нь илгээнэ. Жишээ
                картын QR жинхэнэ: уншуулаад үзээрэй.
              </p>
              <ul className="mt-8 space-y-5 max-w-[34rem]">
                {[
                  ["Апп суулгахгүй", "QR-ыг утасны камераар уншуулахад музей хөтөч дээр шууд нээгдэнэ."],
                  ["Та хоёрын нэрээр угтана", "Нэр, хамт байсан хоногийн тоолуур, лацтай захидал, 12 дурсамж дотор нь хүлээж байна."],
                  ["Хоёулаа зэрэг орно", "2D, 3D загварт хоёр өөр утаснаас нэг музейд орж, хамт алхаж, чатална."],
                ].map(([title, body]) => (
                  <li key={title} className="border-l border-gilt/50 pl-5">
                    <p className="font-display text-2xl">{title}</p>
                    <p className="mt-1 text-base text-blush leading-relaxed">{body}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="wall-deep px-5 sm:px-8 py-16 sm:py-24 border-t border-gilt/15">
          <div className="max-w-3xl mx-auto">
            <h2 className="font-display text-4xl sm:text-5xl leading-tight">Түгээмэл асуулт</h2>
            <div className="mt-10 border-t border-gilt/30">
              {FAQS.map((item, idx) => {
                const open = openFaq === idx;
                return (
                  <div key={item.q} className="faq-accordion border-b border-gilt/30" data-open={open}>
                    <h3>
                      <button
                        type="button"
                        id={`faq-q-${idx}`}
                        aria-expanded={open}
                        aria-controls={`faq-a-${idx}`}
                        onClick={() => setOpenFaq(open ? null : idx)}
                        className="w-full py-5 flex items-center justify-between gap-6 text-left cursor-pointer"
                      >
                        <span className="text-lg text-ivory">{item.q}</span>
                        <svg className="faq-mark shrink-0 text-gilt-hi" width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                          <path d="M9 2V16M2 9H16" stroke="currentColor" strokeWidth="1.5" />
                        </svg>
                      </button>
                    </h3>
                    <div id={`faq-a-${idx}`} role="region" aria-labelledby={`faq-q-${idx}`} className="faq-accordion-content">
                      <div>
                        <p className="pb-6 text-base leading-relaxed text-blush max-w-[38rem]">{item.a}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* CLOSING */}
        <section className="wall px-5 sm:px-8 py-20 sm:py-28 text-center border-t border-gilt/15">
          <div className="max-w-3xl mx-auto">
            <LamourCrest className="w-14 h-14 mx-auto" />
            <h2 className="mt-6 font-display text-4xl sm:text-6xl leading-[1.08]">
              Эхний танхимаа <span className="text-gilt-grad">өнөөдөр нээгээрэй</span>
            </h2>
            <p className="mt-5 text-base sm:text-lg text-blush leading-relaxed max-w-xl mx-auto">
              Эхлээд бүтээгээд, дотор нь орж үзээрэй. Сэтгэлд хүрсэн үедээ л нийтэлнэ.
            </p>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <Link href={resume ? "/create" : createHref(heroTier, him, her)} className="btn btn-gilt px-7 py-4 text-base">
                {resume ? "Музейгээ үргэлжлүүлэх" : "Музейгээ бүтээж эхлэх"}
              </Link>
              <button type="button" onClick={() => setDemoTier("3d")} className="btn btn-line px-7 py-4 text-base">
                Жишээ музейд орох
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-wall-deep border-t border-gilt/20 px-5 sm:px-8 py-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-5 text-sm text-mute">
          <LamourLogo size="sm" withSubtitle />
          <nav aria-label="Хөлийн цэс" className="flex flex-wrap justify-center gap-x-6 gap-y-2">
            {nav.map(([href, label]) => (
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

      {demoTier && <DemoModal tier={demoTier} onClose={() => setDemoTier(null)} />}
    </div>
  );
}

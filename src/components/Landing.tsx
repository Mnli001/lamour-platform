"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Tier } from "../lib/schema";
import DemoModal from "./DemoModal";
import LamourLogo, { LamourCrest } from "./LamourLogo";

interface EditionSpec {
  id: Tier;
  numeral: string;
  tag: string;
  title: string;
  price: string;
  caption: string;
  badge?: string;
  summary: string;
  features: string[];
}

const HERO_CYCLE: Tier[] = ["1d", "2d", "3d"];

const EDITIONS: EditionSpec[] = [
  {
    id: "1d",
    numeral: "01",
    tag: "1D Цомог",
    title: "Дурсамжийн Цомог",
    price: "4,900₮",
    caption: "Босоо гүйлгээтэй дөрвөн танхим",
    summary:
      "Амьд гэрэл зураг, улаан лацаар битүүмжилсэн сэтгэлийн захидал, төгөлдөр хуурын намуухан ая бүхий яруу тансаг цахим цомог.",
    features: [
      "Доош гүйлгээтэй дөрвөн танхим",
      "12 дурсамжийн зураг ба 20 сек бичлэг",
      "Хөдөлгөөнт уран баримал, амьд хоногийн тоолуур",
      "Лацтай захидал ба хэвлэх QR ил захидал",
    ],
  },
  {
    id: "2d",
    numeral: "02",
    tag: "2D Музей",
    title: "Үлгэрийн Музей",
    price: "9,900₮",
    badge: "Хамгийн эрэлттэй",
    caption: "Гар хөтлөлцөн алхах параллакс орон зай",
    summary:
      "Хоёр биеийн дүрээр гар гараасаа хөтлөлцөн алхаж, вальс бүжиглэн, хоёр өөр утаснаас зэрэг болзох үлгэрийн галерей.",
    features: [
      "Хажуугийн параллакс 2D дөрвөн өрөө",
      "Гар хөтлөлцөн алхах ба 2D вальс бүжиг",
      "Хоёул зэрэг орох Live Multiplayer ба чат",
      "Сарны дэнжийн баримал, нууц захидал",
    ],
  },
  {
    id: "3d",
    numeral: "03",
    tag: "3D Ордон",
    title: "Тансаг Ордон",
    price: "14,900₮",
    badge: "Онцгой VIP",
    caption: "360° ордон · Вальс бүжиг ба хайрын үнсэлт",
    summary:
      "Болор лааны гэрэл, одтой сарны дэнж, 3D вальс бүжиг, гар үнсэх мөч бүхий та хоёрт зориулсан гурван хэмжээст ордон.",
    features: [
      "Бүрэн 3D урлагийн ордон, 360° чөлөөт камер",
      "3D вальс бүжиг, гар болон өлмий дээр үнсэх, тэврэлт",
      "Хоёул зэрэг орох Live Multiplayer ба чат",
      "12 зураг, 20 сек бичлэг ба хэвлэх QR карт",
    ],
  },
];

const STEPS = [
  {
    num: "01",
    title: "Дурсамжаа шигтгэнэ",
    body: "Та хоёрын нэр, учирсан огноо, сэтгэлийн нууц захидал болон 12 хүртэлх зураг, 20 секундийн бичлэгээ 5 минутад оруулаад шууд урьдчилан шалгана.",
  },
  {
    num: "02",
    title: "Өөрөө аялан шалгана",
    body: "Зураг, төгөлдөр хуурын ая, 3D вальс бүжгээ өөрөө бүрэн шалгаж үзээд сэтгэлд тань 100% нийцсэн үед л албан ёсоор баталгаажуулна.",
  },
  {
    num: "03",
    title: "Алтан QR бэлгийн картаа авна",
    body: "QPay төлбөр баталгаажмагц хувийн холбоос болон хэвлээд цэцгийн баглаа, бэлгэндээ хавчуулах алтан хүрээтэй лацтай QR карт бэлэн болно.",
  },
];

const STORIES = [
  {
    quote:
      "Нэг жилийн ойгоороо 3D Ордон бэлдэж, QR картыг нь цэцгийн баглаанд хавчуулж өгсөн юм. Утсаараа уншуулаад дотор нь хамт вальс бүжиглэхдээ хайрт маань сэтгэл нь хөдөлж уйлчихсан.",
    couple: "Тэмүүлэн & Номин",
    meta: "Нэг жилийн ой · 3D Ордон",
  },
  {
    quote:
      "Бид хоёр өөр хотод сурдаг ч орой нь 2D музейн Live Multiplayer-ээр зэрэг орж, сандал дээр зэрэгцэн суугаад зургуудаа үзсэн. Алсад байгаа ч яг дэргэд нь байгаа мэт дулаахан мэдрэмж төрсөн.",
    couple: "Энхжин & Билгүүн",
    meta: "Алсын харилцаа · 2D Музей",
  },
  {
    quote:
      "Анх танилцсан өдрөөс хойших бүх нандин мөчөө 1D цомог болгож эмхэтгэсэн. Улаан лац хагарч сэтгэлийн захидал дэлгэгддэг хэсэг нь үнэхээр жинхэнэ хайрын захидал шиг санагдсан.",
    couple: "Мөнх-Эрдэнэ & Саруул",
    meta: "Болзооны ой · 1D Цомог",
  },
];

const FAQS = [
  {
    q: "Музейн холбоос хэр удаан хадгалагдах вэ?",
    a: "Таны бүтээсэн хувийн холбоос болон бүх зураг, бичлэгүүд дор хаяж нэг жилийн турш тасралтгүй хадгалагдана. Хүсвэл хугацааг нь сунгах боломжтой.",
  },
  {
    q: "Утсаар, ялангуяа Instagram болон Messenger дотроос нээхэд гацах уу?",
    a: "Үгүй. Гурван загвар бүгд гар утасны хөтөч болон апп доторх вэб цонхонд жигд ажиллахаар бүрэн оновчлогдсон. Ямар ч утас дээр хурдан бөгөөд цэвэрхэн нээгдэнэ.",
  },
  {
    q: "Баталгаажуулсны дараа зураг болон захидлаа засварлаж болох уу?",
    a: "Тийм ээ. Захиалга баталгаажмагц танд тусгай засварлах нууц холбоос олгогдоно. Түүгээр дамжуулан шинэ зураг, дурсамж нэмэх болон текстээ хэзээ ч шинэчлэх боломжтой.",
  },
  {
    q: "Төлбөрийг ямар сувгаар төлөх боломжтой вэ?",
    a: "QPay-ээр Монголын бүх банкны апп болон SocialPay, MonPay-ээр шууд төлөх боломжтой. Төлбөр хийгдмэгц таны музей автоматаар идэвхжинэ.",
  },
];

function HeartFiligree({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 20.2C12 20.2 4 14.8 4 8.9C4 6.2 6.1 4.2 8.7 4.2C10.3 4.2 11.4 5 12 6.1C12.6 5 13.7 4.2 15.3 4.2C17.9 4.2 20 6.2 20 8.9C20 14.8 12 20.2 12 20.2Z"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function Landing() {
  const [heroTier, setHeroTier] = useState<Tier>("3d");
  const [quickHim, setQuickHim] = useState<string>("");
  const [quickHer, setQuickHer] = useState<string>("");
  const [heroVisible, setHeroVisible] = useState<boolean>(true);
  const [demoTier, setDemoTier] = useState<Tier | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const heroBoxRef = useRef<HTMLDivElement | null>(null);
  const heroVideoRefs = useRef<Record<Tier, HTMLVideoElement | null>>({
    "1d": null,
    "2d": null,
    "3d": null,
  });
  const cardVideoRefs = useRef<Record<Tier, HTMLVideoElement | null>>({
    "1d": null,
    "2d": null,
    "3d": null,
  });

  // IntersectionObserver to pause off-screen videos
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.target === heroBoxRef.current) {
            setHeroVisible(entry.isIntersecting);
            continue;
          }
          const video = entry.target as HTMLVideoElement;
          if (entry.isIntersecting) {
            if (video.paused) video.play().catch(() => {});
          } else if (!video.paused) {
            video.pause();
          }
        }
      },
      { threshold: 0.12, rootMargin: "40px 0px" }
    );

    if (heroBoxRef.current) observer.observe(heroBoxRef.current);
    (["1d", "2d", "3d"] as Tier[]).forEach((t) => {
      const el = cardVideoRefs.current[t];
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, []);

  // Play active hero video when visible
  useEffect(() => {
    HERO_CYCLE.forEach((t) => {
      const el = heroVideoRefs.current[t];
      if (!el) return;
      if (t === heroTier && heroVisible && !demoTier) {
        if (el.paused) el.play().catch(() => {});
      } else if (!el.paused) {
        el.pause();
      }
    });
  }, [heroTier, heroVisible, demoTier]);

  const currentHero = EDITIONS.find((e) => e.id === heroTier) ?? EDITIONS[2];

  return (
    <div className="min-h-screen bg-[#12090e] text-[#fbf4ec] relative overflow-x-hidden antialiased">
      {/* HEADER: Quiet Luxury */}
      <header className="sticky top-0 z-40 bg-[#12090e]/95 backdrop-blur-md border-b border-[#e4c08b]/16">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 sm:h-[76px] flex items-center justify-between gap-4">
          <a href="#top" className="group shrink-0" aria-label="L'AMOUR Нүүр">
            <LamourLogo size="md" withSubtitle hideSubtitleOnMobile />
          </a>

          <nav className="hidden md:flex items-center gap-8 text-[13.5px] text-[#cbb6ae]">
            <a href="#templates" className="hover:text-[#f4dcb3] transition-colors">
              Үзмэрүүд
            </a>
            <a href="#how-it-works" className="hover:text-[#f4dcb3] transition-colors">
              Ажиллах зарчим
            </a>
            <a href="#value" className="hover:text-[#f4dcb3] transition-colors">
              Бэлгийн үнэ цэнэ
            </a>
            <a href="#stories" className="hover:text-[#f4dcb3] transition-colors">
              Сэтгэгдэл
            </a>
            <a href="#faq" className="hover:text-[#f4dcb3] transition-colors">
              Асуулт
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDemoTier("3d")}
              className="hidden sm:inline-flex btn-couture-glass px-4 py-2 text-xs font-medium rounded-xl cursor-pointer"
            >
              Жишээ үзэх
            </button>
            <Link
              href="/create?tier=3d"
              className="btn-couture-gold px-4 sm:px-5 py-2.5 text-xs sm:text-[13px] font-semibold rounded-xl whitespace-nowrap shrink-0"
            >
              Музей бүтээх →
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Цэс нээх"
              className="md:hidden p-2 text-[#cbb6ae] hover:text-[#fbf4ec] cursor-pointer"
            >
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M3 6H17M3 14H17" stroke="currentColor" strokeWidth="1.4" />
              </svg>
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-[#e4c08b]/14 bg-[#180c14] px-5 py-4 flex flex-col gap-3.5 text-sm text-[#d9c5bd]">
            <a href="#templates" onClick={() => setMobileMenuOpen(false)}>
              Үзмэрүүд
            </a>
            <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)}>
              Ажиллах зарчим
            </a>
            <a href="#value" onClick={() => setMobileMenuOpen(false)}>
              Бэлгийн үнэ цэнэ
            </a>
            <a href="#stories" onClick={() => setMobileMenuOpen(false)}>
              Сэтгэгдэл
            </a>
            <a href="#faq" onClick={() => setMobileMenuOpen(false)}>
              Асуулт
            </a>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setDemoTier("3d");
              }}
              className="text-left text-[#e4c08b] font-medium"
            >
              Жишээ үзэх
            </button>
          </div>
        )}
      </header>

      <main id="top">
        {/* HERO SECTION: Gestalt Visual Hierarchy */}
        <section className="atelier-hero-bg relative pt-10 pb-16 sm:pt-18 sm:pb-24 lg:pt-22 lg:pb-28 px-5 sm:px-8 border-b border-[#e4c08b]/14">
          <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            
            {/* Left: Romantic Copy & Cohesive Personalization Card */}
            <div className="lg:col-span-6 space-y-6 text-center lg:text-left">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-[#e4c08b]/25 text-xs text-[#e4c08b]">
                <HeartFiligree className="w-3.5 h-3.5 text-[#e39bae]" />
                <span className="tracking-wide">Хайрын дижитал ордон</span>
              </div>

              <div className="space-y-3">
                <h1 className="font-display text-3xl sm:text-5xl lg:text-[50px] font-medium leading-[1.14] text-[#fbf4ec]">
                  Хором мөч бүхэн тань үүрд үлдэх тансаг ордон
                </h1>
                <p className="text-[15px] sm:text-[16px] text-[#cbb6ae] leading-[1.75] font-light max-w-xl mx-auto lg:mx-0">
                  12 дурсамжийн зураг, сэтгэлийн нууц захидал, төгөлдөр хуурын эгшиг бүхий болор ордон. 5 минутад утсаараа урлаад хайртдаа бэлэглээрэй.
                </p>
              </div>

              {/* Unified Personalization Card (Gestalt Common Region) */}
              <div className="p-5 sm:p-6 rounded-2xl bg-[#190d15]/90 border border-[#e4c08b]/28 shadow-[0_16px_50px_rgba(0,0,0,0.55)] space-y-4 max-w-lg mx-auto lg:mx-0">
                <div className="flex items-center justify-between text-xs text-[#f4dcb3]">
                  <span className="flex items-center gap-2 font-medium">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span>Та хоёрын нэрээр эхлэх:</span>
                  </span>
                  <span className="text-[11px] text-[#e39bae]">100% Үнэгүй бүтээж үзэх</span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={quickHim}
                    onChange={(e) => setQuickHim(e.target.value)}
                    placeholder="Түүний нэр (Залуу)"
                    className="w-full px-3.5 py-3 rounded-xl bg-black/60 border border-[#e4c08b]/25 text-xs sm:text-sm text-[#fbf4ec] placeholder:text-[#8d7870] outline-none focus:border-[#e4c08b] transition"
                  />
                  <input
                    type="text"
                    value={quickHer}
                    onChange={(e) => setQuickHer(e.target.value)}
                    placeholder="Түүний нэр (Бүсгүй)"
                    className="w-full px-3.5 py-3 rounded-xl bg-black/60 border border-[#e4c08b]/25 text-xs sm:text-sm text-[#fbf4ec] placeholder:text-[#8d7870] outline-none focus:border-[#e4c08b] transition"
                  />
                </div>

                <div className="flex flex-col sm:flex-row items-stretch gap-2.5">
                  <Link
                    href={`/create?tier=${heroTier}${quickHim ? `&him=${encodeURIComponent(quickHim)}` : ""}${quickHer ? `&her=${encodeURIComponent(quickHer)}` : ""}`}
                    className="flex-1 btn-couture-gold py-3.5 px-6 rounded-xl text-center text-xs sm:text-[13px] font-semibold tracking-wide flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>✨</span>
                    <span>
                      {quickHim && quickHer
                        ? `${quickHim} & ${quickHer} — Музейгээ урлах`
                        : "Өөрсдийн музейг үнэгүй урлаж эхлэх"}
                    </span>
                    <span>→</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setDemoTier(heroTier)}
                    className="btn-couture-glass py-3.5 px-5 rounded-xl text-xs sm:text-[13px] font-medium flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>👁️</span>
                    <span>Жишээ үзэх</span>
                  </button>
                </div>

                <div className="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1 text-[11.5px] text-[#a9948c]">
                  <span>✓ 100% Эхлээд үнэгүй урлаж үзнэ</span>
                  <span>✓ 5 минутад бэлэн болно</span>
                  <span>✓ Хэвлэх QR карт дагалдана</span>
                </div>
              </div>
            </div>

            {/* Right: Museum Trailer Frame (Focal Visual) */}
            <div ref={heroBoxRef} className="lg:col-span-6">
              <div className="relative bg-[#190d15] border border-[#e4c08b]/28 p-3 sm:p-4 rounded-2xl shadow-[0_28px_80px_rgba(143,34,66,0.22)]">
                {/* Corner Accents */}
                <span className="pointer-events-none absolute top-2 left-2 w-3 h-3 border-t border-l border-[#e4c08b]/40 rounded-tl-md" />
                <span className="pointer-events-none absolute top-2 right-2 w-3 h-3 border-t border-r border-[#e4c08b]/40 rounded-tr-md" />
                <span className="pointer-events-none absolute bottom-2 left-2 w-3 h-3 border-b border-l border-[#e4c08b]/40 rounded-bl-md" />
                <span className="pointer-events-none absolute bottom-2 right-2 w-3 h-3 border-b border-r border-[#e4c08b]/40 rounded-br-md" />

                <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#11080d] rounded-xl border border-[#e4c08b]/20">
                  {HERO_CYCLE.map((t) => {
                    const active = heroTier === t;
                    return (
                      <video
                        key={t}
                        ref={(el) => {
                          heroVideoRefs.current[t] = el;
                        }}
                        poster={`/videos/poster-${t}.jpg?v=11`}
                        loop
                        muted
                        playsInline
                        preload="auto"
                        aria-hidden={!active}
                        className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${
                          active ? "opacity-100 z-10" : "opacity-0 z-0 pointer-events-none"
                        }`}
                      >
                        <source src={`/videos/trailer-${t}.mp4?v=11`} type="video/mp4" />
                      </video>
                    );
                  })}
                </div>

                {/* Segmented Switcher & Interactive Action */}
                <div className="pt-3.5 pb-1 px-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 p-1 rounded-xl bg-black/40 border border-white/10">
                    {HERO_CYCLE.map((t) => {
                      const active = heroTier === t;
                      const label =
                        t === "1d" ? "1D Цомог" : t === "2d" ? "2D Музей" : "3D Ордон";
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setHeroTier(t)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                            active
                              ? "bg-[#e8c38e] text-[#12090e] font-semibold shadow"
                              : "text-[#cbb6ae] hover:text-white"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 text-xs">
                    <span className="text-[#a9948c] truncate">{currentHero.caption}</span>
                    <button
                      type="button"
                      onClick={() => setDemoTier(heroTier)}
                      className="px-3.5 py-1.5 rounded-lg btn-couture-glass text-xs text-[#f4dcb3] cursor-pointer"
                    >
                      Орж турших
                    </button>
                  </div>
                </div>
              </div>
            </div>

          </div>
        </section>

        {/* SECTION 1: THE THREE EDITIONS */}
        <section id="templates" className="py-20 sm:py-24 px-5 sm:px-8 border-b border-[#e4c08b]/14">
          <div className="max-w-7xl mx-auto">
            <div className="text-center max-w-2xl mx-auto mb-14 space-y-3">
              <p className="inline-flex items-center gap-2 text-xs tracking-wider text-[#e39bae] uppercase">
                <HeartFiligree className="w-3.5 h-3.5" />
                <span>Үзмэрийн гурван хувилбар</span>
              </p>
              <h2 className="font-display text-3xl sm:text-5xl font-medium text-[#fbf4ec]">
                Хоёр зүрхний түүхэнд тохирох орчноо сонго
              </h2>
              <p className="text-sm text-[#bba69e] font-light leading-relaxed">
                Зураг, бичлэг, захидал бүгд гурван загварт ижил өгөгдлөөр ажиллах тул хүссэн үедээ сольж үзэх боломжтой.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-7">
              {EDITIONS.map((ed) => {
                const isFeatured = ed.id === "2d";
                const isVip = ed.id === "3d";
                return (
                  <article
                    key={ed.id}
                    className={`flex flex-col justify-between bg-[#190d15] p-6 rounded-2xl border transition ${
                      isFeatured
                        ? "border-[#e4c08b]/55 shadow-[0_20px_60px_rgba(228,192,139,0.12)]"
                        : isVip
                        ? "border-[#e39bae]/45 shadow-[0_20px_60px_rgba(143,34,66,0.18)]"
                        : "border-[#e4c08b]/20 hover:border-[#e4c08b]/40"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-3 mb-4 text-xs">
                        <span className="tracking-wider text-[#cbb6ae]">
                          {ed.numeral} — {ed.tag}
                        </span>
                        {ed.badge ? (
                          <span
                            className={`px-3 py-0.5 rounded-full text-[11px] font-medium ${
                              isVip
                                ? "wax-seal-emblem text-[#f8e5c4]"
                                : "bg-[#e4c08b]/18 border border-[#e4c08b]/45 text-[#f4dcb3]"
                            }`}
                          >
                            {ed.badge}
                          </span>
                        ) : (
                          <span className="text-[#9e8982] text-[11px]">Намуухан сонголт</span>
                        )}
                      </div>

                      {/* Video Plate */}
                      <div
                        onClick={() => setDemoTier(ed.id)}
                        className="relative aspect-[16/10] w-full overflow-hidden bg-[#10070c] rounded-xl border border-[#e4c08b]/20 mb-5 group cursor-pointer"
                      >
                        <video
                          ref={(el) => {
                            cardVideoRefs.current[ed.id] = el;
                          }}
                          poster={`/videos/poster-${ed.id}.jpg?v=11`}
                          loop
                          muted
                          playsInline
                          preload="metadata"
                          className="w-full h-full object-cover"
                        >
                          <source src={`/videos/trailer-${ed.id}.mp4?v=11`} type="video/mp4" />
                        </video>
                        <div className="absolute inset-0 bg-[#13090f]/0 group-hover:bg-[#13090f]/40 transition-colors flex items-center justify-center">
                          <span className="opacity-0 group-hover:opacity-100 transition-opacity px-4 py-2 rounded-xl bg-[#190c14]/95 border border-[#e4c08b]/50 text-xs text-[#f4dcb3]">
                            Интерактивээр турших
                          </span>
                        </div>
                      </div>

                      <div className="flex items-baseline justify-between gap-4 pb-3 border-b border-[#e4c08b]/14">
                        <h3 className="font-display text-2xl font-medium text-[#fbf4ec]">
                          {ed.title}
                        </h3>
                        <span className="font-display text-2xl text-[#f4dcb3] font-semibold">
                          {ed.price}
                        </span>
                      </div>

                      <p className="text-[13.5px] text-[#bba69e] leading-relaxed mt-3 mb-5 font-light">
                        {ed.summary}
                      </p>

                      <ul className="divide-y divide-[#e4c08b]/10 border-t border-[#e4c08b]/10 text-[13px] text-[#e3d2cb] mb-6">
                        {ed.features.map((feat) => (
                          <li key={feat} className="py-2.5 flex items-center gap-2.5">
                            <HeartFiligree className="w-3 h-3 text-[#e39bae] shrink-0" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 pt-2">
                      <Link
                        href={`/create?tier=${ed.id}`}
                        className={`py-3 text-center text-xs font-semibold rounded-xl transition ${
                          isFeatured || isVip
                            ? "btn-couture-gold"
                            : "btn-couture-glass text-[#f4dcb3]"
                        }`}
                      >
                        Сонгож урлах →
                      </Link>
                      <button
                        type="button"
                        onClick={() => setDemoTier(ed.id)}
                        className="py-3 text-xs text-[#d6c2ba] hover:text-[#fbf4ec] btn-couture-glass rounded-xl cursor-pointer"
                      >
                        Жишээ үзэх
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* SECTION 2: HOW IT WORKS (3 Simple Steps, No Duplicates) */}
        <section
          id="how-it-works"
          className="py-20 sm:py-24 px-5 sm:px-8 bg-[#150a12]/80 border-b border-[#e4c08b]/14"
        >
          <div className="max-w-7xl mx-auto">
            <div className="text-center max-w-xl mx-auto mb-14 space-y-3">
              <p className="inline-flex items-center gap-2 text-xs tracking-wider text-[#e39bae] uppercase">
                <HeartFiligree className="w-3.5 h-3.5" />
                <span>Ажиллах зарчим</span>
              </p>
              <h2 className="font-display text-3xl sm:text-5xl font-medium text-[#fbf4ec]">
                Таван минутын дотор бэлэн болох 3 алхам
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {STEPS.map((st) => (
                <div
                  key={st.num}
                  className="bg-[#190d15] border border-[#e4c08b]/20 rounded-2xl p-7 space-y-4"
                >
                  <div className="inline-flex w-10 h-10 rounded-xl bg-[#291320] border border-[#e4c08b]/30 items-center justify-center font-display text-lg text-[#f4dcb3]">
                    {st.num}
                  </div>
                  <h3 className="font-display text-xl sm:text-2xl text-[#fbf4ec] font-medium">
                    {st.title}
                  </h3>
                  <p className="text-[14px] text-[#bba69e] leading-relaxed font-light">
                    {st.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 3: VALUE ANCHORING */}
        <section id="value" className="py-20 sm:py-24 px-5 sm:px-8 bg-[#12080e] border-b border-[#e4c08b]/14">
          <div className="max-w-5xl mx-auto">
            <div className="text-center max-w-2xl mx-auto mb-14 space-y-3">
              <p className="inline-flex items-center gap-2 text-xs tracking-wider text-[#e39bae] uppercase">
                <HeartFiligree className="w-3.5 h-3.5" />
                <span>Бэлгийн үнэ цэнэ</span>
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-medium text-[#fbf4ec]">
                Цэцэг хагдардаг, үнэртэй ус дуусдаг, харин энэ музей үүрд үлдэнэ
              </h2>
              <p className="text-sm text-[#cbb6ae] font-light leading-relaxed">
                Хайртай хүндээ барих бэлгийн бодит үнэ цэнийг харьцуулан үзээрэй
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Ordinary Flowers */}
              <div className="bg-[#190d15]/60 border border-white/10 rounded-2xl p-6 space-y-3 opacity-75">
                <div className="flex items-center justify-between text-xs text-[#a58f87]">
                  <span>Энгийн цэцгийн баглаа</span>
                  <span className="line-through">150,000₮ - 250,000₮</span>
                </div>
                <div className="font-display text-2xl text-[#d4c0b7]">
                  3 хоногийн настай
                </div>
                <p className="text-xs text-[#9f8880] leading-relaxed">
                  Анх авахад гоё харагдах ч 3 хоногийн дараа хагдарч хог болдог. Хэзээ ч насан туршийн дурсамж болж үлдэж чадахгүй.
                </p>
              </div>

              {/* Dinner */}
              <div className="bg-[#190d15]/60 border border-white/10 rounded-2xl p-6 space-y-3 opacity-75">
                <div className="flex items-center justify-between text-xs text-[#a58f87]">
                  <span>Ресторан оройн зоог</span>
                  <span className="line-through">200,000₮ - 450,000₮</span>
                </div>
                <div className="font-display text-2xl text-[#d4c0b7]">
                  Нэг оройн баяр
                </div>
                <p className="text-xs text-[#9f8880] leading-relaxed">
                  Нэг сайхан орой хоол идээд л өнгөрнө. Дараа жил нь тэр орой юу захиалж идсэнээ ч мартана.
                </p>
              </div>

              {/* L'AMOUR */}
              <div className="bg-gradient-to-b from-[#24111d] to-[#180c15] border-2 border-[#e4c08b] rounded-2xl p-6 space-y-3 shadow-[0_16px_50px_rgba(228,192,139,0.2)] relative">
                <span className="absolute -top-3 right-4 px-3 py-0.5 rounded-full text-[10.5px] font-bold bg-[#e4c08b] text-[#12090e]">
                  ✦ Үүрдийн дурсамж ✦
                </span>
                <div className="flex items-center justify-between text-xs text-[#e4c08b]">
                  <span className="font-bold">L&apos;AMOUR Хайрын Музей</span>
                  <span className="font-bold text-sm">4,900₮ - 14,900₮</span>
                </div>
                <div className="font-display text-2xl text-[#fbf4ec]">
                  Насан туршид үлдэнэ
                </div>
                <p className="text-xs text-[#d8c5bc] leading-relaxed">
                  Нэг аяга кофены үнээр та хоёрын 3D ордон, төгөлдөр хуурын ая, лацтай захидал болон алтан QR карт үүрд хадгалагдана. Хөгширсөн хойноо ч хамт онгойлгож үзэх үнэт эрдэнэ.
                </p>
                <div className="pt-2">
                  <Link
                    href={`/create?tier=${heroTier}${quickHim ? `&him=${encodeURIComponent(quickHim)}` : ""}${quickHer ? `&her=${encodeURIComponent(quickHer)}` : ""}`}
                    className="btn-couture-gold w-full py-2.5 text-center text-xs font-semibold rounded-xl block shadow"
                  >
                    Үнэгүй урлаж эхлэх →
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: COUPLES' STORIES */}
        <section id="stories" className="py-20 sm:py-24 px-5 sm:px-8 border-b border-[#e4c08b]/14">
          <div className="max-w-7xl mx-auto">
            <div className="text-center max-w-xl mx-auto mb-14 space-y-3">
              <p className="inline-flex items-center gap-2 text-xs tracking-wider text-[#e39bae] uppercase">
                <HeartFiligree className="w-3.5 h-3.5" />
                <span>Хосуудын сэтгэгдэл</span>
              </p>
              <h2 className="font-display text-3xl sm:text-5xl font-medium text-[#fbf4ec]">
                Хайртай хүндээ гэнэтийн баяр бэлэглэсэн түүхүүд
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {STORIES.map((story) => (
                <blockquote
                  key={story.couple}
                  className="bg-[#190d15] border border-[#e4c08b]/20 p-6 sm:p-7 flex flex-col justify-between gap-6 rounded-2xl"
                >
                  <p className="font-display italic text-[19px] leading-[1.6] text-[#f3e8dd]">
                    “{story.quote}”
                  </p>
                  <footer className="pt-4 border-t border-[#e4c08b]/14 flex items-baseline justify-between gap-3">
                    <span className="text-[13.5px] font-medium text-[#f4dcb3]">
                      {story.couple}
                    </span>
                    <span className="text-[11.5px] text-[#a58f87]">{story.meta}</span>
                  </footer>
                </blockquote>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 5: FAQ */}
        <section id="faq" className="py-20 sm:py-24 px-5 sm:px-8 border-b border-[#e4c08b]/14">
          <div className="max-w-3xl mx-auto">
            <div className="mb-12 space-y-2.5 text-center">
              <p className="text-xs tracking-wider text-[#e39bae] uppercase">
                Түгээмэл асуулт
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-medium text-[#fbf4ec]">
                Мэдэх шаардлагатай зүйлс
              </h2>
            </div>

            <div className="space-y-3">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div
                    key={item.q}
                    className="bg-[#190d15] border border-[#e4c08b]/20 rounded-2xl px-6 transition"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer group"
                    >
                      <span className="text-[15px] text-[#fbf4ec] group-hover:text-[#f4dcb3] transition-colors font-medium">
                        {item.q}
                      </span>
                      <span className="text-lg text-[#e4c08b] shrink-0 font-light">
                        {isOpen ? "−" : "+"}
                      </span>
                    </button>
                    {isOpen && (
                      <p className="pb-5 text-[14px] text-[#bba69e] leading-relaxed font-light border-t border-white/5 pt-3">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* FINAL CANDLELIT INVITATION */}
        <section className="py-20 sm:py-24 px-5 sm:px-8">
          <div className="max-w-4xl mx-auto bg-gradient-to-b from-[#220f1a] to-[#150a11] border border-[#e4c08b]/30 rounded-3xl p-8 sm:p-14 text-center shadow-[0_28px_80px_rgba(143,34,66,0.22)]">
            <LamourCrest className="w-14 h-14 mx-auto mb-5 drop-shadow-[0_10px_28px_rgba(143,34,66,0.55)]" />

            <h2 className="font-display text-3xl sm:text-5xl font-medium text-[#fbf4ec] leading-[1.14] max-w-2xl mx-auto">
              Эхлээд үнэгүй урлаж үзээд, сэтгэлд нийцсэн үедээ баталгаажуулаарай
            </h2>
            <p className="text-[15px] text-[#cbb6ae] leading-relaxed font-light max-w-lg mx-auto mt-4">
              Зураг, бичлэг, сэтгэлийн захидлаа байршуулан өөрөө аялан шалгасны дараа л төлбөрөө төлөх боломжтой.
            </p>
            <div className="pt-7">
              <Link
                href="/create?tier=3d"
                className="btn-couture-gold inline-flex items-center gap-2 px-8 py-3.5 text-xs sm:text-[13px] font-semibold tracking-wide rounded-xl cursor-pointer"
              >
                <span>✨</span>
                <span>Одоо музейгээ бүтээх →</span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="border-t border-[#e4c08b]/14 py-10 px-5 sm:px-8 bg-[#10070c]">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-6 text-xs text-[#a38e86]">
          <div className="flex items-center gap-3">
            <LamourLogo size="sm" withSubtitle />
          </div>

          <div className="flex items-center gap-6">
            <a href="#templates" className="hover:text-[#fbf4ec] transition-colors">
              Үзмэрүүд
            </a>
            <a href="#how-it-works" className="hover:text-[#fbf4ec] transition-colors">
              Ажиллах зарчим
            </a>
            <a href="#faq" className="hover:text-[#fbf4ec] transition-colors">
              Асуулт
            </a>
            <Link href="/create?tier=3d" className="text-[#f4dcb3] hover:text-[#fbf4ec]">
              Музей бүтээх
            </Link>
          </div>

          <div>© 2026 L&apos;AMOUR Mongolia</div>
        </div>
      </footer>

      {demoTier && <DemoModal tier={demoTier} onClose={() => setDemoTier(null)} />}
    </div>
  );
}

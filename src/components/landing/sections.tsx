import { memo, useEffect, useState } from "react";
import Link from "next/link";
import type { Tier } from "@/lib/schema";
import { CARD_THEMES, renderGiftCardDataUrl, type CardTheme, type CardThemeId } from "@/lib/gift-card-render";
import { CONTACT_INSTAGRAM } from "@/lib/site";
import LamourLogo, { LamourCrest } from "../LamourLogo";
import { createHref, EXHIBITS, FAQS, GIFT_POINTS, NAV, STEPS } from "./content";
import { FramedTrailer, TrailerStage } from "./Trailers";

/* The landing page, section by section. Sections that do not depend on the hero's names are memoised. */

export type Resume = { names: string; published: boolean } | null;

export function SiteHeader({ resume }: { resume: Resume }) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 bg-wall-deep/90 backdrop-blur-md border-b border-gilt/20">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-4">
        <a href="#top" aria-label="L'AMOUR нүүр хуудас" className="shrink-0">
          <LamourLogo size="md" withSubtitle hideSubtitleOnMobile />
        </a>

        <nav aria-label="Үндсэн цэс" className="hidden md:flex items-center gap-8 text-sm text-blush">
          {NAV.map(([href, label]) => (
            <a key={href} href={href} className="hover:text-gilt-hi transition-colors">
              {label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2.5">
          <Link href={resume ? "/create" : "/create?tier=3d"} className="btn btn-gilt px-4 sm:px-5 py-2.5 text-sm whitespace-nowrap">
            <span className="sm:hidden">{resume ? "Үргэлжлүүлэх" : "Хийх"}</span>
            <span className="hidden sm:inline">{resume ? "Музейгээ үргэлжлүүлэх" : "Музей хийх"}</span>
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
          {NAV.map(([href, label]) => (
            <a key={href} href={href} onClick={() => setMenuOpen(false)} className="py-2.5 text-blush hover:text-ivory">
              {label}
            </a>
          ))}
        </nav>
      )}
    </header>
  );
}

/** The three museums play in turn; the visitor's names go on the brass plate. */
export function HeroSection({
  heroTier, setHeroTier, him, setHim, her, setHer, demoOpen, openDemo, resume,
}: {
  heroTier: Tier; setHeroTier: (t: Tier) => void;
  him: string; setHim: (v: string) => void;
  her: string; setHer: (v: string) => void;
  demoOpen: boolean; openDemo: (t: Tier) => void; resume: Resume;
}) {
  return (
    <section id="top" className="wall px-5 sm:px-8 pt-10 pb-16 sm:pt-14 sm:pb-24">
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-x-12 gap-y-8 items-center">
        <div className="lg:col-span-5 lg:self-end">
          <p className="text-sm text-gilt-hi">Зөвхөн та хоёрын дурсамжийн музей</p>
          <h1 className="mt-3 font-display text-[2.6rem] leading-[1.06] sm:text-6xl xl:text-[4.25rem] xl:leading-[1.03] text-ivory">
            Та хоёрын дурсамж <span className="text-gilt-grad">музей болно</span>
          </h1>
          <p className="mt-5 text-base sm:text-lg leading-relaxed text-blush max-w-[32rem]">
            Зураг, бичлэг, сэтгэлийн үгээ оруулаад л та хоёрын нэртэй музей бэлэн болно. Хайрт тань QR картаа уншуулаад
            шууд дотор нь орж, дурсамжаараа аялна.
          </p>
        </div>

        <div className="lg:col-start-6 lg:col-span-7 lg:row-start-1 lg:row-span-2">
          <TrailerStage tier={heroTier} onTier={setHeroTier} hold={demoOpen} onOpen={openDemo} />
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
            <p className="font-display text-xl text-ivory">Хоёулангийнхаа нэрийг бичээд эхэлье</p>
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
              {him.trim() && her.trim() ? `${him.trim()} & ${her.trim()} — музейгээ хийж эхлэх` : "Музейгээ үнэгүй хийж эхлэх"}
            </button>
            <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-blush">
              <li>Хийж үзэх нь үнэгүй</li>
              <li>Хэвлээд өгөх QR карттай</li>
            </ul>
          </form>

          {resume && (
            <p className="mt-4 text-sm text-blush">
              {resume.names ? `«${resume.names}» ` : ""}
              {resume.published ? "музей чинь нээлттэй байна. " : "хийж байсан ноорог чинь хадгалагдсан байна. "}
              <Link href="/create" className="link-quiet text-gilt-hi">
                {resume.published ? "Засах" : "Үргэлжлүүлэх"}
              </Link>
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

/** Hung salon-style, the largest room largest. */
export function ExhibitsSection({ him, her, demoOpen, openDemo }: { him: string; her: string; demoOpen: boolean; openDemo: (t: Tier) => void }) {
  return (
    <section id="exhibits" className="px-5 sm:px-8 py-16 sm:py-24 border-t border-gilt/15">
      <div className="max-w-7xl mx-auto">
        <div className="max-w-2xl">
          <h2 className="font-display text-4xl sm:text-5xl leading-tight">3 өөр загвараас сонгоорой</h2>
          <p className="mt-4 text-base sm:text-lg text-blush leading-relaxed">
            Нэг удаа зураг, захиагаа оруулчихвал гурвууланд нь шууд таарна. Хийж байхдаа аль нь гоё харагдахыг сольж үзээд сонгоорой.
          </p>
        </div>

        <div className="mt-14 grid grid-cols-1 lg:grid-cols-12 gap-x-12 gap-y-16 items-start">
          {(["3d", "2d", "1d"] as Tier[]).map((t) => {
            const ex = EXHIBITS[t];
            const big = t === "3d";
            const orderClass = t === "1d" ? "lg:order-4" : t === "2d" ? "lg:order-2" : "lg:order-1";
            return (
              <article key={t} className={`${big ? "lg:col-span-7" : "lg:col-span-5"} ${orderClass}`}>
                <FramedTrailer tier={t} hold={demoOpen} onOpen={openDemo} />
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
                        Энэ загвараар хийх
                      </Link>
                      <button type="button" onClick={() => openDemo(t)} className="btn btn-line px-4 py-2.5 text-sm">
                        Туршиж үзэх
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
          <article className="lg:col-span-7 lg:order-3 rounded-2xl border border-gilt/25 bg-gilt/[0.04] p-7 sm:p-9 relative overflow-hidden">
            <figure className="relative -mx-7 -mt-7 sm:-mx-9 sm:-mt-9 mb-7 aspect-video overflow-hidden">
              <img
                src="/assets/3d-plus-rotunda.webp"
                alt="3D-PLUS ордны бөмбөгөр танхим, усан оргилуур"
                width={960}
                height={540}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/20 to-transparent" aria-hidden />
              <figcaption className="absolute inset-x-0 bottom-5 text-center font-display text-3xl sm:text-4xl text-ivory drop-shadow-lg">
                Тун удахгүй
              </figcaption>
            </figure>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs tracking-wider uppercase text-blush/80">Шинэ хувилбар</span>
            </div>
            <h3 className="mt-4 font-display text-3xl sm:text-4xl text-ivory">3D-PLUS Version</h3>
            <p className="mt-3 text-base leading-relaxed text-ivory/90 max-w-[38rem]">
              Илүү том, илүү бодит орчин. Зургаа зүгээр нэг хараад өнгөрөх биш, яг л хамтдаа болзоонд явж байгаа юм шиг мэдрэмж өгөх шинэ 3D ордон удахгүй гарна.
            </p>
            <ul className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-sm text-blush">
              <li className="pl-4 relative before:absolute before:left-0 before:top-[0.6em] before:w-1.5 before:h-px before:bg-gilt">
                Том орон зай — кино танхим, ресторан, дурантай тагт, нууц цэцэрлэг
              </li>
              <li className="pl-4 relative before:absolute before:left-0 before:top-[0.6em] before:w-1.5 before:h-px before:bg-gilt">
                Олон үйлдэл — хамт зураг зурах, хундага тулгах, вальс эргэх, дэнлүү хөөргөх
              </li>
              <li className="pl-4 relative before:absolute before:left-0 before:top-[0.6em] before:w-1.5 before:h-px before:bg-gilt">
                Бодит мэдрэмж — амьд хөдөлгөөнтэй дүрүүд, орчны дуу чимээ, зөөлөн гэрэл
              </li>
              <li className="pl-4 relative before:absolute before:left-0 before:top-[0.6em] before:w-1.5 before:h-px before:bg-gilt">
                Шинэ сюрпризүүд — цаашдаа ч романтик шинэ зүйлс нэмэгдээд явна
              </li>
            </ul>
          </article>
        </div>
      </div>
    </section>
  );
}

/** A real sequence, so it is numbered. */
export const HowSection = memo(function HowSection() {
  return (
    <section id="how" className="wall-deep px-5 sm:px-8 py-16 sm:py-24 border-t border-gilt/15">
      <div className="max-w-7xl mx-auto">
        <h2 className="font-display text-4xl sm:text-5xl leading-tight max-w-2xl">Ердөө 3 алхмаар бэлэн болно</h2>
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
  );
});

/** The sample printable card — rendered with the exact same 1800×1200 couture renderer used after checkout. */
export function GiftSection({ coupleLabel }: { coupleLabel: string }) {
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
    <section id="gift" className="wall px-5 sm:px-8 py-16 sm:py-24 border-t border-gilt/15">
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-6 flex flex-col items-center gap-6">
          <div className="w-full max-w-[33rem] -rotate-1 hover:rotate-0 transition-transform duration-500">
            {cardUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={cardUrl}
                alt="Жишээ 3D музейг нээх L'AMOUR хэвлэлийн QR бэлгийн карт"
                width={1800}
                height={1200}
                className="w-full h-auto rounded-2xl shadow-[0_40px_80px_-24px_rgba(0,0,0,0.95)] block"
              />
            ) : (
              <div
                className="w-full aspect-[3/2] rounded-2xl border border-gilt/25 bg-white/[0.04] flex items-center justify-center text-sm text-blush shadow-[0_40px_80px_-24px_rgba(0,0,0,0.95)]"
                aria-hidden="true"
              >
                Картыг ачаалж байна…
              </div>
            )}
          </div>

          {/* 3 Couture theme swatches */}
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
                  className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs border transition-all cursor-pointer ${
                    active
                      ? "border-gilt-hi bg-gilt/15 text-ivory"
                      : "border-white/15 bg-white/5 text-blush hover:border-gilt/50 hover:text-ivory"
                  }`}
                >
                  <span className="w-3 h-3 rounded-full border border-white/30" style={{ background: item.swatch }} aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-6">
          <h2 className="font-display text-4xl sm:text-5xl leading-tight">Хайртдаа ингэж бэлэглэнэ</h2>
          <p className="mt-4 text-base sm:text-lg text-blush leading-relaxed max-w-[34rem]">
            Төлбөрөө хийнгүүт 3 өнгөний загвараас сонгоод хэвлэхэд бэлэн чанартай QR картаа татаж авна, эсвэл линкээр нь
            шууд явуулчихна. Хажуугийн жишээ QR жинхэнэ шүү — утсаараа уншуулаад үзээрэй.
          </p>
          <ul className="mt-8 space-y-5 max-w-[34rem]">
            {GIFT_POINTS.map(([title, body]) => (
              <li key={title} className="border-l border-gilt/50 pl-5">
                <p className="font-display text-2xl">{title}</p>
                <p className="mt-1 text-base text-blush leading-relaxed">{body}</p>
              </li>
            ))}
            <li className="border-l border-gilt/50 pl-5">
              <p className="font-display text-2xl">Ойн өдрүүдээрээ зураг нэмээд яваарай</p>
              <p className="mt-1 text-base text-blush leading-relaxed">
                Нэг үзээд орхих бэлэг биш — засах линкээрээ хэзээ ч ороод шинэ зураг, захиа нэмж баяжуулж болно.
              </p>
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}

export const FaqSection = memo(function FaqSection() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  return (
    <section id="faq" className="wall-deep px-5 sm:px-8 py-16 sm:py-24 border-t border-gilt/15">
      <div className="max-w-3xl mx-auto">
        <h2 className="font-display text-4xl sm:text-5xl leading-tight">Түгээмэл асуултууд</h2>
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
  );
});

export function ClosingSection({ ctaHref, resume, openDemo }: { ctaHref: string; resume: Resume; openDemo: (t: Tier) => void }) {
  return (
    <section className="wall px-5 sm:px-8 py-20 sm:py-28 text-center border-t border-gilt/15">
      <div className="max-w-3xl mx-auto">
        <LamourCrest className="w-14 h-14 mx-auto" />
        <h2 className="mt-6 font-display text-4xl sm:text-6xl leading-[1.08]">
          Өөрсдийн музейгээ <span className="text-gilt-grad">өнөөдөр хийж үзээрэй</span>
        </h2>
        <p className="mt-5 text-base sm:text-lg text-blush leading-relaxed max-w-xl mx-auto">
          Эхлээд үнэгүй хийгээд, дотор нь орж шалгаарай. Яг таалагдсан үедээ л нээгээд хайртдаа бэлэглээрэй.
        </p>
        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <Link href={ctaHref} className="btn btn-gilt px-7 py-4 text-base">
            {resume ? "Музейгээ үргэлжлүүлэх" : "Үнэгүй хийж эхлэх"}
          </Link>
          <button type="button" onClick={() => openDemo("3d")} className="btn btn-line px-7 py-4 text-base">
            Жишээ музейг үзэх
          </button>
        </div>
      </div>
    </section>
  );
}

export const SiteFooter = memo(function SiteFooter() {
  return (
    <footer className="bg-wall-deep border-t border-gilt/20 px-5 sm:px-8 py-8">
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-5 text-sm text-mute">
        <LamourLogo size="sm" withSubtitle />
        <nav aria-label="Хөлийн цэс" className="flex flex-wrap justify-center gap-x-6 gap-y-2">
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

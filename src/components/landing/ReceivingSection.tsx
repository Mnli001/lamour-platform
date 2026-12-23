"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { NightPalace, PLATE, PLATE_V, TALL } from "../NightPalace";
import { attachAndPlay, stillsOnly, useOnScreen } from "./Trailers";

/* Someone is receiving the gift: an evening, a phone, a message, and then the light. It stays quiet on purpose.
   The star writing, the hearts and the letter belong to the real gift and are not shown here. */

/**
 * The film plays once: from the lit palace, up the carpet and through its doors to a real photo, and rests there. Its first picture is the
 * lit plate itself as this phone crops it (the tall one or the wide one), so nobody sees it begin.
 * Where it may not or cannot play, the photo itself comes up instead.
 */
const FILM_V = 2;
const filmSrc = () => `/videos/receiving-${window.matchMedia(TALL).matches ? "tall" : "wide"}.mp4?v=${FILM_V}`;
/** how much sooner than the photo the film sets out, and the second in which its photo is fully lit */
const FILM_AHEAD_MS = 1400, FILM_PHOTO_S = 7;
const PHOTO = { src: "/demo-media/frame-08.jpg", width: 1280, height: 1009, words: "Хөдөөний дулаахан өдөр" };

/** What has happened so far; every step keeps what came before it. */
const DARK = 0, MESSAGE = 1, TOUCH = 2, LIGHT = 3, WORDS = 4, PHOTO_UP = 5, OVER = 6;
const AT_MS: [number, number][] = [[MESSAGE, 1200], [TOUCH, 2800], [LIGHT, 3400], [WORDS, 4800], [PHOTO_UP, 8000], [OVER, 9600]];
const LIGHT_MS = 3400;

const LINES = [
  { from: DARK, to: MESSAGE, text: "Орой болж байна." },
  { from: MESSAGE, to: WORDS, text: "Утас нь дуугарлаа." },
  { from: WORDS, to: Infinity, text: "Гэрэл нь асаж, та хоёрын зураг гарч ирнэ." },
];

function stillOnly() {
  const net = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(net?.saveData) || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export default function ReceivingSection({ from = "", demoOpen = false }: { /** the name typed on the first screen */ from?: string; demoOpen?: boolean }) {
  const [section, seen] = useOnScreen<HTMLElement>(0.55);
  const [step, setStep] = useState(DARK);
  const [still, setStill] = useState(false);
  const started = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const film = useRef<HTMLVideoElement>(null);
  const [movie, setMovie] = useState("");
  const [rolling, setRolling] = useState(false);
  const inside = rolling && movie !== "";
  const sender = from.trim() || "Бат";

  /** Plays the evening from the given moment. It runs by itself and never holds the page. */
  const play = useCallback((fromMs: number, withFilm: boolean) => {
    timers.current.forEach(clearTimeout);
    timers.current = AT_MS.filter(([, ms]) => ms >= fromMs).map(([next, ms]) =>
      setTimeout(() => {
        if (next !== OVER || film.current?.dataset.rolling !== "true") setStep(next); // a film says itself when its photo is there
      }, ms - fromMs - (withFilm && next >= PHOTO_UP ? FILM_AHEAD_MS : 0))
    );
  }, []);

  useEffect(() => {
    if (!seen || demoOpen || started.current) return;
    started.current = true;
    if (stillOnly()) {
      setStill(true);
      setStep(WORDS);
      return;
    }
    const withFilm = !stillsOnly();
    if (withFilm) setMovie(filmSrc());
    play(0, withFilm);
  }, [seen, demoOpen, play]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // It is fetched while the message comes: started unseen, because some phones load nothing before that, and stopped at its first picture.
  useEffect(() => {
    if (!movie || !film.current) return;
    attachAndPlay(film.current, movie, 1, true);
    film.current.loop = false;
  }, [movie]);

  useEffect(() => {
    const v = film.current;
    if (!movie || !v || step < PHOTO_UP) return;
    if (!rolling && v.readyState < v.HAVE_FUTURE_DATA) {
      setMovie("");
      return;
    }
    if (!rolling && v.currentTime > 0) v.currentTime = 0;
    setRolling(true);
    if (!seen || demoOpen) v.pause();
    else if (!v.ended) v.play().catch((e: DOMException) => e.name !== "AbortError" && setMovie(""));
  }, [step, seen, demoOpen, movie, rolling]);

  const again = () => {
    setStep(DARK);
    setRolling(false);
    play(0, Boolean(movie));
    const v = film.current;
    v?.pause();
    if (v) timers.current.push(setTimeout(() => (v.currentTime = 0), 1000));
  };

  return (
    <section ref={section} id="receiving" aria-label="Бэлэг нээгдэх мөч" className="scene flex min-h-[100svh] flex-col items-center justify-center overflow-x-clip lg:flex-row lg:gap-[clamp(3.5rem,8vw,8.5rem)]">
      <p className="sr-only">
        Орой. Хайртай хүний чинь утас дуугарч, «Чамд нэг юм хийлээ. Нээгээд үзээрэй.» гэсэн мессеж ирнэ. Нээхэд нь ордны гэрэл асаж, та хоёрын зураг гарч ирнэ.
      </p>

      {/* one line at a time, all of them in the same place, so the phone never moves; the old one is gone before the next one comes */}
      <div className="receiving-lines grid w-full max-w-md items-end text-center lg:w-[30rem] lg:max-w-none lg:items-center lg:text-left" aria-hidden="true">
        {LINES.map((l) => (
          <p
            key={l.text}
            className={`scene-title [grid-area:1/1] transition-opacity max-lg:!text-[clamp(1.875rem,9.4vw,2.625rem)] ${step >= l.from && step < l.to ? "opacity-100 delay-[320ms] duration-500" : "opacity-0 duration-300"}`}
          >
            {l.text}
          </p>
        ))}
      </div>

      <div className="relative mt-7 flex shrink-0 flex-col items-center lg:mt-0">
        {/* on a wide screen the night inside the phone goes on around it: the same picture, in the same place and size. It stays behind when the film goes in */}
        <div className={`receiving-world ${step >= LIGHT && !inside ? "opacity-100" : "opacity-0"}`} aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${PLATE}-wide-lit.webp?v=${PLATE_V}`} alt="" loading="lazy" className="h-full w-full" />
        </div>
        <div className={`receiving-pool warm-pool ${step >= LIGHT ? "opacity-100" : "opacity-0"}`} aria-hidden="true" />
        <div className={`receiving-phone ${step >= LIGHT ? "is-lit" : step >= MESSAGE ? "is-awake" : ""} ${step === MESSAGE ? "receiving-buzz" : ""}`} onClick={() => step < LIGHT && started.current && (setStep(LIGHT), play(LIGHT_MS, Boolean(movie)))}>
          <div className="relative h-full w-full overflow-hidden rounded-[38px] bg-wall-deep" aria-hidden="true">
            <NightPalace glow={step >= LIGHT ? 1 : 0.1} lazy />
            {movie && (
              <video
                ref={film}
                data-rolling={inside}
                muted
                playsInline
                disablePictureInPicture
                preload="auto"
                onPlaying={(e) => {
                  if (step >= PHOTO_UP) return;
                  e.currentTarget.pause();
                  e.currentTarget.currentTime = 0;
                }}
                onTimeUpdate={(e) => rolling && step === PHOTO_UP && e.currentTarget.currentTime > FILM_PHOTO_S && setStep(OVER)}
                onError={() => {
                  setMovie("");
                  if (rolling) setStep(OVER);
                }}
                className={`absolute inset-0 h-full w-full object-cover transition-opacity ${rolling ? "opacity-100 duration-[350ms]" : "opacity-0 delay-[450ms] duration-500"}`}
              />
            )}
            {/* the snow in front of the palace sinks into the night instead of ending as a pale block */}
            <div className="absolute inset-x-0 bottom-0 h-[34%] bg-gradient-to-t from-wall-deep via-wall-deep/60 to-transparent" />
            <div className={`absolute inset-0 bg-wall-deep transition-opacity duration-[900ms] ${step >= LIGHT ? "opacity-0" : step >= MESSAGE ? "opacity-30" : "opacity-60"}`} />

            <div className={`absolute inset-x-0 top-[13%] text-center text-ivory transition-opacity duration-[450ms] ${step >= TOUCH ? "opacity-0" : ""}`}>
              <span className="block font-sans text-[4rem] font-light leading-none tabular-nums tracking-tight">21:40</span>
            </div>

            <div className={`receiving-note absolute inset-x-3 top-[37%] ${step === MESSAGE ? "translate-y-0 opacity-100" : step > MESSAGE ? "translate-y-0 opacity-0" : "translate-y-6 opacity-0"}`}>
              <span className="flex items-baseline gap-1.5 text-[13px]">
                <span className="truncate font-medium text-ink">{sender}</span>
                <span className="shrink-0 text-ink/60">· одоо</span>
              </span>
              <span className="mt-0.5 block text-[15px] leading-snug text-ink"><span className="inline-block">Чамд нэг юм хийлээ.</span> <span className="inline-block">Нээгээд үзээрэй.</span></span>
            </div>
            <span className={`receiving-ring ${step === TOUCH ? "is-on" : ""}`} />

            {/* the photo the words speak of rises in front of the lit palace; where nothing moves it is simply there */}
            <div className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-wall-deep from-20% via-wall-deep/70 via-60% to-transparent px-3 pb-6 pt-10 text-center transition-[transform,opacity] duration-[1100ms] ease-curtain ${still || (step >= PHOTO_UP && !movie) ? "" : "translate-y-8 opacity-0"}`}>
              {!movie && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={PHOTO.src} alt="" width={PHOTO.width} height={PHOTO.height} loading="lazy" decoding="async" className="receiving-photo h-auto w-full" />
              )}
              <span className="mt-3 block font-display text-[1.375rem] leading-tight text-ivory">{PHOTO.words}</span>
            </div>
            <span className={`absolute inset-x-3 top-[68%] text-center font-display text-[1.375rem] leading-tight text-ivory transition-opacity ${inside && step >= OVER ? "opacity-100 duration-[900ms]" : "opacity-0 duration-300"}`}>{PHOTO.words}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={again}
          inert={step < OVER}
          className={`relative mt-3 min-h-11 cursor-pointer px-4 text-[0.9375rem] text-blush link-quiet transition-opacity duration-500 hover:text-ivory lg:absolute lg:top-full ${step >= OVER ? "opacity-100" : "opacity-0"}`}
        >
          Дахин үзэх
        </button>
      </div>
    </section>
  );
}

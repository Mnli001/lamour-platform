import { memo, useEffect, useRef, useState } from "react";
import type { Tier } from "@/lib/schema";
import { EXHIBITS } from "./content";

export function useOnScreen<T extends Element>(threshold = 0.05, initial = false, rootMargin = "0px") {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold, rootMargin });
    io.observe(el);
    return () => io.disconnect();
  }, [threshold, rootMargin]);
  return [ref, visible] as const;
}

/*
 * The window of a version shows a clean still of it, public/hero/world-*.webp, tall on phones (4:5) and wide from 640 px up;
 * the album is always tall. A film moves in the same window: public/videos/world-<tier>-tall.mp4 and -wide.mp4, silent loops
 * recorded from the version itself. The still is the first picture of its film, so nothing jumps when it starts: a new film
 * needs a new still from the same recording, and a higher number for both. A tier without a number here keeps its still.
 */
const FILM_VERSION: Partial<Record<Tier, number>> = { "1d": 1, "2d": 2, "3d": 1 };
const STILL_VERSION = 3;
const WIDE = "(min-width: 640px)";

const stillSrc = (t: Tier, shape: "tall" | "wide") => `/hero/world-${t}-${shape}.webp?v=${STILL_VERSION}`;
const filmSrc = (t: Tier, alwaysTall: boolean) =>
  `/videos/world-${t}-${!alwaysTall && window.matchMedia(WIDE).matches ? "wide" : "tall"}.mp4?v=${FILM_VERSION[t]}`;

/**
 * Safari/WebKit evaluates autoplay eligibility the moment `src` is assigned.
 * React SSR omits the HTML `muted` attribute, which causes Safari to reject initial
 * autoplay and freeze the video until a touch/scroll gesture occurs.
 * Setting `muted` + `playsInline` BEFORE assigning `src` (and only mounting `<video>`
 * on the client) guarantees immediate autoplay on page load without scrolling or tapping.
 */
export function attachAndPlay(v: HTMLVideoElement | null, src: string, rate: number, running: boolean) {
  if (!v) return;
  v.defaultMuted = true;
  v.muted = true;
  v.playsInline = true;
  v.autoplay = true;
  v.loop = true;
  v.defaultPlaybackRate = rate;
  v.playbackRate = rate;
  v.setAttribute("muted", "");
  v.setAttribute("playsinline", "");
  v.setAttribute("webkit-playsinline", "");
  v.setAttribute("autoplay", "");

  if (v.getAttribute("src") !== src) {
    v.setAttribute("src", src);
    try { v.load(); } catch {}
  }

  if (!running) {
    if (!v.paused) v.pause();
    return;
  }

  if (v.paused) {
    const p = v.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
  }
}

/* One trailer plays at a time: the one best on screen after a short stay, or the one under the pointer. */
const DWELL_MS = 350;
const shown = new Map<symbol, { ratio: number; play: (on: boolean) => void }>();
let playing: symbol | null = null;
let pointed: symbol | null = null;
let waiting: ReturnType<typeof setTimeout> | undefined;

function settle() {
  let best = pointed && (shown.get(pointed)?.ratio ?? 0) > 0.3 ? pointed : null;
  if (!best) {
    const most = Math.max(0.55, ...[...shown.values()].map((t) => t.ratio));
    // the one already playing keeps its turn while it is as visible as any other
    if (playing && (shown.get(playing)?.ratio ?? 0) >= most) best = playing;
    else best = [...shown].find(([, t]) => t.ratio >= most)?.[0] ?? null;
  }
  if (best === playing) return;
  if (playing) shown.get(playing)?.play(false);
  playing = best;
  if (best) shown.get(best)?.play(true);
}

function settleSoon() {
  clearTimeout(waiting);
  // one that left the screen stops at once
  if (playing && (shown.get(playing)?.ratio ?? 0) < 0.3) settle();
  waiting = setTimeout(settle, DWELL_MS);
}

/** Data saver, slow networks and reduced motion keep the still picture. */
export function stillsOnly() {
  const net = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return Boolean(net?.saveData || /(^|-)[23]g$/.test(net?.effectiveType ?? "")) || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** A window into a version: it lights up as it comes on screen, and the whole of it leads inside. */
export const WorldWindow = memo(function WorldWindow({ tier, alwaysTall = false, hold = false, onOpen, className = "" }: {
  tier: Tier;
  /** the album is a page of a phone: it keeps its shape on every screen */
  alwaysTall?: boolean;
  hold?: boolean;
  onOpen: (t: Tier) => void;
  className?: string;
}) {
  const box = useRef<HTMLButtonElement>(null);
  const key = useRef(Symbol(tier));
  const [lit, setLit] = useState(false);
  const [mine, setMine] = useState(false);
  const [film, setFilm] = useState("");
  const [moving, setMoving] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const hasFilm = FILM_VERSION[tier] !== undefined;
  const active = hasFilm && mine && !hold;

  useEffect(() => {
    const el = box.current;
    const me = key.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setLit(true);
      return;
    }
    if (hasFilm && !stillsOnly()) shown.set(me, { ratio: 0, play: setMine });
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.intersectionRatio > 0.35) setLit(true);
        const entry = shown.get(me);
        if (!entry) return;
        entry.ratio = e.intersectionRatio;
        settleSoon();
      },
      { threshold: [0, 0.3, 0.36, 0.56, 0.75, 1] },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      shown.delete(me);
      if (playing === me) playing = null;
      if (pointed === me) pointed = null;
    };
  }, [hasFilm]);

  // fetched at its first turn; after that it only stops and goes on, so the picture never falls back to the still
  if (active && !film) setFilm(filmSrc(tier, alwaysTall));

  useEffect(() => {
    if (film) attachAndPlay(video.current, film, 1, active);
  }, [film, active]);

  const point = (on: boolean) => {
    pointed = on ? key.current : pointed === key.current ? null : pointed;
    settleSoon();
  };

  return (
    <button
      ref={box}
      type="button"
      data-lit={lit}
      onClick={() => onOpen(tier)}
      onPointerEnter={(e) => e.pointerType === "mouse" && point(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && point(false)}
      aria-label={`${EXHIBITS[tier].name}: дотор нь орж үзэх`}
      className={`lamp world-window block w-full cursor-pointer ${className}`}
    >
      <picture>
        {!alwaysTall && <source media={WIDE} srcSet={stillSrc(tier, "wide")} />}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={stillSrc(tier, "tall")} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
      </picture>
      {film && (
        <video
          ref={video}
          loop
          muted
          playsInline
          disablePictureInPicture
          onCanPlay={(e) => active && e.currentTarget.paused && attachAndPlay(e.currentTarget, film, 1, true)}
          onPlaying={() => setMoving(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${moving ? "opacity-100" : "opacity-0"}`}
        />
      )}
      <span className="lamp-shade pointer-events-none absolute inset-0" />
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[rgba(10,3,6,0.78)] to-transparent px-5 pb-4 pt-16 text-left text-sm text-ivory sm:px-6 sm:pb-5">
        Дотор нь орж үзэх
      </span>
    </button>
  );
});

import { memo, useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Tier } from "@/lib/schema";
import { DWELL_MS, EXHIBITS, TIERS } from "./content";

export function useOnScreen<T extends Element>(threshold = 0.05, initial = false) {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return [ref, visible] as const;
}

const TRAILER_VERSION: Record<Tier, number> = { "1d": 13, "2d": 13, "3d": 12 };
const TRAILER_RATE: Record<Tier, number> = { "1d": 1, "2d": 0.5, "3d": 1 };

export function videoSrc(t: Tier) {
  return `/videos/trailer-${t}.mp4?v=${TRAILER_VERSION[t]}`;
}

export function posterSrc(t: Tier) {
  return `/videos/poster-${t}.jpg?v=${TRAILER_VERSION[t]}`;
}

/**
 * Safari/WebKit evaluates autoplay eligibility the moment `src` is assigned.
 * React SSR omits the HTML `muted` attribute, which causes Safari to reject initial
 * autoplay and freeze the video until a touch/scroll gesture occurs.
 * Setting `muted` + `playsInline` BEFORE assigning `src` (and only mounting `<video>`
 * on the client) guarantees immediate autoplay on page load without scrolling or tapping.
 */
function attachAndPlay(v: HTMLVideoElement | null, src: string, rate: number, running: boolean) {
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

function activateOnKey(e: KeyboardEvent, fn: () => void) {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    fn();
  }
}

/**
 * Full-bleed cinematic background film for the Luxury Hero.
 * Cycles automatically between 3D -> 2D -> 1D while visible and not paused by an open modal.
 */
export const HeroBackdropVideo = memo(function HeroBackdropVideo({
  tier,
  onTier,
  hold,
}: {
  tier: Tier;
  onTier: (t: Tier) => void;
  hold: boolean;
}) {
  const [stageRef, visible] = useOnScreen<HTMLDivElement>(0.01, true);
  const [mounted, setMounted] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const running = mounted && visible && !hold;
  const src = videoSrc(tier);
  const rate = TRAILER_RATE[tier];

  useEffect(() => {
    setMounted(true);
  }, []);

  const setVideoNode = useCallback(
    (el: HTMLVideoElement | null) => {
      videoRef.current = el;
      if (el) attachAndPlay(el, src, rate, running);
    },
    [src, rate, running],
  );

  useEffect(() => {
    if (!mounted) return;
    const v = videoRef.current;
    if (!v) return;
    attachAndPlay(v, src, rate, running);
    if (!running) return;

    const retry = () => {
      const cur = videoRef.current;
      if (cur && !document.hidden) attachAndPlay(cur, src, rate, true);
    };
    const raf = requestAnimationFrame(retry);
    const timers = [80, 250, 700, 1500].map((ms) => setTimeout(retry, ms));
    const onVis = () => { if (!document.hidden) retry(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pointerdown", retry, { passive: true, once: true });
    window.addEventListener("touchstart", retry, { passive: true, once: true });
    return () => {
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointerdown", retry);
      window.removeEventListener("touchstart", retry);
    };
  }, [mounted, src, rate, running]);

  useEffect(() => {
    if (!running) return;
    const id = setTimeout(() => onTier(TIERS[(TIERS.indexOf(tier) + 1) % TIERS.length]), DWELL_MS);
    return () => clearTimeout(id);
  }, [tier, running, onTier]);

  return (
    <div ref={stageRef} className="absolute inset-0 overflow-hidden pointer-events-none select-none" aria-hidden="true">
      {/* Single opacity wrapper so the poster NEVER bleeds through the playing video */}
      <div className="absolute inset-0 opacity-55">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={posterSrc(tier)}
          alt=""
          className="absolute inset-0 w-full h-full object-cover scale-[1.03]"
        />
        {mounted && (
          <video
            key={tier}
            ref={setVideoNode}
            poster={posterSrc(tier)}
            loop
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
            onLoadedMetadata={(e) => { e.currentTarget.playbackRate = rate; if (running && e.currentTarget.paused) attachAndPlay(e.currentTarget, src, rate, true); }}
            onLoadedData={(e) => { e.currentTarget.playbackRate = rate; if (running && e.currentTarget.paused) attachAndPlay(e.currentTarget, src, rate, true); }}
            onCanPlay={(e) => { e.currentTarget.playbackRate = rate; if (running && e.currentTarget.paused) attachAndPlay(e.currentTarget, src, rate, true); }}
            onPlay={(e) => { e.currentTarget.playbackRate = rate; }}
            className="relative z-10 block w-full h-full object-cover scale-[1.03] bg-wall-deep"
          />
        )}
      </div>
      {/* Velvet burgundy-noir cinematic vignettes preserving L'AMOUR's exact color DNA */}
      <div className="absolute inset-0 z-20 bg-gradient-to-b from-wall-deep/80 via-wall/45 to-wall" />
      <div className="absolute inset-0 z-20 bg-[radial-gradient(68%_60%_at_50%_42%,transparent_0%,rgba(14,5,9,0.72)_100%)]" />
    </div>
  );
});

/** Sleek modern cinema viewport with 1px champagne hairline and subtle play affordance. */
export const FramedTrailer = memo(function FramedTrailer({
  tier,
  hold = false,
  onOpen,
  aspect = "aspect-[16/10]",
}: {
  tier: Tier;
  hold?: boolean;
  onOpen: (t: Tier) => void;
  aspect?: string;
}) {
  const [boxRef, visible] = useOnScreen<HTMLDivElement>(0.05);
  const [mounted, setMounted] = useState(false);
  const video = useRef<HTMLVideoElement | null>(null);
  const running = mounted && visible && !hold;
  const src = videoSrc(tier);
  const rate = TRAILER_RATE[tier];

  useEffect(() => {
    setMounted(true);
  }, []);

  const setVideoNode = useCallback(
    (el: HTMLVideoElement | null) => {
      video.current = el;
      if (el) attachAndPlay(el, src, rate, running);
    },
    [src, rate, running],
  );

  useEffect(() => {
    if (!mounted) return;
    const v = video.current;
    if (!v) return;
    attachAndPlay(v, src, rate, running);
    if (!running) return;

    const retry = () => {
      if (video.current && !document.hidden) attachAndPlay(video.current, src, rate, true);
    };
    const raf = requestAnimationFrame(retry);
    const timers = [120, 450, 1200].map((ms) => setTimeout(retry, ms));
    const onVis = () => { if (!document.hidden) retry(); };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [mounted, src, rate, running]);

  return (
    <div ref={boxRef} className="picture-light">
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpen(tier)}
        onKeyDown={(e) => activateOnKey(e, () => onOpen(tier))}
        aria-label={`${EXHIBITS[tier].name}: дотогш орж үзэх`}
        className={`cinema-frame group relative block w-full text-left cursor-pointer ${aspect}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={posterSrc(tier)}
          alt={EXHIBITS[tier].name}
          loading="lazy"
          className="absolute inset-0 w-full h-full object-cover"
        />
        {mounted && visible && (
          <video
            ref={setVideoNode}
            poster={posterSrc(tier)}
            loop
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
            onLoadedMetadata={(e) => { e.currentTarget.playbackRate = rate; if (running && e.currentTarget.paused) attachAndPlay(e.currentTarget, src, rate, true); }}
            onLoadedData={(e) => { e.currentTarget.playbackRate = rate; if (running && e.currentTarget.paused) attachAndPlay(e.currentTarget, src, rate, true); }}
            onCanPlay={(e) => { e.currentTarget.playbackRate = rate; if (running && e.currentTarget.paused) attachAndPlay(e.currentTarget, src, rate, true); }}
            onPlay={(e) => { e.currentTarget.playbackRate = rate; }}
            className="relative z-10 block w-full h-full object-cover transition-transform duration-700 ease-[var(--ease-curtain)] group-hover:scale-[1.03]"
          />
        )}
        <div className="absolute inset-0 z-20 bg-gradient-to-t from-wall-deep/80 via-transparent to-transparent pointer-events-none" />
        <div className="absolute z-30 inset-x-4 bottom-4 flex items-center justify-between gap-3 pointer-events-none">
          <span className="inline-flex items-center gap-2 rounded-full bg-wall-deep/75 backdrop-blur-md border border-gilt/25 px-3.5 py-1.5 text-xs tracking-wide text-ivory">
            <span className="w-1.5 h-1.5 rounded-full bg-gilt-hi animate-pulse" aria-hidden="true" />
            Шууд турших
          </span>
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-ivory/95 text-ink shadow-lg transition-transform duration-300 group-hover:scale-105">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
              <path d="M3.5 2.3L11.5 7L3.5 11.7V2.3Z" />
            </svg>
          </span>
        </div>
      </div>
    </div>
  );
});

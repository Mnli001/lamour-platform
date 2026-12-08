import { memo, useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Tier } from "@/lib/schema";
import { DWELL_MS, EXHIBITS, TIERS } from "./content";

function useOnScreen<T extends Element>(threshold = 0.1, initial = false) {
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

function videoSrc(t: Tier) {
  return `/videos/trailer-${t}.mp4?v=${TRAILER_VERSION[t]}`;
}

function posterSrc(t: Tier) {
  return `/videos/poster-${t}.jpg?v=${TRAILER_VERSION[t]}`;
}

/**
 * Safari ignores autoPlay before React hydrates because React omits the HTML `muted`
 * attribute in SSR output, and WebKit leaves videos in NETWORK_NO_SOURCE (3) if `src`
 * was ever missing. Enforcing muted/playsInline + calling load() when empty/no-source
 * ensures instant inline playback without requiring a scroll repaint.
 */
function ensureMutedPlay(v: HTMLVideoElement | null) {
  if (!v) return;
  v.defaultMuted = true;
  v.muted = true;
  v.playsInline = true;
  if (!v.hasAttribute("muted")) v.setAttribute("muted", "");
  if (!v.hasAttribute("playsinline")) v.setAttribute("playsinline", "");
  if ((v.networkState === 0 || v.networkState === 3) && v.getAttribute("src")) {
    try { v.load(); } catch {}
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
 * The hero: all three museums take turns on one screen, 1D then 2D then 3D,
 * so a visitor sees what they are buying before reading a word.
 * Uses a single active `<video key={tier}>` (never stacked opacity-0 videos or `<button>`
 * wrappers, both of which stall Safari's CoreAnimation video compositor until scroll).
 */
export const TrailerStage = memo(function TrailerStage({
  tier,
  onTier,
  hold,
  onOpen,
}: {
  tier: Tier;
  onTier: (t: Tier) => void;
  hold: boolean;
  onOpen: (t: Tier) => void;
}) {
  const [stageRef, visible] = useOnScreen<HTMLDivElement>(0.05, true);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const running = visible && !hold;

  const attachVideo = useCallback(
    (el: HTMLVideoElement | null) => {
      videoRef.current = el;
      if (el && running) ensureMutedPlay(el);
    },
    [running],
  );

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (!running) {
      if (!v.paused) v.pause();
      return;
    }
    ensureMutedPlay(v);
    const retry = () => {
      const cur = videoRef.current;
      if (cur && cur.paused && !document.hidden) ensureMutedPlay(cur);
    };
    const timers = [120, 400, 1000, 2000].map((ms) => setTimeout(retry, ms));
    const onVis = () => { if (!document.hidden) retry(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pointerdown", retry, { passive: true, once: true });
    window.addEventListener("touchstart", retry, { passive: true, once: true });
    return () => {
      timers.forEach(clearTimeout);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointerdown", retry);
      window.removeEventListener("touchstart", retry);
    };
  }, [tier, running]);

  useEffect(() => {
    if (!running) return;
    const id = setTimeout(() => onTier(TIERS[(TIERS.indexOf(tier) + 1) % TIERS.length]), DWELL_MS);
    return () => clearTimeout(id);
  }, [tier, running, onTier]);

  return (
    <div ref={stageRef} className="picture-light">
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpen(tier)}
        onKeyDown={(e) => activateOnKey(e, () => onOpen(tier))}
        aria-label={`${EXHIBITS[tier].name}: жишээ музейд орох`}
        className="frame group relative block w-full text-left cursor-pointer"
      >
        <div className="canvas block aspect-[16/10]">
          {/* Underlying poster prevents any dark flash while switching tiers */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={posterSrc(tier)}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <video
            key={tier}
            ref={attachVideo}
            src={videoSrc(tier)}
            poster={posterSrc(tier)}
            autoPlay={running}
            loop
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
            onLoadedMetadata={(e) => {
              if (running && e.currentTarget.paused) ensureMutedPlay(e.currentTarget);
            }}
            onLoadedData={(e) => {
              if (running && e.currentTarget.paused) ensureMutedPlay(e.currentTarget);
            }}
            onCanPlay={(e) => {
              if (running && e.currentTarget.paused) ensureMutedPlay(e.currentTarget);
            }}
            onCanPlayThrough={(e) => {
              if (running && e.currentTarget.paused) ensureMutedPlay(e.currentTarget);
            }}
            style={{ transform: "translateZ(0)" }}
            className="relative z-10 block w-full h-full object-cover"
          />
          <span className="absolute z-20 inset-x-0 bottom-0 flex items-end justify-between gap-3 p-3 sm:p-4 bg-gradient-to-t from-black/80 to-transparent pointer-events-none">
            <span>
              <span className="block font-display text-xl sm:text-2xl text-ivory leading-tight">{EXHIBITS[tier].name}</span>
              <span className="block text-xs sm:text-sm text-blush">{EXHIBITS[tier].kind}</span>
            </span>
            <span className="btn btn-gilt px-3.5 py-2 text-xs sm:text-sm shrink-0">Орж үзэх</span>
          </span>
        </div>
      </div>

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
});

/** A trailer hung in a gilt frame. Mounts its `<video>` only when visible so Safari never hits decoder limits. */
export const FramedTrailer = memo(function FramedTrailer({ tier, hold = false, onOpen }: { tier: Tier; hold?: boolean; onOpen: (t: Tier) => void }) {
  const [boxRef, visible] = useOnScreen<HTMLDivElement>(0.1);
  const video = useRef<HTMLVideoElement | null>(null);
  const running = visible && !hold;

  const attachVideo = useCallback(
    (el: HTMLVideoElement | null) => {
      video.current = el;
      if (el && running) ensureMutedPlay(el);
    },
    [running],
  );

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (!running) {
      if (!v.paused) v.pause();
      return;
    }
    ensureMutedPlay(v);
    const retry = () => {
      if (video.current && video.current.paused && !document.hidden) ensureMutedPlay(video.current);
    };
    const timers = [150, 600, 1400].map((ms) => setTimeout(retry, ms));
    const onVis = () => { if (!document.hidden) retry(); };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      timers.forEach(clearTimeout);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [running]);

  return (
    <div ref={boxRef} className="picture-light">
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpen(tier)}
        onKeyDown={(e) => activateOnKey(e, () => onOpen(tier))}
        aria-label={`${EXHIBITS[tier].name}: дотогш орж үзэх`}
        className="frame group relative block w-full text-left cursor-pointer"
      >
        <div className="canvas block aspect-[16/10]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={posterSrc(tier)}
            alt={EXHIBITS[tier].name}
            loading="lazy"
            className="absolute inset-0 w-full h-full object-cover"
          />
          {visible && (
            <video
              ref={attachVideo}
              src={videoSrc(tier)}
              poster={posterSrc(tier)}
              autoPlay={running}
              loop
              muted
              playsInline
              preload="auto"
              disablePictureInPicture
              onLoadedMetadata={(e) => {
                if (running && e.currentTarget.paused) ensureMutedPlay(e.currentTarget);
              }}
              onLoadedData={(e) => {
                if (running && e.currentTarget.paused) ensureMutedPlay(e.currentTarget);
              }}
              onCanPlay={(e) => {
                if (running && e.currentTarget.paused) ensureMutedPlay(e.currentTarget);
              }}
              style={{ transform: "translateZ(0)" }}
              className="relative z-10 block w-full h-full object-cover transition-transform duration-500 ease-[var(--ease-curtain)] group-hover:scale-[1.025]"
            />
          )}
          <span className="absolute z-20 left-3 bottom-3 btn btn-gilt px-3.5 py-2 text-xs opacity-0 translate-y-1 transition duration-200 group-hover:opacity-100 group-hover:translate-y-0 group-focus-visible:opacity-100 group-focus-visible:translate-y-0 pointer-events-none">
            Орж үзэх
          </span>
        </div>
      </div>
    </div>
  );
});

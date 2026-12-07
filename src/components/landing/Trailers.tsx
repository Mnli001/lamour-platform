import { memo, useEffect, useRef, useState } from "react";
import type { Tier } from "@/lib/schema";
import { DWELL_MS, EXHIBITS, TIERS } from "./content";

function useOnScreen<T extends Element>(threshold = 0.15, initial = false) {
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
 * Safari ignores autoPlay before React hydrates because React omits the HTML `muted`
 * attribute in SSR output. Explicitly enforcing both DOM properties and HTML attributes
 * right before `play()` ensures instant muted inline playback without requiring scroll.
 */
function ensureMutedPlay(v: HTMLVideoElement | null) {
  if (!v) return;
  v.defaultMuted = true;
  v.muted = true;
  v.playsInline = true;
  if (!v.hasAttribute("muted")) v.setAttribute("muted", "");
  if (!v.hasAttribute("playsinline")) v.setAttribute("playsinline", "");
  if (v.networkState === 0 && v.getAttribute("src")) {
    try { v.load(); } catch {}
  }
  if (v.paused) {
    const p = v.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
  }
}

/**
 * The hero: all three museums take turns on one screen, 1D then 2D then 3D,
 * so a visitor sees what they are buying before reading a word.
 * Memoised: typing names in the hero form does not touch the videos.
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
  const [stageRef, visible] = useOnScreen<HTMLDivElement>(0.1, true); // top of the page: play at once, don't wait for the observer
  const videos = useRef<Record<Tier, HTMLVideoElement | null>>({ "1d": null, "2d": null, "3d": null });
  // The initial tier starts loaded from SSR so Safari/browsers stream it immediately without waiting for hydration.
  const [loaded, setLoaded] = useState<Record<Tier, boolean>>(() => ({
    "1d": tier === "1d",
    "2d": tier === "2d",
    "3d": tier === "3d",
  }));
  const running = visible && !hold;

  useEffect(() => {
    setLoaded((l) => (l[tier] ? l : { ...l, [tier]: true }));
  }, [tier]);

  useEffect(() => {
    for (const t of TIERS) {
      const v = videos.current[t];
      if (!v) continue;
      if (t === tier && running) {
        if (v.paused && v.readyState > 0 && v.currentTime > 0.05) {
          try { v.currentTime = 0; } catch {}
        }
        ensureMutedPlay(v);
      } else if (!v.paused) {
        v.pause();
      }
    }

    if (!running) return;
    const retry = () => {
      const active = videos.current[tier];
      if (active && active.paused && !document.hidden) ensureMutedPlay(active);
    };
    const timers = [150, 500, 1200].map((ms) => setTimeout(retry, ms));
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
        onClick={() => onOpen(tier)}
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
              src={loaded[t] ? `/videos/trailer-${t}.mp4?v=${t === "3d" ? 12 : 11}` : undefined}
              poster={`/videos/poster-${t}.jpg?v=${t === "3d" ? 12 : 11}`}
              autoPlay={t === tier && running}
              loop
              muted
              playsInline
              preload={t === tier && running ? "auto" : "none"}
              onLoadedMetadata={(e) => {
                if (t === tier && running && e.currentTarget.paused) ensureMutedPlay(e.currentTarget);
              }}
              onLoadedData={(e) => {
                if (t === tier && running && e.currentTarget.paused) ensureMutedPlay(e.currentTarget);
              }}
              onCanPlay={(e) => {
                if (t === tier && running && e.currentTarget.paused) ensureMutedPlay(e.currentTarget);
              }}
              aria-hidden={t !== tier}
              className={`stage-film absolute inset-0 w-full h-full object-cover ${t === tier ? "opacity-100" : "opacity-0"}`}
            />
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
});

/** A trailer hung in a gilt frame. Plays while on screen. */
export const FramedTrailer = memo(function FramedTrailer({ tier, hold = false, onOpen }: { tier: Tier; hold?: boolean; onOpen: (t: Tier) => void }) {
  const [boxRef, visible] = useOnScreen<HTMLDivElement>(0.15);
  const video = useRef<HTMLVideoElement>(null);
  const running = visible && !hold;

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
    const timers = [200, 800].map((ms) => setTimeout(retry, ms));
    const onVis = () => { if (!document.hidden) retry(); };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      timers.forEach(clearTimeout);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [running]);

  return (
    <div ref={boxRef} className="picture-light">
      <button
        type="button"
        onClick={() => onOpen(tier)}
        aria-label={`${EXHIBITS[tier].name}: дотогш орж үзэх`}
        className="frame group relative block w-full text-left cursor-pointer"
      >
        <span className="canvas block aspect-[16/10]">
          <video
            ref={video}
            src={`/videos/trailer-${tier}.mp4?v=${tier === "3d" ? 12 : 11}`}
            poster={`/videos/poster-${tier}.jpg?v=${tier === "3d" ? 12 : 11}`}
            autoPlay={running}
            loop
            muted
            playsInline
            preload={visible ? "auto" : "metadata"}
            onLoadedMetadata={(e) => {
              if (running && e.currentTarget.paused) ensureMutedPlay(e.currentTarget);
            }}
            onLoadedData={(e) => {
              if (running && e.currentTarget.paused) ensureMutedPlay(e.currentTarget);
            }}
            onCanPlay={(e) => {
              if (running && e.currentTarget.paused) ensureMutedPlay(e.currentTarget);
            }}
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 ease-[var(--ease-curtain)] group-hover:scale-[1.025]"
          />
          <span className="absolute left-3 bottom-3 btn btn-gilt px-3.5 py-2 text-xs opacity-0 translate-y-1 transition duration-200 group-hover:opacity-100 group-hover:translate-y-0 group-focus-visible:opacity-100 group-focus-visible:translate-y-0">
            Дотогш орж үзэх
          </span>
        </span>
      </button>
    </div>
  );
});

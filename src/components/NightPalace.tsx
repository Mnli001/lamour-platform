"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Tier } from "@/lib/schema";
import { createStarNames } from "@/lib/star-names.mjs";

/* The palace is the real 3D scene, rendered asleep and with its lights on: wide for desktop, tall for phones. */
export const PLATE = "/hero/live-3d";
export const PLATE_V = 1;
/** Every version has a night of its own: an album by candlelight, a tree in blossom, a palace in the snow. Friends have golden flowers beside the album. */
export const worldPlate = (tier: Tier) => `/hero/live-${tier}`;
const PALS_ALBUM = "/hero/album";
export const TALL = "(max-aspect-ratio: 4/5)";

export function Plate({ kind, className, lazy = false, plate = PLATE }: { kind: "dark" | "lit"; className: string; lazy?: boolean; plate?: string }) {
  const own = `${kind}${plate === PALS_ALBUM ? "-pals" : ""}.webp?v=${PLATE_V}`;
  return (
    <picture>
      <source media={TALL} srcSet={`${plate}-tall-${own}`} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`${plate}-wide-${own}`}
        alt=""
        loading={lazy ? "lazy" : undefined}
        fetchPriority={kind === "dark" && !lazy ? "high" : "auto"}
        className={className}
      />
    </picture>
  );
}

/** The palace at night. `glow` 0 is dark, 1 is every light on; a change spreads out from the door. */
export function NightPalace({ glow, lazy = false, position = "object-[50%_30%]", plate }: { glow: number; lazy?: boolean; position?: string; plate?: string }) {
  const cover = `absolute inset-0 w-full h-full object-cover ${position}`;
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none select-none" aria-hidden="true">
      <Plate kind="dark" plate={plate} lazy={lazy} className={cover} />
      <div className="night-lit absolute inset-0" style={{ "--glow": glow } as CSSProperties}>
        <Plate kind="lit" plate={plate} lazy={lazy} className={cover} />
      </div>
    </div>
  );
}

/** The night of the chosen version. Another choice comes in over the one before, still dark, and then lights up. */
export function WorldNight({ tier, glow, position, pals = false }: { tier: Tier; glow: number; position?: string; pals?: boolean }) {
  const plate = pals && tier === "1d" ? PALS_ALBUM : worldPlate(tier);
  const [stack, setStack] = useState([{ tier, plate, id: 0 }]);
  const top = stack[stack.length - 1];
  if (top.plate !== plate) setStack([...stack.slice(-2), { tier, plate, id: top.id + 1 }]);
  return stack.map((w) => (
    <div
      key={w.id}
      data-world={w.tier}
      className={`absolute inset-0 ${w.id ? "world-in" : ""}`}
      onAnimationEnd={(e) => e.animationName === "worldIn" && setStack((s) => s.filter((x) => x.id >= w.id))}
    >
      <NightPalace glow={glow} plate={w.plate} position={position} />
    </div>
  ));
}

/**
 * One line written in stars over the night behind it. Works only while it is on screen.
 * `salute` is what follows when the line is written: two small hearts, one large one, or nothing.
 */
export function SkyNames({ label, active = true, centerY = 0.5, maxSize, pairSize, salute = "two", star = false, className = "" }: {
  label: string;
  active?: boolean;
  centerY?: number;
  maxSize?: number;
  /** the largest letters when two names are written; read anew at every writing, so the stars never start over */
  pairSize?: number;
  salute?: "two" | "one" | "none";
  /** two friends: stars go up instead of hearts */
  star?: boolean;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sky = useRef<ReturnType<typeof createStarNames> | null>(null);
  const [ready, setReady] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const running = active && onScreen;
  const hearts = useRef(salute);
  hearts.current = salute;
  const friends = useRef(star);
  friends.current = star;
  const largest = useRef<number | undefined>(undefined);
  largest.current = pairSize && label.includes(" & ") ? pairSize : maxSize;

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let alive = true;
    const font = getComputedStyle(el).fontFamily;
    const loaded = document.fonts?.load ? document.fonts.load(`600 80px ${font}`, "Бат & Сараа") : Promise.resolve();
    Promise.race([loaded, new Promise((r) => setTimeout(r, 1500))])
      .catch(() => {})
      .then(() => {
        if (!alive) return;
        sky.current = createStarNames(el, {
          font,
          star: () => friends.current,
          centerY,
          get maxSize() { return largest.current ?? Math.min(130, el.clientWidth * 0.17); },
          onFormed: () => {
            const s = el.clientWidth < 640 ? 0.6 : 1;
            if (hearts.current === "one") sky.current?.launch(0.5, centerY * 0.86, { delay: 0.5, scale: s * 1.7 });
            if (hearts.current !== "two") return;
            sky.current?.launch(0.2, centerY, { delay: 0.1, scale: s });
            sky.current?.launch(0.8, centerY * 0.9, { delay: 0.4, scale: s });
          },
        });
        setReady(true);
      });
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { threshold: 0.15 });
    io.observe(el);
    return () => {
      alive = false;
      io.disconnect();
      sky.current?.destroy();
      sky.current = null;
      setReady(false);
    };
  }, [centerY, maxSize]);

  useEffect(() => {
    if (!ready) return;
    if (running) sky.current?.resume();
    else sky.current?.pause();
  }, [ready, running]);

  const written = useRef<string | null>(null);
  useEffect(() => {
    if (!ready) written.current = null;
    if (!ready || !running || written.current === label) return;
    const id = setTimeout(() => {
      written.current = label;
      sky.current?.write(label);
    }, 260);
    return () => clearTimeout(id);
  }, [ready, running, label]);

  return <canvas ref={canvas} aria-hidden="true" className={`pointer-events-none font-display ${className}`} />;
}

/**
 * The palace still dark, over a museum that is loading; the museum then turns its own lights on.
 * It never says the names: the stars write them for the first time inside.
 */
export function NightCurtain({ line = "", lifted, plate }: { line?: string; lifted: boolean; plate?: string }) {
  return (
    <div
      aria-hidden={lifted}
      className={`absolute inset-0 z-20 overflow-hidden bg-night transition-opacity duration-1000 ${lifted ? "pointer-events-none opacity-0 delay-300" : "opacity-100"}`}
    >
      <NightPalace glow={0} plate={plate} />
      <div className="night-dusk absolute inset-0" />
      {/* its words go first, so they never lie over the museum's own */}
      <div className={`absolute inset-x-0 bottom-[14%] flex flex-col items-center gap-5 px-8 text-center transition-opacity duration-300 ${lifted ? "opacity-0" : ""}`}>
        {line && (
          <p className="rise-in max-w-sm font-display text-[1.75rem] leading-tight text-balance text-ivory [overflow-wrap:anywhere] [text-shadow:0_2px_24px_rgba(10,3,6,0.9)] sm:text-4xl">{line}</p>
        )}
        <span className="night-breath h-1.5 w-1.5 rounded-full bg-gilt-hi" aria-hidden="true" />
        <span role="status" className="sr-only">{lifted ? "" : "Нээгдэж байна…"}</span>
      </div>
    </div>
  );
}

/** A page that has only one thing to say: the palace at night, a sentence, and the way on as children.
 * `plain` draws the night without a single picture, for a page that is shown when nothing may load any more. */
export function NightMessage({ title, text, glow = 0.35, plain = false, children }: { title: string; text: ReactNode; glow?: number; plain?: boolean; children?: ReactNode }) {
  return (
    <main className={`relative isolate flex min-h-[100dvh] flex-col overflow-hidden text-ivory ${plain ? "night-plain" : "bg-night"}`}>
      {!plain && (
        <>
          <NightPalace glow={glow} />
          <div className="night-dusk absolute inset-0" aria-hidden="true" />
        </>
      )}
      <div className="relative isolate mx-auto mt-auto w-full max-w-lg px-6 pb-14 pt-24 text-center sm:pb-20">
        {/* the lit windows behind the words are held back, however tall the words are; `isolate` above keeps this over the palace, not behind it */}
        {!plain && <div aria-hidden="true" className="absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 bg-gradient-to-b from-transparent via-[rgba(10,3,6,0.7)] via-40% to-[rgba(10,3,6,0.85)]" />}
        <h1 className="font-display text-[2.125rem] font-medium leading-[1.1] text-balance text-ivory [text-shadow:0_2px_30px_rgba(10,3,6,0.9)] sm:text-[2.75rem]">{title}</h1>
        <p className="mt-3 text-[1.0625rem] leading-relaxed text-balance text-blush">{text}</p>
        {children && <div className="mt-7 flex flex-col items-center gap-2">{children}</div>}
      </div>
    </main>
  );
}

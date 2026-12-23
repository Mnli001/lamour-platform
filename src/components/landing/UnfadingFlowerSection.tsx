"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import type { Tier } from "@/lib/schema";
import type { createLightFlower, FlowerKind } from "@/lib/light-flower.mjs";
import { NightPalace } from "../NightPalace";

type Flower = NonNullable<ReturnType<typeof createLightFlower>>;

const FLOWERS: { kind: FlowerKind; name: string }[] = [
  { kind: "rose", name: "Сарнай" },
  { kind: "peony", name: "Цээнэ" },
  { kind: "tulip", name: "Алтанзул" },
];

/** A finished picture instead of a film: less motion or less data was asked for. */
const stillOnly = () => {
  const net = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(net?.saveData) || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
};

/** Where the bouquet stands: above the words on a phone, to the right of them on a wide screen. */
const frame = (w: number, h: number) =>
  w < 1024
    ? { x: w / 2, y: h * 0.49, unit: Math.min(w / 4.7, h / 5.85) }
    : { x: w / 2 + Math.min(w, 1280) * 0.235, y: h * 0.48, unit: Math.min(w * 0.105, h / 6) };

/** The opening of a 2D gift, played small: a dim bud until it is well in view, then the same bouquet the recipient sees first. */
export default function UnfadingFlowerSection({ openDemo, demoOpen = false }: { openDemo: (tier: Tier) => void; demoOpen?: boolean }) {
  const section = useRef<HTMLElement>(null);
  const [onScreen, setOnScreen] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const flower = useRef<Flower | null>(null);
  const again = useRef(0);
  const [kind, setKind] = useState<FlowerKind>("rose");
  const latest = useRef(kind);
  const [seen, setSeen] = useState(false);
  const [open, setOpen] = useState(false);
  const opened = useRef(false);
  const played = useRef(false);
  const [flat, setFlat] = useState(false);
  const [lit, setLit] = useState(false);
  const running = onScreen && !demoOpen;
  const drawing = useRef(running);

  // Drawn from a fifth of the section on; opens once when nearly half of it, or the whole of a low screen, is in view.
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setOnScreen(true);
      setSeen(true);
      setOpen(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        const drawn = entry.intersectionRatio >= 0.2;
        setOnScreen(drawn);
        if (drawn) setSeen(true);
        if (entry.intersectionRatio >= 0.45 || (entry.rootBounds && entry.intersectionRect.height >= entry.rootBounds.height * 0.9)) setOpen(true);
      },
      { threshold: [0, 0.2, 0.3, 0.45, 0.6] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // The flower is only fetched when its section comes into view, and gets a fresh canvas each time it is planted.
  useEffect(() => {
    const box = stage.current;
    if (!seen || !box) return;
    if (stillOnly()) {
      setFlat(true);
      return;
    }
    let alive = true;
    const canvas = document.createElement("canvas");
    canvas.className = "absolute inset-0 h-full w-full";
    box.appendChild(canvas);
    import("@/lib/light-flower.mjs")
      .then(({ createLightFlower }) => {
        if (!alive) return;
        flower.current = createLightFlower(canvas, { frame, maxDpr: window.innerWidth < 1024 ? 1.5 : 2, onFail: () => setFlat(true) });
        if (flower.current && opened.current) flower.current.show(latest.current);
        else if (flower.current) flower.current.bud(latest.current);
        else setFlat(true);
        if (!drawing.current) flower.current?.pause(); // scrolled past while it was being fetched
      })
      .catch(() => alive && setFlat(true));
    return () => {
      alive = false;
      clearTimeout(again.current);
      flower.current?.destroy();
      flower.current = null;
      canvas.remove();
    };
  }, [seen]);

  useEffect(() => {
    drawing.current = running;
    if (running) flower.current?.resume();
    else flower.current?.pause();
  }, [running]);

  useEffect(() => {
    if (!open || demoOpen) return;
    opened.current = true;
    flower.current?.unfold();
  }, [open, demoOpen]);

  const pick = (next: FlowerKind) => {
    clearTimeout(again.current);
    latest.current = next;
    opened.current = played.current = true;
    setOpen(true);
    setKind(next);
    flower.current?.show(next, lit);
    setLit(false);
  };

  /** Petals fly up as gold sparks and the tree behind it blossoms, then the bouquet grows again. */
  const release = useCallback(() => {
    if (!flower.current || !opened.current || lit) return;
    played.current = true;
    flower.current.burst();
    setLit(true);
    again.current = window.setTimeout(() => {
      flower.current?.show(latest.current, true);
      setLit(false);
    }, 3600);
  }, [lit]);

  // Once, by itself, it shows what a touch does in the gift. After that it is up to the visitor.
  useEffect(() => {
    if (!open || !running || played.current) return;
    const wait = window.setTimeout(release, 6500);
    return () => clearTimeout(wait);
  }, [open, running, release]);

  return (
    <section
      ref={section}
      id="unfading-flower"
      aria-labelledby="unfading-flower-title"
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse") return;
        const r = e.currentTarget.getBoundingClientRect();
        flower.current?.lean(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
      }}
      onPointerLeave={() => flower.current?.lean(0, 0)}
      className="wall relative isolate overflow-hidden"
    >
      <div
        onClick={release}
        className="cursor-pointer absolute right-0 top-0 h-[31rem] w-full sm:h-[38rem] lg:h-full lg:w-3/5 lg:[mask-image:linear-gradient(to_right,transparent,#000_36%)]"
      >
        <div className="absolute inset-0 [mask-image:linear-gradient(to_bottom,transparent,#000_20%,#000_70%,transparent)]">
          <NightPalace glow={lit ? 1 : 0} lazy plate="/hero/live-2d" position="object-[50%_62%]" />
          <div className={`absolute inset-0 bg-wall-deep/45 transition-opacity duration-1000 ${lit ? "opacity-0" : ""}`} />
        </div>
      </div>

      <div ref={stage} aria-hidden="true" className={`pointer-events-none absolute inset-x-0 top-0 h-[31rem] sm:h-[38rem] lg:h-full transition-opacity duration-1000 ${open || flat ? "" : "opacity-45"} [mask-image:linear-gradient(to_bottom,#000_calc(100%-1.5rem),transparent)]`}>
        {flat && (
          <Image
            src={`/hero/flower-${kind}.webp`}
            alt=""
            width={720}
            height={860}
            unoptimized
            className="absolute left-1/2 top-1/2 h-[92%] w-auto max-w-none -translate-x-1/2 -translate-y-1/2 lg:left-[73.5%]"
          />
        )}
      </div>

      <div className="pointer-events-none relative z-10 mx-auto grid max-w-7xl px-5 sm:px-8 pt-[30rem] pb-20 sm:pt-[37rem] lg:min-h-[44rem] lg:grid-cols-12 lg:items-center lg:py-28">
        <div className="pointer-events-auto mx-auto w-full max-w-lg text-center lg:col-span-6 lg:mx-0 lg:text-left">
          <h2 id="unfading-flower-title" className="scene-title [text-shadow:0_2px_24px_rgba(10,3,6,0.85)]">
            Гандахгүй <span className="italic text-gilt-grad pr-1 [text-shadow:none]">гэрэлт баглаа</span>
          </h2>
          <p className="scene-text mt-4">2D музейн үүдэнд хайртыг чинь угтана.</p>

          <div role="group" aria-label="Цэцгээ солих" className="mt-5 flex justify-center gap-1 lg:-ml-4 lg:justify-start">
            {FLOWERS.map((f) => (
              <button
                key={f.kind}
                type="button"
                aria-pressed={f.kind === kind}
                onClick={() => pick(f.kind)}
                className={`relative min-h-11 px-4 text-base transition-colors cursor-pointer after:absolute after:inset-x-4 after:bottom-1.5 after:h-px after:bg-gilt-hi after:transition-opacity ${
                  f.kind === kind ? "text-gilt-hi after:opacity-100" : "text-blush/75 hover:text-ivory after:opacity-0"
                }`}
              >
                {f.name}
              </button>
            ))}
          </div>
          <div className="mt-6">
            <button type="button" onClick={() => openDemo("2d")} className="btn btn-line min-h-12 px-7 text-base">
              Музейд нь үзэх
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

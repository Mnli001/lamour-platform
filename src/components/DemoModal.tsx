"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Tier } from "../lib/schema";
import LamourLogo from "./LamourLogo";

const TIER_LABELS: Record<Tier, { label: string; price: string }> = {
  "1d": { label: "1D Цомог", price: "4,900₮" },
  "2d": { label: "2D Музей", price: "9,900₮" },
  "3d": { label: "3D Ордон", price: "14,900₮" },
};

export default function DemoModal({ tier, onClose }: { tier: Tier; onClose: () => void }) {
  const [activeTier, setActiveTier] = useState<Tier>(tier);
  const box = useRef<HTMLDialogElement>(null);
  const src = `/templates/${activeTier}.html?demo=1`;

  useEffect(() => {
    setActiveTier(tier);
  }, [tier]);

  useEffect(() => {
    const dialog = box.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  async function fullscreen() {
    const dialog = box.current;
    if (!dialog?.requestFullscreen) {
      window.open(src, "_blank", "noopener");
      return;
    }
    try {
      await dialog.requestFullscreen();
    } catch {
      location.assign(src);
    }
  }

  return (
    <dialog
      ref={box}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === box.current) onClose();
      }}
      aria-label="Музейн интерактив жишээ"
      className="museum-dialog"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-3 border-b border-[#e4c08b]/20 bg-[#1a0d15]">
        <div className="flex items-center gap-4">
          <LamourLogo size="sm" />
          <span className="hidden sm:inline-block h-3.5 w-px bg-[#e4c08b]/25" aria-hidden="true" />
          <nav className="flex items-center gap-1.5" aria-label="Загвар сонгох">
            {(["1d", "2d", "3d"] as Tier[]).map((t) => {
              const active = activeTier === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setActiveTier(t)}
                  className={`px-3.5 py-1 text-xs transition-colors cursor-pointer rounded-full ${
                    active
                      ? "bg-[#e4c08b] text-[#190c13] font-semibold"
                      : "text-[#baa69f] hover:text-[#fbf4ec]"
                  }`}
                >
                  {TIER_LABELS[t].label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <Link
            href={`/create?tier=${activeTier}`}
            className="btn-couture-gold px-4 py-1.5 text-xs font-semibold rounded-full"
          >
            Энэ загвараар бүтээх ({TIER_LABELS[activeTier].price})
          </Link>
          <button
            type="button"
            onClick={fullscreen}
            className="px-3.5 py-1.5 text-xs text-[#f4dcb3] border border-[#e4c08b]/35 hover:border-[#e4c08b]/75 transition-colors cursor-pointer rounded-full"
          >
            Бүтэн дэлгэц
          </button>
          <button
            type="button"
            autoFocus
            onClick={onClose}
            aria-label="Жишээг хаах"
            className="w-8 h-8 flex items-center justify-center text-[#baa69f] hover:text-[#fbf4ec] border border-white/10 hover:border-[#e4c08b]/40 transition-colors cursor-pointer rounded-full"
          >
            <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path d="M2 2L12 12M12 2L2 12" stroke="currentColor" strokeWidth="1.25" />
            </svg>
          </button>
        </div>
      </header>
      <iframe
        key={activeTier}
        title="Музейгээр аялах"
        src={src}
        allow="autoplay; fullscreen"
      />
    </dialog>
  );
}

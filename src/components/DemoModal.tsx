"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Tier } from "../lib/schema";
import LamourLogo from "./LamourLogo";

const TIER_LABELS: Record<Tier, { label: string }> = {
  "1d": { label: "1D Цомог" },
  "2d": { label: "2D Музей" },
  "3d": { label: "3D Ордон" },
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
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-3 border-b border-[#d9b872]/20 bg-[#2a0e14]">
        <div className="flex items-center gap-4">
          <LamourLogo size="sm" />
          <span className="hidden sm:inline-block h-3.5 w-px bg-[#d9b872]/25" aria-hidden="true" />
          <nav className="flex items-center gap-1.5" aria-label="Загвар сонгох">
            {(["1d", "2d", "3d"] as Tier[]).map((t) => {
              const active = activeTier === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setActiveTier(t)}
                  className={`px-3.5 py-1 text-xs transition-colors cursor-pointer ${
                    active
                      ? "bg-[#d9b872] text-[#2a0e14] font-semibold"
                      : "text-[#b39a93] hover:text-[#f4ede1]"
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
            className="btn-couture-gold px-4 py-1.5 text-xs font-semibold"
          >
            Энэ загвараар бүтээх
          </Link>
          <button
            type="button"
            onClick={fullscreen}
            className="px-3.5 py-1.5 text-xs text-[#ead49b] border border-[#d9b872]/35 hover:border-[#d9b872]/75 transition-colors cursor-pointer"
          >
            Бүтэн дэлгэцээр
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Жишээг хаах"
            className="w-8 h-8 flex items-center justify-center text-[#b39a93] hover:text-[#f4ede1] border border-white/10 hover:border-[#d9b872]/40 transition-colors cursor-pointer rounded-full"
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
        onLoad={(e) => {
          try { e.currentTarget.contentWindow?.focus(); } catch {}
        }}
      />
    </dialog>
  );
}

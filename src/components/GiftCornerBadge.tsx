"use client";

import { useState } from "react";

export default function GiftCornerBadge({ slug, daysLeft }: { slug: string; daysLeft: number }) {
  const [hidden, setHidden] = useState(false);

  return (
    <div className="fixed bottom-2 right-2 sm:bottom-3 sm:right-3 z-40 pointer-events-auto flex flex-col items-end gap-1.5 max-w-[85vw]">
      {daysLeft <= 5 && (
        <a
          href={`/renew/${slug}`}
          className="px-3 py-1 rounded-full bg-gilt text-ink text-[11px] font-semibold hover:bg-gilt-hi transition-colors shadow-lg whitespace-nowrap"
        >
          {daysLeft <= 1 ? "Маргааш хаагдана" : `${daysLeft} хоног үлдлээ`} · Сунгах
        </a>
      )}
      {!hidden && (
        <div className="flex items-center gap-1 rounded-full bg-night/78 backdrop-blur-md border border-gilt/40 shadow-lg pl-2.5 pr-1 py-0.5 sm:pl-3.5 sm:pr-1.5 sm:py-1">
          <a
            href="/?ref=gift"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[10.5px] sm:text-xs text-gilt-hi hover:text-ivory transition-colors whitespace-nowrap"
          >
            <span className="sm:hidden">L&apos;AMOUR · Хийх →</span>
            <span className="hidden sm:inline">L&apos;AMOUR-аар бүтээв · Өөрийнхийгөө хийх →</span>
          </a>
          <button
            type="button"
            onClick={() => setHidden(true)}
            aria-label="Нуух"
            className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] text-blush/80 hover:text-ivory hover:bg-white/10 transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}

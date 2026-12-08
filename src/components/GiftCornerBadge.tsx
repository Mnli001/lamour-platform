"use client";

import { useState } from "react";

export default function GiftCornerBadge({ slug, daysLeft }: { slug: string; daysLeft: number }) {
  const [hidden, setHidden] = useState(false);

  return (
    <div className="fixed top-2.5 left-1/2 -translate-x-1/2 sm:top-auto sm:bottom-4 sm:left-4 sm:translate-x-0 z-50 pointer-events-auto flex flex-col items-center sm:items-start gap-1.5 max-w-[92vw]">
      {daysLeft <= 5 && (
        <a
          href={`/renew/${slug}`}
          className="px-3.5 py-1.5 rounded-full bg-gilt text-ink text-xs font-semibold hover:bg-gilt-hi transition-colors shadow-lg whitespace-nowrap"
        >
          {daysLeft <= 1 ? "Музей маргааш хаагдана" : `Музей ${daysLeft} хоногийн дараа хаагдана`} · Сунгах
        </a>
      )}
      {!hidden && (
        <div className="flex items-center gap-1 rounded-full bg-night/85 backdrop-blur-md border border-gilt/45 shadow-lg pl-3.5 pr-1.5 py-1">
          <a
            href="/?ref=gift"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] sm:text-xs text-gilt-hi hover:text-ivory transition-colors whitespace-nowrap"
          >
            L&apos;AMOUR-аар бүтээв · Өөрийнхийгөө хийх →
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

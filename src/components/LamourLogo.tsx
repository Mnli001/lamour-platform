"use client";

import { useId } from "react";

interface LamourLogoProps {
  size?: "sm" | "md" | "lg";
  withSubtitle?: boolean;
  hideSubtitleOnMobile?: boolean;
  tone?: "gold" | "ink";
  className?: string;
}

export function LamourCrest({
  tone = "gold",
  className = "w-9 h-9",
}: {
  tone?: "gold" | "ink";
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const gradId = `lamour-monogram-${uid}`;
  const isInk = tone === "ink";

  return (
    <svg viewBox="0 0 80 82" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={isInk ? "#6f4428" : "#c48e52"} />
          <stop offset="50%" stopColor={isInk ? "#9c6742" : "#f9e6c4"} />
          <stop offset="100%" stopColor={isInk ? "#5c341d" : "#d2a56a"} />
        </linearGradient>
      </defs>

      {/* Minimalist Museum Arch */}
      <path
        d="M12 76V34C12 18.5 24.5 6 40 6C55.5 6 68 18.5 68 34V76H12Z"
        stroke={`url(#${gradId})`}
        strokeWidth="1.6"
      />
      <path
        d="M16.5 72V35C16.5 21.8 27 11 40 11C53 11 63.5 21.8 63.5 35V72"
        stroke={`url(#${gradId})`}
        strokeWidth="0.7"
        strokeOpacity="0.55"
      />

      {/* Interlocking Serif L */}
      <path
        d="M26 27H32.5M29.2 27V57H43.5V52.5"
        stroke={`url(#${gradId})`}
        strokeWidth="2.3"
        strokeLinecap="square"
      />

      {/* Delicate Apostrophe */}
      <path
        d="M36.5 24.5C37.3 25.8 36.8 27.8 35.4 29"
        stroke={`url(#${gradId})`}
        strokeWidth="1.6"
        strokeLinecap="round"
      />

      {/* Interlocking Serif A */}
      <path
        d="M36 57L46.5 29L56.5 57M39.8 47.5H52.5M33.5 57H39M53.5 57H59"
        stroke={`url(#${gradId})`}
        strokeWidth="2.1"
        strokeLinecap="square"
      />
    </svg>
  );
}

export default function LamourLogo({
  size = "md",
  withSubtitle = false,
  hideSubtitleOnMobile = false,
  tone = "gold",
  className = "",
}: LamourLogoProps) {
  const crestSizes = {
    sm: "w-7 h-7",
    md: "w-7 h-7 sm:w-9 sm:h-9",
    lg: "w-11 h-11",
  };
  const textSizes = {
    sm: "text-base sm:text-lg tracking-[0.22em]",
    md: "text-lg sm:text-[22px] tracking-[0.2em] sm:tracking-[0.26em]",
    lg: "text-2xl sm:text-[28px] tracking-[0.26em]",
  };

  return (
    <span className={`inline-flex items-center gap-2.5 sm:gap-3.5 select-none shrink-0 ${className}`}>
      <LamourCrest tone={tone} className={`${crestSizes[size]} shrink-0`} />
      <span className="flex flex-col leading-none">
        <span
          className={`font-display font-semibold bg-gradient-to-r from-[#f8e6c6] via-[#e4c08b] to-[#f4dcb3] bg-clip-text text-transparent ${textSizes[size]}`}
        >
          L&rsquo;AMOUR
        </span>
        {withSubtitle && (
          <span
            className={`${
              hideSubtitleOnMobile ? "hidden sm:block" : "block"
            } text-[8.5px] tracking-[0.3em] text-[#bfa79e] mt-1 uppercase whitespace-nowrap`}
          >
            Хайрын Дурсамжийн Музей
          </span>
        )}
      </span>
    </span>
  );
}

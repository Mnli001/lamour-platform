"use client";

import { useId, useState } from "react";
import type { Role } from "@/lib/schema";
import { giftPeople } from "@/lib/feel.mjs";

/**
 * Who gives the gift: two buttons with the couple's own names. Everything the gift says is addressed by this answer,
 * so nothing is chosen in advance and the sentence below shows how the other one will be greeted.
 */
export default function GiverQuestion({ him, her, value, onChange, missed = false, compact = false, anyone = false, className = "" }: {
  him: string;
  her: string;
  value: Role | null;
  onChange: (role: Role) => void;
  /** the visitor went on without answering */
  missed?: boolean;
  /** once answered, only the sentence stays, with a way to change it */
  compact?: boolean;
  /** two friends in an album, who may both be women or both men */
  anyone?: boolean;
  className?: string;
}) {
  const id = useId();
  const [reopened, setReopened] = useState(false);
  const people = value ? giftPeople({ him, her, creatorRole: value }) : null;
  const options: { role: Role; label: string }[] = [
    { role: "him", label: him.trim() || (anyone ? "Нэг нь" : "Залуу нь") },
    { role: "her", label: her.trim() || (anyone ? "Нөгөө нь" : "Бүсгүй нь") },
  ];

  if (compact && !reopened && people?.to && people.from) {
    return (
      <p className={`text-sm leading-snug text-blush [overflow-wrap:anywhere] ${className}`}>
        {people.to} нээхэд «{people.from} чамд нэг юм бэлджээ.» гэж угтана.{" "}
        <button type="button" onClick={() => setReopened(true)} className="relative cursor-pointer text-gilt-hi link-quiet before:absolute before:-inset-x-3 before:-inset-y-3 before:content-['']">
          Солих
        </button>
      </p>
    );
  }

  return (
    <div role="radiogroup" aria-labelledby={`${id}-q`} aria-describedby={`${id}-a`} className={className}>
      <p id={`${id}-q`} className="text-[0.9375rem] leading-snug text-ivory">Хэн нь бэлэглэж байгаа вэ?</p>
      <div className="mt-2 grid grid-cols-2 gap-2.5">
        {options.map((o) => {
          const chosen = value === o.role;
          return (
            <button
              key={o.role}
              type="button"
              role="radio"
              aria-checked={chosen}
              onClick={() => onChange(o.role)}
              className={`choice min-h-12 py-1.5 font-display leading-tight [overflow-wrap:anywhere] ${o.label.length > 16 ? "px-1.5 text-sm" : o.label.length > 12 ? "px-3 text-base" : "px-3 text-xl"} ${missed && !value ? "choice-missed" : ""}`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      <p id={`${id}-a`} aria-live="polite" className="text-sm leading-snug text-blush [overflow-wrap:anywhere]">
        {people?.to && people.from ? (
          <span className="block pt-2">{people.to} нээхэд «{people.from} чамд нэг юм бэлджээ.» гэж угтана.</span>
        ) : missed && !value ? (
          <span className="block pt-2 text-gilt-hi">Аль нь бэлэглэж байгаагаа сонгоорой.</span>
        ) : null}
      </p>
    </div>
  );
}

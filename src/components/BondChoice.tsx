"use client";

import type { Bond } from "@/lib/schema";

const BONDS: { id: Bond; name: string }[] = [
  { id: "couple", name: "Хосууд" },
  { id: "friends", name: "Найзууд" },
];

/** A couple or two friends: the first thing a gift has to know, because every word and every gesture in it follows. */
export default function BondChoice({ value, onChange, disabled = false, className = "" }: {
  value: Bond | undefined;
  onChange: (bond: Bond) => void;
  /** an opened gift stays what it was */
  disabled?: boolean;
  className?: string;
}) {
  const now = value ?? "couple";
  return (
    <div role="radiogroup" aria-label="Хэнд зориулсан бэлэг вэ?" className={`bond ${className}`} data-bond={now}>
      {BONDS.map((b) => (
        <button key={b.id} type="button" role="radio" aria-checked={now === b.id} disabled={disabled && now !== b.id} onClick={() => onChange(b.id)}>
          {b.name}
        </button>
      ))}
    </div>
  );
}

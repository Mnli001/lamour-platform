"use client";

import type { Bond, Cast, Tier } from "@/lib/schema";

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

const CASTS: { id: Cast | undefined; name: string }[] = [
  { id: undefined, name: "Залуу, бүсгүй" },
  { id: "mm", name: "Хоёр залуу" },
  { id: "ff", name: "Хоёр бүсгүй" },
];

/** Who the two friends are, asked only where they are seen as themselves. A paid gift may still correct it: nothing else changes. */
export function CastChoice({ gift, onChange, className = "" }: {
  gift: { bond?: Bond; tier: Tier; cast?: Cast };
  onChange: (cast: Cast | undefined) => void;
  className?: string;
}) {
  if (gift.bond !== "friends" || gift.tier !== "3d") return null;
  return (
    <div role="radiogroup" aria-label="Найз хоёр чинь хэн бэ?" className={`bond bond-three ${className}`} data-at={CASTS.findIndex((c) => c.id === gift.cast)}>
      {CASTS.map((c) => (
        <button key={c.name} type="button" role="radio" aria-checked={gift.cast === c.id} onClick={() => onChange(c.id)}>
          {c.name}
        </button>
      ))}
    </div>
  );
}

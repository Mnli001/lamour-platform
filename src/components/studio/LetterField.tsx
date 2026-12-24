"use client";

import { useId, useRef, useState } from "react";
import { TEXT_LIMITS } from "@/lib/museum-contract.mjs";
import { LETTER_PRESETS, LETTER_STARTS, PAL_LETTER_PRESETS, PAL_LETTER_STARTS } from "./constants";
import { addToLetter } from "./logic";

/**
 * The letter in the giver's own words. The help below only ever adds: a half sentence to go on from, or, one tap
 * further away, a whole letter to change. Nothing here can replace what somebody has already written.
 */
export default function LetterField({ id, value, onChange, className, labelClassName, rows = 6, pals = false }: {
  id?: string;
  value: string;
  onChange: (text: string) => void;
  className: string;
  labelClassName: string;
  rows?: number;
  /** two friends: other words to begin with */
  pals?: boolean;
}) {
  const own = useId();
  const fieldId = id ?? own;
  const field = useRef<HTMLTextAreaElement>(null);
  const [whole, setWhole] = useState(false);
  const [full, setFull] = useState(false);
  const max = TEXT_LIMITS.letter;

  function add(piece: string) {
    const next = addToLetter(value, piece, max);
    setFull(next === null);
    if (next === null) return;
    onChange(next);
    // the cursor waits right after the added words
    requestAnimationFrame(() => {
      const el = field.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.length, next.length);
      el.scrollTop = el.scrollHeight;
    });
  }

  return (
    <div>
      <label htmlFor={fieldId} className={labelClassName}>Захидал</label>
      <textarea
        ref={field}
        id={fieldId}
        rows={rows}
        value={value}
        maxLength={max}
        onChange={(e) => {
          setFull(false);
          onChange(e.target.value);
        }}
        placeholder="Гоё бичих гэж битгий хичээгээрэй. Ярьдгаараа л бичээрэй."
        className={`${className} leading-relaxed`}
      />
      {(full || value.length >= max * 0.8) && (
        <span aria-live="polite" className={`mt-1 block text-right text-[13px] tabular-nums ${full || value.length >= max ? "text-gilt-hi" : "text-mute"}`}>
          {value.length} / {max}
        </span>
      )}

      <p className="mt-3 text-sm text-blush">Юунаас эхлэхээ мэдэхгүй байвал</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {(pals ? PAL_LETTER_STARTS : LETTER_STARTS).map((piece) => (
          <button key={piece} type="button" onClick={() => add(piece)} className="choice min-h-11 px-4 py-2 !text-left font-display text-lg italic leading-tight">
            {piece.trim()}…
          </button>
        ))}
      </div>

      <button type="button" aria-expanded={whole} onClick={() => setWhole((o) => !o)} className="mt-1 min-h-11 cursor-pointer text-sm text-mute link-quiet hover:text-gilt-hi">
        {whole ? "Бэлэн захидлуудыг хаах" : "Бэлэн захидлаас санаа авах"}
      </button>
      {whole && (
        <ul className="rise-in space-y-2">
          {(pals ? PAL_LETTER_PRESETS : LETTER_PRESETS).map((p) => (
            <li key={p.label}>
              <button type="button" onClick={() => add(p.text)} className="choice w-full flex-col !items-start gap-1 px-4 py-3 !text-left">
                <span className="text-sm text-gilt-hi">{p.label}</span>
                <span className="font-display text-lg leading-snug">{p.text}</span>
              </button>
            </li>
          ))}
          <li className="text-sm text-mute">Дарвал бичсэнийхээ доор нэмэгдэнэ. Юуг ч устгахгүй.</li>
        </ul>
      )}
    </div>
  );
}

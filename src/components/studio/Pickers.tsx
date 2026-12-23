import type { Swatch } from "./constants";

export function ColorSwatchPicker({
  label,
  swatches,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  swatches: Swatch[];
  value: number;
  onChange: (idx: number) => void;
  disabled?: boolean;
}) {
  const active = swatches[value] ?? swatches[0];
  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-[0.9375rem] text-ivory">{label}</span>
        <span className="text-[0.8125rem] text-mute truncate">{active?.label}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {swatches.map((sw, idx) => {
          const selected = value === idx;
          return (
            <button
              key={idx}
              type="button"
              disabled={disabled}
              title={sw.label}
              aria-label={`${label}: ${sw.label}`}
              aria-pressed={selected}
              onClick={() => onChange(idx)}
              className={`group relative w-11 h-11 rounded-full transition-all flex items-center justify-center disabled:opacity-45 disabled:cursor-not-allowed ${
                selected
                  ? "ring-2 ring-gilt-hi ring-offset-2 ring-offset-wall"
                  : "border border-white/25 hover:border-white/60"
              }`}
              style={{ backgroundColor: sw.hex }}
            >
              {selected && (
                <span className="w-2.5 h-2.5 rounded-full bg-white/90 shadow-[0_1px_3px_rgba(0,0,0,0.75)]" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const BROW_PATHS = ["M4 8 Q18 2 32 8", "M4 6 L32 5.5", "M4 7.5 Q18 3.5 32 7.5", "M4 9 Q20 1 32 7"];

export function StyleOptionPicker({
  label,
  options,
  value,
  onChange,
  variant = "hair",
  disabled = false,
}: {
  label: string;
  options: string[];
  value: number;
  onChange: (idx: number) => void;
  variant?: "hair" | "brow";
  disabled?: boolean;
}) {
  return (
    <div>
      <div className="text-[0.9375rem] text-ivory mb-2">{label}</div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        {options.map((opt, idx) => {
          const selected = value === idx;
          return (
            <button
              key={idx}
              type="button"
              disabled={disabled}
              onClick={() => onChange(idx)}
              aria-pressed={selected}
              className={`min-h-11 rounded-[0.875rem] px-2 py-2 border text-[0.8125rem] transition-all flex flex-col items-center justify-center gap-1 text-center disabled:opacity-45 disabled:cursor-not-allowed ${
                selected
                  ? "border-gilt-hi bg-[rgba(82,50,22,0.55)] text-ivory"
                  : "border-gilt/20 text-blush hover:border-gilt/50 hover:text-ivory"
              }`}
            >
              {variant === "brow" ? (
                <svg viewBox="0 0 36 12" className="w-7 h-2.5" fill="none">
                  <path
                    d={BROW_PATHS[idx] ?? BROW_PATHS[3]}
                    stroke="currentColor"
                    strokeWidth={idx === 2 ? "3" : "1.9"}
                    strokeLinecap="round"
                  />
                </svg>
              ) : null}
              <span className="leading-tight">{opt}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Two or three ways to look at the preview, as words; the active one is lit. */
export function Segmented<T extends string>({ options, value, onChange }: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex items-center gap-4 text-sm">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={`min-h-11 cursor-pointer border-b transition-colors ${value === o.id ? "border-gilt-hi text-gilt-hi" : "border-transparent text-mute hover:text-ivory"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

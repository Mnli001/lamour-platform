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
        <span className="text-[11px] font-medium text-[#e3c2ba]">{label}</span>
        <span className="text-[10px] text-[#d9b872] truncate">{active?.label}</span>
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
              onClick={() => onChange(idx)}
              className={`group relative w-8 h-8 rounded-full transition-all flex items-center justify-center disabled:opacity-45 disabled:cursor-not-allowed ${
                selected
                  ? "ring-2 ring-[#d9b872] ring-offset-2 ring-offset-[#1d090d] scale-110 shadow-[0_0_12px_rgba(217,184,114,0.45)]"
                  : "border border-white/25 hover:scale-105 hover:border-white/60"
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
      <div className="text-[11px] font-medium text-[#e3c2ba] mb-2">{label}</div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        {options.map((opt, idx) => {
          const selected = value === idx;
          return (
            <button
              key={idx}
              type="button"
              disabled={disabled}
              onClick={() => onChange(idx)}
              className={`px-2 py-2 border text-[11px] font-medium transition-all flex flex-col items-center gap-1 text-center disabled:opacity-45 disabled:cursor-not-allowed ${
                selected
                  ? "border-[#d9b872] bg-[#d9b872]/15 text-[#f4ede1] shadow-[0_0_10px_rgba(217,184,114,0.2)]"
                  : "border-white/10 bg-white/[0.03] text-[#b39a93] hover:border-white/25 hover:text-[#f4ede1]"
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

/** Two or three segmented buttons (preview zoom); the active one is gold. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  size,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  size: "form" | "bar";
}) {
  const box = size === "form" ? "flex items-center gap-1 bg-white/5 p-1 border border-white/10" : "flex items-center gap-1 bg-white/5 p-0.5 border border-white/10";
  return (
    <div className={box}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={
            size === "form"
              ? `px-2.5 py-1 text-[11px] font-medium transition ${value === o.id ? "bg-[#d9b872] text-[#1d090d]" : "text-[#b39a93] hover:text-white"}`
              : `px-2 py-0.5 text-[11px] transition ${value === o.id ? "bg-[#d9b872] text-[#1d090d] font-semibold" : "text-[#e3c2ba] hover:text-white"}`
          }
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

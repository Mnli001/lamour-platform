import { useEffect, useRef, type ReactNode } from "react";

/** A quiet closed row that opens in place. `openNow` opens it when something in it needs an answer; it never closes by itself. */
export default function ClosedRow({ label, value, className = "", openNow = false, children }: {
  label: string;
  /** what it holds now, at the right */
  value?: ReactNode;
  className?: string;
  openNow?: boolean;
  children: ReactNode;
}) {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (openNow && box.current) box.current.open = true;
  }, [openNow]);
  return (
    <details ref={box} className={`closed-row ${className}`}>
      <summary className="row cursor-pointer list-none text-blush transition-colors hover:text-gilt-hi [&::-webkit-details-marker]:hidden">
        <span className="shrink-0">{label}</span>
        {value && <span className="ml-auto min-w-0 truncate text-ivory">{value}</span>}
        <svg className="closed-mark shrink-0 text-gilt" width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path d="M9 2V16M2 9H16" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </summary>
      <div className="pb-6 pt-2">{children}</div>
    </details>
  );
}

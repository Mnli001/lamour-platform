import type { ReactNode } from "react";

/** Said after the first press of the phone's back button (see lib/use-back-inside). */
export default function LeavingNote({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="toast pointer-events-none fixed inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-20 mx-auto w-fit max-w-[88vw] rounded-full border border-gilt/35 bg-wall/95 px-5 py-3 text-center text-sm text-ivory">
      {children}
    </p>
  );
}

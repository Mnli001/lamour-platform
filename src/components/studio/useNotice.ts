import { useCallback, useEffect, useState } from "react";

export type Notice = { kind: "ok" | "error"; text: string };
export type Notify = (kind: Notice["kind"], text: string) => void;

/** One toast at a time; errors stay longer. */
export function useNotice() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const notify = useCallback<Notify>((kind, text) => setNotice({ kind, text }), []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), notice.kind === "error" ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [notice]);
  return { notice, notify };
}

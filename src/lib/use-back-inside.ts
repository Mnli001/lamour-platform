"use client";

import { useEffect, useState, type RefObject } from "react";

const SAID_MS = 4000;

/**
 * The phone's own back button inside a gift. Without this it leaves the gift at once, even with a photograph or the letter
 * open. The first press does what Escape does in every museum (closes what is open, steps back) and says that one more
 * press leaves; it does. The next touch makes the first press harmless again.
 */
export function useBackInside(frame: RefObject<HTMLIFrameElement | null>, ready: boolean): boolean {
  const [said, setSaid] = useState(false);
  useEffect(() => {
    const el = frame.current;
    if (!ready || !el) return;
    let inside: Window | null = null, timer: ReturnType<typeof setTimeout> | undefined;
    const kept = () => Boolean((window.history.state as { lamourInside?: boolean } | null)?.lamourInside);
    let armed = kept(); // reloaded while the extra step was there
    // a browser passes over a step made without the visitor's hand, so it is made on a touch
    const arm = () => {
      if (armed) return;
      armed = true;
      window.history.pushState({ lamourInside: true }, "");
      setSaid(false);
    };
    const listen = () => {
      inside?.removeEventListener("pointerup", arm, true);
      try {
        inside = el.contentWindow;
        inside?.addEventListener("pointerup", arm, true);
      } catch { inside = null; }
    };
    const onBack = () => {
      if (kept()) return void (armed = true); // forward again
      if (!armed) return;
      armed = false;
      const page = el.contentDocument, Key = (el.contentWindow as (Window & typeof globalThis) | null)?.KeyboardEvent;
      if (page && Key) for (const type of ["keydown", "keyup"]) (page.activeElement ?? page.body).dispatchEvent(new Key(type, { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
      setSaid(true);
      clearTimeout(timer);
      timer = setTimeout(() => setSaid(false), SAID_MS);
    };
    listen();
    el.addEventListener("load", listen);
    window.addEventListener("popstate", onBack);
    return () => {
      clearTimeout(timer);
      el.removeEventListener("load", listen);
      try { inside?.removeEventListener("pointerup", arm, true); } catch { /* gone with its page */ }
      window.removeEventListener("popstate", onBack);
    };
  }, [frame, ready]);
  return said;
}

"use client";

import { useEffect, useRef, useState } from "react";
import { giftMarks } from "@/lib/feel.mjs";
import { IN_APP_DISMISSED_EVENT, isInAppOverlayActive } from "@/lib/in-app";
import { useBackInside } from "@/lib/use-back-inside";
import LeavingNote from "./LeavingNote";
import { NightCurtain, NightPalace } from "./NightPalace";

/* Nothing about the address, the browser or the closing day comes between a person and the gift. These things wait
   until the gift has said its last line; a museum that never reports anything is given four minutes, and one that was
   opened but not walked to the end is given ten. */
const SILENT_MS = 4 * 60_000;
const UNFINISHED_MS = 10 * 60_000;

export default function GiftMuseumFrame({
  src,
  title,
  slug,
  renew,
}: {
  src: string;
  title: string;
  slug: string;
  /** set in the last days before the museum closes; closesOn is the day in words */
  renew?: { href: string; closesOn: string };
}) {
  // Defer mounting the heavy WebGL/3D iframe while the full-screen IG/FB browser handoff overlay is active
  // so older phones don't burn RAM and mobile data behind the prompt.
  const [ready, setReady] = useState(false);
  const [swipeFs, setSwipeFs] = useState(false);
  const [canNativeFs, setCanNativeFs] = useState(false);
  /** "before": its end was seen on an earlier visit; "now": it has just been seen, or enough time has passed */
  const [ended, setEnded] = useState<"" | "before" | "now">("");
  const frame = useRef<HTMLIFrameElement>(null);
  const leaving = useBackInside(frame, ready);
  const dismissedRef = useRef(false);
  const openHeightRef = useRef(0);

  useEffect(() => {
    if (!isInAppOverlayActive()) {
      setReady(true);
      return;
    }
    const onDismiss = () => setReady(true);
    window.addEventListener(IN_APP_DISMISSED_EVENT, onDismiss, { once: true });
    return () => window.removeEventListener(IN_APP_DISMISSED_EVENT, onDismiss);
  }, []);

  useEffect(() => {
    if (giftMarks(slug).has("ended")) {
      setEnded("before");
      return;
    }
    const finish = () => setEnded((cur) => cur || "now");
    let last = setTimeout(finish, SILENT_MS);
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow || e.data?.type !== "lamour-moment") return;
      if (e.data.name === "ended") finish();
      if (e.data.name !== "opened") return;
      clearTimeout(last);
      last = setTimeout(finish, UNFINISHED_MS);
    };
    window.addEventListener("message", onMessage);
    return () => {
      clearTimeout(last);
      window.removeEventListener("message", onMessage);
    };
  }, [slug]);

  // Parent-level swipe-to-fullscreen helper for mobile landscape browsers (iPhone Safari/Chrome, Android Chrome).
  // Inside /s/[slug] the museum runs in an iframe, so the parent document must handle scrolling/fullscreen.
  // It covers everything, so it is never shown before the end; right after the end it waits for the phone to be turned.
  useEffect(() => {
    if (!ready || !ended) return;
    const isTouch = "ontouchstart" in window || navigator.maxTouchPoints > 0;
    if (!isTouch) return;
    const isStandalone =
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (isStandalone) return;

    const docEl = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
    setCanNativeFs(typeof docEl.requestFullscreen === "function" || typeof docEl.webkitRequestFullscreen === "function");

    const shortSide = () => Math.min(window.screen.width || 0, window.screen.height || 0);
    const barVisible = () => {
      const s = shortSide();
      const diff = s - window.innerHeight;
      const zoomed = Boolean(window.visualViewport && window.visualViewport.scale > 1.05);
      // Browser URL bar is ~34–120px; a virtual keyboard shrinks the viewport by >130px — never trigger for keyboard or zoom.
      return (
        !zoomed &&
        window.innerWidth > window.innerHeight &&
        window.innerHeight < 520 &&
        !document.fullscreenElement &&
        s > 0 &&
        diff >= 34 &&
        diff <= 125
      );
    };

    const setScrollable = (on: boolean) => {
      if (on) {
        document.documentElement.style.minHeight = "calc(100vh + 160px)";
        document.body.style.minHeight = "calc(100vh + 160px)";
        document.documentElement.style.overflowY = "auto";
        document.body.style.overflowY = "auto";
      } else {
        document.documentElement.style.minHeight = "";
        document.body.style.minHeight = "";
        document.documentElement.style.overflowY = "";
        document.body.style.overflowY = "";
        window.scrollTo(0, 0);
      }
    };

    let active = false;
    const hide = (unlockScroll: boolean) => {
      if (!active) return;
      active = false;
      dismissedRef.current = true;
      setSwipeFs(false);
      if (unlockScroll) setScrollable(false);
    };

    const check = (allowOpen: boolean) => {
      if (document.fullscreenElement || window.innerHeight > window.innerWidth) {
        hide(true);
        return;
      }
      if (active) {
        const s = shortSide();
        if (window.innerHeight >= openHeightRef.current + 24 || (s > 0 && s - window.innerHeight < 26)) {
          hide(false);
        }
        return;
      }
      if (!allowOpen || dismissedRef.current) return;
      if (barVisible()) {
        active = true;
        openHeightRef.current = window.innerHeight;
        setScrollable(true);
        setSwipeFs(true);
      }
    };

    const onScroll = () => {
      if (active && window.scrollY > 36) setTimeout(() => check(false), 120);
    };
    // Never re-open on resize / visualViewport resize (which fires when the virtual keyboard opens!)
    const onResize = () => {
      if (active) setTimeout(() => check(false), 80);
    };
    const onOrient = () => {
      dismissedRef.current = false;
      setTimeout(() => check(true), 260);
      setTimeout(() => check(true), 600);
    };
    const onFsChange = () => {
      if (document.fullscreenElement) hide(true);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("orientationchange", onOrient, { passive: true });
    document.addEventListener("fullscreenchange", onFsChange);
    window.visualViewport?.addEventListener("resize", onResize, { passive: true });

    const t1 = ended === "before" ? setTimeout(() => check(true), 350) : undefined;
    const t2 = ended === "before" ? setTimeout(() => check(true), 900) : undefined;

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      setScrollable(false);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onOrient);
      document.removeEventListener("fullscreenchange", onFsChange);
      window.visualViewport?.removeEventListener("resize", onResize);
    };
  }, [ready, ended]);

  function enterNativeFullscreen() {
    const docEl = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
    try {
      const fn = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
      if (fn) {
        const res = fn.call(docEl);
        if (res && typeof (res as Promise<void>).catch === "function") (res as Promise<void>).catch(() => {});
      }
    } catch {}
    dismissedRef.current = true;
    setSwipeFs(false);
  }

  function dismissSwipeFs() {
    dismissedRef.current = true;
    setSwipeFs(false);
    document.documentElement.style.minHeight = "";
    document.body.style.minHeight = "";
    document.documentElement.style.overflowY = "";
    document.body.style.overflowY = "";
    window.scrollTo(0, 0);
  }

  const plate = src.includes("/1d.html") ? "/hero/album" : src.includes("/2d.html") ? "/hero/tree" : "/hero/castle";
  if (!ready) {
    return (
      <div className="fixed inset-0">
        <NightCurtain lifted={false} plate={plate} />
      </div>
    );
  }
  const notice = Boolean(renew && ended);

  return (
    <>
      {/* the same dark picture this gift begins with (album, tree or palace), for the seconds before the museum paints itself */}
      <div className="fixed inset-0" aria-hidden="true">
        <NightPalace glow={0} position="object-center" plate={plate} />
      </div>
      {/* a line of its own above the museum, so it never lies over one of the museum's buttons */}
      {renew && ended && (
        <p className="rise-in fixed inset-x-0 top-0 z-10 flex h-11 items-center justify-center gap-x-2 whitespace-nowrap bg-wall px-2 text-[13px] text-blush sm:text-sm">
          <span>
            <span className="max-[389px]:hidden">Энэ музей </span>
            {renew.closesOn} хаагдана.
          </span>
          <a href={renew.href} className="inline-flex h-11 items-center text-gilt-hi link-quiet">Хугацааг нь сунгах</a>
        </p>
      )}
      <iframe
        ref={frame}
        src={src}
        className={`w-full border-0 fixed inset-x-0 bottom-0 z-0 ${notice ? "h-[calc(100%-2.75rem)]" : "h-full"}`}
        title={title}
        allow="autoplay; fullscreen; camera; microphone; xr-spatial-tracking; web-share; clipboard-write"
        allowFullScreen
      />
      {leaving && <LeavingNote>Дахиад нэг буцвал бэлгээс гарна.</LeavingNote>}
      {swipeFs && (
        <div
          aria-live="polite"
          className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-2 bg-wall/95 px-6 text-center"
          style={{ touchAction: "pan-y" }}
        >
          <svg width="20" height="28" viewBox="0 0 20 28" fill="none" aria-hidden="true" className="night-breath text-gilt-hi">
            <path d="M10 27V2M2 10L10 2L18 10" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          <p className="font-display text-[1.75rem] leading-tight text-ivory">Дээш шударвал бүтэн дэлгэц болно.</p>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
            {canNativeFs && (
              <button type="button" onClick={enterNativeFullscreen} className="btn btn-line px-6 text-sm">
                Бүтэн дэлгэцээр нээх
              </button>
            )}
            <button type="button" onClick={dismissSwipeFs} className="min-h-11 cursor-pointer text-sm text-blush link-quiet hover:text-gilt-hi">
              Ингээд үзье
            </button>
          </div>
        </div>
      )}
    </>
  );
}

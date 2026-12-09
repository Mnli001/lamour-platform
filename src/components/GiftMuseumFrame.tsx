"use client";

import { useEffect, useRef, useState } from "react";
import { IN_APP_DISMISSED_EVENT, isInAppOverlayActive } from "@/lib/in-app";

export default function GiftMuseumFrame({
  src,
  title,
}: {
  src: string;
  title: string;
}) {
  // Defer mounting the heavy WebGL/3D iframe while the full-screen IG/FB browser handoff overlay is active
  // so older phones don't burn RAM and mobile data behind the prompt.
  const [ready, setReady] = useState(false);
  const [swipeFs, setSwipeFs] = useState(false);
  const [canNativeFs, setCanNativeFs] = useState(false);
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

  // Parent-level swipe-to-fullscreen helper for mobile landscape browsers (iPhone Safari/Chrome, Android Chrome).
  // Inside /s/[slug] the museum runs in an iframe, so the parent document must handle scrolling/fullscreen.
  useEffect(() => {
    if (!ready) return;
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

    const t1 = setTimeout(() => check(true), 350);
    const t2 = setTimeout(() => check(true), 900);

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
  }, [ready]);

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

  if (!ready) {
    return (
      <div className="w-full h-full bg-[#150810] flex items-center justify-center text-xs tracking-widest uppercase text-[#d9b872]/60">
        L&apos;AMOUR
      </div>
    );
  }

  return (
    <>
      <iframe
        src={src}
        className="w-full h-full border-0 fixed inset-0 z-0"
        title={title}
        allow="autoplay; fullscreen; camera; microphone; xr-spatial-tracking"
        allowFullScreen
      />
      {swipeFs && (
        <div
          aria-live="polite"
          className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-2.5 px-6 text-center bg-[#12070c]/88 backdrop-blur-md text-[#f7ecd9]"
          style={{ touchAction: "pan-y" }}
        >
          <div className="text-3xl text-[#e8c38e] animate-bounce leading-none" aria-hidden="true">
            ↑
          </div>
          <p className="font-display text-2xl text-[#fff5e4]">Дээш шударч бүтэн дэлгэц болгоно уу</p>
          <p className="text-xs sm:text-sm text-[#e3c8ba] max-w-md leading-relaxed">
            Хуруугаараа дээш шударч хөтчийн дээд мөрийг нуугаад, музейг бүтэн дэлгэцээр үзээрэй.
          </p>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5">
            {canNativeFs && (
              <button
                type="button"
                onClick={enterNativeFullscreen}
                className="px-4 py-2 rounded-full bg-[#d9b872] text-[#1d090d] text-xs font-semibold cursor-pointer"
              >
                ⛶ Бүтэн дэлгэцээр нээх
              </button>
            )}
            <button
              type="button"
              onClick={dismissSwipeFs}
              className="px-4 py-2 rounded-full border border-[#d9b872]/40 bg-white/5 text-[#f0dcc0] text-xs cursor-pointer hover:bg-white/10"
            >
              Энэ хэвээрээ үргэлжлүүлэх
            </button>
          </div>
        </div>
      )}
    </>
  );
}

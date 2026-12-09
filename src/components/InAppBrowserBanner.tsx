"use client";

import { useEffect, useState } from "react";

type InAppEnv = {
  app: "Instagram" | "Facebook" | "TikTok" | "Апп";
  os: "ios" | "android" | "other";
};

function detectInAppBrowser(): InAppEnv | null {
  if (typeof window === "undefined") return null;

  const params = new URLSearchParams(window.location.search);
  const preview = params.get("inapp");
  if (preview === "ios") return { app: "Instagram", os: "ios" };
  if (preview === "android") return { app: "Instagram", os: "android" };

  const ua = navigator.userAgent || "";
  const isInstagram = /Instagram/i.test(ua);
  const isFacebook = /FBAN|FBAV|FB_IAB|FBIOS|Messenger/i.test(ua);
  const isTikTok = /BytedanceWebview|musical_ly|TikTok/i.test(ua);
  if (!isInstagram && !isFacebook && !isTikTok) return null;

  const app = isInstagram ? "Instagram" : isFacebook ? "Facebook" : "TikTok";
  const os = /Android/i.test(ua)
    ? "android"
    : /iPhone|iPad|iPod/i.test(ua)
      ? "ios"
      : "other";
  return { app, os };
}

function buildAndroidIntentUrl(rawUrl: string): string {
  const withoutProtocol = rawUrl.replace(/^https?:\/\//i, "");
  const fallback = encodeURIComponent(rawUrl);
  return `intent://${withoutProtocol}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${fallback};end`;
}

export function InAppBrowserBanner() {
  const [env, setEnv] = useState<InAppEnv | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem("lamour_inapp_dismissed") === "1") return;
    } catch {
      // ignore storage errors in restricted webviews
    }

    const detected = detectInAppBrowser();
    if (!detected) return;
    setEnv(detected);

    if (detected.os === "android" && !new URLSearchParams(window.location.search).has("inapp")) {
      try {
        if (sessionStorage.getItem("lamour_inapp_auto_tried") !== "1") {
          sessionStorage.setItem("lamour_inapp_auto_tried", "1");
          window.location.href = buildAndroidIntentUrl(window.location.href);
        }
      } catch {
        // ignore if blocked by webview
      }
    }
  }, []);

  if (!env || dismissed) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem("lamour_inapp_dismissed", "1");
    } catch {
      // ignore
    }
  };

  const handleOpenChrome = () => {
    window.location.href = buildAndroidIntentUrl(window.location.href);
  };

  const handleCopyLink = async () => {
    const url = window.location.href;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 3500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Гадны хөтчөөр нээх"
      className="fixed inset-0 z-[9999] flex flex-col justify-between overflow-y-auto bg-[#150810] px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] text-ivory"
    >
      {/* Ambient luxury glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_50%_22%,rgba(217,184,114,0.16),transparent_55%),radial-gradient(circle_at_50%_85%,rgba(122,42,74,0.22),transparent_60%)]"
      />

      {/* Top row: animated pointer to ••• on iOS */}
      <div className="relative z-10 flex items-center justify-between">
        <span className="font-display text-lg tracking-[0.22em] text-gilt-hi">
          L&apos;AMOUR
        </span>
        {env.os === "ios" ? (
          <div className="flex items-center gap-2 rounded-full border border-gilt/40 bg-gilt/15 px-3 py-1.5 text-xs font-medium text-gilt-hi shadow-[0_0_24px_rgba(217,184,114,0.25)]">
            <span>Энэ цэсийг дарна уу</span>
            <span className="inline-block text-base leading-none animate-bounce">↗</span>
          </div>
        ) : (
          <span className="rounded-full border border-gilt/25 bg-white/5 px-3 py-1 text-[11px] uppercase tracking-[0.18em] text-blush/80">
            {env.app} хөтөч
          </span>
        )}
      </div>

      {/* Center hero instruction */}
      <div className="relative z-10 mx-auto my-auto flex w-full max-w-sm flex-col items-center py-8 text-center">
        <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-gilt/40 bg-gradient-to-b from-gilt/20 to-gilt/5 shadow-[0_12px_36px_rgba(0,0,0,0.5)]">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            className="h-8 w-8 text-gilt-hi"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z"
            />
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="m14.8 9.2-1.9 4.7-4.7 1.9 1.9-4.7 4.7-1.9Z"
            />
          </svg>
        </div>

        <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-gilt/85">
          {env.os === "android" ? "Chrome хөтөч рүү шилжих" : "Safari хөтчөөр нээх"}
        </p>

        <h1 className="mt-2 font-display text-[30px] leading-[1.15] text-ivory">
          {env.os === "android"
            ? "3D музейгээ Chrome-оор нээгээрэй"
            : "3D музейгээ Safari-аар нээгээрэй"}
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-blush/80">
          {env.app}-ийн дотоод цонх 3D график, дуу хөгжим болон QPay шилжилтийг хязгаарладаг тул үндсэн хөтөч дээрээ нээхэд хамгийн цэвэрхэн ажиллана.
        </p>

        {/* Visual step cards */}
        {env.os === "ios" ? (
          <div className="mt-6 w-full space-y-2.5 text-left">
            <div className="flex items-center gap-3 rounded-2xl border border-gilt/25 bg-white/[0.04] px-4 py-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gilt/20 text-xs font-semibold text-gilt-hi">
                1
              </span>
              <p className="text-[13px] text-ivory/95">
                Дэлгэцийн баруун дээд (эсвэл доод) буланд байрлах{" "}
                <span className="rounded bg-white/15 px-1.5 py-0.5 font-semibold text-ivory">
                  •••
                </span>{" "}
                цэсийг дарна уу
              </p>
            </div>
            <div className="flex items-center gap-3 rounded-2xl border border-gilt/25 bg-white/[0.04] px-4 py-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gilt/20 text-xs font-semibold text-gilt-hi">
                2
              </span>
              <p className="text-[13px] text-ivory/95">
                <span className="font-semibold text-gilt-hi">
                  Open in external browser
                </span>{" "}
                (эсвэл <span className="font-semibold text-gilt-hi">Open in Safari</span>)
                сонгоно уу
              </p>
            </div>
          </div>
        ) : (
          <div className="mt-6 w-full space-y-2.5 text-left">
            <div className="flex items-center gap-3 rounded-2xl border border-gilt/25 bg-white/[0.04] px-4 py-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gilt/20 text-xs font-semibold text-gilt-hi">
                1
              </span>
              <p className="text-[13px] text-ivory/95">
                Доорх <span className="font-semibold text-gilt-hi">Chrome-оор нээх</span>{" "}
                товчийг дарна уу
              </p>
            </div>
            <div className="flex items-center gap-3 rounded-2xl border border-gilt/25 bg-white/[0.04] px-4 py-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gilt/20 text-xs font-semibold text-gilt-hi">
                2
              </span>
              <p className="text-[13px] text-ivory/95">
                Хэрэв шилжихгүй бол баруун дээд{" "}
                <span className="rounded bg-white/15 px-1.5 py-0.5 font-semibold text-ivory">
                  ⋮
                </span>{" "}
                цэс → <span className="font-semibold text-gilt-hi">Open in Chrome</span>{" "}
                дарна уу
              </p>
            </div>
          </div>
        )}

        {/* Primary Actions */}
        <div className="mt-6 flex w-full flex-col gap-2.5">
          {env.os === "android" && (
            <button
              type="button"
              onClick={handleOpenChrome}
              className="w-full rounded-full bg-gradient-to-r from-[#d9b872] to-[#ead49b] px-5 py-3.5 text-sm font-semibold text-[#150810] shadow-[0_10px_28px_rgba(217,184,114,0.34)] transition active:scale-[0.98]"
            >
              Chrome хөтчөөр нээх
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyLink}
            className={
              env.os === "android"
                ? "w-full rounded-full border border-gilt/35 bg-white/5 px-5 py-3 text-sm font-medium text-ivory transition hover:bg-gilt/15"
                : "w-full rounded-full bg-gradient-to-r from-[#d9b872] to-[#ead49b] px-5 py-3.5 text-sm font-semibold text-[#150810] shadow-[0_10px_28px_rgba(217,184,114,0.34)] transition active:scale-[0.98]"
            }
          >
            {copied
              ? env.os === "ios"
                ? "✓ Линк хуулагдлаа — Safari дээрээ paste хийнэ үү"
                : "✓ Линк хуулагдлаа"
              : "Линк хуулж авах"}
          </button>
        </div>
      </div>

      {/* Bottom subtle fallback */}
      <div className="relative z-10 text-center">
        <button
          type="button"
          onClick={handleDismiss}
          className="text-xs text-blush/55 underline underline-offset-4 transition hover:text-blush"
        >
          Түр энэ хөтчөөр үргэлжлүүлэх
        </button>
      </div>
    </div>
  );
}

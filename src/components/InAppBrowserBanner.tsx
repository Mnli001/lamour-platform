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

    // On Android, attempt one-time smooth handoff to Chrome on initial open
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
      setTimeout(() => setCopied(false), 3200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Гадны хөтчөөр нээх сануулга"
      className="fixed inset-x-0 top-0 z-[9999] px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pointer-events-none"
    >
      <div className="pointer-events-auto mx-auto max-w-md rounded-2xl border border-gilt/35 bg-[#1a0a13]/95 p-3.5 text-ivory shadow-[0_20px_50px_rgba(0,0,0,0.7)] backdrop-blur-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-gilt/90">
              <span>{env.app} хөтөч</span>
              {env.os === "ios" && (
                <span className="inline-flex items-center gap-1 text-gilt animate-pulse">
                  · Дээд баруун ↗
                </span>
              )}
            </div>
            <p className="mt-1 font-display text-[17px] leading-snug text-ivory">
              {env.os === "android"
                ? "Chrome-оор нээж 3D музейгээ гацалтгүй үзээрэй"
                : "Safari-аар нээж 3D музейгээ бүрэн мэдрээрэй"}
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-blush/80">
              {env.os === "android" ? (
                <>Доорх товчийг дараад шууд Chrome хөтөч рүү шилжээрэй.</>
              ) : (
                <>
                  Баруун дээд <span className="rounded bg-white/10 px-1.5 py-0.5 font-semibold text-ivory">•••</span> цэс →{" "}
                  <span className="font-medium text-gilt-hi">Open in external browser</span>{" "}
                  дарна уу.
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Хаах"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-gilt/25 bg-white/5 text-xs text-blush/80 transition hover:bg-gilt/20 hover:text-ivory"
          >
            ✕
          </button>
        </div>

        <div className="mt-3 flex items-center gap-2">
          {env.os === "android" && (
            <button
              type="button"
              onClick={handleOpenChrome}
              className="flex-1 rounded-full bg-gradient-to-r from-[#d9b872] to-[#ead49b] px-4 py-2 text-xs font-semibold text-[#150810] shadow-[0_6px_18px_rgba(217,184,114,0.28)] transition active:scale-[0.98]"
            >
              Chrome-оор нээх
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyLink}
            className={
              env.os === "android"
                ? "rounded-full border border-gilt/35 bg-white/5 px-3.5 py-2 text-xs font-medium text-ivory transition hover:bg-gilt/15"
                : "flex-1 rounded-full bg-gradient-to-r from-[#d9b872] to-[#ead49b] px-4 py-2 text-xs font-semibold text-[#150810] shadow-[0_6px_18px_rgba(217,184,114,0.28)] transition active:scale-[0.98]"
            }
          >
            {copied
              ? env.os === "ios"
                ? "✓ Хуулагдлаа — Safari дээрээ paste хийнэ үү"
                : "✓ Линк хуулагдлаа"
              : "Линк хуулах"}
          </button>
        </div>
      </div>
    </div>
  );
}

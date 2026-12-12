"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import Script from "next/script";
import { captureAttribution, getAttribution } from "@/lib/analytics";

const GA_ID = process.env.NEXT_PUBLIC_GA_ID?.trim() || "";
const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim() || "";
const VISITOR_ID_KEY = "lamour:vid";

function getOrCreateVisitorId(): string {
  try {
    let id = localStorage.getItem(VISITOR_ID_KEY);
    if (!id) {
      id =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(VISITOR_ID_KEY, id);
    }
    return id;
  } catch {
    return `sess-${Date.now().toString(36)}`;
  }
}

function detectSource(): string {
  const attr = getAttribution();
  if (attr.utm_source) return attr.utm_source;
  if (attr.ref) return attr.ref;

  // Instagram & Facebook in-app browsers often omit document.referrer
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  if (/Instagram/i.test(ua)) return "instagram";
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return "facebook";
  if (/BytedanceWebview|TikTok/i.test(ua)) return "tiktok";

  try {
    if (document.referrer) {
      const refHost = new URL(document.referrer).hostname.replace(/^www\./, "");
      if (refHost && refHost !== window.location.hostname.replace(/^www\./, "")) {
        return refHost;
      }
    }
  } catch {
    // ignore invalid referrer
  }
  return "direct";
}

/**
 * First-party visit logger (powers /admin traffic stats) + optional GA4 & Meta Pixel loader.
 */
export default function Analytics() {
  const pathname = usePathname();
  const lastLoggedRef = useRef<string>("");

  useEffect(() => {
    captureAttribution();
  }, []);

  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin") || pathname.startsWith("/api")) return;
    if (lastLoggedRef.current === pathname) return;
    lastLoggedRef.current = pathname;

    const visitorId = getOrCreateVisitorId();
    const source = detectSource();
    const device = window.innerWidth < 900 ? "mobile" : "desktop";

    fetch("/api/analytics/visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: pathname, visitorId, source, device }),
      keepalive: true,
    }).catch(() => {});
  }, [pathname]);

  return (
    <>
      {GA_ID && (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`} strategy="afterInteractive" />
          <Script id="lamour-ga4" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config',${JSON.stringify(GA_ID)},{anonymize_ip:true});`}
          </Script>
        </>
      )}
      {META_PIXEL_ID && (
        <Script id="lamour-meta-pixel" strategy="afterInteractive">
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',${JSON.stringify(META_PIXEL_ID)});fbq('track','PageView');`}
        </Script>
      )}
    </>
  );
}

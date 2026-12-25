"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import Script from "next/script";
import { captureAttribution, detectDevice, detectSource, getVisitorId, isOwnBrowser, markOwnBrowser, sendSteps, trackStep } from "@/lib/analytics";
import { pageName } from "@/lib/steps";

const GA_ID = process.env.NEXT_PUBLIC_GA_ID?.trim() || "";
const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim() || "";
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
    if (!pathname || pathname.startsWith("/api")) return;
    if (pathname.startsWith("/admin")) return markOwnBrowser();
    if (isOwnBrowser()) return;
    if (lastLoggedRef.current === pathname) return;
    lastLoggedRef.current = pathname;

    fetch("/api/analytics/visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: pathname, visitorId: getVisitorId(), source: detectSource(), device: detectDevice() }),
      keepalive: true,
    }).catch(() => {});
  }, [pathname]);

  // how far they come, and how long each page is really looked at: a page behind the bank's app or another tab is not
  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin") || pathname.startsWith("/api")) return;
    const page = pageName(pathname);
    trackStep("page", { d: page });
    let since = document.visibilityState === "visible" ? Date.now() : 0;
    const stop = () => {
      const seconds = since ? Math.round((Date.now() - since) / 1000) : 0;
      since = 0;
      if (seconds > 0) trackStep("left", { d: page, n: seconds });
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") return void (since ||= Date.now());
      stop();
      sendSteps();
    };
    const onHide = () => {
      stop();
      sendSteps();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pagehide", onHide);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pagehide", onHide);
    };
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

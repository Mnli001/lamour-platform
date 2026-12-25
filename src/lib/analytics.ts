"use client";

import type { Tier } from "./schema";
import type { Hitch, HomePart, PageName, Step } from "./steps";

export interface Attribution {
  ref?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
}

const ATTR_KEY = "lamour:attr";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    fbq?: (...args: unknown[]) => void;
  }
}

/** Captures ?ref= and ?utm_* parameters once per session so funnel events carry their acquisition source. */
export function captureAttribution(): Attribution {
  if (typeof window === "undefined") return {};
  try {
    const sp = new URLSearchParams(window.location.search);
    const next: Attribution = {};
    for (const k of ["ref", "utm_source", "utm_medium", "utm_campaign"] as const) {
      const v = sp.get(k)?.trim().slice(0, 64);
      if (v) next[k] = v;
    }
    if (Object.keys(next).length > 0) {
      sessionStorage.setItem(ATTR_KEY, JSON.stringify(next));
      return next;
    }
    const saved = sessionStorage.getItem(ATTR_KEY);
    return saved ? (JSON.parse(saved) as Attribution) : {};
  } catch {
    return {};
  }
}

export function getAttribution(): Attribution {
  if (typeof window === "undefined") return {};
  try {
    const saved = sessionStorage.getItem(ATTR_KEY);
    return saved ? (JSON.parse(saved) as Attribution) : {};
  } catch {
    return {};
  }
}

/**
 * Fires a lightweight funnel event to GA4 and/or Meta Pixel when configured via env vars.
 * Safe no-op when neither provider is enabled.
 */
export function trackEvent(
  name: "try_demo" | "demo_open" | "demo_to_studio" | "studio_start" | "begin_checkout" | "purchase",
  params: Record<string, string | number | boolean> = {},
): void {
  if (typeof window === "undefined") return;
  const payload = { ...getAttribution(), ...params };
  try {
    if (typeof window.gtag === "function") {
      window.gtag("event", name, payload);
    }
    if (typeof window.fbq === "function") {
      if (name === "begin_checkout") {
        window.fbq("track", "InitiateCheckout", { currency: "MNT", value: Number(params.value) || 0, ...payload });
      } else if (name === "purchase") {
        window.fbq("track", "Purchase", { currency: "MNT", value: Number(params.value) || 0, ...payload });
      } else if (name === "demo_open" || name === "try_demo") {
        window.fbq("track", "ViewContent", payload);
      } else {
        window.fbq("trackCustom", name, payload);
      }
    }
  } catch {
    // Analytics must never interrupt user flows
  }
}

/* ---------- our own count of how far people come (src/lib/journey.ts reads it) ---------- */

const VISITOR_ID_KEY = "lamour:vid";
const OWN_KEY = "lamour:own";
let visitorId = "";

/** A random number of this browser; it says nothing about who holds it. */
export function getVisitorId(): string {
  if (visitorId) return visitorId;
  const fresh =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  try {
    visitorId = localStorage.getItem(VISITOR_ID_KEY) || fresh;
    localStorage.setItem(VISITOR_ID_KEY, visitorId);
  } catch {
    visitorId = fresh; // a private window: the same number at least until it is closed
  }
  return visitorId;
}

/** A browser that has opened the admin page is the owner's: counting it would hide what buyers do. */
export function markOwnBrowser(): void {
  try {
    localStorage.setItem(OWN_KEY, "1");
  } catch {}
}
export function isOwnBrowser(): boolean {
  try {
    return localStorage.getItem(OWN_KEY) === "1";
  } catch {
    return false;
  }
}

export function detectSource(): string {
  const attr = getAttribution();
  if (attr.utm_source) return attr.utm_source;
  if (attr.ref) return attr.ref;

  // Instagram & Facebook in-app browsers often omit document.referrer
  const ua = navigator.userAgent || "";
  if (/Instagram/i.test(ua)) return "instagram";
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return "facebook";
  if (/BytedanceWebview|TikTok/i.test(ua)) return "tiktok";

  try {
    if (document.referrer) {
      const refHost = new URL(document.referrer).hostname.replace(/^www\./, "");
      if (refHost && refHost !== window.location.hostname.replace(/^www\./, "")) return refHost;
    }
  } catch {
    // ignore invalid referrer
  }
  return "direct";
}

export const detectDevice = (): "mobile" | "desktop" => (window.innerWidth < 900 ? "mobile" : "desktop");

type Waiting = { s: Step; d?: string; t?: Tier; n?: number; at: number };
let waiting: Waiting[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
const sent = new Set<string>();

export function sendSteps(): void {
  clearTimeout(timer);
  timer = undefined;
  if (!waiting.length) return;
  const now = Date.now();
  const steps = waiting.map(({ at, ...w }) => ({ ...w, ago: now - at }));
  waiting = [];
  try {
    const body = JSON.stringify({ visitorId: getVisitorId(), source: detectSource(), device: detectDevice(), steps });
    // a beacon goes out even while the page is being closed or the bank's app comes in front
    if (navigator.sendBeacon?.("/api/analytics/step", new Blob([body], { type: "application/json" }))) return;
    void fetch("/api/analytics/step", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // counting must never interrupt anyone
  }
}

/** Says that this visitor came this far; the same thing is said once per opened page. */
export function trackStep(s: "page", more: { d: PageName }): void;
export function trackStep(s: "saw", more: { d: HomePart }): void;
export function trackStep(s: "hitch", more: { d: Hitch; t?: Tier }): void;
export function trackStep(s: "faq", more: { d: string }): void;
export function trackStep(s: "left", more: { d: PageName; n: number }): void;
export function trackStep(s: Exclude<Step, "page" | "saw" | "hitch" | "faq" | "left">, more?: { t?: Tier }): void;
export function trackStep(s: Step, more: { d?: string; t?: Tier; n?: number } = {}): void {
  if (typeof window === "undefined" || isOwnBrowser()) return;
  if (s !== "left") {
    const key = `${s}|${more.d ?? ""}|${more.t ?? ""}`;
    if (sent.has(key)) return;
    sent.add(key);
  }
  waiting.push({ s, ...more, at: Date.now() });
  if (waiting.length >= 20) sendSteps();
  else timer ??= setTimeout(sendSteps, 1200);
}

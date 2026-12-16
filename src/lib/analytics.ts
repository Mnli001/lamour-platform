"use client";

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

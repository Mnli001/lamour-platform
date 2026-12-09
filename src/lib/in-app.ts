export type InAppEnv = {
  app: "Instagram" | "Facebook" | "TikTok" | "Апп";
  os: "ios" | "android" | "other";
};

export const IN_APP_DISMISSED_KEY = "lamour_inapp_dismissed";
export const IN_APP_DISMISSED_EVENT = "lamour:inapp-dismissed";

export function detectInAppBrowser(): InAppEnv | null {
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

export function isInAppOverlayActive(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (sessionStorage.getItem(IN_APP_DISMISSED_KEY) === "1") return false;
  } catch {
    // ignore restricted storage
  }
  return detectInAppBrowser() !== null;
}

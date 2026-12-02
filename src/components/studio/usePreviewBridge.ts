import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import type { MuseumData, Tier } from "@/lib/schema";
import type { PreviewZoom } from "./constants";

/*
 * The live preview is the template itself in an iframe. The studio sends it the draft
 * ("lamour-data") and what to show ("lamour-studio"); the template says "lamour-ready" when it
 * has loaded, and gets both again. Same origin only.
 */
function post(iframe: HTMLIFrameElement | null, message: unknown) {
  iframe?.contentWindow?.postMessage(message, window.location.origin);
}

function studioMessage(step: number, zoom: PreviewZoom, tier: Tier) {
  const activeAvatar = step === 2 && tier !== "1d" && zoom !== "museum";
  return { type: "lamour-studio", mode: activeAvatar ? "avatar" : "museum", zoom: zoom === "face" ? "face" : "body" };
}

export function usePreviewBridge(p: {
  draft: MuseumData;
  step: number;
  previewZoom: PreviewZoom;
  setPreviewZoom: Dispatch<SetStateAction<PreviewZoom>>;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const latest = useRef(p);
  latest.current = p;
  const { draft, step, previewZoom } = p;

  // mounted once; reads the latest state when the template announces itself
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      // only our own preview frame may ask for the draft (another same-origin window must not)
      if (event.origin !== window.location.origin || event.source !== iframeRef.current?.contentWindow || event.data?.type !== "lamour-ready") return;
      const s = latest.current;
      post(iframeRef.current, { type: "lamour-data", data: s.draft });
      post(iframeRef.current, studioMessage(s.step, s.previewZoom, s.draft.tier));
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // step 2 shows the couple close up: the museum view only exists elsewhere
  useEffect(() => {
    if (step === 2 && previewZoom === "museum") {
      latest.current.setPreviewZoom("body");
      return;
    }
    post(iframeRef.current, studioMessage(step, previewZoom, draft.tier));
  }, [step, previewZoom, draft.tier]);

  // debounced while typing so the WebGL/canvas preview stays smooth
  useEffect(() => {
    const timer = setTimeout(() => post(iframeRef.current, { type: "lamour-data", data: draft }), 180);
    return () => clearTimeout(timer);
  }, [draft]);

  return iframeRef;
}

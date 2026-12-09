"use client";

import { useEffect, useState } from "react";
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

  useEffect(() => {
    if (!isInAppOverlayActive()) {
      setReady(true);
      return;
    }
    const onDismiss = () => setReady(true);
    window.addEventListener(IN_APP_DISMISSED_EVENT, onDismiss, { once: true });
    return () => window.removeEventListener(IN_APP_DISMISSED_EVENT, onDismiss);
  }, []);

  if (!ready) {
    return (
      <div className="w-full h-full bg-[#150810] flex items-center justify-center text-xs tracking-widest uppercase text-[#d9b872]/60">
        L&apos;AMOUR
      </div>
    );
  }

  return (
    <iframe
      src={src}
      className="w-full h-full border-0 absolute inset-0 z-0"
      title={title}
      allow="autoplay; fullscreen; camera; microphone; xr-spatial-tracking"
      allowFullScreen
    />
  );
}

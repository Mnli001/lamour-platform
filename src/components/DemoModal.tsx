"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Tier } from "../lib/schema";
import { trackEvent, trackStep } from "../lib/analytics";

type WebkitFullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type WebkitFullscreenDialog = HTMLDialogElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

/** The pill comes by itself when an example never says that its lights are on. */
const PILL_LATEST_MS = 20_000;

const TIER_LABELS: Record<Tier, string> = { "1d": "1D Цомог", "2d": "2D Музей", "3d": "3D Ордон" };

/** `onTry` keeps the version being looked at (and the names typed on the home page) for /try. */
export default function DemoModal({ tier, onTry, onClose }: { tier: Tier; onTry: (t: Tier) => void; onClose: () => void }) {
  const [activeTier, setActiveTier] = useState<Tier>(tier);
  /** the way to one's own museum waits until the example has shown its lights */
  const [opened, setOpened] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const box = useRef<HTMLDialogElement>(null);
  const src = `/templates/${activeTier}.html?demo=1`;

  useEffect(() => {
    setActiveTier(tier);
  }, [tier]);

  useEffect(() => {
    if (opened) return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.source === frame.current?.contentWindow && e.data?.type === "lamour-moment" && e.data.name === "opened") setOpened(true);
    };
    const latest = setTimeout(() => setOpened(true), PILL_LATEST_MS);
    window.addEventListener("message", onMessage);
    return () => {
      clearTimeout(latest);
      window.removeEventListener("message", onMessage);
    };
  }, [opened]);

  useEffect(() => {
    const dialog = box.current;
    if (dialog && !dialog.open) {
      try {
        dialog.showModal();
      } catch {
        dialog.setAttribute("open", "");
      }
    }
    return () => {
      if (dialog?.open) {
        try {
          dialog.close();
        } catch {
          dialog.removeAttribute("open");
        }
      }
    };
  }, []);

  useEffect(() => {
    const syncFullscreen = () => {
      const doc = document as WebkitFullscreenDocument;
      setIsFullscreen(Boolean(document.fullscreenElement || doc.webkitFullscreenElement));
    };
    syncFullscreen();
    document.addEventListener("fullscreenchange", syncFullscreen);
    document.addEventListener("webkitfullscreenchange", syncFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      document.removeEventListener("webkitfullscreenchange", syncFullscreen);
    };
  }, []);

  async function exitFullscreenIfNeeded() {
    const doc = document as WebkitFullscreenDocument;
    if (document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen().catch(() => {});
    } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
      try {
        await doc.webkitExitFullscreen();
      } catch {}
    }
  }

  async function handleClose() {
    await exitFullscreenIfNeeded();
    // closed while still on the page, so the browser gives the focus back to the button that opened it
    if (box.current?.open) box.current.close();
    onClose();
  }

  async function toggleFullscreen() {
    if (isFullscreen) {
      await exitFullscreenIfNeeded();
      return;
    }
    const dialog = box.current as WebkitFullscreenDialog | null;
    if (!dialog) {
      location.assign(src);
      return;
    }
    try {
      if (dialog.requestFullscreen) {
        await dialog.requestFullscreen();
        return;
      }
      if (dialog.webkitRequestFullscreen) {
        await dialog.webkitRequestFullscreen();
        return;
      }
      location.assign(src);
    } catch {
      location.assign(src);
    }
  }

  return (
    <dialog
      ref={box}
      onCancel={(e) => {
        e.preventDefault();
        void handleClose();
      }}
      onClick={(e) => {
        if (e.target === box.current) void handleClose();
      }}
      aria-label="Музейн интерактив жишээ"
      className="museum-dialog"
    >
      <header className="flex h-[3.25rem] items-center justify-between gap-2 bg-wall px-2 sm:px-5">
        <div role="group" className="flex items-center sm:gap-3" aria-label="Загвар сонгох">
          {(["1d", "2d", "3d"] as Tier[]).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={activeTier === t}
              aria-label={TIER_LABELS[t]}
              onClick={() => { setActiveTier(t); trackStep("example", { t }); }}
              className={`h-11 min-w-11 cursor-pointer px-1.5 text-[0.9375rem] transition-colors sm:px-2.5 ${activeTier === t ? "text-gilt-hi" : "text-mute hover:text-ivory"}`}
            >
              {t.toUpperCase()}
              <span className="hidden sm:inline">{TIER_LABELS[t].slice(2)}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 sm:gap-4">
          <button type="button" onClick={() => void toggleFullscreen()} className="hidden min-h-11 cursor-pointer text-sm text-mute hover:text-ivory lg:block">
            {isFullscreen ? "Бүтэн дэлгэцээс гарах" : "Бүтэн дэлгэц"}
          </button>
          <Link
            href="/try"
            inert={!opened}
            onClick={() => {
              onTry(activeTier);
              trackEvent("demo_to_studio", { tier: activeTier });
            }}
            className={`btn btn-gilt min-h-11 whitespace-nowrap px-4 text-sm transition-opacity duration-500 sm:px-5 ${opened ? "" : "opacity-0"}`}
          >
            Үнэгүй турших
          </Link>
          <button type="button" onClick={() => void handleClose()} aria-label="Жишээг хаах" className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center text-blush hover:text-ivory">
            <svg width="20" height="20" viewBox="0 0 22 22" fill="none" aria-hidden="true"><path d="M5 5L17 17M17 5L5 17" stroke="currentColor" strokeWidth="1.5" /></svg>
          </button>
        </div>
      </header>
      <iframe
        ref={frame}
        key={activeTier}
        title="Музейгээр аялах"
        src={src}
        allow="autoplay; fullscreen"
        onLoad={(e) => {
          try {
            e.currentTarget.contentWindow?.focus();
          } catch {}
        }}
      />
    </dialog>
  );
}

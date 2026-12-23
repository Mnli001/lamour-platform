"use client";

import { useEffect, useRef, useState } from "react";
import type { Frame } from "@/lib/schema";
import { photoQuestion } from "./studio/constants";
import type { LocalPreview } from "./studio/useMediaUpload";

export interface TryPhoto {
  index: number;
  frame: Frame;
  preview?: LocalPreview;
  /** 0..100 while the file is on its way */
  progress?: number;
  failed: boolean;
}

/**
 * The chosen photos in one row, whole and in their own shape. Each comes up out of the dark as it uploads;
 * under the row there is one question about the photo that is picked, and leaving it empty is just as easy.
 */
export default function TryPhotos({ items, ready, onWords, onRemove, onRetry, onAdd }: {
  items: TryPhoto[];
  ready: number;
  onWords: (index: number, text: string) => void;
  onRemove: (index: number) => void;
  onRetry: (index: number) => void;
  onAdd: () => void;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const [quiet, setQuiet] = useState(false);
  const row = useRef<HTMLUListElement>(null);
  const at = items.find((i) => i.index === picked) ?? items[0];
  const order = items.indexOf(at);
  const uploading = items.filter((i) => i.progress !== undefined);
  const failed = items.filter((i) => i.failed).length;

  // the first photos slide into view once, so nobody has to look for them behind the button
  useEffect(() => {
    row.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, []);

  function choose(index: number) {
    setPicked(index);
    setQuiet(false);
    row.current?.querySelector(`[data-photo="${index}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  /** To the next photo; after the last one the question goes away until a photo is touched again. */
  function next() {
    const following = items[order + 1];
    if (following) choose(following.index);
    else setQuiet(true);
  }

  return (
    <div className="rise-in mt-4">
      <ul ref={row} aria-label="Оруулсан зураг, бичлэг" className="no-scrollbar -mx-5 -mb-4 flex snap-x scroll-mt-24 scroll-mb-28 scroll-px-5 items-end gap-3 overflow-x-auto px-5 pt-1 pb-5 lg:-mx-3 lg:px-3">
        {items.map(({ index, frame, preview, progress, failed: broken }, i) => {
          const src = preview?.url || frame.mediaUrl || "";
          const isVideo = (preview?.type || frame.mediaType) === "video";
          const busy = progress !== undefined;
          const chosen = at?.index === index && !quiet;
          const picture = "block h-auto w-auto min-h-16 min-w-16 max-h-[148px] max-w-[calc(100vw-2.5rem)] lg:max-w-[360px]";
          return (
            <li key={index} data-photo={index} className="shrink-0 snap-center">
              <button
                type="button"
                onClick={() => (broken ? onRetry(index) : choose(index))}
                aria-pressed={chosen}
                aria-label={broken ? `${i + 1}-р зураг орсонгүй. Дахин оруулах` : `${i + 1}-р зураг`}
                data-lit={!busy && !broken}
                className={`lamp lamp-small block cursor-pointer rounded-lg ${chosen ? "outline outline-1 outline-offset-[3px] outline-gilt-hi/80" : ""}`}
              >
                {isVideo ? (
                  <video src={`${src}#t=0.1`} muted playsInline preload="metadata" className={picture} />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={src} alt="" className={picture} />
                )}
                <span className="lamp-shade absolute inset-0" style={busy ? { opacity: 0.75 * (1 - progress / 100), transitionDuration: "0.3s" } : undefined} />
              </button>
              <span className="mt-1.5 flex h-1.5 items-center justify-end" aria-hidden="true">
                {busy ? (
                  <span className="block h-px w-full overflow-hidden bg-gilt/20">
                    <span className="block h-full origin-left bg-gilt-hi transition-transform duration-300" style={{ transform: `scaleX(${progress / 100})` }} />
                  </span>
                ) : (
                  frame.desc.trim() && <span className="h-1.5 w-1.5 rounded-full bg-gilt" />
                )}
              </span>
              {busy && <span className="sr-only">{`${i + 1}-р зураг ${progress}%`}</span>}
            </li>
          );
        })}
        {items.length < 12 && (
          <li className="mb-3 shrink-0 self-center">
            <button type="button" onClick={onAdd} aria-label="Зураг нэмэх" className="flex h-24 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg text-sm text-blush hover:text-gilt-hi">
              <span className="font-display text-3xl leading-none text-gilt-hi" aria-hidden="true">+</span>
              Нэмэх
            </button>
          </li>
        )}
      </ul>

      {/* what happens to the lights, said once */}
      <p role="status" className="mt-1 text-sm text-blush">
        {uploading.length ? "Гэрэл асааж байна…" : failed ? `${failed === 1 ? "Нэг" : failed} зураг орсонгүй. Дээр нь дарж дахин оруулаарай.` : `${ready} гэрэл аслаа.`}
      </p>

      {at && !quiet && !at.failed && (
        <div key={at.index} className="rise-in mt-2.5">
          <input
            value={at.frame.desc}
            onChange={(e) => onWords(at.index, e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              e.currentTarget.blur();
              next();
            }}
            maxLength={300}
            autoComplete="off"
            enterKeyHint="next"
            aria-label={`${order + 1}-р зураг: ${photoQuestion(at.index)}`}
            placeholder={photoQuestion(at.index)}
            className="h-12 w-full border-b border-gilt/35 bg-transparent font-display text-xl italic text-ivory outline-none transition-colors placeholder:text-blush/60 focus:border-gilt-hi"
          />
          <div className="flex min-h-11 items-center justify-between gap-3 text-sm text-mute">
            <span className="mr-auto">Нэг өгүүлбэр ч болно.</span>
            <button type="button" onClick={next} className="min-h-11 shrink-0 cursor-pointer whitespace-nowrap px-1 text-blush link-quiet hover:text-gilt-hi">
              {at.frame.desc.trim() ? "Болсон" : "Үггүй үлдээе"}
            </button>
            {at.progress === undefined && (
              <button type="button" onClick={() => onRemove(at.index)} aria-label={`${order + 1}-р зургийг хасах`} className="min-h-11 shrink-0 cursor-pointer whitespace-nowrap px-1 text-blush link-quiet hover:text-gilt-hi">
                Хасах
              </button>
            )}
          </div>
        </div>
      )}
      {at?.failed && (
        <button type="button" onClick={() => onRemove(at.index)} className="min-h-11 cursor-pointer text-sm text-blush link-quiet hover:text-gilt-hi">
          Энэ зургийг хасах
        </button>
      )}
    </div>
  );
}

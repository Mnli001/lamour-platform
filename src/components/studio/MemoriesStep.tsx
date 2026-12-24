import { memo, useCallback, useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { Frame, MuseumData, Sculpture } from "@/lib/schema";
import { ownFrame } from "@/lib/feel.mjs";
import { TEXT_LIMITS } from "@/lib/museum-contract.mjs";
import ClosedRow from "../ClosedRow";
import { NightPalace, worldPlate } from "../NightPalace";
import { DEFAULT_SCULPT, input, MEDIA_ACCEPT, photoQuestion } from "./constants";
import { patchFrame } from "./logic";
import type { LocalPreview } from "./useMediaUpload";
import { LimitCount, StepButtons, StepTitle } from "./steps";

type SetDraft = Dispatch<SetStateAction<MuseumData>>;

/** What stands in a frame right now: the uploaded file, or the one on its way. */
function mediaOf(frame: Frame, local: LocalPreview | undefined) {
  return frame.mediaUrl ? { src: frame.mediaUrl, isVideo: frame.mediaType === "video" } : { src: local?.url ?? "", isVideo: local?.type === "video" };
}

/**
 * One photo on the wall, whole, at the height of its row. Its shape is known once it has loaded: it starts at 4:5 and
 * fades in. Memoised: a change in one frame leaves the others alone.
 */
const Tile = memo(function Tile({ idx, frame, local, pct, failed, onOpen }: {
  idx: number;
  frame: Frame;
  local: LocalPreview | undefined;
  pct: number | undefined;
  failed: boolean;
  onOpen: (idx: number) => void;
}) {
  const { src, isVideo } = mediaOf(frame, local);
  const [shape, setShape] = useState({ src: "", ratio: 0.8, broken: false });
  const seen = shape.src === src;
  const busy = pct !== undefined;
  const own = ownFrame(frame);
  const words = own.title || own.desc;
  // a very wide or very tall picture would push its whole row out of shape
  const measured = (w: number, h: number) => setShape({ src, ratio: Math.min(2.4, Math.max(0.5, w / h || 0.8)), broken: false });
  const ratio = src ? (seen ? shape.ratio : 0.8) : 1.25;
  const media = `absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${seen && !shape.broken ? "" : "opacity-0"}`;

  return (
    <button
      type="button"
      onClick={() => onOpen(idx)}
      aria-label={failed ? `${idx + 1}-р зураг орсонгүй. Дахин оруулах` : `${idx + 1}-р дурсамж${words ? `: ${words}` : ""}`}
      data-lit={!busy && !failed}
      style={{ flexGrow: ratio, flexBasis: `calc(var(--row) * ${ratio.toFixed(3)})`, aspectRatio: ratio }}
      className="lamp lamp-small block min-w-0 cursor-pointer rounded-lg text-left"
    >
      {src ? (
        isVideo ? (
          <video
            src={`${src}#t=0.1`}
            muted
            playsInline
            preload="metadata"
            onLoadedMetadata={(e) => measured(e.currentTarget.videoWidth, e.currentTarget.videoHeight)}
            onError={() => setShape({ src, ratio: 0.8, broken: true })}
            className={media}
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt=""
            onLoad={(e) => measured(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)}
            onError={() => setShape({ src, ratio: 0.8, broken: true })}
            className={media}
          />
        )
      ) : (
        <span className="absolute inset-0 line-clamp-4 p-3 font-display text-[1.0625rem] italic leading-snug text-ivory [overflow-wrap:anywhere]">{own.desc || own.title}</span>
      )}
      {isVideo && !busy && !failed && (
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="absolute bottom-2 left-2 text-ivory drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
          <path d="M2.5 1.2v9.6L10.5 6z" fill="currentColor" />
        </svg>
      )}
      {/* the picture comes up out of the dark as its file arrives */}
      <span className="lamp-shade pointer-events-none absolute inset-0" style={busy ? { opacity: 0.75 * (1 - pct / 100), transitionDuration: "0.3s" } : undefined} />
      {busy && (
        <span className="absolute inset-x-0 bottom-0 block h-0.5 bg-gilt/20">
          <span className="block h-full origin-left bg-gilt-hi transition-transform duration-300" style={{ transform: `scaleX(${pct / 100})` }} />
        </span>
      )}
      {failed ? (
        <span className="absolute inset-0 flex items-center justify-center p-2 text-center text-sm leading-snug text-ivory">Дахин оруулах</span>
      ) : (
        shape.broken && seen && !busy && <span className="absolute inset-0 flex items-center justify-center p-2 text-center text-[0.8125rem] leading-snug text-blush">Энэ зураг харагдсангүй</span>
      )}
      {src && words && <span aria-hidden="true" className="absolute bottom-2 right-2 h-1.5 w-1.5 rounded-full bg-gilt-hi shadow-[0_0_6px_1px_rgba(10,3,6,0.9)]" />}
    </button>
  );
});

/** One memory, large, with the one question about it. Everything else about it is a quiet row. */
function MemorySheet({ idx, frame, local, pct, onFile, onRemove, onChange, onClose }: {
  idx: number;
  frame: Frame;
  local: LocalPreview | undefined;
  pct: number | undefined;
  onFile: (idx: number, file: File) => void;
  onRemove: (idx: number) => void;
  onChange: (idx: number, patch: Partial<Frame>) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { src, isVideo } = mediaOf(frame, local);
  // sentences the studio itself once put here are not shown as the couple's; whatever is typed now stays as typed
  const [typed, setTyped] = useState<{ title?: true; desc?: true }>({});
  const known = ownFrame(frame);
  const own = { title: typed.title || known.title ? frame.title : "", desc: typed.desc || known.desc ? frame.desc : "", date: known.date || (typed.title || typed.desc ? frame.date : "") };
  const write = (key: "title" | "desc", text: string) => {
    setTyped((t) => ({ ...t, [key]: true }));
    onChange(idx, { [key]: text });
  };
  const id = `memory-${idx}`;

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const row = "row cursor-pointer focus-within:text-gilt-hi";
  const media = "mx-auto block h-auto max-h-[44svh] w-auto max-w-full rounded-lg object-contain lg:max-h-[52svh]";
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
      aria-labelledby={`${id}-q`}
      className="sheet-dialog memory-sheet"
    >
      <div className="px-5 pt-3 sm:px-7">
        <div className="flex justify-end">
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Хаах" className="-mr-2.5 flex h-11 w-11 cursor-pointer items-center justify-center text-blush hover:text-ivory">
            <svg width="20" height="20" viewBox="0 0 22 22" fill="none" aria-hidden="true"><path d="M5 5L17 17M17 5L5 17" stroke="currentColor" strokeWidth="1.5" /></svg>
          </button>
        </div>
        {src && (
          <div className="relative">
            {isVideo ? (
              <video key={src} src={`${src}#t=0.1`} controls playsInline preload="metadata" className={media} onLoadedMetadata={(e) => { e.currentTarget.volume = 0.36; }} />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={src} alt={own.title || "Сонгосон зураг"} className={media} />
            )}
          </div>
        )}

        <label id={`${id}-q`} htmlFor={`${id}-desc`} className="mt-4 block text-[0.9375rem] text-balance text-blush">{photoQuestion(idx)}</label>
        <textarea
          id={`${id}-desc`}
          rows={2}
          value={own.desc}
          maxLength={TEXT_LIMITS.desc}
          onChange={(e) => write("desc", e.target.value)}
          placeholder="Нэг өгүүлбэр ч болно. Үггүй үлдээж ч болно."
          className="mt-1 w-full resize-none border-b border-gilt/35 bg-transparent py-2 font-display text-[1.3125rem] italic leading-snug text-ivory outline-none transition-colors [field-sizing:content] placeholder:text-base placeholder:not-italic placeholder:text-mute focus:border-gilt-hi"
        />
        <LimitCount value={own.desc} max={TEXT_LIMITS.desc} />

        <div className="mt-3 [&>.row:first-child]:border-t-0">
          <label className={row}>
            <span>Нэр өгөх</span>
            <input
              type="text"
              value={own.title}
              maxLength={TEXT_LIMITS.title}
              onChange={(e) => write("title", e.target.value)}
              placeholder="заавал биш"
              className="h-12 min-w-0 flex-1 bg-transparent text-right text-base text-ivory outline-none placeholder:text-mute"
            />
          </label>
          <label className={row}>
            <span>Огноо</span>
            <span className="relative flex h-12 w-44 items-center justify-end">
              <input
                type="date"
                value={own.date}
                max="2100-12-31"
                onChange={(e) => onChange(idx, { date: e.target.value })}
                className={`date-quiet peer h-full w-full bg-transparent text-right text-base outline-none [color-scheme:dark] focus:text-ivory ${own.date ? "text-ivory" : "text-transparent"}`}
              />
              {!own.date && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 flex items-center text-gilt-hi peer-focus:hidden">Сонгох</span>}
            </span>
          </label>
          <label className={`${row} ${pct === undefined ? "" : "pointer-events-none opacity-60"}`}>
            <span>{pct !== undefined ? "Гэрэл асааж байна…" : src ? "Солих" : "Зураг нэмэх"}</span>
            <input
              type="file"
              accept={MEDIA_ACCEPT}
              disabled={pct !== undefined}
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) onFile(idx, file);
              }}
            />
          </label>
          <button
            type="button"
            disabled={pct !== undefined}
            onClick={() => {
              if (src) onRemove(idx);
              else onChange(idx, { title: "", desc: "", date: "" });
              dialog.current?.close();
            }}
            className={`${row} disabled:opacity-60`}
          >
            Хасах
          </button>
        </div>
        <div className="sheet-foot">
          <button type="button" onClick={() => dialog.current?.close()} className="btn btn-gilt min-h-14 w-full px-6 text-base">Болсон</button>
        </div>
      </div>
    </dialog>
  );
}

/** A name and a line for one sculpture. Our own sample words are left out: they are not the couple's. */
function SculptureFields({ n, sculpt, stock, onChange }: { n: number; sculpt: Sculpture; stock?: Sculpture; onChange: (patch: { title?: string; desc?: string }) => void }) {
  const [typed, setTyped] = useState<{ title?: true; desc?: true }>({});
  const field = (key: "title" | "desc", label: string, placeholder: string) => {
    const value = typed[key] || sculpt[key] !== stock?.[key] ? sculpt[key] : "";
    return (
      <>
        <input
          type="text"
          value={value}
          maxLength={TEXT_LIMITS[key]}
          onChange={(e) => {
            setTyped((t) => ({ ...t, [key]: true }));
            onChange({ [key]: e.target.value });
          }}
          aria-label={label}
          placeholder={placeholder}
          className={input}
        />
        <LimitCount value={value} max={TEXT_LIMITS[key]} />
      </>
    );
  };
  return (
    <div className="space-y-2">
      {field("title", `${n}-р баримлын нэр`, `${n}-р баримлын нэр`)}
      {field("desc", `${n}-р баримлын үг`, "Тэнд бичих үг")}
    </div>
  );
}

/** Chooses several files at once; they go into the free frames in the order of the wall. */
function AddFiles({ onBatch, className, children }: { onBatch: (files: FileList | null) => void; className: string; children: ReactNode }) {
  return (
    <label className={`relative cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-gilt-hi ${className}`}>
      {children}
      <input
        type="file"
        multiple
        accept={MEDIA_ACCEPT}
        className="sr-only"
        onChange={(e) => {
          onBatch(e.target.files);
          e.target.value = "";
        }}
      />
    </label>
  );
}

/** Step 3: the couple's photos as one lit wall, then the 3 sculptures and the voice as closed rows. */
export default function MemoriesStep({
  draft, setDraft, uploadingFrames, localPreviews, failedFrames, onFile, onBatch, onRetry, onRemove, setStep, isPublished, speechSection,
}: {
  draft: MuseumData;
  setDraft: SetDraft;
  uploadingFrames: Record<number, number>;
  localPreviews: Record<number, LocalPreview>;
  failedFrames: Record<number, File>;
  onFile: (idx: number, file: File) => void;
  onRetry: (idx: number) => void;
  onBatch: (files: FileList | null) => void;
  onRemove: (idx: number) => void;
  setStep: (n: number) => void;
  isPublished: boolean;
  speechSection?: ReactNode;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const onChange = useCallback((idx: number, patch: Partial<Frame>) => setDraft((p) => patchFrame(p, idx, patch)), [setDraft]);
  const failedRef = useRef(failedFrames);
  failedRef.current = failedFrames;
  const onOpen = useCallback((idx: number) => (failedRef.current[idx] ? onRetry(idx) : setOpen(idx)), [onRetry]);

  // frames keep their own numbers: the wall only leaves the empty ones out
  const shown = draft.frames.flatMap((frame, idx) => {
    const own = ownFrame(frame);
    return frame.mediaUrl || localPreviews[idx] || own.title || own.desc ? [idx] : [];
  });
  const free = draft.frames.some((f, idx) => !f.mediaUrl && !localPreviews[idx]);
  const uploading = Object.keys(uploadingFrames).length > 0;
  const failed = Object.keys(failedFrames).map(Number);

  return (
    <div className="space-y-6">
      <StepTitle title="Та хоёрын дурсамж" />

      {shown.length === 0 ? (
        <AddFiles onBatch={onBatch} className="isolate flex h-[40svh] min-h-64 flex-col items-center justify-end overflow-hidden rounded-[1.25rem] px-6 pb-7 text-center">
          <span className="absolute inset-0 -z-10">
            <NightPalace glow={0.18} plate={worldPlate(draft.tier)} />
            <span className="night-dusk absolute inset-0" />
          </span>
          <span className="font-display text-[1.75rem] leading-tight text-balance text-ivory [text-shadow:0_2px_24px_rgba(10,3,6,0.9)]">Дуртай гурван зургаасаа эхлээрэй.</span>
          <span className="btn btn-line mt-4 !bg-wall-deep/60 px-7 text-base">Зураг нэмэх</span>
        </AddFiles>
      ) : (
        <div className="memory-wall" data-few={shown.length <= 4 || undefined}>
          {shown.map((idx) => (
            <Tile key={idx} idx={idx} frame={draft.frames[idx]} local={localPreviews[idx]} pct={uploadingFrames[idx]} failed={Boolean(failedFrames[idx])} onOpen={onOpen} />
          ))}
          {free ? (
            <AddFiles onBatch={onBatch} className="flex min-h-[var(--row)] min-w-24 basis-24 flex-col items-center justify-center gap-1 rounded-lg text-sm text-blush transition-colors hover:text-gilt-hi">
              <span className="font-display text-3xl leading-none text-gilt-hi" aria-hidden="true">+</span>
              Зураг нэмэх
            </AddFiles>
          ) : null}
        </div>
      )}

      <div className="!mt-3 text-sm leading-relaxed text-mute">
        <p role="status">
          {uploading ? "Гэрэл асааж байна…" : failed.length ? `${failed.length === 1 ? "Нэг" : failed.length} зураг орсонгүй. Дээр нь дарж дахин оруулаарай.` : shown.length ? "Зураг дээрээ дарж үгээ бичээрэй." : ""}{" "}
          {!uploading && failed.length > 0 && (
            <button type="button" onClick={() => failed.forEach(onRemove)} className="min-h-11 cursor-pointer px-1 text-blush link-quiet hover:text-gilt-hi">Хасах</button>
          )}
        </p>
        {free && <p>12 хүртэл зураг, эсвэл 20 секунд, 35 МБ хүртэлх бичлэг.</p>}
      </div>

      <div>
        <ClosedRow label="Танхимын гурван баримал">
          <p className="text-sm leading-relaxed text-mute">Баримал бүрд өөрийн үгээ үлдээж болно. Хоосон орхивол юу ч бичигдэхгүй.</p>
          <div className="mt-4 space-y-5">
            {draft.sculpt.map((sculpt, sIdx) => (
              <SculptureFields
                key={sIdx}
                n={sIdx + 1}
                sculpt={sculpt}
                stock={DEFAULT_SCULPT[sIdx]}
                onChange={(patch) =>
                  setDraft((p) => {
                    const sc = [...p.sculpt];
                    sc[sIdx] = { ...sc[sIdx], ...patch };
                    return { ...p, sculpt: sc };
                  })
                }
              />
            ))}
          </div>
        </ClosedRow>
        {speechSection}
      </div>

      <StepButtons quiet={isPublished} back={() => setStep(2)} next={() => setStep(4)} />

      {open !== null && draft.frames[open] && (
        <MemorySheet
          key={open}
          idx={open}
          frame={draft.frames[open]}
          local={localPreviews[open]}
          pct={uploadingFrames[open]}
          onFile={onFile}
          onRemove={onRemove}
          onChange={onChange}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

import { memo, useCallback, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { Frame, MuseumData } from "@/lib/schema";
import { DEFAULT_FRAME_DESC, FINE_ART_PRESETS, MEDIA_ACCEPT } from "./constants";
import { fillFineArt, patchFrame } from "./logic";
import type { LocalPreview } from "./useMediaUpload";
import { LimitCount, StepButtons, StepTitle } from "./steps";
import { TEXT_LIMITS } from "@/lib/museum-contract.mjs";

type SetDraft = Dispatch<SetStateAction<MuseumData>>;

/**
 * One memory frame. Memoised: typing in one frame re-renders that frame only, not all twelve
 * (the other frames keep their object identity and the callbacks are stable).
 */
const FrameCard = memo(function FrameCard({
  idx, frame, localPrev, pct, onFile, onRemove, onChange,
}: {
  idx: number;
  frame: Frame;
  localPrev: LocalPreview | undefined;
  pct: number | undefined;
  onFile: (idx: number, file: File) => void;
  onRemove: (idx: number) => void;
  onChange: (idx: number, patch: Partial<Frame>) => void;
}) {
  const previewSrc = frame.mediaUrl || localPrev?.url || "";
  const previewType = frame.mediaUrl ? frame.mediaType : localPrev?.type;
  const isUploading = typeof pct === "number";

  return (
    <div className="p-4 bg-black/40 border border-white/10 space-y-3">
      <div className="flex items-center justify-between text-xs">
        <span className="font-bold text-[#d9b872]">Жааз #{idx + 1}</span>
        {isUploading ? (
          <span className="text-[#d9b872] font-semibold">Хуулж байна {pct}%</span>
        ) : frame.mediaUrl ? (
          <span className="text-emerald-400">Хуулагдсан</span>
        ) : null}
      </div>

      {/* Preview Thumbnail */}
      <div className="relative h-36 bg-black/60 border border-dashed border-white/20 overflow-hidden flex items-center justify-center">
        {previewSrc ? (
          previewType === "video" ? (
            <video src={previewSrc} muted playsInline className="w-full h-full object-cover" />
          ) : (
            <img src={previewSrc} alt={frame.title} className="w-full h-full object-cover" />
          )
        ) : (
          <div className="text-center p-2 text-[#b39a93]">
            <span className="text-xl"></span>
            <div className="text-[11px] mt-1">Зураг эсвэл 20с бичлэг</div>
          </div>
        )}
        {isUploading && (
          <div className="absolute inset-x-0 bottom-0 h-1.5 bg-black/70">
            <div className="h-full bg-gradient-to-r from-[#d9b872] to-[#ead49b] transition-all duration-150" style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>

      {/* Always-visible Touch-friendly Upload & Remove Buttons */}
      <div className="flex items-center gap-2">
        <label className={`flex-1 py-2 px-3 text-center text-xs font-semibold cursor-pointer transition ${
          isUploading
            ? "bg-white/10 text-[#b39a93] pointer-events-none"
            : "bg-[#d9b872]/15 text-[#ead49b] border border-[#d9b872]/35 hover:bg-[#d9b872]/25 active:scale-[0.98]"
        }`}>
          <span>{isUploading ? `Хуулж байна (${pct}%)...` : previewSrc ? "Файл солих" : "Зураг / бичлэг сонгох"}</span>
          <input
            type="file"
            accept={MEDIA_ACCEPT}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) onFile(idx, file);
            }}
            disabled={isUploading}
          />
        </label>
        {previewSrc && !isUploading && (
          <button
            type="button"
            onClick={() => onRemove(idx)}
            className="py-2 px-3 text-xs font-semibold bg-white/5 text-[#b39a93] border border-white/10 hover:text-rose-300 hover:border-rose-400/30 transition"
            title="Устгах"
          >
            Устгах
          </button>
        )}
      </div>

      <input
        type="text"
        value={frame.title}
        maxLength={TEXT_LIMITS.title}
        onChange={(e) => onChange(idx, { title: e.target.value })}
        placeholder="Гарчиг"
        aria-label={`${idx + 1}-р жаазны гарчиг`}
        className="w-full bg-black/50 border border-white/10 px-2.5 py-1.5 text-xs text-[#f4ede1]"
      />
      <LimitCount value={frame.title} max={TEXT_LIMITS.title} />

      <input
        type="date"
        value={frame.date}
        max="2100-12-31"
        aria-label={`${idx + 1}-р жаазны огноо`}
        onChange={(e) => onChange(idx, { date: e.target.value })}
        className="w-full bg-black/50 border border-white/10 px-2.5 py-1.5 text-xs text-ivory [color-scheme:dark]"
      />

      <textarea
        rows={2}
        aria-label={`${idx + 1}-р жаазны тайлбар`}
        value={frame.desc}
        maxLength={TEXT_LIMITS.desc}
        onChange={(e) => onChange(idx, { desc: e.target.value })}
        placeholder="Тайлбар"
        className="w-full bg-black/50 border border-white/10 px-2.5 py-1.5 text-xs text-[#e3c2ba]"
      />
      <LimitCount value={frame.desc} max={TEXT_LIMITS.desc} />
    </div>
  );
});

/** Step 3: the 12 memory frames (media, title, date, text) and the 3 sculptures. */
export default function MemoriesStep({
  draft, setDraft, uploadingFrames, localPreviews, onFile, onBatch, onRemove, setStep, speechSection,
}: {
  draft: MuseumData;
  setDraft: SetDraft;
  uploadingFrames: Record<number, number>;
  localPreviews: Record<number, LocalPreview>;
  onFile: (idx: number, file: File) => void;
  onBatch: (files: FileList | null) => void;
  onRemove: (idx: number) => void;
  setStep: (n: number) => void;
  speechSection?: ReactNode;
}) {
  const onChange = useCallback((idx: number, patch: Partial<Frame>) => setDraft((p) => patchFrame(p, idx, patch)), [setDraft]);

  return (
    <div className="space-y-6">
      <StepTitle
        title="12 зураг & 3 баримал"
        sub="Заавал 12-ууланг нь бөглөх албагүй — 3–6 зураг оруулахад л гоё харагдана. Зураг өөрөө хэмжээгээ багасгаад хурдан орно."
      />

      {/* Quick Batch Actions: Multi-upload & Fine-Art Auto-Fill */}
      <div className="p-4 bg-gradient-to-r from-[#d9b872]/12 via-[#2a0e14] to-black/40 border border-[#d9b872]/35 flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3 shadow-lg">
        <div className="space-y-1">
          <div className="text-xs font-bold text-[#ead49b] flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#d9b872]" />
            <span>Бөөнөөр нь хурдан оруулах</span>
          </div>
          <p className="text-[11.5px] text-[#b39a93] leading-normal">
            Олон зураг зэрэг сонгож оруулаад, хоосон үлдсэн жаазуудад бэлэн тайлбар тавьж болно.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="px-3.5 py-2 text-xs font-bold bg-[#d9b872] text-[#1d090d] hover:brightness-105 transition cursor-pointer flex items-center gap-1.5 shadow">
            <span>Олон зураг зэрэг сонгох</span>
            <input
              type="file"
              multiple
              accept={MEDIA_ACCEPT}
              className="hidden"
              onChange={(e) => {
                onBatch(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => setDraft((p) => ({ ...p, frames: fillFineArt(p.frames, FINE_ART_PRESETS, DEFAULT_FRAME_DESC) }))}
            className="px-3 py-2 text-xs font-semibold bg-white/10 text-[#ead49b] border border-[#d9b872]/35 hover:bg-white/15 transition flex items-center gap-1"
            title="Хоосон жаазуудад бэлэн тайлбар оруулна"
          >
            <span>Бэлэн тайлбар оруулах</span>
          </button>
        </div>
      </div>

      {/* 12 Frames Grid */}
      <div className="space-y-4">
        <div className="text-xs font-bold text-[#d9b872] ">
          12 дурсамжийн зураг / бичлэг
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {draft.frames.map((frame, idx) => (
            <FrameCard
              key={idx}
              idx={idx}
              frame={frame}
              localPrev={localPreviews[idx]}
              pct={uploadingFrames[idx]}
              onFile={onFile}
              onRemove={onRemove}
              onChange={onChange}
            />
          ))}
        </div>
      </div>

      {/* 3 Sculptures */}
      <div className="space-y-4 pt-4 border-t border-white/10">
        <div className="text-xs font-bold text-[#d9b872] ">
          Танхимын 3 баримал
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {draft.sculpt.map((sculpt, sIdx) => {
            const set = (patch: { title?: string; desc?: string }) =>
              setDraft((p) => {
                const sc = [...p.sculpt];
                sc[sIdx] = { ...sc[sIdx], ...patch };
                return { ...p, sculpt: sc };
              });
            return (
              <div key={sIdx} className="p-3.5 bg-black/30 border border-white/10 space-y-2">
                <div className="text-xs font-bold text-[#d9b872]">Баримал #{sIdx + 1}</div>
                <input
                  type="text"
                  value={sculpt.title}
                  maxLength={TEXT_LIMITS.title}
                  onChange={(e) => set({ title: e.target.value })}
                  className="w-full bg-black/50 border border-white/10 px-2 py-1 text-xs text-[#f4ede1]"
                  placeholder="Нэр"
                />
                <LimitCount value={sculpt.title} max={TEXT_LIMITS.title} />
                <input
                  type="text"
                  value={sculpt.desc}
                  maxLength={TEXT_LIMITS.desc}
                  onChange={(e) => set({ desc: e.target.value })}
                  className="w-full bg-black/50 border border-white/10 px-2 py-1 text-xs text-[#e3c2ba]"
                  placeholder="Тайлбар"
                />
                <LimitCount value={sculpt.desc} max={TEXT_LIMITS.desc} />
              </div>
            );
          })}
        </div>
      </div>

      {speechSection}

      <StepButtons back={{ label: "Буцах", onClick: () => setStep(2) }} next={{ label: "Дараах: Шууд урьдчилан үзэх", onClick: () => setStep(4) }} />
    </div>
  );
}

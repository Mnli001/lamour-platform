"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { trackEvent } from "@/lib/analytics";
import { PRICES_MNT, type MuseumData, type Tier } from "@/lib/schema";
import {
  DEFAULT_FRAME_DESC,
  DEFAULT_LETTER,
  DEFAULT_LOOK,
  DEFAULT_SCULPT,
  FINE_ART_PRESETS,
  MEDIA_ACCEPT,
  createDefaultFrames,
} from "./studio/constants";
import { autoSlug, fillFineArt, newEditToken, newMuseumId } from "./studio/logic";
import { useMediaUpload } from "./studio/useMediaUpload";
import { useNotice } from "./studio/useNotice";

const TIERS: { id: Tier; name: string; orig: number; disc: number; badge?: string }[] = [
  { id: "3d", name: "3D Ордон", orig: PRICES_MNT["3d"], disc: Math.round(PRICES_MNT["3d"] * 0.8), badge: "Хамгийн гоё" },
  { id: "2d", name: "2D Музей", orig: PRICES_MNT["2d"], disc: Math.round(PRICES_MNT["2d"] * 0.8) },
  { id: "1d", name: "1D Цомог", orig: PRICES_MNT["1d"], disc: Math.round(PRICES_MNT["1d"] * 0.8) },
];

const fmtMnt = (n: number) => `${n.toLocaleString("en-US")}₮`;

function createInitialDraft(): MuseumData {
  return {
    v: 2,
    id: newMuseumId(),
    tier: "3d",
    slug: "",
    him: "",
    her: "",
    start: "2024-02-14",
    letter: DEFAULT_LETTER,
    creatorRole: "him",
    giftMode: false,
    look: { ...DEFAULT_LOOK },
    frames: fillFineArt(createDefaultFrames(), FINE_ART_PRESETS, DEFAULT_FRAME_DESC),
    sculpt: DEFAULT_SCULPT.map((s) => ({ ...s })),
  };
}

export default function QuickDemoBuilder() {
  const router = useRouter();
  const [draft, setDraft] = useState<MuseumData>(() => createInitialDraft());
  const [editToken, setEditToken] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { notice, notify } = useNotice();

  useEffect(() => {
    setEditToken(newEditToken());
  }, []);

  const { uploadingFrames, localPreviews, uploadBatch, removeMedia, isUploadingAny } = useMediaUpload({
    draft,
    setDraft,
    editToken,
    notify,
  });

  const uploadedFrames = useMemo(
    () =>
      draft.frames
        .map((frame, index) => ({
          index,
          frame,
          preview: localPreviews[index],
          progress: uploadingFrames[index],
        }))
        .filter((item) => Boolean(item.frame.mediaUrl || item.preview || item.progress !== undefined)),
    [draft.frames, localPreviews, uploadingFrames]
  );

  const readyCount = useMemo(() => draft.frames.filter((f) => Boolean(f.mediaUrl)).length, [draft.frames]);

  async function createDemo() {
    if (saving || isUploadingAny) return;
    if (!editToken) {
      notify("error", "Түр хүлээгээд дахин оролдоно уу.");
      return;
    }
    const him = draft.him.trim() || "Анар";
    const her = draft.her.trim() || "Хүслэн";
    if (readyCount === 0) {
      notify("error", "Эхлээд дор хаяж 1 зураг эсвэл бичлэгээ оруулна уу.");
      return;
    }

    setSaving(true);
    try {
      const baseSlug = autoSlug(him, her) || `demo-${draft.id.slice(-5)}`;
      const payloadDraft: MuseumData = {
        ...draft,
        him,
        her,
        slug: baseSlug,
      };

      const attemptSave = async (d: MuseumData) => {
        const res = await fetch("/api/museum", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ draft: d, editToken }),
        });
        const data = await res.json().catch(() => ({}));
        return { res, data };
      };

      let { res, data } = await attemptSave(payloadDraft);
      if (res.status === 409 && typeof data.suggestion === "string" && data.suggestion) {
        ({ res, data } = await attemptSave({ ...payloadDraft, slug: data.suggestion }));
      }
      if (!res.ok) {
        throw new Error(data.error || "Demo үүсгэхэд алдаа гарлаа.");
      }

      trackEvent("try_demo", { tier: payloadDraft.tier, mediaCount: readyCount });
      router.push(`/demo/${encodeURIComponent(payloadDraft.id)}?t=${encodeURIComponent(editToken)}`);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Сүлжээний алдаа гарлаа.");
      setSaving(false);
    }
  }

  return (
    <main className="min-h-[100dvh] wall text-ivory selection:bg-gilt/30">
      <div className="mx-auto max-w-2xl px-4 py-8 sm:py-14">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 mb-9">
          <Link href="/" className="font-display text-2xl tracking-[0.28em] text-gilt-grad">
            L&apos;AMOUR
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-gilt/35 bg-gilt/10 px-3.5 py-1 text-[11px] font-medium tracking-[0.14em] uppercase text-gilt-hi">
            ✦ 15 сек үнэгүй Demo
          </span>
        </div>

        {/* Hero Title */}
        <div className="space-y-3 mb-9">
          <h1 className="font-display font-medium text-4xl sm:text-5xl leading-[1.06] text-ivory">
            Зургаа оруулаад өөрсдийн <span className="italic font-normal text-gilt-grad">3D Ордноо</span> шууд үзээрэй
          </h1>
          <p className="text-sm sm:text-base text-blush/85 leading-relaxed">
            Захиа, дүр тохируулах шаардлагагүй — зөвхөн нэр ба 1–12 зураг/бичлэгээ сонгоод амьд Demo линкээ 15 секундэд авна.
          </p>
        </div>

        {/* Form Card */}
        <div className="lux-card relative overflow-hidden rounded-2xl p-5 sm:p-8 space-y-7">
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gilt-hi/65 to-transparent" aria-hidden="true" />
          {/* Step 1: Names */}
          <div>
            <div className="flex items-center gap-2.5 mb-3">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-gilt/50 bg-wall-deep font-display text-xs text-gilt-hi">
                01
              </span>
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-gilt-hi">
                Та хоёрын нэр
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-xs text-mute mb-1.5">Залуугийн нэр</span>
                <input
                  type="text"
                  maxLength={24}
                  value={draft.him}
                  onChange={(e) => setDraft((d) => ({ ...d, him: e.target.value }))}
                  placeholder="Анар"
                  className="field"
                />
              </label>
              <label className="block">
                <span className="block text-xs text-mute mb-1.5">Бүсгүйн нэр</span>
                <input
                  type="text"
                  maxLength={24}
                  value={draft.her}
                  onChange={(e) => setDraft((d) => ({ ...d, her: e.target.value }))}
                  placeholder="Хүслэн"
                  className="field"
                />
              </label>
            </div>
          </div>

          {/* Step 2: Tier */}
          <div>
            <div className="flex items-center gap-2.5 mb-3">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-gilt/50 bg-wall-deep font-display text-xs text-gilt-hi">
                02
              </span>
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-gilt-hi">
                Хэлбэр сонгох
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {TIERS.map((t) => {
                const active = draft.tier === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDraft((d) => ({ ...d, tier: t.id }))}
                    className={`relative rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                      active
                        ? "border-gilt-hi/70 bg-gilt/14 shadow-[0_0_26px_rgba(216,181,108,0.18)]"
                        : "border-gilt/15 bg-wall-deep/55 hover:border-gilt/40"
                    }`}
                  >
                    {t.badge && (
                      <span className="inline-block mb-1.5 rounded-full bg-gradient-to-b from-[#f4e2b4] to-[#cfa758] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-[#19080c]">
                        {t.badge}
                      </span>
                    )}
                    <div className="text-sm font-semibold text-ivory">{t.name}</div>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <span className="text-xs font-bold text-gilt-hi tabular-nums">{fmtMnt(t.disc)}</span>
                      <span className="text-[10.5px] text-mute line-through tabular-nums">{fmtMnt(t.orig)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 3: Batch Media Upload */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-gilt/50 bg-wall-deep font-display text-xs text-gilt-hi">
                  03
                </span>
                <span className="text-xs font-semibold uppercase tracking-[0.18em] text-gilt-hi">
                  Зураг, бичлэгээ сонгох ({readyCount} / 12)
                </span>
              </div>
              {readyCount > 0 && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-xs text-gilt-hi underline underline-offset-4 hover:text-ivory cursor-pointer"
                >
                  + Нэмж оруулах
                </button>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={MEDIA_ACCEPT}
              className="hidden"
              onChange={(e) => {
                void uploadBatch(e.target.files);
                e.target.value = "";
              }}
            />

            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                void uploadBatch(e.dataTransfer.files);
              }}
              className={`rounded-2xl border border-dashed p-6 sm:p-8 text-center transition-all cursor-pointer ${
                dragActive
                  ? "border-gilt-hi bg-gilt/15"
                  : "border-gilt/35 bg-wall-deep/45 hover:border-gilt/70 hover:bg-wall-deep/65"
              }`}
            >
              <div className="mx-auto mb-2.5 flex h-12 w-12 items-center justify-center rounded-full bg-gilt/15 text-2xl text-gilt-hi">
                +
              </div>
              <p className="text-sm sm:text-base font-semibold text-ivory">
                Утаснаасаа 1–12 зураг, бичлэгээ зэрэг сонгох
              </p>
              <p className="mt-1 text-xs text-mute">
                Зураг (JPG/PNG/WebP) болон 20 секунд хүртэлх богино бичлэг (MP4) · Автоматаар жаазанд өлгөнө
              </p>
            </div>

            {uploadedFrames.length > 0 && (
              <div className="mt-4 grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                {uploadedFrames.map(({ index, frame, preview, progress }) => {
                  const src = preview?.url || frame.mediaUrl || "";
                  const isVideo = (preview?.type || frame.mediaType) === "video";
                  const busy = progress !== undefined;
                  return (
                    <div
                      key={index}
                      className="relative aspect-square rounded-xl overflow-hidden border border-white/15 bg-black/60"
                    >
                      {src &&
                        (isVideo ? (
                          <video src={src} muted playsInline className="h-full w-full object-cover" />
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={src} alt={`Дурсамж ${index + 1}`} className="h-full w-full object-cover" />
                        ))}

                      {busy ? (
                        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/65 px-2 text-center">
                          <span className="text-xs font-bold text-gilt-hi tabular-nums">{progress}%</span>
                          <div className="mt-1.5 h-1 w-full rounded-full bg-white/15 overflow-hidden">
                            <div className="h-full bg-gilt transition-all" style={{ width: `${progress}%` }} />
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeMedia(index);
                          }}
                          aria-label="Устгах"
                          className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/75 text-xs text-ivory hover:bg-rose-600 transition-colors cursor-pointer"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {notice && (
            <p
              role="status"
              className={`rounded-xl px-3.5 py-2.5 text-sm ${
                notice.kind === "error"
                  ? "bg-rose-500/15 border border-rose-400/35 text-rose-100"
                  : "bg-emerald-500/15 border border-emerald-400/35 text-emerald-100"
              }`}
            >
              {notice.text}
            </p>
          )}

          {/* Primary CTA */}
          <button
            type="button"
            onClick={createDemo}
            disabled={saving || isUploadingAny || readyCount === 0}
            className="btn btn-gilt w-full rounded-full px-6 py-4 text-base font-semibold disabled:opacity-50"
          >
            {isUploadingAny
              ? "Зураг, бичлэг хуулж байна…"
              : saving
                ? "Та хоёрын Demo ордонг бэлдэж байна…"
                : "Үнэгүй Demo харах →"}
          </button>

          <div className="rounded-xl border border-gilt/20 bg-wall-deep/50 px-4 py-3 text-xs text-blush/85 space-y-1">
            <p className="font-semibold text-gilt-hi">Дараа нь хэрхэн худалдаж авах вэ?</p>
            <p>1. Эхлээд үнэгүй Demo ордныхоо дотор орж үзнэ (төлбөр төлөхгүй).</p>
            <p>2. Таалагдвал доод талын <strong className="text-ivory">«Худалдаж авах»</strong> товч дээр дараад QPay-ээр төлнө.</p>
            <p>3. Төлбөр ормогц хайртдаа илгээх бэлгийн линк, QR карт болон хамт орох горим шууд нээгдэнэ.</p>
          </div>
        </div>

        {/* Secondary link to full studio */}
        <div className="mt-6 text-center">
          <Link href="/create" className="text-xs text-mute hover:text-gilt-hi underline underline-offset-4 transition-colors">
            Захиа, 3D дүр, дуу хоолойгоо бүгдийг нь гараар тохируулах → Бүрэн Студи
          </Link>
        </div>
      </div>
    </main>
  );
}

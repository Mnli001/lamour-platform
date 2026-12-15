import type { Dispatch, SetStateAction } from "react";
import type { Look, MuseumData } from "@/lib/schema";
import {
  BROW_OPTIONS, DRESS_SWATCHES, EYE_SWATCHES, HAIR_STYLE_HER, HAIR_STYLE_HIM, HAIR_SWATCHES, LIP_SWATCHES, SKIN_SWATCHES, SUIT_SWATCHES,
  type PreviewZoom,
} from "./constants";
import { ColorSwatchPicker, Segmented, StyleOptionPicker } from "./Pickers";
import CharacterCreator, { withLook } from "../CharacterCreator";

/** Skin, hair, eyes, brows, lips and outfit of the couple; each choice turns the preview to where it shows. */
export default function CharacterCustomizer({
  draft,
  setDraft,
  previewZoom,
  setPreviewZoom,
  avatarTab,
  setAvatarTab,
  locked,
}: {
  draft: MuseumData;
  setDraft: Dispatch<SetStateAction<MuseumData>>;
  previewZoom: PreviewZoom;
  setPreviewZoom: Dispatch<SetStateAction<PreviewZoom>>;
  /** kept by the studio so the chosen person stays selected across steps */
  avatarTab: "him" | "her";
  setAvatarTab: (t: "him" | "her") => void;
  /** a paid gift keeps its characters */
  locked: boolean;
}) {
  const look = draft.look;
  /** sets one look field and moves the preview: "keep" leaves it unless it shows the museum */
  const pick = (key: keyof Look, zoom: "face" | "body" | "keep") => (idx: number) => {
    if (locked) return;
    setDraft((p) => withLook(p, { ...p.look, [key]: idx }));
    if (zoom !== "keep") setPreviewZoom(zoom);
    else if (previewZoom === "museum") setPreviewZoom("body");
  };

  return (
    <div className="p-4 sm:p-5 rounded-2xl bg-black/40 border border-gilt/20 space-y-5 shadow-[0_16px_40px_-24px_rgba(0,0,0,0.85)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-gilt-hi">
            Хосын дүр төрх &amp; гоёл
          </div>
          <p className="text-xs text-[#cbb5ae] mt-1">
            {locked ? (
              "Нийтлэгдсэн музейн дүр төрх түгжигдсэн тул өөрчлөх боломжгүй."
            ) : (
              <>
                <span className="lg:hidden">Дээрх цонхонд та хоёрын дүр шууд дагаж шинэчлэгдэнэ</span>
                <span className="hidden lg:inline">Баруун талд хоёр дүр гар хөтлөлцөн шууд шинэчлэгдэж харагдана</span>
              </>
            )}
          </p>
        </div>
        {draft.tier !== "1d" && (
          <Segmented<PreviewZoom>
            size="form"
            value={previewZoom}
            onChange={setPreviewZoom}
            options={[{ id: "body", label: "Бүтэн бие" }, { id: "face", label: "Царай ойроос" }]}
          />
        )}
      </div>

      {draft.tier === "1d" && !locked && (
        <div className="p-3.5 rounded-xl bg-[#d9b872]/10 border border-[#d9b872]/25 flex flex-wrap items-center justify-between gap-2 text-xs text-[#ead49b]">
          <span>1D Цомог нь сүүдрийн дүрстэй тул нүүр, үс, хувцсыг бодитоор харах бол 2D эсвэл 3D рүү шилжээрэй.</span>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setDraft((p) => ({ ...p, tier: "2d" }))}
              className="rounded-full px-3 py-1 bg-[#d9b872] text-[#1d090d] font-semibold text-[11px] cursor-pointer"
            >
              2D харах
            </button>
            <button
              type="button"
              onClick={() => setDraft((p) => ({ ...p, tier: "3d" }))}
              className="rounded-full px-3 py-1 bg-white/15 text-[#f4ede1] font-semibold text-[11px] hover:bg-white/25 cursor-pointer"
            >
              3D харах
            </button>
          </div>
        </div>
      )}

      {/* Him / Her Switcher */}
      <div className="grid grid-cols-2 gap-2 p-1.5 rounded-xl bg-black/55 border border-white/10">
        <button
          type="button"
          onClick={() => setAvatarTab("him")}
          className={`py-2.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
            avatarTab === "him"
              ? "bg-gradient-to-r from-[#d9b872]/28 to-[#d9b872]/12 text-[#f4ede1] border border-[#d9b872]/55 shadow-sm"
              : "text-[#b39a93] hover:text-white border border-transparent"
          }`}
        >
          <span
            className="w-3 h-3 rounded-full border border-white/40 shrink-0"
            style={{ backgroundColor: SUIT_SWATCHES[look.suit]?.hex ?? SUIT_SWATCHES[0].hex }}
          />
          <span className="truncate">{draft.him || "Залуу"}</span>
        </button>
        <button
          type="button"
          onClick={() => setAvatarTab("her")}
          className={`py-2.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
            avatarTab === "her"
              ? "bg-gradient-to-r from-[#e8a3b4]/28 to-[#d9b872]/12 text-[#f4ede1] border border-[#d9b872]/55 shadow-sm"
              : "text-[#b39a93] hover:text-white border border-transparent"
          }`}
        >
          <span
            className="w-3 h-3 rounded-full border border-white/40 shrink-0"
            style={{ backgroundColor: DRESS_SWATCHES[look.dress]?.hex ?? DRESS_SWATCHES[0].hex }}
          />
          <span className="truncate">{draft.her || "Бүсгүй"}</span>
        </button>
      </div>

      {avatarTab === "him" ? (
        <div className="space-y-4 pt-1">
          <ColorSwatchPicker label="Арьсны өнгө" swatches={SKIN_SWATCHES} value={look.skinHim} onChange={pick("skinHim", "keep")} disabled={locked} />
          <StyleOptionPicker label="Үсний засалт" options={HAIR_STYLE_HIM} value={look.hairStyleHim ?? 0} onChange={pick("hairStyleHim", "face")} disabled={locked} />
          <ColorSwatchPicker label="Үсний өнгө" swatches={HAIR_SWATCHES} value={look.hairHim} onChange={pick("hairHim", "face")} disabled={locked} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <ColorSwatchPicker label="Нүдний өнгө" swatches={EYE_SWATCHES} value={look.eyeHim ?? 0} onChange={pick("eyeHim", "face")} disabled={locked} />
            <StyleOptionPicker label="Хөмсөгний хэлбэр" options={BROW_OPTIONS} value={look.browHim ?? 0} variant="brow" onChange={pick("browHim", "face")} disabled={locked} />
          </div>
          <ColorSwatchPicker label="Костюмны өнгө" swatches={SUIT_SWATCHES} value={look.suit} onChange={pick("suit", "body")} disabled={locked} />
          <CharacterCreator role="him" draft={draft} setDraft={setDraft} locked={locked} onFocus={setPreviewZoom} />
        </div>
      ) : (
        <div className="space-y-4 pt-1">
          <ColorSwatchPicker label="Арьсны өнгө" swatches={SKIN_SWATCHES} value={look.skinHer} onChange={pick("skinHer", "keep")} disabled={locked} />
          <StyleOptionPicker label="Үсний засалт" options={HAIR_STYLE_HER} value={look.hairStyleHer ?? 0} onChange={pick("hairStyleHer", "face")} disabled={locked} />
          <ColorSwatchPicker label="Үсний өнгө" swatches={HAIR_SWATCHES} value={look.hairHer} onChange={pick("hairHer", "face")} disabled={locked} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <ColorSwatchPicker label="Нүдний өнгө" swatches={EYE_SWATCHES} value={look.eyeHer ?? 0} onChange={pick("eyeHer", "face")} disabled={locked} />
            <ColorSwatchPicker label="Уруулын өнгө" swatches={LIP_SWATCHES} value={look.lipHer ?? 0} onChange={pick("lipHer", "face")} disabled={locked} />
          </div>
          <StyleOptionPicker label="Хөмсөгний хэлбэр" options={BROW_OPTIONS} value={look.browHer ?? 0} variant="brow" onChange={pick("browHer", "face")} disabled={locked} />
          <ColorSwatchPicker label="Даашинзны өнгө" swatches={DRESS_SWATCHES} value={look.dress} onChange={pick("dress", "body")} disabled={locked} />
          <CharacterCreator role="her" draft={draft} setDraft={setDraft} locked={locked} onFocus={setPreviewZoom} />
        </div>
      )}
    </div>
  );
}

import ClosedRow from "../ClosedRow";
import type { Dispatch, SetStateAction } from "react";
import type { Look, MuseumData } from "@/lib/schema";
import {
  BROW_OPTIONS, DRESS_SWATCHES, EYE_SWATCHES, HAIR_STYLE_HER, HAIR_STYLE_HIM, HAIR_SWATCHES, LIP_SWATCHES, SKIN_SWATCHES, SUIT_SWATCHES,
  type PreviewZoom,
} from "./constants";
import { ColorSwatchPicker, StyleOptionPicker } from "./Pickers";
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
    <div className="space-y-5 border-t border-gilt/14 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-[1.75rem] leading-tight text-ivory">Дүр төрх</h3>
          <p className="mt-1 text-[0.9375rem] leading-relaxed text-blush">
            {locked ? (
              "Нээгдсэн бэлгийн дүр төрх хэвээрээ үлдэнэ."
            ) : (
              <>
                <span className="lg:hidden">Дээрх цонхонд шууд харагдана.</span>
                <span className="hidden lg:inline">Баруун талд шууд харагдана.</span>
              </>
            )}
          </p>
        </div>
      </div>

      {draft.tier === "1d" && !locked && (
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 text-[0.9375rem] leading-relaxed text-blush">
          <span className="grow basis-64">1D Цомог нь сүүдрийн дүрстэй тул нүүр, үс, хувцас нь 2D, 3D дээр л харагдана.</span>
          <div className="flex gap-6">
            <button
              type="button"
              onClick={() => setDraft((p) => ({ ...p, tier: "2d" }))}
              className="min-h-11 cursor-pointer text-gilt-hi link-quiet"
            >
              2D дээр харах
            </button>
            <button
              type="button"
              onClick={() => setDraft((p) => ({ ...p, tier: "3d" }))}
              className="min-h-11 cursor-pointer text-gilt-hi link-quiet"
            >
              3D дээр харах
            </button>
          </div>
        </div>
      )}

      {/* Him / Her Switcher */}
      <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Хэний дүр">
        <button
          type="button"
          role="radio"
          aria-checked={avatarTab === "him"}
          onClick={() => setAvatarTab("him")}
          className="choice min-h-12 gap-2.5 px-3 font-display text-xl leading-tight"
        >
          <span
            className="w-3 h-3 rounded-full border border-white/40 shrink-0"
            style={{ backgroundColor: SUIT_SWATCHES[look.suit]?.hex ?? SUIT_SWATCHES[0].hex }}
          />
          <span className="truncate">{draft.him || "Залуу"}</span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={avatarTab === "her"}
          onClick={() => setAvatarTab("her")}
          className="choice min-h-12 gap-2.5 px-3 font-display text-xl leading-tight"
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
          <ColorSwatchPicker label="Костюмны өнгө" swatches={SUIT_SWATCHES} value={look.suit} onChange={pick("suit", "body")} disabled={locked} />
          <ClosedRow label="Нүд, хөмсөг">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ColorSwatchPicker label="Нүдний өнгө" swatches={EYE_SWATCHES} value={look.eyeHim ?? 0} onChange={pick("eyeHim", "face")} disabled={locked} />
              <StyleOptionPicker label="Хөмсөгний хэлбэр" options={BROW_OPTIONS} value={look.browHim ?? 0} variant="brow" onChange={pick("browHim", "face")} disabled={locked} />
            </div>
          </ClosedRow>
          <CharacterCreator role="him" draft={draft} setDraft={setDraft} locked={locked} onFocus={setPreviewZoom} />
        </div>
      ) : (
        <div className="space-y-4 pt-1">
          <ColorSwatchPicker label="Арьсны өнгө" swatches={SKIN_SWATCHES} value={look.skinHer} onChange={pick("skinHer", "keep")} disabled={locked} />
          <StyleOptionPicker label="Үсний засалт" options={HAIR_STYLE_HER} value={look.hairStyleHer ?? 0} onChange={pick("hairStyleHer", "face")} disabled={locked} />
          <ColorSwatchPicker label="Үсний өнгө" swatches={HAIR_SWATCHES} value={look.hairHer} onChange={pick("hairHer", "face")} disabled={locked} />
          <ColorSwatchPicker label="Даашинзны өнгө" swatches={DRESS_SWATCHES} value={look.dress} onChange={pick("dress", "body")} disabled={locked} />
          <ClosedRow label="Нүд, уруул, хөмсөг">
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <ColorSwatchPicker label="Нүдний өнгө" swatches={EYE_SWATCHES} value={look.eyeHer ?? 0} onChange={pick("eyeHer", "face")} disabled={locked} />
                <ColorSwatchPicker label="Уруулын өнгө" swatches={LIP_SWATCHES} value={look.lipHer ?? 0} onChange={pick("lipHer", "face")} disabled={locked} />
              </div>
              <StyleOptionPicker label="Хөмсөгний хэлбэр" options={BROW_OPTIONS} value={look.browHer ?? 0} variant="brow" onChange={pick("browHer", "face")} disabled={locked} />
            </div>
          </ClosedRow>
          <CharacterCreator role="her" draft={draft} setDraft={setDraft} locked={locked} onFocus={setPreviewZoom} />
        </div>
      )}
    </div>
  );
}

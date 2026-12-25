import ClosedRow from "../ClosedRow";
import type { Dispatch, SetStateAction } from "react";
import { personOf, type Look, type MuseumData, type Role } from "@/lib/schema";
import {
  BROW_OPTIONS, DRESS_SWATCHES, EYE_SWATCHES, HAIR_STYLE_HER, HAIR_STYLE_HIM, HAIR_SWATCHES, LIP_SWATCHES, SKIN_SWATCHES, SUIT_SWATCHES,
  type PreviewZoom,
} from "./constants";
import { ColorSwatchPicker, StyleOptionPicker } from "./Pickers";
import CharacterCreator, { withLook } from "../CharacterCreator";

const FIELDS = {
  him: { skin: "skinHim", hair: "hairHim", hairStyle: "hairStyleHim", eye: "eyeHim", brow: "browHim", wear: "suit" },
  her: { skin: "skinHer", hair: "hairHer", hairStyle: "hairStyleHer", eye: "eyeHer", brow: "browHer", wear: "dress" },
} as const;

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
  // the 2D pair is always a man and a woman; in 3D two friends may both be either
  const person = (role: Role) => personOf(draft.tier === "3d" ? draft : { look }, role);
  const clothes = (role: Role) => { const p = person(role), all = p.fem ? DRESS_SWATCHES : SUIT_SWATCHES; return p.wardrobe.map((i) => all[i]); };
  const now = person(avatarTab), of = FIELDS[avatarTab], lips = now.fem && avatarTab === "her";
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
            style={{ backgroundColor: clothes("him")[look.suit % clothes("him").length].hex }}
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
            style={{ backgroundColor: clothes("her")[look.dress % clothes("her").length].hex }}
          />
          <span className="truncate">{draft.her || "Бүсгүй"}</span>
        </button>
      </div>

      <div key={avatarTab} className="space-y-4 pt-1">
        <ColorSwatchPicker label="Арьсны өнгө" swatches={SKIN_SWATCHES} value={look[of.skin]} onChange={pick(of.skin, "keep")} disabled={locked} />
        <StyleOptionPicker label="Үсний засалт" options={now.fem ? HAIR_STYLE_HER : HAIR_STYLE_HIM} value={look[of.hairStyle] ?? 0} onChange={pick(of.hairStyle, "face")} disabled={locked} />
        <ColorSwatchPicker label="Үсний өнгө" swatches={HAIR_SWATCHES} value={look[of.hair]} onChange={pick(of.hair, "face")} disabled={locked} />
        <ColorSwatchPicker label={now.fem ? "Даашинзны өнгө" : "Костюмны өнгө"} swatches={clothes(avatarTab)} value={look[of.wear] % now.wardrobe.length} onChange={pick(of.wear, "body")} disabled={locked} />
        <ClosedRow label={lips ? "Нүд, уруул, хөмсөг" : "Нүд, хөмсөг"}>
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ColorSwatchPicker label="Нүдний өнгө" swatches={EYE_SWATCHES} value={look[of.eye] ?? 0} onChange={pick(of.eye, "face")} disabled={locked} />
              {lips && <ColorSwatchPicker label="Уруулын өнгө" swatches={LIP_SWATCHES} value={look.lipHer ?? 0} onChange={pick("lipHer", "face")} disabled={locked} />}
            </div>
            <StyleOptionPicker label="Хөмсөгний хэлбэр" options={BROW_OPTIONS} value={look[of.brow] ?? 0} variant="brow" onChange={pick(of.brow, "face")} disabled={locked} />
          </div>
        </ClosedRow>
        <CharacterCreator role={avatarTab} draft={draft} setDraft={setDraft} locked={locked} onFocus={setPreviewZoom} />
      </div>
    </div>
  );
}

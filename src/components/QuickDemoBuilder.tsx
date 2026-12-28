"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { trackEvent, trackStep } from "@/lib/analytics";
import { anyTwo, nameLabels, takeHeroChoice } from "@/lib/couple-names";
import { loadTry, rememberDemoToken, saveTry } from "@/lib/demo-storage";
import { arePals, ownFrame, palWords } from "@/lib/feel.mjs";
import type { MuseumData, Role, Tier } from "@/lib/schema";
import { starLabel } from "@/lib/star-names.mjs";
import { EXHIBITS, TERMS, TIERS } from "./landing/content";
import { warmWorlds } from "./landing/Worlds";
import BondChoice, { CastChoice } from "./BondChoice";
import FiveChoice from "./FiveChoice";
import { setFive, useFive } from "@/lib/five";
import { fivePrice, fmtMnt } from "@/lib/promo";
import GiverQuestion from "./GiverQuestion";
import { SkyNames, WorldNight } from "./NightPalace";
import { Price, usePromo } from "./Promo";
import {
  DEFAULT_LETTER,
  DEFAULT_LOOK,
  DEFAULT_SCULPT,
  DEMO_DEFAULTS,
  MEDIA_ACCEPT,
  createDefaultFrames,
} from "./studio/constants";
import { autoSlug, newEditToken, newMuseumId, ourWords, patchFrame, withBond } from "./studio/logic";
import { useMediaUpload } from "./studio/useMediaUpload";
import { useNotice } from "./studio/useNotice";
import TryPhotos from "./TryPhotos";

const LINES: Record<Tier, string> = {
  "1d": "Нэг утаснаас гүйлгэж үзнэ",
  "2d": "Хоёр утаснаас хоёулаа орно",
  "3d": "Ордондоо хамт алхана",
};

/** How far their world is lit: each answer turns on more of it. */
const glowFor = (named: boolean, photos: number) => (photos >= 3 ? 0.8 : photos === 2 ? 0.7 : photos === 1 ? 0.6 : named ? 0.35 : 0.18);

function createInitialDraft(): MuseumData {
  return {
    v: 2,
    id: newMuseumId(),
    tier: "3d",
    slug: "",
    him: "",
    her: "",
    start: "",
    letter: DEFAULT_LETTER,
    creatorRole: "him",
    giftMode: false,
    look: { ...DEFAULT_LOOK },
    frames: createDefaultFrames(),
    sculpt: DEFAULT_SCULPT.map((s) => ({ ...s })),
  };
}

/** The free demo: the world they chose above, a few questions below. */
export default function QuickDemoBuilder() {
  const router = useRouter();
  const [draft, setDraft] = useState<MuseumData>(() => createInitialDraft());
  /** null until the visitor says who gives; the draft itself would otherwise quietly claim that he does */
  const [giver, setGiver] = useState<Role | null>(null);
  const [missed, setMissed] = useState(false);
  const [oneName, setOneName] = useState(false);
  const [editToken, setEditToken] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [typing, setTyping] = useState(false);
  const [dateFocus, setDateFocus] = useState(false);
  const [today, setToday] = useState("");
  const [skySize, setSkySize] = useState<number>();
  const [pairSize, setPairSize] = useState<number>();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const himInput = useRef<HTMLInputElement>(null);
  const herInput = useRef<HTMLInputElement>(null);
  const question = useRef<HTMLDivElement>(null);
  const { notice, notify } = useNotice();

  useEffect(() => {
    setToday(new Date().toLocaleDateString("en-CA"));
    // on a phone the names stay between the page's name and the palace flags, on a desktop inside the lit part of the sky
    setSkySize(window.innerWidth < 1024 ? Math.min(64, window.innerWidth * 0.155, window.innerHeight * 0.075) : Math.min(100, window.innerWidth * 0.062));
    // two names stand on one line, or on two small ones, under the page's name and over the palace
    if (window.innerWidth < 1024) setPairSize(Math.min(40, window.innerHeight * 0.055));
    const kept = loadTry();
    if (new URLSearchParams(window.location.search).get("five") === "1") setFive(true);
    const chosen = takeHeroChoice();
    const asked = new URLSearchParams(window.location.search).get("tier");
    const askedBond = new URLSearchParams(window.location.search).get("bond");
    const tier = chosen?.tier ?? TIERS.find((t) => t === asked);
    setDraft((d) => {
      // a draft kept from before may still carry our own sentences under their photos
      const base = kept ? { ...kept.draft, frames: kept.draft.frames.map((f) => ({ ...f, ...ownFrame(f) })) } : d;
      const bond = chosen?.bond ?? (askedBond === "friends" ? "friends" : base.bond ?? "couple");
      return withBond({ ...base, him: chosen?.him || base.him, her: chosen?.her || base.her, tier: tier ?? base.tier }, bond, DEFAULT_LETTER);
    });
    if (kept?.giver === "him" || kept?.giver === "her") setGiver(kept.giver);
    setEditToken((cur) => kept?.editToken || cur || newEditToken());
  }, []);

  // The five-friends package already says who it is for, so nothing more is asked about that.
  // Leaving the package gives back what was chosen before it.
  const fivePicked = useFive();
  const roomy = fivePicked && draft.tier === "3d";
  const onSale = usePromo() !== null;
  const bondBefore = useRef<MuseumData["bond"] | null>(null);
  useEffect(() => {
    if (roomy && draft.bond !== "friends") {
      bondBefore.current = draft.bond ?? "couple";
      setDraft((d) => withBond(d, "friends", DEFAULT_LETTER));
    } else if (!roomy && bondBefore.current) {
      const back = bondBefore.current;
      bondBefore.current = null;
      setDraft((d) => withBond(d, back, DEFAULT_LETTER));
    }
  }, [roomy, draft.bond]);

  // the other two worlds are fetched while the page is quiet, so a choice is answered at once
  useEffect(() => {
    const id = setTimeout(() => warmWorlds(TIERS), 1500);
    return () => clearTimeout(id);
  }, []);

  // A closed tab, or coming back from the demo, never loses the names, the answer and the photos.
  useEffect(() => {
    if (!editToken || !(draft.him || draft.her || draft.start || draft.frames.some((f) => f.mediaUrl))) return;
    const id = setTimeout(() => saveTry({ draft, editToken, savedAt: Date.now(), ...(giver && { giver }) }), 300);
    return () => clearTimeout(id);
  }, [draft, editToken, giver]);

  const { uploadingFrames, localPreviews, failedFrames, uploadBatch, retryUpload, removeMedia, isUploadingAny } = useMediaUpload({
    draft,
    setDraft,
    editToken,
    notify,
  });

  const photos = useMemo(
    () =>
      draft.frames
        .map((frame, index) => ({
          index,
          frame,
          preview: localPreviews[index],
          progress: uploadingFrames[index],
          failed: Boolean(failedFrames[index]),
        }))
        .filter((item) => Boolean(item.frame.mediaUrl || item.preview || item.progress !== undefined)),
    [draft.frames, localPreviews, uploadingFrames, failedFrames]
  );
  const readyCount = useMemo(() => draft.frames.filter((f) => Boolean(f.mediaUrl)).length, [draft.frames]);
  const bothNamed = Boolean(draft.him.trim() && draft.her.trim());
  useEffect(() => {
    if (bothNamed) trackStep("names", { t: draft.tier });
  }, [bothNamed, draft.tier]);
  useEffect(() => {
    if (readyCount) trackStep("photo", { t: draft.tier });
  }, [readyCount, draft.tier]);
  const setWords = useCallback((index: number, desc: string) => setDraft((d) => patchFrame(d, index, { desc })), []);
  const pick = useCallback(() => fileInputRef.current?.click(), []);
  const removePhoto = useCallback((index: number) => {
    removeMedia(index);
    setWords(index, "");
  }, [removeMedia, setWords]);

  function chooseGiver(role: Role) {
    setGiver(role);
    setMissed(false);
    setDraft((d) => ({ ...d, creatorRole: role }));
  }

  function chooseTier(tier: Tier) {
    setDraft((d) => ({ ...d, tier }));
    // an address that asked for one version (?tier=) must not undo this choice on a reload
    if (window.location.search.includes("tier=")) {
      const url = new URL(window.location.href);
      url.searchParams.delete("tier");
      window.history.replaceState(null, "", url);
    }
    // the change is up in the sky: a page scrolled down to the photos goes back to it
    if (window.scrollY > 40) window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }

  async function createDemo() {
    if (saving || isUploadingAny) return;
    // both may stay empty for a first look, but one real name never stands next to a stranger's
    const empty = !draft.him.trim() ? himInput.current : !draft.her.trim() ? herInput.current : null;
    if (!roomy && empty && (draft.him.trim() || draft.her.trim())) {
      setOneName(true);
      trackStep("hitch", { d: "one_name", t: draft.tier });
      empty.focus();
      return;
    }
    if (!roomy && !giver) {
      setMissed(true);
      trackStep("hitch", { d: "no_giver", t: draft.tier });
      requestAnimationFrame(() => {
        question.current?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        question.current?.querySelector<HTMLElement>("[role=radio]")?.focus({ preventScroll: true });
      });
      return;
    }
    if (!editToken) {
      notify("error", "Түр хүлээгээд дахин оролдоорой.");
      return;
    }
    // what is left empty is filled in for the demo and checked with the buyer before payment (DemoViewer)
    const whole = !roomy || Boolean(draft.him.trim() && draft.her.trim());
    const him = (whole && draft.him.trim()) || DEMO_DEFAULTS.him;
    const her = (whole && draft.her.trim()) || DEMO_DEFAULTS.her;

    setSaving(true);
    window.scrollTo({ top: 0, behavior: "auto" });
    try {
      const baseSlug = autoSlug(him, her) || `demo-${draft.id.slice(-5)}`;
      const payloadDraft: MuseumData = {
        ...draft,
        him,
        her,
        creatorRole: giver ?? "him",
        start: draft.start || DEMO_DEFAULTS.start,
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
        throw new Error(data.error || "Нээж чадсангүй. Дахиад нэг оролдоод үзээрэй.");
      }

      trackEvent("try_demo", { tier: payloadDraft.tier, mediaCount: readyCount });
      trackStep("made", { t: payloadDraft.tier });
      // the address can be copied and sent, so it only shows the demo; the edit token stays in this browser
      const kept = rememberDemoToken(payloadDraft.id, editToken);
      router.push(`/demo/${encodeURIComponent(payloadDraft.id)}?v=${encodeURIComponent(data.viewKey)}${kept ? "" : `#t=${encodeURIComponent(editToken)}`}`);
    } catch (err) {
      trackStep("hitch", { d: "save_failed", t: draft.tier });
      notify("error", ourWords(err, "Сүлжээний алдаа гарлаа. Интернэтээ шалгаад дахин оролдоорой."));
      setSaving(false);
    }
  }

  const onNameKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (e.currentTarget !== herInput.current && !draft.her.trim()) herInput.current?.focus();
    else e.currentTarget.blur();
  };

  // photos can be dropped anywhere on the page
  const holdsFiles = (e: DragEvent) => e.dataTransfer.types.includes("Files");
  const drop = {
    onDragOver: (e: DragEvent) => {
      if (saving || !holdsFiles(e)) return;
      e.preventDefault();
      setDragActive(true);
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragActive(false);
    },
    onDrop: (e: DragEvent) => {
      if (saving || !holdsFiles(e)) return;
      e.preventDefault();
      setDragActive(false);
      void uploadBatch(e.dataTransfer.files);
    },
  };

  const both = Boolean(draft.him.trim() && draft.her.trim());
  const named = starLabel(draft.him, draft.her);
  const asks = both || missed || photos.length > 0;
  const glow = saving ? 1 : glowFor(both, readyCount);
  const pals = arePals(draft);
  const label = nameLabels(draft);
  const name = "field field-night h-13 !rounded-2xl !py-0";

  return (
    <main
      {...drop}
      data-sky={saving ? "open" : typing ? "typing" : photos.length ? "photos" : asks ? "asked" : "empty"}
      className="night relative isolate min-h-[100dvh] text-ivory overflow-x-clip"
    >
      <div className="try-sky -z-10">
        <div className="try-plate">
          <WorldNight tier={draft.tier} pals={pals} glow={dragActive ? Math.max(glow, 0.6) : glow} position="object-[50%_0%] lg:object-[50%_30%]" />
        </div>
        <div className="try-names names-dusk" data-low={draft.tier === "3d" || undefined} aria-hidden="true" />
        <SkyNames label={named || (roomy ? "Найзууд" : "Та хоёр")} active={!typing} centerY={0.5} maxSize={skySize} pairSize={pairSize} star={pals} className="try-names" />
        {dragActive && (
          <p className="absolute inset-x-0 bottom-[12%] hidden text-center font-display text-3xl text-ivory lg:block [text-shadow:0_2px_24px_rgba(10,3,6,0.9)]">
            Энд тавиарай
          </p>
        )}
      </div>

      <Link href="/" className="absolute left-5 top-1 z-10 inline-flex min-h-11 items-center font-display text-lg tracking-[0.24em] text-gilt-hi/85 lg:left-8 lg:top-4 lg:text-2xl">
        L&apos;AMOUR
      </Link>

      {saving ? (
        <p role="status" className="absolute inset-x-0 top-[84svh] px-6 text-center font-display text-2xl text-ivory [text-shadow:0_1px_12px_rgba(10,3,6,0.9)]">
          Та хоёрын шөнө гэрэлтэж байна…
        </p>
      ) : (
        <div className="try-form lg:flex lg:min-h-[100dvh] lg:w-[42%] lg:ml-auto lg:items-center lg:justify-center">
          <div className="mx-auto w-full max-w-md px-5 pb-6 lg:mx-0 lg:max-w-none lg:w-[400px] lg:px-0 lg:py-16">
            <h1 className={`font-display text-2xl leading-tight text-balance text-ivory lg:text-[2.1rem] ${photos.length && !roomy ? "max-lg:sr-only" : ""}`}>
              {roomy ? "Найзуудын" : "Та хоёрын"} шөнө эндээс эхэлнэ.
            </h1>

            {/* right under the sky, so the world is seen changing under the finger */}
            <div role="radiogroup" aria-label="Музейн загвар сонгох" className="mt-3 grid grid-cols-3 gap-1.5 lg:mt-6 lg:gap-2">
              {TIERS.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={draft.tier === t}
                  onClick={() => chooseTier(t)}
                  className={`world-pick relative isolate cursor-pointer overflow-hidden rounded-xl border px-1.5 pb-1.5 pt-6 text-center lg:pt-11 ${draft.tier === t ? "is-on border-gilt-hi text-ivory" : "border-gilt/25 text-ivory/85"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/hero/live-${t}-card.webp?v=2`} alt="" width={330} height={220} className="absolute inset-0 -z-10 h-full w-full object-cover" />
                  <span className="block text-sm font-medium leading-tight">{EXHIBITS[t].name}</span>
                  {t === "3d" && fivePicked ? (
                    <span className="block text-[13px] leading-tight tabular-nums text-gilt-hi">{fmtMnt(fivePrice(onSale))}</span>
                  ) : (
                    <Price tier={t} className="block text-[13px] leading-tight tabular-nums text-gilt-hi" oldClassName="sr-only" />
                  )}
                </button>
              ))}
            </div>
            <p aria-live="polite" className={`mt-2 text-center text-sm leading-snug text-blush ${photos.length && !roomy ? "max-lg:hidden" : ""}`}>
              {roomy ? "Тавуулаа клубт тоглоно" : pals ? palWords(LINES[draft.tier]) : LINES[draft.tier]}
            </p>

            {draft.tier === "3d" && <FiveChoice className={`mt-2 ${photos.length && !roomy ? "max-lg:hidden" : ""}`} />}

            {!roomy && (
              <>
                <BondChoice value={draft.bond} onChange={(bond) => setDraft((d) => withBond(d, bond, DEFAULT_LETTER))} className={`mt-2.5 lg:mt-4 ${photos.length && !roomy ? "max-lg:hidden" : ""}`} />
                <CastChoice gift={draft} onChange={(cast) => setDraft((d) => ({ ...d, cast }))} className={`rise-in mt-2 ${photos.length && !roomy ? "max-lg:hidden" : ""}`} />
              </>
            )}

            {!roomy && (
              <>
                <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                  <input
                    ref={himInput}
                    value={draft.him}
                    onChange={(e) => setDraft((d) => ({ ...d, him: e.target.value }))}
                    onFocus={() => setTyping(true)}
                    onBlur={() => setTyping(false)}
                    onKeyDown={onNameKey}
                    maxLength={24}
                    autoComplete="off"
                    enterKeyHint="next"
                    aria-label={label.him}
                    placeholder={label.him}
                    className={name}
                  />
                  <input
                    ref={herInput}
                    value={draft.her}
                    onChange={(e) => setDraft((d) => ({ ...d, her: e.target.value }))}
                    onFocus={() => setTyping(true)}
                    onBlur={() => setTyping(false)}
                    onKeyDown={onNameKey}
                    maxLength={24}
                    autoComplete="off"
                    enterKeyHint="done"
                    aria-label={label.her}
                    placeholder={label.her}
                    className={name}
                  />
                </div>

                {oneName && !both && (draft.him.trim() || draft.her.trim()) && (
                  <p role="alert" className="mt-2.5 text-sm leading-snug text-gilt-hi">Нөгөө хүнийхээ нэрийг бас бичээрэй.</p>
                )}

                {asks && (
                  <div ref={question} className="rise-in mt-3.5 scroll-mt-6 lg:mt-6">
                    <GiverQuestion anyone={anyTwo(draft)} him={draft.him} her={draft.her} value={giver} onChange={chooseGiver} missed={missed} compact={photos.length > 0} />
                  </div>
                )}
              </>
            )}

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

            {!roomy && photos.length > 0 && (
              <TryPhotos items={photos} ready={readyCount} onWords={setWords} onRemove={removePhoto} onRetry={retryUpload} onAdd={pick} />
            )}

            {notice && (
              <p
                role={notice.kind === "error" ? "alert" : "status"}
                className="mt-3.5 border-l-2 border-gilt-hi pl-3 text-[0.9375rem] leading-snug text-ivory [overflow-wrap:anywhere]"
              >
                {notice.text}
              </p>
            )}

            {/* stays at the lower edge of a phone, so the way on is never out of sight */}
            <div className="sticky bottom-0 z-10 -mx-5 mt-2 bg-gradient-to-t from-wall from-80% to-transparent px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-4 lg:static lg:mx-0 lg:mt-6 lg:bg-none lg:p-0">
              <button
                type="button"
                onClick={() => (roomy || readyCount ? void createDemo() : pick())}
                disabled={isUploadingAny}
                className={`btn btn-gilt h-14 w-full px-6 text-lg ${(roomy || readyCount) && !isUploadingAny ? "hero-cta" : ""}`}
              >
                {isUploadingAny ? "Гэрэл асааж байна…" : roomy ? "Клуб руу үнэгүй орох" : readyCount ? "Орж үзье" : "Зургаа сонгох"}
              </button>
            </div>

            <div className="lg:mt-5">
              {!roomy && (
                <label className="row relative cursor-pointer !border-t-0 focus-within:text-gilt-hi">
                  <span>{pals ? "Хэзээнээс найзууд вэ?" : "Хэзээнээс хамт вэ?"}</span>
                  <span className="relative flex h-11 w-40 items-center justify-end">
                    <input
                      type="date"
                      value={draft.start}
                      max={today || undefined}
                      onFocus={() => setDateFocus(true)}
                      onBlur={() => setDateFocus(false)}
                      onChange={(e) => setDraft((d) => ({ ...d, start: e.target.value }))}
                      className={`date-quiet h-full w-full bg-transparent text-right text-base outline-none [color-scheme:dark] ${dateFocus ? "text-ivory" : "text-transparent"}`}
                    />
                    {!dateFocus && (
                      <span className={`pointer-events-none absolute inset-y-0 right-0 flex items-center ${draft.start ? "text-ivory tabular-nums" : "text-gilt-hi"}`} aria-hidden="true">
                        {draft.start ? draft.start.replaceAll("-", ".") : "Сонгох"}
                      </span>
                    )}
                  </span>
                </label>
              )}
              <p className="row !min-h-11 lg:!min-h-28 lg:content-start lg:pt-3 flex-wrap !gap-x-4 !gap-y-0 text-sm !text-mute">
                <span className="text-sm leading-snug">{roomy ? "Апп, бүртгэл хэрэггүй. «Шал нурна» тоглоом үнэгүй. Зургаа авсныхаа дараа ордны ханан дээр өлгөнө." : `Хийж үзэх үнэгүй, бүртгэлгүй. ${EXHIBITS[draft.tier].trial} Таалагдвал ${TERMS.toLowerCase()}`}</span>
              </p>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

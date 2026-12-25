"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { trackStep } from "@/lib/analytics";
import { arePals } from "@/lib/feel.mjs";
import type { Bond, MuseumData, Tier } from "@/lib/schema";
import { clearStoredStudio, loadStoredStudio } from "@/lib/studio-storage";
import CharacterCustomizer from "./studio/CharacterCustomizer";
import { MobileBottomBar, MobileReviewTabs, NoticeToast, PreviewPanel, StudioHeader, type StepItem } from "./studio/chrome";
import { createDefaultFrames, DEFAULT_LETTER, DEFAULT_LOOK, DEFAULT_SCULPT, DEMO_DEFAULTS, STEP_COUNT, STUDIO_START, type PreviewZoom } from "./studio/constants";
import { autoSlug, newMuseumId, ourWords, publishChecklist, untouchedParts } from "./studio/logic";
import MemoriesStep from "./studio/MemoriesStep";
import PublishStep from "./studio/PublishStep";
import { MAX_AUDIO } from "@/lib/upload-limits";
import SpeechRecorder, { uploadAudioToServer } from "./studio/SpeechRecorder";
import { CoupleFields, LetterEditor, ReviewStep, SongFields, StepButtons, StepTitle, TierStep } from "./studio/steps";
import { saveDraftToServer, useDraftPersistence } from "./studio/useDraftPersistence";
import { useMediaUpload } from "./studio/useMediaUpload";
import { useNotice } from "./studio/useNotice";
import { usePreviewBridge } from "./studio/usePreviewBridge";

/**
 * The studio: five steps to build a museum, with the template running live beside the form.
 * This component holds the state and wires the steps; each part lives in ./studio.
 */
export default function StudioEditor({
  initialTier = "2d",
  initialHim = "",
  initialHer = "",
  initialBond = "couple",
}: {
  initialTier?: Tier;
  initialHim?: string;
  initialHer?: string;
  initialBond?: Bond;
}) {
  const [step, setStep] = useState<number>(1);
  const [mobileTab, setMobileTab] = useState<"edit" | "preview">("edit");
  const [avatarTab, setAvatarTab] = useState<"him" | "her">("him");
  const [previewZoom, setPreviewZoom] = useState<PreviewZoom>("body");
  const [previewFull, setPreviewFull] = useState(false);
  const [editToken, setEditToken] = useState<string>("");
  const [phone, setPhone] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [isPublished, setIsPublished] = useState<boolean>(false);
  const [publishedSlug, setPublishedSlug] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<MuseumData>(() => ({
    v: 2,
    id: newMuseumId(),
    tier: initialTier,
    slug: initialHim && initialHer ? autoSlug(initialHim, initialHer) : "",
    him: initialHim,
    her: initialHer,
    start: "",
    letter: "",
    creatorRole: "him",
    bond: initialBond,
    giftMode: false,
    look: DEFAULT_LOOK,
    frames: createDefaultFrames(),
    sculpt: DEFAULT_SCULPT,
  }));

  const { notice, notify } = useNotice();
  const { aside, backToAside } = useDraftPersistence(
    { draft, setDraft, editToken, setEditToken, phone, setPhone, email, setEmail, step, setStep, isPublished, setIsPublished, publishedSlug, setPublishedSlug },
    notify
  );
  // what is not written yet is empty in the form, but the couple in the picture always has names; the last look shows the truth
  const shown = useMemo(() => (step < 4 ? { ...draft, him: draft.him.trim() || "Бат", her: draft.her.trim() || "Сараа", start: draft.start || STUDIO_START } : draft), [draft, step]);
  const iframeRef = usePreviewBridge({ draft: shown, step, previewZoom, setPreviewZoom });
  const media = useMediaUpload({ draft, setDraft, editToken, notify });

  // how far they come; the last look at step 4 shows the museum itself, like the demo does
  const named = Boolean(draft.him.trim() && draft.her.trim()), hasPhoto = draft.frames.some((f) => f.mediaUrl);
  useEffect(() => {
    if (isPublished) return trackStep("owner");
    if (step < 2) return;
    if (named) trackStep("names", { t: draft.tier });
    if (hasPhoto) trackStep("photo", { t: draft.tier });
    if (step === 4 && named && hasPhoto) trackStep("demo", { t: draft.tier });
  }, [step, named, hasPhoto, isPublished, draft.tier]);

  useEffect(() => {
    if (!previewFull) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPreviewFull(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewFull]);

  const [songProgress, setSongProgress] = useState<number | null>(null);
  const uploading = media.isUploadingAny || songProgress !== null;
  async function uploadSong(file: File) {
    if (!/\.(mp3|m4a|ogg|wav)$/i.test(file.name) || !file.size || file.size > MAX_AUDIO) {
      notify("error", "10 МБ хүртэлх MP3, M4A, OGG, WAV файл сонгоорой.");
      return;
    }
    const cleanName = file.name.replace(/\.(mp3|m4a|ogg|wav)$/i, "").trim().slice(0, 120) || "Арын ая";
    setSongProgress(0);
    try {
      const url = await uploadAudioToServer(file, draft.id, editToken, setSongProgress);
      setDraft(prev => {
        if (prev.id !== draft.id) return prev;
        // Preserve any saved YouTube link; only clear ytMusic if it was a legacy MP3 path
        const legacyMp3InYt = typeof prev.ytMusic === "string" && prev.ytMusic.startsWith("/api/media/");
        return {
          ...prev,
          bgMusic: url,
          bgMusicName: cleanName,
          ...(legacyMp3InYt ? { ytMusic: "" } : {}),
        };
      });
      notify("ok", "Дуу орлоо. Музейд ороход эгшиглэнэ.");
    } catch (err) {
      notify("error", ourWords(err, "Ая хуулж чадсангүй."));
    } finally {
      setSongProgress(null);
    }
  }

  // Warn before closing the tab while media is actively uploading or saving.
  useEffect(() => {
    if (!uploading && !saving) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [uploading, saving]);

  const saveDraft = () => saveDraftToServer({ draft, editToken, phone, email });

  async function publishChanges() {
    setSaving(true);
    const { error, live } = await saveDraft();
    setSaving(false);
    if (error) notify("error", error);
    else if (live) notify("ok", "Өөрчлөлт музейд нийтлэгдлээ.");
    else notify("ok", "Хадгалагдлаа.");
  }

  function startOver() {
    if (!window.confirm("Энэ төхөөрөмж дээрх ноорогийг орхиж, шинэ музей эхлүүлэх үү?")) return;
    clearStoredStudio();
    window.location.assign("/create?new=1");
  }

  // says that the work is kept only after looking: private windows and full phones keep nothing
  const [kept, setKept] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setKept(loadStoredStudio()?.draft.id === draft.id), 700);
    return () => clearTimeout(t);
  }, [draft]);

  // every step begins at its own first line
  const form = useRef<HTMLDivElement>(null);
  const lastStep = useRef(step);
  useEffect(() => {
    if (lastStep.current === step) return;
    lastStep.current = step;
    form.current?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }, [step]);

  // the names the studio or an unnamed quick demo began with
  const sampleNames = [["Бат", "Сараа"], [DEMO_DEFAULTS.him, DEMO_DEFAULTS.her]].some(([him, her]) => draft.him === him && draft.her === her);
  const sampleStart = draft.start === DEMO_DEFAULTS.start ? draft.start : STUDIO_START;
  const untouched = [...(sampleNames ? ["нэр"] : []), ...untouchedParts(draft, { start: sampleStart, letter: DEFAULT_LETTER })];
  const checklist = publishChecklist(draft, untouched);
  const readyToPublish = checklist.every((c) => c.ok) && !uploading;

  function go(target: number) {
    const next = Math.min(STEP_COUNT, Math.max(1, target));
    if (next === 5 && !isPublished && !readyToPublish) {
      if (!uploading) trackStep("hitch", { d: "unfinished", t: draft.tier });
      notify("error", uploading ? "Файл орж дуусахыг хүлээгээрэй." : "Эхлээд дутуугаа нөхөөрэй.");
      setStep(4);
      return;
    }
    if (next === 5 && !isPublished) trackStep("buy", { t: draft.tier });
    if (next === 4 && uploading) {
      notify("ok", "Зарим зураг орж байна. Дуусахаараа өөрөө гарч ирнэ.");
    }
    // background save on the way to checkout (checkout itself awaits a fresh save); a failure still reaches the user;
    // that an address is taken is written under the address itself
    if (next === 5) void saveDraft().then(({ error, taken }) => { if (error && !taken) notify("error", error); });
    setStep(next);
  }

  const steps: StepItem[] = [
    { num: 1, title: "Загвар" },
    { num: 2, title: "Та хоёр" },
    { num: 3, title: "Дурсамж" },
    { num: 4, title: "Шалгах" },
    { num: 5, title: isPublished ? "Бэлгийн карт" : "Нийтлэх" },
  ];

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-wall text-ivory flex flex-col font-sans">
      <StudioHeader
        steps={steps}
        step={step}
        go={go}
        names={[draft.him.trim(), draft.her.trim()].filter(Boolean).join(" & ") || "Та хоёр"}
        kept={kept}
        busy={saving || uploading}
        onStartOver={startOver}
        isPublished={isPublished}
        onPublishChanges={publishChanges}
        publishDisabled={saving || uploading}
        saving={saving}
      />
      <NoticeToast notice={notice} high={step === 5} />
      {step === 4 && <MobileReviewTabs tab={mobileTab} setTab={setMobileTab} />}

      <main className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-x-clip lg:overflow-hidden relative">
        <div
          ref={form}
          className={`flex-1 min-h-0 lg:overflow-y-auto px-5 pt-7 pb-10 sm:p-8 max-w-3xl mx-auto w-full ${
            step === 4 && mobileTab === "preview" ? "hidden lg:block lg:max-w-md" : ""
          }`}
        >
          {aside && (
            <p className="mb-5 flex items-center justify-between gap-x-4 border-b border-gilt/15 text-[0.9375rem] leading-snug text-blush">
              <span className="min-w-0 py-2 [overflow-wrap:anywhere]">«{aside}» хэвээрээ байгаа.</span>
              <button type="button" onClick={backToAside} disabled={uploading} className="min-h-11 shrink-0 cursor-pointer text-gilt-hi link-quiet disabled:opacity-50">Түүнийгээ нээх</button>
            </p>
          )}

          {step === 1 && <TierStep draft={draft} setDraft={setDraft} editToken={editToken} isPublished={isPublished} onNext={() => setStep(2)} onStartOver={startOver} />}

          {step === 2 && (
            <div className="space-y-6">
              <StepTitle title="Та хоёр" />
              <CoupleFields draft={draft} setDraft={setDraft} />
              <LetterEditor letter={draft.letter} setDraft={setDraft} pals={arePals(draft)} />
              <CharacterCustomizer
                draft={draft}
                setDraft={setDraft}
                previewZoom={previewZoom}
                setPreviewZoom={setPreviewZoom}
                avatarTab={avatarTab}
                setAvatarTab={setAvatarTab}
                locked={isPublished}
              />
              <SongFields draft={draft} setDraft={setDraft} uploadSong={uploadSong} songProgress={songProgress} />
              <StepButtons quiet={isPublished} back={() => setStep(1)} next={() => setStep(3)} />
            </div>
          )}

          {step === 3 && (
            <MemoriesStep
              draft={draft}
              setDraft={setDraft}
              uploadingFrames={media.uploadingFrames}
              localPreviews={media.localPreviews}
              failedFrames={media.failedFrames}
              onFile={media.uploadSingleFile}
              onBatch={media.uploadBatch}
              onRetry={media.retryUpload}
              onRemove={media.removeMedia}
              setStep={setStep}
              isPublished={isPublished}
              speechSection={draft.tier === "3d" ? <SpeechRecorder draft={draft} setDraft={setDraft} editToken={editToken} notify={notify} /> : null}
            />
          )}

          {step === 4 && (
            <ReviewStep
              pals={arePals(draft)}
              checklist={checklist}
              untouched={untouched}
              photoCount={draft.frames.filter((f) => Boolean(f.mediaUrl)).length}
              isUploadingAny={uploading}
              readyToPublish={readyToPublish}
              isPublished={isPublished}
              setStep={setStep}
              onPublish={() => go(5)}
              wish={{ museumId: draft.id, names: [draft.him.trim(), draft.her.trim()].filter(Boolean).join(" & "), tier: draft.tier }}
            />
          )}

          {step === 5 && (
            <PublishStep
              draft={draft}
              setDraft={setDraft}
              editToken={editToken}
              phone={phone}
              email={email}
              setPhone={setPhone}
              setEmail={setEmail}
              isPublished={isPublished}
              publishedSlug={publishedSlug}
              onSaveDraft={async () => (await saveDraft()).error}
              onPublished={(slug) => {
                setIsPublished(true);
                setPublishedSlug(slug);
              }}
              setStep={setStep}
            />
          )}
        </div>

        <PreviewPanel
          iframeRef={iframeRef}
          tier={draft.tier}
          step={step}
          mobileTab={mobileTab}
          previewZoom={previewZoom}
          setPreviewZoom={setPreviewZoom}
          full={previewFull}
          setFull={setPreviewFull}
        />
      </main>

      <MobileBottomBar step={step} go={go} isPublished={isPublished} onPublishChanges={publishChanges} publishDisabled={saving || uploading} saving={saving} />
    </div>
  );
}

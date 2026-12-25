import Link from "next/link";
import { useEffect, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { Tier } from "@/lib/schema";
import { openFeedback } from "../Feedback";
import LamourLogo from "../LamourLogo";
import type { PreviewZoom } from "./constants";
import { Segmented } from "./Pickers";
import type { Notice } from "./useNotice";

/* The studio's frame: header with the steps, notices, the phone's one button, and the live preview pane. */

export type StepItem = { num: number; title: string };

/**
 * 52 px on phones: back, whose museum this is, and one small light that burns while the work is kept in this browser.
 * The names open the list of steps; one thin gold line under the bar says how far along they are.
 * Wide screens have room for the steps themselves, as words.
 */
export function StudioHeader({
  steps, step, go, names, kept, busy, onStartOver, isPublished, onPublishChanges, publishDisabled, saving,
}: {
  steps: StepItem[]; step: number; go: (n: number) => void; names: string;
  /** the draft is stored in this browser */
  kept: boolean;
  busy: boolean;
  onStartOver: () => void;
  isPublished: boolean; onPublishChanges: () => void; publishDisabled: boolean; saving: boolean;
}) {
  const [list, setList] = useState(false);
  const back = "-ml-2 flex h-11 w-11 shrink-0 items-center justify-center text-blush hover:text-ivory lg:hidden";
  const arrow = <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true"><path d="M13.5 4.5L7 11L13.5 17.5" stroke="currentColor" strokeWidth="1.5" /></svg>;
  const state = busy ? "Хадгалж байна" : kept ? "Энэ хөтөч дээр хадгалагдсан" : "Энэ хөтөч дээр хадгалагдаагүй байна";

  useEffect(() => setList(false), [step]);

  return (
    <header className="sticky top-0 z-40 shrink-0 bg-wall">
      <div className="flex h-[3.25rem] items-center justify-between gap-4 px-4 sm:px-6 lg:h-16">
        {step > 1 ? (
          <button type="button" onClick={() => go(step - 1)} aria-label="Буцах" className={`${back} cursor-pointer`}>{arrow}</button>
        ) : (
          <Link href="/" aria-label="Нүүр хуудас" className={back}>{arrow}</Link>
        )}
        <Link href="/" aria-label="Нүүр хуудас" className="hidden min-h-11 items-center lg:inline-flex">
          <LamourLogo size="sm" />
        </Link>

        <button type="button" onClick={() => setList((v) => !v)} aria-expanded={list} aria-controls="studio-steps" className="flex h-11 min-w-0 cursor-pointer items-center gap-2 text-ivory lg:hidden">
          <span className="truncate font-display text-xl leading-none">{names}</span>
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" className={`shrink-0 text-gilt transition-transform duration-300 ${list ? "rotate-180" : ""}`}><path d="M2 4L6 8L10 4" stroke="currentColor" strokeWidth="1.4" /></svg>
          <span className="sr-only">. Алхам {step} / {steps.length}: {steps[step - 1]?.title}</span>
        </button>

        <nav aria-label="Алхмууд" className="hidden items-center gap-7 text-[0.9375rem] lg:flex">
          {steps.map((s) => (
            <button key={s.num} type="button" onClick={() => go(s.num)} aria-current={step === s.num ? "step" : undefined} className={`min-h-11 cursor-pointer transition-colors ${step === s.num ? "text-gilt-hi" : "text-mute hover:text-ivory"}`}>
              {s.title}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-5">
          <button type="button" onClick={openFeedback} className="hidden min-h-11 cursor-pointer text-sm text-mute link-quiet hover:text-ivory lg:inline-flex lg:items-center">
            Санал хүсэлт
          </button>
          <button type="button" onClick={onStartOver} className="hidden min-h-11 cursor-pointer text-sm text-mute link-quiet hover:text-ivory lg:inline-flex lg:items-center">
            Шинээр эхлэх
          </button>
          {isPublished && (
            <button type="button" onClick={onPublishChanges} disabled={publishDisabled} className="btn btn-gilt hidden min-h-11 px-5 text-sm lg:inline-flex">
              {saving ? "Нийтэлж байна…" : "Өөрчлөлтөө нийтлэх"}
            </button>
          )}
          <span role="status" title={state} className="flex h-11 w-9 items-center justify-end">
            <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${busy ? "night-breath bg-gilt-hi" : kept ? "bg-gilt" : "border border-gilt/60"}`} />
            <span className="sr-only">{state}</span>
          </span>
        </div>
      </div>

      <div className="h-0.5 bg-gilt/10 lg:h-px">
        <div className="h-full origin-left bg-gilt transition-transform duration-[600ms] ease-curtain lg:hidden" style={{ transform: `scaleX(${step / steps.length})` }} />
      </div>

      {list && (
        <nav id="studio-steps" aria-label="Алхмууд" className="rise-in absolute inset-x-0 top-full bg-wall px-5 pb-3 shadow-[0_24px_40px_-12px_rgba(0,0,0,0.9)] lg:hidden [&>.row:first-child]:border-t-0">
          {steps.map((s) => (
            <button key={s.num} type="button" onClick={() => (setList(false), go(s.num))} aria-current={step === s.num ? "step" : undefined} className={`row cursor-pointer ${step === s.num ? "!text-gilt-hi" : ""}`}>
              {s.title}
            </button>
          ))}
          <button type="button" onClick={() => (setList(false), openFeedback())} className="row cursor-pointer !text-blush">Санал хүсэлт</button>
        </nav>
      )}
    </header>
  );
}

/** `high`: on a phone the last step keeps the button to pay at the foot, so the notice comes at the top. */
export function NoticeToast({ notice, high = false }: { notice: Notice | null; high?: boolean }) {
  return (
    <div aria-live="polite" className={`pointer-events-none fixed left-1/2 z-50 w-[min(92vw,30rem)] -translate-x-1/2 lg:bottom-6 ${high ? "max-lg:top-[4.25rem]" : "bottom-24"}`}>
      {notice && (
        <div
          role={notice.kind === "error" ? "alert" : "status"}
          className={`toast pointer-events-auto rounded-2xl border bg-[#1f0a10] px-5 py-3.5 text-[0.9375rem] leading-snug shadow-2xl ${
            notice.kind === "error" ? "border-gilt-hi/70 text-ivory" : "border-gilt/30 text-blush"
          }`}
        >
          {notice.text}
        </div>
      )}
    </div>
  );
}

export function MobileReviewTabs({ tab, setTab }: { tab: "edit" | "preview"; setTab: (t: "edit" | "preview") => void }) {
  const cls = (on: boolean) => `flex-1 min-h-12 cursor-pointer border-b text-[0.9375rem] transition-colors ${on ? "border-gilt-hi text-gilt-hi" : "border-gilt/12 text-mute hover:text-ivory"}`;
  return (
    <div className="flex shrink-0 lg:hidden">
      <button type="button" aria-pressed={tab === "edit"} onClick={() => setTab("edit")} className={cls(tab === "edit")}>Шалгах</button>
      <button type="button" aria-pressed={tab === "preview"} onClick={() => setTab("preview")} className={cls(tab === "preview")}>Дотор нь орох</button>
    </div>
  );
}

/** True while the on-screen keyboard is up. The focus alone would not do: Android's back key closes the keyboard and leaves the focus in the field. */
function useTyping() {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const view = window.visualViewport;
    const isText = (el: EventTarget | null) =>
      el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !["file", "checkbox", "radio", "button", "submit"].includes(el.type));
    let tallest = 0;
    let width = 0;
    const measure = () => {
      if (!view) return;
      if (width !== window.innerWidth) { width = window.innerWidth; tallest = 0; }
      const height = view.height * view.scale;
      tallest = Math.max(tallest, height);
      setTyping(isText(document.activeElement) && tallest - height > 140);
    };
    const onIn = (e: FocusEvent) => {
      if (!isText(e.target) || !matchMedia("(max-width: 1023px)").matches) return;
      const el = e.target as HTMLElement;
      // the keyboard takes a moment to open; scroll once it has
      setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 300);
    };
    const onOut = (e: FocusEvent) => { if (!isText(e.relatedTarget)) setTyping(false); };
    measure();
    view?.addEventListener("resize", measure);
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      view?.removeEventListener("resize", measure);
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
    };
  }, []);
  return typing;
}

/** One gold button in the same place at every step. For a gift that is already open it is the one that sends the changes. */
export function MobileBottomBar({ step, go, isPublished, onPublishChanges, publishDisabled, saving }: {
  step: number; go: (n: number) => void; isPublished: boolean; onPublishChanges: () => void; publishDisabled: boolean; saving: boolean;
}) {
  const typing = useTyping();
  // the last step has its own: to pay, or to give
  if (typing || step >= 5) return null;
  return (
    <div className="studio-foot sticky bottom-0 z-40 flex items-center gap-4 px-4 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-6 lg:hidden">
      {isPublished ? (
        <>
          <button type="button" onClick={onPublishChanges} disabled={publishDisabled} className="btn btn-gilt min-h-14 flex-1 px-4 text-base">{saving ? "Нийтэлж байна…" : "Өөрчлөлтөө нийтлэх"}</button>
          <button type="button" onClick={() => go(step + 1)} className="min-h-14 shrink-0 cursor-pointer px-2 text-[0.9375rem] text-blush link-quiet">Дараах</button>
        </>
      ) : (
        <button type="button" onClick={() => go(step + 1)} className="btn btn-gilt min-h-14 w-full px-6 text-base">Үргэлжлүүлэх</button>
      )}
    </div>
  );
}

/** The template running live in an iframe; sticky on mobile during character customization so it follows scroll. */
export function PreviewPanel({
  iframeRef, tier, step, mobileTab, previewZoom, setPreviewZoom, full, setFull,
}: {
  iframeRef: RefObject<HTMLIFrameElement | null>;
  tier: Tier;
  step: number;
  mobileTab: "edit" | "preview";
  previewZoom: PreviewZoom;
  setPreviewZoom: Dispatch<SetStateAction<PreviewZoom>>;
  full: boolean;
  setFull: Dispatch<SetStateAction<boolean>>;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const isMobileCharPreview = step === 2 && tier !== "1d";

  return (
    <div
      className={`bg-wall-deep flex flex-col lg:border-l lg:border-gilt/12 ${
        full
          ? "fixed inset-0 z-[60]"
          : `lg:static lg:h-full lg:w-1/2 lg:flex-1 ${
              step === 4
                ? mobileTab === "preview"
                  ? "relative flex-1 min-h-[420px]"
                  : "hidden lg:flex"
                : isMobileCharPreview
                  ? collapsed
                    ? "order-first lg:order-last sticky top-[54px] z-30 h-auto shrink-0"
                    : "order-first lg:order-last sticky top-[54px] z-30 h-[220px] sm:h-[260px] shrink-0 shadow-[0_18px_30px_-10px_rgba(10,3,6,0.95)]"
                  : "hidden lg:flex"
            }`
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-1.5 text-[0.8125rem] text-mute sm:px-4">
        <span className={isMobileCharPreview && !collapsed ? "hidden sm:inline" : ""}>
          {step === 2 && tier === "3d" && previewZoom !== "museum" ? "Чирээд эргүүлж хараарай" : "Засах бүрд энд шууд харагдана"}
        </span>
        <div className="flex grow items-center justify-between gap-1.5 sm:grow-0">
          {isMobileCharPreview && !collapsed && (
            <Segmented<PreviewZoom>
              value={previewZoom}
              onChange={setPreviewZoom}
              options={[{ id: "body", label: "Бие" }, { id: "face", label: "Царай" }, { id: "museum", label: "Музей" }]}
            />
          )}
          {isMobileCharPreview && !full && (
            <button type="button" onClick={() => setCollapsed((v) => !v)} className="min-h-11 cursor-pointer px-2 text-blush link-quiet hover:text-ivory lg:hidden">
              {collapsed ? "Дүр харах" : "Хураах"}
            </button>
          )}
          <button type="button" onClick={() => { setCollapsed(false); setFull((v) => !v); }} className="min-h-11 cursor-pointer whitespace-nowrap px-2 text-blush link-quiet hover:text-ivory">
            {full ? "Хаах" : <><span className="lg:hidden">Томоор</span><span className="hidden lg:inline">Бүтэн дэлгэцээр</span></>}
          </button>
        </div>
      </div>

      <iframe
        ref={iframeRef}
        src={`/templates/${tier}.html?preview=1`}
        className={`w-full flex-1 border-0 ${collapsed && !full && isMobileCharPreview ? "hidden lg:block" : ""}`}
        title="Музейн урьдчилсан харагдац"
        allow="autoplay; fullscreen"
      />
    </div>
  );
}

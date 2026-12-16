import Link from "next/link";
import { useEffect, useState, type RefObject, type Dispatch, type SetStateAction } from "react";
import type { Tier } from "@/lib/schema";
import LamourLogo from "../LamourLogo";
import type { PreviewZoom } from "./constants";
import { Segmented } from "./Pickers";
import type { Notice } from "./useNotice";

/* The studio's frame: header with steps, notices, mobile bars, and the live preview pane. */

export type StepItem = { num: number; title: string };

function StepPills({ steps, step, go, mobile }: { steps: StepItem[]; step: number; go: (n: number) => void; mobile?: boolean }) {
  return (
    <>
      {steps.map((s, idx) => {
        const active = step === s.num;
        const done = step > s.num;
        return (
          <div key={s.num} className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => go(s.num)}
              aria-current={active ? "step" : undefined}
              className={
                mobile
                  ? `relative shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                      active
                        ? "bg-gradient-to-b from-[#efdcab] to-[#d3ae63] text-[#1d090d] font-semibold shadow-[0_4px_14px_rgba(217,184,114,0.3)]"
                        : done
                          ? "bg-gilt/12 text-gilt-hi border border-gilt/30"
                          : "text-mute bg-white/[0.04] border border-white/10"
                    }`
                  : `relative px-3.5 py-1.5 rounded-full text-xs font-medium transition-all flex items-center gap-2 cursor-pointer ${
                      active
                        ? "bg-gradient-to-b from-[#efdcab] to-[#d3ae63] text-[#1d090d] font-semibold shadow-[0_6px_18px_rgba(217,184,114,0.28)]"
                        : done
                          ? "bg-gilt/12 text-gilt-hi border border-gilt/30 hover:bg-gilt/20"
                          : "text-mute hover:text-ivory hover:bg-white/[0.06] border border-transparent"
                    }`
              }
            >
              <span
                className={`w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center ${
                  active
                    ? "bg-[#1d090d]/15 text-[#1d090d]"
                    : done
                      ? "bg-gilt/25 text-gilt-hi"
                      : "bg-white/10 text-mute"
                }`}
              >
                {done ? "✓" : s.num}
              </span>
              <span>{s.title}</span>
            </button>
            {!mobile && idx < steps.length - 1 && (
              <span
                aria-hidden="true"
                className={`w-4 h-px mx-1 transition-colors ${done ? "bg-gilt/60" : "bg-white/12"}`}
              />
            )}
          </div>
        );
      })}
    </>
  );
}

export function StudioHeader({
  steps, step, go, onStartOver, isPublished, onPublishChanges, publishDisabled, saving,
}: {
  steps: StepItem[]; step: number; go: (n: number) => void; onStartOver: () => void;
  isPublished: boolean; onPublishChanges: () => void; publishDisabled: boolean; saving: boolean;
}) {
  return (
    <header className="px-4 sm:px-6 h-[56px] sm:h-[62px] border-b border-gilt/25 bg-wall-deep/92 backdrop-blur-xl sticky top-0 z-40 flex items-center justify-between gap-4 shrink-0 shadow-[0_10px_30px_-16px_rgba(0,0,0,0.9)]">
      <div className="flex items-center gap-3">
        <Link href="/" aria-label="Нүүр хуудас">
          <LamourLogo size="sm" />
        </Link>
        <span className="hidden sm:inline-block rounded-full px-2.5 py-0.5 text-[10.5px] font-medium tracking-[0.16em] uppercase bg-gilt/12 text-gilt-hi border border-gilt/35">
          Студи
        </span>
      </div>

      {/* Stepper Pills (Desktop) */}
      <div className="hidden lg:flex items-center">
        <StepPills steps={steps} step={step} go={go} />
      </div>

      <div className="flex items-center gap-2.5">
        <button type="button" onClick={onStartOver} className="px-2 py-1.5 text-xs text-mute hover:text-ivory link-quiet cursor-pointer">
          Шинээр эхлэх
        </button>
        {isPublished ? (
          <button type="button" onClick={onPublishChanges} disabled={publishDisabled} className="btn btn-gilt rounded-full px-4 py-2 text-xs sm:text-sm">
            {saving ? "Нийтэлж байна…" : "Өөрчлөлтөө нийтлэх"}
          </button>
        ) : (
          step < 5 && (
            <button type="button" onClick={() => go(step + 1)} className="hidden lg:inline-flex btn btn-gilt rounded-full px-4 py-2 text-xs font-semibold">
              Дараах алхам →
            </button>
          )
        )}
      </div>
    </header>
  );
}

export function NoticeToast({ notice }: { notice: Notice | null }) {
  return (
    <div aria-live="polite" className="fixed z-50 left-1/2 -translate-x-1/2 bottom-20 lg:bottom-6 w-[min(92vw,30rem)] pointer-events-none">
      {notice && (
        <div
          role={notice.kind === "error" ? "alert" : "status"}
          className={`toast pointer-events-auto rounded-xl px-4 py-3 text-sm shadow-2xl border ${
            notice.kind === "error" ? "bg-[#3a0d12] border-rose-400/60 text-rose-100" : "bg-paper border-gilt-lo text-ink"
          }`}
        >
          {notice.text}
        </div>
      )}
    </div>
  );
}

export function MobileStepNav({ steps, step, go }: { steps: StepItem[]; step: number; go: (n: number) => void }) {
  const pct = Math.round((step / steps.length) * 100);
  return (
    <div className="lg:hidden bg-wall-deep/95 border-b border-gilt/20 shrink-0">
      <nav aria-label="Алхмууд" className="flex items-center gap-1.5 px-3 py-2.5 overflow-x-auto no-scrollbar">
        <StepPills steps={steps} step={step} go={go} mobile />
      </nav>
      <div className="h-[2px] w-full bg-white/[0.06]">
        <div
          className="h-full bg-gradient-to-r from-gilt-lo via-gilt to-gilt-hi transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function MobileReviewTabs({ tab, setTab }: { tab: "edit" | "preview"; setTab: (t: "edit" | "preview") => void }) {
  const cls = (on: boolean) => `flex-1 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${on ? "bg-gradient-to-b from-[#f4e2b4] to-[#cfa758] text-[#19080c]" : "text-mute hover:text-ivory"}`;
  return (
    <div className="lg:hidden flex border-b border-gilt/20 bg-wall-deep/95">
      <button type="button" onClick={() => setTab("edit")} className={cls(tab === "edit")}>Шалгах хуудас</button>
      <button type="button" onClick={() => setTab("preview")} className={cls(tab === "preview")}>Музейг үзэх</button>
    </div>
  );
}

/** True while a text field has focus on a phone, i.e. while the on-screen keyboard is up. */
function useTyping() {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const isText = (el: EventTarget | null) =>
      el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !["file", "checkbox", "radio", "button", "submit"].includes(el.type));
    const onIn = (e: FocusEvent) => {
      if (!isText(e.target) || !matchMedia("(max-width: 1023px)").matches) return;
      setTyping(true);
      const el = e.target as HTMLElement;
      // the keyboard takes a moment to open; scroll once it has
      setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 300);
    };
    const onOut = (e: FocusEvent) => { if (!isText(e.relatedTarget)) setTyping(false); };
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => { document.removeEventListener("focusin", onIn); document.removeEventListener("focusout", onOut); };
  }, []);
  return typing;
}

export function MobileBottomBar({ steps, step, setStep, go }: { steps: StepItem[]; step: number; setStep: Dispatch<SetStateAction<number>>; go: (n: number) => void }) {
  const typing = useTyping();
  if (typing) return null;
  return (
    <div className="lg:hidden sticky bottom-0 z-40 bg-wall-deep/95 backdrop-blur-xl border-t border-gilt/25 px-4 pt-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] flex items-center justify-between gap-3 shadow-[0_-12px_28px_rgba(0,0,0,0.68)]">
      <div className="flex items-center gap-2">
        {step > 1 ? (
          <button
            type="button"
            onClick={() => setStep((p) => Math.max(1, p - 1))}
            className="px-3.5 py-2 rounded-full text-xs font-medium border border-white/18 bg-white/[0.04] text-[#ebd0c8] hover:text-white cursor-pointer"
          >
            ← Буцах
          </button>
        ) : (
          <span className="text-xs text-mute">Алхам 1 / {steps.length}</span>
        )}
      </div>
      <div className="text-center">
        <span className="text-xs font-semibold text-gilt-hi">{steps[step - 1]?.title}</span>
      </div>
      <div>
        {step < 5 ? (
          <button
            type="button"
            onClick={() => go(step + 1)}
            className="px-4 py-2 rounded-full text-xs font-bold bg-gradient-to-b from-[#efdcab] to-[#d3ae63] text-[#1d090d] shadow-[0_6px_16px_rgba(217,184,114,0.28)] cursor-pointer"
          >
            Дараах →
          </button>
        ) : (
          <span className="text-xs text-mute">Алхам {steps.length} / {steps.length}</span>
        )}
      </div>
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
      className={`border-b lg:border-b-0 lg:border-l border-gilt/25 bg-wall-deep flex flex-col ${
        full
          ? "fixed inset-0 z-[60]"
          : `lg:static lg:h-full lg:w-1/2 lg:flex-1 ${
              step === 4
                ? mobileTab === "preview"
                  ? "relative flex-1 min-h-[420px]"
                  : "hidden lg:flex"
                : isMobileCharPreview
                  ? collapsed
                    ? "order-first lg:order-last sticky top-[54px] z-30 h-auto shrink-0 shadow-[0_10px_28px_rgba(0,0,0,0.85)]"
                    : "order-first lg:order-last sticky top-[54px] z-30 h-[220px] sm:h-[260px] shrink-0 shadow-[0_14px_34px_rgba(0,0,0,0.88)]"
                  : "hidden lg:flex"
            }`
      }`}
    >
      <div className="px-3.5 sm:px-4 py-2 border-b border-gilt/20 bg-wall-deep/95 backdrop-blur-md flex flex-wrap items-center justify-between gap-2 text-xs text-blush/85">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span>
            Шууд харах:{" "}
            <strong className="text-[#d9b872] uppercase">{tier}</strong>
          </span>
          {step === 2 && tier === "3d" && previewZoom !== "museum" && (
            <span className="hidden xl:inline text-xs text-[#cbb5ae]">Чирээд эргүүлж харна уу</span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {isMobileCharPreview && !collapsed && (
            <Segmented<PreviewZoom>
              size="bar"
              value={previewZoom}
              onChange={setPreviewZoom}
              options={[{ id: "body", label: "Бие" }, { id: "face", label: "Царай" }, { id: "museum", label: "Музей" }]}
            />
          )}
          {isMobileCharPreview && !full && (
            <button type="button" onClick={() => setCollapsed((v) => !v)} className="lg:hidden px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[#f4ede1] transition cursor-pointer">
              {collapsed ? "Дүр харах ▾" : "Хураах ▴"}
            </button>
          )}
          <button type="button" onClick={() => { setCollapsed(false); setFull((v) => !v); }} className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[#f4ede1] transition cursor-pointer">
            {full ? "Хаах ✕" : "Бүтэн"}
          </button>
        </div>
      </div>

      <iframe
        ref={iframeRef}
        src={`/templates/${tier}.html?preview=1`}
        className={`w-full flex-1 border-0 ${collapsed && !full && isMobileCharPreview ? "hidden lg:block" : ""}`}
        title="L'AMOUR Live Preview"
        allow="autoplay; fullscreen"
      />
    </div>
  );
}

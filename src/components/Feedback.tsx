"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import FeedbackForm from "./FeedbackForm";

/** Pages that are a gift, a game or the owner's own: nobody is asked there. */
const SILENT = /^\/(s|admin|naiz\/[^/]+)(\/|$)/;

/** A page for paying has only that on it. The studio and the free demo have bars of their own at the edges, the way to pay among them: they open the window from a menu. */
const OWN_WAY = /^\/(create|demo|renew)(\/|$)/;

/** Long pages for reading: on a phone the button would lie on the words, so there it is a line at the foot of the page (FeedbackLink). */
const READING = /^\/(terms)?$/;

export const openFeedback = () => window.dispatchEvent(new Event("lamour-feedback"));

/** The same window from a line of text. */
export function FeedbackLink({ className = "", onOpen }: { className?: string; onOpen?: () => void }) {
  return <button type="button" onClick={() => { onOpen?.(); openFeedback(); }} className={`cursor-pointer ${className}`}>Санал хүсэлт</button>;
}

/** A small button in the corner of every page of the site, and the little window it opens. */
export default function Feedback() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const box = useRef<HTMLDialogElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const home = path === "/";

  // the first screen of the home page stays as it is composed; the button comes with the first scroll
  useEffect(() => {
    if (!home) { setShown(true); return; }
    // and it steps aside while something that can be pressed passes under it
    const look = () => {
      const spot = button.current?.getBoundingClientRect();
      const taken = spot && [...document.querySelectorAll("a, button, summary, input")].some((el) => {
        if (el === button.current || el.closest("dialog, [inert]")) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.bottom > spot.top && r.top < spot.bottom && r.right > spot.left && r.left < spot.right;
      });
      setShown(window.scrollY > window.innerHeight * 0.8 && !taken);
    };
    look();
    // what rises into place as it comes into view is looked at once more when it has settled
    let settled: ReturnType<typeof setTimeout>;
    const onScroll = () => { look(); clearTimeout(settled); settled = setTimeout(look, 500); };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { clearTimeout(settled); window.removeEventListener("scroll", onScroll); };
  }, [home]);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener("lamour-feedback", show);
    return () => window.removeEventListener("lamour-feedback", show);
  }, []);

  useEffect(() => {
    if (open && !box.current?.open) box.current?.showModal();
  }, [open]);

  if (SILENT.test(path)) return null;
  return (
    <>
      {!OWN_WAY.test(path) && <button
        ref={button}
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Санал хүсэлт бичих"
        data-feedback
        data-up={!READING.test(path) || undefined}
        className={`feedback-spot fixed z-40 flex h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-full border border-gilt/35 bg-wall/85 text-blush backdrop-blur-sm transition-[opacity,color] duration-300 hover:text-gilt-hi lg:px-4 ${READING.test(path) ? "max-lg:hidden" : ""} ${shown ? "" : "pointer-events-none invisible opacity-0"}`}
      >
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 4.5h13v9h-7l-3.6 3v-3H3.5z" /></svg>
        <span className="hidden text-sm lg:inline">Санал хүсэлт</span>
      </button>}
      {open && (
        <dialog
          ref={box}
          aria-label="Санал хүсэлт"
          onClose={() => setOpen(false)}
          onClick={(e) => { if (e.target === e.currentTarget) box.current?.close(); }}
          className="m-auto w-[min(92vw,26rem)] rounded-[1.25rem] border border-gilt/25 bg-wall p-0 text-ivory backdrop:bg-night/75"
        >
          <div className="p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-4">
              <h2 className="font-display text-[1.75rem] font-medium leading-none">Санал хүсэлт</h2>
              <button type="button" onClick={() => box.current?.close()} aria-label="Хаах" className="-mr-2 flex h-11 w-11 cursor-pointer items-center justify-center text-blush hover:text-ivory">
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M3 3l12 12M15 3L3 15" /></svg>
              </button>
            </div>
            <FeedbackForm
              label="Юу нэмбэл, юу засвал дээр вэ?"
              placeholder="Санаанд орсноо чөлөөтэй бичээрэй"
              thanks="Баярлалаа. Бичсэнийг чинь заавал уншина."
              about={{ kind: "word" }}
              keep="lamour-word"
              autoFocus
            />
          </div>
        </dialog>
      )}
    </>
  );
}

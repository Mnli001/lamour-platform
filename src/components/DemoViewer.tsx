"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { PRICES_MNT, type MuseumData } from "@/lib/schema";
import QPayCheckout from "./QPayCheckout";
import QRGiftCard from "./QRGiftCard";
import { saveDraftToServer } from "./studio/useDraftPersistence";

interface DemoViewerProps {
  /** Signed media URLs so the iframe can load photos/videos on any device without cookies. */
  signedDraft: MuseumData;
  /** Original unsigned media URLs used when saving slug/contact updates before checkout. */
  rawDraft: MuseumData;
  editToken: string;
}

const fmtMnt = (n: number) => `${n.toLocaleString("en-US")}₮`;

export default function DemoViewer({ signedDraft, rawDraft, editToken }: DemoViewerProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [publishedSlug, setPublishedSlug] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [slug, setSlug] = useState(rawDraft.slug || "");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");

  const latestSigned = useRef(signedDraft);
  latestSigned.current = signedDraft;

  useEffect(() => {
    function sendDraft() {
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      win.postMessage({ type: "lamour-data", data: latestSigned.current }, window.location.origin);
      win.postMessage({ type: "lamour-studio", mode: "museum", zoom: "body" }, window.location.origin);
    }

    function onMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== iframeRef.current?.contentWindow) return;
      if (event.data?.type === "lamour-ready") sendDraft();
    }

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  async function copyDemoLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  }

  async function handleSaveBeforeCheckout(): Promise<string | null> {
    const updated: MuseumData = { ...rawDraft, slug: slug.trim() };
    const res = await saveDraftToServer({
      draft: updated,
      editToken,
      phone,
      email,
    });
    return res.error;
  }

  const origPrice = PRICES_MNT[rawDraft.tier];
  const discPrice = Math.round(origPrice * 0.8);
  const editHref = `/create?m=${encodeURIComponent(rawDraft.id)}#t=${encodeURIComponent(editToken)}`;
  const fullEditUrl = typeof window !== "undefined" ? `${window.location.origin}${editHref}` : editHref;

  return (
    <div className="min-h-[100dvh] w-full bg-[#1d090d] select-none">
      <iframe
        ref={iframeRef}
        src={`/templates/${rawDraft.tier}.html?preview=1`}
        className="w-full h-full border-0 fixed inset-0 z-0"
        title={`${rawDraft.him} & ${rawDraft.her} — Demo`}
        allow="autoplay; fullscreen; camera; microphone; xr-spatial-tracking"
        allowFullScreen
      />

      {/* Top-left Demo Pill + Share/Copy Link */}
      <div className="fixed top-3 left-3 z-30 flex flex-wrap items-center gap-2 max-w-[calc(100vw-24px)]">
        <div className="inline-flex items-center gap-2 rounded-full border border-gilt/40 bg-[#14060a]/80 backdrop-blur-md px-3.5 py-1.5 text-xs text-ivory shadow-lg">
          <span className="h-2 w-2 rounded-full bg-amber-300 animate-pulse" aria-hidden="true" />
          <span className="font-semibold tracking-wider uppercase text-gilt-hi">Үнэгүй Demo</span>
          <span className="text-ivory/75 hidden sm:inline">· {rawDraft.him} &amp; {rawDraft.her}</span>
        </div>
        <button
          type="button"
          onClick={copyDemoLink}
          className="rounded-full border border-white/20 bg-[#14060a]/80 backdrop-blur-md px-3 py-1.5 text-xs text-ivory hover:border-gilt/60 transition-colors cursor-pointer shadow-lg"
        >
          {copied ? "✓ Линк хуулагдлаа" : "Demo линк хуулах"}
        </button>
      </div>

      {/* Bottom Floating Conversion Bar */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 w-[calc(100vw-24px)] max-w-lg pb-[env(safe-area-inset-bottom)]">
        <div className="rounded-2xl border border-gilt/45 bg-[#14060a]/92 backdrop-blur-xl px-3.5 py-2.5 shadow-[0_18px_50px_rgba(0,0,0,0.8)] space-y-2">
          {!publishedSlug && (
            <p className="text-[11px] text-center text-blush/85 leading-snug">
              Энэ бол түр Demo · QPay-ээр нээмэгц <strong className="text-gilt-hi">бэлгийн линк, QR карт &amp; хамт орох горим</strong> шууд идэвхжинэ
            </p>
          )}
          <div className="flex items-center justify-between gap-2">
            <Link
              href={editHref}
              className="shrink-0 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-xs sm:text-sm font-medium text-ivory hover:bg-white/10 transition-colors"
            >
              Захиа, дуу нэмэх
            </Link>
            <button
              type="button"
              onClick={() => setCheckoutOpen(true)}
              className="btn btn-gilt flex-1 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-semibold shadow-lg cursor-pointer"
            >
              {publishedSlug ? "QR бэлгийн картаа харах ✨" : `Худалдаж авах · ${fmtMnt(discPrice)}`}
            </button>
          </div>
        </div>
      </div>

      {/* Checkout / Success QR Gift Card Modal */}
      {checkoutOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={publishedSlug ? "Бэлгийн карт" : "Бүрэн хувилбар нээх"}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4 select-text"
          onClick={() => setCheckoutOpen(false)}
        >
          <div
            className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-gilt/30 bg-[#18070c] p-5 sm:p-7 text-ivory shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gilt">
                  {publishedSlug ? "Амжилттай нээгдлээ" : "Бүрэн хувилбар нээх"}
                </p>
                <h2 className="mt-1 font-serif text-2xl sm:text-3xl text-ivory">
                  {rawDraft.him} &amp; {rawDraft.her}
                </h2>
                {!publishedSlug && (
                  <ol className="mt-2 space-y-1 text-xs text-blush/85 list-decimal list-inside">
                    <li>Доор хайртдаа илгээх <strong className="text-ivory">музейн хаягаа</strong> сонгоно.</li>
                    <li><strong className="text-ivory">QPay-ээр төлнө</strong> (1 удаа төлөхөд хоёулаа ордог).</li>
                    <li>Бэлгийн линк &amp; QR карт шууд нээгдэнэ — төлсний дараа ч зураг, захиа, дуугаа хүссэн үедээ засна.</li>
                  </ol>
                )}
              </div>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                aria-label="Хаах"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-lg text-ivory hover:bg-white/10 cursor-pointer"
              >
                ×
              </button>
            </div>

            {publishedSlug ? (
              <QRGiftCard
                slug={publishedSlug}
                him={rawDraft.him}
                her={rawDraft.her}
                start={rawDraft.start}
                tier={rawDraft.tier}
                email={email}
                editUrl={fullEditUrl}
              />
            ) : (
              <QPayCheckout
                tier={rawDraft.tier}
                slug={slug}
                museumId={rawDraft.id}
                editToken={editToken}
                phone={phone}
                email={email}
                onSlugChange={setSlug}
                onSaveDraft={handleSaveBeforeCheckout}
                onPhoneChange={setPhone}
                onEmailChange={setEmail}
                onSuccess={(data) => {
                  setPublishedSlug(data.slug);
                }}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

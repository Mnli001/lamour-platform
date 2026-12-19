"use client";
import { useEffect, useRef, useState } from "react";
import { trackEvent } from "@/lib/analytics";
import { PRICES_MNT, type Tier } from "@/lib/schema";
import { STORAGE_DAYS } from "@/lib/site";
import { loadPending, savePending, usePaymentPoll, type BankLink } from "@/lib/use-payment-poll";
import QPayInvoice from "./QPayInvoice";

interface QPayCheckoutProps {
  tier: Tier;
  slug: string;
  museumId: string;
  editToken: string;
  phone: string;
  email: string;
  onSlugChange: (slug: string) => void;
  /** Saves the latest draft; resolves to an error message or null. */
  onSaveDraft: () => Promise<string | null>;
  onPhoneChange: (phone: string) => void;
  onEmailChange: (email: string) => void;
  onSuccess: (data: { slug: string; museumId: string; tier: Tier }) => void;
}

interface Invoice {
  providerInvoiceId: string;
  amountMnt: number;
  qrText: string | null;
  banks: BankLink[];
  canSimulate?: boolean;
  slug: string;
}

interface AppliedCoupon {
  code: string;
  discountPercent: number;
  originalMnt: number;
  finalMnt: number;
}

const TIER_LABEL: Record<Tier, { label: string; price: string }> = {
  "1d": { label: "Дурсамжийн цомог (1D)", price: "4,900₮" },
  "2d": { label: "Үлгэрийн музей (2D)", price: "9,900₮" },
  "3d": { label: "Гурван хэмжээст ордон (3D)", price: "14,900₮" },
};

const fmtMnt = (n: number) => `${n.toLocaleString("en-US")}₮`;
const cleanSlug = (v: string) => v.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").slice(0, 64);
const INPUT = "w-full bg-black/40 border border-white/15 px-3.5 py-3 text-base text-ivory outline-none focus:border-gilt transition-colors";

export default function QPayCheckout({
  tier,
  slug,
  museumId,
  editToken,
  phone,
  email,
  onSlugChange,
  onSaveDraft,
  onPhoneChange,
  onEmailChange,
  onSuccess,
}: QPayCheckoutProps) {
  const [slugStatus, setSlugStatus] = useState<"idle" | "checking" | "available" | "taken" | "invalid">("idle");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [host, setHost] = useState("");

  // Coupon state
  const [couponInput, setCouponInput] = useState("");
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(null);

  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;
  const autoAppliedRef = useRef(false);
  const purchaseTrackedRef = useRef(false);
  const invoiceAmountRef = useRef<number>(PRICES_MNT[tier]);
  invoiceAmountRef.current = invoice?.amountMnt ?? (appliedCoupon ? appliedCoupon.finalMnt : PRICES_MNT[tier]);

  useEffect(() => setHost(window.location.host), []);

  // Auto-apply WELCOME20 once on mount so the checkout price matches the 20% off banner/button.
  useEffect(() => {
    if (autoAppliedRef.current) return;
    autoAppliedRef.current = true;
    let cancelled = false;
    fetch("/api/qpay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "validate_coupon", couponCode: "WELCOME20", tier }),
    })
      .then((r) => r.json().then((data) => ({ ok: r.ok, data })))
      .then(({ ok, data }) => {
        if (cancelled || !ok || !data?.ok) return;
        setAppliedCoupon({
          code: data.code,
          discountPercent: data.discountPercent,
          originalMnt: data.originalMnt,
          finalMnt: data.finalMnt,
        });
        setCouponInput(data.code);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recalculate applied coupon if the user switches tiers
  useEffect(() => {
    if (!appliedCoupon) return;
    const orig = PRICES_MNT[tier];
    const finalMnt = appliedCoupon.discountPercent >= 100
      ? 0
      : Math.max(1, Math.round((orig * (100 - appliedCoupon.discountPercent)) / 100));
    setAppliedCoupon((cur) => (cur ? { ...cur, originalMnt: orig, finalMnt } : null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tier]);

  // Slug availability, debounced.
  useEffect(() => {
    if (!slug) return setSlugStatus("idle");
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return setSlugStatus("invalid");
    setSlugStatus("checking");
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/museum?check_slug=${encodeURIComponent(slug)}&museum_id=${encodeURIComponent(museumId)}`, { signal: ctrl.signal });
        const data = await res.json();
        setSlugStatus(data.available ? "available" : "taken");
      } catch {
        if (!ctrl.signal.aborted) setSlugStatus("idle");
      }
    }, 350);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [slug, museumId]);

  const pendingKey = `${museumId}:${tier}:${appliedCoupon?.code ?? ""}`;

  // A payment opened before a refresh: pick it up again (the server would also hand back the same one).
  useEffect(() => {
    const p = loadPending(pendingKey);
    if (p) setInvoice({ ...p, amountMnt: appliedCoupon ? appliedCoupon.finalMnt : PRICES_MNT[tier], slug });
    else setInvoice(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingKey]);

  const poll = usePaymentPoll(invoice?.providerInvoiceId ?? null, (r) => {
    savePending(pendingKey, null);
    if (!purchaseTrackedRef.current) {
      purchaseTrackedRef.current = true;
      trackEvent("purchase", {
        tier: (r.tier as Tier) || tier,
        value: invoiceAmountRef.current,
        currency: "MNT",
      });
    }
    onSuccessRef.current({ slug: r.slug, museumId, tier: (r.tier as Tier) || tier });
  });
  useEffect(() => {
    if (poll.status !== "cancelled") return;
    savePending(pendingKey, null);
    setInvoice(null);
    setError("Төлбөрийн хугацаа дууссан тул нэхэмжлэх цуцлагдлаа. Доорх товчоор шинээр төлнө үү.");
  }, [poll.status, pendingKey]);

  async function applyCoupon(overrideCode?: string) {
    const code = (overrideCode ?? couponInput).trim().toUpperCase();
    if (!code) return;
    if (overrideCode) setCouponInput(code);
    setCouponError("");
    setCouponLoading(true);
    try {
      const res = await fetch("/api/qpay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "validate_coupon", couponCode: code, tier }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setCouponError(data.error || "Код буруу байна.");
        setAppliedCoupon(null);
      } else {
        setAppliedCoupon({
          code: data.code,
          discountPercent: data.discountPercent,
          originalMnt: data.originalMnt,
          finalMnt: data.finalMnt,
        });
        setCouponInput(data.code);
      }
    } catch {
      setCouponError("Сүлжээний алдаа гарлаа. Дахин оролдоно уу.");
    } finally {
      setCouponLoading(false);
    }
  }

  function removeCoupon() {
    setAppliedCoupon(null);
    setCouponInput("");
    setCouponError("");
  }

  const submitting = useRef(false);
  async function createInvoice() {
    // one payment at a time, however fast the button is pressed
    if (submitting.current) return;
    submitting.current = true;
    setError("");
    setLoading(true);
    try {
      const saveError = await onSaveDraft();
      if (saveError) throw new Error(saveError);

      const res = await fetch("/api/qpay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_invoice",
          museumId,
          editToken,
          ...(appliedCoupon ? { couponCode: appliedCoupon.code } : {}),
        }),
      });
      const data = await res.json();
      if (res.status === 409 && data.published && data.slug) {
        savePending(pendingKey, null);
        return onSuccess({ slug: data.slug, museumId, tier });
      }
      if (!res.ok || !data.ok) throw new Error(data.error || "Нэхэмжлэх үүсгэж чадсангүй.");
      if (data.alreadyPaid) {
        savePending(pendingKey, null);
        return onSuccess({ slug: data.slug, museumId, tier: data.tier });
      }
      savePending(pendingKey, { providerInvoiceId: data.providerInvoiceId, qrText: data.qrText, banks: data.banks ?? [], canSimulate: data.canSimulate, at: Date.now() });
      trackEvent("begin_checkout", {
        tier,
        value: typeof data.amountMnt === "number" ? data.amountMnt : (appliedCoupon ? appliedCoupon.finalMnt : PRICES_MNT[tier]),
        currency: "MNT",
        ...(appliedCoupon ? { coupon: appliedCoupon.code } : {}),
      });
      setInvoice(data);
    } catch (err) {
      setError(err instanceof Error && err.message !== "Failed to fetch" ? err.message : "Сүлжээний алдаа гарлаа. Интернэтээ шалгаад дахин оролдоно уу.");
    } finally {
      setLoading(false);
      submitting.current = false;
    }
  }

  async function simulatePayment() {
    if (!invoice) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/qpay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "simulate_paid", providerInvoiceId: invoice.providerInvoiceId }),
      });
      const data = await res.json();
      if (data.ok && data.paid) { savePending(pendingKey, null); onSuccess({ slug: data.slug, museumId, tier: data.tier }); }
      else setError(data.error || "Туршилтын төлбөр амжилтгүй.");
    } catch {
      setError("Сүлжээний алдаа.");
    } finally {
      setLoading(false);
    }
  }

  const slugHint = {
    idle: "Жижиг латин үсэг, тоо, зураас ашиглана. Нийтэлсний дараа өөрчлөгдөхгүй.",
    checking: "Шалгаж байна…",
    available: "Энэ хаяг чөлөөтэй.",
    taken: "Энэ хаягийг өөр музей авсан байна. Өөр нэр сонгоно уу.",
    invalid: "Зураасаар эхлэх, төгсөх, давхар зураас бичих боломжгүй.",
  }[slugStatus];
  const slugBad = slugStatus === "taken" || slugStatus === "invalid";

  const finalPriceMnt = appliedCoupon ? appliedCoupon.finalMnt : PRICES_MNT[tier];
  const isFree = appliedCoupon !== null && finalPriceMnt === 0;

  return (
    <div className="space-y-7 max-w-xl">
      <div className="py-4 border-y border-gilt/35 space-y-1.5">
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-base text-ivory">{TIER_LABEL[tier].label}</span>
          <div className="flex items-baseline gap-2.5">
            {appliedCoupon && (
              <span className="font-serif text-lg text-mute line-through tabular-nums">
                {fmtMnt(appliedCoupon.originalMnt)}
              </span>
            )}
            <span className="font-serif text-3xl text-gilt-hi tabular-nums">
              {appliedCoupon ? (isFree ? "0₮" : fmtMnt(finalPriceMnt)) : TIER_LABEL[tier].price}
            </span>
          </div>
        </div>
        <p className="text-xs text-ivory/75">Нэг хүн авахад хоёулаа ордог — Хайрын бэлэг + хамтын ертөнц</p>
      </div>

      {!invoice ? (
        <div className="space-y-6">
          <div>
            <label htmlFor="slug" className="block text-sm text-ivory mb-2">
              Музейн хаяг
            </label>
            <div className={`flex items-center bg-black/40 border px-3.5 focus-within:border-gilt transition-colors ${slugBad ? "border-rose-400/70" : "border-white/15"}`}>
              <span className="text-mute text-sm select-none truncate max-w-[45%]">{host}/s/</span>
              <input
                id="slug"
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={slug}
                onChange={(e) => onSlugChange(cleanSlug(e.target.value))}
                placeholder="bat-saraa"
                aria-describedby="slug-hint"
                aria-invalid={slugBad}
                className="flex-1 min-w-0 bg-transparent border-0 outline-none py-3 text-base text-gilt-hi"
              />
            </div>
            <p id="slug-hint" role="status" className={`mt-2 text-sm ${slugBad ? "text-rose-200" : slugStatus === "available" ? "text-emerald-300" : "text-mute"}`}>
              {slugHint}
            </p>
          </div>

          <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <legend className="text-sm text-ivory mb-2">Холбоо барих (заавал биш)</legend>
            <label className="block text-sm text-mute">
              Утас
              <input type="tel" autoComplete="tel" value={phone} onChange={(e) => onPhoneChange(e.target.value)} placeholder="9911 0000" className={`${INPUT} mt-1`} />
            </label>
            <label className="block text-sm text-mute">
              И-мэйл (Gmail)
              <input type="email" autoComplete="email" value={email} onChange={(e) => onEmailChange(e.target.value)} placeholder="ner@gmail.com" className={`${INPUT} mt-1`} />
            </label>
            <p className="sm:col-span-2 text-sm text-mute">Музейн бэлгийн холбоос, төлбөрийн баталгаажуулалт болон мэдээллийг таны и-мэйл рүү илгээнэ.</p>
          </fieldset>

          {/* Coupon code section */}
          <div>
            <label htmlFor="coupon-code" className="block text-sm text-ivory mb-2">
              Хөнгөлөлтийн код (заавал биш)
            </label>
            {appliedCoupon ? (
              <div className="flex items-center justify-between gap-3 bg-emerald-500/10 border border-emerald-400/35 px-3.5 py-2.5 text-sm">
                <div className="flex items-center gap-2 min-w-0">
                  <code className="font-mono text-emerald-200 tracking-wide">{appliedCoupon.code}</code>
                  <span className="text-emerald-300">−{appliedCoupon.discountPercent}%</span>
                </div>
                <button
                  type="button"
                  onClick={removeCoupon}
                  className="text-xs text-mute hover:text-ivory underline underline-offset-2 shrink-0 cursor-pointer"
                >
                  Арилгах
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex gap-2">
                  <input
                    id="coupon-code"
                    type="text"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    value={couponInput}
                    onChange={(e) => {
                      setCouponInput(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""));
                      if (couponError) setCouponError("");
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        applyCoupon();
                      }
                    }}
                    placeholder="WELCOME20"
                    className={`${INPUT} font-mono uppercase`}
                  />
                  <button
                    type="button"
                    onClick={() => applyCoupon()}
                    disabled={couponLoading || !couponInput.trim()}
                    className="btn btn-line px-4 py-3 text-sm shrink-0"
                  >
                    {couponLoading ? "Шалгаж байна…" : "Хэрэглэх"}
                  </button>
                </div>
                <button
                  type="button"
                  disabled={couponLoading}
                  onClick={() => applyCoupon("WELCOME20")}
                  className="inline-flex items-center gap-2 rounded-full border border-gilt/40 bg-gilt/10 px-3.5 py-1.5 text-xs text-gilt-hi hover:bg-gilt/20 transition-colors cursor-pointer"
                >
                  <span aria-hidden="true">✦</span>
                  <span>12-р сарын 20% хямдрал: <strong className="font-mono">WELCOME20</strong> шууд ашиглах</span>
                </button>
              </div>
            )}
            {couponError && (
              <p role="alert" className="mt-2 text-sm text-rose-200">
                {couponError}
              </p>
            )}
          </div>

          {error && (
            <p role="alert" className="text-sm text-rose-100 border-l-2 border-rose-400 pl-3">
              {error}
            </p>
          )}

          <button type="button" onClick={createInvoice} disabled={loading || !slug || slugBad || slugStatus === "checking"} className="btn btn-gilt w-full px-6 py-4 text-base">
            {loading
              ? (isFree ? "Нийтэлж байна…" : "Нэхэмжлэх үүсгэж байна…")
              : (isFree ? "Үнэгүй нийтлэх (100% хөнгөлөлт)" : `QPay-ээр ${fmtMnt(finalPriceMnt)} төлөх`)}
          </button>
          <p className="text-sm text-mute leading-relaxed">
            Музей нийтлэгдсэнээс хойш {STORAGE_DAYS} хоног нээлттэй байна. Төлснөөр та{" "}
            <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-gilt-hi underline underline-offset-2">
              үйлчилгээний нөхцөл, буцаалтын журам
            </a>
            -ыг зөвшөөрч байна.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          <div>
            <h4 className="font-serif text-2xl text-ivory">Төлбөрөө хийнэ үү</h4>
            <p className="mt-1 text-sm text-blush leading-relaxed">
              Төлбөр баталгаажмагц энэ хуудас өөрөө шинэчлэгдэж, бэлгийн карт тань гарч ирнэ.
            </p>
          </div>

          {invoice.qrText && <QPayInvoice qrText={invoice.qrText} banks={invoice.banks ?? []} />}

          {poll.status === "slow" ? (
            <p role="status" className="text-sm text-mute">
              Төлбөр хараахан баталгаажаагүй байна. Төлсөн бол{" "}
              <button type="button" onClick={poll.retry} className="text-gilt-hi underline underline-offset-2 cursor-pointer">дахин шалгах</button>
              {" "}товчийг дарна уу. Төлбөр хийгдсэн бол музей тань автоматаар нийтлэгдэнэ.
            </p>
          ) : (
            <p role="status" className="flex items-center gap-2.5 text-sm text-mute">
              <span className="w-2 h-2 rounded-full bg-gilt animate-pulse" aria-hidden="true" />
              Төлбөрийг хүлээж байна…
            </p>
          )}

          {error && (
            <p role="alert" className="text-sm text-rose-100 border-l-2 border-rose-400 pl-3">
              {error}
            </p>
          )}

          {invoice.canSimulate && (
            <div className="pt-4 border-t border-dashed border-white/20">
              <button type="button" onClick={simulatePayment} disabled={loading} className="btn btn-line px-4 py-2.5 text-sm">
                Хөгжүүлэлтийн горим: төлсөн гэж тэмдэглэх
              </button>
            </div>
          )}

          <button type="button" onClick={() => { savePending(pendingKey, null); setInvoice(null); }} className="text-sm text-mute link-quiet cursor-pointer">
            Хаягаа өөрчлөх
          </button>
        </div>
      )}
    </div>
  );
}

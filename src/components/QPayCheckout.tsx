"use client";
import { useEffect, useRef, useState } from "react";
import { trackEvent, trackStep } from "@/lib/analytics";
import { forgetPayments, openPaymentKey } from "@/lib/demo-storage";
import { useFive } from "@/lib/five";
import { fivePrice, fmtMnt, PROMO, shownPrice } from "@/lib/promo";
import { PRICES_MNT, type Tier } from "@/lib/schema";
import { STORAGE_DAYS } from "@/lib/site";
import { loadPending, savePending, usePaymentPoll, type PendingPayment } from "@/lib/use-payment-poll";
import ClosedRow from "./ClosedRow";
import FiveChoice from "./FiveChoice";
import { usePromo } from "./Promo";
import { PaidFor, PayError, WaitingForMoney } from "./PayParts";
import QPayInvoice from "./QPayInvoice";
import { input } from "./studio/constants";
import { ourWords } from "./studio/logic";

interface QPayCheckoutProps {
  /** whose museum it is, as it is shown over the picture */
  names: string;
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

interface AppliedCoupon {
  code: string;
  discountPercent: number;
  originalMnt: number;
  finalMnt: number;
}

/** The payment as the server opened it. Its amount is what the bank takes, whatever the page would ask for a new one. */
interface Invoice extends PendingPayment {
  /** missing on one opened before the amount was kept */
  amountMnt?: number;
  coupon?: AppliedCoupon | null;
  five?: boolean;
}

const TIER_LABEL: Record<Tier, string> = {
  "1d": "1D Цомог",
  "2d": "2D Музей",
  "3d": "3D Ордон",
};

/** Said beside the price: how many can be inside together is the difference between the versions. */
const WHO_COMES: Record<Tier, string> = {
  "1d": "Нэг удаа төлнө, нэг утаснаас үзнэ.",
  "2d": "Нэг удаа төлнө, хоёулаа орно.",
  "3d": "Нэг удаа төлнө, хоёулаа орно.",
};

const cleanSlug = (v: string) => v.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").slice(0, 64);

export default function QPayCheckout({
  names,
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
  /** whether this site can send e-mail at all: an address is asked for only when something will arrive at it */
  const [mail, setMail] = useState(false);

  const promo = usePromo();
  const saleCode = promo?.code;
  // the friends' package has its own price and takes no code
  const wantsFive = useFive() && tier === "3d";

  // Coupon state; the code of the sale is asked about from the first moment
  const [couponInput, setCouponInput] = useState("");
  const [couponLoading, setCouponLoading] = useState(Boolean(saleCode));
  const [couponError, setCouponError] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(null);

  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;
  const autoAppliedRef = useRef(false);
  const purchaseTrackedRef = useRef(false);
  const invoiceAmountRef = useRef<number>(PRICES_MNT[tier]);
  invoiceAmountRef.current = invoice?.amountMnt ?? (wantsFive ? fivePrice(Boolean(promo)) : appliedCoupon ? appliedCoupon.finalMnt : PRICES_MNT[tier]);

  useEffect(() => setHost(window.location.host), []);

  function done(data: { slug: string; museumId: string; tier: Tier }) {
    trackStep("paid", { t: data.tier });
    onSuccessRef.current(data);
  }

  // how far they come, and what stands in their way here
  useEffect(() => trackStep("checkout", { t: tier }), [tier]);
  useEffect(() => {
    if (slugStatus === "taken") trackStep("hitch", { d: "slug_taken", t: tier });
    else if (slugStatus === "invalid") trackStep("hitch", { d: "slug_bad", t: tier });
  }, [slugStatus, tier]);
  useEffect(() => {
    if (couponError) trackStep("hitch", { d: "coupon_bad", t: tier });
  }, [couponError, tier]);

  // While the sale runs its code is filled in, so the price here is the one shown on every page. If the server
  // refuses it the buyer is told before paying; without the sale nothing is filled in.
  const [saleRefused, setSaleRefused] = useState(false);
  useEffect(() => {
    if (saleRefused) trackStep("hitch", { d: "sale_refused", t: tier });
  }, [saleRefused, tier]);
  useEffect(() => {
    if (!saleCode || autoAppliedRef.current) return;
    autoAppliedRef.current = true;
    void applyCoupon(saleCode, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saleCode]);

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
        setMail(data.mail === true);
      } catch {
        if (!ctrl.signal.aborted) setSlugStatus("idle");
      }
    }, 350);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [slug, museumId]);

  // A payment opened before a refresh is picked up again, whichever code it was opened with: it may be paid already.
  useEffect(() => {
    const key = openPaymentKey(museumId, tier);
    setInvoice(key ? loadPending(key) : null);
  }, [museumId, tier]);
  function keep(p: Invoice) {
    forgetPayments(museumId, tier);
    savePending(`${museumId}:${tier}:${p.coupon?.code ?? ""}`, p);
    setInvoice(p);
  }
  function letGo() {
    forgetPayments(museumId, tier);
    setInvoice(null);
  }

  const poll = usePaymentPoll(invoice?.providerInvoiceId ?? null, (r) => {
    forgetPayments(museumId, tier);
    if (!purchaseTrackedRef.current) {
      purchaseTrackedRef.current = true;
      trackEvent("purchase", {
        tier: (r.tier as Tier) || tier,
        value: invoiceAmountRef.current,
        currency: "MNT",
      });
    }
    done({ slug: r.slug, museumId, tier: (r.tier as Tier) || tier });
  });
  useEffect(() => {
    if (poll.status === "slow") trackStep("hitch", { d: "pay_slow", t: tier });
    if (poll.status !== "cancelled") return;
    trackStep("hitch", { d: "pay_expired", t: tier });
    letGo();
    setError("Төлбөрийн хугацаа дуусчихлаа. Доорх товчоор дахин төлөөрэй.");
  }, [poll.status]);

  async function applyCoupon(overrideCode?: string, auto = false) {
    const code = (overrideCode ?? couponInput).trim().toUpperCase();
    if (!code) return;
    setCouponError("");
    setSaleRefused(false);
    setCouponLoading(true);
    try {
      const res = await fetch("/api/qpay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "validate_coupon", couponCode: code, tier }),
        signal: AbortSignal.timeout?.(12_000),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (auto) setSaleRefused(true);
        else setCouponError(data.error || "Код буруу байна.");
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
      if (auto) setSaleRefused(true);
      else setCouponError("Сүлжээний алдаа гарлаа. Дахин оролдоорой.");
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
          ...(wantsFive ? { five: true } : appliedCoupon ? { couponCode: appliedCoupon.code } : {}),
        }),
      });
      const data = await res.json();
      if (res.status === 409 && data.published && data.slug) {
        return done({ slug: data.slug, museumId, tier });
      }
      if (!res.ok || !data.ok) {
        // the code may have ended since it was checked: ask again, so the price here is the one the next press pays
        if (res.status === 400 && appliedCoupon) void applyCoupon(appliedCoupon.code, appliedCoupon.code === PROMO.code);
        throw new Error(data.error || "Нэхэмжлэх үүсгэж чадсангүй.");
      }
      if (data.alreadyPaid) return done({ slug: data.slug, museumId, tier: data.tier });
      trackStep("qr", { t: tier });
      trackEvent("begin_checkout", {
        tier,
        value: typeof data.amountMnt === "number" ? data.amountMnt : finalPriceMnt,
        currency: "MNT",
        ...(appliedCoupon && !wantsFive ? { coupon: appliedCoupon.code } : {}),
      });
      keep({
        providerInvoiceId: data.providerInvoiceId,
        qrText: data.qrText,
        banks: data.banks ?? [],
        canSimulate: data.canSimulate,
        at: Date.now(),
        amountMnt: data.amountMnt,
        coupon: wantsFive ? null : appliedCoupon,
        five: wantsFive,
      });
    } catch (err) {
      trackStep("hitch", { d: "invoice_failed", t: tier });
      setError(ourWords(err, "Сүлжээний алдаа гарлаа. Интернэтээ шалгаад дахин оролдоорой."));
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
      if (data.ok && data.paid) { forgetPayments(museumId, tier); done({ slug: data.slug, museumId, tier: data.tier }); }
      else setError(data.error || "Туршилтын төлбөр амжилтгүй.");
    } catch {
      setError("Сүлжээний алдаа.");
    } finally {
      setLoading(false);
    }
  }

  const slugHint = {
    idle: "Жижиг латин үсэг, тоо, зураас. Төлсний дараа өөрчлөгдөхгүй.",
    checking: "Шалгаж байна…",
    available: "Энэ хаяг чөлөөтэй. Төлсний дараа өөрчлөгдөхгүй.",
    taken: "Энэ хаягийг өөр хүн авсан байна. Өөрөөр бичээрэй.",
    invalid: "Зураасаар эхэлж, төгсөж болохгүй.",
  }[slugStatus];
  const slugBad = slugStatus === "taken" || slugStatus === "invalid";

  // the invoice takes the place of a long form: its first line has to be in sight
  const box = useRef<HTMLDivElement>(null);
  const invoiceId = invoice?.providerInvoiceId;
  useEffect(() => {
    if (!invoiceId) return;
    box.current?.scrollIntoView({ block: "start" });
    box.current?.focus({ preventScroll: true });
  }, [invoiceId]);

  const finalPriceMnt = wantsFive ? fivePrice(Boolean(promo)) : appliedCoupon ? appliedCoupon.finalMnt : PRICES_MNT[tier];
  const isFree = !wantsFive && appliedCoupon !== null && finalPriceMnt === 0;
  // an open payment keeps its own price; while the sale's code is being checked the advertised price stands there, dimmed
  const asking = !wantsFive && !invoice && couponLoading && !appliedCoupon && Boolean(promo);
  const coupon = invoice ? invoice.coupon : wantsFive ? null : appliedCoupon;
  const five = invoice ? Boolean(invoice.five) : wantsFive;
  const oldMnt = coupon ? coupon.originalMnt : five && promo ? fivePrice(false) : null;
  const priceMnt = invoice?.amountMnt ?? (asking ? shownPrice(tier, true) : finalPriceMnt);

  const code = "font-sans tracking-[0.04em]";

  return (
    <div ref={box} tabIndex={-1} className="mx-auto max-w-[420px] scroll-mt-20 space-y-6">
      <div>
        <PaidFor tier={tier} names={names} what={TIER_LABEL[tier]} />
        <p className="mt-5 flex items-baseline justify-center gap-3 tabular-nums">
          <span className={`text-[2.5rem] font-medium leading-none text-gilt-hi transition-opacity ${asking ? "opacity-50" : ""}`}>{fmtMnt(priceMnt)}</span>
          {oldMnt !== null && (
            <s className="text-base text-mute">
              <span className="sr-only">Үндсэн үнэ </span>
              {fmtMnt(oldMnt)}
            </s>
          )}
        </p>
        <p className="mt-2 text-center text-[0.9375rem] leading-relaxed text-balance text-blush">
          {coupon && <span className="text-gilt-hi">{coupon.discountPercent}% хямдарсан.</span>}{" "}
          <span className="inline-block">{five ? "Нэг удаа төлнө, тав хүртэл хүн орно." : WHO_COMES[tier]}</span>
        </p>
        {saleRefused && !invoice && (
          <p role="status" className="mt-2 text-center text-[0.9375rem] leading-relaxed text-ivory">
            {promo ? `${promo.percent}% хямдралын код (${promo.code}) одоогоор хэрэглэгдсэнгүй. ` : "Хямдрал дууссан байна. "}Дээрх үнээр төлөгдөнө.{" "}
            {promo && (
              <button type="button" onClick={() => applyCoupon(promo.code, true)} disabled={couponLoading} className="min-h-11 cursor-pointer text-gilt-hi link-quiet">
                Дахин оролдох
              </button>
            )}
          </p>
        )}
      </div>

      {tier === "3d" && !invoice && <FiveChoice />}

      {!invoice ? (
        <div>
          <fieldset className="grid grid-cols-2 gap-x-3 gap-y-2 pb-5">
            <legend className="mb-3 text-[0.9375rem] text-ivory">Холбоо барих (заавал биш)</legend>
            <label className={`block text-sm text-blush ${mail ? "" : "col-span-2"}`}>
              Утас
              <input type="tel" autoComplete="tel" value={phone} onChange={(e) => onPhoneChange(e.target.value)} placeholder="9911 0000" className={`${input} mt-1.5`} />
            </label>
            {mail && <label className="block text-sm text-blush">
              И-мэйл
              <input type="email" autoComplete="email" value={email} onChange={(e) => onEmailChange(e.target.value)} placeholder="ner@gmail.com" className={`${input} mt-1.5`} />
            </label>}
            <p className="col-span-2 text-sm leading-relaxed text-mute">{mail ? "И-мэйлээ бичвэл бэлгийн холбоос, төлбөрийн баталгааг чинь илгээнэ." : "Холбоосоо алдвал энэ дугаараар чинь олж өгнө."}</p>
          </fieldset>

          <ClosedRow label="Бэлгийн хаяг" value={slug ? `/s/${slug}` : ""} openNow={!slug || slugBad}>
            <label htmlFor="slug" className="sr-only">Музейн хаяг</label>
            <div className={`field flex min-h-12 items-center !rounded-[0.875rem] !py-0 focus-within:border-gilt-hi ${slugBad ? "!border-gilt-hi" : ""}`}>
              <span className="max-w-[45%] shrink-0 select-none truncate text-sm text-mute">{host}/s/</span>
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
                className="h-12 min-w-0 flex-1 border-0 bg-transparent text-base text-gilt-hi outline-none"
              />
            </div>
            <p id="slug-hint" role="status" className={`mt-2 text-sm leading-relaxed ${slugBad ? "text-gilt-hi" : slugStatus === "available" ? "text-blush" : "text-mute"}`}>
              {slugHint}
            </p>
          </ClosedRow>

          {!wantsFive && <ClosedRow
            label={appliedCoupon ? "Хямдралын код" : "Код байгаа юу?"}
            value={appliedCoupon && <span className="text-gilt-hi"><span className={code}>{appliedCoupon.code}</span> −{appliedCoupon.discountPercent}%</span>}
            openNow={Boolean(couponError)}
          >
            {appliedCoupon ? (
              <div className="flex items-center justify-between gap-4 text-[0.9375rem] text-blush">
                <span>Өөр кодтой юу?</span>
                <button type="button" onClick={removeCoupon} className="min-h-11 shrink-0 cursor-pointer text-gilt-hi link-quiet">
                  Арилгах
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <label htmlFor="coupon-code" className="sr-only">Хямдралын код</label>
                <div className="flex gap-2">
                  <input
                    id="coupon-code"
                    type="text"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    value={couponInput}
                    placeholder="Код"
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
                    className={`${input} ${code} uppercase`}
                  />
                  <button type="button" onClick={() => applyCoupon()} disabled={couponLoading || !couponInput.trim()} className="btn btn-line shrink-0 px-5 text-sm">
                    {couponLoading ? "Шалгаж байна…" : "Хэрэглэх"}
                  </button>
                </div>
                {couponError && <p role="alert" className="text-sm text-gilt-hi">{couponError}</p>}
                {promo && !saleRefused && !couponLoading && (
                  <button type="button" onClick={() => applyCoupon(promo.code)} className="min-h-11 cursor-pointer text-sm text-gilt-hi link-quiet">
                    {promo.percent}% хямдрал: {promo.code}
                  </button>
                )}
              </div>
            )}
          </ClosedRow>}

          {/* the button and what one agrees to with it stay together, at the bottom of the screen on a phone; so does what went wrong */}
          <div className="pay-foot">
            {error && <div className="pb-4"><PayError>{error}</PayError></div>}
            <button type="button" onClick={createInvoice} disabled={loading || (couponLoading && !wantsFive) || !slug || slugBad || slugStatus === "checking"} className="btn btn-gilt min-h-14 w-full px-6 text-base tabular-nums">
              {couponLoading && !wantsFive ? "Үнийг тооцож байна…" : loading
                ? (isFree ? "Нийтэлж байна…" : "Нэхэмжлэх үүсгэж байна…")
                : (isFree ? "Үнэгүй нийтлэх" : `QPay-ээр ${fmtMnt(finalPriceMnt)} төлөх`)}
            </button>
            <p className="mt-2.5 text-center text-[0.8125rem] leading-snug text-mute">
              Музей {STORAGE_DAYS} хоног нээлттэй. Төлснөөр{" "}
              <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-blush link-quiet">
                үйлчилгээний нөхцөл, буцаалтын журмыг
              </a>{" "}
              зөвшөөрнө.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {invoice.qrText && <QPayInvoice qrText={invoice.qrText} banks={invoice.banks ?? []} />}

          <WaitingForMoney slow={poll.status === "slow"} onRetry={poll.retry}>Төлбөр хийгдсэн бол музей чинь өөрөө нээгдэнэ.</WaitingForMoney>

          {error && <PayError>{error}</PayError>}

          {invoice.canSimulate && (
            <div className="border-t border-dashed border-white/20 pt-4">
              <button type="button" onClick={simulatePayment} disabled={loading} className="btn btn-line px-4 py-2.5 text-sm">
                Хөгжүүлэлтийн горим: төлсөн гэж тэмдэглэх
              </button>
            </div>
          )}

          <button type="button" onClick={letGo} className="min-h-11 cursor-pointer text-sm text-mute link-quiet hover:text-gilt-hi">
            Хаяг, кодоо солих
          </button>
        </div>
      )}
    </div>
  );
}

"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Tier } from "@/lib/schema";
import { loadPending, savePending, usePaymentPoll, type PendingPayment } from "@/lib/use-payment-poll";
import { PaidFor, PayError, WaitingForMoney } from "./PayParts";
import QPayInvoice from "./QPayInvoice";
import { ourWords } from "./studio/logic";

type Invoice = PendingPayment;

/** Opens a renewal invoice, shows QPay, and polls until the payment is confirmed. Its lights come back on when it is paid. */
export default function RenewCheckout({ slug, tier, priceLabel, names, closed, children }: {
  slug: string;
  tier: Tier;
  priceLabel: string;
  names: string;
  closed: boolean;
  /** the dates and the deletion rule */
  children: ReactNode;
}) {
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    const p = loadPending(slug);
    if (p) setInvoice(p);
  }, [slug]);

  const poll = usePaymentPoll(done ? null : invoice?.providerInvoiceId ?? null, () => { savePending(slug, null); setDone(true); });
  useEffect(() => {
    if (poll.status !== "cancelled") return;
    savePending(slug, null);
    setInvoice(null);
    setError("Төлбөрийн хугацаа дуусчихлаа. Дахин төлөөрэй.");
  }, [poll.status, slug]);
  const submitting = useRef(false);

  async function post(body: object) {
    const res = await fetch("/api/qpay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Алдаа гарлаа. Дахин оролдоорой.");
    return data;
  }

  async function start() {
    if (submitting.current) return;
    submitting.current = true;
    setError("");
    setLoading(true);
    try {
      const data = await post({ action: "create_renewal", slug });
      if (data.alreadyPaid) return setDone(true);
      const p = { providerInvoiceId: data.providerInvoiceId, qrText: data.qrText, banks: data.banks ?? [], canSimulate: data.canSimulate, at: Date.now() };
      savePending(slug, p);
      setInvoice(p);
    } catch (e) {
      setError(ourWords(e, "Сүлжээний алдаа гарлаа. Интернэтээ шалгаад дахин оролдоорой."));
    } finally {
      setLoading(false);
      submitting.current = false;
    }
  }

  async function simulate() {
    try {
      await post({ action: "simulate_paid", providerInvoiceId: invoice!.providerInvoiceId });
      savePending(slug, null);
      setDone(true);
    } catch (e) {
      setError(ourWords(e, "Алдаа гарлаа."));
    }
  }

  if (done) {
    return (
      <div className="space-y-6 text-center" role="status">
        <PaidFor tier={tier} names={names} what="Гэрэл нь дахин аслаа." />
        <a href={`/s/${slug}`} className="btn btn-gilt min-h-14 w-full px-6 text-base">
          Музей рүү орох
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PaidFor tier={tier} names={names} what="Музейн хугацаа сунгах" lit={!closed} />
      {!invoice ? (
        <>
          {children}
          {error && <PayError>{error}</PayError>}
          <div>
            <button type="button" onClick={start} disabled={loading} className="btn btn-gilt min-h-14 w-full px-6 text-base tabular-nums">
              {loading ? "Нэхэмжлэх үүсгэж байна…" : `QPay-ээр ${priceLabel} төлж сунгах`}
            </button>
            <p className="mt-2.5 text-center text-[0.8125rem] leading-snug text-mute">
              Төлснөөр{" "}
              <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-blush link-quiet">
                үйлчилгээний нөхцөлийг
              </a>{" "}
              зөвшөөрнө.
            </p>
          </div>
        </>
      ) : (
        <>
          {invoice.qrText && <QPayInvoice qrText={invoice.qrText} banks={invoice.banks} />}
          <WaitingForMoney slow={poll.status === "slow"} onRetry={poll.retry} />
          {error && <PayError>{error}</PayError>}
          {invoice.canSimulate && (
            <div className="border-t border-dashed border-white/20 pt-4">
              <button type="button" onClick={simulate} className="btn btn-line px-4 py-2.5 text-sm">
                Хөгжүүлэлтийн горим: төлсөн гэж тэмдэглэх
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

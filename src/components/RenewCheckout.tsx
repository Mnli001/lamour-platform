"use client";

import { useEffect, useRef, useState } from "react";
import { loadPending, savePending, usePaymentPoll, type PendingPayment } from "@/lib/use-payment-poll";
import QPayInvoice from "./QPayInvoice";

type Invoice = PendingPayment;

/** Opens a renewal invoice, shows QPay, and polls until the payment is confirmed. */
export default function RenewCheckout({ slug, priceLabel }: { slug: string; priceLabel: string }) {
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
    setError("Төлбөрийн хугацаа дууссан тул нэхэмжлэх цуцлагдлаа. Дахин төлнө үү.");
  }, [poll.status, slug]);
  const submitting = useRef(false);

  async function post(body: object) {
    const res = await fetch("/api/qpay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Алдаа гарлаа. Дахин оролдоно уу.");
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
      setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Сүлжээний алдаа гарлаа. Интернэтээ шалгаад дахин оролдоно уу.");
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
      setError(e instanceof Error ? e.message : "Алдаа гарлаа.");
    }
  }

  if (done) {
    return (
      <div className="space-y-4" role="status">
        <p className="font-display text-2xl text-gilt-hi">Музей сунгагдлаа</p>
        <a href={`/s/${slug}`} className="btn btn-gilt px-6 py-4 text-base">
          Музей рүү орох
        </a>
      </div>
    );
  }

  if (!invoice) {
    return (
      <div className="space-y-3">
        {error && (
          <p role="alert" className="text-sm text-rose-100 border-l-2 border-rose-400 pl-3">
            {error}
          </p>
        )}
        <button type="button" onClick={start} disabled={loading} className="btn btn-gilt w-full px-6 py-4 text-base">
          {loading ? "Нэхэмжлэх үүсгэж байна…" : `QPay-ээр ${priceLabel} төлж сунгах`}
        </button>
        <p className="text-sm text-mute">
          Төлснөөр та{" "}
          <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-gilt-hi underline underline-offset-2">
            үйлчилгээний нөхцөл
          </a>
          -ийг зөвшөөрч байна.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {invoice.qrText && <QPayInvoice qrText={invoice.qrText} banks={invoice.banks} />}
      {poll.status === "slow" ? (
        <p role="status" className="text-sm text-mute">
          Төлбөр хараахан баталгаажаагүй байна. Төлсөн бол{" "}
          <button type="button" onClick={poll.retry} className="text-gilt-hi underline underline-offset-2 cursor-pointer">дахин шалгах</button>
          {" "}товчийг дарна уу.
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
          <button type="button" onClick={simulate} className="btn btn-line px-4 py-2.5 text-sm">
            Хөгжүүлэлтийн горим: төлсөн гэж тэмдэглэх
          </button>
        </div>
      )}
    </div>
  );
}

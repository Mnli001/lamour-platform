"use client";

import { useEffect, useRef, useState } from "react";
import { fmtMnt, upgradePrice } from "@/lib/promo";
import type { Tier } from "@/lib/schema";
import { STORAGE_DAYS } from "@/lib/site";
import { loadPending, savePending, usePaymentPoll, type PendingPayment } from "@/lib/use-payment-poll";
import { PayError, WaitingForMoney } from "./PayParts";
import { usePromo } from "./Promo";
import QPayInvoice from "./QPayInvoice";
import { ourWords } from "./studio/logic";

interface Invoice extends PendingPayment {
  amountMnt?: number;
}

const NOW: Record<"1d" | "2d", string> = { "1d": "1D Цомгийг нэг утаснаас үзнэ.", "2d": "2D Музейд хоёулаа орно." };

/** The owner of a paid 1D or 2D gift pays the difference and it opens as a palace, where up to five can be together. */
export default function Upgrade3D({ from, museumId, editToken, onDone }: {
  from: Exclude<Tier, "3d">;
  museumId: string;
  editToken: string;
  onDone: () => void;
}) {
  const onSale = Boolean(usePromo());
  const key = `up:${museumId}`;
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const box = useRef<HTMLElement>(null);

  // opened before a refresh: it may be paid already
  useEffect(() => setInvoice(loadPending(key)), [key]);

  function finish() {
    savePending(key, null);
    setInvoice(null);
    onDone();
  }
  const poll = usePaymentPoll(invoice?.providerInvoiceId ?? null, finish);
  useEffect(() => {
    if (poll.status !== "cancelled") return;
    savePending(key, null);
    setInvoice(null);
    setError("Төлбөрийн хугацаа дуусчихлаа. Дахин төлөөрэй.");
  }, [poll.status, key]);

  const invoiceId = invoice?.providerInvoiceId;
  useEffect(() => {
    if (invoiceId) box.current?.scrollIntoView({ block: "nearest" });
  }, [invoiceId]);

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
      const data = await post({ action: "create_upgrade", museumId, editToken });
      if (data.alreadyPaid) return finish();
      const p: Invoice = { providerInvoiceId: data.providerInvoiceId, qrText: data.qrText, banks: data.banks ?? [], canSimulate: data.canSimulate, at: Date.now(), amountMnt: data.amountMnt };
      savePending(key, p);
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
      finish();
    } catch (e) {
      setError(ourWords(e, "Алдаа гарлаа."));
    }
  }

  const price = fmtMnt(invoice?.amountMnt ?? upgradePrice(from, onSale));
  return (
    <section ref={box} aria-label="3D Ордон болгох" className="scroll-mb-8 rounded-2xl bg-black/30 px-5 py-4 text-left">
      <h3 className="text-[0.9375rem] text-ivory">Олуулаа орох уу?</h3>
      <p className="mt-1 text-sm leading-relaxed text-blush">
        {NOW[from]} 3D Ордон болговол тав хүртэл хүн хамт орно. Зөвхөн зөрүүг нь төлнө. Холбоос, зураг, захидал чинь хэвээрээ, хугацаа нь {STORAGE_DAYS} хоногоор шинээр эхэлнэ.
      </p>
      {error && <div className="mt-3"><PayError>{error}</PayError></div>}
      {!invoice ? (
        <button type="button" onClick={start} disabled={loading} className="btn btn-line mt-3 min-h-12 w-full px-5 text-sm tabular-nums">
          {loading ? "Нэхэмжлэх үүсгэж байна…" : `${price} нэмж төлөөд 3D болгох`}
        </button>
      ) : (
        <div className="mt-4 space-y-5">
          <p className="text-center text-2xl tabular-nums text-gilt-hi">{price}</p>
          {invoice.qrText && <QPayInvoice qrText={invoice.qrText} banks={invoice.banks} />}
          <WaitingForMoney slow={poll.status === "slow"} onRetry={poll.retry} />
          {invoice.canSimulate && (
            <button type="button" onClick={simulate} className="btn btn-line px-4 py-2.5 text-sm">Хөгжүүлэлтийн горим: төлсөн гэж тэмдэглэх</button>
          )}
        </div>
      )}
    </section>
  );
}

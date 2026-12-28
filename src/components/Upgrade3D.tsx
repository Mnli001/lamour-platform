"use client";

import { useEffect, useRef, useState } from "react";
import { fiveUpgradePrice, fmtMnt, upgradePrice } from "@/lib/promo";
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

/** The owner of a paid gift pays the difference: 1D or 2D open as a palace for two, and any of them can take the room of five. */
export default function Upgrade3D({ from, museumId, editToken, onDone }: {
  from: Tier;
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

  async function start(five: boolean) {
    if (submitting.current) return;
    submitting.current = true;
    setError("");
    setLoading(true);
    try {
      const data = await post({ action: "create_upgrade", museumId, editToken, five });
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

  const price = fmtMnt(invoice?.amountMnt ?? 0);
  const five = fmtMnt(fiveUpgradePrice(from, onSale));
  return (
    <section ref={box} aria-label="Багцаа нэмэгдүүлэх" className="scroll-mb-8 rounded-2xl bg-black/30 px-5 py-4 text-left">
      <h3 className="text-[0.9375rem] text-ivory">Олуулаа орох уу?</h3>
      <p className="mt-1 text-sm leading-relaxed text-blush">
        {from === "3d" ? "Одоо ордонд хоёулаа орно." : NOW[from]} «5 найзтай» багцад тав хүртэл хүн хамт орно. Зөвхөн зөрүүг нь төлнө. Холбоос, зураг, захидал чинь хэвээрээ, хугацаа нь {STORAGE_DAYS} хоногоор шинээр эхэлнэ.
      </p>
      {error && <div className="mt-3"><PayError>{error}</PayError></div>}
      {!invoice ? (
        <div className="mt-3 space-y-2">
          <button type="button" onClick={() => start(true)} disabled={loading} className="btn btn-line min-h-12 w-full px-5 text-sm tabular-nums">
            {loading ? "Нэхэмжлэх үүсгэж байна…" : `${five} нэмж төлөөд 5 найзтай болох`}
          </button>
          {from !== "3d" && (
            <button type="button" onClick={() => start(false)} disabled={loading} className="min-h-11 w-full cursor-pointer text-sm tabular-nums text-gilt-hi link-quiet">
              {fmtMnt(upgradePrice(from, onSale))} нэмээд хоёулаа орох 3D болгох
            </button>
          )}
        </div>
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

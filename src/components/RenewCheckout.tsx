"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

interface Invoice {
  providerInvoiceId: string;
  checkoutUrl: string | null;
  qrText: string | null;
  canSimulate?: boolean;
}

/** Opens a renewal invoice, shows QPay, and polls until the payment is confirmed. */
export default function RenewCheckout({ slug, priceLabel }: { slug: string; priceLabel: string }) {
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [qr, setQr] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!invoice || done) return;
    let stopped = false;
    if (invoice.qrText) {
      QRCode.toDataURL(invoice.qrText, { width: 260, margin: 1, color: { dark: "#23090e", light: "#fbf7ef" } })
        .then((url) => !stopped && setQr(url))
        .catch(() => {});
    }
    async function check() {
      try {
        const res = await fetch("/api/qpay", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "check_payment", providerInvoiceId: invoice!.providerInvoiceId }),
        });
        if (!stopped && (await res.json()).paid) setDone(true);
      } catch {
        // offline for a moment: the next tick tries again
      }
    }
    const timer = setInterval(check, 3000);
    window.addEventListener("focus", check);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [invoice, done]);

  async function post(body: object) {
    const res = await fetch("/api/qpay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Алдаа гарлаа. Дахин оролдоно уу.");
    return data;
  }

  async function start() {
    setError("");
    setLoading(true);
    try {
      setInvoice(await post({ action: "create_renewal", slug }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Алдаа гарлаа.");
    } finally {
      setLoading(false);
    }
  }

  async function simulate() {
    try {
      await post({ action: "simulate_paid", providerInvoiceId: invoice!.providerInvoiceId });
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
      {invoice.checkoutUrl && (
        <a href={invoice.checkoutUrl} target="_blank" rel="noopener noreferrer" className="btn btn-gilt w-full px-6 py-4 text-base">
          Төлбөрийн хуудсыг нээх
        </a>
      )}
      {invoice.qrText && (
        <div className="flex items-center gap-5">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt="Төлбөрийн хуудсыг нээх QR код" width={144} height={144} className="w-36 h-36 bg-paper p-2" />
          ) : (
            <div className="w-36 h-36 bg-paper/10" aria-hidden="true" />
          )}
          <p className="text-sm text-blush leading-relaxed">Компьютер дээр байгаа бол утасныхаа камераар уншуулж, утсан дээрээ төлөөрэй.</p>
        </div>
      )}
      <p role="status" className="flex items-center gap-2.5 text-sm text-mute">
        <span className="w-2 h-2 rounded-full bg-gilt animate-pulse" aria-hidden="true" />
        Төлбөрийг хүлээж байна…
      </p>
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

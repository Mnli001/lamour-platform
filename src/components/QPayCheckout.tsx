"use client";
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import type { Tier } from "@/lib/schema";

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
  const [slugStatus, setSlugStatus] = useState<"idle" | "checking" | "available" | "taken">("idle");
  const [slugMessage, setSlugMessage] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [invoice, setInvoice] = useState<{
    invoiceId: string;
    providerInvoiceId: string;
    amountMnt: number;
    checkoutUrl?: string | null;
    qrText: string | null;
    isWire?: boolean;
    canSimulate?: boolean;
    slug: string;
  } | null>(null);

  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);
  const checkSlugDebounce = useRef<NodeJS.Timeout | null>(null);

  const tierPrices: Record<Tier, { label: string; price: string; amount: number }> = {
    "1d": { label: "1D Дурсамжийн Цомог", price: "4,900₮", amount: 4900 },
    "2d": { label: "2D Үлгэрийн Музей", price: "9,900₮", amount: 9900 },
    "3d": { label: "3D Тансаг Ордон (VIP)", price: "14,900₮", amount: 14900 },
  };

  // Check slug availability on change
  useEffect(() => {
    if (!slug) {
      setSlugStatus("idle");
      setSlugMessage("");
      return;
    }

    const cleanSlug = slug.toLowerCase().trim().replace(/[^a-z0-9-]/g, "-");
    if (cleanSlug !== slug) {
      onSlugChange(cleanSlug);
      return;
    }

    if (checkSlugDebounce.current) clearTimeout(checkSlugDebounce.current);
    setSlugStatus("checking");

    checkSlugDebounce.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/museum?check_slug=${encodeURIComponent(cleanSlug)}&museum_id=${museumId}`);
        const data = await res.json();
        if (data.available) {
          setSlugStatus("available");
          setSlugMessage("✓ Боломжтой хаяг байна.");
        } else {
          setSlugStatus("taken");
          setSlugMessage("✕ Энэ хаяг өмнө нь бүртгэгдсэн байна. Өөр нэр сонгоно уу.");
        }
      } catch {
        setSlugStatus("idle");
      }
    }, 400);

    return () => {
      if (checkSlugDebounce.current) clearTimeout(checkSlugDebounce.current);
    };
  }, [slug, museumId]);

  // Clean up polling timer on unmount
  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, []);

  // Generate QR code when invoice is ready
  useEffect(() => {
    if (!invoice?.qrText) return;
    QRCode.toDataURL(invoice.qrText, {
      width: 260,
      margin: 1,
      color: { dark: "#120d11", light: "#fdf6ee" },
    }).then(setQrDataUrl).catch(console.error);

    // Start polling payment status every 3s
    if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    pollTimerRef.current = setInterval(async () => {
      try {
        const res = await fetch("/api/qpay", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "check_payment",
            providerInvoiceId: invoice.providerInvoiceId,
          }),
        });
        const data = await res.json();
        if (data.paid) {
          if (pollTimerRef.current) clearInterval(pollTimerRef.current);
          onSuccess({ slug: data.slug, museumId, tier: data.tier });
        }
      } catch (e) {
        console.warn("Poll error", e);
      }
    }, 3000);
  }, [invoice]);

  async function handleCreateInvoice() {
    if (!slug || slugStatus === "taken") {
      alert("Та эхлээд өөрийн бэлгийн холбоосоо (slug) зөв сонгоно уу.");
      return;
    }

    setLoading(true);
    try {
      const saveError = await onSaveDraft();
      if (saveError) throw new Error(saveError);

      const res = await fetch("/api/qpay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create_invoice", museumId }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Нэхэмжлэх үүсгэхэд алдаа гарлаа.");
      }

      setInvoice(data);
    } catch (err: any) {
      alert(err.message || "Алдаа гарлаа.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSimulatePayment() {
    if (!invoice) return;
    setLoading(true);
    try {
      const res = await fetch("/api/qpay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "simulate_paid",
          providerInvoiceId: invoice.providerInvoiceId,
        }),
      });

      const data = await res.json();
      if (data.ok && data.paid) {
        if (pollTimerRef.current) clearInterval(pollTimerRef.current);
        onSuccess({ slug: data.slug, museumId, tier: data.tier });
      } else {
        alert(data.error || "Симуляци алдаатай.");
      }
    } catch (err: any) {
      alert(err.message || "Алдаа гарлаа.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6 max-w-xl mx-auto">
      {/* Tier summary */}
      <div className="p-4 sm:p-5 rounded-2xl bg-black/40 border border-[#e8c38e]/30 flex items-center justify-between">
        <div>
          <div className="text-xs text-[#bfa99f] uppercase tracking-wider">Сонгосон загвар</div>
          <div className="text-base sm:text-lg font-bold text-[#fdf6ee] font-serif">{tierPrices[tier].label}</div>
        </div>
        <div className="text-right">
          <div className="text-xs text-[#bfa99f]">Нийт төлөх дүн</div>
          <div className="text-xl sm:text-2xl font-bold text-[#e8c38e]">{tierPrices[tier].price}</div>
        </div>
      </div>

      {!invoice ? (
        /* Slug & Contact Form */
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#fdf6ee] mb-1.5">
              1. Өөрийн бэлгийн хувийн хаяг (Slug) *
            </label>
            <div className="flex items-center rounded-xl bg-black/60 border border-[#e8c38e]/30 px-3 py-2 text-sm focus-within:border-[#e8c38e]">
              <span className="text-[#bfa99f] font-mono select-none">lamour.mn/s/</span>
              <input
                type="text"
                value={slug}
                onChange={(e) => onSlugChange(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))}
                placeholder="bat-saraa"
                className="bg-transparent border-0 outline-none text-[#e8c38e] font-mono font-semibold flex-1 ml-1"
                required
              />
            </div>
            {slugMessage && (
              <p className={`text-xs mt-1 ${slugStatus === "available" ? "text-emerald-400" : "text-rose-400"}`}>
                {slugMessage}
              </p>
            )}
            <p className="text-[11px] text-[#bfa99f] mt-1">
              Энэхүү хаягаар таны хайртай хүн музей рүүгээ насан туршдаа зочлох боломжтой.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#fdf6ee] mb-1.5">
                2. Утасны дугаар (Сэргээхэд)
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => onPhoneChange(e.target.value)}
                placeholder="9911..."
                className="w-full rounded-xl bg-black/60 border border-[#e8c38e]/30 px-3 py-2 text-sm text-[#fdf6ee] focus:border-[#e8c38e] outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#fdf6ee] mb-1.5">
                3. И-мэйл хаяг (Бэлэг баталгаажуулах)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => onEmailChange(e.target.value)}
                placeholder="love@example.com"
                className="w-full rounded-xl bg-black/60 border border-[#e8c38e]/30 px-3 py-2 text-sm text-[#fdf6ee] focus:border-[#e8c38e] outline-none"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#120d11] border border-white/10 text-xs text-[#bfa99f] flex items-center justify-between">
            <span>Нууц засварлах код (хадгалж аваарай):</span>
            <span className="font-mono text-[#e8c38e] font-bold">{editToken}</span>
          </div>

          <button
            onClick={handleCreateInvoice}
            disabled={loading || slugStatus === "taken" || !slug}
            className="w-full py-4 rounded-xl text-sm sm:text-base btn-couture-gold font-semibold disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? (
              <span>Нэхэмжлэх үүсгэж байна...</span>
            ) : (
              <>
                <span>⚡</span>
                <span>Wire.mn / QPay нэхэмжлэх үүсгэх ({tierPrices[tier].price})</span>
              </>
            )}
          </button>
        </div>
      ) : (
        /* QPay / Wire Invoice Screen */
        <div className="space-y-6 text-center">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-[#e8c38e] tracking-wider uppercase">
              {invoice.isWire ? "✦ Wire.mn нэгдсэн QPay төлбөр" : "✦ QPay төлбөр"}
            </div>
            <h4 className="text-xl font-serif font-bold text-[#fdf6ee]">
              Утасныхаа камераар уншуулж төлбөрөө хийнэ үү
            </h4>
            <p className="text-xs text-[#bfa99f]">
              QR нь QPay болон банкны аппуудаар төлөх Wire.mn хуудсыг нээнэ. Төлбөр хийгдмэгц музей автоматаар нийтлэгдэнэ.
            </p>
          </div>

          {/* QR Box */}
          <div className="flex flex-col items-center justify-center">
            {!invoice.qrText ? null : qrDataUrl ? (
              <div className="p-3 rounded-2xl bg-white shadow-2xl border-4 border-[#e8c38e]">
                <img src={qrDataUrl} alt="QPay QR" className="w-56 h-56 object-contain" />
              </div>
            ) : (
              <div className="w-56 h-56 rounded-2xl bg-black/40 border border-[#e8c38e]/40 flex items-center justify-center text-[#e8c38e] text-sm">
                QR бэлтгэж байна...
              </div>
            )}
            <div className="mt-3 text-xs text-[#d2beb5] flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>Төлбөрийн баталгаажуулалтыг хүлээж байна...</span>
            </div>
          </div>

          {/* Wire.mn hosted checkout direct link */}
          {invoice.checkoutUrl && (
            <div className="pt-1">
              <a
                href={invoice.checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-bold bg-[#e8c38e] text-[#120d11] hover:brightness-105 transition shadow-lg"
              >
                <span>🌐</span>
                <span>Wire.mn вэб хуудсаар шууд төлөх →</span>
              </a>
            </div>
          )}

          {/* Developer / Testing Simulator Button (server only allows it outside production) */}
          {invoice.canSimulate && (
          <div className="pt-4 border-t border-white/10">
            <button
              onClick={handleSimulatePayment}
              disabled={loading}
              className="w-full py-2.5 rounded-xl text-xs font-semibold text-[#e8c38e] bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/40 transition flex items-center justify-center gap-2"
            >
              <span>⚡</span>
              <span>Туршилтын горим: Төлбөр хийгдсэнээр баталгаажуулах (Simulate Paid)</span>
            </button>
            <p className="text-[10.5px] text-[#bfa99f] mt-1">
              Туршилт, хөгжүүлэлтийн үед шууд бэлгийн хуудас руу шилжих товч
            </p>
          </div>
          )}
        </div>
      )}
    </div>
  );
}

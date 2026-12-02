"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import type { BankLink } from "@/lib/use-payment-poll";

/** An open QPay invoice: the QR any bank app scans, and on a phone a button per bank app. */
export default function QPayInvoice({ qrText, banks }: { qrText: string; banks: BankLink[] }) {
  const [qr, setQr] = useState("");

  useEffect(() => {
    let stopped = false;
    QRCode.toDataURL(qrText, { width: 320, margin: 2, color: { dark: "#000000", light: "#ffffff" } })
      .then((url) => !stopped && setQr(url))
      .catch(console.error);
    return () => { stopped = true; };
  }, [qrText]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center gap-5">
        {qr ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qr} alt="QPay төлбөрийн QR код" width={192} height={192} className="w-48 h-48 bg-white p-1 self-center sm:self-auto" />
        ) : (
          <div className="w-48 h-48 bg-paper/10 self-center sm:self-auto" aria-hidden="true" />
        )}
        <p className="text-sm text-blush leading-relaxed">
          Банкны апп-аа нээгээд QPay-ийн QR уншигчаар энэ кодыг уншуулна уу.
        </p>
      </div>

      {banks.length > 0 && (
        <div>
          <p className="text-sm text-ivory mb-2">Утсан дээрээ байгаа бол банкаа сонгоно уу</p>
          <ul className="grid grid-cols-2 gap-2">
            {banks.map((b) => (
              <li key={b.link}>
                <a href={b.link} className="btn btn-line w-full px-3 py-3 text-sm">{b.name}</a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

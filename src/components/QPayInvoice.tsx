"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { trackStep } from "@/lib/analytics";
import type { BankLink } from "@/lib/use-payment-poll";
import ClosedRow from "./ClosedRow";

/**
 * An open QPay invoice. On a phone the bank apps are on this very phone, so they come first and the code is one tap
 * away; on a computer it is the other way round. Shown only after a click or a stored payment, so never on the server.
 */
export default function QPayInvoice({ qrText, banks }: { qrText: string; banks: BankLink[] }) {
  const [qr, setQr] = useState("");
  const [onPhone] = useState(() => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches);

  useEffect(() => {
    let stopped = false;
    QRCode.toDataURL(qrText, { width: 640, margin: 2, color: { dark: "#1a060b", light: "#fffaf0" } })
      .then((url) => !stopped && setQr(url))
      .catch(console.error);
    return () => { stopped = true; };
  }, [qrText]);

  const code = (
    <div className="flex flex-col items-center gap-4 text-center">
      <div className="h-[260px] w-[260px] overflow-hidden rounded-2xl bg-[#fffaf0]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {qr && <img src={qr} alt="QPay төлбөрийн QR код" width={260} height={260} />}
      </div>
      <p className="max-w-xs text-[0.9375rem] leading-relaxed text-blush">Банкныхаа аппаар QR уншуулаарай.</p>
    </div>
  );
  const bankList = (
    <ul className="grid grid-cols-2 gap-2.5">
      {banks.map((b) => (
        <li key={b.link}>
          <a href={b.link} onClick={() => trackStep("bank")} className="choice min-h-14 w-full px-3 text-[0.9375rem] leading-tight">{b.name}</a>
        </li>
      ))}
    </ul>
  );

  if (!banks.length) return code;
  return onPhone ? (
    <div>
      <h3 className="mb-3 font-display text-[1.75rem] leading-tight text-ivory">Банкаа сонгоорой</h3>
      {bankList}
      <ClosedRow label="QR-аар төлөх" className="mt-5">{code}</ClosedRow>
    </div>
  ) : (
    <div>
      <h3 className="mb-5 text-center font-display text-[1.75rem] leading-tight text-ivory">QR-аар төлөх</h3>
      {code}
      <ClosedRow label="Утсан дээрээ нээсэн бол" className="mt-6">{bankList}</ClosedRow>
    </div>
  );
}

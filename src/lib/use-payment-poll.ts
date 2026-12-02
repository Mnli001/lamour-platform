"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** A bank or wallet app that opens the QPay invoice on a phone (same shape as the server's). */
export interface BankLink { name: string; link: string }

export interface PendingPayment {
  providerInvoiceId: string;
  /** the QPay QR string bank apps scan; null for a simulated payment */
  qrText: string | null;
  banks: BankLink[];
  canSimulate?: boolean;
  /** when it was opened (ms); Wire cancels unpaid payments after an hour */
  at: number;
}
export type PollStatus = "waiting" | "slow" | "cancelled";

const STORE = "lamour:pay:";
const MAX_AGE_MS = 60 * 60_000;

/** A payment opened in this browser for `key` (museum id or slug), kept across refreshes for an hour. */
export function loadPending(key: string): PendingPayment | null {
  try {
    const p = JSON.parse(localStorage.getItem(STORE + key) || "null") as PendingPayment | null;
    // entries from before the QPay QR (a checkout link in qrText) are dropped; the next click reuses the payment
    return p && typeof p.providerInvoiceId === "string" && Date.now() - p.at < MAX_AGE_MS && Array.isArray(p.banks) ? p : null;
  } catch {
    return null;
  }
}
export function savePending(key: string, p: PendingPayment | null) {
  try {
    if (p) localStorage.setItem(STORE + key, JSON.stringify(p));
    else localStorage.removeItem(STORE + key);
  } catch {
    // private mode: the server still reuses the open payment on the next click
  }
}

// gaps between checks: every 3 s for 2 min, every 6 s to 10 min, every 15 s to 20 min, then stop
const delayAt = (ms: number) => (ms < 120_000 ? 3_000 : ms < 600_000 ? 6_000 : ms < 1_200_000 ? 15_000 : -1);

/**
 * Asks the server whether `providerInvoiceId` is paid: one request at a time, backing off, stopping
 * after 20 minutes ("slow": the buyer can check again by hand) and on unmount. Returning to the tab
 * checks at once. The server answers from Wire.mn, never from anything the browser says.
 */
export function usePaymentPoll(providerInvoiceId: string | null, onPaid: (r: { slug: string; tier?: string }) => void) {
  const [status, setStatus] = useState<PollStatus>("waiting");
  const [round, setRound] = useState(0);
  const onPaidRef = useRef(onPaid);
  onPaidRef.current = onPaid;

  useEffect(() => {
    if (!providerInvoiceId) return;
    const ctrl = new AbortController();
    const started = Date.now();
    let inFlight = false, timer: ReturnType<typeof setTimeout> | undefined;
    setStatus("waiting");

    const schedule = () => {
      const d = delayAt(Date.now() - started);
      if (d < 0) setStatus("slow");
      else timer = setTimeout(check, d);
    };
    async function check() {
      if (inFlight || ctrl.signal.aborted) return;
      inFlight = true;
      clearTimeout(timer);
      try {
        const res = await fetch("/api/qpay", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "check_payment", providerInvoiceId }),
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (ctrl.signal.aborted) return;
        if (data.paid) return onPaidRef.current({ slug: data.slug, tier: data.tier });
        if (data.state === "cancelled") return setStatus("cancelled");
      } catch {
        if (ctrl.signal.aborted) return;
        // offline or the server was busy: the next check tries again
      } finally {
        inFlight = false;
      }
      schedule();
    }
    const onBack = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onBack);
    window.addEventListener("focus", onBack);
    check();
    return () => {
      ctrl.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onBack);
      window.removeEventListener("focus", onBack);
    };
  }, [providerInvoiceId, round]);

  /** after "slow": start checking again */
  const retry = useCallback(() => setRound(r => r + 1), []);
  return { status, retry };
}

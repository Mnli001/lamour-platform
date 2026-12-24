"use client";

import { useId, useState } from "react";
import { CONTACT_MAX, FEEDBACK_MAX, FEEDBACK_MIN } from "@/lib/feedback-limits";

/** One field, and a way to answer. `about` goes with the words; `keep` holds unsent words for this visit. */
export default function FeedbackForm({ label, placeholder, note, thanks, reply, about, keep, autoFocus = false }: {
  label: string; placeholder: string; note?: string; thanks: string; /** added when they left a way to answer */ reply?: string; about: Record<string, string | undefined>; keep: string; autoFocus?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState(() => { try { return sessionStorage.getItem(keep) ?? ""; } catch { return ""; } });
  const [contact, setContact] = useState("");
  const [state, setState] = useState<"write" | "sending" | "sent">("write");
  const [error, setError] = useState("");

  function write(v: string) {
    setText(v);
    setError("");
    try { sessionStorage.setItem(keep, v); } catch { /* a private window keeps nothing */ }
  }

  async function send() {
    setState("sending");
    setError("");
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...about, text, contact, page: window.location.pathname }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error);
      write("");
      setState("sent");
    } catch (err) {
      const said = err instanceof Error && /[А-Яа-я]/.test(err.message) ? err.message : "";
      setError(said || "Илгээж чадсангүй. Интернэтээ шалгаад дахин оролдоорой.");
      setState("write");
    }
  }

  if (state === "sent") {
    return (
      <div role="status" className="space-y-1">
        <p className="text-[1.0625rem] leading-relaxed text-gilt-hi">{thanks}{reply && contact.trim() ? ` ${reply}` : ""}</p>
        <button type="button" onClick={() => setState("write")} className="min-h-11 cursor-pointer text-[0.9375rem] text-blush link-quiet hover:text-gilt-hi">Дахиад бичих</button>
      </div>
    );
  }

  const field = "field !rounded-[0.875rem] !py-2.5 text-base [color-scheme:dark]";
  const begun = text.trim().length > 0;
  return (
    <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="space-y-3">
      <div>
        <label htmlFor={`${id}t`} className="mb-1.5 block text-[0.9375rem] text-ivory">{label}</label>
        <textarea id={`${id}t`} rows={3} value={text} onChange={(e) => write(e.target.value)} maxLength={FEEDBACK_MAX} placeholder={placeholder} autoFocus={autoFocus} aria-describedby={note ? `${id}n` : undefined} className={`${field} min-h-24 resize-none leading-relaxed`} />
        {note && <p id={`${id}n`} className="mt-1.5 text-sm leading-relaxed text-blush">{note}</p>}
      </div>
      {begun && (
        <div className="rise-in space-y-3">
          <div>
            <label htmlFor={`${id}c`} className="mb-1.5 block text-[0.9375rem] text-ivory">Хариуг хаана бичих вэ? <span className="text-mute">Заавал биш</span></label>
            <input id={`${id}c`} type="text" value={contact} onChange={(e) => setContact(e.target.value)} maxLength={CONTACT_MAX} autoComplete="off" placeholder="Утас эсвэл Instagram" className={`${field} min-h-12`} />
          </div>
          <button type="submit" disabled={state === "sending" || text.trim().length < FEEDBACK_MIN} className="btn btn-line w-full px-6 text-base disabled:opacity-50">{state === "sending" ? "Явуулж байна…" : "Явуулах"}</button>
        </div>
      )}
      {error && <p role="alert" className="text-[0.9375rem] text-gilt-hi">{error}</p>}
    </form>
  );
}

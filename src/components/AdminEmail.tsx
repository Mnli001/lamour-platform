"use client";

import { useState } from "react";

interface AdminEmailProps {
  gmailUser: string;
  hasPassword: boolean;
  hasScriptUrl: boolean;
  customerEmailCount: number;
}

export default function AdminEmail({ gmailUser, hasPassword, hasScriptUrl, customerEmailCount }: AdminEmailProps) {
  const [busy, setBusy] = useState<"test" | "broadcast" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  const ready = Boolean(hasScriptUrl || (gmailUser && hasPassword));

  async function sendTest() {
    setBusy("test");
    setMsg(null);
    try {
      const res = await fetch("/api/admin/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test" }),
      });
      const data = await res.json();
      setMsg({ ok: Boolean(res.ok && data.ok), text: data.message || data.error || "Алдаа гарлаа." });
    } catch {
      setMsg({ ok: false, text: "Сүлжээний алдаа гарлаа." });
    } finally {
      setBusy(null);
    }
  }

  async function sendBroadcast(e: React.FormEvent) {
    e.preventDefault();
    if (!subject.trim() || !body.trim()) return;
    if (!window.confirm(`Бүртгэгдсэн ${customerEmailCount} хэрэглэгч рүү энэ имэйлийг илгээх үү?`)) return;
    setBusy("broadcast");
    setMsg(null);
    try {
      const res = await fetch("/api/admin/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "broadcast", subject, message: body }),
      });
      const data = await res.json();
      setMsg({ ok: Boolean(res.ok && data.ok), text: data.message || data.error || "Алдаа гарлаа." });
      if (res.ok && data.ok) {
        setSubject("");
        setBody("");
      }
    } catch {
      setMsg({ ok: false, text: "Сүлжээний алдаа гарлаа." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <span
          className={`px-2.5 py-1 border ${
            gmailUser
              ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-200"
              : "border-rose-400/40 bg-rose-500/10 text-rose-200"
          }`}
        >
          GMAIL_USER: {gmailUser ? `${gmailUser} ✓` : "Оруулаагүй"}
        </span>
        <span
          className={`px-2.5 py-1 border ${
            hasScriptUrl
              ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-200"
              : hasPassword
                ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-200"
                : "border-amber-400/40 bg-amber-500/10 text-amber-200"
          }`}
        >
          {hasScriptUrl
            ? "HTTPS Apps Script ✓"
            : `GMAIL_APP_PASSWORD: ${hasPassword ? "Тохирсон ✓" : "Оруулаагүй"}`}
        </span>
        <span className="px-2.5 py-1 border border-gilt/30 bg-gilt/10 text-gilt-hi">
          Цугларсан имэйл: {customerEmailCount}
        </span>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={sendTest}
          disabled={!ready || busy !== null}
          className="btn btn-gilt px-4 py-2.5 text-sm disabled:opacity-40"
        >
          {busy === "test" ? "Илгээж байна…" : "Тест имэйл өөр рүүгээ илгээх"}
        </button>
      </div>

      {ready && customerEmailCount > 0 && (
        <form onSubmit={sendBroadcast} className="space-y-3 border border-gilt/20 bg-black/25 p-4 max-w-xl">
          <div className="text-sm text-ivory font-medium">
            Хэрэглэгчдэд мэдээлэл / хямдрал илгээх ({customerEmailCount} имэйл)
          </div>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Имэйлийн гарчиг (жишээ нь: Шинэ 3D загвар нэмэгдлээ!)"
            maxLength={140}
            className="field w-full text-sm"
          />
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Илгээх мессеж…"
            rows={4}
            maxLength={4000}
            className="field w-full text-sm"
          />
          <button
            type="submit"
            disabled={busy !== null || !subject.trim() || !body.trim()}
            className="btn btn-line px-4 py-2 text-sm disabled:opacity-40"
          >
            {busy === "broadcast" ? "Илгээж байна…" : `${customerEmailCount} хүн рүү илгээх`}
          </button>
        </form>
      )}

      {msg && (
        <p
          role="status"
          className={`text-sm border-l-2 pl-3 ${
            msg.ok ? "border-emerald-400 text-emerald-200" : "border-rose-400 text-rose-200"
          }`}
        >
          {msg.text}
        </p>
      )}
    </div>
  );
}

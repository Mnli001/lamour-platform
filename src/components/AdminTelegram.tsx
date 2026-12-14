"use client";

import { useState } from "react";

export default function AdminTelegram({
  hasToken,
  hasChatId,
}: {
  hasToken: boolean;
  hasChatId: boolean;
}) {
  const [busy, setBusy] = useState<"" | "report" | "webhook">("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(action: "report" | "webhook") {
    setBusy(action);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; message?: string };
      if (!res.ok || !data.ok) {
        setMsg({ ok: false, text: data.error || "Алдаа гарлаа." });
      } else {
        setMsg({ ok: true, text: data.message || "Амжилттай." });
      }
    } catch {
      setMsg({ ok: false, text: "Сервертэй холбогдож чадсангүй." });
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 text-sm">
        <span className={`px-3 py-1 rounded-full border ${hasToken ? "border-emerald-400/40 text-emerald-200 bg-emerald-500/10" : "border-rose-400/40 text-rose-200 bg-rose-500/10"}`}>
          TELEGRAM_BOT_TOKEN: {hasToken ? "Тохируулсан" : "Дутуу"}
        </span>
        <span className={`px-3 py-1 rounded-full border ${hasChatId ? "border-emerald-400/40 text-emerald-200 bg-emerald-500/10" : "border-rose-400/40 text-rose-200 bg-rose-500/10"}`}>
          TELEGRAM_CHAT_ID: {hasChatId ? "Тохируулсан" : "Дутуу"}
        </span>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={!hasToken || busy !== ""}
          onClick={() => void run("webhook")}
          className="btn btn-line px-4 py-2.5 text-sm disabled:opacity-40"
        >
          {busy === "webhook" ? "Холбож байна…" : "1. Бот Webhook холбох"}
        </button>
        <button
          type="button"
          disabled={!hasToken || !hasChatId || busy !== ""}
          onClick={() => void run("report")}
          className="btn btn-gilt px-4 py-2.5 text-sm disabled:opacity-40"
        >
          {busy === "report" ? "Илгээж байна…" : "2. Өдрийн тайлан одоо илгээх"}
        </button>
      </div>

      {msg && (
        <p role="status" className={`text-sm ${msg.ok ? "text-emerald-200" : "text-rose-200"}`}>
          {msg.text}
        </p>
      )}
    </div>
  );
}

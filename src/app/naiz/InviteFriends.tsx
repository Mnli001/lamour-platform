"use client";

import { useEffect, useState } from "react";

/** The link of a gift's own room: sent to four friends, and the way in for oneself. */
export default function InviteFriends({ code }: { code: string }) {
  const [url, setUrl] = useState("");
  const [canShare, setCanShare] = useState(true);
  const [done, setDone] = useState(false);
  useEffect(() => {
    setUrl(`${window.location.origin}/naiz/${code}`);
    setCanShare(typeof navigator.share === "function");
  }, [code]);

  async function send() {
    const text = "Манай ордонд ороод ир. Дараад нэрээ бичээд л болоо.";
    if (canShare) {
      try {
        await navigator.share({ text, url });
        return;
      } catch (err) {
        if ((err as { name?: string } | null)?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setDone(true);
    } catch {
      window.prompt("Эндээс хуулж аваарай:", url);
    }
  }

  return (
    <>
      <button type="button" onClick={send} disabled={!url} className="btn btn-gilt min-h-14 w-full max-w-xs px-8 text-base">
        {canShare ? "Найзууддаа явуулах" : "Холбоосыг хуулах"}
      </button>
      <a href={`/naiz/${code}`} className="btn btn-line min-h-12 w-full max-w-xs px-8 text-base">Өрөөндөө орох</a>
      <p role="status" className="min-h-6 break-all text-sm text-gilt-hi">{done ? "Хуулчихлаа. Найзууддаа илгээгээрэй." : ""}</p>
    </>
  );
}

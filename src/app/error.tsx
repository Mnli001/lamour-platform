"use client"; // Error boundaries must be Client Components

import { NightMessage } from "@/components/NightPalace";

// Shown when a page fails on the server, e.g. the database is not configured or does not answer.
// Never renders the error itself: in production Next sends only a digest, and we show none of it.
export default function ServiceUnavailable({ retry }: { error: unknown; retry: () => void }) {
  return (
    <>
      <meta name="robots" content="noindex, nofollow" />
      <title>Нээгдсэнгүй — L&apos;AMOUR</title>
      <NightMessage
        plain
        title="Нээгдсэнгүй."
        text="Дахиад нэг оролдоод үзээрэй. Зураг, захидал нь байрандаа байгаа."
      >
        <button type="button" onClick={() => retry()} className="btn btn-gilt px-8 text-base">
          Дахин нээх
        </button>
      </NightMessage>
    </>
  );
}

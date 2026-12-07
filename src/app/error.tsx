"use client"; // Error boundaries must be Client Components

// Shown when a page fails on the server, e.g. the database is not configured or does not answer.
// Never renders the error itself: in production Next sends only a digest, and we show none of it.
export default function ServiceUnavailable({ reset }: { error: unknown; reset: () => void }) {
  return (
    <main className="min-h-screen bg-[#1d090d] text-[#f4ede1] flex items-center justify-center p-6">
      <meta name="robots" content="noindex, nofollow" />
      <title>Үйлчилгээ түр ажиллахгүй байна — L&apos;AMOUR</title>
      <div className="max-w-md text-center space-y-4">
        <h1 className="font-serif text-3xl">Үйлчилгээ түр ажиллахгүй байна</h1>
        <p className="text-sm text-[#e3c2ba]">
          Уучлаарай, систем түр гацчихлаа. Таны музей, зургууд устаагүй хэвээрээ байгаа. Хэдхэн минутын дараа дахиад оролдоод үзээрэй.
        </p>
        <button type="button" onClick={() => reset()} className="btn btn-gilt px-5 py-3 text-sm">
          Дахин оролдох
        </button>
      </div>
    </main>
  );
}

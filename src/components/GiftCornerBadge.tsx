export default function GiftCornerBadge({ slug, daysLeft }: { slug: string; daysLeft: number }) {
  if (daysLeft > 5) return null;

  return (
    <div className="fixed bottom-2 right-2 sm:bottom-3 sm:right-3 z-40 pointer-events-auto flex flex-col items-end gap-1.5 max-w-[85vw]">
      <a
        href={`/renew/${slug}`}
        className="px-3 py-1 rounded-full bg-gilt text-ink text-[11px] font-semibold hover:bg-gilt-hi transition-colors shadow-lg whitespace-nowrap"
      >
        {daysLeft <= 1 ? "Маргааш хаагдана" : `${daysLeft} хоног үлдлээ`} · Сунгах
      </a>
    </div>
  );
}

import { notFound } from "next/navigation";
import LamourLogo from "@/components/LamourLogo";
import RenewCheckout from "@/components/RenewCheckout";
import { getPublishedStatus } from "@/lib/supabase";
import { extendedUntil, RENEW_PRICES_MNT, STORAGE_DAYS } from "@/lib/site";

export const dynamic = "force-dynamic";
export const metadata = { title: "Музейг сунгах — L'AMOUR", robots: { index: false, follow: false } };

const date = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()} оны ${d.getMonth() + 1} сарын ${d.getDate()}`;
};

export default async function RenewPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const status = await getPublishedStatus(slug);
  if (!status) notFound();

  const price = RENEW_PRICES_MNT[status.tier];
  const newEnd = extendedUntil({ published_at: status.closesAt, paid_until: status.closesAt });

  return (
    <div className="min-h-screen bg-wall text-ivory">
      <header className="px-5 sm:px-8 py-5 border-b border-gilt/20">
        <div className="max-w-xl mx-auto">
          <a href="/" aria-label="L'AMOUR нүүр хуудас">
            <LamourLogo size="sm" />
          </a>
        </div>
      </header>

      <main className="max-w-xl mx-auto px-5 sm:px-8 py-12 space-y-8">
        <div>
          <h1 className="font-display text-4xl">Музейг сунгах</h1>
          <p className="mt-3 text-lg text-blush">{status.names}</p>
        </div>

        <dl className="border-y border-white/12 divide-y divide-white/12 text-base">
          <div className="py-4 flex justify-between gap-4">
            <dt className="text-mute">Одоогийн байдал</dt>
            <dd className={status.closed ? "text-rose-200" : ""}>
              {status.closed ? "Хаагдсан" : `${date(status.closesAt)} хүртэл нээлттэй`}
            </dd>
          </div>
          <div className="py-4 flex justify-between gap-4">
            <dt className="text-mute">Сунгасны дараа</dt>
            <dd>{date(newEnd)} хүртэл</dd>
          </div>
          <div className="py-4 flex justify-between gap-4">
            <dt className="text-mute">Нэмэгдэх хугацаа</dt>
            <dd>{STORAGE_DAYS} хоног</dd>
          </div>
        </dl>

        <p className="text-sm text-mute leading-relaxed">
          {status.closed
            ? "Сунгамагц музей бүх дурсамж, захидлынхаа хамт өмнөх холбоос, QR картаараа дахин нээгдэнэ."
            : "Үлдсэн хугацаа тань алга болохгүй: шинэ хугацаа одоогийнх дээр нэмэгдэнэ."}
        </p>

        <RenewCheckout slug={slug} priceLabel={`${price.toLocaleString("en-US")}₮`} />
      </main>
    </div>
  );
}

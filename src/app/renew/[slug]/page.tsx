import Link from "next/link";
import { notFound } from "next/navigation";
import { NightMessage } from "@/components/NightPalace";
import RenewCheckout from "@/components/RenewCheckout";
import { getPublishedStatus } from "@/lib/supabase";
import { DELETE_AFTER_CLOSED_DAYS, deletesAt, extendedUntil, RENEW_PRICES_MNT, STORAGE_DAYS } from "@/lib/site";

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

  if (status.deleted) {
    return (
      <NightMessage
        glow={0.12}
        title="Энэ музей үлдээгүй."
        text={`Хаагдсанаас хойш ${DELETE_AFTER_CLOSED_DAYS} хоногийн дотор сунгаагүй тул зураг, бичлэг нь устсан. Харамсалтай нь буцааж нээх боломжгүй.`}
      >
        <Link href="/" className="btn btn-line px-7 text-base">Нүүр хуудас</Link>
      </NightMessage>
    );
  }

  const deadline = date(deletesAt({ published_at: status.closesAt, paid_until: status.closesAt }).toISOString());
  const row = "row justify-between";

  return (
    <main className="night min-h-[100dvh] px-5 pb-12 pt-5 text-ivory">
      <h1 className="sr-only">Музейг сунгах</h1>
      <div className="mx-auto max-w-[420px]">
        <RenewCheckout slug={slug} tier={status.tier} priceLabel={`${price.toLocaleString("en-US")}₮`} names={status.names} closed={status.closed}>
          <dl className="[&>.row:first-child]:border-t-0">
            <div className={row}>
              <dt className="text-mute">Одоо</dt>
              <dd className="text-right">{status.closed ? "Гэрэл нь унтарсан" : `${date(status.closesAt)} хүртэл нээлттэй`}</dd>
            </div>
            <div className={row}>
              <dt className="text-mute">Сунгасны дараа</dt>
              <dd className="text-right text-gilt-hi">{date(newEnd)} хүртэл</dd>
            </div>
            <div className={row}>
              <dt className="text-mute">Нэмэгдэх хугацаа</dt>
              <dd className="text-right">{STORAGE_DAYS} хоног</dd>
            </div>
          </dl>
          <p className="text-[0.9375rem] leading-relaxed text-blush">
            {status.closed
              ? `Сунгамагц бүх зураг, захидалтайгаа хуучин холбоос, QR картаараа дахин нээгдэнэ. ${deadline} гэхэд сунгаагүй бол зураг, бичлэг нь бүрмөсөн устна.`
              : `Үлдсэн хоног чинь алга болохгүй, дээр нь нэмэгдэнэ. Хаагдсанаас хойш ${DELETE_AFTER_CLOSED_DAYS} хоногийн дотор сунгаагүй бол зураг, бичлэг нь устна.`}
          </p>
        </RenewCheckout>
      </div>
    </main>
  );
}

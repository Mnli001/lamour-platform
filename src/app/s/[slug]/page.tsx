import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getPublishedMuseumBySlug, getPublishedStatus } from "@/lib/supabase";
import { DELETE_AFTER_CLOSED_DAYS, STORAGE_DAYS } from "@/lib/site";
import { logError } from "@/lib/ops";
import { verifyWirePaymentAndPublish } from "@/lib/wire";
import { headers } from "next/headers";
import { isRateLimited } from "@/lib/rate-limit";
import GiftCornerBadge from "@/components/GiftCornerBadge";
import GiftMuseumFrame from "@/components/GiftMuseumFrame";

interface Props {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ pi?: string }>;
}

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://lamour.mn").replace(/\/$/, "");

// Deduplicates the Supabase read shared by generateMetadata() and RecipientGiftPage() within one request.
const loadPublishedMuseum = cache((slug: string) => getPublishedMuseumBySlug(slug));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  // the page itself reports a database failure (error.tsx); the head falls back to the generic title
  const museum = await loadPublishedMuseum(slug).catch(() => null);

  const title = museum
    ? `${museum.him} & ${museum.her} — Хайрын Дурсамжийн Музей`
    : "L'AMOUR — Хайрын Дурсамжийн Музей";
  const description = museum
    ? `${museum.him} & ${museum.her} хоёрын нандин дурсамжуудаар бүтээсэн хувийн музейд зочлоорой.`
    : "Монголын анхны интерактив дижитал бэлгийн платформ";
  const previewImage = museum ? `${APP_URL}/videos/poster-${museum.tier}.jpg` : `${APP_URL}/opengraph-image.png`;

  return {
    title,
    description,
    robots: { index: false, follow: false }, // private gifts should not show up in search
    openGraph: {
      title,
      description,
      url: `${APP_URL}/s/${slug}`,
      siteName: "L'AMOUR",
      locale: "mn_MN",
      type: "website",
      images: [{ url: previewImage, width: 1280, height: 800, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [previewImage],
    },
  };
}

function PendingPayment({ slug, pi }: { slug: string; pi: string }) {
  const retryHref = `/s/${slug}?pi=${encodeURIComponent(pi)}`;
  return (
    <main className="min-h-screen bg-[#1d090d] text-[#f4ede1] flex items-center justify-center p-6">
      <div className="max-w-md text-center space-y-4">
        <h1 className="font-serif text-3xl">Төлбөрийг баталгаажуулж байна</h1>
        <p className="text-sm text-[#e3c2ba]">
          Банкнаас баталгаажуулалт ирэхэд хэдэн секунд шаардагдаж магадгүй. Хуудас автоматаар шинэчлэгдэнэ.
        </p>
        <meta httpEquiv="refresh" content={`4;url=${retryHref}`} />
        <a href={retryHref} className="inline-block text-xs text-[#d9b872] underline">Одоо шинэчлэх</a>
      </div>
    </main>
  );
}

function Closed({ slug, deleted }: { slug: string; deleted: boolean }) {
  return (
    <main className="min-h-screen bg-[#1d090d] text-[#f4ede1] flex items-center justify-center p-6">
      <div className="max-w-md text-center space-y-4">
        <h1 className="font-serif text-3xl">Энэ музейн хугацаа дууссан</h1>
        {deleted ? (
          <p className="text-sm text-[#e3c2ba]">
            Музей хаагдсанаас хойш {DELETE_AFTER_CLOSED_DAYS} хоногийн дотор сунгагдаагүй тул зураг, бичлэг нь устсан байна. Шинэ музей
            бүтээж болно.
          </p>
        ) : (
          <>
            <p className="text-sm text-[#e3c2ba]">
              Музей {STORAGE_DAYS} хоног нээлттэй байдаг. Хугацаа нь дуусаж, түр хаагдсан байна. Хаагдсанаас хойш{" "}
              {DELETE_AFTER_CLOSED_DAYS} хоногийн дотор сунгавал бүх дурсамж, захидал тань хэвээрээ буцаж нээгдэнэ. Сунгахгүй бол зураг,
              бичлэг нь бүрмөсөн устна.
            </p>
            <a href={`/renew/${slug}`} className="btn btn-gilt px-5 py-3 text-sm">
              Музейг сунгах
            </a>
          </>
        )}
        <a href="/terms#storage" className="block text-xs text-[#d9b872] underline">Хадгалах хугацааны тухай</a>
      </div>
    </main>
  );
}

export default async function RecipientGiftPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { pi } = await searchParams;
  // Returning from the Wire.mn checkout (first payment or a renewal): confirm it with Wire before the
  // webhook arrives. Idempotent, so an already-confirmed payment changes nothing.
  let paidJustNow = false;
  // Each check calls Wire, so it is limited per visitor and only for ids shaped like Wire's.
  if (pi && /^[A-Za-z0-9_-]{6,80}$/.test(pi) && !(await isRateLimited(new Request("http://local/", { headers: await headers() }), "return-check", 20, 10 * 60_000))) {
    try {
      const result = await verifyWirePaymentAndPublish(pi);
      paidJustNow = result.paid && result.slug === slug;
    } catch (err) {
      await logError("Return-page payment verification failed:", err);
    }
  }

  const [museum, status] = await Promise.all([
    paidJustNow ? getPublishedMuseumBySlug(slug) : loadPublishedMuseum(slug),
    getPublishedStatus(slug),
  ]);
  if (!museum && pi && !paidJustNow) return <PendingPayment slug={slug} pi={pi} />;
  // Published once and now past its storage period: say so, rather than "not found".
  if (!museum && status) return <Closed slug={slug} deleted={status.deleted} />;
  if (!museum || !status) notFound();

  const templateVer = (process.env.VERCEL_GIT_COMMIT_SHA || process.env.RAILWAY_GIT_COMMIT_SHA || "20261220c").slice(0, 8);
  const templateSrc = `/templates/${museum.tier}.html?slug=${encodeURIComponent(slug)}&v=${encodeURIComponent(templateVer)}`;

  return (
    <div className="min-h-[100dvh] w-full bg-[#1d090d] select-none">
      <GiftMuseumFrame
        src={templateSrc}
        title={`${museum.him} & ${museum.her} Музей`}
      />

      <GiftCornerBadge slug={slug} daysLeft={status.daysLeft} />
    </div>
  );
}

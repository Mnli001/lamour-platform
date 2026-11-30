import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublishedAt, getPublishedMuseumBySlug } from "@/lib/supabase";
import { STORAGE_DAYS } from "@/lib/site";
import { verifyWirePaymentAndPublish } from "@/lib/wire";

interface Props {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ pi?: string }>;
}

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://lamour.mn").replace(/\/$/, "");

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const museum = await getPublishedMuseumBySlug(slug);

  const title = museum
    ? `${museum.him} & ${museum.her} — Хайрын Дурсамжийн Музей`
    : "L'AMOUR — Хайрын Дурсамжийн Музей";
  const description = museum
    ? `${museum.him} & ${museum.her} хоёрын нандин дурсамжуудаар бүтээсэн интерактив виртуал музейд зочлоорой.`
    : "Монголын анхны интерактив дижитал бэлгийн платформ";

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
    },
    twitter: { card: "summary_large_image", title, description },
  };
}

function PendingPayment({ slug }: { slug: string }) {
  return (
    <main className="min-h-screen bg-[#1d090d] text-[#f4ede1] flex items-center justify-center p-6">
      <div className="max-w-md text-center space-y-4">
                <h1 className="font-serif text-3xl">Төлбөрийг баталгаажуулж байна</h1>
        <p className="text-sm text-[#e3c2ba]">
          Банкнаас баталгаажуулалт ирэхэд хэдэн секунд шаардагдаж магадгүй. Хуудас автоматаар шинэчлэгдэнэ.
        </p>
        <meta httpEquiv="refresh" content="4" />
        <a href={`/s/${slug}`} className="inline-block text-xs text-[#d9b872] underline">Одоо шинэчлэх</a>
      </div>
    </main>
  );
}

function Closed() {
  return (
    <main className="min-h-screen bg-[#1d090d] text-[#f4ede1] flex items-center justify-center p-6">
      <div className="max-w-md text-center space-y-4">
        <h1 className="font-serif text-3xl">Энэ музейн хугацаа дууссан</h1>
        <p className="text-sm text-[#e3c2ba]">
          Музей нийтлэгдсэнээс хойш {STORAGE_DAYS} хоног нээлттэй байдаг. Энэ бэлгийн хугацаа дуусаж, хаагдсан байна.
        </p>
        <a href="/terms" className="inline-block text-xs text-[#d9b872] underline">Хадгалах хугацааны тухай</a>
      </div>
    </main>
  );
}

export default async function RecipientGiftPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { pi } = await searchParams;
  let museum = await getPublishedMuseumBySlug(slug);

  // Published once and now past its storage period: say so, rather than "not found" or "pending".
  if (!museum && (await getPublishedAt(slug))) return <Closed />;

  // Returning from the Wire.mn checkout: verify that payment with Wire before the webhook arrives.
  if (!museum && pi) {
    try {
      const result = await verifyWirePaymentAndPublish(pi);
      if (result.paid && result.slug === slug) museum = await getPublishedMuseumBySlug(slug);
    } catch (err) {
      console.error("Return-page payment verification failed:", err);
    }
    if (!museum) return <PendingPayment slug={slug} />;
  }

  if (!museum) notFound();

  const templateSrc = `/templates/${museum.tier}.html?slug=${encodeURIComponent(slug)}`;

  return (
    <div className="fixed inset-0 w-full h-full bg-[#1d090d] overflow-hidden select-none">
      <iframe
        src={templateSrc}
        className="w-full h-full border-0 absolute inset-0 z-0"
        title={`${museum.him} & ${museum.her} Музей`}
        allow="autoplay; fullscreen; xr-spatial-tracking"
        allowFullScreen
      />

      <div className="fixed bottom-4 right-4 z-50 pointer-events-auto">
        <a
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className="px-3.5 py-2 bg-night/85 border border-gilt/50 text-xs text-gilt-hi hover:border-gilt-hi transition-colors flex items-center gap-1.5"
        >
          <span>L&apos;AMOUR-аар бүтээв. Өөрийнхөө музейг бүтээх</span>
        </a>
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getPublishedMuseumBySlug, getPublishedStatus } from "@/lib/supabase";
import { dayInWords, giftPreview } from "@/lib/couple-names";
import { DELETE_AFTER_CLOSED_DAYS, deletesAt } from "@/lib/site";
import { logError } from "@/lib/ops";
import { verifyWirePaymentAndPublish } from "@/lib/wire";
import { headers } from "next/headers";
import { isRateLimited } from "@/lib/rate-limit";
import GiftMuseumFrame from "@/components/GiftMuseumFrame";
import { NightMessage } from "@/components/NightPalace";

interface Props {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ pi?: string }>;
}

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://lamour-museum.com").replace(/\/$/, "");

// Deduplicates the Supabase read shared by generateMetadata() and RecipientGiftPage() within one request.
const loadPublishedMuseum = cache((slug: string) => getPublishedMuseumBySlug(slug));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  // the page itself reports a database failure (error.tsx); the head falls back to the generic title
  const museum = await loadPublishedMuseum(slug).catch(() => null);

  const { title, description } = museum
    ? giftPreview(museum)
    : { title: "L'AMOUR — Хайрын Дурсамжийн Музей", description: "Хайртай хүндээ зориулсан дурсамжийн музей." };
  // one picture for every gift: a dark palace with a single door lit
  const previewImage = museum
    ? { url: `${APP_URL}/hero/gift-night.jpg`, width: 1200, height: 630, alt: "Цастай шөнө, гэрэлтсэн нэг хаалга" }
    : { url: `${APP_URL}/opengraph-image.png`, alt: title };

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
      images: [previewImage],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [previewImage.url],
    },
  };
}

function PendingPayment({ slug, pi }: { slug: string; pi: string }) {
  const retryHref = `/s/${slug}?pi=${encodeURIComponent(pi)}`;
  return (
    <NightMessage
      glow={0.35}
      title="Банкны хариуг хүлээж байна."
      text="Хуудас өөрөө шинэчлэгдэнэ."
    >
      <meta httpEquiv="refresh" content={`4;url=${retryHref}`} />
      <a href={retryHref} className="btn btn-line px-7 text-base">Одоо шинэчлэх</a>
    </NightMessage>
  );
}

function Closed({ slug, deleted, until }: { slug: string; deleted: boolean; /** the last day it can still be renewed, in words */ until: string }) {
  return (
    <NightMessage
      glow={0.12}
      title="Энэ музейн гэрэл унтарсан байна."
      text={
        deleted
          ? `Хаагдсанаас хойш ${DELETE_AFTER_CLOSED_DAYS} хоногийн дотор сунгаагүй тул зураг, бичлэг нь устсан. Харамсалтай нь буцааж нээх боломжгүй.`
          : `Зураг, захидал нь байрандаа байгаа. Хаагдсанаас хойш ${DELETE_AFTER_CLOSED_DAYS} хоногийн дотор${until ? `, ${until} хүртэл` : ""} сунгавал бүгд хэвээрээ нээгдэнэ. Дараа нь бүрмөсөн устна.`
      }
    >
      {!deleted && (
        <a href={`/renew/${slug}`} className="btn btn-gilt px-8 text-base">
          Дахин асаах
        </a>
      )}
      <a href="/terms#storage" className="inline-flex min-h-11 items-center text-sm text-blush link-quiet">Хадгалах хугацааны тухай</a>
    </NightMessage>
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
  if (!museum && status) return <Closed slug={slug} deleted={status.deleted} until={dayInWords(deletesAt({ published_at: status.closesAt, paid_until: status.closesAt }).toISOString()).replace(/-нд$/, "")} />;
  if (!museum || !status) notFound();

  const templateVer = (process.env.VERCEL_GIT_COMMIT_SHA || process.env.RAILWAY_GIT_COMMIT_SHA || "20261220c").slice(0, 8);
  const templateSrc = `/templates/${museum.tier}.html?slug=${encodeURIComponent(slug)}&v=${encodeURIComponent(templateVer)}`;

  const closesOn = dayInWords(status.closesAt);

  return (
    <div className="min-h-[100dvh] w-full bg-wall-deep select-none">
      <GiftMuseumFrame
        src={templateSrc}
        title={`${museum.him} & ${museum.her}`}
        slug={slug}
        renew={status.daysLeft <= 5 && closesOn ? { href: `/renew/${slug}`, closesOn } : undefined}
      />
    </div>
  );
}

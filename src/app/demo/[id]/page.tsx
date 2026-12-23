import type { Metadata } from "next";
import { getMuseumRecord, getPublishedInfo, tokenMatches } from "@/lib/supabase";
import { demoViewKey, demoViewKeyValid } from "@/lib/demo-link";
import { signMediaUrl } from "@/lib/media-guard";
import type { MuseumData } from "@/lib/schema";
import DemoPublished from "@/components/DemoPublished";
import DemoViewer from "@/components/DemoViewer";
import Link from "next/link";
import { NightMessage } from "@/components/NightPalace";

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ v?: string | string[]; t?: string | string[] }>;
}

export const metadata: Metadata = {
  title: "Үнэгүй туршилт — L'AMOUR",
  description: "Та хоёрын дурсамжийн музей. Үнэгүй туршилт.",
  robots: { index: false, follow: false },
};

function withSignedMedia(m: MuseumData): MuseumData {
  return {
    ...m,
    frames: m.frames.map((f) => (f.mediaUrl ? { ...f, mediaUrl: signMediaUrl(f.mediaUrl) } : f)),
    ...(m.ytMusic?.startsWith("/api/media/") ? { ytMusic: signMediaUrl(m.ytMusic) } : {}),
    ...(m.bgMusic?.startsWith("/api/media/") ? { bgMusic: signMediaUrl(m.bgMusic) } : {}),
    ...(m.speechAudio ? { speechAudio: signMediaUrl(m.speechAudio) } : {}),
  } as MuseumData;
}

export default async function DemoPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { v, t } = await searchParams;
  // ?v= opens the demo to look at. ?t= is the edit token older demo links carried; the browser moves it out of the address.
  const oldToken = typeof t === "string" ? t.trim() : "";

  const record = id && (v || oldToken) ? await getMuseumRecord(id) : null;
  const owner = Boolean(record && oldToken && tokenMatches(record.tokenHash, oldToken));
  if (!record?.draft || !(owner || demoViewKeyValid(id, record.tokenHash, v))) {
    return (
      <NightMessage
        title="Энэ туршилт олдсонгүй"
        text="Холбоос нь дутуу эсвэл хуучирсан байна. Зургаа оруулаад шинээр хийж үзээрэй."
      >
        <Link href="/try" className="btn btn-gilt px-8 py-4 text-base">Үнэгүй турших</Link>
      </NightMessage>
    );
  }

  const shared = { viewKey: demoViewKey(id, record.tokenHash), oldToken: owner ? oldToken : "" };
  const published = await getPublishedInfo(id);
  if (published?.slug) {
    const { him, her, start } = record.draft;
    return <DemoPublished id={id} slug={published.slug} tier={published.tier} him={him} her={her} start={start} {...shared} />;
  }
  return <DemoViewer signedDraft={withSignedMedia(record.draft)} {...shared} />;
}

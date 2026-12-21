import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getMuseumRecord, getPublishedInfo, tokenMatches } from "@/lib/supabase";
import { signMediaUrl } from "@/lib/media-guard";
import type { MuseumData } from "@/lib/schema";
import DemoViewer from "@/components/DemoViewer";

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ t?: string }>;
}

export const metadata: Metadata = {
  title: "Үнэгүй Demo — L'AMOUR",
  description: "Та хоёрын дурсамжийн музейн үнэгүй Demo хувилбар.",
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
  const { t } = await searchParams;
  const token = typeof t === "string" ? t.trim() : "";

  if (!id || !token) {
    return (
      <main className="min-h-screen bg-[#14060a] text-ivory flex items-center justify-center p-6">
        <div className="max-w-md text-center space-y-4">
          <h1 className="font-serif text-3xl text-gilt-hi">Demo холбоос буруу байна</h1>
          <p className="text-sm text-blush/80">
            Та өөрсдийн зураг, бичлэгээ оруулаад 15 секундэд шинэ үнэгүй Demo үүсгэж болно.
          </p>
          <Link href="/try" className="btn btn-gilt inline-block px-6 py-3 text-sm">
            Үнэгүй Demo үүсгэх
          </Link>
        </div>
      </main>
    );
  }

  const [record, published] = await Promise.all([getMuseumRecord(id), getPublishedInfo(id)]);

  // If already paid & published, send directly to the live permanent gift.
  if (published?.slug) {
    redirect(`/s/${encodeURIComponent(published.slug)}`);
  }

  if (!record || !record.draft || !tokenMatches(record.tokenHash, token)) {
    return (
      <main className="min-h-screen bg-[#14060a] text-ivory flex items-center justify-center p-6">
        <div className="max-w-md text-center space-y-4">
          <h1 className="font-serif text-3xl text-gilt-hi">Энэ Demo олдсонгүй</h1>
          <p className="text-sm text-blush/80">
            Холбоос буруу эсвэл хугацаа нь дууссан байна. Доорх товчоор шинэ үнэгүй Demo үүсгээрэй.
          </p>
          <Link href="/try" className="btn btn-gilt inline-block px-6 py-3 text-sm">
            Шинэ Demo үүсгэх
          </Link>
        </div>
      </main>
    );
  }

  const rawDraft = record.draft;
  const signedDraft = withSignedMedia(rawDraft);

  return <DemoViewer signedDraft={signedDraft} rawDraft={rawDraft} editToken={token} />;
}

import type { Metadata } from "next";
import Link from "next/link";
import { NightMessage } from "@/components/NightPalace";
import { ROOM_CODE_RE } from "@/lib/friend-room";

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://lamour.mn").replace(/\/$/, "");
const title = "Найзууд чинь хүлээж байна";
const description = "Дараад нэрээ бичээд л ороод ир. Хамт алхаж, бүжиглэж, зургаа авахуулъя.";
const image = { url: `${APP_URL}/hero/gift-night.jpg`, width: 1200, height: 630, alt: "Цастай шөнийн ордон" };

export const metadata: Metadata = {
  title: "Найзуудын өрөө — L'AMOUR",
  description,
  robots: { index: false, follow: false },
  openGraph: { title, description, siteName: "L'AMOUR", locale: "mn_MN", type: "website", images: [image] },
  twitter: { card: "summary_large_image", title, description, images: [image.url] },
};

export default async function FriendsRoom({ params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toUpperCase();
  if (!ROOM_CODE_RE.test(code)) {
    return (
      <NightMessage title="Ийм өрөө алга" text="Холбоос дутуу хуулагдсан байж магадгүй. Найзаасаа дахин аваарай, эсвэл шинэ өрөө нээгээрэй.">
        <Link href="/naiz" className="btn btn-gilt px-8 py-4 text-base">Шинэ өрөө нээх</Link>
      </NightMessage>
    );
  }
  return (
    <main className="fixed inset-0 bg-night">
      <iframe src={`/templates/3d.html?room=${code}`} title="Найзуудын өрөө" allow="fullscreen; clipboard-write; web-share" className="h-full w-full border-0" />
    </main>
  );
}

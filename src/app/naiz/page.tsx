import type { Metadata } from "next";
import Link from "next/link";
import { NightMessage } from "@/components/NightPalace";
import { FREE_ROOM_MINUTES } from "@/lib/friend-room";
import { giftOfRoom, roomOfGift } from "@/lib/gift-room";
import { isGiftSlug } from "@/lib/schema";
import { getPublishedMuseumBySlug } from "@/lib/supabase";
import InviteFriends from "./InviteFriends";
import OpenRoom from "./OpenRoom";

export const metadata: Metadata = {
  title: "Найзуудын өрөө — L'AMOUR",
  description: "Таван найз нэг ордонд. Холбоосоо илгээгээд хамт алхаж, бүжиглэж, зургаа авахуулна.",
  robots: { index: false, follow: false },
};

/** ?gift= is the address of a 3D gift: its own room, without an end. Without it, a free room to try. */
export default async function FriendsRoomPage({ searchParams }: { searchParams: Promise<{ gift?: string | string[] }> }) {
  const { gift: slug } = await searchParams;
  const gift = typeof slug === "string" && isGiftSlug(slug) ? await getPublishedMuseumBySlug(slug) : null;
  if (gift?.tier === "3d" && typeof slug === "string" && (await giftOfRoom(roomOfGift(slug)))) {
    return (
      <NightMessage
        glow={0.7}
        title="Тавуулаа нэг ордонд"
        text={
          <>
            Нэг холбоосоор тав хүртэл хүн орно. Найзууд чинь юу ч төлөхгүй.
            <span className="mt-3 block text-[0.9375rem]">Тэд нэр, ханан дээрх зураг, бичлэгийг чинь харна. Захидал, дуу хоолой чинь зөвхөн бэлэгт үлдэнэ.</span>
          </>
        }
      >
        <InviteFriends code={roomOfGift(slug)} />
      </NightMessage>
    );
  }
  return (
    <NightMessage
      glow={0.7}
      title="Найзуудын өрөө"
      text={
        <>
          Тав хүртэл найз нэг ордонд орж тоглоно. Үнэгүй туршилтад «Шал нурна» тоглоом нээлттэй, найз орж ирснээс хойш {FREE_ROOM_MINUTES} минут.
          <span className="mt-3 block text-[0.9375rem]">«3D, 5 найзтай» багц авбал өөрсдийн зурагтай өрөөндөө хэдэн ч удаа орно. Өөр багцтай бол засах холбоосоороо ороод зөрүүг нь төлж болно.</span>
        </>
      }
    >
      <OpenRoom />
      <Link href="/try?tier=3d&bond=friends&five=1" className="inline-flex min-h-11 items-center text-[0.9375rem] text-gilt-hi link-quiet hover:text-ivory">3D Ордноо хийж үзэх</Link>
    </NightMessage>
  );
}

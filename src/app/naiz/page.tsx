import type { Metadata } from "next";
import { NightMessage } from "@/components/NightPalace";
import OpenRoom from "./OpenRoom";

export const metadata: Metadata = {
  title: "Найзуудын өрөө — L'AMOUR",
  description: "Таван найз нэг ордонд. Холбоосоо илгээгээд хамт алхаж, бүжиглэж, зургаа авахуулна.",
  robots: { index: false, follow: false },
};

export default function FriendsRoomPage() {
  return (
    <NightMessage glow={0.7} title="Найзуудын өрөө" text="Өрөө нээгээд холбоосоо найзууддаа илгээнэ. Таван хүн хүртэл хамт алхаж, бүжиглэж, нэг зурагт багтана.">
      <OpenRoom />
    </NightMessage>
  );
}

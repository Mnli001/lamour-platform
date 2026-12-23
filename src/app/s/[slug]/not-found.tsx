import Link from "next/link";
import { NightMessage } from "@/components/NightPalace";

export default function GiftNotFound() {
  return (
    <NightMessage
      glow={0.2}
      title="Ийм хаягтай бэлэг алга."
      text="Холбоосоо бүтнээр нь хуулсан эсэхээ хараарай."
    >
      <Link href="/" className="btn btn-line px-7 text-base">Нүүр хуудас</Link>
    </NightMessage>
  );
}

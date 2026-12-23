import Link from "next/link";
import { NightMessage } from "@/components/NightPalace";

export default function NotFound() {
  return (
    <NightMessage
      glow={0.2}
      title="Ийм хуудас алга."
      text="Хаягаа бүтнээр нь хуулсан эсэхээ хараарай."
    >
      <Link href="/" className="btn btn-gilt px-8 text-base">Нүүр хуудас</Link>
    </NightMessage>
  );
}

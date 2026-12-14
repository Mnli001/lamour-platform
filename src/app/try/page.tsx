import type { Metadata } from "next";
import QuickDemoBuilder from "@/components/QuickDemoBuilder";

export const metadata: Metadata = {
  title: "15 секундэд Үнэгүй 3D Demo үүсгэх — L'AMOUR",
  description: "Зураг, бичлэгээ оруулаад өөрсдийн 3D дурсамжийн ордны амьд Demo хувилбарыг шууд үзээрэй.",
};

export default function TryPage() {
  return <QuickDemoBuilder />;
}

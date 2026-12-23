import type { Metadata } from "next";
import QuickDemoBuilder from "@/components/QuickDemoBuilder";

export const metadata: Metadata = {
  title: "Музейгээ үнэгүй туршиж үзэх — L'AMOUR",
  description: "Нэр, зургаа оруулаад та хоёрын дурсамжийн музейг шууд үзээрэй. Үнэгүй, бүртгэлгүй.",
};

export default function TryPage() {
  return <QuickDemoBuilder />;
}

import { Suspense } from "react";
import StudioEditor from "@/components/StudioEditor";
import type { Tier } from "@/lib/schema";

export const metadata = {
  title: "L'AMOUR Студи — Өөрийн музейг бүтээх",
  description: "Хосуудад зориулсан 1D, 2D, 3D виртуал интерактив дурсамжийн музейг хялбархан бүтээгээрэй.",
  robots: { index: false, follow: false },
};

interface PageProps {
  searchParams: Promise<{ tier?: string; him?: string; her?: string }>;
}

function StudioContent({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#1d090d] text-[#d9b872] flex items-center justify-center font-display italic text-lg">L&apos;AMOUR Студи ачааллаж байна...</div>}>
      <StudioLoader searchParams={searchParams} />
    </Suspense>
  );
}

async function StudioLoader({ searchParams }: PageProps) {
  const params = await searchParams;
  const initialTier = (params.tier === "1d" || params.tier === "2d" || params.tier === "3d")
    ? (params.tier as Tier)
    : "2d";

  return <StudioEditor initialTier={initialTier} initialHim={params.him} initialHer={params.her} />;
}

export default function CreatePage(props: PageProps) {
  return <StudioContent searchParams={props.searchParams} />;
}

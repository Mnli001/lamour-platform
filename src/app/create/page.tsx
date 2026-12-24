import { Suspense } from "react";
import { NightCurtain } from "@/components/NightPalace";
import StudioEditor from "@/components/StudioEditor";
import type { Tier } from "@/lib/schema";

export const metadata = {
  title: "L'AMOUR Студи — Өөрийн музейг бүтээх",
  description: "Зураг, захидлаа оруулаад хайртдаа зориулсан дурсамжийн музейгээ бүтээгээрэй.",
  robots: { index: false, follow: false },
};

interface PageProps {
  searchParams: Promise<{ tier?: string; him?: string; her?: string; bond?: string }>;
}

function StudioContent({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<div className="relative min-h-[100dvh]"><NightCurtain lifted={false} /></div>}>
      <StudioLoader searchParams={searchParams} />
    </Suspense>
  );
}

async function StudioLoader({ searchParams }: PageProps) {
  const params = await searchParams;
  const initialTier = (params.tier === "1d" || params.tier === "2d" || params.tier === "3d")
    ? (params.tier as Tier)
    : "2d";

  return <StudioEditor initialTier={initialTier} initialHim={params.him} initialHer={params.her} initialBond={params.bond === "friends" ? "friends" : "couple"} />;
}

export default function CreatePage(props: PageProps) {
  return <StudioContent searchParams={props.searchParams} />;
}

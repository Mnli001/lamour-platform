"use client";

import { useRef } from "react";
import LeavingNote from "@/components/LeavingNote";
import { useBackInside } from "@/lib/use-back-inside";

export default function RoomFrame({ code }: { code: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const leaving = useBackInside(frame, true);
  return (
    <>
      <iframe ref={frame} src={`/templates/3d.html?room=${code}`} title="Найзуудын өрөө" allow="fullscreen; clipboard-write; web-share" className="h-full w-full border-0" />
      {leaving && <LeavingNote>Дахиад нэг буцвал өрөөнөөс гарна.</LeavingNote>}
    </>
  );
}

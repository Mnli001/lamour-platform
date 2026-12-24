"use client";

import { useState } from "react";
import { newRoomCode } from "@/lib/friend-room";

export default function OpenRoom() {
  const [opening, setOpening] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-gilt px-8 py-4 text-base"
      disabled={opening}
      onClick={() => {
        setOpening(true);
        window.location.assign(`/naiz/${newRoomCode()}`);
      }}
    >
      {opening ? "Нээж байна…" : "Үнэгүй өрөө нээх"}
    </button>
  );
}

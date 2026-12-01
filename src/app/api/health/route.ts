import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { DATA_DIR, freeDiskBytes, logError, MIN_FREE_BYTES } from "@/lib/ops";
import { getAdminSnapshot } from "@/lib/supabase";
import { storageMode } from "@/lib/r2";
import { ownerCookieValue } from "@/lib/media-guard";

export const dynamic = "force-dynamic";

/**
 * For an uptime monitor: 200 when the data can be read, the disk can be written and has room;
 * 503 otherwise. Says nothing about the business, only whether it works.
 */
export async function GET() {
  try {
    await getAdminSnapshot(); // throws if db.json is unreadable or damaged
    storageMode(); // throws when production has neither R2 nor MEDIA_STORAGE=local
    ownerCookieValue("health"); // throws when production has no MEDIA_SIGNING_SECRET
    const probe = path.join(DATA_DIR, `.health-${process.pid}`);
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(probe, "ok");
    await fs.unlink(probe);
    const free = await freeDiskBytes();
    if (free !== null && free < MIN_FREE_BYTES) throw new Error("less than 50MB free on the data disk");
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    await logError("Health check failed:", err);
    return NextResponse.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { DATA_DIR, freeDiskBytes, logError } from "@/lib/ops";
import { getAdminSnapshot } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/**
 * For an uptime monitor: 200 when the data can be read, the disk can be written and has room;
 * 503 otherwise. Says nothing about the business, only whether it works.
 */
export async function GET() {
  try {
    await getAdminSnapshot(); // throws if db.json is unreadable or damaged
    const probe = path.join(DATA_DIR, `.health-${process.pid}`);
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(probe, "ok");
    await fs.unlink(probe);
    const free = await freeDiskBytes();
    if (free !== null && free < 1024 ** 3) throw new Error("less than 1GB free on the data disk");
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    await logError("Health check failed:", err);
    return NextResponse.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { DATA_DIR, freeDiskBytes, logError, MIN_FREE_BYTES } from "@/lib/ops";
import { getSupabase, localStoreFile } from "@/lib/supabase";
import { productionConfigProblems } from "@/lib/config-check";

export const dynamic = "force-dynamic";

/**
 * For an uptime monitor: 200 when the database answers, the disk can be written and has room, and
 * production has every critical setting; 503 otherwise. The body is only {ok}: which check failed is in
 * the server log, so the endpoint tells outsiders nothing about the setup. Cheap: one tiny query.
 */
export async function GET() {
  try {
    const missing = productionConfigProblems().filter(p => p.level === "critical");
    if (missing.length) throw new Error(`configuration incomplete: ${missing.map(p => p.key).join(", ")}`);
    const sb = getSupabase();
    if (sb) {
      const { error } = await sb.from("museums").select("id", { head: true, count: "exact" }).limit(1);
      if (error) throw new Error(`database: ${error.message}`);
    } else {
      // throws if db.json is damaged; a missing file is a new, empty store
      await fs.readFile(localStoreFile(), "utf8").then(t => JSON.parse(t), e => { if (e.code !== "ENOENT") throw e; });
    }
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

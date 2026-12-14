import { logError } from "./ops";
import { deleteObject } from "./r2";
import { applyMediaCleanup, isReadOnly, planMediaCleanup } from "./supabase";

const HOUR = 3_600_000;

/** One cleanup pass: the same work as POST /api/admin/media-cleanup {"apply": true}. Safe to run twice. */
export async function runMediaCleanup(): Promise<void> {
  if (isReadOnly()) return;
  try {
    const plan = await planMediaCleanup();
    const { removed } = await applyMediaCleanup(plan, deleteObject);
    console.log(JSON.stringify({ at: new Date().toISOString(), type: "media-cleanup", setAside: plan.setAside.length, expired: plan.expired.length, removed: removed.length }));
  } catch (err) {
    await logError("Daily media cleanup error:", err);
  }
}

/** Runs cleanup 3 minutes after start (so frequent deploys still clean up), then every 24 hours. */
export function scheduleDailyCleanup(): void {
  // shortcut: an in-process timer; with more than one server instance each runs it (harmless, it is idempotent).
  setTimeout(() => {
    void runMediaCleanup();
    setInterval(() => void runMediaCleanup(), 24 * HOUR).unref();
  }, 3 * 60_000).unref();
}

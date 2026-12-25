import type { Instrumentation } from "next";
import { productionConfigProblems } from "./lib/config-check";

/** At server start: list what production is missing (names only, never values). The server still starts;
 *  each affected feature refuses to run on its own, and /api/health reports 503 until it is fixed. */
export async function register() {
  for (const p of productionConfigProblems()) {
    console.error(JSON.stringify({ at: new Date().toISOString(), level: p.level === "critical" ? "error" : "warn", type: "config", key: p.key, problem: p.problem }));
  }
  // Media cleanup runs by itself on the production server (unused uploads, and museums closed past the renewal window).
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production") {
    const { scheduleDailyCleanup } = await import("./lib/daily-cleanup");
    scheduleDailyCleanup();
    const { scheduleDailyTelegramReport } = await import("./lib/telegram");
    scheduleDailyTelegramReport();
  }
}

/** A page that failed while it was being made: the visitor sees error.tsx, and the owner is told. The routes under /api report their own. */
export const onRequestError: Instrumentation.onRequestError = async (err, _request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs" || context.routeType !== "render") return;
  const digest = err && typeof err === "object" && "digest" in err ? String(err.digest) : "";
  if (digest.startsWith("NEXT_")) return; // "not found" and redirects are answers, not failures
  if (err instanceof Error && /^(ResponseAborted|AbortError)$/.test(err.name)) return; // the visitor left
  const [{ logError }, { knownPage }] = await Promise.all([import("./lib/ops"), import("./lib/error-words")]);
  // the route's own shape ("/s/[slug]"), never the address that was asked for
  await logError("Page failed:", err, { page: knownPage(context.routePath) });
};

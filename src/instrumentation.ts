import { productionConfigProblems } from "./lib/config-check";

/** At server start: list what production is missing (names only, never values). The server still starts;
 *  each affected feature refuses to run on its own, and /api/health reports 503 until it is fixed. */
export function register() {
  for (const p of productionConfigProblems()) {
    console.error(JSON.stringify({ at: new Date().toISOString(), level: p.level === "critical" ? "error" : "warn", type: "config", key: p.key, problem: p.problem }));
  }
}

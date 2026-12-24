/*
 * What production needs to run safely. Each missing item makes the dependent feature refuse to work
 * (fail closed); this list makes the gap visible at startup and in /api/health.
 */
export interface ConfigProblem {
  key: string;
  /** "critical": customers are affected; "warning": an optional feature stays off */
  level: "critical" | "warning";
  problem: string;
}

export function productionConfigProblems(env: NodeJS.ProcessEnv = process.env): ConfigProblem[] {
  if (env.NODE_ENV !== "production") return [];
  const out: ConfigProblem[] = [];
  const set = (k: string) => Boolean(env[k] && !/^(YOUR_|<|changeme)/i.test(env[k]!));

  if (!(set("NEXT_PUBLIC_SUPABASE_URL") && set("SUPABASE_SERVICE_ROLE_KEY")) && env.LAMOUR_STORAGE !== "json") {
    out.push({ key: "SUPABASE", level: "critical", problem: "no database: set Supabase variables or LAMOUR_STORAGE=json" });
  }
  const r2 = ["R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME"].every(set) && (set("R2_ACCOUNT_ID") || set("R2_ENDPOINT"));
  if (!r2 && env.MEDIA_STORAGE !== "local") out.push({ key: "R2", level: "critical", problem: "no media storage: set R2_* or MEDIA_STORAGE=local" });
  if ((env.MEDIA_SIGNING_SECRET || "").length < 32) out.push({ key: "MEDIA_SIGNING_SECRET", level: "critical", problem: "missing or shorter than 32 characters: media links and previews are refused" });
  if (!set("WIRE_API_KEY")) out.push({ key: "WIRE_API_KEY", level: "critical", problem: "payments cannot start" });
  if (!set("WIRE_WEBHOOK_SECRET")) out.push({ key: "WIRE_WEBHOOK_SECRET", level: "critical", problem: "webhooks are refused; payments confirm only on return or by reconciliation" });
  if ((env.ADMIN_KEY || "").length < 12) out.push({ key: "ADMIN_KEY", level: "warning", problem: "admin page locked" });
  else if ((env.ADMIN_KEY || "").length < 24) out.push({ key: "ADMIN_KEY", level: "warning", problem: "shorter than 24 characters" });
  if (env.PAYMENT_TEST_PRICE_MNT) out.push({ key: "PAYMENT_TEST_PRICE_MNT", level: "critical", problem: "test price: every payment charges this amount instead of the real price; staging only" });
  if (set("TELEGRAM_BOT_TOKEN") && !set("TELEGRAM_WEBHOOK_SECRET")) out.push({ key: "TELEGRAM_WEBHOOK_SECRET", level: "warning", problem: "bot commands are accepted unsigned: set it, then connect the webhook again on /admin" });
  if (!set("NEXT_PUBLIC_APP_URL")) out.push({ key: "NEXT_PUBLIC_APP_URL", level: "warning", problem: "links fall back to https://lamour-museum.com" });
  return out;
}

/* First-party lightweight pageview & unique visitor tracking for /admin. */
import { promises as fs } from "node:fs";
import path from "node:path";
import { DATA_DIR } from "../ops";
import { getSupabase } from "./core";
import { getLocalStore } from "./json-store";
import { ubDateKey } from "./admin";

export interface SiteVisitRow {
  path: string;
  visitor_id: string;
  source: string;
  device: "mobile" | "desktop";
  created_at: string;
}

export interface DailyVisitBucket {
  dateUb: string;
  views: number;
  visitors: number;
}

export interface VisitStats {
  available: boolean;
  needsMigration?: boolean;
  todayViews: number;
  todayVisitors: number;
  last7dViews: number;
  last7dVisitors: number;
  last30dViews: number;
  last30dVisitors: number;
  totalViews: number;
  totalVisitors: number;
  mobilePct: number;
  daily: DailyVisitBucket[];
  topPages: { path: string; views: number; visitors: number }[];
  topSources: { source: string; views: number; visitors: number }[];
}

const MAX_LOCAL_VISITS = 10_000;
/*
 * JSON mode: one line per visit in a file of its own. Visits used to be part of db.json, so every page
 * view rewrote the file that holds the customers' gifts. Rows already there stay and are still counted.
 */
const VISITS_FILE = path.join(DATA_DIR, "visits.jsonl");
const TRIM_BYTES = 4 * 1024 * 1024;
let visitQueue: Promise<void> = Promise.resolve();

function appendLocalVisit(row: SiteVisitRow): Promise<void> {
  const run = visitQueue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.appendFile(VISITS_FILE, JSON.stringify(row) + "\n");
    if ((await fs.stat(VISITS_FILE)).size > TRIM_BYTES) {
      // the newest half by size, not by rows: rows made long on purpose would keep it over the limit, rewritten at every visit
      const tail = (await fs.readFile(VISITS_FILE)).subarray(-TRIM_BYTES / 2);
      await fs.writeFile(VISITS_FILE, tail.subarray(tail.indexOf("\n") + 1));
    }
  });
  visitQueue = run.catch(() => undefined);
  return run;
}

async function localVisits(): Promise<SiteVisitRow[]> {
  const text = await fs.readFile(VISITS_FILE, "utf8").catch((err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT") return "";
    throw err;
  });
  const rows = text.split("\n").flatMap((line) => {
    try {
      return line ? [JSON.parse(line) as SiteVisitRow] : [];
    } catch {
      return []; // a line cut short by a crash
    }
  });
  return [...((await getLocalStore()).visits ?? []), ...rows].slice(-MAX_LOCAL_VISITS);
}

function isMissingTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return err.code === "42P01" || err.code === "PGRST205" || /site_visits/i.test(err.message || "");
}

export function normalizePath(raw: string): string {
  const clean = (raw || "/").split("?")[0].split("#")[0].trim();
  if (!clean.startsWith("/")) return "/";
  const trimmed = clean.length > 1 ? clean.replace(/\/+$/, "") : "/";
  return trimmed.slice(0, 120);
}

export function normalizeSource(raw: string): string {
  const s = (raw || "").trim().toLowerCase().slice(0, 48);
  if (!s) return "direct";
  if (s.includes("instagram") || s === "ig") return "instagram";
  if (s.includes("facebook") || s === "fb" || s.includes("fbclid")) return "facebook";
  if (s.includes("tiktok")) return "tiktok";
  if (s.includes("google")) return "google";
  if (s.includes("youtube") || s.includes("youtu.be")) return "youtube";
  if (s.includes("t.me") || s.includes("telegram")) return "telegram";
  if (s.includes("messenger")) return "messenger";
  return s.replace(/[^a-z0-9._-]/g, "") || "direct";
}

export async function recordVisit(input: {
  path: string;
  visitorId: string;
  source?: string;
  device?: "mobile" | "desktop";
}): Promise<void> {
  const row: SiteVisitRow = {
    path: normalizePath(input.path),
    visitor_id: (input.visitorId || "anon").trim().slice(0, 64),
    source: normalizeSource(input.source || "direct"),
    device: input.device === "desktop" ? "desktop" : "mobile",
    created_at: new Date().toISOString(),
  };

  // Never track admin or API hits
  if (row.path.startsWith("/admin") || row.path.startsWith("/api")) return;

  const sb = getSupabase();
  if (sb) {
    const { error } = await sb.from("site_visits").insert(row);
    if (error && !isMissingTableError(error)) {
      console.warn("[visits] insert failed:", error.message);
    }
    return;
  }

  await appendLocalVisit(row);
}

function summarizeVisits(rows: SiteVisitRow[]): VisitStats {
  const nowMs = Date.now();
  const todayUb = ubDateKey(new Date(nowMs));

  // Build last 14 days (Ulaanbaatar date keys)
  const dailyKeys: string[] = [];
  for (let i = 13; i >= 0; i--) {
    dailyKeys.push(ubDateKey(new Date(nowMs - i * 86_400_000)));
  }
  const dailyMap = new Map<string, { views: number; visitors: Set<string> }>();
  for (const k of dailyKeys) dailyMap.set(k, { views: 0, visitors: new Set() });

  const sevenDaysAgoMs = nowMs - 7 * 86_400_000;
  const thirtyDaysAgoMs = nowMs - 30 * 86_400_000;

  let todayViews = 0;
  const todayVis = new Set<string>();
  let last7dViews = 0;
  const last7dVis = new Set<string>();
  let last30dViews = 0;
  const last30dVis = new Set<string>();
  const allVis = new Set<string>();
  let mobileCount = 0;

  const pageMap = new Map<string, { views: number; visitors: Set<string> }>();
  const sourceMap = new Map<string, { views: number; visitors: Set<string> }>();

  for (const r of rows) {
    const ms = Date.parse(r.created_at);
    if (!Number.isFinite(ms)) continue;
    const dayKey = ubDateKey(r.created_at);
    allVis.add(r.visitor_id);
    if (r.device === "mobile") mobileCount += 1;

    if (dayKey === todayUb) {
      todayViews += 1;
      todayVis.add(r.visitor_id);
    }
    if (ms >= sevenDaysAgoMs) {
      last7dViews += 1;
      last7dVis.add(r.visitor_id);
    }
    if (ms >= thirtyDaysAgoMs) {
      last30dViews += 1;
      last30dVis.add(r.visitor_id);
    }

    const dBucket = dailyMap.get(dayKey);
    if (dBucket) {
      dBucket.views += 1;
      dBucket.visitors.add(r.visitor_id);
    }

    // every trial museum has an address of its own; together they say how many people looked at theirs
    const page = r.path.startsWith("/demo/") ? "/demo" : r.path;
    let pBucket = pageMap.get(page);
    if (!pBucket) {
      pBucket = { views: 0, visitors: new Set() };
      pageMap.set(page, pBucket);
    }
    pBucket.views += 1;
    pBucket.visitors.add(r.visitor_id);

    let sBucket = sourceMap.get(r.source);
    if (!sBucket) {
      sBucket = { views: 0, visitors: new Set() };
      sourceMap.set(r.source, sBucket);
    }
    sBucket.views += 1;
    sBucket.visitors.add(r.visitor_id);
  }

  const daily: DailyVisitBucket[] = dailyKeys.map((dateUb) => {
    const b = dailyMap.get(dateUb)!;
    return { dateUb, views: b.views, visitors: b.visitors.size };
  });

  const topPages = Array.from(pageMap.entries())
    .map(([path, b]) => ({ path, views: b.views, visitors: b.visitors.size }))
    .sort((a, b) => b.views - a.views)
    .slice(0, 10);

  const topSources = Array.from(sourceMap.entries())
    .map(([source, b]) => ({ source, views: b.views, visitors: b.visitors.size }))
    .sort((a, b) => b.views - a.views)
    .slice(0, 8);

  return {
    available: true,
    todayViews,
    todayVisitors: todayVis.size,
    last7dViews,
    last7dVisitors: last7dVis.size,
    last30dViews,
    last30dVisitors: last30dVis.size,
    totalViews: rows.length,
    totalVisitors: allVis.size,
    mobilePct: rows.length > 0 ? Math.round((mobileCount / rows.length) * 100) : 0,
    daily,
    topPages,
    topSources,
  };
}

export async function getVisitStats(): Promise<VisitStats> {
  const sb = getSupabase();
  if (sb) {
    // Load up to 25,000 most recent visits (fast & sufficient for thousands of daily visits)
    const { data, error } = await sb
      .from("site_visits")
      .select("path, visitor_id, source, device, created_at")
      .order("created_at", { ascending: false })
      .limit(25_000);

    if (error) {
      if (isMissingTableError(error)) {
        return {
          available: false,
          needsMigration: true,
          todayViews: 0,
          todayVisitors: 0,
          last7dViews: 0,
          last7dVisitors: 0,
          last30dViews: 0,
          last30dVisitors: 0,
          totalViews: 0,
          totalVisitors: 0,
          mobilePct: 0,
          daily: [],
          topPages: [],
          topSources: [],
        };
      }
      throw error;
    }
    return summarizeVisits((data ?? []) as SiteVisitRow[]);
  }

  return summarizeVisits(await localVisits());
}

import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { ErrorAbout } from "./error-words";

/** Everything the app keeps on disk lives here (a Railway volume in production). */
export const DATA_DIR = path.join(process.env.LAMOUR_DATA_DIR || process.cwd(), ".lamour-data");
const ERROR_LOG = path.join(DATA_DIR, "errors.log");
const BACKUP_DIR = path.join(DATA_DIR, "backups");
const KEEP_BACKUPS = 14;

/**
 * Removes what must never reach a log: keys, tokens, signatures, payment secrets, emails and phone numbers.
 * Exported for the tests.
 */
export function redact(text: string): string {
  return text
    .replace(/(X-Amz-(?:Signature|Credential)=)[^&\s"']+/gi, "$1[redacted]")
    .replace(/([?&](?:s|e|token|key|pi)=)[^&\s"']+/gi, "$1[redacted]")
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 [redacted]")
    .replace(/\b(?:sk|pk|rk|whsec|sb_secret|sb_publishable)_[A-Za-z0-9_-]{8,}/g, "[redacted-key]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+/g, "[redacted-jwt]")
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "postgres://[redacted]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]")
    .replace(/(?<![\w-])\+?\d[\d -]{6,}\d(?![\w-])/g, "[number]")
    .replace(/\b[0-9a-f]{64}\b/gi, "[hash]");
}

/**
 * console.error plus a line in errors.log, so the admin page can show what went wrong (redacted), and a message
 * to the owner. A new `where` gets its words in error-words.ts; `about` says on which page and in which version.
 */
export async function logError(where: string, err: unknown, about?: ErrorAbout): Promise<void> {
  const msg = redact(err instanceof Error ? err.message : String(err));
  const stack = err instanceof Error && err.stack ? redact(err.stack.split("\n").slice(1, 6).join("\n")) : "";
  console.error(where, msg, stack);
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.appendFile(ERROR_LOG, JSON.stringify({ at: new Date().toISOString(), where, msg: msg.slice(0, 400), about }) + "\n");
    if ((await fs.stat(ERROR_LOG)).size > 256_000) {
      const lines = (await fs.readFile(ERROR_LOG, "utf8")).trim().split("\n").slice(-300);
      await fs.writeFile(ERROR_LOG, lines.join("\n") + "\n");
    }
  } catch {
    // the log must never break the request that failed
  }
  void import("./telegram").then((m) => m.notifyTelegramError(where, msg, about)).catch(() => {});
}

export async function recentErrors(limit = 40): Promise<{ at: string; where: string; msg: string; about?: ErrorAbout }[]> {
  try {
    const lines = (await fs.readFile(ERROR_LOG, "utf8")).trim().split("\n").filter(Boolean);
    return lines.slice(-limit).reverse().flatMap((l) => {
      try {
        return [JSON.parse(l)];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}

/** Below this, uploads stop and the health check fails: one largest video (35MB) plus room for db.json. */
export const MIN_FREE_BYTES = 50 * 1024 ** 2;

export async function diskSpace(): Promise<{ free: number; total: number } | null> {
  try {
    const s = await fs.statfs(process.env.LAMOUR_DATA_DIR || process.cwd());
    return { free: s.bavail * s.bsize, total: s.blocks * s.bsize };
  } catch {
    return null;
  }
}

export async function freeDiskBytes(): Promise<number | null> {
  return (await diskSpace())?.free ?? null;
}

/**
 * Keeps one copy of db.json per day for KEEP_BACKUPS days. Same disk as the original, so it guards
 * against bad writes and mistakes, not against losing the disk (that needs Railway's volume backups).
 */
export async function dailyBackup(dbFile: string): Promise<void> {
  try {
    await fs.mkdir(BACKUP_DIR, { recursive: true });
    const target = path.join(BACKUP_DIR, `db-${new Date().toISOString().slice(0, 10)}.json`);
    try {
      await fs.access(target);
      return;
    } catch {
      await fs.copyFile(dbFile, target);
    }
    const all = (await fs.readdir(BACKUP_DIR)).filter((f) => /^db-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
    for (const old of all.slice(0, -KEEP_BACKUPS)) await fs.unlink(path.join(BACKUP_DIR, old));
  } catch (err) {
    await logError("Daily backup failed:", err);
  }
}

export async function listBackups(): Promise<string[]> {
  try {
    return (await fs.readdir(BACKUP_DIR)).filter((f) => f.endsWith(".json")).sort().reverse();
  } catch {
    return [];
  }
}

/**
 * One line of structured JSON per security-relevant event (failed sign-ins, refused access, throttling).
 * The client address is stored only as a salted hash, enough to correlate attempts, not to identify anyone.
 */
export async function securityEvent(type: string, req: Request | null, detail: Record<string, string | number | boolean> = {}): Promise<void> {
  const ip = req ? (req.headers.get((process.env.TRUSTED_IP_HEADER || "x-real-ip").toLowerCase()) || "unknown") : "server";
  const salt = process.env.MEDIA_SIGNING_SECRET || "lamour";
  const who = createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 16);
  const path = req ? new URL(req.url).pathname : "";
  const line = { at: new Date().toISOString(), level: "security", type, who, path: redact(path), ...Object.fromEntries(Object.entries(detail).map(([k, v]) => [k, typeof v === "string" ? redact(v).slice(0, 200) : v])) };
  console.warn(JSON.stringify(line));
}

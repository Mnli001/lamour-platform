import { promises as fs } from "node:fs";
import path from "node:path";

/** Everything the app keeps on disk lives here (a Railway volume in production). */
export const DATA_DIR = path.join(process.env.LAMOUR_DATA_DIR || process.cwd(), ".lamour-data");
const ERROR_LOG = path.join(DATA_DIR, "errors.log");
const BACKUP_DIR = path.join(DATA_DIR, "backups");
const KEEP_BACKUPS = 14;

/** console.error plus a line in errors.log, so the admin page can show what went wrong. */
export async function logError(where: string, err: unknown): Promise<void> {
  console.error(where, err);
  const msg = err instanceof Error ? err.message : String(err);
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.appendFile(ERROR_LOG, JSON.stringify({ at: new Date().toISOString(), where, msg: msg.slice(0, 400) }) + "\n");
    if ((await fs.stat(ERROR_LOG)).size > 256_000) {
      const lines = (await fs.readFile(ERROR_LOG, "utf8")).trim().split("\n").slice(-300);
      await fs.writeFile(ERROR_LOG, lines.join("\n") + "\n");
    }
  } catch {
    // the log must never break the request that failed
  }
}

export async function recentErrors(limit = 40): Promise<{ at: string; where: string; msg: string }[]> {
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

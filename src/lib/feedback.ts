/* What visitors write to us: a word about the site, or one thing they wish for in their own museum. */
import { promises as fs } from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./ops";
import type { Tier } from "./schema";

export { FEEDBACK_MAX, FEEDBACK_MIN, CONTACT_MAX } from "./feedback-limits";
import { CONTACT_MAX, FEEDBACK_MAX, FEEDBACK_MIN } from "./feedback-limits";

export interface Feedback {
  at: string;
  kind: "word" | "wish";
  text: string;
  contact?: string;
  /** the page it was written on */
  page?: string;
  museumId?: string;
  names?: string;
  tier?: Tier;
}

const FILE = path.join(DATA_DIR, "feedback.jsonl");
const TRIM_BYTES = 2 * 1024 * 1024;
let queue: Promise<unknown> = Promise.resolve();

const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").trim().slice(0, max) : "") || undefined;

/** What the page sent, checked; null when it says nothing. */
export function readFeedback(body: unknown): Feedback | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (b.kind !== "word" && b.kind !== "wish") return null;
  const text = typeof b.text === "string" ? b.text.replace(/\r/g, "").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").replace(/\n{3,}/g, "\n\n").trim() : "";
  if (text.length < FEEDBACK_MIN || text.length > FEEDBACK_MAX) return null;
  return {
    at: new Date().toISOString(),
    kind: b.kind,
    text,
    contact: line(b.contact, CONTACT_MAX),
    page: line(b.page, 80),
    ...(b.kind === "wish" && {
      museumId: typeof b.museumId === "string" && /^[\w-]{1,80}$/.test(b.museumId) ? b.museumId : undefined,
      names: line(b.names, 80),
      tier: b.tier === "1d" || b.tier === "2d" || b.tier === "3d" ? b.tier : undefined,
    }),
  };
}

/** Kept on our own disk first, so nothing is lost while Telegram cannot be reached. */
export function saveFeedback(f: Feedback): Promise<void> {
  const run = queue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.appendFile(FILE, JSON.stringify(f) + "\n");
    if ((await fs.stat(FILE)).size > TRIM_BYTES) {
      const tail = (await fs.readFile(FILE)).subarray(-TRIM_BYTES / 2);
      await fs.writeFile(FILE, tail.subarray(tail.indexOf("\n") + 1));
    }
  });
  queue = run.catch(() => undefined);
  return run;
}

/** The newest first. */
export async function recentFeedback(limit = 10): Promise<Feedback[]> {
  const text = await fs.readFile(FILE, "utf8").catch(() => "");
  return text.split("\n").flatMap((l) => {
    try {
      return l ? [JSON.parse(l) as Feedback] : [];
    } catch {
      return []; // a line cut short by a crash
    }
  }).slice(-limit).reverse();
}

/** The last wish written for this museum, told again when it is paid for. */
export async function wishOf(museumId: string): Promise<Feedback | undefined> {
  return (await recentFeedback(Infinity)).find((f) => f.kind === "wish" && f.museumId === museumId);
}

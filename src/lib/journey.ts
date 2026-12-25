/*
 * How far people come on the way to a gift, and where they stop. One line per step in a file of our own (no database change),
 * with a random number for the browser and nothing about who holds it.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { ubDateKey } from "./db/admin";
import { normalizeSource } from "./db/visits";
import { DATA_DIR } from "./ops";
import type { Tier } from "./schema";
import { ASIDES, HITCHES, HOME_PARTS, PAGES, WAY, type Hitch, type HomePart, type Step } from "./steps";

export interface StepRow {
  at: string;
  v: string;
  s: Step;
  d?: string;
  t?: Tier;
  /** seconds, with `left` */
  n?: number;
  /** 1 on a phone */
  m: 0 | 1;
  f: string;
}

const FILE = path.join(DATA_DIR, "steps.jsonl");
const TRIM_BYTES = 12 * 1024 * 1024;
let queue: Promise<unknown> = Promise.resolve();

const STEPS = new Set<string>([...WAY.slice(2), ...ASIDES]);
const DETAILS: Partial<Record<Step, Set<string>>> = { page: new Set(PAGES), left: new Set(PAGES), saw: new Set(HOME_PARTS), hitch: new Set(HITCHES) };

/** What the page sent, checked: only names from steps.ts get through, never a word somebody typed. */
export function readSteps(body: unknown, now = Date.now()): StepRow[] | null {
  const b = body as { visitorId?: unknown; source?: unknown; device?: unknown; steps?: unknown } | null;
  if (!b || typeof b !== "object" || typeof b.visitorId !== "string" || !/^[\w-]{6,64}$/.test(b.visitorId) || !Array.isArray(b.steps) || b.steps.length > 40) return null;
  const v = b.visitorId, m = b.device === "desktop" ? 0 : 1, f = normalizeSource(typeof b.source === "string" ? b.source : "");
  return b.steps.flatMap((raw: unknown): StepRow[] => {
    if (!raw || typeof raw !== "object") return [];
    const { s, d, t, n, ago } = raw as Record<string, unknown>;
    if (typeof s !== "string" || !STEPS.has(s)) return [];
    const step = s as Step, known = DETAILS[step];
    if (known ? !known.has(String(d)) : step === "faq" ? !/^\d{1,2}$/.test(String(d)) : false) return [];
    const back = typeof ago === "number" && ago > 0 ? Math.min(ago, 60_000) : 0;
    return [{
      at: new Date(now - back).toISOString(), v, s: step,
      ...((known || step === "faq") && { d: String(d) }),
      ...((t === "1d" || t === "2d" || t === "3d") && { t }),
      ...(step === "left" && { n: typeof n === "number" ? Math.max(0, Math.min(3600, Math.round(n))) || 0 : 0 }),
      m, f,
    }];
  });
}

export function saveSteps(rows: StepRow[]): Promise<void> {
  if (!rows.length) return Promise.resolve();
  const run = queue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.appendFile(FILE, rows.map((r) => JSON.stringify(r) + "\n").join(""));
    if ((await fs.stat(FILE)).size > TRIM_BYTES) {
      const tail = (await fs.readFile(FILE)).subarray(-TRIM_BYTES / 2);
      await fs.writeFile(FILE, tail.subarray(tail.indexOf("\n") + 1));
    }
  });
  queue = run.catch(() => undefined);
  return run;
}

async function allSteps(): Promise<StepRow[]> {
  const text = await fs.readFile(FILE, "utf8").catch((err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT") return "";
    throw err;
  });
  return text.split("\n").flatMap((l) => {
    try {
      return l ? [JSON.parse(l) as StepRow] : [];
    } catch {
      return []; // a line cut short by a crash
    }
  });
}

/* ---------- in the owner's words ---------- */

/** Each step of the way, and what it can mean when somebody goes no further. The reasons are guesses and are told as such. */
export const WAY_WORDS: { step: string; short: string; stopped: string; maybe: string }[] = [
  { step: "Сайтад орсон", short: "нүүр", stopped: "Нүүр хуудсыг үзээд гарсан", maybe: "Юу болохыг нь ойлгоогүй, эсвэл сонирхоогүй." },
  { step: "Хийх хуудсыг нээсэн", short: "хийх хуудас", stopped: "Хийх хуудсыг нээгээд юу ч бөглөөгүй", maybe: "Юунаас эхлэхээ мэдээгүй, эсвэл зүгээр л харсан." },
  { step: "Хоёр нэрээ бичсэн", short: "нэр", stopped: "Нэрээ бичээд зураг оруулаагүй", maybe: "Зураг нь бэлэн байгаагүй, эсвэл зургаа өгөхөөс болгоомжилсон." },
  { step: "Зургаа оруулсан", short: "зураг", stopped: "Зургаа оруулаад музейгээ нээгээгүй", maybe: "Дараа нь юу дарахаа олоогүй, эсвэл зураг нь удаан орсон." },
  { step: "Музейгээ бэлэн болгосон", short: "бэлэн болсон", stopped: "Музей нь бэлэн болсон ч дотор нь ороогүй", maybe: "Удаан ачаалсан, эсвэл яаж нээхээ мэдээгүй." },
  { step: "Музейгээ дотор нь үзсэн", short: "музейгээ үзсэн", stopped: "Музейгээ үзээд «Бэлэглэх» дараагүй", maybe: "Санаанд нь хүрээгүй, үнэ нь өндөр санагдсан, эсвэл дараа авна гэж бодсон." },
  { step: "«Бэлэглэх» дарсан", short: "«Бэлэглэх»", stopped: "«Бэлэглэх» дараад төлбөр хүртэл яваагүй", maybe: "Огноо, захидлаа бөглөх дээр залхсан, эсвэл юу хийхээ ойлгоогүй." },
  { step: "Төлбөрийн хуудсыг үзсэн", short: "төлбөрийн хуудас", stopped: "Үнээ хараад төлөх товчийг дараагүй", maybe: "Үнэ нь тохироогүй, эсвэл хаяг, кодын хэсэг ойлгомжгүй байсан." },
  { step: "QPay код авсан", short: "QPay код", stopped: "QPay код гарсан ч төлөөгүй", maybe: "Банкны апп дээрээ больсон, эсвэл яаж төлөхөө мэдээгүй." },
  { step: "Төлсөн", short: "төлсөн", stopped: "Төлсөн", maybe: "" },
];

export const HITCH_WORDS: Record<Hitch, string> = {
  one_name: "Ганц нэр бичээд цааш явах гэсэн",
  no_giver: "«Хэн бэлэглэж байгаа вэ?» гэдгийг хариулаагүй",
  file_empty: "Зураг нь утсан дээр нь биш, iCloud-д байсан",
  file_big: "Зураг, бичлэг нь хэт том байсан",
  video_long: "Бичлэг нь хэт урт байсан",
  heic: "iPhone-ы зураг нь энэ хөтөч дээр нээгдээгүй",
  photos_full: "12-оос олон зураг оруулах гэсэн",
  upload_cut: "Зураг орж байхад интернэт нь тасарсан",
  upload_failed: "Зураг нь орсонгүй",
  save_failed: "Хадгалж чадсангүй",
  demo_slow: "Музей 20 секундэд нээгдээгүй",
  demo_closed: "Музей нь гарсан ч бэлгээ дарж нээгээгүй",
  unfinished: "Дутуу зүйлтэй байхдаа төлбөр рүү орох гэсэн",
  check_name: "Бэлэглэхийн өмнө нэрээ бичээгүй",
  check_date: "Бэлэглэхийн өмнө огноогоо сонгоогүй",
  check_future: "Ирээдүйн огноо сонгосон",
  check_letter: "Захидлаа хоосон үлдээсэн",
  slug_taken: "Сонгосон хаяг нь өөр хүнийх байсан",
  slug_bad: "Хаягаа буруу бичсэн",
  sale_refused: "Хямдралын код нь хэрэглэгдээгүй",
  coupon_bad: "Буруу хямдралын код бичсэн",
  invoice_failed: "QPay код гарч ирээгүй",
  pay_slow: "Төлбөрөө 20 минутад хийгээгүй",
  pay_expired: "Төлөх хугацаа нь дууссан",
};

export const PART_WORDS: Record<HomePart | "top", string> = {
  top: "Эхний дэлгэц",
  receiving: "Бэлэг нээгдэх хэсэг",
  exhibits: "Гурван загвар, үнэ",
  gift: "QR карт, яаж хийх",
  unfading: "Гандахгүй баглаа",
  faq: "Асуултууд",
  closing: "Хуудасны төгсгөл",
};

/* ---------- counted ---------- */

const PAID = WAY.length - 1;
/** Somebody seen this lately may still go on, so they have not stopped anywhere yet. */
const STILL_HERE_MS = 30 * 60_000;

export interface Person {
  first: string;
  last: string;
  /** the furthest step of WAY they came to */
  reached: number;
  here: boolean;
  phone: boolean;
  source: string;
  tier?: Tier;
  /** looked at our pages, in seconds */
  seconds: number;
  /** the lowest part of the home page they saw */
  part: HomePart | "top";
  hitches: Hitch[];
  bank: boolean;
}

export interface Split {
  key: string;
  people: number;
  /** those who made a museum of their own */
  made: number;
  paid: number;
}

export interface Journey {
  days: number;
  /** the first day anything was counted, "" when nothing was */
  since: string;
  people: number;
  here: number;
  phones: number;
  way: { people: number; stopped: number; seconds: number }[];
  /** the steps most people stopped at, the most first */
  stops: number[];
  hitches: { key: Hitch; people: number; gone: number }[];
  /** of those who left from the home page: the lowest part they saw */
  homeEnds: { part: HomePart | "top"; people: number }[];
  examples: { tier: Tier; people: number }[];
  faq: { index: number; people: number }[];
  /** QPay codes left unpaid after a bank's app was opened from the page */
  bankLeft: number;
  tiers: Split[];
  sources: Split[];
  devices: Split[];
  /** opened a gift somebody made for them, and nothing of ours */
  receivers: number;
  /** bought before and came back to it */
  owners: number;
  latest: Person[];
}

function reachedBy(r: StepRow): number {
  if (r.s === "page" || r.s === "left") return r.d === "home" ? 0 : r.d === "try" || r.d === "create" ? 1 : -1;
  if (r.s === "saw" || r.s === "faq" || r.s === "example") return 0;
  return (WAY as readonly string[]).indexOf(r.s);
}

const middle = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : 0);

export function summarizeSteps(all: StepRow[], days: number, now = Date.now()): Journey {
  // whole days in Ulaanbaatar: 1 is today
  const from = Date.parse(`${ubDateKey(new Date(now - (days - 1) * 86_400_000))}T00:00:00+08:00`);
  const byVisitor = new Map<string, StepRow[]>();
  let oldest = Infinity;
  for (const r of all) {
    const at = Date.parse(r.at);
    if (!Number.isFinite(at)) continue;
    oldest = Math.min(oldest, at);
    if (at < from) continue;
    const list = byVisitor.get(r.v);
    if (list) list.push(r);
    else byVisitor.set(r.v, [r]);
  }

  const people: Person[] = [];
  const hitches = new Map<Hitch, { people: number; gone: number }>();
  const examples = new Map<Tier, number>(), faq = new Map<number, number>();
  let receivers = 0, owners = 0, bankLeft = 0;

  for (const rows of byVisitor.values()) {
    rows.sort((a, b) => a.at.localeCompare(b.at));
    let reached = -1, tier: Tier | undefined, seconds = 0, part = -1;
    const met = new Map<Hitch, number>(), seenTiers = new Set<Tier>(), asked = new Set<number>();
    for (const r of rows) {
      const step = reachedBy(r);
      if (step > reached) {
        reached = step;
        // they got further after it, so it did not stop them
        for (const k of met.keys()) met.set(k, 0);
      }
      if (r.t && r.s !== "example") tier = r.t;
      if (r.s === "left") seconds += r.n ?? 0;
      if (r.s === "saw") part = Math.max(part, HOME_PARTS.indexOf(r.d as HomePart));
      if (r.s === "hitch") met.set(r.d as Hitch, 1);
      if (r.s === "example" && r.t) seenTiers.add(r.t);
      if (r.s === "faq") asked.add(Number(r.d));
    }
    const owner = rows.some((r) => r.s === "owner"), bank = rows.some((r) => r.s === "bank");
    // paid from the bank's app and never came back to the open page; seen as an owner later
    if (owner && reached === PAID - 1) reached = PAID;
    if (owner && reached !== PAID) {
      owners++;
      continue;
    }
    if (reached < 0) {
      if (rows.some((r) => r.d === "gift")) receivers++;
      continue;
    }
    const last = rows[rows.length - 1].at;
    const here = reached < PAID && now - Date.parse(last) < STILL_HERE_MS;
    for (const [k, stuck] of met) {
      const h = hitches.get(k) ?? { people: 0, gone: 0 };
      h.people++;
      if (stuck && !here && reached < PAID) h.gone++;
      hitches.set(k, h);
    }
    for (const t of seenTiers) examples.set(t, (examples.get(t) ?? 0) + 1);
    for (const i of asked) faq.set(i, (faq.get(i) ?? 0) + 1);
    if (bank && !here && reached === PAID - 1) bankLeft++;
    people.push({ first: rows[0].at, last, reached, here, phone: rows[0].m === 1, source: rows[0].f, tier: reached >= 1 ? tier : undefined, seconds, part: part < 0 ? "top" : HOME_PARTS[part], hitches: [...met.keys()], bank });
  }

  const way = WAY.map((_, i) => {
    const stopped = i === PAID ? [] : people.filter((p) => p.reached === i && !p.here);
    return { people: people.filter((p) => p.reached >= i).length, stopped: stopped.length, seconds: middle(stopped.map((p) => p.seconds).filter(Boolean)) };
  });
  const split = (keyOf: (p: Person) => string | undefined): Split[] => {
    const m = new Map<string, Split>();
    for (const p of people) {
      const key = keyOf(p);
      if (!key) continue;
      const s = m.get(key) ?? { key, people: 0, made: 0, paid: 0 };
      s.people++;
      if (p.reached >= 4) s.made++;
      if (p.reached === PAID) s.paid++;
      m.set(key, s);
    }
    return [...m.values()].sort((a, b) => b.people - a.people);
  };
  const ends = new Map<HomePart | "top", number>();
  for (const p of people) if (p.reached === 0 && !p.here) ends.set(p.part, (ends.get(p.part) ?? 0) + 1);

  return {
    days,
    since: Number.isFinite(oldest) ? ubDateKey(new Date(oldest)) : "",
    people: people.length,
    here: people.filter((p) => p.here).length,
    phones: people.filter((p) => p.phone).length,
    way,
    stops: way.map((_, i) => i).filter((i) => way[i].stopped > 0).sort((a, b) => way[b].stopped - way[a].stopped || b - a),
    hitches: [...hitches].map(([key, h]) => ({ key, ...h })).sort((a, b) => b.gone - a.gone || b.people - a.people),
    homeEnds: [...ends].map(([part, n]) => ({ part, people: n })).sort((a, b) => b.people - a.people),
    examples: [...examples].map(([tier, n]) => ({ tier, people: n })).sort((a, b) => b.people - a.people),
    faq: [...faq].map(([index, n]) => ({ index, people: n })).sort((a, b) => b.people - a.people),
    bankLeft,
    tiers: split((p) => p.tier),
    sources: split((p) => p.source),
    devices: split((p) => (p.phone ? "mobile" : "desktop")),
    receivers,
    owners,
    latest: [...people].sort((a, b) => b.last.localeCompare(a.last)).slice(0, 20),
  };
}

export async function getJourney(days = 7): Promise<Journey> {
  return summarizeSteps(await allSteps(), days);
}

/** Fewer people than this say little: one more visitor can turn the picture round. */
export const FEW_PEOPLE = 20;

/** "40 сек", "3 мин" */
export function howLong(seconds: number): string {
  return seconds < 60 ? `${seconds} сек` : `${Math.round(seconds / 60)} мин`;
}

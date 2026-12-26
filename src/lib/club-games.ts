/*
 * The twelve games of the friends' club. The room keeps the time, who is out and who has how much, so five phones show
 * the same evening. Here are only the rules: no request, no line to a page, no clock of its own. The room (api/room) calls
 * `clubStep` a few times a second with where everybody stands, and sends out what comes back.
 *
 * Whoever plays is trusted as far as friends trust each other: a place is what their page says, a rule is what the room says.
 */
import { DRAW_WORDS } from "./draw-words";

/** The club in the world, and its floor of light: rings of glass petals [from, to, how many]. club.js draws exactly these. */
export const CLUB = { x: 27, z: 20, a: Math.atan2(-1, 0.72), floor: 4.7, rings: [[0, 0.575, 1], [0.575, 1.425, 8], [1.425, 2.425, 14], [2.425, 3.475, 20], [3.475, 4.7, 26]], turn: 0.2 } as const;
export const TILES = CLUB.rings.reduce((sum, [, , n]) => sum + n, 0);
const TAU = Math.PI * 2;

export const CLUB_IDS = ["fall", "color", "paint", "still", "beat", "repeat", "chairs", "crown", "gift", "bar", "draw", "lie"] as const;
export type ClubId = (typeof CLUB_IDS)[number];
export const isClub = (id: string): id is ClubId => (CLUB_IDS as readonly string[]).includes(id);
/** fun for one, too: there is nobody to beat, but something to practise */
export const CLUB_ALONE: readonly string[] = ["fall", "color", "beat", "repeat", "bar"];
/** whoever comes in the middle can still play these */
export const CLUB_OPEN: readonly string[] = ["paint", "crown", "still", "bar", "lie"];
/** here everybody has a place, also the one who was out first */
export const CLUB_OUT: readonly string[] = ["fall", "color", "repeat", "chairs", "gift"];
export const CLUB_READY_MS = 6_500;
/** no game may hold the evening longer than this, whatever happens in it */
export const CLUB_LIMIT_MS = 5 * 60_000;
/** here people jump and push each other, and whoever is out throws snow from the side; where the DJ looks, nobody does */
export const CLUB_RUN: readonly string[] = ["fall", "color", "paint", "chairs", "crown", "gift"];
/**
 * ms: how long a jump is in the air, from one jump, push or snowball to the next, how long a snowball flies, and how long
 * whoever was pushed is left alone; metres: how far a hand reaches, and how near a snowball has to come. club.js has the same.
 */
export const MOVE = { air: 640, jump: 1_250, push: 1_500, snow: 1_900, fly: 640, safe: 1_700, reach: 1.45, near: 0.75 } as const;

type By<T> = Record<number, T>;
type Spot = { x: number; z: number };
/** where somebody stands, and where to and how fast they run */
/** q: in «still», which look of the DJ the page already knew of when it said this, 0 for none. An older page says nothing about it */
type Place = Spot & { h?: number; s?: number; q?: number };
type Stand = Spot & { vx: number; vz: number; q?: number };
type News = [name: string, data: unknown];

export interface Play {
  id: ClubId;
  /** who plays, and who of them is still in the round */
  in: number[];
  live: number[];
  alone: boolean;
  score: By<number>;
  round: number;
  phase: string;
  ends: number;
  began: number;
  last: number;
  /** what one game keeps for itself */
  k: Record<string, unknown>;
  /** where everybody stood when the room looked last */
  at: By<Stand | undefined>;
  /** until when somebody is in the air, and until when nobody can push them */
  air: By<number>;
  safe: By<number>;
  /** when they may jump, push or throw again */
  wait: By<Partial<Record<"jump" | "push" | "snow", number>>>;
  /** who pushed or hit them last, and when */
  hand: By<[by: number, at: number]>;
  balls: { n: number; x: number; z: number; at: number }[];
  news: News[];
  changed: boolean;
  done: boolean;
}

/** from the world to the club: +z is the door, -z the DJ */
export function inClub(at: Spot): Spot {
  const dx = at.x - CLUB.x, dz = at.z - CLUB.z, c = Math.cos(CLUB.a), s = Math.sin(CLUB.a);
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}
export function tileAt({ x, z }: Spot): number {
  const r = Math.hypot(x, z);
  let from = 0;
  for (const [k, [a, b, n]] of CLUB.rings.entries()) {
    if (r >= a && r < b) return from + (Math.floor(((((Math.atan2(x, z) - k * CLUB.turn) % TAU) + TAU) % TAU) / (TAU / n)) % n);
    from += n;
  }
  return -1;
}
export const TILE_AT: Spot[] = CLUB.rings.flatMap(([a, b, n], k) => Array.from({ length: n }, (_, i) => {
  const t = ((i + 0.5) / n) * TAU + k * CLUB.turn, r = n === 1 ? 0 : (a + b) / 2;
  return { x: Math.sin(t) * r, z: Math.cos(t) * r };
}));

const far = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
const mix = <T,>(list: readonly T[]) => list.map((v) => ({ v, at: Math.random() })).sort((a, b) => a.at - b.at).map(({ v }) => v);
const between = (a: number, b: number) => a + Math.random() * (b - a);
const easeTo = (from: number, to: number, round: number, by: number) => Math.max(to, from - by * (round - 1));
const round2 = (v: number) => Math.round(v * 100) / 100;

function phase(p: Play, name: string, ms: number, now: number) { p.phase = name; p.ends = now + ms; p.changed = true; }
const finish = (p: Play) => { p.done = true; };
function out(p: Play, list: number[], why = "out") {
  for (const n of list) {
    const [by, at] = p.hand[n] ?? [0, 0];
    if (why === "fell" && by && p.last - at < 1_900) p.news.push(["by", { n, by }]); // somebody helped a little
    p.live = p.live.filter((k) => k !== n); p.news.push([why, n]);
  }
  if (list.length) p.changed = true;
}
/** one is left (or, alone, nobody) */
const settled = (p: Play) => p.live.length <= (p.alone ? 0 : 1);

type Where = By<Stand | undefined>;
interface Rules {
  begin(p: Play, now: number): void;
  step(p: Play, now: number, at: Where, ms: number): void;
  /** @returns false when it is not the time for that */
  hear?(p: Play, n: number, m: Record<string, unknown>, now: number): boolean;
  /** what everybody may know */
  view(p: Play): object;
  /** what only one may know */
  secret?(p: Play, n: number): object | null;
  gone?(p: Play, n: number, now: number): void;
  /** n pushed `to` */
  push?(p: Play, n: number, to: number, now: number): void;
  /** a finer order among equal scores */
  fine?(p: Play, n: number): number;
}

/* ---------- a jump, a push, a snowball ---------- */
const RUNNING: Partial<Record<ClubId, readonly string[]>> = { fall: ["play"], color: ["run", "call"], paint: ["play"], chairs: ["music", "sit"], crown: ["play"], gift: ["pass"] };
const running = (p: Play) => Boolean(RUNNING[p.id]?.includes(p.phase));
const flying = (p: Play, n: number, now: number) => now < (p.air[n] ?? 0);
const seated = (p: Play, n: number) => p.id === "chairs" && Object.values((p.k.by as By<number>) ?? {}).includes(n);
/** the one nearest to a place who stands on the ground and may be touched */
const reached = (p: Play, spot: Spot, within: number, now: number, but = 0) => p.live
  .filter((k) => k !== but && p.at[k] && !flying(p, k, now) && !seated(p, k) && now >= (p.safe[k] ?? 0) && far(p.at[k]!, spot) < within)
  .sort((a, b) => far(p.at[a]!, spot) - far(p.at[b]!, spot))[0] ?? 0;
function away(from: Spot, to: Spot): Spot {
  const d = far(from, to), turn = Math.random() * TAU;
  return d < 0.05 ? { x: round2(Math.sin(turn)), z: round2(Math.cos(turn)) } : { x: round2((to.x - from.x) / d), z: round2((to.z - from.z) / d) };
}
/** @returns null when it is none of these three */
function move(p: Play, n: number, m: Record<string, unknown>, now: number): boolean | null {
  const what = m.jump ? "jump" : m.push ? "push" : m.snow !== undefined ? "snow" : null, live = p.live.includes(n), here = p.at[n];
  if (!what) return null;
  if (!CLUB_RUN.includes(p.id) || live === (what === "snow") || seated(p, n)) return false;
  const wait = (p.wait[n] ??= {});
  const next = wait[what] ?? 0;
  if (now < next - 800) return false; // a line is not always equally quick; on the whole nobody is quicker than the others
  if (what === "jump") { p.air[n] = now + MOVE.air; p.news.push(["jump", n]); }
  else if (!here || !running(p)) return false;
  else if (what === "push") {
    const to = reached(p, here, MOVE.reach, now, n);
    p.news.push(["push", { n, to, ...(to ? away(here, p.at[to]!) : { x: 0, z: 0 }) }]);
    if (to) { p.safe[to] = now + MOVE.safe; p.hand[to] = [n, now]; RULES[p.id].push?.(p, n, to, now); }
  } else {
    const at = p.live.includes(m.snow as number) && p.at[m.snow as number]; if (!at) return false;
    const ahead = MOVE.fly / 1_000 * 0.85, x = round2(at.x + at.vx * ahead), z = round2(at.z + at.vz * ahead); // to where they run: whoever turns or jumps is not hit
    p.balls.push({ n, x, z, at: now + MOVE.fly }); p.news.push(["snow", { n, to: m.snow, x, z }]);
  }
  wait[what] = Math.max(now, next) + MOVE[what];
  return true;
}
function land(p: Play, now: number) {
  for (const b of p.balls) {
    if (now < b.at || !running(p)) continue;
    const to = reached(p, b, MOVE.near, now); if (!to) continue;
    p.safe[to] = now + MOVE.safe; p.hand[to] = [b.n, now]; p.news.push(["hit", { n: b.n, to, ...away(p.at[b.n] ?? b, p.at[to]!) }]);
  }
  p.balls = p.balls.filter((b) => now < b.at);
}

/* ---------- on the floor of light ---------- */
/** at first a hole grows together again, slower and slower; after this it stays */
const HEALS_MS = 32_000;
interface Fall { gone: By<number>; back: By<number>; off: By<number>; over: By<number>; next: number }
const fall: Rules = {
  begin(p, now) { p.round++; p.live = [...p.in]; p.k = { gone: {}, back: {}, off: {}, over: {}, next: now + HEALS_MS } satisfies Fall; phase(p, "play", 70_000, now); p.began = now; },
  step(p, now, at) {
    const k = p.k as unknown as Fall;
    if (p.phase === "rest") { if (now >= p.ends) { if (p.round < (p.alone ? 1 : 2)) this.begin(p, now); else finish(p); } return; }
    if (now - p.began < 1_300) return; // everybody finds their feet
    const age = now - p.began, wait = Math.max(430, 1_000 - age / 55), whole = Object.keys(k.back).map(Number).filter((t) => now >= k.back[t]);
    const drop = (t: number, ms: number) => { k.gone[t] = now + ms; if (age < HEALS_MS) k.back[t] = now + ms + 2_600 + age / 9; p.news.push(["tile", [t, Math.round(ms)]]); };
    for (const t of whole) { delete k.back[t]; delete k.gone[t]; }
    if (whole.length) p.news.push(["heal", whole]);
    const lost: number[] = [];
    for (const n of p.live) {
      const spot = at[n], t = spot ? tileAt(spot) : -1;
      if (t < 0) { k.off[n] ??= now; if (now - k.off[n] > 1_500) lost.push(n); continue; }
      delete k.off[n];
      if (flying(p, n, now)) { delete k.over[n]; continue; } // over the hole
      if (k.gone[t] === undefined) drop(t, wait);
      if (now < k.gone[t]) { delete k.over[n]; continue; }
      k.over[n] ??= now; if (now - k.over[n] > 330) lost.push(n); // a slow line gets a moment to land
    }
    if (now > k.next) { k.next = now + 650; const left = TILE_AT.map((_, t) => t).filter((t) => k.gone[t] === undefined); if (left.length) drop(pick(left), 900); }
    if (lost.length) {
      for (const n of lost) p.score[n] += p.in.length - p.live.length + (p.alone ? Math.round((now - p.began) / 1000) : 0);
      out(p, lost, "fell");
    }
    if (settled(p)) { for (const n of p.live) p.score[n] += p.in.length; phase(p, "rest", 3_800, now); }
  },
  view: (p) => ({ gone: Object.keys((p.k.gone as object) ?? {}).map(Number) }),
};

interface Color { map: string; call: number }
const COLORS = 5;
function colours(p: Play) {
  const call = Math.floor(Math.random() * COLORS), share = Math.max(0.07, 0.2 - 0.016 * (p.round - 1));
  const map = TILE_AT.map(() => (Math.random() < share ? call : (call + 1 + Math.floor(Math.random() * (COLORS - 1))) % COLORS));
  if (!map.includes(call)) map[1 + Math.floor(Math.random() * (TILES - 1))] = call;
  p.k = { map: map.join(""), call } satisfies Color;
}
const color: Rules = {
  begin(p, now) { p.round++; colours(p); phase(p, "run", between(0.8, 1.25) * easeTo(3_400, 1_700, p.round, 190), now); },
  step(p, now, at) {
    if (now < p.ends) return;
    if (p.phase === "run") return phase(p, "call", easeTo(4_300, 1_500, p.round, 300), now);
    if (p.phase === "call") {
      const k = p.k as unknown as Color;
      if (now < p.ends + 300) return; // the last step is still on its way here
      const lost = p.live.filter((n) => { const t = at[n] ? tileAt(at[n]!) : -1; return t < 0 || +k.map[t] !== k.call; });
      if (p.alone || lost.length < p.live.length) out(p, lost, "fell"); // when nobody made it, nobody is out
      for (const n of p.live) p.score[n] = p.round;
      return phase(p, "drop", 1_900, now);
    }
    if (settled(p) || p.round >= 15) return finish(p);
    this.begin(p, now);
  },
  view: (p) => ({ map: p.k.map, call: p.phase === "run" ? -1 : p.k.call }),
};

interface Paint { own: By<number>; star: number; next: number }
const paint: Rules = {
  begin(p, now) { p.k = { own: {}, star: -1, next: now + 9_000 } satisfies Paint; phase(p, "play", 50_000, now); },
  step(p, now, at) {
    const k = p.k as unknown as Paint, fresh: [number, number][] = [], lay = (t: number, n: number) => { if (k.own[t] !== n) { k.own[t] = n; fresh.push([t, n]); } };
    for (const n of p.live) {
      const t = at[n] && !flying(p, n, now) ? tileAt(at[n]!) : -1; if (t < 0) continue;
      lay(t, n);
      if (t === k.star) { k.star = -1; k.next = now + 7_000; TILE_AT.forEach((s, i) => { if (far(s, TILE_AT[t]) < 1.75) lay(i, n); }); p.news.push(["star", { t: -1, n }]); }
    }
    if (k.star < 0 && now > k.next) { k.star = Math.floor(Math.random() * TILES); p.news.push(["star", { t: k.star }]); }
    if (fresh.length) { for (const n of p.in) p.score[n] = 0; for (const n of Object.values(k.own)) if (n in p.score) p.score[n]++; p.news.push(["paint", fresh]); }
    if (now >= p.ends) finish(p);
  },
  view: (p) => ({ own: p.k.own ?? {}, star: p.k.star ?? -1 }),
};

/** The start line and the DJ's stage, inside the club. */
export const STILL = { from: 6.2, to: -2.7 } as const;
interface Still { pin: By<Spot>; back: By<boolean>; best: By<number>; turn: number }
const still: Rules = {
  begin(p, now) { p.k = { pin: {}, back: {}, best: {}, turn: 0, until: now + 75_000 }; phase(p, "go", 3_200, now); },
  step(p, now, at) {
    const k = p.k as unknown as Still & { until: number };
    for (const n of p.live) {
      const s = at[n]; if (!s) continue;
      if (k.back[n]) { if (s.z > STILL.from - 1.3) { delete k.back[n]; p.news.push(["line", n]); } continue; } // on the way back to the line
      if (p.phase === "look" && (s.q === undefined ? now >= p.began + 380 : s.q === k.turn)) { // on a slow line steps from before arrive late: they do not count
        const pin = (k.pin[n] ??= s);
        if (far(pin, s) > 0.24) { k.back[n] = true; delete k.best[n]; p.news.push(["back", n]); continue; }
      }
      k.best[n] = Math.max(k.best[n] ?? 0, round2((STILL.from - s.z) / (STILL.from - STILL.to)));
      if (s.z <= STILL.to) { p.score[n]++; k.back[n] = true; k.best[n] = 0; p.news.push(["lap", n]); p.changed = true; }
    }
    if (now >= k.until && p.phase !== "look") return finish(p);
    if (now < p.ends) return;
    if (p.phase === "go") return phase(p, "turn", 480, now);
    if (p.phase === "turn") { k.pin = {}; p.began = now; k.turn++; return phase(p, "look", between(1_500, 2_500), now); }
    phase(p, "go", between(0.6, 1.3) * easeTo(3_600, 1_500, k.turn, 220), now);
  },
  view: (p) => ({ back: Object.keys((p.k.back as object) ?? {}).map(Number), look: p.k.turn ?? 0 }),
  fine: (p, n) => (p.k.best as By<number>)?.[n] ?? 0,
};

/* ---------- to the music ---------- */
/** the song of the dance battle: sixteenths at this speed; club.js plays it */
export const BEAT_BPM = 116;
export const BEAT_LANES = 4;
const sixteenth = 60_000 / BEAT_BPM / 4;
/** [sixteenth, lane]: first on the beat, then between the beats, at the end in runs */
export function beatChart(): [number, number][] {
  const notes: [number, number][] = [];
  let lane = 1;
  for (let bar = 2; bar < 22; bar++) {
    const slots = bar < 7 ? [0, 4, 8, 12] : bar < 13 ? [0, 4, 6, 8, 12] : bar < 18 ? [0, 3, 6, 8, 12, 14] : [0, 2, 4, 6, 8, 10, 12, 14];
    for (const s of slots) { if (bar >= 7 && s % 4 && Math.random() < 0.25) continue; lane = (lane + 1 + Math.floor(Math.random() * (BEAT_LANES - 1))) % BEAT_LANES; notes.push([bar * 16 + s, lane]); }
  }
  return notes;
}
interface Beat { notes: [number, number][]; at: By<number>; run: By<number>; told: number }
const beat: Rules = {
  begin(p, now) { const notes = beatChart(); p.k = { notes, at: {}, run: {}, told: now } satisfies Beat; p.began = now; phase(p, "play", (notes.at(-1)![0] + 12) * sixteenth + 1_500, now); },
  step(p, now) {
    const k = p.k as unknown as Beat;
    if (now >= p.ends) return finish(p);
    if (now - k.told > 700) { k.told = now; p.news.push(["score", { ...p.score, run: { ...k.run } }]); }
  },
  hear(p, n, m, now) {
    const k = p.k as unknown as Beat, i = m.hit as number, q = m.q as number;
    if (!Number.isInteger(i) || i <= (k.at[n] ?? -1) || !k.notes[i] || ![1, 2, 3].includes(q)) return false;
    if (Math.abs(now - p.began - k.notes[i][0] * sixteenth) > 2_500) return false; // nobody is ahead of the music, a slow line may be behind it
    k.run[n] = i === (k.at[n] ?? -1) + 1 ? (k.run[n] ?? 0) + 1 : 1;
    k.at[n] = i;
    p.score[n] += q * 10 + Math.min(20, k.run[n]);
    return true;
  },
  view: (p) => ({ notes: p.k.notes ?? [], bpm: BEAT_BPM }),
};

export const MOVES = 4;
interface Repeat { seq: number[]; pos: By<number>; bad: By<boolean> }
const repeat: Rules = {
  begin(p, now) {
    p.round++; const old = (p.k as unknown as Repeat).seq ?? [], seq = [...old];
    while (seq.length < p.round + 2) seq.push(Math.floor(Math.random() * MOVES));
    p.k = { seq, pos: {}, bad: {} } satisfies Repeat; phase(p, "show", seq.length * easeTo(720, 430, p.round, 35) + 900, now);
  },
  step(p, now) {
    const k = p.k as unknown as Repeat, ready = p.live.every((n) => k.bad[n] || k.pos[n] === k.seq.length);
    if (p.phase === "do" && (ready || now >= p.ends + 250)) {
      const lost = p.live.filter((n) => k.pos[n] !== k.seq.length || k.bad[n]);
      for (const n of p.live) if (!lost.includes(n)) p.score[n] = p.round;
      out(p, lost); return phase(p, "told", 2_000, now);
    }
    if (now < p.ends) return;
    if (p.phase === "show") return phase(p, "do", k.seq.length * easeTo(1_000, 640, p.round, 40) + 2_200, now);
    if (p.phase === "told") { if (settled(p) || p.round >= 14) return finish(p); this.begin(p, now); }
  },
  hear(p, n, m) {
    const k = p.k as unknown as Repeat, i = m.move as number, at = k.pos[n] ?? 0;
    if (p.phase !== "do" || !p.live.includes(n) || k.bad[n] || at >= k.seq.length || !Number.isInteger(i) || i < 0 || i >= MOVES) return false;
    const right = k.seq[at] === i; if (right) k.pos[n] = at + 1; else k.bad[n] = true;
    p.news.push(["move", { n, i, right, all: right && at + 1 === k.seq.length }]);
    return true;
  },
  view: (p) => ({ ...(p.phase === "do" ? { of: (p.k.seq as number[]).length } : { seq: p.k.seq ?? [] }) }), // while they dance it, nobody may look it up
};

/* ---------- take it from the others ---------- */
interface Chairs { list: Spot[]; by: By<number>; again: number }
const chairs: Rules = {
  begin(p, now) {
    p.round++; const count = Math.max(1, p.live.length - 1), turn = Math.random() * TAU, r = count === 1 ? 0 : 0.75 + count * 0.16;
    p.k = { list: Array.from({ length: count }, (_, i) => { const a = turn + (i / count) * TAU; return { x: round2(Math.sin(a) * r), z: round2(Math.cos(a) * r) }; }), by: {}, again: (p.k.again as number) ?? 0 };
    phase(p, "music", between(3_200, 7_500) * easeTo(1, 0.65, p.round, 0.1), now);
  },
  step(p, now, at) {
    const k = p.k as unknown as Chairs;
    if (p.phase === "sit") {
      const sat = new Set(Object.values(k.by));
      const near = p.live.filter((n) => !sat.has(n) && at[n] && !flying(p, n, now)).flatMap((n) => k.list.map((c, i) => ({ n, i, d: far(c, at[n]!) }))).filter(({ i, d }) => d < 0.72 && k.by[i] === undefined).sort((a, b) => a.d - b.d);
      for (const { n, i } of near) if (k.by[i] === undefined && !sat.has(n)) { k.by[i] = n; sat.add(n); p.news.push(["sat", { n, i }]); p.changed = true; }
      if (sat.size < k.list.length && now < p.ends) return;
      const lost = p.live.filter((n) => !sat.has(n));
      if (sat.size || k.again) { out(p, lost); k.again = 0; } else k.again = 1; // nobody moved: once more, and then it counts
      for (const n of p.live) p.score[n] = p.round;
      return phase(p, "told", 2_300, now);
    }
    if (now < p.ends) return;
    if (p.phase === "music") return phase(p, "sit", 6_000, now);
    if (settled(p)) return finish(p);
    this.begin(p, now);
  },
  view: (p) => ({ chairs: p.k.list ?? [], by: p.k.by ?? {} }),
};

interface Crown { by: number; at: Spot; since: number; told: number; sum: By<number> }
const TOUCH = 0.95;
const CROWN_MS = 1_500;
const crown: Rules = {
  begin(p, now) { p.k = { by: 0, at: { x: 0, z: 0 }, since: 0, told: now, sum: {} } satisfies Crown; phase(p, "play", 60_000, now); },
  step(p, now, at, ms) {
    const k = p.k as unknown as Crown, own = k.by && at[k.by], take = (n: number) => { k.by = n; k.since = now; p.news.push(["crown", n]); p.changed = true; };
    if (own) {
      k.at = own;
      k.sum[k.by] = (k.sum[k.by] ?? 0) + ms * (p.ends - now < 15_000 ? 2 : 1); // the end counts double
      p.score[k.by] = Math.round(k.sum[k.by] / 100) / 10;
    }
    if (!own || (now - k.since > CROWN_MS && !flying(p, k.by, now))) { // whoever jumps cannot be reached
      const next = p.live.filter((n) => n !== k.by && at[n] && far(at[n]!, k.at) < TOUCH).sort((a, b) => far(at[a]!, k.at) - far(at[b]!, k.at))[0];
      if (next) take(next);
    }
    if (now - k.told > 600) { k.told = now; p.news.push(["score", { ...p.score }]); }
    if (now >= p.ends) finish(p);
  },
  view: (p) => ({ by: p.k.by ?? 0, at: p.k.at ?? { x: 0, z: 0 } }),
  push(p, n, to, now) { const k = p.k as unknown as Crown; if (k.by === to && now - k.since > CROWN_MS) { k.by = n; k.since = now; p.news.push(["crown", n]); p.changed = true; } },
  gone(p, n) { const k = p.k as unknown as Crown; if (k.by === n) { k.by = 0; p.news.push(["crown", 0]); } },
};

interface Gift { by: number; since: number; from: number; bursts: number; heat: number }
const gift: Rules = {
  begin(p, now) {
    p.round++; p.k = { by: pick(p.live), since: now + 900, from: now, bursts: now + between(9_000, 17_000) * easeTo(1, 0.55, p.round, 0.15), heat: 0 } satisfies Gift;
    phase(p, "pass", 20_000, now);
  },
  step(p, now, at) {
    const k = p.k as unknown as Gift;
    if (p.phase === "boom") { if (now < p.ends) return; if (settled(p)) return finish(p); return this.begin(p, now); }
    if (now >= k.bursts) { const n = k.by; out(p, [n], "boom"); for (const o of p.live) p.score[o] = p.round; return phase(p, "boom", 2_800, now); }
    const heat = Math.min(3, Math.floor(((now - k.from) / (k.bursts - k.from)) * 4)); // it ticks faster, but nobody knows when
    if (heat !== k.heat) { k.heat = heat; p.news.push(["heat", heat]); }
    const mine = at[k.by]; if (!mine || now - k.since < 800) return;
    const next = p.live.filter((n) => n !== k.by && at[n] && !flying(p, n, now) && far(at[n]!, mine) < TOUCH).sort((a, b) => far(at[a]!, mine) - far(at[b]!, mine))[0];
    if (next) { k.by = next; k.since = now; p.news.push(["give", next]); p.changed = true; }
  },
  view: (p) => ({ by: p.k.by ?? 0, heat: p.k.heat ?? 0 }), // when it bursts is told to nobody
  push(p, n, to, now) { const k = p.k as unknown as Gift; if (k.by === n && now - k.since >= 800) { k.by = to; k.since = now; p.news.push(["give", to]); p.changed = true; } }, // into their hands, and away
  gone(p, n, now) { const k = p.k as unknown as Gift; if (k.by === n && p.live.length) { k.by = pick(p.live); k.since = now; p.news.push(["give", k.by]); } },
};

/* ---------- at the bar and the tables ---------- */
/** what stands behind the bar, all without alcohol: milk, orange, blueberry, strawberry, mint, ice. club.js has their names and colours. */
export const POURS = 6;
const DRINKS = 10;
interface Bar { orders: { name: number; seq: number[] }[]; at: By<[order: number, pour: number]> }
const bar: Rules = {
  begin(p, now) {
    const names = [...mix(Array.from({ length: DRINKS }, (_, i) => i)), ...mix(Array.from({ length: DRINKS }, (_, i) => i)), ...mix(Array.from({ length: DRINKS }, (_, i) => i))];
    const orders = names.map((name, i) => { const seq: number[] = []; while (seq.length < Math.min(6, 3 + Math.floor(i / 3))) { const v = Math.floor(Math.random() * POURS); if (v !== seq.at(-1)) seq.push(v); } return { name, seq }; });
    p.k = { orders, at: {} } satisfies Bar; phase(p, "play", 55_000, now);
  },
  step(p, now) { if (now >= p.ends) finish(p); },
  hear(p, n, m) {
    const k = p.k as unknown as Bar, i = m.pour as number, [o, at] = k.at[n] ?? [0, 0], seq = k.orders[o]?.seq;
    if (!seq || !Number.isInteger(i) || i < 0 || i >= POURS) return false;
    const right = seq[at] === i, full = right && at + 1 === seq.length;
    k.at[n] = full ? [o + 1, 0] : [o, right ? at + 1 : 0]; // a wrong one goes down the sink
    if (full) p.score[n]++;
    p.news.push(["pour", { n, at: k.at[n], right, full, score: p.score[n] }]);
    return true;
  },
  view: (p) => ({ orders: p.k.orders ?? [], at: p.k.at ?? {} }),
  fine: (p, n) => { const at = (p.k as unknown as Bar).at?.[n]; return at ? at[1] / 10 : 0; },
};

interface Draw { order: number[]; by: number; word: string; list: string[]; ink: { c: number; p: number[] }[]; size: number; tries: By<string[]>; right: number[] }
const INK_LIMIT = 6_000;
const draw: Rules = {
  begin(p, now) {
    const order = (p.k.order as number[] | undefined) ?? mix(p.in), by = order.find((n) => p.live.includes(n));
    if (!by) return finish(p);
    p.round++; const used = (p.k.used as string[]) ?? [], word = pick(DRAW_WORDS.filter((w) => !used.includes(w))), list = mix([word, ...mix(DRAW_WORDS.filter((w) => w !== word)).slice(0, 3)]);
    p.k = { order: order.slice(order.indexOf(by) + 1), by, word, list, ink: [], size: 0, tries: {}, right: [], used: [...used, word] };
    phase(p, "draw", 28_000, now);
  },
  step(p, now) {
    const k = p.k as unknown as Draw, others = p.live.filter((n) => n !== k.by);
    if (p.phase === "draw" && (now >= p.ends || !p.live.includes(k.by) || others.every((n) => k.right.includes(n) || (k.tries[n]?.length ?? 0) >= 2))) return phase(p, "told", 4_200, now);
    if (p.phase === "told" && now >= p.ends) this.begin(p, now);
  },
  hear(p, n, m) {
    const k = p.k as unknown as Draw;
    if (p.phase !== "draw") return false;
    if (n === k.by) {
      if (m.wipe) { k.ink = []; k.size = 0; p.news.push(["wipe", n]); return true; }
      const line = m.ink, c = m.c as number;
      if (!Array.isArray(line) || line.length < 2 || line.length > 240 || line.length % 2 || !line.every((v) => Number.isInteger(v) && v >= 0 && v <= 1000) || !Number.isInteger(c) || c < 0 || c > 6 || k.size + line.length > INK_LIMIT) return false;
      k.size += line.length; k.ink.push({ c, p: line }); p.news.push(["ink", { c, p: line }]);
      return true;
    }
    const g = m.guess as string, tries = (k.tries[n] ??= []);
    if (!k.list.includes(g) || k.right.includes(n) || tries.length >= 2 || tries.includes(g) || !p.live.includes(n)) return false;
    tries.push(g);
    if (g === k.word) { p.score[n] += tries.length > 1 ? 1 : Math.max(1, 3 - k.right.length); p.score[k.by] = (p.score[k.by] ?? 0) + 1; k.right.push(n); }
    p.news.push(["guess", { n, right: g === k.word }]); p.changed = true;
    return true;
  },
  view: (p) => { const k = p.k as unknown as Draw; return { by: k.by, list: k.list ?? [], ink: k.ink ?? [], right: k.right ?? [], tried: Object.fromEntries(Object.entries(k.tries ?? {}).map(([n, t]) => [n, t.length])), of: p.round + (k.order ?? []).filter((n) => p.live.includes(n)).length, word: p.phase === "told" ? k.word : "" }; },
  secret: (p, n) => { const k = p.k as unknown as Draw; return k.by === n ? { word: k.word } : k.tries?.[n] ? { tries: k.tries[n] } : null; },
};

interface Told { facts: string[]; lie: number }
interface Lie { told: By<Told>; order: number[]; by: number; facts: string[]; lie: number; votes: By<number> }
const FACT_LENGTH = 70;
const lie: Rules = {
  begin(p, now) { p.k = { told: {}, order: [], by: 0, facts: [], lie: -1, votes: {} } satisfies Lie; phase(p, "write", 80_000, now); },
  step(p, now) {
    const k = p.k as unknown as Lie, next = () => {
      const by = k.order.find((n) => p.live.includes(n)); if (!by) return finish(p);
      k.order = k.order.slice(k.order.indexOf(by) + 1); p.round++;
      const { facts, lie: wrong } = k.told[by], way = mix([0, 1, 2]);
      k.by = by; k.facts = way.map((i) => facts[i]); k.lie = way.indexOf(wrong); k.votes = {}; phase(p, "vote", 18_000, now);
    };
    if (p.phase === "write") { if (now >= p.ends || p.live.every((n) => k.told[n])) { k.order = mix(p.live.filter((n) => k.told[n])); next(); } return; }
    if (p.phase === "vote" && (now >= p.ends || !p.live.includes(k.by) || p.live.every((n) => n === k.by || k.votes[n] !== undefined))) {
      for (const [n, v] of Object.entries(k.votes)) if (v === k.lie) p.score[+n] += 2; else p.score[k.by] = (p.score[k.by] ?? 0) + 1;
      return phase(p, "told", 6_500, now);
    }
    if (p.phase === "told" && now >= p.ends) next();
  },
  hear(p, n, m) {
    const k = p.k as unknown as Lie;
    if (p.phase === "write") {
      const facts = Array.isArray(m.facts) && m.facts.length === 3 ? m.facts.map((f) => oneLine(f, FACT_LENGTH)) : [];
      if (facts.length !== 3 || facts.some((f) => !f) || ![0, 1, 2].includes(m.lie as number)) return false;
      k.told[n] = { facts, lie: m.lie as number }; p.changed = true; return true;
    }
    if (p.phase !== "vote" || n === k.by || ![0, 1, 2].includes(m.vote as number) || !p.live.includes(n)) return false;
    k.votes[n] = m.vote as number; p.changed = true; return true;
  },
  view: (p) => { const k = p.k as unknown as Lie, shown = p.phase === "told"; return { by: k.by, facts: k.facts ?? [], wrote: Object.keys(k.told ?? {}).map(Number), voted: Object.keys(k.votes ?? {}).map(Number), lie: shown ? k.lie : -1, votes: shown ? k.votes : {}, of: p.round + (k.order ?? []).filter((n) => p.live.includes(n)).length }; },
  secret: (p, n) => { const v = (p.k as unknown as Lie).votes?.[n]; return p.phase === "vote" && v !== undefined ? { vote: v } : null; },
};

const RULES: Record<ClubId, Rules> = { fall, color, paint, still, beat, repeat, chairs, crown, gift, bar, draw, lie };

/** One line of ordinary writing: no control or direction characters, no walls of spaces. */
export const oneLine = (v: unknown, limit: number) => (typeof v === "string" ? [...v.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").replace(/\s+/g, " ").trim()].slice(0, limit).join("").trim() : "");

/* ---------- what the room calls ---------- */
export const newPlay = (id: ClubId, people: number[]): Play => ({ id, in: [...people], live: [...people], alone: people.length < 2, score: Object.fromEntries(people.map((n) => [n, 0])), round: 0, phase: "ready", ends: 0, began: 0, last: 0, k: {}, at: {}, air: {}, safe: {}, wait: {}, hand: {}, balls: [], news: [], changed: false, done: false });
export function clubBegin(p: Play, now: number) { p.last = now; RULES[p.id].begin(p, now); }
/** `h` is where somebody looks, `s` how fast they go there */
const stand = (s: Place): Stand => ({ ...inClub(s), q: s.q, vx: Math.sin((s.h ?? 0) - CLUB.a) * (s.s ?? 0), vz: Math.cos((s.h ?? 0) - CLUB.a) * (s.s ?? 0) });
export function clubStep(p: Play, now: number, at: By<Place | null>) {
  if (p.done) return;
  const ms = Math.min(1_000, Math.max(0, now - p.last)); p.last = now;
  p.at = Object.fromEntries(Object.entries(at).map(([n, s]) => [n, s ? stand(s) : undefined]));
  if (p.balls.length) land(p, now);
  RULES[p.id].step(p, now, p.at, ms);
}
export const clubHear = (p: Play, n: number, m: Record<string, unknown>, now: number) => !p.done && p.phase !== "ready" && p.in.includes(n) && (move(p, n, m, now) ?? RULES[p.id].hear?.(p, n, m, now) ?? false);
export const clubView = (p: Play, now: number) => ({ phase: p.phase, left: Math.max(0, p.ends - now), round: p.round, live: p.live, score: p.score, ...(p.phase === "ready" ? {} : RULES[p.id].view(p)) });
export const clubSecret = (p: Play, n: number) => (p.phase === "ready" ? null : RULES[p.id].secret?.(p, n) ?? null);
export function clubJoin(p: Play, n: number) { if (p.in.includes(n)) return; p.in.push(n); p.live.push(n); p.alone = false; p.score[n] ??= 0; p.changed = true; }
export function clubLeave(p: Play, n: number, now: number) {
  p.in = p.in.filter((k) => k !== n); p.live = p.live.filter((k) => k !== n);
  if (p.phase !== "ready") RULES[p.id].gone?.(p, n, now);
  p.changed = true;
}
/** Everybody in order, equals together. Whoever outlived the others in the last round is before those with the same score. */
export function clubPlaces(p: Play): number[][] {
  const fine = (n: number) => (p.score[n] ?? 0) * 1_000 + (RULES[p.id].fine?.(p, n) ?? 0) * 100 + (CLUB_OUT.includes(p.id) && p.id !== "fall" && p.live.includes(n) ? 1 : 0);
  return places(p.in, fine);
}
export function places(people: number[], value: (n: number) => number): number[][] {
  const by = new Map<number, number[]>();
  for (const n of people) { const v = value(n); by.set(v, [...(by.get(v) ?? []), n]); }
  return [...by.entries()].sort((a, b) => b[0] - a[0]).map(([, list]) => list);
}
/** 5-3-2-1-1, and equals get the same. Whoever did nothing at all gets nothing. */
export const PLACE_POINTS = [5, 3, 2, 1, 1];
export function gains(order: number[][], worth: (n: number) => boolean): By<number> {
  const got: By<number> = {}; let at = 0;
  for (const list of order) { for (const n of list) if (worth(n)) got[n] = PLACE_POINTS[Math.min(at, 4)]; at += list.length; }
  return got;
}

/** five different games for one evening's cup: never two of the slow ones, which take a turn for everybody */
export function cupList(extra: readonly string[]): string[] {
  const slow = pick(["draw", "lie"]);
  return mix([...mix([...CLUB_IDS.filter((id) => id !== "draw" && id !== "lie"), ...extra]).slice(0, 4), slow]);
}

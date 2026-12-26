// The twelve games of the friends' club, played by made-up friends on a made-up clock: every game ends, somebody wins,
// and nothing that should be a surprise is told too early.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { appModule } from "./helpers/app-modules.mjs";

const C = await appModule("src/lib/club-games.ts");
const { CLUB, TILES, TILE_AT, STILL } = C;
/** from the club back to the world */
const world = ({ x, z }) => { const c = Math.cos(CLUB.a), s = Math.sin(CLUB.a); return { x: CLUB.x + x * c + z * s, z: CLUB.z - x * s + z * c, h: 0, s: 0 }; };
const go = (from, to, step) => { const d = Math.hypot(to.x - from.x, to.z - from.z); return d <= step ? { ...to } : { x: from.x + (to.x - from.x) / d * step, z: from.z + (to.z - from.z) / d * step }; };

/** @param mind (play, n, spot, now) => where to go; runs until the game is over */
function run(id, people, mind, { hear, limit = 300_000, speed = 3.2 } = {}) {
  const p = C.newPlay(id, people), at = Object.fromEntries(people.map((n, i) => [n, { x: Math.sin(i * 1.3) * 3, z: Math.cos(i * 1.3) * 3 }])), news = []; let now = 1_000_000;
  const t0 = now; C.clubBegin(p, now);
  while (!p.done && now - t0 < limit) {
    now += 110;
    for (const n of people) { const to = mind?.(p, n, at[n], now); if (to) at[n] = go(at[n], to, speed * 0.11); }
    hear?.(p, now, news);
    C.clubStep(p, now, Object.fromEntries(people.map(n => [n, world(at[n])])));
    news.push(...p.news.map(([k, d]) => ({ k, d, now, phase: p.phase }))); p.news = [];
  }
  assert.ok(p.done, `${id} ends by itself`);
  return { p, news, ms: now - t0, places: C.clubPlaces(p) };
}

test("the floor: every tile is found where it is drawn, and beside the floor there is none", () => {
  assert.equal(TILES, 69); assert.equal(TILE_AT.length, TILES);
  TILE_AT.forEach((s, i) => assert.equal(C.tileAt(s), i));
  assert.equal(C.tileAt({ x: 0, z: 5 }), -1);
  const p = C.inClub(world({ x: 1.5, z: -2 })); assert.ok(Math.hypot(p.x - 1.5, p.z + 2) < 1e-9);
});

test("the floor falls: whoever stands still goes first, whoever runs outlives them", () => {
  const { p, news, places, ms } = run("fall", [1, 2, 3], (p, n, s, now) => {
    if (n === 1) return null;
    const gone = new Set(Object.keys(p.k.gone ?? {}).map(Number)), free = TILE_AT.map((t, i) => ({ ...t, i, d: Math.hypot(t.x - s.x, t.z - s.z) })).filter(t => !gone.has(t.i)).sort((a, b) => a.d - b.d);
    return n === 2 ? free[0] : free.find(t => t.d > .5) ?? free[0];
  });
  assert.equal(p.round, 2); assert.ok(ms < 170_000, String(ms));
  assert.equal(news.filter(x => x.k === "fell")[0].d, 1);
  assert.ok(!places[0].includes(1));
});

test("find your colour: the named colour is secret until it is called, and those beside it are out", () => {
  let early = 0;
  const { p, places } = run("color", [1, 2, 3, 4], (p, n, s) => {
    if (p.phase === "run") { if (C.clubView(p, 0).call !== -1) early++; return null; }
    if (n === 4 && p.round > 1) return null; // this one sleeps
    const best = TILE_AT.map((t, i) => ({ ...t, i, d: Math.hypot(t.x - s.x, t.z - s.z) })).filter(t => +p.k.map[t.i] === p.k.call).sort((a, b) => a.d - b.d)[n === 1 ? 0 : 1] ?? null;
    return best;
  });
  assert.equal(early, 0); assert.ok(places[0].length >= 1); assert.ok(p.score[4] <= Math.max(...Object.values(p.score)));
});

test("paint: every tile counts once, a star paints around it", () => {
  const { p, news, ms } = run("paint", [1, 2], (p, n, s, now) => p.k.star >= 0 && n === 1 ? TILE_AT[p.k.star] : TILE_AT[Math.floor(now / 900 * n) % TILES]);
  assert.ok(ms >= 50_000 && ms < 51_000); assert.ok(p.score[1] + p.score[2] <= TILES); assert.ok(p.score[1] + p.score[2] > 20);
  assert.ok(news.some(x => x.k === "star" && x.d.t === -1), "a star was taken");
});

test("do not move: whoever walks while the DJ looks goes back, whoever stops gets there", () => {
  const { p, news } = run("still", [1, 2], (p, n, s) => p.k.back?.[n] ? { x: n, z: STILL.from } : n === 2 && p.phase !== "go" ? null : { x: n, z: STILL.to - .2 }, { speed: 1.5 });
  assert.ok(news.some(x => x.k === "back" && x.d === 1)); assert.ok(!news.some(x => x.k === "back" && x.d === 2)); assert.ok(p.score[2] > p.score[1], JSON.stringify(p.score));
});

test("the dance battle: a note counts once and only in its time", () => {
  let cheat = 0;
  const { p, places } = run("beat", [1, 2], null, { hear(p, now) {
    const k = p.k, T = i => p.began + k.notes[i]?.[0] * 60_000 / C.BEAT_BPM / 4;
    if (C.clubHear(p, 1, { hit: k.notes.length - 1, q: 3 }, p.began + 1000)) cheat++;
    for (const n of [1, 2]) { const i = (k.at[n] ?? -1) + 1; if (k.notes[i] && now >= T(i)) { assert.ok(C.clubHear(p, n, { hit: i, q: n === 1 ? 3 : 1 }, now)); assert.equal(C.clubHear(p, n, { hit: i, q: 3 }, now), false); } }
  } });
  assert.equal(cheat, 0); assert.deepEqual(places, [[1], [2]]); assert.ok(p.score[1] > 1000);
});

test("repeat the dance: one wrong move and you watch; the moves are not told while they are danced", () => {
  const { places } = run("repeat", [1, 2], null, { hear(p, now) {
    if (p.phase !== "do") return; assert.equal(C.clubView(p, now).seq, undefined);
    for (const n of [1, 2]) { const at = p.k.pos[n] ?? 0; if (at < p.k.seq.length) C.clubHear(p, n, { move: n === 2 && p.round === 3 ? (p.k.seq[at] + 1) % 4 : p.k.seq[at] }, now); }
  } });
  assert.deepEqual(places, [[1], [2]]);
});

test("the chairs: one fewer than friends, one friend on each, somebody is left standing every time", () => {
  const { p, news, places } = run("chairs", [1, 2, 3, 4, 5], (p, n, s, now) => {
    const a = now / 900 + n, wait = { x: Math.sin(a) * 3, z: Math.cos(a) * 3 };
    if (p.phase !== "sit" || Object.values(p.k.by).includes(n)) return p.phase === "music" ? wait : null;
    return p.k.list.map((c, i) => ({ ...c, i, d: Math.hypot(c.x - s.x, c.z - s.z) })).filter(c => p.k.by[c.i] === undefined).sort((a, b) => a.d - b.d)[0];
  });
  assert.equal(news.filter(x => x.k === "out").length, 4); assert.equal(p.live.length, 1); assert.deepEqual(places[0], p.live); assert.equal(p.round, 4);
});

test("the crown: it is taken by a touch, and only after a moment", () => {
  const { p, news, ms } = run("crown", [1, 2, 3], (p, n, s, now) => p.k.by === n ? { x: Math.sin(now / 1300) * 5, z: Math.cos(now / 1300) * 5 } : p.k.at, { speed: 3.5 });
  const took = news.filter(x => x.k === "crown"); assert.ok(took.length > 2); for (let i = 1; i < took.length; i++) assert.ok(took[i].now - took[i - 1].now > 1_400);
  const sum = Object.values(p.score).reduce((a, b) => a + b); assert.ok(sum > 60 && sum < 76, String(sum)); assert.ok(ms < 61_000);
});

test("the hot gift: it bursts in somebody's hands, and nobody hears when", () => {
  const { p, news, places } = run("gift", [1, 2, 3], (p, n, s, now) => p.k.by === n ? null : { x: Math.sin(n + now / 2000) * 2, z: Math.cos(n + now / 2000) * 2 }, { hear(p, now) { assert.ok(!JSON.stringify(C.clubView(p, now)).includes("bursts")); } });
  assert.equal(news.filter(x => x.k === "boom").length, 2); assert.equal(p.live.length, 1); assert.deepEqual(places[0], p.live);
});

test("the bar: the right pours in the right order, a wrong one starts the glass again", () => {
  const p = C.newPlay("bar", [1, 2]); C.clubBegin(p, 1000); const [first] = p.k.orders;
  assert.ok(C.clubHear(p, 1, { pour: first.seq[0] }, 1100)); C.clubHear(p, 1, { pour: (first.seq[1] + 1) % 6 }, 1200); assert.deepEqual(p.k.at[1], [0, 0]);
  for (const v of first.seq) C.clubHear(p, 1, { pour: v }, 1300); assert.equal(p.score[1], 1); assert.deepEqual(p.k.at[1], [1, 0]);
  assert.equal(C.clubHear(p, 1, { pour: 9 }, 1400), false); C.clubStep(p, 57_000, {}); assert.ok(p.done); assert.deepEqual(C.clubPlaces(p), [[1], [2]]);
});

test("draw and guess: only the one who draws knows the word, everybody has a turn", () => {
  const drew = new Set();
  const { p } = run("draw", [1, 2, 3], null, { hear(p, now) {
    if (p.phase !== "draw") return; const k = p.k; drew.add(k.by);
    assert.equal(C.clubView(p, now).word, ""); assert.equal(C.clubSecret(p, k.by).word, k.word); for (const n of p.in) if (n !== k.by) assert.ok(!C.clubSecret(p, n)?.word);
    assert.ok(C.clubHear(p, k.by, { ink: [1, 2, 3, 4], c: 0 }, now)); assert.equal(C.clubHear(p, k.by, { ink: [1, 2, 3], c: 0 }, now), false); assert.equal(C.clubHear(p, k.by, { guess: k.word }, now), false);
    if (now - p.last > 0) for (const n of p.in) if (n !== k.by && !k.right.includes(n)) C.clubHear(p, n, { guess: n === 3 && !k.tries[n]?.length ? k.list.find(w => w !== k.word) : k.word }, now);
  } });
  assert.deepEqual([...drew].sort(), [1, 2, 3]); assert.ok(Object.values(p.score).every(v => v > 0));
});

test("two truths and a lie: the lie is told only after the vote, and the words are cleaned", () => {
  let secret = 0;
  const { p } = run("lie", [1, 2, 3], null, { hear(p, now) {
    if (p.phase === "write") { for (const n of [1, 2]) if (!p.k.told[n]) assert.ok(C.clubHear(p, n, { facts: ["Би\u202e  нисдэг", "Үнэн", "Бас үнэн"], lie: 0 }, now)); assert.equal(C.clubHear(p, 3, { facts: ["", "а", "б"], lie: 0 }, now), false); return; }
    if (p.phase === "vote") { const v = C.clubView(p, now); if (v.lie !== -1) secret++; assert.ok(v.facts.includes("Би нисдэг")); for (const n of p.in) if (n !== p.k.by) C.clubHear(p, n, { vote: n === 3 ? p.k.lie : (p.k.lie + 1) % 3 }, now); }
  } });
  assert.equal(secret, 0); assert.equal(p.round, 2); assert.equal(p.score[3], 4); assert.equal(p.score[1], 1);
});

/** a game in the middle of it, with everybody exactly where the test wants them */
function scene(id, spots) {
  const people = Object.keys(spots).map(Number), p = C.newPlay(id, people), o = { p, now: 1_000_000, spots, news: [], run: {} };
  o.step = (ms = 110) => { for (let t = 0; t < ms; t += 110) { o.now += 110; C.clubStep(p, o.now, Object.fromEntries(people.map(n => [n, { ...world(spots[n]), ...o.run[n] }]))); o.news.push(...p.news); p.news = []; } return o; };
  o.hear = (n, m) => { const r = C.clubHear(p, n, m, o.now); o.news.push(...p.news); p.news = []; return r; };
  o.last = k => o.news.filter(([q]) => q === k).at(-1)?.[1];
  C.clubBegin(p, o.now); o.news = []; p.news = []; return o;
}

test("a jump carries over a hole; whoever stands above it falls, and who pushed them there is told", () => {
  const o = scene("fall", { 1: TILE_AT[40], 2: TILE_AT[50], 3: TILE_AT[60] }); o.step(1_500);
  const hole = t => { o.p.k.gone[t] = o.now - 500; delete o.p.k.back[t]; }, firm = t => { o.p.k.gone[t] = o.now + 60_000; delete o.p.k.back[t]; };
  firm(50); firm(60); hole(40); assert.ok(o.hear(1, { jump: 1 })); assert.equal(o.last("jump"), 1); o.step(550); assert.ok(o.p.live.includes(1), "in the air");
  o.spots[1] = TILE_AT[41]; firm(41); o.step(550); assert.ok(o.p.live.includes(1), "on the other side");
  hole(50); o.step(220); assert.ok(o.p.live.includes(2), "a slow line gets a moment"); o.step(440); assert.ok(!o.p.live.includes(2)); assert.equal(o.last("by"), undefined);
  o.spots[3] = { x: TILE_AT[41].x + .9, z: TILE_AT[41].z }; firm(C.tileAt(o.spots[3])); o.step(); assert.ok(o.hear(1, { push: 1 })); assert.equal(o.last("push").to, 3);
  hole(C.tileAt(o.spots[3])); o.step(550); assert.deepEqual(o.last("by"), { n: 3, by: 1 }); assert.equal(o.last("fell"), 3);
});

test("in the beginning a hole in the floor grows together again, later it stays", () => {
  const { news } = run("fall", [1, 2], (p, n, s, now) => { const a = now / 1100 + n * 3; return { x: Math.sin(a) * 3.6, z: Math.cos(a) * 3.6 }; }), healed = news.filter(x => x.k === "heal");
  assert.ok(healed.length > 3); const begun = news[0].now; for (const h of healed) assert.ok(h.d.every(t => news.some(x => x.k === "tile" && x.d[0] === t && x.now < h.now)));
  assert.ok(begun > 0);
});

test("a push reaches the nearest one, away from the one who pushes, and leaves them alone for a while", () => {
  const o = scene("paint", { 1: { x: 0, z: 0 }, 2: { x: 1, z: 0 }, 3: { x: 0, z: 1.3 }, 4: { x: -3, z: 0 } }); o.step();
  assert.ok(o.hear(1, { push: 1 })); assert.deepEqual(o.last("push"), { n: 1, to: 2, x: 1, z: 0 });
  assert.equal(o.hear(1, { push: 1 }), false, "too soon"); assert.ok(o.hear(3, { push: 1 })); assert.equal(o.last("push").to, 1);
  o.step(1_320); assert.ok(o.hear(1, { push: 1 })); assert.equal(o.last("push").to, 3, "the second was pushed a moment ago"); assert.ok(o.hear(4, { push: 1 })); assert.equal(o.last("push").to, 0, "nobody near");
  { const q = scene("paint", { 1: { x: 0, z: 0 }, 2: { x: 4, z: 0 } }); let k = 0; for (let i = 0; i < 90; i++) { q.step(); if (q.hear(1, { push: 1 })) k++; } assert.ok(k >= 7 && k <= 8, `${k} pushes in ten seconds, however often one asks`); }
  o.step(1_980); o.hear(2, { jump: 1 }); o.hear(3, { jump: 1 }); assert.ok(o.hear(1, { push: 1 })); assert.equal(o.last("push").to, 0, "whoever jumps cannot be pushed");
});

test("a push takes the crown, and gives the gift", () => {
  const o = scene("crown", { 1: { x: 0, z: 0 }, 2: { x: 1.3, z: 0 }, 3: { x: -4, z: 0 } }); o.step(330); const has = o.p.k.by; assert.equal(has, 1); // it lies in the middle
  assert.ok(o.hear(2, { push: 1 })); assert.equal(o.p.k.by, 1, "not in the first moment"); o.step(1_870); o.p.safe = {}; assert.ok(o.hear(2, { push: 1 })); assert.equal(o.p.k.by, 2); assert.equal(o.last("crown"), 2);
  const g = scene("gift", { 1: { x: 0, z: 0 }, 2: { x: 1.3, z: 0 }, 3: { x: -4, z: 0 } }); g.p.k.by = 1; g.step(990); g.p.k.by = 1; g.p.k.since = g.now - 900; g.p.safe = {}; assert.ok(g.hear(1, { push: 1 })); assert.equal(g.p.k.by, 2); assert.equal(g.last("give"), 2);
});

test("only whoever is out throws snow; it hits the one who stands, and misses the one who runs or jumps", () => {
  const o = scene("gift", { 1: { x: 5.3, z: 0 }, 2: { x: 0, z: 0 }, 3: { x: -3, z: 0 } }); o.step(); o.p.k.bursts = Infinity; assert.equal(o.hear(1, { snow: 2 }), false); o.p.live = [2, 3]; o.p.k.by = 3;
  assert.equal(o.hear(1, { jump: 1 }), false); assert.equal(o.hear(1, { push: 1 }), false); assert.equal(o.hear(1, { snow: 9 }), false);
  assert.ok(o.hear(1, { snow: 2 })); assert.deepEqual(o.last("snow"), { n: 1, to: 2, x: 0, z: 0 }); o.step(770); const hit = o.last("hit"); assert.deepEqual([hit.n, hit.to], [1, 2]); assert.ok(hit.x < -.9);
  o.step(1_980); assert.ok(o.hear(1, { snow: 2 })); o.spots[2] = { x: 0, z: 1.6 }; o.step(770); assert.equal(o.news.filter(([k]) => k === "hit").length, 1, "ran away");
  o.step(1_430); assert.ok(o.hear(1, { snow: 2 })); o.step(330); assert.ok(o.hear(2, { jump: 1 })); o.step(550); assert.equal(o.news.filter(([k]) => k === "hit").length, 1, "jumped over it");
  o.step(1_430); o.run[2] = { h: CLUB.a + Math.PI / 2, s: 3 }; o.step(); assert.ok(o.hear(1, { snow: 2 })); assert.ok(Math.abs(o.last("snow").x - 1.63) < .02, "to where they run");
});

test("where the DJ looks, at the bar, on paper and before the start nobody jumps or pushes", () => {
  for (const id of C.CLUB_IDS) {
    const p = C.newPlay(id, [1, 2]), at = { 1: world({ x: 0, z: 0 }), 2: world({ x: 1, z: 0 }) }; assert.equal(C.clubHear(p, 1, { jump: 1 }, 10), false, id); C.clubBegin(p, 1_000); C.clubStep(p, 1_110, at);
    assert.equal(C.clubHear(p, 1, { jump: 1 }, 1_200), C.CLUB_RUN.includes(id), id); if (!C.CLUB_RUN.includes(id)) assert.equal(C.clubHear(p, 1, { push: 1 }, 1_200), false, id); assert.equal(C.clubHear(p, 1, { snow: 2 }, 1_200), false, id);
  }
});

test("do not move, on a slow line: steps from before the page knew that the DJ looks do not count, and nobody is forgotten", () => {
  const o = scene("still", { 1: { x: -1, z: 5 }, 2: { x: 0, z: 5 }, 3: { x: 1, z: 5 } }), told = k => o.news.filter(([q]) => q === k).map(([, d]) => d);
  while (o.p.phase !== "look") o.step(); o.news = []; // the third has an older page, which says nothing about it
  const look = C.clubView(o.p, o.now).look; assert.equal(look, 1); o.run = { 1: { q: look - 1 }, 2: { q: look } }; o.step(330); o.spots[1] = { x: -1, z: 4 }; o.step(330); assert.deepEqual(told("back"), [], "an old step arrives late");
  o.run[1] = { q: look }; o.spots[1] = { x: -1, z: 3.4 }; o.step(220); assert.deepEqual(told("back"), [], "here it stopped");
  o.spots[2] = { x: 0, z: 4.6 }; o.spots[3] = { x: 1, z: 4.6 }; o.step(); assert.deepEqual(told("back"), [2, 3], "these walked on"); assert.deepEqual(C.clubView(o.p, o.now).back, [2, 3]);
  o.spots[2] = { x: 0, z: 5.9 }; o.step(); assert.deepEqual(told("line"), [2]); assert.deepEqual(C.clubView(o.p, o.now).back, [3]);
  while (o.p.phase !== "go") o.step(); o.spots[1] = { x: -1, z: STILL.to - .3 }; o.step(1_100); assert.equal(o.p.score[1], 1, "once, not every moment"); assert.deepEqual(told("lap"), [1]);
  o.spots[1] = { x: -1, z: 5.9 }; o.step(); o.spots[1] = { x: -1, z: STILL.to - .3 }; o.step(); assert.equal(o.p.score[1], 2);
});

test("a friend who leaves takes nothing with them that the game needs", () => {
  for (const id of C.CLUB_IDS) {
    const p = C.newPlay(id, [1, 2, 3]), at = Object.fromEntries([1, 2, 3].map(n => [n, world({ x: 0, z: 0 })])); let now = 5_000; C.clubBegin(p, now);
    for (let i = 0; i < 20; i++) C.clubStep(p, now += 110, at);
    C.clubLeave(p, p.k.by > 0 ? p.k.by : 1, now); assert.equal(p.in.length, 2);
    for (let i = 0; i < 2600 && !p.done; i++) C.clubStep(p, now += 110, at);
    assert.ok(p.done, id); assert.doesNotThrow(() => C.clubView(p, now));
  }
});

test("points: equals get the same, whoever did nothing gets nothing; a cup has five different games", () => {
  assert.deepEqual(C.gains([[2], [1, 3], [4]], n => n !== 4), { 2: 5, 1: 3, 3: 3 });
  assert.deepEqual(C.gains([[1], [2], [3], [4], [5]], () => true), { 1: 5, 2: 3, 3: 2, 4: 1, 5: 1 });
  for (let i = 0; i < 50; i++) { const l = C.cupList(["snow", "sled"]); assert.equal(new Set(l).size, 5); assert.equal(l.filter(x => x === "draw" || x === "lie").length, 1); }
});

const page = readFileSync(new URL("../public/templates/3d.html", import.meta.url), "utf8"), hall = readFileSync(new URL("../public/assets/friends-club.js", import.meta.url), "utf8");
const read = (from, name) => { const m = from.match(new RegExp(`\\b${name} = (\\{[^\\n]*?\\}|\\[\\[.*?\\]\\]|\\[.*?\\]|[\\d.]+)[,;]`)); assert.ok(m, name); return new Function(`return (${m[1]})`)(); };

test("what the friends see is what the room counts: the same hall, the same floor, the same beat", () => {
  const at = read(hall, "AT"); assert.deepEqual([at.x, at.z, at.a], [CLUB.x, CLUB.z, CLUB.a]);
  assert.deepEqual(read(hall, "RINGS"), CLUB.rings.map(r => [...r])); assert.equal(read(hall, "TURN"), CLUB.turn); assert.equal(read(hall, "BPM"), C.BEAT_BPM);
  assert.deepEqual(read(hall, "MOVE"), { ...C.MOVE }); assert.deepEqual(read(hall, "ABOVE"), [...C.CLUB_RUN]);
});

test("the palace names every game of the club, and only the friends' room loads the hall", () => {
  const list = page.slice(page.indexOf("const CLUB_GAMES = {"), page.indexOf("const PartyGame = {"));
  for (const id of C.CLUB_IDS) assert.match(list, new RegExp(`\\b${id}: \\['[^']+', '[^']+'`), id);
  assert.deepEqual([...read(page, "CLUB_ALONE")].sort(), [...C.CLUB_ALONE].sort());
  assert.equal(page.split("friends-club.js?v=").length - 1, 1); const icons = page.slice(page.indexOf("const PARTY_ICONS = {"), page.indexOf("const PARTY_CSS")); for (const id of C.CLUB_IDS) assert.match(icons, new RegExp(`\\b${id}: '<`), id); assert.doesNotMatch(page, /<script[^>]+friends-club/);
});

test("old telephones can read the hall", () => {
  assert.doesNotThrow(() => new Function(hall)); assert.doesNotMatch(hall, /\(\?<[=!]/); assert.doesNotMatch(hall, /\.(?:toSorted|findLast|structuredClone)\(/);
});

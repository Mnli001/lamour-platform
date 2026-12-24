// Only one tune sounds at a time. Each case here was once heard as two songs over each other.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const html = Object.fromEntries(["1d", "2d", "3d"].map(k => [k, readFileSync(new URL(`../public/templates/${k}.html`, import.meta.url), "utf8")]));
const cut = (s, from, to) => { const a = s.indexOf(from), b = s.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return s.slice(a, b); };

/** The tick of 1D or 3D with a recording in the given state; how many piano steps did it play in three seconds? */
function steps(kind, el, music = {}, extra = {}) {
  const src = html[kind], pad = kind === "3d" ? "    " : "  ";
  const tick = cut(src, `\n${pad}tick() {\n${pad}${pad}if (!this.ctx`, `\n${pad}ambientStep(`).trim().replace(/,$/, "");
  const sounds = cut(src, "sounds() {", "\n").trim().replace(/,$/, "");
  const ctx = { currentTime: 10, state: "running" };
  const box = { document: { hidden: false }, songOn: () => false, ...extra };
  return runInNewContext(`const Music = Object.assign({ on: true, ducked: false, level: 1, fallback: false, ${sounds} }, music); Music.el = el;
    let n = 0; const A = { ctx, on: true, enabled: true, ducked: false, mode, getTau: () => ctx.currentTime, waltzK: 0, BEAT: .64, ambNext: 0, ambStep: 0, ambientStep() { n++; }, waltzBeat() { n++; }, ${tick} };
    A.waltzK = Math.ceil(10 / .64); for (let i = 0; i < 50; i++) { ctx.currentTime += .06; A.tick(); } ({ n, fallback: Music.fallback })`, { ...box, ctx, el, music, mode: extra.mode || "ambient" });
}

for (const kind of ["1d", "3d"]) {
  test(`${kind}: the stand-in piano is silent while the recording sounds, also after a slow moment`, () => {
    const r = steps(kind, { paused: false, readyState: 4 }, { fallback: true });
    assert.equal(r.n, 0); assert.equal(r.fallback, false);
  });
  test(`${kind}: it plays when the recording cannot`, () => assert.ok(steps(kind, { paused: true, readyState: 0 }, { fallback: true }).n > 3));
  test(`${kind}: a "stalled" network alone never starts it`, () => assert.match(html[kind], /'stalled', \(\) => \{ if \([^)]*!this\.sounds\(\)\)/));
}

test("3d: a couple with a song of their own waltzes to that song only", () => {
  const el = { paused: true, readyState: 4 };
  assert.equal(steps("3d", el, { ducked: true }, { mode: "waltz", songOn: () => true }).n, 0);
  assert.ok(steps("3d", el, { ducked: true }, { mode: "waltz" }).n > 3);
});

for (const kind of ["2d", "3d"]) test(`${kind}: the New Year tune is played once, however often it is asked for, and the music waits`, () => {
  const run = busy => {
    const ducks = []; let notes = 0, chimes = 0, later;
    const Audio = { ctx: { currentTime: 0 }, enabled: true, mode: "ambient", piano() { notes++; }, chime() { chimes++; } };
    const box = { Audio, songOn: () => busy, Dance: { on: false }, Jukebox2D: { playing: busy }, Music: { duck: (d, who) => ducks.push([d, who]) }, setTimeout: f => { later = f; return 1; } };
    runInNewContext(cut(html[kind], "let _jingle = 0;", "\n}\n") + "\n} nyJingle(); nyJingle(); nyJingle();", box);
    const once = notes; later?.(); return { once, chimes, ducks: JSON.stringify(ducks) };
  };
  const free = run(false), busy = run(true);
  assert.ok(free.once > 50 && free.once < 100); assert.equal(free.chimes, 2); assert.equal(free.ducks, '[[true,"jingle"],[false,"jingle"]]');
  assert.deepEqual([busy.once, busy.chimes, busy.ducks], [0, 3, "[]"]);
});

test("2d: the music comes back only when the last one lets go", () => {
  const src = cut(html["2d"], "    duck(d, who) {", "\n    }\n") + "\n    }";
  const got = runInNewContext(`const el = { volume: 1, play() { plays++; } }; let plays = 0; const Hush = { level: 1 }; const M = { el, on: true, vol: 1, fade() {}, ${src} };
    M.duck(true, 'jb'); M.duck(true, 'waltz'); M.duck(false, 'waltz'); const mid = plays; M.duck(false, 'jb'); [mid, plays].join()`, {});
  assert.equal(got, "0,1");
});

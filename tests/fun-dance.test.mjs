import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import { FUN_BEAT, funBeat, funCue, funPose } from "../src/lib/fun-dance.mjs";

const page = tier => readFile(new URL(`../public/templates/${tier}.html`, import.meta.url), "utf8"), html = { "2d": await page("2d"), "3d": await page("3d") };
const between = (text, from, to) => { const at = text.indexOf(from); assert.ok(at >= 0, from); return text.slice(at, text.indexOf(to, at)); };
const near = (a, b, by) => Math.abs(a - b) <= by;

test("the playful dance goes round in thirty-two beats and never jumps", () => {
  for (const calm of [false, true]) for (let b = 32; b < 64; b += 0.004) {
    const now = funPose(b, calm), next = funPose(b + 0.004, calm), again = funPose(b + 32, calm);
    for (const k of ["lean", "head", "side", "crouch", "jump", "liftN", "liftF", "turn", "heart", "palms", "clap"]) assert.ok(Number.isFinite(now[k]) && near(now[k], again[k], 1e-6), `${k} at ${b}`);
    for (const k of ["near", "far"]) for (const i of [0, 1]) assert.ok(near(now[k][i], next[k][i], 0.12), `a hand leaps at ${b}`);
    assert.ok(near(Math.cos(now.turn), Math.cos(next.turn), 0.05), `the spin leaps at ${b}`);
  }
  assert.equal(funPose(-2).on, false); assert.equal(funPose(0.5).on, true);
});

test("whoever asked for less motion gets no hops and no spins", () => {
  for (let b = 0; b < 40; b += 0.1) { const o = funPose(b, true); assert.deepEqual([o.jump, o.turn, o.liftN, o.liftF, o.turning], [0, 0, 0, 0, false]); }
  let most = 0; for (let b = 0; b < 40; b += 0.1) most = Math.max(most, funPose(b).jump); assert.ok(most > 15);
});

test("two claps and four hearts in every round, each told once", () => {
  const seen = new Map(); for (let b = -3; b < 64; b += 0.05) { const q = funCue(b); if (q) seen.set(q.id, q.clap); }
  assert.deepEqual([...seen.values()], [true, true, false, false, false, false, true, true, false, false, false, false]);
});

test("the tune is played by the page itself, counted in first, and no recording is asked for", () => {
  const node = () => new Proxy({}, { get: (o, k) => o[k] ??= k === "connect" || k === "start" || k === "stop" ? () => {} : { value: 0, setValueAtTime(v) { assert.ok(v >= 0 && v < 1 || v > 20); }, exponentialRampToValueAtTime() {} } });
  const notes = [], ctx = { sampleRate: 8000, createOscillator: node, createGain: node, createBiquadFilter: node, createBufferSource: node, createBuffer: (_, n) => ({ getChannelData: () => new Float32Array(n) }) };
  const play = k => { notes.length = 0; funBeat({ ctx, piano: (m, t, d, v) => notes.push([m, t, d, v]) }, {}, k, 1, 0.3); return notes.length; };
  for (let k = -8; k < 0; k++) assert.equal(play(k), 0);
  for (let k = 0; k < 128; k++) { assert.ok(play(k) > 0); for (const [m, t, d, v] of notes) assert.ok(m > 28 && m < 100 && t === 1 && d > 0 && v > 0 && v < 0.7); }
  for (const tier of ["2d", "3d"]) assert.doesNotMatch(between(html[tier], "/* BEGIN LAMOUR DANCE */", "/* END LAMOUR DANCE */"), /\.mp3|fetch\(|new Audio/);
});

test("both museums hold the dance as it is in the shared file", async () => {
  const own = (await readFile(new URL("../src/lib/fun-dance.mjs", import.meta.url), "utf8")).replace(/^export /gm, "").trimEnd();
  for (const tier of ["2d", "3d"]) assert.equal(between(html[tier], "/* BEGIN LAMOUR DANCE */", "\n/* END LAMOUR DANCE */").slice("/* BEGIN LAMOUR DANCE */\n".length), own, `${tier}: run node scripts/sync-templates.mjs`);
});

/** changeDance of a page, with everything around it written down */
function floor(tier, { host = false, pals = false } = {}) {
  const flat = tier === "2d", from = "function changeDance(", code = between(html[tier], from, "\n}\n") + "\n}";
  return vm.runInNewContext(`(() => { const sent = [], begun = [], dark = [], FUN_BEAT = ${FUN_BEAT}, WALTZ_BEAT = .64, DANCE_X = 3000, WALTZ_HW = 110, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), performance = { now: () => 10000 };
    const Dance = { on: true, kind: 'waltz', next: null, a0: 1, D: { clone: () => ({ x: 1, z: 2 }) } }, Tour = { on: false }, MP = { open: true, host: ${host}, send: o => sent.push(o) }, FunDance = { rest() {}, facing: () => 2 };
    const pals = () => ${pals}, fadeThen = f => dark.push(f), beginDance = (...a) => { const kind = ${flat} ? a[2] : a[4]; Dance.on = true; Dance.kind = kind || 'waltz'; begun.push(a); };
    ${code}
    return { Dance, sent, begun, change: changeDance, far: (kind, at) => ${flat} ? changeDance(kind, at, true) : changeDance(kind, { D: {}, a0: at, t0: at }), lights: () => { while (dark.length) dark.shift()(); }, place: a => ${flat} ? a[0] : a[1] }; })()`);
}

test("the button changes the dance on both telephones, and back", () => {
  for (const tier of ["2d", "3d"]) {
    const f = floor(tier); f.change("fun"); assert.equal(f.sent.length, 1); assert.deepEqual([f.sent[0].t, f.sent[0].on, f.sent[0].k], ["dance", 1, "fun"]);
    f.change("fun"); assert.equal(f.sent.length, 1, "a second press in the dark says nothing"); f.lights(); assert.equal(f.Dance.kind, "fun"); assert.equal(f.begun.length, 1);
    f.change("waltz"); f.lights(); assert.equal(f.Dance.kind, "waltz"); assert.equal(f.sent[1].k, "waltz");
    f.far("fun", 2990); f.lights(); assert.equal(f.Dance.kind, "fun"); assert.equal(f.sent.length, 2, "what came from the other one is not sent back");
  }
});

test("both press at once: they meet in the host's dance", () => {
  for (const tier of ["2d", "3d"]) {
    const host = floor(tier, { host: true }), guest = floor(tier); host.change("fun"); guest.change("fun"); host.far("fun", 2950); guest.far("fun", 2970); host.lights(); guest.lights();
    assert.equal(host.begun.length, 1); assert.equal(guest.begun.length, 1); assert.notEqual(host.place(host.begun[0]), 2950); assert.equal(guest.place(guest.begun[0]), 2970);
  }
});

test("a dance that was stopped in the dark stays stopped, and friends keep their own dance", () => {
  for (const tier of ["2d", "3d"]) {
    const f = floor(tier); f.change("fun"); f.Dance.on = false; f.Dance.next = null; f.lights(); assert.equal(f.begun.length, 0);
    const two = floor(tier, { pals: true }); two.change("fun"); two.lights(); assert.equal(two.begun.length + two.sent.length, 0);
    assert.match(html[tier], /other\.hidden = pals\(\)/);
  }
});

test("after the dance the arms, the beat and the waltz are as they were; an older page still means the waltz", () => {
  assert.match(between(html["2d"], "function stopDance(", "\n}\n"), /Dance\.kind = 'waltz'; Dance\.next = null; FunDance\.rest\(\);/); assert.match(html["2d"], /rest\(\) \{ for \(const P of \[HIM, HER\]\) \{ P\.reach = 1;/);
  assert.match(between(html["3d"], "function stopDance(", "\n}\n"), /Dance\.kind = 'waltz'; Dance\.B = WALTZ_BEAT; Dance\.next = null;/);
  for (const tier of ["2d", "3d"]) assert.match(html[tier], /const kind = d\.k === 'fun' \? 'fun' : 'waltz'/);
});

test("3D: the two buttons of the dance can be seen while everything else is away", () => {
  const css = html["3d"]; assert.doesNotMatch(css, /body\.cine #hud[,{]/); assert.ok(css.includes("body.cine:not(.dancing) #hud,body.cine.dancing #hud>:not(#dance-hud)"));
});

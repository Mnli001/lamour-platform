import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

/* How loud a clip is: the slider of 1D, 2D and 3D. The code is shared through feel.mjs. */
const source = (await readFile(new URL("../src/lib/feel.mjs", import.meta.url), "utf8")).replace(/^import .*\n/gm, "").replace(/^export /gm, "");
const tick = () => new Promise(r => setImmediate(r));

function page({ iphone = false, saved = null } = {}) {
  const store = new Map(saved === null ? [] : [["lamour-film-volume", saved]]), contexts = [];
  class El extends EventTarget {
    constructor() { super(); this.style = { props: {}, setProperty(k, v) { this.props[k] = v; } }; this.attrs = {}; this.paused = true; this.readyState = 4; this.crossOrigin = "anonymous"; this.src = "/api/media/a.mp4"; this.loud = 1; this.quiet = false; this.value = "60"; }
    get volume() { return this.loud; } set volume(v) { if (!iphone) this.loud = v; }
    get muted() { return this.quiet; } set muted(v) { if (v !== this.quiet) { this.quiet = v; this.dispatchEvent(new Event("volumechange")); } }
    play() { this.paused = false; return Promise.resolve(); }
    setAttribute(k, v) { this.attrs[k] = v; }
  }
  class AudioContext {
    constructor() { this.state = "suspended"; this.wired = []; contexts.push(this); }
    resume() { this.state = "running"; return Promise.resolve(); }
    createMediaElementSource(el) { this.wired.push(el); return { connect: to => to }; }
    createGain() { const g = { gain: { value: 1 }, connect: to => to }; this.last = g; return g; }
  }
  const document = Object.assign(new EventTarget(), { createElement: () => new El(), getElementById: () => null, head: { append() {} }, hidden: false });
  const world = { document, localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }, addEventListener() {}, AudioContext, console };
  world.window = world;
  const sound = vm.runInNewContext(source + "\ncreateFilmSound()", world);
  const move = (range, v) => { range.value = String(v); range.dispatchEvent(new Event("input")); range.dispatchEvent(new Event("change")); };
  return { sound, El, store, contexts, move };
}

test("a clip starts well below full, and the slider makes it louder or softer", () => {
  const { sound, El, store, move } = page(), el = new El(), range = new El(), told = [];
  sound.slider(range, () => el, clip => told.push(clip));
  sound.begin(el);
  assert.equal(el.muted, false); assert.ok(el.volume > 0.2 && el.volume < 0.5, "not at full loudness: " + el.volume); assert.equal(range.value, "60");
  move(range, 100); assert.equal(el.volume, 1);
  move(range, 30); assert.ok(el.volume < 0.1); assert.equal(store.get("lamour-film-volume"), "0.3"); assert.equal(told.length, 2);
  const next = new El(); sound.begin(next); assert.equal(next.volume, el.volume, "the next clip keeps the level");
});

test("silence and sound again", () => {
  const { sound, El, store, move } = page({ saved: "0.8" }), el = new El(), range = new El();
  sound.slider(range, () => el); sound.begin(el); assert.equal(range.value, "80");
  assert.equal(sound.toggle(el), false); assert.equal(el.muted, true); assert.equal(range.value, "0");
  assert.equal(sound.toggle(el), true); assert.equal(range.value, "80");
  move(range, 0); assert.equal(el.muted, true); assert.equal(store.get("lamour-film-volume"), "0.8", "silence is not remembered for the next visit");
  assert.equal(sound.toggle(el), true); assert.equal(range.value, "60", "the speaker brings the sound back");
  sound.begin(el, false); assert.equal(el.muted, true);
  move(range, 50); assert.equal(el.muted, false, "moving the slider up is asking for sound");
});

test("a spoiled saved level is ignored", () => {
  for (const saved of ["abc", "7", "-1", "0"]) { const { sound, El } = page({ saved }), el = new El(); sound.begin(el); assert.ok(el.volume > 0.2 && el.volume < 0.5, saved); }
});

test("iPhone: the clip goes through a gain, once, and mute works there too", async () => {
  const { sound, El, contexts, move } = page({ iphone: true }), el = new El(), range = new El();
  assert.equal(sound.fixed, true); assert.equal(contexts.length, 0, "no audio context before a clip is heard");
  sound.slider(range, () => el); sound.begin(el); await tick();
  const [ctx] = contexts; assert.deepEqual(ctx.wired, [el]); assert.ok(Math.abs(ctx.last.gain.value - 0.36) < 1e-9);
  move(range, 100); assert.equal(ctx.last.gain.value, 1); move(range, 20); assert.ok(ctx.last.gain.value < 0.05);
  el.muted = true; assert.equal(ctx.last.gain.value, 0); el.muted = false; assert.ok(ctx.last.gain.value > 0);
  sound.begin(el); await tick(); assert.equal(ctx.wired.length, 1); assert.equal(contexts.length, 1);
});

test("iPhone: a clip that could fall silent keeps its own sound; one that is still loading waits", async () => {
  const { sound, El, contexts } = page({ iphone: true }), far = new El(), slow = new El();
  far.crossOrigin = null; sound.begin(far); await tick(); assert.equal(contexts[0].wired.length, 0);
  slow.readyState = 0; sound.begin(slow); await tick(); assert.equal(contexts[0].wired.length, 0);
  slow.readyState = 1; slow.dispatchEvent(new Event("loadedmetadata")); assert.deepEqual(contexts[0].wired, [slow]);
});

test("every world has the slider and no clip is started at full loudness", async () => {
  for (const tier of ["1d", "2d", "3d"]) {
    const html = await readFile(new URL(`../public/templates/${tier}.html`, import.meta.url), "utf8");
    assert.match(html, /<input type="range" class="film-vol" id="i-vol"/, tier); assert.match(html, /filmSound\.slider\(\$\('i-vol'\)/, tier);
    assert.doesNotMatch(html, /\bel\.volume = 1;/, tier);
  }
});

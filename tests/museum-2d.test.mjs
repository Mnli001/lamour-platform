import { readFileSync } from 'node:fs';
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const html = await readFile(new URL("../public/templates/2d.html", import.meta.url), "utf8");
const between = (text, from, to) => { const at = text.indexOf(from); assert.ok(at >= 0, from); return text.slice(at, text.indexOf(to, at)); };

test("2D: when the page is left everything falls silent, and only what sounded before goes on", () => {
  const run = vm.runInNewContext(`(on, playing) => {
    const said = [], el = { paused: !playing, pause() { this.paused = true; }, play() { this.paused = false; return Promise.resolve(); } };
    const film = { paused: false, pause() { this.paused = true; } }, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const Audio = { enabled: on, ctx: { currentTime: 0 }, master: { gain: { setTargetAtTime: v => said.push(v) } } }, Music = { el, on, ducked: false, vol: 1, fade() {} }, media = [null, { type: "image" }, { type: "video", el: film }];
    ${between(html, "const Hush = {", "\n};\n")}\n};
    Hush.away(true); const left = [said.at(-1), el.paused, film.paused]; Hush.away(false);
    return JSON.stringify([left, said.at(-1), el.paused]);
  }`);
  assert.equal(run(true, true), JSON.stringify([[0.0001, true, true], 0.9, false]));
  assert.equal(run(true, false), JSON.stringify([[0.0001, true, true], 0.9, true]), "a song that was not playing does not start by itself");
  assert.equal(run(false, false), JSON.stringify([[0.0001, true, true], 0.0001, true]), "sound that was switched off stays off");
  assert.match(html, /visibilitychange', \(\) => \{\s*Hush\.away\(document\.hidden\);/);
});

test("2D: a photo lost on a weak network is asked for twice more", async () => {
  const load = vm.runInNewContext(`(fails) => { let asked = 0; const location = { href: "https://a.test/" }, sleep = () => Promise.resolve();
    const loadImage = url => ++asked <= fails ? Promise.reject(new Error("lost")) : Promise.resolve(asked);
    ${between(html, "async function loadPhoto(url) {", "\n}\n")}\n}
    return url => loadPhoto(url).then(n => n, () => "never after " + asked); }`, { URL });
  assert.equal(await load(0)("/a.jpg"), 1);
  assert.equal(await load(2)("/a.jpg"), 3);
  assert.equal(await load(9)("/a.jpg"), "never after 3");
  assert.equal(await load(9)("blob:https://a.test/1"), "never after 1");
});

test("2D: the names over the waltz always fit their light, whatever their length", () => {
  const draw = vm.runInNewContext(`(him, her) => { const SPR = {}, drawn = []; let size = 0; const data = { him, her }, coupleNames = () => [him, her].filter(Boolean).join(" & ");
    const g = { scale() {}, set font(f) { size = Number(f.match(/([\\d.]+)px/)[1]); }, measureText: s => ({ width: s.length * size * 0.47 }), fillText(s, x, y) { drawn.push([s, s.length * size * 0.47, y]); } };
    const mkCanvas = () => ({ getContext: () => g });
    ${between(html, "function buildNeonSprite() {", "\n}\n")}\n}
    buildNeonSprite(); return { size, lines: drawn.slice(0, drawn.length / 3), w: SPR.neonW }; }`);
  assert.equal(draw("Бат", "Сараа").lines.length, 1);
  assert.equal(draw("Номин", "").lines.length, 1);
  for (const pair of [["Бат", "Сараа"], ["Тэмүүлэн", "Номин"], ["Мөнх-Эрдэнэ", "Энхжаргал"], ["Батсайханболдбаатарынхүү", "Энхжаргалмаа-Оюунчимэгээ"]]) {
    const { size, lines, w } = draw(...pair);
    for (const [words, width] of lines) assert.ok(width <= 400.5, `${words}: ${width}`);
    assert.ok(size >= 30, `${pair}: ${size}`);
    assert.ok(w <= 431);
  }
});

test("2D: in a gift the arrows go from memory to memory, never to a flower without a word", () => {
  const leafed = vm.runInNewContext(`(GIFT) => { const data = { sculpt: [{}, { title: "Бидний сарнай" }] }, hung = i => i === 0, ownWords = o => ({ title: o.title || "", desc: o.desc || "" });
    ${between(html, "function leafed(", "\n")}
    return leafed; }`);
  const gift = leafed(true), own = leafed(false);
  assert.deepEqual([gift({ kind: "frame", i: 0 }), gift({ kind: "frame", i: 1 }), gift({ kind: "sculpt", i: 0 }), gift({ kind: "sculpt", i: 1 })], [true, false, false, true]);
  assert.equal(own({ kind: "sculpt", i: 0 }), true);
});

test('whoever leaves the story in a 2D gift gets hearts, chimes and fireworks before the letter is read', () => {
    const page = readFileSync(new URL('../public/templates/2d.html', import.meta.url), 'utf8'), line = page.match(/const early = \(\) => (.*);/)[1];
    const early = (shown, playing, ended) => Function('SHOWN', 'playing', 'seen', `return ${line}`)(shown, () => playing, () => ({ has: () => ended }));
    assert.equal(early(true, true, false), false, 'walking freely');
    assert.equal(early(true, false, false), true, 'the opening stays quiet');
    assert.equal(early(true, false, true), false); assert.equal(early(false, false, false), false);
    assert.match(page, /const hushed = \(\) => Tour\.on \|\| Letter\.on/, 'the story itself stays quiet');
});

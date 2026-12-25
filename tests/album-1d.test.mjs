import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import { ownFrame } from "../src/lib/feel.mjs";

const root = new URL("../", import.meta.url);
const html = await readFile(new URL("public/templates/1d.html", root), "utf8");
const studio = await readFile(new URL("src/components/studio/constants.ts", root), "utf8");
const between = (text, from, to) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));

/* The album's own rule for what counts as a memory, cut out of the template and run on its own.
   The list of the studio's ready-made words lives in feel.mjs, which the template carries a copy of. */
const code = between(html, "const DEFAULT_FRAMES = [", "const DEFAULT_LETTER =");
const { ownWords } = vm.runInNewContext(`${code}; ({ ownWords })`, { ownFrame });

/* The page of every photo, chosen by the template's own code. */
const pages = vm.runInNewContext(`(memories, { recipient = true, giftMode = false, locked = true, sample = false } = {}) => {
  const RECIPIENT = recipient, SAMPLE_ART = sample, host = { locked: () => locked }, EXHIBITS = [], ROOMS = ["rotunda", "east", "west"];
  const DEFAULT_FRAMES = Array(12).fill({}), data = { giftMode }, media = Array.from({ length: 12 }, (_, i) => memories[i]?.photo ? {} : null);
  const wordsOf = i => ({ title: "", desc: "", ...memories[i] });
  ${between(html, "const isMemory = ", "/* The score of the album")}
  ${between(html, "const SCORE = {", "/* Only real memories")}
  ${between(html, "function buildExhibits() {", "\n}\n")}\n}
  buildExhibits();
  return EXHIBITS;
}`);

test("1D: words the studio fills in by itself never hang an empty frame", () => {
  const stock = [between(studio, "FINE_ART_PRESETS = [", "];"), between(studio, "export const DEFAULT_SCULPT", "];")]
    .flatMap(block => [...block.matchAll(/(?:title|desc): "([^"]+)"/g)].map(m => m[1]));
  stock.push(studio.match(/DEFAULT_FRAME_DESC = "([^"]+)"/)[1]);
  assert.ok(stock.length >= 25, "the studio's ready-made words were found");
  for (const words of stock) assert.equal(ownWords(words), false, words);
  for (const words of ["", "   ", "Дурсамж #7"]) assert.equal(ownWords(words), false);
  assert.equal(ownWords("Анхны утасны яриа"), true);
});

test("1D: every sound passes through the one volume that the sound button turns off", () => {
  assert.deepEqual(html.match(/[\w.]+\.connect\([\w.]*destination\)/g), ["comp.connect(ctx.destination)"]);
});

test("1D: the year of the New Year parts turns over at midnight", () => {
  const { newYear } = vm.runInNewContext(`${between(html, "function newYear(", "const CALM")}; ({ newYear })`);
  const at = (...d) => { const y = newYear(new Date(...d)); return [y.year, y.arrived]; };
  assert.deepEqual(at(2026, 11, 31, 23, 59), [2027, false]);
  assert.deepEqual(at(2027, 0, 1), [2027, true]);
  assert.deepEqual(at(2027, 0, 31), [2027, true]);
});

test("1D: every memory hangs exactly once and no page looks like the one before it", () => {
  const long = "Тэр шөнө бид хоёр дөрвөн цаг ярьсан, тэгээд ч ярьж дуусаагүй.";
  for (const desc of ["", "Богино.", long, long.repeat(4)]) for (let n = 0; n <= 12; n++) {
    const album = pages(Array.from({ length: n }, () => ({ photo: true, desc }))), kinds = album.map(e => e.kind);
    assert.deepEqual(Array.from(album, e => e.idx), Array.from({ length: n }, (_, i) => i), `${n} photos, in their order`);
    for (let i = 1, pair = false; i < n; i++) {
      pair = kinds[i] === "duo" && kinds[i - 1] === "duo" && !pair; // the two of one pair share a page
      if (!pair) assert.notEqual(kinds[i], kinds[i - 1], `${n} photos: ${kinds.join(" ")}`);
    }
    assert.equal(kinds.filter(k => k === "duo").length % 2, 0, "nobody is left alone on a page for two");
    if (desc !== long) assert.ok(!kinds.includes("words"), "only a sentence of the right length becomes large");
  }
});

test("1D: the one who gets the gift never sees an empty frame, and a memory of words alone has its own page", () => {
  assert.equal(pages([]).length, 0);
  assert.equal(pages([], { recipient: false, giftMode: true }).length, 0);
  assert.equal(pages([], { recipient: false }).length, 3, "the studio shows where the photos will hang");
  assert.equal(pages([], { recipient: false, locked: false }).length, 12, "the editor shows all twelve");
  assert.deepEqual(Array.from(pages([{ photo: true }, { desc: "Тэр шөнө бид хоёр дөрвөн цаг ярьсан." }, {}, { photo: true }]), e => [e.idx, e.kind].join()), ["0,open", "1,said", "3,print"]);
});

test("1D: a year page tells the time of the photos and never guesses one", () => {
  const { timeOf } = vm.runInNewContext(`${between(html, "function timeOf(", "/* The page before a room")}; ({ timeOf })`);
  const at = text => { const t = timeOf(text); return t && `${t.year} ${t.season}`.trim(); };
  assert.equal(at("2024.12.22"), "2024 өвөл");
  assert.equal(at("2024-01-15"), "2024 өвөл");
  assert.equal(at("2025/3/1"), "2025 хавар");
  assert.equal(at("2025 оны 7 сар"), "2025 зун");
  assert.equal(at("2025 оны намар"), "2025 намар");
  assert.equal(at("2023"), "2023");
  for (const text of ["", undefined, "Анхны өдөр", "12.22", "99112233", "өвлийн орой"]) assert.equal(at(text), null, String(text));
});

test("1D: outside the New Year weeks no garland is hung", () => {
  const hang = `(season) => { let hung = 0; const NY_SEASON = season, CALM = false, window = { innerWidth: 390 };
    const node = () => ({ remove() {}, style: { setProperty() {} }, className: "", append() { hung++; }, prepend() { hung++; }, replaceChildren() { hung++; }, insertAdjacentHTML() { hung++; }, querySelector: () => null, querySelectorAll: () => [], classList: { add() {}, toggle() {} }, set innerHTML(v) { hung++; } });
    const document = { createElement: node, querySelectorAll: () => [node()] }, $ = node, ROOMS = ["rotunda"];
    ${between(html, "function hangLights(", "\n}\n")}\n}
    hangLights(); return hung; }`;
  assert.equal(vm.runInNewContext(hang)(false), 0);
  assert.ok(vm.runInNewContext(hang)(true) > 0, "and in the season it is");
});

test("1D: the page speaks up only about files, never to praise a touch", () => {
  const said = [...html.matchAll(/showToast\((['`])(.*?)\1/g)].map(m => m[2]);
  assert.ok(said.length > 0);
  for (const words of said) assert.match(words, /[Зз]ур(аг|г)|Бичлэг|Жааз|төлөвт|Бэлэг/, words);
});

test("1D: the picture for a story carries the two of them, not their letter and not an advert", () => {
  const poster = between(html, "const Story = (() => {", "/* ---------- the desk ---------- */");
  assert.ok(poster.length > 500);
  assert.doesNotMatch(poster, /letter(?!Spacing)|lamour|L['’]AMOUR/i);
});

test("1D: a photo lost on a weak network is asked for twice more before its place stays empty", () => {
  const later = [];
  const make = vm.runInNewContext(`(later) => {
    const setTimeout = (fn) => later.push(fn), paintEmptyFrame = () => {}, throwLight = () => {}, shapeCard = () => {};
    const document = { createElement: tag => { const heard = {}; let src = null; return { tag, heard, asked: 0, style: {}, dataset: {}, closest: () => null, getContext: () => ({}),
      addEventListener: (name, fn) => { (heard[name] ||= []).push(fn); }, say(name) { heard[name].forEach(fn => fn()); }, getAttribute: () => src,
      set src(url) { src = url; this.asked++; }, get src() { return src; }, replaceWith(other) { this.gone = other; } }; } };
    ${between(html, "function makePicture(m) {", "\n}\n")}\n}
    return makePicture;
  }`)(later);
  const photo = make({ type: "image", url: "/a.jpg" });
  for (const asked of [1, 2]) { photo.say("error"); assert.equal(photo.asked, asked); assert.equal(photo.style.visibility, "hidden"); later.pop()(); }
  assert.equal(photo.asked, 3);
  assert.equal(photo.gone, undefined, "the place is not given up while it is still being asked for");
  photo.say("error");
  assert.equal(photo.gone.tag, "canvas");
  assert.equal(later.length, 0);
  const saved = make({ type: "image", url: "/b.jpg" });
  saved.say("error"); later.pop()(); saved.say("load");
  assert.equal(saved.style.visibility, "");
});

test("1D: «Бүгдийг харах» can keep to the foot of the screen while a long letter is told", () => {
  // a sticky button is caught by any parent that scrolls, and overflow: hidden is one
  assert.match(html, /\.room-section \{[^}]*overflow: clip; \}/);
});

test("1D: every look of a story has its painter, and long words end inside the picture", () => {
  const story = between(html, "const Story = (() => {", "/* ---------- the desk ---------- */"), looks = [...story.matchAll(/\{ id: '(\w+)', name: '[^']+', most: (\d) \}/g)].map(m => [m[1], +m[2]]);
  assert.equal(looks.length, 6);
  for (const [id] of looks) assert.match(story, new RegExp(`\\n    ${id}\\(g, shots, say\\) \\{`), id);
  const wrap = vm.runInNewContext(`(${between(story, "function wrap(", "const names = ").trim()})`), g = { measureText: t => ({ width: t.length * 10 }) };
  assert.deepEqual([...wrap(g, "Чамд хайртай", 900, 2)], ["Чамд хайртай"]);
  assert.deepEqual([...wrap(g, "   ", 900, 2)], []);
  const rows = wrap(g, "нэг хоёр гурав дөрөв тав зургаа долоо найм", 120, 2); assert.equal(rows.length, 2); assert.ok(rows[1].endsWith("…"));
  assert.deepEqual([...wrap({ measureText: () => ({ width: 900.4 }) }, "орой", 900, 2)], ["орой"], "a hair too wide loses no letter");
  assert.ok(wrap(g, "ө".repeat(70), 300, 2).every(r => r.length <= 31), "one endless word is cut");
});

test("1D: a gift shows everything from the first walk, and every photo offers a story", () => {
  // for months the tree, the globe, the hearts and the menu waited behind the letter, and people saw an empty album
  const css = between(html, "<style>", "</style>");
  assert.doesNotMatch(css, /\.first-walk [^{]*(scene|coupons|mood-bar|lantern|toast-bar|room-nav|card-heart|placard-row)[^{]*\{[^}]*none/);
  const write = between(html, "function writeWords(card) {", "\n}\n");
  assert.match(write, /media\[idx\] \? '<button type="button" class="card-story">/);
});

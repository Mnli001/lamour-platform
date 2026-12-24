import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import { dayCount, dayWords, giftMarks, giftPeople, letterParts, ownFrame } from "../src/lib/feel.mjs";
import { createStarNames } from "../src/lib/star-names.mjs";

process.env.TZ = "Asia/Ulaanbaatar";
const root = new URL("../", import.meta.url);
const source = await readFile(new URL("src/lib/feel.mjs", root), "utf8");
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min);
const line = (start, now) => dayWords(start, now)?.line;

/* ---------- the plain functions ---------- */
test("who gives and who receives; a missing name is never invented", () => {
  const data = { him: " Бат ", her: "Сараа", creatorRole: "him" };
  assert.deepEqual(giftPeople(data), { to: "Сараа", from: "Бат", toRole: "her" });
  assert.deepEqual(giftPeople({ ...data, creatorRole: "her" }), { to: "Бат", from: "Сараа", toRole: "him" });
  assert.deepEqual(giftPeople(data, true), { to: "Бат", from: "Сараа", toRole: "him" });
  assert.deepEqual(giftPeople({ him: "Бат", creatorRole: "him" }), { to: "", from: "Бат", toRole: "her" });
  for (const nothing of [null, undefined, {}]) assert.deepEqual(giftPeople(nothing), { to: "", from: "", toRole: "her" });
});

test("days change at midnight in Ulaanbaatar, not at eight in the morning", () => {
  assert.equal(at(2026, 12, 22).getTimezoneOffset(), -480);
  for (const [h, m] of [[0, 0], [7, 59], [23, 59]]) assert.equal(dayCount("2024-12-01", at(2026, 12, 22, h, m)), 751);
  assert.equal(dayCount("2024-12-01", at(2026, 12, 23, 0, 0)), 752);
  assert.equal(dayCount("2026-12-22", at(2026, 12, 22)), 0);
  for (const bad of ["", null, undefined, "2025-02-29", "2024-13-01", "01.12.2024", "2026-12-23"]) assert.equal(dayCount(bad, at(2026, 12, 22)), null);
});

test("the line about the days", () => {
  assert.equal(line("2024-12-01", at(2026, 12, 22)), "Маргааш 752 өдөр болно.");
  assert.equal(line("2024-12-01", at(2026, 12, 1)), "Өнөөдөр яг 2 жил боллоо.");
  assert.equal(line("2024-12-01", at(2026, 11, 30)), "Маргааш яг 2 жил болно.");
  const after = days => dayWords("2024-01-10", new Date(2024, 0, 10 + days, 12));
  for (const days of [100, 200, 300, 500, 1000, 1500]) assert.deepEqual(after(days), { days, special: true, line: `Өнөөдөр яг ${days >= 1000 ? "1," + String(days).slice(1) : days} өдөр.` });
  assert.equal(after(400).line, "Маргааш 401 өдөр болно."); assert.equal(after(1041).line, "Маргааш 1,042 өдөр болно.");
  assert.equal(after(1), null); assert.equal(after(2).line, "Маргааш 3 өдөр болно.");
  assert.equal(dayWords("", at(2026, 1, 1)), null); assert.equal(dayWords("2027-01-01", at(2026, 1, 1)), null);
});

test("29 February is kept on the 28th in other years", () => {
  assert.equal(line("2024-02-29", at(2026, 2, 28)), "Өнөөдөр яг 2 жил боллоо.");
  assert.equal(line("2024-02-29", at(2026, 2, 27)), "Маргааш яг 2 жил болно.");
  assert.equal(line("2024-02-29", at(2028, 2, 29)), "Өнөөдөр яг 4 жил боллоо.");
  assert.equal(line("2024-02-29", at(2028, 2, 28)), "Маргааш яг 4 жил болно.");
});

test("only words that somebody wrote", async () => {
  const studio = await readFile(new URL("src/components/studio/constants.ts", root), "utf8"), presets = studio.slice(studio.indexOf("FINE_ART_PRESETS"));
  const ready = [...presets.slice(0, presets.indexOf("\n];")).matchAll(/title: "([^"]+)", desc: "([^"]+)"/g)];
  assert.ok(ready.length >= 12, "the studio's list was found");
  assert.equal(ownFrame({ desc: /DEFAULT_FRAME_DESC = "([^"]+)"/.exec(studio)[1] }).desc, "");
  for (const [, title, desc] of ready) assert.deepEqual(ownFrame({ title, desc, date: "2024-01-01" }), { title: "", desc: "", date: "" });
  assert.deepEqual(ownFrame({ title: "Дурсамж #4", desc: "Цас орж байсан.", date: "2024-01-01" }), { title: "", desc: "Цас орж байсан.", date: "2024-01-01" });
  assert.deepEqual(ownFrame({ title: "Анхны харц", desc: "", date: "2023-05-06" }), { title: "", desc: "", date: "2023-05-06" });
  assert.deepEqual(ownFrame({ title: "Манай хаалга", desc: "Хуучин" }, ["Хуучин"]), { title: "Манай хаалга", desc: "", date: "" });
  assert.deepEqual(ownFrame(null), { title: "", desc: "", date: "" });
});

test("a greeting and a name only when the letter has none", () => {
  const parts = text => letterParts(text, "Сараа", "Бат");
  assert.deepEqual(parts("Чамайг анх харсан өдөр цас орж байсан."), { greet: true, sign: true });
  assert.deepEqual(parts("Миний сараа, би чамд нэг юм хэлье. Үүнийг удаан бодсон, эцэст нь бичлээ.\nБат"), { greet: false, sign: false });
  for (const hello of ["Хайрт минь", "миний хайр", "Сайн уу", "САЙН БАЙНА УУ", "Hi!", "hello you", "«Хайрт»"]) assert.equal(parts(hello + " өнөөдөр бодлоо").greet, false, hello);
  assert.equal(parts("Hidden words").greet, true);
  assert.deepEqual(letterParts("Нэг мөр", "", ""), { greet: false, sign: false });
  assert.deepEqual(parts("  "), { greet: false, sign: false });
});

test("a name counts only as a word of its own, with or without an ending", () => {
  const signed = (text, from) => !letterParts(text, "", from).sign, greeted = (text, to) => !letterParts(text, to, "").greet;
  for (const end of ["Бат", "бат.", "Батаас", "Батаасаа", "чиний Бат чинь", "— Бат ❤️"]) assert.ok(signed("Чамайг хайртай шүү дээ. " + end, "Бат"), end);
  for (const [text, from] of [["Цас орох болгонд чамайг боддог болчихсон одоо.", "Од"], ["Маргааш дахиад очно.", "Оч"], ["Чи минь дандаа энхрийхэн.", "Энх"]]) assert.ok(!signed(text, from), text);
  for (const hello of ["Сараадаа, нэг юм хэлье", "Сараа минь", "Сараахан минь"]) assert.ok(greeted(hello, "Сараа"), hello);
  assert.ok(greeted("Батаа, чи минь", "Бат")); assert.ok(!greeted("Одоо би чамд нэг юм хэлье.", "Од"));
  for (const hello of ["Хонгор минь, өнөөдөр", "Хайр минь! Чи", "Хань минь\nБи"]) assert.ok(greeted(hello, "Сараа"), hello);
  assert.ok(!greeted("Сэтгэл минь догдолж байна.", "Сараа")); assert.ok(greeted("(a+b", "(a+b"), "a name is never read as a pattern");
});

test("what a phone remembers of a gift, and nothing when it may not", () => {
  const kept = new Map(), before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const use = value => Object.defineProperty(globalThis, "localStorage", { configurable: true, value });
  try {
    use({ getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) });
    const marks = giftMarks("bat-saraa");
    marks.add("opened"); marks.add("opened"); marks.add("name of someone");
    assert.deepEqual([...kept], [["lamour-seen-bat-saraa", '["opened"]']]);
    assert.ok(giftMarks("bat-saraa").has("opened")); assert.ok(!giftMarks("other").has("opened"));
    marks.remove("opened"); assert.ok(!marks.has("opened"));
    kept.set("lamour-seen-bat-saraa", "{broken"); assert.ok(!marks.has("opened"));
    const no = () => { throw new Error("SecurityError"); };
    use({ getItem: no, setItem: no }); marks.add("letter"); marks.remove("letter"); assert.equal(marks.has("letter"), false);
  } finally { if (before) Object.defineProperty(globalThis, "localStorage", before); else delete globalThis.localStorage; }
});

test("the exports are the only names at the top of the file, and it never leaves the phone", () => {
  const names = [...source.matchAll(/^(export )?(?:async )?(?:function\*?|const|let|var|class) ([\w$]+)/gm)];
  assert.deepEqual(names.map(m => [m[1], m[2]]), ["giftPeople", "arePals", "dearLine", "palWords", "createPalPage", "dayCount", "dayWords", "ownFrame", "letterParts", "giftMarks", "createFeel", "createFilmSound"].map(n => ["export ", n]));
  assert.deepEqual(source.match(/^import .*$/gm), ['import { createStarNames, starLabel } from "./star-names.mjs";']);
  assert.doesNotMatch(source, /fetch\(|XMLHttp|sendBeacon|WebSocket|https?:|<\/?script|<\/?style/);
  assert.doesNotMatch(source, /илгээгдлээ/i);
  assert.doesNotMatch(source, /\(\?<[!=]/, "a look-behind stops the whole page on an iPhone before iOS 16.4");
});

/* ---------- the moments, in a small page with its own clock ---------- */
function stage({ calm = false, muted = false, vibrates = true, busy = false } = {}) {
  let now = 0, id = 0; const jobs = new Map(), log = [], heard = [];
  const later = (fn, ms, frame) => { jobs.set(++id, { at: now + Math.max(0, ms || 0), fn, frame, id }); return id; };
  const run = ms => { const end = now + ms; for (;;) { const next = [...jobs.values()].filter(j => j.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0]; if (!next) break; jobs.delete(next.id); now = Math.max(now, next.at); next.fn(now); } now = end; };
  class Target {
    ears = [];
    addEventListener(type, fn, opts) { this.ears.push({ type, fn, signal: opts?.signal }); }
    removeEventListener(type, fn) { this.ears = this.ears.filter(e => e.type !== type || e.fn !== fn); }
    fire(type, more = {}) { const e = { type, target: this, button: 0, pointerId: 1, preventDefault() {}, ...more }; for (let n = this; n; n = n.parent) for (const ear of [...n.ears]) if (ear.type === type && !ear.signal?.aborted) ear.fn(e); }
  }
  class El extends Target {
    constructor(name) { super(); this.name = name; this.style = { setProperty() {} }; this.kids = []; this.cls = new Set(); this.attrs = {}; this.words = ""; this.parent = null; this.scrollTop = 0; this.clientHeight = this.scrollHeight = 600; this.clientWidth = 390; }
    get className() { return [...this.cls].join(" "); } set className(v) { this.cls = new Set(v.split(" ")); }
    classList = { add: (...c) => c.forEach(x => this.cls.add(x)), remove: (...c) => c.forEach(x => this.cls.delete(x)), contains: c => this.cls.has(c), toggle: (c, on) => on ? this.cls.add(c) : this.cls.delete(c) };
    get textContent() { return this.words + this.kids.map(k => typeof k === "string" ? k : k.textContent).join(""); } set textContent(v) { this.kids = []; this.words = v; }
    add(list, first) { for (const k of list) { if (k instanceof El) { k.remove(); k.parent = this; } } this.kids = first ? [...list, ...this.kids] : [...this.kids, ...list]; }
    append(...l) { this.add(l); } prepend(...l) { this.add(l, true); } replaceChildren(...l) { this.kids = []; this.words = ""; this.add(l); }
    insertBefore(k, ref) { k.remove(); k.parent = this; this.kids.splice(this.kids.indexOf(ref), 0, k); }
    remove() { if (this.parent) this.parent.kids = this.parent.kids.filter(k => k !== this); this.parent = null; }
    setAttribute(k, v) { this.attrs[k] = v; } focus() { document.activeElement = this; } setPointerCapture() {}
    getBoundingClientRect() { return { top: 0, bottom: 20, height: 600, width: 390 }; } getAnimations() { return []; } scrollTo({ top }) { this.scrollTop = top; }
    getContext() { return { drawImage() {} }; }
    animate(frames, { duration = 0, fill } = {}) { const a = { playState: "running", cancel() { jobs.delete(a.job); }, pause() {}, play() {}, onfinish: null }; a.job = later(() => { a.playState = "finished"; a.onfinish?.(); }, duration); if (fill !== undefined) a.fill = fill; return a; }
    all(cls) { return this.kids.flatMap(k => k instanceof El ? [...(k.cls.has(cls) ? [k] : []), ...k.all(cls)] : []); }
    querySelectorAll(q) { return this.all(q.slice(1)); }
    one(cls) { return this.all(cls)[0]; }
    get seen() { return !this.cls.has("fl-off") && this.style.visibility !== "hidden" && (this.parent ? this.parent.seen : this === body); }
  }
  const document = Object.assign(new Target(), { hidden: false, activeElement: null, createElement: n => new El(n), getElementById: i => head.kids.find(k => k.id === i) || null });
  const head = document.head = new El("head"), body = document.body = new El("body"); document.scrollingElement = body; body.parent = null;
  const window = new Target(), stars = [];
  const page = {
    document, innerWidth: 390, innerHeight: 844, performance: { now: () => now }, AbortController, console, navigator: { userActivation: { hasBeenActive: true }, ...(vibrates && { vibrate: p => log.push([now, "vibrate", String(p)]) }) },
    addEventListener: window.addEventListener.bind(window), removeEventListener: window.removeEventListener.bind(window),
    setTimeout: (fn, ms) => later(fn, ms), clearTimeout: i => jobs.delete(i), requestAnimationFrame: fn => later(fn, 16), cancelAnimationFrame: i => jobs.delete(i),
    getComputedStyle: el => ({ opacity: el.style.opacity || "1", fontSize: "16px" }), IntersectionObserver: class { constructor(fn) { this.fn = fn; page.watcher = this; this.list = []; } observe(el) { this.list.push(el); } unobserve(el) { this.list = this.list.filter(x => x !== el); } disconnect() { this.list = []; } },
    starLabel: (a, b) => [a, b].filter(Boolean).join(" & "),
    createStarNames: (_, o) => { const s = {}; stars.push([now, "made"]); for (const k of ["write", "heart", "seed", "launch", "pause", "resume", "destroy"]) s[k] = v => stars.push([now, k, k === "write" ? v : undefined, o.reduced]); return s; }
  };
  const param = { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} };
  const node = () => ({ connect() {}, start() {}, stop() {}, frequency: param, gain: param, Q: {} });
  const ctx = { state: "running", currentTime: 0, sampleRate: 8000, createOscillator() { heard.push([now, "tone"]); return node(); }, createGain: node, createBiquadFilter: node, createBufferSource() { heard.push([now, "paper"]); return node(); }, createBuffer: (_, n) => ({ getChannelData: () => new Float32Array(n) }) };
  vm.runInNewContext(source.replace(/^import .*\n/gm, "").replace(/^export /gm, "") + "\nthis.make = createFeel;", page);
  const feel = page.make({ calm, busy: () => busy, unlock: () => log.push([now, "unlock"]), hush: (level, ms) => log.push([now, "hush", level, ms]), audio: () => muted ? null : { ctx, out: {}, note: midi => heard.push([now, "note", midi]) } });
  const say = name => (...x) => log.push([now, name, ...x]);
  return { feel, run, body, document, window, log, heard, stars, page, say, El, get now() { return now; }, when: name => log.filter(e => e[1] === name).map(e => e[0]), did: name => stars.filter(e => e[1] === name) };
}
const near = (a, b, by = 20) => assert.ok(Math.abs(a - b) <= by, `${a} should be about ${b}`);

test("opening: the words come one by one and nothing lights by itself", () => {
  const s = stage(); s.feel.opening({ root: s.body, to: "Сараа", from: "Бат", onLight: s.say("light"), onLit: s.say("lit"), onEnd: s.say("end") });
  const el = c => s.body.one(c), seen = () => ["fl-to", "fl-line", "fl-seal", "fl-hint"].map(c => el(c).seen);
  assert.deepEqual([el("fl-to").textContent, el("fl-line").textContent, el("fl-hint").textContent], ["Сараа,", "Бат чамд нэг юм бэлджээ.", "Гэрлийг нь чи асаагаарай."]);
  s.run(780); assert.deepEqual(seen(), [false, false, false, false]);
  s.run(40); assert.deepEqual(seen(), [true, false, false, false]);
  s.run(1400); assert.deepEqual(seen(), [true, true, false, false]);
  s.run(1700); assert.deepEqual(seen(), [true, true, true, false]);
  s.run(700); assert.deepEqual(seen(), [true, true, true, true]);
  s.run(600000); assert.equal(s.when("light").length, 0); assert.deepEqual(s.log, []);
});

test("opening: a hold lights it in 1.6 s, stands still, and ends after the names", () => {
  const s = stage(); let formed; s.feel.opening({ root: s.body, to: "Сараа", from: "Бат", onLight: s.say("light"), onLit: done => { formed = done; s.say("lit")(); }, onEnd: s.say("end") });
  s.run(500); s.body.kids[0].fire("pointerdown"); assert.ok(s.body.one("fl-seal").seen, "a touch brings everything at once");
  s.run(500); const t = s.now, seal = s.body.one("fl-seal"); seal.fire("pointerdown");
  assert.equal(s.when("unlock").length, 0, "no sound before the finger lifts");
  s.run(2500); near(s.when("lit")[0], t + 1600 + 420); assert.equal(s.when("lit").length, 1);
  const light = s.log.filter(e => e[1] === "light").map(e => e[2]); assert.equal(light.at(-1), 1); assert.ok(light.every((v, i) => !i || v >= light[i - 1]));
  assert.deepEqual(s.heard, []); assert.equal(s.when("unlock").length, 0);
  s.window.fire("pointerup"); assert.equal(s.when("unlock").length, 1, "sound starts when it lifts, however late");
  s.run(1500); formed(); const f = s.now; s.run(2600); assert.deepEqual(s.when("end"), [f + 2500]); assert.equal(s.body.kids.length, 0);
});

test("opening: a tap, Enter and a screen reader all complete it; the names never hold it up for more than 7 s", () => {
  for (const touch of [seal => { seal.fire("pointerdown"); }, seal => seal.fire("keydown", { key: "Enter" }), seal => seal.fire("click")]) {
    const s = stage(); s.feel.opening({ root: s.body, from: "Бат", onLit: s.say("lit"), onEnd: s.say("end") });
    s.run(5000); const t = s.now; touch(s.body.one("fl-seal")); s.window.fire("pointerup"); s.run(720 + 420 + 40);
    assert.equal(s.when("lit").length, 1); assert.ok(s.when("lit")[0] - t <= 700 + 420 + 40); assert.ok(s.when("unlock").length >= 1);
    s.run(7100); assert.equal(s.when("end").length, 1);
  }
});

test("opening: the demo lights itself, a wrong giver can be turned round, a missing name is left out", () => {
  const s = stage(); s.feel.opening({ root: s.body, to: "Сараа", from: "Бат", auto: 6000, onFlip: s.say("flip"), onLit: s.say("lit") });
  s.run(4000); s.body.one("fl-links").kids[0].fire("click"); s.run(600);
  assert.deepEqual(s.log.map(e => e.slice(1)), [["flip", "Бат", "Сараа"]]); assert.equal(s.body.one("fl-to").textContent, "Бат,"); assert.equal(s.body.one("fl-links").kids[0].textContent, "Би Сараа");
  s.run(5500); assert.equal(s.when("lit").length, 0, "touching the words gives the demo its time back"); s.run(2100); near(s.when("lit")[0], 4000 + 6000 + 1600 + 420, 40);
  const quiet = stage(); quiet.feel.opening({ root: quiet.body }); quiet.run(5000);
  assert.equal(quiet.body.one("fl-to").seen, false); assert.equal(quiet.body.one("fl-line").textContent, "Чамд нэг юм бэлджээ."); assert.equal(quiet.body.one("fl-links").kids[0].seen, false);
});

test("opening: a later visit is only a choice, and hidden pages stand still", () => {
  const s = stage(); s.feel.opening({ root: s.body, again: [{ label: "Захидал", onClick: s.say("letter") }, { label: "Эхнээс нь дахин үзэх", small: true, onClick: s.say("again") }] });
  assert.equal(s.body.one("fl-seal"), undefined); s.run(800); s.body.one("fl-cta").fire("click"); s.run(500);
  assert.deepEqual(s.log.map(e => e[1]), ["unlock", "letter"]); assert.equal(s.body.kids.length, 0);
  const h = stage(); h.feel.opening({ root: h.body, to: "Сараа" }); h.run(500); h.document.hidden = true; h.document.fire("visibilitychange"); h.run(60000);
  assert.equal(h.body.one("fl-to").seen, false); h.document.hidden = false; h.document.fire("visibilitychange"); h.run(320); assert.equal(h.body.one("fl-to").seen, true);
});

const paper = s => { const el = Object.fromEntries(["sealBox", "card", "greet", "body", "sign", "close", "reveal"].map(k => [k, new s.El("div")])); s.body.append(el.sealBox, el.card); el.card.append(el.greet, el.body, el.sign, el.reveal, el.close); return el; };
const lit = el => el.kids.flatMap(k => k.kids || []).filter(k => k.cls?.has("fl-word") && k.style.opacity === "1").length;
const hundred = "Гэрлээ унтраачихаад чамайг хүлээж суухдаа үүнийг бичлээ. Би үгээр хэлэхдээ тааруу гэдгийг чи мэднэ. ".repeat(6).split(" ").slice(0, 84).join(" ") + ".\n\nЦас орох болгонд би чамайг боддог болсон, тэр өдрөөс хойш өдөр бүр. Баярлалаа чамдаа, миний хамгийн сайн найз.";

test("letter: three beats, then paper, greeting, words at the speed of a voice, a name, a button", () => {
  const s = stage(), el = paper(s); s.feel.letter({ ...el, people: { to: "Сараа", from: "Бат" }, text: hundred, onOpen: s.say("open"), onClosed: s.say("closed") });
  assert.deepEqual([el.sealBox.one("fl-over").textContent, el.sealBox.one("fl-under").textContent], ["Чамд бичсэн захидал", "Лацан дээр хуруугаа тавиарай."]);
  assert.deepEqual([el.card.seen, el.close.seen, el.greet.textContent, el.sign.textContent], [false, false, "Хайрт Сараа минь,", "Бат"]);
  s.run(1000); el.sealBox.one("fl-wax").fire("pointerdown"); s.run(1500);
  assert.equal(s.when("vibrate").length, 3); [0, 560, 1000].forEach((b, i) => near(s.when("vibrate")[i], 1000 + b));
  near(s.when("open")[0], 2400); assert.deepEqual(s.log.find(e => e[1] === "hush").slice(2), [0.22, 500]);
  s.run(300); assert.ok(el.card.seen); assert.equal(lit(el.body), 0); s.run(1000); assert.equal(s.heard.filter(h => h[1] === "paper").length, 1); assert.equal(el.body.kids[0].textContent, hundred.trim());
  const from = s.now, words = hundred.split(/\s+/).length; let last = 0; assert.ok(words >= 98 && words <= 104, `${words} words`); while (lit(el.body) < words && s.now < from + 90000) { s.run(100); assert.ok(lit(el.body) >= last); last = lit(el.body); }
  const took = (s.now - from) / 1000; assert.equal(lit(el.body), words); assert.ok(took >= 35 && took <= 55, `${words} words took ${took} s`);
  assert.equal(el.close.seen, false); s.run(1200); assert.ok(el.sign.seen); s.run(1600); assert.ok(el.close.seen);
  el.close.fire("click"); s.run(500); assert.deepEqual(s.log.at(-1).slice(1), ["closed"]); assert.deepEqual(s.log.filter(e => e[1] === "hush").at(-1).slice(2), [1, 2400]); assert.equal(el.card.seen, false);
});

test("letter: a tap shows all of it, a tapped seal does not race, a second reading has no seal", () => {
  const s = stage(), el = paper(s); s.feel.letter({ ...el, people: { to: "Сараа", from: "Бат" }, text: "Хайрт Сараа минь, нэг юм хэлье.\nБат", onClosed: s.say("closed") });
  assert.deepEqual([el.greet.seen, el.sign.seen], [false, false], "she is not greeted twice");
  const seal = el.sealBox.one("fl-wax"); seal.fire("pointerdown"); s.window.fire("pointerup"); seal.fire("click"); s.run(1200);
  assert.equal(s.when("vibrate").length, 2); s.run(800); el.card.fire("click"); s.run(50); assert.equal(lit(el.body), 7);
  s.run(3000); assert.ok(el.close.seen);
  const a = stage(), again = paper(a); a.feel.letter({ ...again, again: true, people: { to: "Сараа", from: "Бат" }, text: "Нэг мөр." });
  a.run(500); assert.equal(again.body.textContent, "Нэг мөр."); assert.ok(again.close.seen && again.greet.seen && again.sign.seen); assert.equal(a.when("vibrate").length, 0);
});

test("tell: the paper goes to the name only for a reader who let it follow the voice, not for one who asked to see it all", () => {
  for (const all of [false, true]) {
    const s = stage(), el = new s.El("div"), ends = []; s.body.append(el); const told = s.feel.tell(el, "Хайрт минь, нэг юм хэлье.", { onDone: followed => ends.push(followed) });
    s.run(300); if (all) told.finish(); s.run(8000); assert.deepEqual(ends, [!all]);
  }
});

test("tell: a long letter never makes anyone wait more than 75 s, a very long one comes by paragraph", () => {
  const part = "Үгүй ээ, би зүгээр л чиний хажууд байхаараа тайвширчихдаг юм. ".repeat(14).trim();
  for (const [text, firstByWord] of [[Array(6).fill(part).join("\n\n"), true], [part.repeat(9), true], [Array(12).fill(part).join("\n\n"), false]]) {
    const s = stage(), el = new s.El("div"); s.body.append(el); s.feel.tell(el, text, { onDone: s.say("done") }); s.run(200);
    assert.equal(lit(el) > 0, firstByWord); s.run(75000); assert.ok(s.page.watcher, "the rest waits for the eye");
    const left = s.page.watcher.list.length; assert.ok(left >= 1); s.page.watcher.fn(s.page.watcher.list.map(target => ({ isIntersecting: true, target }))); s.run(1000 * left + 2000);
    assert.equal(lit(el), text.trim().split(/\s+/).length); assert.equal(s.when("done").length, 1);
  }
});

test("ending: photos, heart, one beat, names, one firework, then silence and one line", () => {
  const start = `${new Date().getFullYear() - 1}-06-15`;
  for (const n of [0, 1, 3, 12, 15]) {
    const s = stage(), photos = [...Array(n)].map(() => ({ naturalWidth: 900, naturalHeight: 1200 })), used = Math.min(12, n);
    s.feel.ending({ root: s.body, photos: [...photos, { naturalWidth: 0, naturalHeight: 0 }], him: "Бат", her: "Сараа", start, actions: [{ label: "Дахин үзэх", onClick: s.say("again") }], onReply: s.say("reply"), onShown: s.say("shown") });
    const step = Math.min(520, 4000 / used), P = used ? 600 + (used - 1) * step + 1400 + 200 * Math.max(0, 5 - used) : 900;
    s.run(P + 11400); const t = name => s.did(name).map(e => Math.round(e[0]));
    assert.equal(t("seed").length, used); assert.ok(t("seed").every(x => x < P)); near(t("heart")[0], P); near(t("write")[0], P + 3200); near(t("launch")[0], P + 5600); assert.equal(t("launch").length, 1);
    const notes = s.heard.filter(h => h[1] === "note"); assert.equal(notes.length, used); if (used) assert.equal(notes.at(-1)[2], 74);
    assert.equal(s.when("vibrate").length, 1); near(s.when("vibrate")[0], P + 1900); assert.deepEqual(s.log.filter(e => e[1] === "hush").map(e => e.slice(2)), [[0.6, 600], [0, 2500]]);
    near(t("pause")[0], P + 9300); assert.ok(s.heard.every(h => h[0] < P + 2000), "nothing sounds in the silence"); assert.equal(s.body.one("fl-days").seen, false); assert.equal(s.when("shown").length, 0);
    s.run(150); assert.equal(s.body.one("fl-days").seen, true); assert.equal(s.body.one("fl-days").textContent, dayWords(start).line); assert.equal(s.when("shown").length, 1); assert.equal(s.body.one("fl-cta").seen, false);
    s.run(4600); assert.equal(s.body.one("fl-cta").textContent, "Хариу бичих"); assert.ok(s.body.one("fl-cta").seen); s.body.one("fl-small").fire("click"); s.run(600); assert.equal(s.body.kids.length, 0); assert.equal(s.when("again").length, 1);
  }
});

test("ending: a tap goes to the line, no date means no line, no names leave the heart, a song keeps its own notes", () => {
  const s = stage({ busy: true }); s.feel.ending({ root: s.body, photos: [{ naturalWidth: 9, naturalHeight: 9 }], onReply() {}, onShown: s.say("shown") });
  s.run(2000); s.body.kids[0].fire("click"); s.body.kids[0].fire("click"); s.run(450);
  assert.equal(s.when("shown").length, 1); assert.deepEqual(s.did("write"), []); assert.equal(s.did("heart").at(-1)[3], true); assert.equal(s.body.one("fl-days").textContent, ""); assert.ok(s.body.one("fl-cta").seen);
  assert.equal(s.heard.length, 0); s.run(30000); assert.equal(s.when("shown").length, 1); assert.equal(s.did("launch").length, 0);
  const p = stage(), e = p.feel.ending({ root: p.body, onShown: p.say("shown") }); p.run(5000); e.pause(); p.run(60000); assert.equal(p.when("shown").length, 0); e.resume(); p.run(900 + 11500 - 5000 + 20); assert.equal(p.when("shown").length, 1);
});

test("calm, without sound and without vibration it runs from the first touch to the last line", () => {
  const s = stage({ calm: true, muted: true, vibrates: false }), el = paper(s);
  s.feel.opening({ root: s.body, to: "Сараа", from: "Бат", onLight: s.say("light"), onLit: done => { s.say("lit")(); done(); }, onEnd: s.say("end") });
  s.run(400); assert.ok(s.body.one("fl-seal").seen); s.body.one("fl-seal").fire("pointerdown"); s.run(100); assert.equal(s.when("lit").length, 1); assert.equal(s.when("light").length, 0); s.run(2600); assert.equal(s.when("end").length, 1);
  s.feel.letter({ ...el, people: { to: "Сараа", from: "Бат" }, text: hundred, onClosed: s.say("closed") }); el.sealBox.one("fl-wax").fire("pointerdown"); s.run(1400); assert.equal(lit(el.body), hundred.split(/\s+/).length);
  s.run(3000); el.close.fire("click"); s.run(500); assert.equal(s.when("closed").length, 1);
  s.feel.ending({ root: s.body, him: "Бат", her: "Сараа", start: "2024-12-01", photos: [{ naturalWidth: 9, naturalHeight: 9 }], onShown: s.say("shown") }); const t = s.now;
  assert.equal(s.did("heart").length, 1); assert.equal(s.did("write").length, 1); s.run(2500); near(s.when("shown")[0], t + 1200); assert.deepEqual(s.heard, []); assert.equal(s.did("seed").length + s.did("launch").length, 0);
  s.feel.destroy(); assert.equal(s.body.all("fl-end").length, 0);
});

/* ---------- what fingers really do ---------- */
test("a finger that stays too long: its late click opens nothing else, any finger counts", () => {
  const s = stage(), el = paper(s); s.feel.letter({ ...el, people: {}, text: hundred }); s.run(500); const seal = el.sealBox.one("fl-wax");
  seal.fire("pointerdown", { pointerId: 7, isPrimary: false }); s.window.fire("pointerup", { pointerId: 3 }); assert.equal(s.when("unlock").length, 0, "another finger is another finger");
  s.run(3500); s.window.fire("pointerup", { pointerId: 7 }); assert.equal(s.when("unlock").length, 1);
  let stopped = 0; const click = () => s.window.fire("click", { isTrusted: true, stopPropagation() { stopped++; } }); s.window.fire("click", { stopPropagation() { stopped++; } }); assert.equal(stopped, 0, "a template may click for itself"); click(); assert.equal(stopped, 1); s.run(500); click(); assert.equal(stopped, 1, "only the click of that touch");
  assert.ok(lit(el.body) > 0 && lit(el.body) < 20, "the letter still arrives word by word");
});

test("two taps are one: choices, a turned name, new data after the light is on", () => {
  const s = stage(); s.feel.opening({ root: s.body, again: [{ label: "Захидал", onClick: s.say("letter") }] }); s.run(800); const b = s.body.one("fl-cta"); b.fire("click"); s.run(150); b.fire("click"); s.run(900); assert.equal(s.when("letter").length, 1);
  const f = stage(), o = f.feel.opening({ root: f.body, to: "Сараа", from: "Бат", onFlip: f.say("flip"), onLit: f.say("lit") }); f.run(5000); const flip = f.body.one("fl-links").kids[0]; flip.fire("click"); f.run(150); flip.fire("click"); f.run(600);
  assert.equal(f.when("flip").length, 1); assert.equal(f.body.one("fl-to").textContent, "Бат,");
  f.body.one("fl-seal").fire("pointerdown"); f.run(2200); assert.equal(f.when("lit").length, 1); o.rename("Номин", "Бат"); f.run(600); assert.equal(f.body.one("fl-to").seen, false, "the words do not come back over the lit palace"); assert.equal(f.body.one("fl-to").textContent, "Номин,");
  const e = stage(); e.feel.ending({ root: e.body, actions: [{ label: "Дахин үзэх", onClick: e.say("again") }], onShown: e.say("shown") }); e.run(300); e.body.kids[0].fire("click"); e.run(400); assert.equal(e.when("shown").length, 0, "the second tap on «Уншлаа» does not skip the ending");
  e.run(1500); e.body.kids[0].fire("click"); e.run(1500); assert.equal(e.when("shown").length, 1); const again = e.body.one("fl-small"); again.fire("click"); e.run(200); again.fire("click"); e.run(900); assert.equal(e.when("again").length, 1);
});

test("called twice there is still one letter and one ending", () => {
  const s = stage(), el = paper(s), options = { ...el, again: true, people: {}, text: "Нэг мөр.", onClosed: s.say("closed") }; s.feel.letter(options); s.run(100); s.feel.letter(options); s.run(500); el.close.fire("click"); s.run(900); assert.equal(s.when("closed").length, 1);
  s.feel.ending({ root: s.body, onShown: s.say("shown") }); s.feel.ending({ root: s.body, onShown: s.say("shown") }); assert.equal(s.body.all("fl-end").length, 1); s.run(13000); assert.equal(s.when("shown").length, 1);
});

test("a long letter loses no paragraph and leaves no empty page", () => {
  const text = Array.from({ length: 300 }, (_, i) => `Мөр ${i} чамд бичсэн нэг юм.`).join("\n"), all = text.split(/\s+/).length, see = s => s.page.watcher.fn(s.page.watcher.list.map(target => ({ isIntersecting: true, target })));
  const a = stage(), el = new a.El("div"); a.body.append(el); const told = a.feel.tell(el, text, { onDone: a.say("done") }); see(a); a.run(1000); assert.ok(lit(el) < 30); told.finish(); a.run(400); assert.equal(lit(el), all); assert.equal(a.when("done").length, 1);
  const b = stage(), far = new b.El("div"); b.body.append(far); b.feel.tell(far, text, {}); far.all("fl-word").slice(0, -12).forEach(w => { w.getBoundingClientRect = () => ({ top: -90, bottom: -70 }); }); see(b); b.run(800); assert.equal(lit(far), all, "what was scrolled past is there at once");
  const c = stage(), loud = new c.El("div"); c.body.append(loud); c.feel.tell(loud, "Хайртаа" + "а".repeat(300) + " чи минь.", {}); c.run(1800); assert.equal(lit(loud), 3, "one endless word is no reason to wait");
});

test("ending: half a picture is not shown, a second pause changes nothing, a tap and destroy leave no stars", () => {
  const s = stage(); s.feel.ending({ root: s.body, photos: [{ naturalWidth: 900, naturalHeight: 600, complete: false }, { videoWidth: 9, videoHeight: 9, readyState: 1 }, { videoWidth: 9, videoHeight: 9, readyState: 4 }, null] }); s.run(1000); assert.equal(s.body.all("fl-photo").length, 1);
  s.run(1000); s.body.kids[0].fire("click"); s.run(100); s.feel.destroy(); assert.equal(s.did("destroy").length, s.did("made").length); assert.equal(s.did("made").length, 2);
  const p = stage(), e = p.feel.ending({ root: p.body }), moving = { playState: "running", pause() { this.playState = "paused"; }, play() { this.playState = "running"; } }; p.body.kids[0].getAnimations = () => [moving]; e.pause(); e.pause(); e.resume(); assert.equal(moving.playState, "running");
});

test("destroy leaves nothing running", () => {
  const h = stage(), held = new h.El("button"); h.body.append(held); h.feel.hold(held, { ms: 600, onDone: h.say("done") }); held.fire("pointerdown"); h.run(100); h.feel.destroy(); h.window.fire("pointerup"); h.run(2000); assert.deepEqual(h.log, [], "a hold of the template's own, too");
  const s = stage(), el = paper(s); s.feel.opening({ root: s.body, to: "Сараа", onLit: s.say("lit"), onEnd: s.say("end") }); s.feel.letter({ ...el, text: hundred, people: {} }); s.feel.ending({ root: s.body, onShown: s.say("shown") });
  s.run(100); s.body.one("fl-seal").fire("pointerdown"); s.run(300); s.feel.destroy(); const before = s.log.length; s.run(60000); assert.deepEqual(s.log.slice(before), []); assert.equal(s.body.kids.length, 2);
});

/* ---------- the stars ---------- */
test("stars: photos and heart share one sky and never exceed its limit; calm draws the finished heart", () => {
  const make = options => {
    let dots = [], frames = [], now = 0;
    const ctx = new Proxy({}, { get: (_, k) => k === "drawImage" ? (i, x, y, w) => dots.push([x + w / 2, y + w / 2]) : k === "getImageData" ? (x, y, w, h) => ({ data: new Uint8Array(w * h * 4).fill(255) }) : k === "measureText" ? t => ({ width: t.length * 50 }) : k === "createRadialGradient" ? () => ({ addColorStop() {} }) : () => {}, set: () => true });
    const canvas = { getContext: () => ctx, getBoundingClientRect: () => ({ width: 390, height: 844 }) };
    const g = { window: { devicePixelRatio: 1 }, document: { createElement: () => ({ getContext: () => ctx }), addEventListener() {}, removeEventListener() {}, hidden: false }, addEventListener() {}, removeEventListener() {}, requestAnimationFrame: f => frames.push(f), cancelAnimationFrame() { frames = []; } };
    const before = Object.fromEntries(Object.keys(g).map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)])); Object.assign(globalThis, g);
    const back = () => { for (const k in before) if (before[k]) Object.defineProperty(globalThis, k, before[k]); else delete globalThis[k]; };
    const stars = createStarNames(canvas, options); now = performance.now();
    return { stars, back, look: (count = 1) => { for (let i = 0; i < count; i++) { dots = []; const f = frames; frames = []; now += 50; f.forEach(fn => fn(now)); } return dots; } };
  };
  const a = make({ reduced: false, maxStars: 200 });
  try {
    a.stars.seed(0.5, 0.5); assert.equal(a.look(4).length, 46); for (let i = 0; i < 9; i++) a.stars.seed(0.3, 0.4); assert.equal(a.look(4).length, 200);
    a.stars.heart({ centerY: 0.4, size: 200 }); const heart = a.look(60); assert.equal(heart.length, 200);
    const xs = heart.map(p => p[0]), ys = heart.map(p => p[1]); near(Math.min(...xs), 95, 8); near(Math.max(...xs), 295, 8); assert.ok(Math.min(...ys) > 844 * 0.4 - 120 && Math.max(...ys) < 844 * 0.4 + 120);
    a.stars.write("Бат & Сараа"); assert.equal(a.look(60).length, 200); a.stars.destroy();
  } finally { a.back(); }
  const b = make({ reduced: true });
  try { b.stars.seed(0.5, 0.5); assert.equal(b.look().length, 0); b.stars.heart(); assert.ok(b.look().length > 300); } finally { b.back(); }
});

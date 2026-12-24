// The studio's rules, extracted from StudioEditor in Phase 5: links from names, validation, presets, batch upload slots.
import test from "node:test";
import assert from "node:assert/strict";
import * as L from "../src/components/studio/logic.ts";
import * as C from "../src/components/studio/constants.ts";

const frames = (filled = []) => Array.from({ length: 12 }, (_, i) => ({
  title: `Дурсамж #${i + 1}`, date: "2024-01-01", desc: "DEFAULT", mediaType: filled.includes(i) ? "image" : null, mediaUrl: filled.includes(i) ? `/api/media/${i}.png` : "",
}));
const draft = over => ({ v: 2, id: "m", tier: "2d", slug: "bat-saraa", him: "Бат", her: "Сараа", start: "2024-01-01", letter: "x".repeat(30), creatorRole: "him", giftMode: false, look: {}, frames: frames(), sculpt: [], ...over });

test("names become a latin link", () => {
  assert.equal(L.cyrillicToLatinSlug("Өлзий Хүслэн"), "ulzii-khuslen");
  assert.equal(L.cyrillicToLatinSlug("  Бат!! "), "bat");
  assert.equal(L.autoSlug("Бат", "Сараа"), "bat-saraa");
});

test("renaming: the link follows the names until edited by hand", () => {
  assert.equal(L.renameCouple(draft(), "him", "Дорж").slug, "dorj-saraa");
  assert.equal(L.renameCouple(draft({ slug: "" }), "her", "Номин").slug, "bat-nomin");
  const custom = L.renameCouple(draft({ slug: "our-story" }), "him", "Дорж");
  assert.equal(custom.slug, "our-story");
  assert.equal(custom.him, "Дорж");
});

test("edit tokens: unambiguous alphabet, 26 characters (130 bits), different each time", () => {
  const a = L.newEditToken(), b = L.newEditToken();
  assert.match(a, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{26}$/);
  assert.notEqual(a, b);
  assert.match(L.newMuseumId(), /^mus_\d+_[a-z0-9]{1,5}$/);
});

test("nothing is written under a photo before the couple writes it, and each photo has its own question", () => {
  const fs = C.createDefaultFrames();
  assert.equal(fs.length, 12);
  assert.ok(fs.every(f => !f.title && !f.desc && !f.date && !f.mediaUrl));
  assert.equal(new Set([0, 1, 2].map(C.photoQuestion)).size, 3);
  assert.equal(C.photoQuestion(3), C.photoQuestion(0));
});

test("help with the letter is added after what is written, and never pushes anything out", () => {
  const own = "Номин минь, өнөөдөр цас орж байна.";
  let letter = own;
  for (const piece of C.LETTER_STARTS.slice(0, 2)) letter = L.addToLetter(letter, piece, 20000);
  assert.ok(letter.startsWith(own));
  assert.equal(letter.split("\n").length, 3, "each piece begins a line of its own");
  assert.ok(letter.endsWith(C.LETTER_STARTS[1]), "the cursor can go on right after it");
  assert.equal(L.addToLetter("", C.LETTER_STARTS[0], 20000), C.LETTER_STARTS[0]);
  assert.equal(L.addToLetter(own, C.LETTER_PRESETS[0].text, own.length + 10), null, "a piece that does not fit is not cut");
  assert.ok(C.LETTER_STARTS.every(p => !/[.!?]\s*$/.test(p) || p.length < 40), "a start is not a whole letter");
});

test("patchFrame changes one frame and keeps the others' identity (memoised cards skip them)", () => {
  const d = draft();
  const next = L.patchFrame(d, 3, { title: "new" });
  assert.equal(next.frames[3].title, "new");
  assert.notEqual(next.frames, d.frames);
  for (let i = 0; i < 12; i++) if (i !== 3) assert.equal(next.frames[i], d.frames[i]);
});

test("publish checklist", () => {
  assert.deepEqual(L.publishChecklist(draft()).map(c => c.ok), [true, true, true, false]);
  const ready = draft({ frames: frames([0]) });
  assert.ok(L.publishChecklist(ready).every(c => c.ok));
  assert.match(L.publishChecklist(ready)[3].label, /1 \/ 12/);
  assert.ok(L.publishChecklist(draft({ letter: "Хайртай шүү." }))[2].ok, "a short letter is a letter");
  assert.deepEqual(L.publishChecklist(draft({ him: " ", letter: " ", start: "" })).map(c => [c.ok, c.fixStep]), [[false, 2], [false, 2], [false, 2], [false, 3]]);
});

test("batch upload goes into empty frames in order, at most 12", () => {
  assert.deepEqual(L.batchTargets(frames([0, 2]), 3), [1, 3, 4]);
  assert.deepEqual(L.batchTargets(frames(), 20).length, 12);
  assert.deepEqual(L.batchTargets(frames([...Array(12).keys()]), 5), []);
});

test("a broken line is told in our words, never in the browser's English", () => {
  const lost = "Интернэтээ шалгаарай.";
  assert.equal(L.ourWords(new Error("Энэ хаягийг өөр хосууд авсан байна."), lost), "Энэ хаягийг өөр хосууд авсан байна.");
  // Chrome, Safari, Firefox; an answer that is a web page; a request that took too long
  for (const err of [new TypeError("Failed to fetch"), new TypeError("Load failed"), new TypeError("NetworkError when attempting to fetch resource."), new SyntaxError("Unexpected token '<'"), new DOMException("signal timed out", "TimeoutError"), new Error(""), "x", null]) assert.equal(L.ourWords(err, lost), lost, String(err));
});

test("sample words are never called done, and never hold the gift up either", () => {
  const items = L.publishChecklist(draft({ frames: [{ mediaUrl: "/a.webp" }] }), ["нэр", "захидал"]);
  assert.deepEqual(items.map(i => [i.ok, Boolean(i.sample)]), [[true, true], [true, false], [true, true], [true, false]]);
  const empty = L.publishChecklist(draft({ him: "", her: "", start: "", frames: [] }));
  assert.deepEqual(empty.slice(0, 2).map(i => i.ok), [false, false], "a builder nobody has written in is not ready");
});

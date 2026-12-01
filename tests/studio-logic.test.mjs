// The studio's rules, extracted from StudioEditor in Phase 5: links from names, validation, presets, batch upload slots.
import test from "node:test";
import assert from "node:assert/strict";
import * as L from "../src/components/studio/logic.ts";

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

test("edit tokens: unambiguous alphabet, at least 10 characters (Phase 4 raises it to 26), different each time", () => {
  const a = L.newEditToken(), b = L.newEditToken();
  assert.match(a, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10,26}$/);
  assert.notEqual(a, b);
  assert.match(L.newMuseumId(), /^mus_\d+_[a-z0-9]{1,5}$/);
});

test("fine-art presets fill only untouched frames", () => {
  const fs = frames();
  fs[1] = { ...fs[1], title: "Манай аялал", desc: "өөрийн үг" };
  const out = L.fillFineArt(fs, [{ title: "P1", desc: "D1" }, { title: "P2", desc: "D2" }], "DEFAULT");
  assert.deepEqual([out[0].title, out[0].desc], ["P1", "D1"]);
  assert.deepEqual([out[1].title, out[1].desc], ["Манай аялал", "өөрийн үг"]);
  assert.deepEqual([out[2].title, out[2].desc], ["P1", "D1"], "presets repeat in order");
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
  assert.deepEqual(L.publishChecklist(draft({ him: " ", letter: "short", start: "" })).map(c => [c.ok, c.fixStep]), [[false, 2], [false, 2], [false, 2], [false, 3]]);
});

test("batch upload goes into empty frames in order, at most 12", () => {
  assert.deepEqual(L.batchTargets(frames([0, 2]), 3), [1, 3, 4]);
  assert.deepEqual(L.batchTargets(frames(), 20).length, 12);
  assert.deepEqual(L.batchTargets(frames([...Array(12).keys()]), 5), []);
});

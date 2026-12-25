// «Хосууд / Найзууд»: one answer changes the words and the gestures of a gift, and nothing else. A gift without it stays a couple's.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { matchesMuseumContract, personOf } from "../src/lib/museum-contract.mjs";
import { arePals, palWords } from "../src/lib/feel.mjs";
import { skyShape } from "../src/lib/star-names.mjs";
import * as L from "../src/components/studio/logic.ts";
import * as C from "../src/components/studio/constants.ts";
import { anyTwo, nameLabels } from "../src/lib/couple-names.ts";

const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const museum = (extra = {}) => ({
  v: 2, id: "mus_bond", tier: "2d", slug: "bat-saraa", him: "Бат", her: "Сараа", start: "", letter: "", creatorRole: "him", giftMode: false,
  look: { skinHim: 2, skinHer: 1, hairHim: 0, hairHer: 1, dress: 3, suit: 4 },
  frames: Array.from({ length: 12 }, () => ({ title: "", date: "", desc: "", mediaType: null, mediaUrl: "" })),
  sculpt: Array.from({ length: 3 }, () => ({ title: "", sub: "", desc: "" })), ...extra,
});
const GOOD = [museum(), museum({ bond: "couple" }), museum({ bond: "friends" }),
  museum({ tier: "3d", bond: "friends", cast: "mm" }), museum({ tier: "3d", bond: "friends", cast: "ff" })];
const BAD = ["family", "", null, true, ["friends"]].map(bond => museum({ bond }))
  .concat(["mf", "", null, true, ["mm"]].map(cast => museum({ tier: "3d", bond: "friends", cast })));

test("the contract knows two answers and no other; old gifts have none", () => {
  for (const doc of GOOD) assert.equal(matchesMuseumContract(doc), true, String(doc.bond));
  for (const doc of BAD) assert.equal(matchesMuseumContract(doc), false, String(doc.bond));
  assert.deepEqual(GOOD.map(d => arePals(d)), [false, false, true, true, true]);
});

test("the SQL check agrees with the contract", async () => {
  const d = new PGlite();
  await d.exec("create role anon; create role authenticated; create role service_role;");
  for (const f of ["schema.sql", "migrations/003_payment_attempts.sql", "migrations/004_confirm_attach_race.sql", "migrations/005_media.sql", "migrations/006_security.sql",
    "migrations/007_atomic_save.sql", "migrations/008_character_avatar.sql", "migrations/016_bond.sql", "migrations/017_cast.sql"]) await d.exec(read("supabase/" + f));
  const ok = async doc => (await d.query("select public.valid_museum_config($1::jsonb) ok", [JSON.stringify(doc)])).rows[0].ok;
  for (const doc of GOOD) assert.equal(await ok(doc), true, String(doc.bond));
  for (const doc of BAD) assert.equal(await ok(doc), false, String(doc.bond));
});

test("only our own sample letter follows the answer; a written letter never changes", () => {
  const sample = C.DEFAULT_LETTER, start = museum({ letter: sample });
  const pals = L.withBond(start, "friends", sample);
  assert.equal(pals.bond, "friends"); assert.equal(pals.letter, L.PAL_SAMPLE_LETTER);
  assert.doesNotMatch(pals.letter, /хайр|үнс|тэвэр/i);
  assert.equal(L.withBond(pals, "couple", sample).letter, sample);
  assert.equal(L.withBond(museum({ letter: "Миний үг." }), "friends", sample).letter, "Миний үг.");
});

test("friends' words lose the romance, neutral words stay whole", () => {
  for (const words of ["Хайрт минь", "Бидний хайр", "Гар гараасаа хөтлөөд"]) assert.doesNotMatch(palWords(words), /хайр|хөтл/i, words);
  for (const words of ["Зургийн хайрцаг", "Цас орж байна"]) assert.equal(palWords(words), words);
});

test("the sky draws a heart for a couple and a five-pointed star for friends", () => {
  const far = star => Array.from({ length: 360 }, (_, i) => Math.hypot(...skyShape((i / 360) * Math.PI * 2, star)));
  for (const star of [false, true]) assert.ok(far(star).every(r => Number.isFinite(r) && r < 40));
  const r = far(true), peaks = r.filter((v, i) => v > r[(i + 359) % 360] && v >= r[(i + 1) % 360]).length;
  assert.equal(peaks, 5);
  assert.notDeepEqual(far(false), r);
});

test("two friends may both be men or both women; a couple never changes, and the two are never dressed alike at first", () => {
  const look = { ...museum().look, suit: 0, dress: 0 }, who = (bond, cast) => ["him", "her"].map(role => personOf({ bond, cast, look }, role));
  for (const [bond, cast] of [[undefined, undefined], ["couple", "mm"], ["couple", "ff"], ["friends", undefined]]) {
    assert.deepEqual(who(bond, cast).map(p => p.fem), [false, true]);
    assert.deepEqual(who(bond, cast).map(p => p.wear), [0, 0]);
  }
  for (const [cast, fem] of [["mm", false], ["ff", true]]) {
    const [a, b] = who("friends", cast);
    assert.deepEqual([a.fem, b.fem], [fem, fem]);
    assert.notEqual(a.wear, b.wear, cast);
  }
});

test("every garment that can be chosen is one the wardrobe has", () => {
  for (const cast of [undefined, "mm", "ff"]) for (const role of ["him", "her"]) for (let i = 0; i < 8; i++) {
    const p = personOf({ bond: "friends", cast, look: { suit: i % 6, dress: i } }, role), all = p.fem ? C.DRESS_SWATCHES : C.SUIT_SWATCHES;
    assert.ok(p.wardrobe.every(at => all[at]), `${cast} ${role}`);
    assert.ok(p.wardrobe.includes(p.wear), `${cast} ${role} ${i}`);
  }
});

test("the names are asked without man and woman only where nobody is drawn wrong", () => {
  const friends = { bond: "friends" };
  assert.equal(anyTwo({ ...friends, tier: "1d" }), true);
  assert.equal(anyTwo({ ...friends, tier: "3d" }), false);
  assert.equal(anyTwo({ ...friends, tier: "3d", cast: "ff" }), true);
  assert.equal(anyTwo({ ...friends, tier: "2d", cast: "ff" }), false, "2D still walks as a man and a woman");
  assert.match(nameLabels({ ...friends, tier: "3d", cast: "mm" }).her, /найз/);
  assert.match(nameLabels({ bond: "couple", tier: "3d" }).her, /Бүсгүй/);
});

test("going back to a couple forgets who the friends were", () => {
  const gift = museum({ tier: "3d", bond: "friends", cast: "ff" });
  assert.equal(L.withBond(gift, "couple", "").cast, undefined);
  assert.equal(L.withBond(gift, "friends", "").cast, "ff");
});

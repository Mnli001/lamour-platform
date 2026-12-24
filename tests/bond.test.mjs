// «Хосууд / Найзууд»: one answer changes the words and the gestures of a gift, and nothing else. A gift without it stays a couple's.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { matchesMuseumContract } from "../src/lib/museum-contract.mjs";
import { arePals, palWords } from "../src/lib/feel.mjs";
import { skyShape } from "../src/lib/star-names.mjs";
import * as L from "../src/components/studio/logic.ts";
import * as C from "../src/components/studio/constants.ts";

const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const museum = (extra = {}) => ({
  v: 2, id: "mus_bond", tier: "2d", slug: "bat-saraa", him: "Бат", her: "Сараа", start: "", letter: "", creatorRole: "him", giftMode: false,
  look: { skinHim: 2, skinHer: 1, hairHim: 0, hairHer: 1, dress: 3, suit: 4 },
  frames: Array.from({ length: 12 }, () => ({ title: "", date: "", desc: "", mediaType: null, mediaUrl: "" })),
  sculpt: Array.from({ length: 3 }, () => ({ title: "", sub: "", desc: "" })), ...extra,
});
const GOOD = [museum(), museum({ bond: "couple" }), museum({ bond: "friends" })];
const BAD = ["family", "", null, true, ["friends"]].map(bond => museum({ bond }));

test("the contract knows two answers and no other; old gifts have none", () => {
  for (const doc of GOOD) assert.equal(matchesMuseumContract(doc), true, String(doc.bond));
  for (const doc of BAD) assert.equal(matchesMuseumContract(doc), false, String(doc.bond));
  assert.deepEqual(GOOD.map(d => arePals(d)), [false, false, true]);
});

test("the SQL check agrees with the contract", async () => {
  const d = new PGlite();
  await d.exec("create role anon; create role authenticated; create role service_role;");
  for (const f of ["schema.sql", "migrations/003_payment_attempts.sql", "migrations/004_confirm_attach_race.sql", "migrations/005_media.sql", "migrations/006_security.sql",
    "migrations/007_atomic_save.sql", "migrations/008_character_avatar.sql", "migrations/016_bond.sql"]) await d.exec(read("supabase/" + f));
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

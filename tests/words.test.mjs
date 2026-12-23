// What people read. A case ending is never glued to a name, an address or a number that changes: «Сараа-ийн» is not a word.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const files = [...(await readdir(new URL("src/", root), { recursive: true })).filter(f => /\.(tsx?|mjs)$/.test(f) && !/admin|telegram/i.test(f)).map(f => `src/${f}`), ...["1d", "2d", "3d"].map(t => `public/templates/${t}.html`)];
const texts = await Promise.all(files.map(async f => [f, await readFile(new URL(f, root), "utf8")]));

test("no ending is glued to something that changes", () => {
  const glued = /\}-(ийн|ын|ийг|ыг|д|т|аас|ээс|оос|өөс|тай|тэй|той|аар|ээр)(?![а-яөүё])|(?:partnerName|coupleNames)\(\)\s*\+\s*['"`]-/g;
  const found = texts.flatMap(([f, text]) => [...text.matchAll(glued)].map(m => `${f}: …${text.slice(m.index - 40, m.index + 20)}`));
  assert.deepEqual(found, []);
});

test("one thing has one name, and nobody is promised what is not there", () => {
  for (const [f, text] of texts) for (const gone of ["Хостойгоо", "бүтэн хувилбарт", "дуу хоолойгоор ярилцана", "минутад бүтээнэ", "Эмэгтэйнхтэйгээ", "Чатандаа", "линк", "Микрофон зөвшөөрөл"]) assert.ok(!text.includes(gone), `${f}: «${gone}»`);
});

import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const designs = await readFile(new URL("src/lib/gift-card-designs.ts", root), "utf8");

test("every gift card has its own name, and every picture it is drawn from is there", async () => {
  const list = designs.slice(designs.indexOf("export const CARDS"));
  const ids = [...list.matchAll(/\{ id: "(\w+)", label: "([^"]+)"/g)];
  assert.ok(ids.length >= 14);
  assert.equal(new Set(ids.map((m) => m[1])).size, ids.length);
  assert.equal(new Set(ids.map((m) => m[2])).size, ids.length);
  const pictures = [
    ...["1d", "2d", "3d"].flatMap((t) => [`live-${t}-tall-lit.webp`, `live-${t}-wide-lit.webp`]),
    ...[...list.matchAll(/flower\("(\w+)"\)/g)].map((m) => `flower-${m[1]}.webp`),
  ];
  for (const p of pictures) await access(new URL(`public/hero/${p}`, root));
});

test("the home page shows every gift card under the name it is chosen by", async () => {
  const home = await readFile(new URL("src/components/landing/GiftCards.tsx", root), "utf8");
  const list = designs.slice(designs.indexOf("export const CARDS"));
  const chosen = [...list.matchAll(/\{ id: "(\w+)", label: "([^"]+)"/g)].map((m) => `${m[1]} ${m[2]}`);
  const shown = [...home.matchAll(/^ {2}(\w+): \{ label: "([^"]+)"/gm)].map((m) => `${m[1]} ${m[2]}`);
  assert.deepEqual(shown.sort(), chosen.sort());
});

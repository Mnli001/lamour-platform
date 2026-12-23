import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const lib = await readFile(new URL("src/lib/light-flower.mjs", root), "utf8");
const page = await readFile(new URL("public/templates/2d.html", root), "utf8");
const section = await readFile(new URL("src/components/landing/UnfadingFlowerSection.tsx", root), "utf8");

test("the 2D gift carries the same bouquet as the landing page", () => {
  const [, inside] = page.match(/\/\* BEGIN LIGHT FLOWER \*\/\n([\s\S]*?)\/\* END LIGHT FLOWER \*\//) ?? [];
  assert.ok(inside, "the LIGHT FLOWER marks are missing from 2d.html");
  assert.equal(inside.trim(), lib.replace(/^export /gm, "").trim());
});

test("the bouquet has a still picture for browsers without WebGL2 and a calm mode", async () => {
  for (const kind of ["rose", "peony", "tulip"]) {
    const still = await readFile(new URL(`public/hero/flower-${kind}.webp`, root));
    assert.equal(still.toString("latin1", 8, 12), "WEBP");
  }
  // The landing section shows all three; the gift opens with roses, without a menu before the first word.
  assert.match(section, /\/hero\/flower-\$\{kind\}\.webp/);
  assert.ok(page.includes("/hero/flower-rose.webp"), "2d.html does not use the still rose");
  assert.match(section, /prefers-reduced-motion: reduce/);
  assert.match(section, /if \(stillOnly\(\)\) \{\s*setFlat\(true\);/);
  assert.match(page, /still: calm\b/);
});

test("the landing section says the bouquet belongs to the 2D museum", () => {
  assert.match(section, /2D музейн үүдэнд хайртыг чинь угтана\./);
  assert.doesNotMatch(section, /холбоосоо нээх бүрт/);
  // The gift has no flower menu, so the page may not promise one.
  assert.doesNotMatch(section, /цэцгээ өөрөө сонгож болно/);
});

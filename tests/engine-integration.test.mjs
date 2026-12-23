import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync("public/templates/3d.html", "utf8");

test("3d.html: the new engine is opt-in only; published gifts keep the classic world", () => {
  assert.match(html, /const ENGINE_MODE = new URLSearchParams\(location\.search\)\.get\('engine'\) === '1';/);
  assert.match(html, /if \(ENGINE_MODE\) return startEngineMode\(\);/);
  // the flag is checked right after the gift data is known; everything after it is the classic boot path
  assert.match(html, /await loadData\(\);\s+refreshNames\(\);\s+if \(ENGINE_MODE\) return startEngineMode\(\);/);
  const boot = html.slice(html.indexOf("if (ENGINE_MODE) return startEngineMode();"));
  assert.ok(boot.indexOf("document.fonts.load") > 0 && boot.indexOf("document.fonts.load") < boot.indexOf("initRenderer();"));
  // the engine gets the gift's own data object; nothing is written back to it
  assert.match(html, /startPalace\(\{ world: q\.get\('world'\) \|\| undefined, gift: data, media: i => urls\[i\] \|\| null/);
});

test("engine entry: app.js exports startPalace and loads three through the vendored copy", () => {
  const app = fs.readFileSync("public/templates/engine/app.js", "utf8");
  assert.match(app, /export async function startPalace\(opts = \{\}\)/);
  assert.match(html, /three: '\.\/engine\/vendor\/three\/build\/three\.module\.min\.js'/);
  assert.ok(fs.existsSync("public/templates/engine/vendor/three/build/three.module.min.js"));
});

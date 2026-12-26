import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import vm from "node:vm";

const root = fileURLToPath(new URL("../", import.meta.url)), run = promisify(execFile), tiers = ["1d", "2d", "3d"];
const begin = "/* BEGIN LAMOUR HOST */", end = "/* END LAMOUR HOST */", parts = ["museum-contract", "star-names", "feel"].map(n => `src/lib/${n}.mjs`);
const block = html => html.slice(html.indexOf(begin), html.indexOf(end) + end.length);

/** The script works in a copy with three tiny pages: the real templates are never written by a test. */
async function desk(use) {
  const dir = await mkdtemp(join(tmpdir(), "lamour-sync-"));
  try {
    await mkdir(join(dir, "public/templates"), { recursive: true });
    for (const file of [...parts, "src/lib/fun-dance.mjs", "scripts/sync-templates.mjs", "scripts/template-host.js"]) await cp(join(root, file), join(dir, file));
    const page = tier => join(dir, `public/templates/${tier}.html`), blank = tier => `<p>${tier}</p><script>\n${begin}\nold\n${end}\nconst Audio = 1, wait = 2;</script>`;
    for (const tier of tiers) await writeFile(page(tier), blank(tier));
    await use({ dir, blank, read: tier => readFile(page(tier), "utf8"), sync: (...args) => run(process.execPath, [join(dir, "scripts/sync-templates.mjs"), ...args]) });
  } finally { await rm(dir, { recursive: true, force: true }); }
}

test("one name changes one template, no name changes all three", () => desk(async ({ blank, read, sync }) => {
  await sync("1d");
  assert.notEqual(await read("1d"), blank("1d")); assert.equal(await read("2d"), blank("2d")); assert.equal(await read("3d"), blank("3d"));
  await sync();
  const made = await Promise.all(tiers.map(read));
  assert.equal(block(made[0]), block(made[1])); assert.equal(block(made[1]), block(made[2]));
  made.forEach((html, i) => { assert.ok(html.startsWith(`<p>${tiers[i]}</p>`)); assert.ok(html.endsWith("const Audio = 1, wait = 2;</script>")); });
  await sync(); assert.deepEqual(await Promise.all(tiers.map(read)), made, "a second run changes nothing");
}));

test("the dance goes only into a page that has its marks", () => desk(async ({ dir, read, sync }) => {
  await writeFile(join(dir, "public/templates/2d.html"), `<script>\n/* BEGIN LAMOUR DANCE */\n/* END LAMOUR DANCE */\n${begin}\nold\n${end}</script>`);
  await sync(); assert.match(await read("2d"), /BEGIN LAMOUR DANCE \*\/\n[\s\S]*const funPose = [\s\S]*END LAMOUR DANCE/);
  for (const tier of ["1d", "3d"]) assert.doesNotMatch(await read(tier), /funPose/);
  const made = await read("2d"); await sync(); assert.equal(await read("2d"), made, "a second run changes nothing");
}));

test("an unknown name stops before anything is written", () => desk(async ({ blank, read, sync }) => {
  await assert.rejects(sync("1d", "4d"), /Unknown template: 4d/);
  for (const tier of tiers) assert.equal(await read(tier), blank(tier));
}));

test("the shared block is one plain script that meets no name of a template", () => desk(async ({ read, sync }) => {
  await sync("2d"); const shared = block(await read("2d"));
  assert.doesNotMatch(shared, /^(import|export) /m);
  const order = ["matchesMuseumContract", "createStarNames", "giftPeople", "createFeel", "createMuseumHost"].map(n => shared.indexOf(`function ${n}(`));
  assert.ok(order.every((at, i) => at > (order[i - 1] ?? 0)), "contract, stars, feel, host");
  for (const tier of tiers) {
    const html = await readFile(join(root, `public/templates/${tier}.html`), "utf8"), old = block(html);
    assert.ok(old.startsWith(begin) && old.length > 100, tier);
    for (const [, name] of shared.matchAll(/^(?:async )?(?:function|const|let|var|class) ([\w$]+)/gm)) assert.doesNotMatch(html.replace(old, ""), new RegExp(`(?:function|class|const|let|var) ${name.replace("$", "\\$")}\\b`), `${tier} has its own ${name}`); // a second function of the same name would win without a word
    for (const [, attrs, code] of html.replace(old, () => shared).matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) if (code.trim() && !attrs.includes("application/json")) new vm.Script(code, { filename: tier }); // "already been declared" would throw here
  }
}));

/* ---------- what the host tells the moments ---------- */
const bridge = await readFile(join(root, "scripts/template-host.js"), "utf8");
function host({ search = "", framed = false, embedded = null, origin = "https://example.mn" } = {}) {
  const sent = [], window = { addEventListener() {} }, el = () => ({ append() {} });
  const live = vm.runInNewContext(bridge + '\ncreateMuseumHost("2d", embedded)', { embedded, URLSearchParams, window, parent: framed ? { postMessage: (...m) => sent.push(m) } : window, location: { origin, search }, document: { documentElement: { toggleAttribute() {}, hasAttribute: () => false }, createElement: el, body: el() } });
  return { live, sent };
}
test("the host knows a gift from a studio and from a sample", () => {
  const who = options => { const { live } = host(options); return [live.recipient(), live.sample()]; };
  assert.deepEqual(who({ search: "?slug=bat-saraa" }), [true, false]);
  assert.deepEqual(who({ search: "?slug=bat-saraa&demo=1" }), [true, false]);
  assert.deepEqual(who({ embedded: { giftMode: true } }), [true, false]);
  assert.deepEqual(who({ search: "?preview=1&as=gift", framed: true }), [true, false]);
  assert.deepEqual(who({ search: "?preview=1", framed: true }), [false, false]);
  assert.deepEqual(who({ search: "?as=gift" }), [false, false]);
  assert.deepEqual(who({ search: "?preview=1&as=gift" }), [false, false]);
  assert.deepEqual(who({ framed: true }), [false, false]);
  assert.deepEqual(who({ search: "?demo=1" }), [false, true]);
  assert.deepEqual(who({ search: "?demo=1&as=gift", framed: true, embedded: { giftMode: true } }), [false, true]);
  assert.deepEqual(who(), [false, false]);
});
test("the host tells the site two things only, and only its own site", () => {
  const { live, sent } = host({ search: "?slug=bat-saraa", framed: true });
  live.tell("opened"); live.tell("ended"); live.tell("anything else");
  assert.equal(JSON.stringify(sent), JSON.stringify(["opened", "ended"].map(name => [{ type: "lamour-moment", name, tier: "2d" }, "https://example.mn"])));
  const alone = host({ search: "?slug=bat-saraa" }); alone.live.tell("opened"); assert.deepEqual(alone.sent, []);
  const file = host({ framed: true, origin: "null" }); file.live.tell("opened"); assert.deepEqual(file.sent, []);
});

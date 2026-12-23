import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import { matchesMuseumContract } from "../src/lib/museum-contract.mjs";

const root = new URL("../", import.meta.url);
const bridge = await readFile(new URL("scripts/template-host.js", root), "utf8");
const contract = await readFile(new URL("src/lib/museum-contract.mjs", root), "utf8");
const tiers = ["1d", "2d", "3d"];
function gift(tier) {
  return { v: 2, id: "m1", tier, slug: "bat-saraa", him: "Бат", her: "Сараа",
    start: "2024-12-01", letter: "Чамдаа", creatorRole: "him", giftMode: false,
    look: { skinHim: 2, skinHer: 1, hairHim: 0, hairHer: 1, dress: 0, suit: 0 },
    frames: Array.from({length: 12}, () => ({title: "", date: "", desc: "", mediaUrl: "", mediaType: null})),
    sculpt: Array.from({length: 3}, () => ({title: "", sub: "", desc: ""})) };
}
function host(tier, { search = "", framed = false, embedded = null, fetch } = {}) {
  const listeners = {}, messages = [], links = [], attrs = new Set();
  const window = { addEventListener: (name, cb) => { listeners[name] = cb; } };
  const origin = "https://example.mn";
  const parent = framed ? { postMessage: (message, target) => messages.push([message, target]) } : window;
  const document = {
    documentElement: {
      toggleAttribute: (key, yes) => yes ? attrs.add(key) : attrs.delete(key),
      hasAttribute: key => attrs.has(key)
    },
    createElement: () => ({}), body: { append: el => links.push(el) }
  };
  const context = { tier, embedded, URL, URLSearchParams, AbortController, setTimeout, clearTimeout, window,
    parent, location: { origin, search }, document, matchesMuseumContract, isGiftSlug: s => /^[a-z]+-[a-z]+$/.test(s), fetch };
  return { live: vm.runInNewContext(bridge + "\ncreateMuseumHost(tier, embedded)", context),
    post(data, source = parent, from = origin) { listeners.message?.({ source, origin: from, data: { type: "lamour-data", data } }); },
    messages, links };
}

test("rejects invalid dates, swatches, media addresses and incomplete exhibits", () => {
  const good = gift("3d");
  assert.equal(matchesMuseumContract(good), true);
  for (const change of [
    d => d.frames.pop(), d => d.sculpt.pop(), d => d.start = "2025-02-29",
    d => d.look.dress = 8, d => d.frames[0].mediaType = "video",
    d => Object.assign(d.frames[1], { mediaUrl: "javascript:noop", mediaType: "image" }),
    d => d.slug = "bad/slug"
  ]) {
    const copy = structuredClone(good); change(copy); assert.equal(matchesMuseumContract(copy), false);
  }
});
for (const tier of tiers) {
  test(tier + " template includes the current contract and standalone scripts parse", async () => {
    const html = await readFile(new URL("public/templates/" + tier + ".html", root), "utf8");
    assert.ok(html.includes(contract.replace(/^export /gm, "").trimEnd()));
    assert.ok(html.includes(bridge.trimEnd()));
    assert.ok(html.includes("createMuseumHost('" + tier + "', EMBEDDED)"));
    for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      if (m[2].trim() && !m[1].includes("application/json")) new vm.Script(m[2]);
    }
    if (tier !== "1d") {
      // one room id per gift: host and guest both build it from the gift link and the 8-digit code
      assert.ok(html.includes("return 'lamour-" + tier + "-' + k + '-' + code;"));
      assert.ok(html.includes("createRelay(") && html.includes("mpRoom(code)") && html.includes("/api/mp"));
      assert.ok(!html.includes("'lamour-museum-' + code"));
    }
  });
  test(tier + " preview authenticates parent, queues first draft, updates and isolates storage", async () => {
    const h = host(tier, { search: "?preview=1", framed: true });
    const draft = gift(tier), names = [];
    assert.equal(h.messages[0][0].type, "lamour-ready");
    assert.equal(h.messages[0][1], "https://example.mn");
    assert.equal(h.live.isolated, true);
    h.live.listen(d => names.push(d.him));
    h.post(draft, {}); h.post(draft, undefined, "https://other.mn"); h.post({...draft, tier: "wrong"});
    assert.deepEqual(names, []);
    h.post(draft);
    assert.equal(await h.live.initial(), draft);
    h.post({...draft, him: "Тэмүүлэн"});
    assert.deepEqual(names, ["Бат", "Тэмүүлэн"]);
  });
  test(tier + " demo starts clean and a published slug always forces gift mode", async () => {
    const demo = host(tier, { search: "?demo=1", embedded: {giftMode:true} });
    assert.ok(demo.live.locked()); assert.equal(demo.live.embeddedGift, false);
    assert.equal(await demo.live.initial(), null);
    assert.equal(demo.links[0].href, "/create?tier=" + tier);
    let request;
    const published = host(tier, { search: "?slug=bat-saraa", fetch: async url => {
      request = url; return { ok: true, json: async () => gift(tier) };
    } });
    assert.equal((await published.live.initial()).giftMode, true);
    assert.equal(request, "/api/museum?slug=bat-saraa");
    assert.ok(published.live.locked());
    const missing = host(tier, { search: "?slug=bat-saraa", fetch: async () => ({ok:false}) });
    await assert.rejects(missing.live.initial());
    const legacy = host(tier, { embedded: {giftMode:true} });
    assert.equal(legacy.live.embeddedGift, true);
    assert.equal(host(tier).live.isolated, false);
  });
}

test("3D entrance song accepts uploaded MP3 and signed playback URLs but not arbitrary media", () => {
  const valid = ytMusic => matchesMuseumContract({ ...gift("3d"), ytMusic });
  const song = "/api/media/1777777777777-abcdef0123456789.mp3";
  assert.ok(valid(song));
  assert.ok(valid(song + "?e=1800000000&s=" + "a".repeat(64)));
  assert.ok(valid("https://youtu.be/abcdefghijk"));
  for (const url of ["https://example.org/song.mp3", "/api/media/../song.mp3", "/api/media/test.jpg"])
    assert.equal(valid(url), false);
});

// the owner opened /templates/3d.html by hand and met empty frames
test("a bare template address on the site opens the example, and nothing else is turned into it", async () => {
  const open = (over, embedded = null, framed = false) => {
    const location = { protocol: "https:", pathname: "/templates/3d.html", search: "", hash: "", origin: "https://x.mn", ...over }, el = () => ({ style: {} });
    const window = { addEventListener() {} }, history = { replaceState(_, __, url) { const u = new URL(url, "https://x.mn"); location.search = u.search; } };
    const box = { location, history, window, parent: framed ? { postMessage() {} } : window, URLSearchParams, matchesMuseumContract: () => true, embedded,
      document: { createElement: el, body: { append() {} }, documentElement: { toggleAttribute() {}, hasAttribute: () => false } } };
    return vm.runInNewContext(bridge + '\ncreateMuseumHost("3d", embedded).sample()', box);
  };
  assert.equal(open({}), true); assert.equal(open({ search: "?season=off" }), true);
  for (const search of ["?slug=a", "?preview=1", "?engine=1", "?own=1", "?audit=1"]) assert.equal(open({ search }), false, search);
  assert.equal(open({ protocol: "file:" }), false, "a downloaded gift");
  assert.equal(open({}, { giftMode: true }), false, "a gift with its data inside");
  assert.equal(open({}, null, true), false, "inside the studio window");
});

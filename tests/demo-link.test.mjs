// SI-1: the link a buyer shares opens the demo to look at, and can never edit the gift.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { appModule, cleanEnv } from "./helpers/app-modules.mjs";

const dir = mkdtempSync(path.join(tmpdir(), "lamour-demo-link-"));
cleanEnv({ LAMOUR_DATA_DIR: dir, LAMOUR_STORAGE: "json", MEDIA_STORAGE: "local", MEDIA_SIGNING_SECRET: "demo-link-test-secret-0123456789" });
const { demoViewKey, demoViewKeyValid } = await appModule("src/lib/demo-link.ts");
const museum = await appModule("src/app/api/museum/route.ts");
const { getMuseumRecord } = await appModule("src/lib/supabase.ts");
const { OLD_SAMPLE_LETTER, needsFinalCheck, untouchedParts } = await appModule("src/components/studio/logic.ts");
const { DEFAULT_LETTER, DEMO_DEFAULTS, STUDIO_START } = await appModule("src/components/studio/constants.ts");
test.after(() => rmSync(dir, { recursive: true, force: true }));

const TOKEN = "owner-token-0123456789abcdef0123456789";
const draft = {
  v: 2, id: "mus_demo_link", tier: "3d", slug: "temuulen-nomin", him: "Тэмүүлэн", her: "Номин", start: "2022-05-14", letter: "Номин минь, өдөр бүр баяр.",
  creatorRole: "him", giftMode: false, look: { skinHim: 1, skinHer: 1, hairHim: 0, hairHer: 1, dress: 0, suit: 0 },
  frames: Array.from({ length: 12 }, () => ({ title: "", date: "", desc: "", mediaUrl: "", mediaType: null })),
  sculpt: Array.from({ length: 3 }, () => ({ title: "", sub: "", desc: "" })),
};
let n = 0;
const headers = extra => ({ "content-type": "application/json", "x-real-ip": `10.9.0.${++n}`, ...extra });
const save = (d, editToken) => museum.POST(new Request("http://localhost/api/museum", { method: "POST", headers: headers(), body: JSON.stringify({ draft: d, editToken }) }));
const read = token => museum.GET(new Request(`http://localhost/api/museum?id=${draft.id}`, { headers: headers({ "x-edit-token": token }) }));

test("saving gives the owner a key to share, which is not the edit token", async () => {
  const res = await save(draft, TOKEN), body = await res.json();
  assert.equal(res.status, 200, JSON.stringify(body));
  assert.match(body.viewKey, /^[0-9a-f]{32}$/);
  assert.ok(!TOKEN.includes(body.viewKey));
  assert.equal((await (await read(TOKEN)).json()).viewKey, body.viewKey, "the same key when the owner opens the museum again");
  const { tokenHash } = await getMuseumRecord(draft.id);
  assert.ok(demoViewKeyValid(draft.id, tokenHash, body.viewKey));
});

test("the shared key neither reads the draft nor changes it", async () => {
  const { viewKey } = await (await read(TOKEN)).json();
  assert.ok((await read(viewKey)).status >= 400);
  const res = await save({ ...draft, letter: "Өөр хүний бичсэн захидал энд байна." }, viewKey);
  assert.ok(res.status >= 400, String(res.status));
  assert.equal((await getMuseumRecord(draft.id)).draft.letter, draft.letter);
});

test("a key opens one museum only; wrong, empty and repeated values are refused", () => {
  const key = demoViewKey("a", "hash-a");
  assert.notEqual(key, demoViewKey("b", "hash-a"));
  assert.notEqual(key, demoViewKey("a", "hash-b"));
  for (const bad of [undefined, "", "0".repeat(32), key.slice(1), [key], demoViewKey("b", "hash-a")]) assert.equal(demoViewKeyValid("a", "hash-a", bad), false, String(bad));
  assert.equal(demoViewKeyValid("a", undefined, key), false);
  assert.equal(demoViewKeyValid("a", "hash-a", key), true);
});

test("SI-2: a demo that still has our date, letter or names is checked before paying; the studio says what is untouched", () => {
  const defaults = { ...DEMO_DEFAULTS, letter: DEFAULT_LETTER };
  assert.equal(needsFinalCheck(draft, defaults), false);
  for (const patch of [{ start: DEMO_DEFAULTS.start }, { letter: `${DEFAULT_LETTER}\n` }, { him: DEMO_DEFAULTS.him, her: DEMO_DEFAULTS.her }, { start: "" }, { her: " " }]) assert.equal(needsFinalCheck({ ...draft, ...patch }, defaults), true, JSON.stringify(patch));
  assert.deepEqual(untouchedParts(draft, { start: STUDIO_START, letter: DEFAULT_LETTER }), []);
  assert.deepEqual(untouchedParts({ start: STUDIO_START, letter: DEFAULT_LETTER }, { start: STUDIO_START, letter: DEFAULT_LETTER }), ["танилцсан өдөр", "захидал"]);
  assert.equal(needsFinalCheck({ ...draft, letter: OLD_SAMPLE_LETTER }, defaults), true, "a draft saved with the earlier sample");
  assert.notEqual(OLD_SAMPLE_LETTER, DEFAULT_LETTER);
});

test("a sample letter, the earlier one too, is never shown as the buyer's own in the last check", async () => {
  for (const f of ["DemoViewer.tsx", "studio/logic.ts", "studio/steps.tsx"]) assert.doesNotMatch(await readFile(new URL(`../src/components/${f}`, import.meta.url), "utf8"), /letter\.trim\(\) === DEFAULT/, f);
});

test("a payment opened here is found again after a reload, whatever has become of the code it was opened with", async () => {
  const { openPaymentKey, forgetPayments } = await appModule("src/lib/demo-storage.ts");
  const box = Object.create({ getItem(k) { return this[k] ?? null; }, setItem(k, v) { this[k] = String(v); }, removeItem(k) { delete this[k]; } });
  globalThis.window = { localStorage: box };
  try {
    const put = (key, minutesAgo) => box.setItem(`lamour:pay:${key}`, JSON.stringify({ providerInvoiceId: key, at: Date.now() - minutesAgo * 60_000 }));
    assert.equal(openPaymentKey("mus_a", "3d"), null);
    put("mus_a:3d:", 40);
    put("mus_a:3d:WELCOME20", 5);
    put("mus_a:2d:", 1);
    put("mus_ab:3d:", 1);
    assert.equal(openPaymentKey("mus_a", "3d"), "mus_a:3d:WELCOME20", "the newest one, of this museum and this version");
    put("mus_a:3d:WELCOME20", 61);
    assert.equal(openPaymentKey("mus_a", "3d"), "mus_a:3d:", "an hour later it can no longer be paid");
    box.setItem("lamour:pay:mus_a:3d:BROKEN", "{");
    assert.equal(openPaymentKey("mus_a", "3d"), "mus_a:3d:", "a damaged entry does not hide a good one");
    forgetPayments("mus_a", "3d");
    assert.equal(openPaymentKey("mus_a", "3d"), null);
    assert.equal(openPaymentKey("mus_a", "2d"), "mus_a:2d:");
    assert.equal(openPaymentKey("mus_ab", "3d"), "mus_ab:3d:");
    globalThis.window = { get localStorage() { throw new Error("blocked"); } };
    assert.equal(openPaymentKey("mus_a", "2d"), null);
    forgetPayments("mus_a", "2d");
  } finally {
    delete globalThis.window;
  }
});

test("the letter written in the last check waits for its writer, and gives way to one changed elsewhere", async () => {
  const { loadCheck, saveCheck } = await appModule("src/lib/demo-storage.ts");
  globalThis.window = { localStorage: Object.create({ getItem(k) { return this[k] ?? null; }, setItem(k, v) { this[k] = String(v); }, removeItem(k) { delete this[k]; } }) };
  try {
    const form = { him: "Тэмүүлэн", her: "Номин", start: "", giver: "her", letter: "Чамдаа.\nХайртай шүү." };
    assert.equal(loadCheck("mus_a", ""), null);
    saveCheck("mus_a", "", form);
    assert.deepEqual(loadCheck("mus_a", ""), form);
    assert.equal(loadCheck("mus_b", ""), null, "another museum");
    assert.equal(loadCheck("mus_a", "Студид бичсэн захидал."), null, "the letter was written in the studio meanwhile");
    saveCheck("mus_a", "", { ...form, giver: "nobody" });
    assert.equal(loadCheck("mus_a", ""), null, "a damaged entry");
    saveCheck("mus_a", "", form);
    saveCheck("mus_a", "", null);
    assert.equal(loadCheck("mus_a", ""), null, "saved on the server");
  } finally {
    delete globalThis.window;
  }
});

test("changes made in the studio reach the demo page in the order they were made, also after one fails", async () => {
  const { saveDraftToServer, savesSettled } = await appModule("src/components/studio/useDraftPersistence.ts");
  const realFetch = globalThis.fetch;
  const landed = [];
  let running = 0;
  globalThis.fetch = async (_url, init) => {
    const { draft } = JSON.parse(init.body);
    assert.equal(++running, 1, "one save at a time");
    await new Promise(r => setTimeout(r, draft.letter === "нэг" ? 40 : 1));
    running--;
    if (draft.letter === "хоёр") throw new Error("offline");
    landed.push(draft.letter);
    return Response.json({ ok: true });
  };
  try {
    const save = letter => saveDraftToServer({ draft: { letter }, editToken: "TOKEN123", phone: "", email: "" });
    const all = [save("нэг"), save("хоёр"), save("гурав")];
    await savesSettled();
    assert.deepEqual(landed, ["нэг", "гурав"]);
    assert.deepEqual((await Promise.all(all)).map(r => Boolean(r.error)), [false, true, false]);
  } finally {
    globalThis.fetch = realFetch;
  }
});

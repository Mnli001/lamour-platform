// What cleanup must never delete: a file a gift still names however its address is spelled, the photos of a gift
// whose renewal is paid but not confirmed yet, new photos for a gift made anew, and a file taken back into use
// while a long removal runs. The same cases run on the JSON store and on a stand-in for Supabase.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { appModule, cleanEnv } from "./helpers/app-modules.mjs";
import { startMockPostgrest } from "./helpers/mock-postgrest.mjs";
import { DELETE_AFTER_CLOSED_DAYS, STORAGE_DAYS } from "../src/lib/site.ts";
import * as guard from "../src/lib/media-guard.ts";

const DAY = 86_400_000, GONE = STORAGE_DAYS + DELETE_AFTER_CLOSED_DAYS;
const ago = days => new Date(Date.now() - days * DAY).toISOString();
const file = i => `${1700000000000 + i}-0123456789abcdef.png`;
const showing = (...urls) => ({ letter: "", frames: urls.map(mediaUrl => ({ mediaUrl })) });
const url = i => `/api/media/${file(i)}`;
const row = (i, uploaded, setAside = null, museum_id = "mus_a") => ({ name: file(i), museum_id, owner_token_hash: "h", mime: "image/png", bytes: 1, sha256: "x", created_at: ago(uploaded), deleted_at: setAside === null ? null : ago(setAside) });
/** one museum "mus_a": its draft, its gift (published `days` ago), files and invoices */
const world = ({ draft = showing(), gift, days = 1, media, invoices = [] }) => ({
  museums: [{ id: "mus_a", edit_token_hash: "h", draft }],
  published_museums: gift ? [{ slug: "gift-a", museum_id: "mus_a", published_at: ago(days), paid_until: null, config: gift }] : [],
  media, qpay_invoices: invoices,
});

// one store per process: the modules read the environment once
const onSupabase = process.env.CLEANUP_TEST_STORE === "supabase";
const dir = mkdtempSync(path.join(tmpdir(), "lamour-cleanup-")), dbFile = path.join(dir, ".lamour-data", "db.json");
const db = onSupabase ? await startMockPostgrest({}) : null;
cleanEnv(db ? { LAMOUR_DATA_DIR: dir, NEXT_PUBLIC_SUPABASE_URL: db.url, SUPABASE_SERVICE_ROLE_KEY: "test" } : { LAMOUR_DATA_DIR: dir, LAMOUR_STORAGE: "json" });
const { planMediaCleanup, applyMediaCleanup } = await appModule("src/lib/supabase.ts");
test.after(async () => { await db?.close(); rmSync(dir, { recursive: true, force: true }); });

const by = (rows, key) => Object.fromEntries(rows.map(r => [r[key], r]));
const load = w => {
  if (db) return void Object.assign(db.tables, structuredClone(w));
  mkdirSync(path.dirname(dbFile), { recursive: true });
  writeFileSync(dbFile, JSON.stringify({ museums: by(w.museums, "id"), published: by(w.published_museums, "slug"), media: by(w.media, "name"), invoices: by(w.qpay_invoices, "id") }));
};
const record = i => (db ? db.tables.media.find(r => r.name === file(i)) : JSON.parse(readFileSync(dbFile, "utf8")).media[file(i)]);
async function clean(during = () => {}) {
  const removed = [];
  await applyMediaCleanup(await planMediaCleanup(), async n => { removed.push(n); await during(removed.length); });
  return removed.sort();
}

test("a gift that names its file in an unusual way keeps it", async () => {
  for (const [what, gift] of Object.entries({
    "signed address": showing(`${url(1)}?e=1760000000&s=${"a".repeat(64)}`),
    "address in full": showing(`https://lamour.mn${url(1)}`),
    "field this version does not know": { ...showing(), poster: url(1) },
    "song": { ...showing(), bgMusic: `${url(1)}?e=1760000000&s=ab` },
  })) {
    load(world({ gift, media: [row(1, 60), row(2, 60, 31)] }));
    assert.deepEqual(await clean(), [file(2)], what);
    assert.equal(record(1).deleted_at, null, `${what}: not set aside`);
    load(world({ gift, media: [row(1, 60, 31)] })); // set aside by an earlier version: taken back
    assert.deepEqual(await clean(), [], what);
    assert.equal(record(1).deleted_at, null, what);
  }
});

test("everything an ownership check sees as a museum's file also counts as used", async () => {
  const names = [...Object.values(guard.newMediaName ? { a: guard.newMediaName(".webp"), b: guard.newMediaName(".mov"), c: guard.newMediaName(".weba") } : {}), "old_photo-1.jpeg", "A.m4v", "x-_-.gif", "0.ogg"];
  const draft = { ...showing(...names.map(n => `/api/media/${n}`)), speechAudio: "/api/media/voice.m4a", ytMusic: "/api/media/song.mp3", bgMusic: "/api/media/bg.wav" };
  const all = guard.mediaNamesIn(draft);
  assert.equal(all.length, names.length + 3);
  load(world({ draft, media: all.map(name => ({ ...row(0, 60, 31), name })) }));
  assert.deepEqual(await clean(), []);
});

test("a gift past its renewal window: its photos go, unless a renewal waits for confirmation", async () => {
  const renewal = (state, days) => [{ id: "inv_1", museum_id: "mus_a", kind: "renew", state, created_at: ago(days) }];
  const w = invoices => world({ draft: showing(url(1)), gift: showing(url(1)), days: GONE + 1, media: [row(1, GONE + 1)], invoices });
  for (const [what, invoices, removed] of [
    ["no renewal", [], [file(1)]],
    ["pending since yesterday", renewal("pending", 1.1), []],
    ["cancelled", renewal("cancelled", 1.1), [file(1)]],
    ["pending for over a week: abandoned", renewal("pending", 8), [file(1)]],
    ["an unpaid upgrade is not a renewal", [{ ...renewal("pending", 1.1)[0], kind: "publish" }], [file(1)]],
  ]) {
    load(w(invoices));
    assert.deepEqual(await clean(), removed, what);
  }
});

test("photos uploaded after the gift was deleted are new work: they get the usual wait", async () => {
  load(world({ draft: showing(url(2)), gift: showing(url(1)), days: GONE + 20, media: [row(1, GONE + 20), row(2, 0.01), row(3, 9)] }));
  assert.deepEqual(await clean(), [file(1)]);
  assert.equal(record(2).deleted_at, null);
  assert.ok(record(3).deleted_at, "unused for more than a week: set aside, not removed");
  // saved while the draft still had the paid tier, so the old gift names the new photo too: it waits all the same
  load(world({ draft: showing(url(1), url(2)), gift: showing(url(1), url(2)), days: GONE + 20, media: [row(1, GONE + 20), row(2, 0.01)] }));
  assert.deepEqual(await clean(), [file(1)]);
  // and it does not stay for ever when nothing comes of it
  load(world({ gift: showing(url(2)), days: GONE + 60, media: [row(2, 45, 31)] }));
  assert.deepEqual(await clean(), [file(2)]);
});

test("a file taken back into use while a long removal runs is not removed", async () => {
  load(world({ media: [row(1, 50, 31), row(2, 50, 31), row(3, 50, 31)] }));
  const removed = await clean(nth => {
    if (nth !== 1) return;
    // the owner opens the museum again: the file is claimed, the draft names it
    if (db) { record(3).deleted_at = null; db.tables.museums[0].draft = showing(url(3)); return; }
    const s = JSON.parse(readFileSync(dbFile, "utf8"));
    s.media[file(3)].deleted_at = null; s.museums.mus_a.draft = showing(url(3));
    writeFileSync(dbFile, JSON.stringify(s));
  });
  assert.deepEqual(removed, [file(1), file(2)]);
  assert.equal(record(3).deleted_at, null);
});

if (db) test("cleanup stops when the list of payments is not complete", async () => {
  const w = world({ gift: showing(url(1)), days: GONE + 1, media: [row(1, GONE + 1)], invoices: [{ id: "inv_1", museum_id: "mus_a", kind: "renew", state: "pending", created_at: ago(1.1) }] });
  load(w);
  db.hide = t => t === "qpay_invoices";
  await assert.rejects(planMediaCleanup(), /qpay_invoices: read 0 of 1 rows/);
  db.hide = () => false;
});

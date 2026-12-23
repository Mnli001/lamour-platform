// The media code on Supabase, run against a stand-in REST API (no database, no network).
//   PL-3: cleanup reads every row, whatever the API's row limit, and stops when rows are missing.
//   PL-1: /api/upload/confirm follows the same rules here as on the JSON store (upload-confirm.test.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { appModule, cleanEnv } from "./helpers/app-modules.mjs";
import { startMockPostgrest } from "./helpers/mock-postgrest.mjs";

const DAY = 86_400_000;
const ago = days => new Date(Date.now() - days * DAY).toISOString();
const sha = t => createHash("sha256").update(t).digest("hex");
const file = i => `${1700000000000 + i}-0123456789abcdef.png`;
const showing = name => ({ frames: [{ mediaUrl: `/api/media/${name}` }] });
const row = (name, museum_id, extra = {}) => ({ name, museum_id, owner_token_hash: sha(`token-${museum_id}`), mime: "image/png", bytes: 10, sha256: sha(name), created_at: ago(20), deleted_at: null, ...extra });

const dir = mkdtempSync(path.join(tmpdir(), "lamour-pgrst-"));
const db = await startMockPostgrest({});
cleanEnv({ LAMOUR_DATA_DIR: dir, NEXT_PUBLIC_SUPABASE_URL: db.url, SUPABASE_SERVICE_ROLE_KEY: "test" });
const { planMediaCleanup, applyMediaCleanup } = await appModule("src/lib/supabase.ts");
const { runMediaCleanup } = await appModule("src/lib/daily-cleanup.ts");
const confirm = await appModule("src/app/api/upload/confirm/route.ts");
test.after(async () => { await db.close(); rmSync(dir, { recursive: true, force: true }); });

/** `count` paid gifts with one photo each, and `spare` old photos nobody shows */
function fill(count, spare = 0) {
  const id = i => `mus_${String(i).padStart(6, "0")}`;
  db.requests.length = 0; db.hide = () => false; db.maxRows = 1000;
  db.tables.museums = Array.from({ length: count }, (_, i) => ({ id: id(i), edit_token_hash: sha(`token-${id(i)}`), draft: showing(file(i)) }));
  db.tables.published_museums = Array.from({ length: count }, (_, i) => ({ slug: `gift-${i}`, museum_id: id(i), published_at: ago(20), paid_until: null, config: showing(file(i)) }));
  db.tables.media = [...Array.from({ length: count }, (_, i) => row(file(i), id(i))), ...Array.from({ length: spare }, (_, i) => row(file(count + i), id(0)))];
}

test("cleanup sees every museum and file past the API's row limit; only unused files are set aside", async () => {
  fill(2300, 3);
  for (const cap of [1000, 70]) {
    db.maxRows = cap;
    const plan = await planMediaCleanup();
    assert.equal(plan.total, 2303, `cap ${cap}`); assert.equal(plan.referenced, 2300);
    assert.deepEqual(plan.setAside, [file(2300), file(2301), file(2302)]);
    assert.deepEqual(plan.purge, []);
  }
  assert.ok(db.requests.filter(r => r.method === "GET").every(r => r.ordered), "every page has a fixed order");
});

test("cleanup stops and changes nothing when the database hands over fewer rows than it counts", async () => {
  for (const table of ["museums", "published_museums", "media"]) {
    fill(1200, 3);
    // the last page of one table goes missing
    const lost = new Set(db.tables[table].slice(1000));
    db.hide = (t, r) => t === table && lost.has(r);
    await assert.rejects(planMediaCleanup(), new RegExp(`${table}: read 1000 of 120[03] rows`));
    await runMediaCleanup(); // the daily run: logs the problem and leaves everything as it is
    assert.ok(db.tables.media.every(r => r.deleted_at === null));
    assert.equal(db.requests.filter(r => r.method !== "GET" && r.method !== "HEAD").length, 0, "no write at all");
  }
  assert.match(readFileSync(path.join(dir, ".lamour-data", "errors.log"), "utf8"), /media cleanup error/);
});

test("a long list of unused files is set aside in parts, and removed after the wait", async () => {
  fill(1, 450);
  const removed = [];
  await applyMediaCleanup(await planMediaCleanup(), async n => { removed.push(n); });
  assert.equal(db.tables.media.filter(r => r.deleted_at).length, 450);
  assert.ok(Math.max(...db.requests.map(r => r.url.length)) < 8000, "no request address grows with the list");
  assert.deepEqual(removed, []);
  for (const r of db.tables.media.slice(1, 4)) r.deleted_at = ago(31);
  await applyMediaCleanup(await planMediaCleanup(), async n => { removed.push(n); });
  assert.deepEqual(removed, [file(1), file(2), file(3)]);
  assert.ok(db.tables.media.some(r => r.name === file(0) && !r.deleted_at), "the photo in use stays");
});

test("confirm: strangers are refused, files in use are kept, an unused upload is set aside", async () => {
  fill(1);
  const mine = { museumId: "mus_000000", editToken: "token-mus_000000" };
  db.tables.media.push(row(file(7), "mus_000000"), row(file(8), "mus_000000"));
  db.tables.published_museums[0].config = showing(file(8)); // in the gift, no longer in the draft
  const cancel = async (who, name) => (await confirm.POST(new Request("http://localhost/api/upload/confirm", {
    method: "POST", headers: { "content-type": "application/json", "x-real-ip": "10.6.0.1" }, body: JSON.stringify({ ...who, name, action: "cancel" }) }))).status;
  const deleted = i => db.tables.media.find(r => r.name === file(i))?.deleted_at;
  assert.equal(await cancel({ museumId: "nonexistent123", editToken: "abcdef" }, file(0)), 403);
  assert.equal(await cancel({ ...mine, editToken: "abcdef" }, file(0)), 403);
  assert.equal(await cancel({ ...mine, museumId: "nonexistent123" }, file(0)), 403);
  assert.equal(await cancel(mine, file(0)), 409, "in the draft");
  assert.equal(await cancel(mine, file(8)), 409, "in the published gift");
  assert.deepEqual([deleted(0), deleted(8)], [null, null]);
  assert.equal(await cancel(mine, file(7)), 200);
  assert.ok(deleted(7));
});

// PL-1: /api/upload/confirm acts only on the caller's own upload, and never on a file that is in use.
// Runs the real route code on the JSON store and a stand-in bucket, both temporary.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { appModule, cleanEnv } from "./helpers/app-modules.mjs";
import { startMockS3 } from "./helpers/mock-s3.mjs";

const dir = mkdtempSync(path.join(tmpdir(), "lamour-confirm-"));
const s3 = await startMockS3();
cleanEnv({ LAMOUR_DATA_DIR: dir, LAMOUR_STORAGE: "json", R2_ENDPOINT: s3.url, R2_BUCKET_NAME: s3.bucket, R2_ACCESS_KEY_ID: "test", R2_SECRET_ACCESS_KEY: "test" });
const [museum, presign, confirm, media, qpay] = await Promise.all(["museum", "upload/presign", "upload/confirm", "media/[filename]", "qpay"].map(p => appModule(`src/app/api/${p}/route.ts`)));
test.after(async () => { await s3.close(); rmSync(dir, { recursive: true, force: true }); });

const store = () => JSON.parse(readFileSync(path.join(dir, ".lamour-data", "db.json"), "utf8"));
let n = 0;
const headers = () => ({ "content-type": "application/json", "x-real-ip": `10.4.${n >> 8}.${n++ & 255}` });
const post = async (route, body, h = headers()) => {
  const r = await route.POST(new Request("http://localhost/api", { method: "POST", headers: h, body: JSON.stringify(body) }));
  return { status: r.status, body: await r.json() };
};
function png(w = 64, h = 48, size = 233) {
  const b = Buffer.alloc(size);
  Buffer.from("89504e470d0a1a0a0000000d49484452", "hex").copy(b);
  b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return b;
}
const newOwner = () => ({ museumId: `mus_cf_${randomUUID().slice(0, 8)}`, editToken: randomUUID() });
const draft = (id, slug, url) => ({
  v: 2, id, tier: "2d", slug, him: "A", her: "B", start: "", letter: "", creatorRole: "him", giftMode: false,
  look: { skinHim: 0, skinHer: 0, hairHim: 0, hairHer: 0, dress: 0, suit: 0 },
  frames: Array.from({ length: 12 }, (_, i) => ({ title: "", date: "", desc: "", mediaType: i || !url ? null : "image", mediaUrl: i ? "" : url })),
  sculpt: Array.from({ length: 3 }, () => ({ title: "", sub: "", desc: "" })),
});
/** the studio's direct upload up to the bucket: ask for a link, send the bytes there */
async function put(owner, body = png(), type = "image/png", declared = body.length) {
  const pre = await post(presign, { ...owner, fileName: "a.png", contentType: type, bytes: declared });
  assert.equal(pre.status, 200, JSON.stringify(pre.body));
  assert.equal((await fetch(pre.body.putUrl, { method: "PUT", body, headers: { "content-type": type } })).status, 200);
  return pre.body.name;
}
async function upload(owner, body, type) {
  const name = await put(owner, body, type);
  const r = await post(confirm, { ...owner, name, mediaType: "image", action: "confirm" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return { name, url: r.body.url };
}
const read = async url => (await media.GET(new Request(`http://localhost${url}`, { headers: headers() }), { params: Promise.resolve({ filename: url.split("?")[0].split("/").pop() }) })).status;

/** a paid gift with one photo, and the photo link its visitors get */
async function paidGift() {
  const owner = newOwner(), slug = `gift-${randomUUID().slice(0, 8)}`;
  const { name, url } = await upload(owner);
  assert.equal((await post(museum, { draft: draft(owner.museumId, slug, url), editToken: owner.editToken })).status, 200);
  const inv = await post(qpay, { action: "create_invoice", ...owner });
  assert.equal((await post(qpay, { action: "simulate_paid", providerInvoiceId: inv.body.providerInvoiceId })).status, 200);
  const gift = await (await museum.GET(new Request(`http://localhost/api/museum?slug=${slug}`, { headers: headers() }))).json();
  return { owner, slug, name, url, visible: gift.frames[0].mediaUrl };
}

test("a stranger with only the gift link cannot detach, delete or confirm a paid gift's photo", async () => {
  const g = await paidGift();
  assert.equal(await read(g.visible), 302, "the visitor sees the photo");
  const stranger = { museumId: "nonexistent123", editToken: "abcdef" };
  assert.equal((await post(confirm, { ...stranger, name: g.name, action: "cancel" })).status, 403);
  // the stranger's own museum does not help either
  const other = newOwner();
  await upload(other);
  assert.equal((await post(confirm, { ...other, name: g.name, action: "cancel" })).status, 403);
  // the right museum with a wrong token
  assert.equal((await post(confirm, { museumId: g.owner.museumId, editToken: "abcdef", name: g.name, action: "cancel" })).status, 403);
  // a photo over the audio limit, "confirmed" as audio, used to be deleted from the bucket
  s3.objects.get(`uploads/${g.name}`).body = png(64, 48, 11 * 1024 * 1024);
  assert.equal((await post(confirm, { ...stranger, name: g.name, mediaType: "audio" })).status, 403);
  assert.ok(s3.objects.has(`uploads/${g.name}`), "the photo stays in the bucket");
  assert.equal(store().media[g.name].deleted_at ?? null, null);
  assert.equal(await read(g.visible), 302, "the visitor still sees the photo");
});

test("not even the owner can cancel a file that a saved draft or the published gift shows", async () => {
  const g = await paidGift();
  assert.equal((await post(confirm, { ...g.owner, name: g.name, action: "cancel" })).status, 409, "in the draft and the gift");
  // the draft drops the photo without going live (another tier); the published gift still shows it
  const moved = { ...draft(g.owner.museumId, g.slug, ""), tier: "3d" };
  assert.equal((await post(museum, { draft: moved, editToken: g.owner.editToken })).status, 200);
  assert.equal((await post(confirm, { ...g.owner, name: g.name, action: "cancel" })).status, 409, "in the gift only");
  assert.equal(await read(g.visible), 302);
  // an unpaid draft counts too
  const owner = newOwner(), f = await upload(owner);
  assert.equal((await post(museum, { draft: draft(owner.museumId, "", f.url), editToken: owner.editToken })).status, 200);
  assert.equal((await post(confirm, { ...owner, name: f.name, action: "cancel" })).status, 409);
  assert.equal(store().media[f.name].deleted_at ?? null, null);
});

test("an unused upload can be cancelled: it leaves the quota, and a later save brings it back", async () => {
  const owner = newOwner(), f = await upload(owner);
  assert.equal((await post(confirm, { ...owner, name: f.name, action: "cancel" })).status, 200);
  assert.ok(store().media[f.name].deleted_at, "set aside; cleanup removes the record and the stored file together");
  // the confirm answer was lost and the studio cancelled, but the draft already names the file
  assert.equal((await post(museum, { draft: draft(owner.museumId, "", f.url), editToken: owner.editToken })).status, 200);
  assert.equal(store().media[f.name].deleted_at, null);
});

test("a museum saved by someone else first closes its uploads to the earlier token", async () => {
  const owner = newOwner(), name = await put(owner);
  assert.equal((await post(museum, { draft: draft(owner.museumId, "", ""), editToken: randomUUID() })).status, 200);
  assert.equal((await post(confirm, { ...owner, name, action: "confirm" })).status, 403);
});

test("confirm checks what the bucket holds: type, size and picture dimensions; the real size counts", async () => {
  const owner = newOwner();
  const html = await put(owner, Buffer.from("<html><script>alert(1)</script></html>"));
  assert.equal((await post(confirm, { ...owner, name: html, mediaType: "image" })).status, 400, "a page is not a picture");
  assert.equal(s3.objects.has(`uploads/${html}`), false, "its bytes are removed");
  assert.ok(store().media[html].deleted_at);

  const huge = await put(owner, png(30_000, 30_000));
  assert.equal((await post(confirm, { ...owner, name: huge })).status, 400, "decompression bomb");

  const big = await put(owner, png(64, 48, 16 * 1024 * 1024), "image/png", 100);
  assert.equal((await post(confirm, { ...owner, name: big, mediaType: "video" })).status, 413, "the limit follows the recorded type, not the claimed one");

  const more = await put(owner, png(64, 48, 5000), "image/png", 100);
  assert.equal((await post(confirm, { ...owner, name: more })).status, 200);
  assert.equal(store().media[more].bytes, 5000, "declared 100, sent 5000");

  const pre = await post(presign, { ...owner, fileName: "a.png", contentType: "image/png", bytes: 100 });
  assert.equal((await post(confirm, { ...owner, name: pre.body.name })).status, 400, "nothing arrived in the bucket");
});

test("confirm is limited per address", async () => {
  const same = { "content-type": "application/json", "x-real-ip": "10.99.0.1" };
  const codes = [];
  for (let i = 0; i < 121; i++) codes.push((await post(confirm, { ...newOwner(), name: "1700000000000-0123456789abcdef.png", action: "cancel" }, same)).status);
  assert.deepEqual([codes[119], codes[120]], [403, 429]);
});

test("asking for an upload link: the request is read only up to a limit", async () => {
  let given = 0;
  const huge = new ReadableStream({ pull(c) { given += 16 * 1024; if (given > 50e6) return c.close(); c.enqueue(new Uint8Array(16 * 1024).fill(97)); } });
  const r = await presign.POST(new Request("http://localhost/api", { method: "POST", headers: headers(), body: huge, duplex: "half" }));
  assert.equal(r.status, 413);
  assert.ok(given < 100_000, `read ${given} bytes`);
  assert.equal((await presign.POST(new Request("http://localhost/api", { method: "POST", headers: headers(), body: "not json" }))).status, 400);
});

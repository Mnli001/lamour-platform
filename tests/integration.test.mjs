// Concurrency checks against a running server: LAMOUR_TEST_URL=http://localhost:3000 npm test
// Skipped when LAMOUR_TEST_URL is not set. Writes test museums (ids start with "mus_it_") to that server's store.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const BASE = process.env.LAMOUR_TEST_URL;
const skip = !BASE && "set LAMOUR_TEST_URL to run";
const run = Date.now().toString(36);

function draft(id, slug) {
  return {
    v: 2, id, tier: "1d", slug, him: "A", her: "B", start: "", letter: "", creatorRole: "him", giftMode: false,
    look: { skinHim: 0, skinHer: 0, hairHim: 0, hairHer: 0, dress: 0, suit: 0 },
    frames: Array.from({ length: 12 }, () => ({ title: "", date: "", desc: "", mediaType: null, mediaUrl: "" })),
    sculpt: Array.from({ length: 3 }, () => ({ title: "", sub: "", desc: "" })),
  };
}
// distinct addresses so the per-IP rate limit does not decide the outcome
const save = (d, token, i) => fetch(`${BASE}/api/museum`, {
  method: "POST",
  headers: { "content-type": "application/json", "x-real-ip": `10.77.${i >> 8}.${i & 255}` },
  body: JSON.stringify({ draft: d, editToken: token }),
});

test("20 museums saved at the same moment are all kept", { skip }, async () => {
  const ids = Array.from({ length: 20 }, (_, i) => `mus_it_${run}_${i}`);
  const token = randomUUID();
  const res = await Promise.all(ids.map((id, i) => save(draft(id, ""), token, i)));
  assert.deepEqual(res.map(r => r.status), ids.map(() => 200));
  for (const [i, id] of ids.entries()) {
    const r = await fetch(`${BASE}/api/museum?id=${id}`, { headers: { "x-edit-token": token, "x-real-ip": `10.78.0.${i}` } });
    assert.equal(r.status, 200, `${id} was lost`);
  }
});

test("two museums claiming one free link at the same moment: exactly one gets it", { skip }, async () => {
  const slug = `it-${run}`;
  const res = await Promise.all([0, 1, 2, 3].map(i => save(draft(`mus_it_${run}_s${i}`, slug), randomUUID(), 100 + i)));
  const codes = res.map(r => r.status).sort();
  assert.deepEqual(codes, [200, 409, 409, 409]);
});

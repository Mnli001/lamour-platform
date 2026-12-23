// PL-6: the play-together relay (/api/mp). A room keeps its two people: nobody replaces them, both get back
// in after a network drop, and one address cannot flood rooms or try codes without end.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { appModule, cleanEnv } from "./helpers/app-modules.mjs";

const dir = mkdtempSync(path.join(tmpdir(), "lamour-mp-"));
cleanEnv({ LAMOUR_DATA_DIR: dir, LAMOUR_STORAGE: "json" });
const mp = await appModule("src/app/api/mp/route.ts");
const rooms = globalThis.__lamourMpRooms;
test.afterEach(() => { for (const r of rooms.values()) { r.host?.close(); r.guest?.close(); } rooms.clear(); });
test.after(() => rmSync(dir, { recursive: true, force: true }));

const tick = () => new Promise(r => setTimeout(r, 5));
let n = 0;
const freshIp = () => `10.5.${n >> 8}.${n++ & 255}`;
const roomOf = code => `lamour-3d-bat-saraa-${code}`;
/** an EventSource as the templates open it: `text` is what arrived, `err` a refusal */
async function connect(room, role, cid, ip = freshIp()) {
  const ac = new AbortController();
  const res = await mp.GET(new Request(`http://localhost/api/mp?room=${room}&role=${role}&cid=${cid}`, { signal: ac.signal, headers: { "x-real-ip": ip } }));
  const c = {
    cid, role, room, ip, text: "", ended: false, drop: () => ac.abort(),
    get in() { return this.text.includes("event: ready"); },
    get err() { return /event: err\ndata: \{"type":"([^"]+)"/.exec(this.text)?.[1] ?? null; },
    joins() { return this.text.split("event: joined").length - 1; },
  };
  void (async () => {
    const rd = res.body.getReader(), dec = new TextDecoder();
    for (;;) { const { done, value } = await rd.read(); if (done) break; c.text += dec.decode(value); }
    c.ended = true;
  })();
  await tick();
  return c;
}
const say = async (c, msg) => {
  const r = await mp.POST(new Request("http://localhost/api/mp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ room: c.room, from: c.role, cid: c.cid, msg }) }));
  await tick();
  return r.status;
};
const pair = async code => [await connect(roomOf(code), "host", "hosthost1"), await connect(roomOf(code), "guest", "guestgst1")];

test("a couple meets and their messages arrive", async () => {
  const [h, g] = await pair("AB2D");
  assert.equal(h.joins(), 1); assert.equal(g.joins(), 1);
  assert.equal(await say(h, { t: "chat", text: "сайн уу" }), 200);
  assert.match(g.text, /сайн уу/);
  assert.equal(await say(g, { t: "chat", text: "сайн" }), 200);
  assert.match(h.text, /"сайн"/);
});

test("a second host is refused while the first is connected, waiting or playing", async () => {
  const waiting = await connect(roomOf("WA2T"), "host", "hosthost1");
  assert.equal((await connect(roomOf("WA2T"), "host", "stranger1")).err, "host-taken");
  assert.equal(waiting.ended, false);

  const [h, g] = await pair("AB2D");
  const thief = await connect(roomOf("AB2D"), "host", "stranger1");
  assert.equal(thief.err, "host-taken"); assert.equal(thief.in, false);
  assert.equal((await connect(roomOf("AB2D"), "guest", "stranger2")).err, "room-full");
  assert.equal(await say(thief, { t: "chat", text: "bye" }), 404);
  assert.equal(h.ended, false);
  assert.equal(await say(h, { t: "chat", text: "still here" }), 200);
  assert.match(g.text, /still here/); assert.doesNotMatch(g.text, /bye/);
});

test("host: back in after a network drop, noticed by the server or not; a stranger cannot slip in between", async () => {
  const [h, g] = await pair("AB2D");
  // the phone changed networks and the server has not noticed: the old connection still looks alive
  const h2 = await connect(roomOf("AB2D"), "host", "hosthost1");
  assert.ok(h2.in); assert.equal(h2.joins(), 1); assert.equal(h.ended, true);
  assert.doesNotMatch(g.text, /event: left/, "the partner is not told that anyone left");
  // the server noticed
  h2.drop(); await tick();
  assert.match(g.text, /event: left/);
  assert.equal((await connect(roomOf("AB2D"), "host", "stranger1")).err, "host-taken");
  const h3 = await connect(roomOf("AB2D"), "host", "hosthost1");
  assert.ok(h3.in); assert.equal(h3.joins(), 1);
  assert.equal(await say(h3, { t: "chat", text: "back" }), 200);
  assert.match(g.text, /back/);
});

test("guest: back in after a network drop, and after reloading the page on the same connection", async () => {
  const [h, g] = await pair("AB2D");
  g.drop(); await tick();
  assert.equal((await connect(roomOf("AB2D"), "guest", "stranger1")).err, "room-full", "the seat is kept for a moment");
  const g2 = await connect(roomOf("AB2D"), "guest", "guestgst1", "10.200.0.1"); // same page, new network
  assert.ok(g2.in); assert.equal(g2.joins(), 1);
  g2.drop(); await tick();
  const g3 = await connect(roomOf("AB2D"), "guest", "newpage01", "10.200.0.1"); // same network, new page
  assert.ok(g3.in);
  assert.equal(await say(h, { t: "chat", text: "welcome back" }), 200);
  assert.match(g3.text, /welcome back/);
});

test("both dropped at once: whoever returns first waits for the other", async () => {
  const [h, g] = await pair("AB2D");
  h.drop(); g.drop(); await tick();
  const g2 = await connect(roomOf("AB2D"), "guest", "guestgst1");
  assert.ok(g2.in, "the guest is not sent away while the host is still reconnecting"); assert.equal(g2.joins(), 0);
  const h2 = await connect(roomOf("AB2D"), "host", "hosthost1");
  assert.equal(h2.joins(), 1); assert.equal(g2.joins(), 1);
});

test("the guest's seat opens to another person once the hold is over; an abandoned room disappears", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const [h, g] = await pair("AB2D");
  g.drop(); await tick();
  t.mock.timers.tick(31_000);
  const other = await connect(roomOf("AB2D"), "guest", "laptop001");
  assert.ok(other.in); assert.equal(h.ended, false);
  h.drop(); other.drop(); await tick();
  t.mock.timers.tick(121_000);
  assert.equal((await connect(roomOf("AB2D"), "guest", "laptop001")).err, "peer-unavailable");
  assert.equal(rooms.size, 0);
});

test("wrong codes: limited per address, and past the limit even the right code waits", async () => {
  const ip = "10.201.0.1", other = "10.201.0.2";
  await connect(roomOf("AB2D"), "host", "hosthost1");
  const errs = [];
  for (let i = 0; i < 41; i++) errs.push((await connect(roomOf(`ZZ${String(i).padStart(2, "0")}`), "guest", "guesser01", ip)).err);
  assert.equal(errs[0], "peer-unavailable"); assert.equal(errs[39], "peer-unavailable"); assert.equal(errs[40], "too-many");
  assert.equal((await connect(roomOf("AB2D"), "guest", "guesser01", ip)).err, "too-many", "no answer about the right code either");
  const partner = await connect(roomOf("AB2D"), "guest", "partner01", other);
  assert.ok(partner.in, "another address is not affected");
});

test("reconnecting is never counted against the limits", async () => {
  const hip = "10.202.0.1", gip = "10.202.0.2";
  await connect(roomOf("AB2D"), "host", "hosthost1", hip);
  await connect(roomOf("AB2D"), "guest", "guestgst1", gip);
  for (let i = 0; i < 60; i++) {
    assert.ok((await connect(roomOf("AB2D"), "host", "hosthost1", hip)).in, `host ${i}`);
    assert.ok((await connect(roomOf("AB2D"), "guest", "guestgst1", gip)).in, `guest ${i}`);
  }
});

test("a flood of rooms: limited per address, and a full relay refuses new rooms instead of closing waiting ones", async () => {
  const waiting = await connect(roomOf("QU2T"), "host", "quiethst1");
  const errs = [];
  for (let i = 0; i < 42; i++) errs.push((await connect(roomOf(`F${String(i).padStart(3, "0")}`), "host", "flooder01", "10.203.0.1")).err);
  assert.deepEqual([errs[0], errs[39], errs[40]], [null, null, "too-many"]);
  for (let i = 0; i < 500; i++) void mp.GET(new Request(`http://localhost/api/mp?room=lamour-2d-many-${i}-AAAA&role=host&cid=crowd0001`, { headers: { "x-real-ip": freshIp() } }));
  await new Promise(r => setTimeout(r, 50));
  assert.equal(rooms.size, 500);
  assert.equal((await connect(roomOf("L8TE"), "host", "latehost1")).err, "busy");
  assert.equal(waiting.ended, false, "the couple that was waiting is still connected");
  const partner = await connect(roomOf("QU2T"), "guest", "partner01");
  assert.ok(partner.in); assert.equal(waiting.joins(), 1);
});

test("a visitor who leaves before the answer does not keep a seat", async () => {
  const ac = new AbortController();
  const asked = mp.GET(new Request(`http://localhost/api/mp?room=${roomOf("AB2D")}&role=host&cid=hosthost1`, { signal: ac.signal, headers: { "x-real-ip": freshIp() } }));
  ac.abort();
  await asked; await tick();
  assert.equal(rooms.get(roomOf("AB2D"))?.host ?? null, null);
});

/** a page whose phone is stuck: connected, but nothing it is sent leaves the server */
async function stuck(room, role, cid) {
  const res = await mp.GET(new Request(`http://localhost/api/mp?room=${room}&role=${role}&cid=${cid}`, { headers: { "x-real-ip": freshIp() } }));
  return { room, role, cid, res, get in() { return rooms.get(room)?.[role]?.cid === cid; } };
}
/** 30 KB messages until `mb` are sent or the sender's partner is gone; answers how many MB went out */
async function pour(from, to, mb) {
  const body = JSON.stringify({ room: from.room, from: from.role, cid: from.cid, msg: { t: "jb-part", d: "a".repeat(30_000) } });
  let sent = 0;
  for (; sent < mb * 1e6 && to.in; sent += 30_000) await mp.POST(new Request("http://localhost/api/mp", { method: "POST", headers: { "content-type": "application/json" }, body }));
  return sent / 1e6;
}

test("a page that stopped reading may have a whole song waiting, not endless memory", async () => {
  const h = await connect(roomOf("SL2W"), "host", "hosthost1"), g = await stuck(roomOf("SL2W"), "guest", "guestgst1");
  await pour(h, g, 15);
  assert.ok(g.in, "the longest song (10 MB, 14 MB as text) still arrives on a slow phone");
  const more = await pour(h, g, 40);
  assert.equal(g.in, false);
  assert.ok(more < 8, `dropped after ${15 + more} MB`);
  assert.match(h.text, /event: left/);
  await assert.rejects(g.res.body.getReader().read(), { name: "AbortError" }, "what was waiting is let go");
  assert.ok((await connect(roomOf("SL2W"), "guest", "guestgst1")).in, "and the page can come back");
});

test("many pages that stopped reading share one limit; a page that reads is not touched", async () => {
  const stalled = [];
  for (let i = 0; i < 8; i++) {
    const room = roomOf(`ST2${i}`), h = await connect(room, "host", "hosthost1"), g = await stuck(room, "guest", "guestgst1");
    await pour(h, g, 15);
    stalled.push(g);
  }
  assert.ok(stalled.filter(g => g.in).length <= 5, "not eight songs' worth of memory");
  const [h, g] = await pair("AB2D");
  assert.equal(await say(h, { t: "chat", text: "сайн уу" }), 200);
  assert.match(g.text, /сайн уу/);
});

test("messages: an oversized body is cut off even without a declared length", async () => {
  const [h] = await pair("AB2D");
  const huge = new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(16 * 1024).fill(97)); } });
  const r = await mp.POST(new Request("http://localhost/api/mp", { method: "POST", body: huge, duplex: "half" }));
  assert.equal(r.status, 413);
  assert.equal(await say(h, { t: "chat", text: "x".repeat(40_000) }), 413);
});

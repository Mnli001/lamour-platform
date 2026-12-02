import test from "node:test";
import assert from "node:assert/strict";
import { validNet, RemoteTrack, NetSession, roomId } from "../public/templates/engine/core/net.js";

test("net: room ids match 3d.html", () => {
  assert.equal(roomId("Bat & Saraa!", "12345678"), "lamour-3d-batsaraa-12345678");
});

test("net: validation rejects malformed, oversized and out-of-world messages", () => {
  const ok = { t: "st", q: 1, ts: 1000, x: 1, y: 0, z: 2, h: 0.5, v: 1.2 };
  assert.ok(validNet(ok));
  for (const bad of [null, [], { t: 5 }, { ...ok, x: NaN }, { ...ok, x: 1e9 }, { ...ok, q: -1 }, { ...ok, q: 1.5 }, { t: "eval", code: "x" },
    { t: "sync", q: 1, s: "FLYING" }, { t: "hello", role: "admin", sid: "a" }, { t: "st", q: 1, ts: 1, x: 0, y: 0, z: 0, h: 0, v: 0, pad: "x".repeat(30000) }])
    assert.equal(validNet(bad), false, JSON.stringify(bad)?.slice(0, 60));
});

test("net: remote track interpolates between snapshots and extrapolates at most 200 ms", () => {
  const tr = new RemoteTrack(100);
  for (let i = 0; i <= 10; i++) tr.push({ ts: 1000 + i * 66, x: i * 0.1, y: 0, z: 0, h: Math.PI / 2, v: 1.5 }, 5000 + i * 66);
  const mid = tr.sample(5000 + 5 * 66 + 100);            // exactly at snapshot 5
  assert.ok(Math.abs(mid.x - 0.5) < 1e-6);
  const late = tr.sample(5000 + 10 * 66 + 100 + 5000);   // partner silent for 5 s
  assert.ok(late.x - 1.0 <= 1.5 * 0.2 + 1e-9, "no runaway extrapolation");
  assert.equal(tr.push({ ts: 1000, x: 9, y: 0, z: 0, h: 0, v: 0 }, 9999), false, "old snapshot ignored");
});

function pair() {   // two NetSessions joined by an in-memory link
  let t = 0; const now = () => t;
  const mk = (role, host) => new NetSession({ role, host, room: "r", transport: "test", now });
  const a = mk("him", true), b = mk("her", false);
  const link = (x, y) => ({ open: true, send: d => y._recv(JSON.parse(JSON.stringify(d))), on: (ev, fn) => { if (ev === "open") fn(); }, close() {} });
  a.status = b.status = "open"; a.conn = link(a, b); b.conn = link(b, a);
  a._send({ t: "hello", role: "him", sid: a.sid }); b._send({ t: "hello", role: "her", sid: b.sid });
  return { a, b, tick: ms => { t += ms; } };
}

test("net: sequence numbers drop duplicates and stale updates; sync resends on reconnect", () => {
  const { a, b, tick } = pair();
  assert.ok(a.online && b.online);
  let got = []; b.cb.onSync = d => got.push(d.s);
  tick(100); a.tick({ x: 1, y: 0, z: 0, h: 0, v: 0 });
  a.sendSync({ s: "SITTING", seat: "bench1" });
  const dup = { t: "sync", q: a.q, s: "IDLE" }; b._recv(dup);              // replay with the same q
  assert.deepEqual(got, ["SITTING"]); assert.ok(b.stats.dropped >= 1);
  // b reloads (new session id): a re-sends its hello and current state
  const b2sid = "newsession"; got = [];
  a._recv({ t: "hello", role: "her", sid: b2sid });
  assert.deepEqual(got, ["SITTING"], "state resynced to the returning partner");
});

test("net: silent partner is detected and the joiner schedules a reconnect", () => {
  const { b, tick } = pair(); b.kind = "test";
  tick(7000); b.tick({ x: 0, y: 0, z: 0, h: 0, v: 0 });
  assert.equal(b.status, "reconnecting"); assert.equal(b.online, false);
  clearTimeout(b._rt);
});

import { SharedAction, PHASE } from "../public/templates/engine/gameplay/interaction.js";

test("net faults: 30 % position loss and 80-160 ms jitter still interpolate smoothly, no rubber-banding", () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;   // deterministic
  const tr = new RemoteTrack(150); let x = 0; const sent = [];
  for (let i = 0; i < 120; i++) { x += 1.5 / 15; if (rnd() < 0.3) continue; sent.push({ ts: 1000 + i * 66.7, x, y: 0, z: 0, h: Math.PI / 2, v: 1.5, arrive: 5000 + i * 66.7 + 80 + rnd() * 80 }); }
  sent.sort((a, b) => a.arrive - b.arrive);
  let prev = null, worstJump = 0, back = 0, k = 0, gapBefore = 0;
  for (let t = 5200; t < 5000 + 120 * 66.7; t += 16.7) {
    let newGap = 0;
    while (k < sent.length && sent[k].arrive <= t) { if (k && sent[k].ts - sent[k - 1].ts > newGap) newGap = sent[k].ts - sent[k - 1].ts; tr.push(sent[k++], sent[k - 1].arrive); }
    const p = tr.sample(t); if (!p) continue;
    // a real outage (no position for > 400 ms: 6+ packets lost in a row) may end in a visible catch-up; anything shorter must be smooth
    if (prev && newGap <= 400) { worstJump = Math.max(worstJump, Math.abs(p.x - prev.x)); }
    if (prev && p.x < prev.x - 1e-6) back++;
    prev = p;
  }
  assert.ok(worstJump < 0.12, `jump ${worstJump}`);              // 1.5 m/s at 60 fps is 0.025 m per frame
  assert.equal(back, 0, "never moves backwards");
});

test("net faults: interrupted shared action recovers on both sides", () => {
  let t = 0; const now = () => t, wire = [];
  const mk = () => new SharedAction({ send: d => wire.push([who, d]), now, online: () => online, on: {} });
  let who = "a", online = true; const a = mk(); who = "b"; const b = mk();
  const deliver = () => { while (wire.length) { const [from, d] = wire.shift(); (from === "a" ? b : a).onRemote(JSON.parse(JSON.stringify(d))); } };
  who = "a"; a.request("hold_hands"); deliver(); assert.equal(b.phase, PHASE.INCOMING);
  who = "b"; b.accept(); deliver(); assert.equal(a.phase, PHASE.ALIGN);
  // the link drops while aligning: both give up without sending, nothing hangs
  online = false; t += 100; a.tick(); b.tick();
  assert.equal(a.phase, PHASE.IDLE); assert.equal(b.phase, PHASE.IDLE);
  // a late message about the dead action is ignored after reconnect
  online = true; assert.equal(b.onRemote({ t: "act", id: a.id ?? "x", ph: "align" }), false);
});

test("net faults: latency delays but keeps order of reliable messages", async () => {
  const got = [];
  const s = new NetSession({ role: "him", host: true, room: "r", transport: "test", fault: { latency: 30, jitter: 0 } });
  s.conn = { send: d => got.push(d.q) }; s.status = "open";
  for (let i = 0; i < 5; i++) s.sendSync({ s: "IDLE", seat: null });
  assert.equal(got.length, 0);
  await new Promise(r => setTimeout(r, 60));
  assert.deepEqual(got, [1, 2, 3, 4, 5]);
});

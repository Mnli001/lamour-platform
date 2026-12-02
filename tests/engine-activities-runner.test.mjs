import test from "node:test";
import assert from "node:assert/strict";
import { ActivityRunner, coreActivities, coupleActivities } from "../public/templates/engine/gameplay/activities.js";
import { PlayerState, PS } from "../public/templates/engine/gameplay/state.js";
import { Player } from "../public/templates/engine/gameplay/player.js";

function ctx(over = {}) {
  const player = new Player(), st = new PlayerState(), calls = [];
  const cam = { state: "FIRST_PERSON", request: (s, o) => { calls.push(["cam", s]); cam.state = s; return true; }, recover: seated => { cam.state = seated ? "FIRST_PERSON_SEATED" : "FIRST_PERSON"; } };
  const companion = { pos: { x: 1, y: 0, z: 0 }, mode: "follow", stop() { this.mode = "still"; }, goTo() { this.mode = "goto"; } };
  let remote = false;
  const shared = { requests: [], request(id, p) { this.requests.push([id, p]); } };
  const c = { player, st, cam, companion, anchors: [], say: m => calls.push(["say", m]), audio: { play: n => calls.push(["sound", n]) }, shared,
    remote: () => remote, holding: () => false, release() {}, sendSync: () => calls.push(["sync", st.state]), role: () => "him", clock: () => 0,
    partnerClose: () => true, partnerJoin() {}, partnerNear() {}, walkRoute: (a, done) => { calls.push(["walk", a.id]); done(); }, finish: () => {}, media: null, ...over };
  return { c, calls, setRemote: v => { remote = v; } };
}
const card = { shown: null, show(...a) { this.shown = a; }, hide() { this.shown = null; } };
const gift = { him: "A", her: "B", letter: "L", frames: [{ title: "T0", date: "D0", desc: "X0" }], sculpt: [] };

test("activities: memory flow approach -> inspect -> card -> back -> free, all through one runner", () => {
  const { c, calls } = ctx();
  const r = new ActivityRunner({ ctx: c, list: coreActivities({ gift, card }) });
  const frame = { id: "F0", type: "frame", slot: 0, position: { x: 0, y: 1.6, z: 1 }, target: { x: 0, y: 2.9, z: 2 }, approach: { x: 0, z: 1 }, facing: 0, radius: 2.6 };
  c.anchors.push(frame);
  assert.equal(r.label(frame), "дурсамжийг харах");
  assert.ok(r.start(frame));
  assert.equal(c.st.state, PS.INSPECTING); assert.deepEqual(card.shown.slice(0, 3), ["T0", "D0", "X0"]);
  assert.ok(calls.some(x => x[0] === "cam" && x[1] === "OBJECT_INSPECT")); assert.ok(calls.some(x => x[0] === "sound" && x[1] === "chime"));
  r.cancel("back");
  assert.equal(c.st.state, PS.IDLE); assert.equal(c.cam.state, "FIRST_PERSON"); assert.equal(card.shown, null); assert.equal(r.active, null);
});

test("activities: sit keeps you seated until stand; stand returns to free state", () => {
  const { c } = ctx();
  const r = new ActivityRunner({ ctx: c, list: coreActivities({ gift, card }) });
  const seat = { id: "S", type: "seat", position: { x: 0, y: 0.45, z: 0.4 }, target: { x: 0, y: 0.45, z: 0 }, approach: { x: 0, z: 0.4 }, facing: 0, radius: 1.6 };
  c.anchors.push(seat); r.start(seat);
  assert.equal(c.st.state, PS.SITTING); assert.ok(c.player.seat);
  r.cancel("stand");
  assert.equal(c.st.state, PS.IDLE); assert.equal(c.player.seat, null);
});

test("activities: shared waltz asks the real partner first and only starts on agreement; cancel unlocks", () => {
  const { c, setRemote } = ctx();
  const r = new ActivityRunner({ ctx: c, list: coupleActivities() });
  const floor = { id: "DANCE_A", type: "dance_floor", position: { x: 0, y: 0, z: 0 }, target: { x: 0.5, y: 0, z: 0 }, approach: { x: 0, z: 0 }, facing: 0, radius: 1.6 };
  c.anchors.push(floor);
  setRemote(true); r.start(floor);
  assert.deepEqual(c.shared.requests[0], ["waltz", { anchor: "DANCE_A" }]); assert.equal(c.st.state, PS.IDLE, "nothing happens before consent");
  r.run("waltz", "DANCE_A");                 // consent layer: both agreed
  assert.equal(c.st.state, PS.DANCING); assert.ok(c.player.locks.has("dance"));
  r.update(0.5); r.cancel("back");
  assert.equal(c.st.state, PS.IDLE); assert.equal(c.player.locks.size, 0);
});

test("activities: a second start while busy is refused; a broken exit hook still recovers", () => {
  const { c } = ctx();
  const r = new ActivityRunner({ ctx: c, list: [{ id: "boom", label: "x", types: ["t"], state: PS.INTERACTING, exit() { throw new Error("bug"); } }] });
  const a = { id: "A", type: "t", position: { x: 0, y: 0, z: 0 }, approach: { x: 0, z: 0 }, facing: 0, radius: 1 };
  c.anchors.push(a); r.start(a);
  assert.equal(r.start(a), false);
  assert.throws(() => r.cancel("back"));
  assert.equal(c.st.state, PS.IDLE); assert.equal(r.active, null);
});

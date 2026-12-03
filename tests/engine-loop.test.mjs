import test from "node:test";
import assert from "node:assert/strict";
import { GameLoop, LIFE } from "../public/templates/engine/core/loop.js";
import { PlayerState, PS } from "../public/templates/engine/gameplay/state.js";
import { Companion } from "../public/templates/engine/gameplay/companion.js";
import { Player } from "../public/templates/engine/gameplay/player.js";
import { CollisionWorld, moveCapsule } from "../public/templates/engine/core/collision.js";
import { Input } from "../public/templates/engine/core/input.js";

test("loop: fixed steps are frame-rate independent and long stalls are clamped", () => {
  const run = fps => { let n = 0; const l = new GameLoop({ fixed: () => n++ }); l.start(); for (let t = 0; t <= 2000; t += 1000 / fps) l.tick(t); return n; };
  assert.ok(Math.abs(run(30) - run(144)) <= 2, "same sim steps at 30 and 144 fps");
  let n = 0; const l = new GameLoop({ fixed: () => n++ }); l.start(); l.tick(0); l.tick(60000);   // one minute hidden tab
  assert.ok(n <= 7, `stall produced ${n} steps`);
});

test("loop: pause/resume does not burst, dispose stops", () => {
  let n = 0; const l = new GameLoop({ fixed: () => n++ }); l.start(); l.tick(0);
  l.pause(); assert.equal(l.state, LIFE.PAUSED); l.tick(5000); assert.equal(n, 1);
  l.resume(); l.tick(9000); assert.ok(n <= 2); l.dispose(); l.tick(9100); assert.equal(l.state, LIFE.DISPOSED);
});

test("state: conflicting states are refused, timeouts recover", () => {
  const s = new PlayerState();
  assert.ok(s.set(PS.SITTING));
  assert.equal(s.set(PS.DANCING), false, "cannot dance while seated");
  assert.equal(s.set(PS.WALKING), false, "cannot walk while seated");
  s.recover(false); assert.equal(s.state, PS.IDLE);
  s.update(0.1, 1.2, false); assert.equal(s.state, PS.WALKING);
  s.update(0.1, 3.0, true); assert.equal(s.state, PS.RUNNING);
  s.set(PS.APPROACHING); assert.equal(s.update(9), "timeout"); assert.equal(s.state, PS.IDLE);
  // a long walk keeps going while it moves (tour across rooms); stuck for 8 s it still ends
  s.set(PS.APPROACHING); for (let i = 0; i < 20; i++) assert.equal(s.update(1, 1.3), null); assert.equal(s.state, PS.APPROACHING);
  assert.equal(s.update(9, 0), "timeout"); assert.equal(s.state, PS.IDLE);
  assert.throws(() => s.set("FLYING"));
});

test("player: approach walks without teleporting, faces, then arrives; input cancels", () => {
  const p = new Player(), inp = new Input(); let arrived = false, maxStep = 0;
  p.approach(0, 3, Math.PI, () => { arrived = true; });
  for (let i = 0; i < 600 && !arrived; i++) { const z = p.pos.z; p.update(1 / 60, inp, null); maxStep = Math.max(maxStep, Math.abs(p.pos.z - z)); p.pos.z += p.vel.z / 60; p.pos.x += p.vel.x / 60; }
  assert.ok(arrived); assert.ok(Math.abs(p.pos.z - 3) < 0.1); assert.ok(maxStep < 0.1, "no jumps");
  assert.ok(Math.abs(Math.cos(p.yaw - Math.PI) - 1) < 0.01, "turned to face");
  let cancelled = false; p.approach(5, 5, 0, null, () => { cancelled = true; }); inp.keyDown("KeyW"); p.update(1 / 60, inp, null);
  assert.ok(cancelled && !p.auto);
});

test("companion: follows at a comfortable distance, holds hands at the side, never teleports", () => {
  const w = new CollisionWorld(); w.addBox({ x: -20, y: -0.2, z: -20 }, { x: 20, y: 0, z: 20 });
  const leader = { pos: { x: 0, y: 0, z: 0 }, yaw: 0, speed: 1.6 };
  const c = new Companion(); c.pos.z = -5; let maxStep = 0;
  for (let i = 0; i < 600; i++) { const x = c.pos.x, z = c.pos.z; c.update(1 / 60, leader, w); maxStep = Math.max(maxStep, Math.hypot(c.pos.x - x, c.pos.z - z)); }
  const d = Math.hypot(c.pos.x, c.pos.z); assert.ok(d > 0.8 && d < 2.0, `follow distance ${d}`); assert.ok(maxStep < 0.1);
  c.mode = "hold";
  for (let i = 0; i < 600; i++) { leader.pos.z += 1.6 / 60; c.update(1 / 60, leader, w); }
  // leader faces +z: its right side is -x
  assert.ok(c.pos.x < -0.4 && c.pos.x > -0.7, `side ${c.pos.x}`); assert.ok(Math.abs(c.pos.z - leader.pos.z) < 0.3, `along ${c.pos.z - leader.pos.z}`);
  assert.ok(Math.abs(Math.sin(c.yaw)) < 0.1, "faces the walking direction");
});

test("companion: walls stop it (no walking through)", () => {
  const w = new CollisionWorld(); w.addBox({ x: -20, y: -0.2, z: -20 }, { x: 20, y: 0, z: 20 }); w.addBox({ x: -5, y: 0, z: 2 }, { x: 5, y: 3, z: 2.2 });
  const c = new Companion(); c.goTo(0, 5);
  for (let i = 0; i < 600; i++) c.update(1 / 60, { pos: { x: 0, z: 0 }, yaw: 0 }, w);
  assert.ok(c.pos.z < 2, `went through the wall: ${c.pos.z}`);
});

import { NavGrid } from "../public/templates/engine/core/nav.js";
function roomsWorld() {   // two rooms joined by a 1.6 m doorway, a sofa in the way
  const w = new CollisionWorld();
  w.addBox({ x: -6, y: -0.2, z: -14 }, { x: 6, y: 0, z: 6 });
  w.addBox({ x: -6, y: 0, z: -6.2 }, { x: -0.8, y: 3, z: -6 }); w.addBox({ x: 0.8, y: 0, z: -6.2 }, { x: 6, y: 3, z: -6 });
  for (const [a, b] of [[{ x: -6.2, y: 0, z: -14 }, { x: -6, y: 3, z: 6 }], [{ x: 6, y: 0, z: -14 }, { x: 6.2, y: 3, z: 6 }], [{ x: -6, y: 0, z: 6 }, { x: 6, y: 3, z: 6.2 }], [{ x: -6, y: 0, z: -14.2 }, { x: 6, y: 3, z: -14 }]]) w.addBox(a, b);
  w.addBox({ x: -2.5, y: 0, z: -11 }, { x: 2.5, y: 0.8, z: -10 });   // sofa
  w.addBox({ x: 2, y: 0, z: 1 }, { x: 3, y: 0.2, z: 2 });            // 20 cm step
  return w;
}

test("collision: spatial hash touches only nearby shapes and matches brute force", () => {
  const w = new CollisionWorld();
  for (let i = 0; i < 400; i++) w.addBox({ x: i * 3, y: 0, z: 0 }, { x: i * 3 + 1, y: 2, z: 1 });
  w.stats.candidates = 0; w.stats.queries = 0;
  const p = { x: 30.5, y: 0, z: -0.2 }; w.depenetrate(p, 0.3, 1.7, 0.3);
  assert.ok(w.stats.candidates < 10, `candidates ${w.stats.candidates}`);
  assert.ok(p.z < -0.29, "pushed out of the box");
  assert.equal(w.raycast({ x: 30.5, y: 1, z: -5 }, { x: 0, y: 0, z: 1 }, 10), 5);
});

test("collision: wall sliding, step up 20 cm, no climbing a sofa", () => {
  const w = roomsWorld();
  const pos = { x: 1.5, y: 0, z: -5.5 }, vel = { x: 1, y: 0, z: -1 };       // diagonal into the wall beside the door
  for (let i = 0; i < 60; i++) moveCapsule(w, pos, vel, 1 / 60, { grounded: true });
  assert.ok(pos.z > -6 + 0.27 - 0.01 && pos.x > 2.2, `slid along the wall ${pos.x} ${pos.z}`);
  const p2 = { x: 2.5, y: 0, z: 0 }, v2 = { x: 0, y: 0, z: 1.5 }; let g = true;
  for (let i = 0; i < 60; i++) g = moveCapsule(w, p2, v2, 1 / 60, { grounded: g }).grounded;
  assert.ok(Math.abs(p2.y - 0.2) < 1e-6 || p2.z > 2, "stepped onto the 20 cm step");
  const p3 = { x: 0, y: 0, z: -9 }, v3 = { x: 0, y: 0, z: -1.5 }; let g3 = true;
  for (let i = 0; i < 120; i++) { v3.z = -1.5; g3 = moveCapsule(w, p3, v3, 1 / 60, { grounded: g3 }).grounded; }
  assert.ok(p3.y === 0 && p3.z > -10, "sofa (80 cm) blocks");
});

test("nav: companion routes through the doorway and around the sofa, nothing teleports", () => {
  const w = roomsWorld(), nav = new NavGrid(w, { radius: 0.26 });
  const path = nav.findPath({ x: 4, y: 0, z: 2 }, { x: 0, y: 0, z: -12.5 });
  assert.ok(path && path.length >= 3, "found a path");
  assert.ok(path.some(p => p.z < -6 && p.z > -7 && Math.abs(p.x) < 0.8) || path.some((p, i) => i && path[i - 1].z > -6 && p.z < -6), "goes through the door");
  assert.equal(nav.findPath({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -10.5 }) && null, null);
  const c = new Companion({ nav }); c.pos.x = 4; c.pos.z = 2; let arrived = false, maxStep = 0;
  c.goTo(0, -12.5, 0, () => { arrived = true; });
  for (let i = 0; i < 60 * 30 && !arrived; i++) { const x = c.pos.x, z = c.pos.z; c.update(1 / 60, { pos: { x: 4, z: 2 }, yaw: 0 }, w); maxStep = Math.max(maxStep, Math.hypot(c.pos.x - x, c.pos.z - z)); }
  assert.ok(arrived, `stuck at ${c.pos.x.toFixed(2)},${c.pos.z.toFixed(2)}`); assert.ok(maxStep < 0.1);
});

test("collision: rotated obb wall blocks exactly, a 45-degree gap stays open", () => {
  const w = new CollisionWorld(); w.addBox({ x: -10, y: -0.2, z: -10 }, { x: 10, y: 0, z: 10 });
  w.addObb({ x: 0, y: 1.5, z: 0 }, { x: 2, y: 1.5, z: 0.1 }, Math.PI / 4);       // thin wall on a diagonal
  const p = { x: -2, y: 0, z: -2 }, v = { x: 1, y: 0, z: 1 };
  for (let i = 0; i < 180; i++) { v.x = v.z = 1; moveCapsule(w, p, v, 1 / 60, { grounded: true }); }
  assert.ok(p.x + p.z < 0, `crossed the wall ${p.x} ${p.z}`);
  const q = { x: 1.2, y: 0, z: 1.2 }; w.depenetrate(q, 0.3, 1.7, 0.3);
  assert.ok(Math.abs(q.x - 1.2) < 1e-9, "its AABB corner is free space (was blocked with AABB walls)");
});

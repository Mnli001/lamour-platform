import test from "node:test";
import assert from "node:assert/strict";
import { GameLoop, LIFE } from "../public/templates/engine/core/loop.js";
import { PlayerState, PS } from "../public/templates/engine/gameplay/state.js";
import { Companion } from "../public/templates/engine/gameplay/companion.js";
import { Player } from "../public/templates/engine/gameplay/player.js";
import { CollisionWorld } from "../public/templates/engine/core/collision.js";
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

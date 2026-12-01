import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CameraController, CAM, TRANSITIONS, STATES, FP_FAMILY, composeShot, pullIn, PITCH_LIMIT, hideFromLocalCamera, FP_HIDDEN_LAYER } from '../public/templates/engine/core/camera.js';
import { CollisionWorld, moveCapsule, trianglesFromArrays, tri } from '../public/templates/engine/core/collision.js';
import { Player } from '../public/templates/engine/gameplay/player.js';
import { Input } from '../public/templates/engine/core/input.js';
import { SharedAction, PHASE, ACTIONS, InteractionManager, validMessage, toWire, fromWire } from '../public/templates/engine/gameplay/interaction.js';

const finite = p => [p.position.x, p.position.y, p.position.z, p.target.x, p.target.y, p.target.z, p.fov].every(Number.isFinite);
const rng = seed => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;

// ---------- camera ----------
test('camera: transition table is honoured', () => {
    const c = new CameraController();
    assert.equal(c.state, CAM.FIRST_PERSON);
    assert.equal(c.request(CAM.INTRO_CINEMATIC), false, 'cannot go back to intro');
    assert.equal(c.request(CAM.FIRST_PERSON_SEATED), true);
    assert.equal(c.request(CAM.CINEMATIC_DANCE), false, 'no dance while seated');
    assert.equal(c.request(CAM.CINEMATIC_PAIR), true);
    assert.equal(c.request(CAM.FIRST_PERSON), true);
});
test('camera: every state can reach FIRST_PERSON through the table', () => {
    for (const s of STATES) {
        const seen = new Set([s]), q = [s];
        while (q.length) for (const n of TRANSITIONS[q.shift()] || []) if (!seen.has(n)) { seen.add(n); q.push(n); }
        assert.ok(seen.has(CAM.FIRST_PERSON), s);
    }
});
test('camera: eased blend starts at old pose and lands on new one', () => {
    const c = new CameraController();
    const ctx = { eye: { x: 0, y: 1.6, z: 0 }, a: { x: 0, y: 1.6, z: 0 }, b: { x: 1, y: 1.5, z: 0 }, aspect: 1.6 };
    c.update(0.016, ctx);
    const start = { ...c.pose.position };
    c.request(CAM.CINEMATIC_PAIR);
    const p1 = c.update(0.016, ctx).position;
    assert.ok(Math.hypot(p1.x - start.x, p1.z - start.z) < 0.1, 'first frame barely moves');
    for (let i = 0; i < 60; i++) c.update(0.016, ctx);
    const want = composeShot('two-shot', ctx.a, ctx.b, ctx.aspect, { fov: c.baseFov * 0.75 });
    assert.ok(Math.hypot(c.pose.position.x - want.position.x, c.pose.position.z - want.position.z) < 1e-6);
});
test('camera: pitch clamp, near plane, fov, head bob off by default and off with reduced motion', () => {
    const c = new CameraController();
    c.look(0, 10); assert.equal(c.pitch, PITCH_LIMIT);
    c.look(0, -20); assert.equal(c.pitch, -PITCH_LIMIT);
    c.setFov(200); assert.equal(c.baseFov, 95);
    const ctx = { eye: { x: 0, y: 1.6, z: 0 }, speed: 3 };
    for (let i = 0; i < 20; i++) assert.equal(c.update(0.05, ctx).position.y, 1.6);
    const r = new CameraController({ headBob: true, reducedMotion: true });
    for (let i = 0; i < 20; i++) assert.equal(r.update(0.05, ctx).position.y, 1.6);
    const b = new CameraController({ headBob: true }); let moved = false;
    for (let i = 0; i < 20; i++) { const y = b.update(0.05, ctx).position.y; if (y !== 1.6) moved = true; assert.ok(Math.abs(y - 1.6) <= 0.0121); }
    assert.ok(moved);
    const cam = { position: { set() { } }, lookAt() { }, near: 0.1, fov: 50, updateProjectionMatrix() { this.u = true; } };
    c.apply(cam); assert.equal(cam.near, 0.05); assert.ok(cam.u);
});
test('camera: composed shots frame both characters for any aspect', () => {
    const a = { x: -0.4, y: 1.6, z: 0 }, b = { x: 0.4, y: 1.5, z: 0 };
    for (const aspect of [0.5, 1, 16 / 9, 2.4]) for (const k of ['two-shot', 'medium', 'close', 'profile', 'ots', 'orbit']) {
        const s = composeShot(k, a, b, aspect, { fov: 45, t: 1 });
        assert.ok(finite(s), k);
        if (k === 'ots') continue;
        // both heads inside the horizontal frustum
        const f = { x: s.target.x - s.position.x, z: s.target.z - s.position.z }, fl = Math.hypot(f.x, f.z);
        const hf = Math.atan(Math.tan(45 * Math.PI / 360) * aspect);
        for (const h of [a, b]) {
            const d = { x: h.x - s.position.x, z: h.z - s.position.z };
            const ang = Math.acos((d.x * f.x + d.z * f.z) / (fl * Math.hypot(d.x, d.z)));
            assert.ok(ang <= hf + 1e-6, `${k} aspect ${aspect}`);
        }
    }
    const narrow = composeShot('two-shot', a, b, 0.5), wide = composeShot('two-shot', a, b, 2);
    assert.ok(Math.abs(narrow.position.z) > Math.abs(wide.position.z), 'portrait screens back off');
});
test('camera: collision pull-in', () => {
    const w = new CollisionWorld().addBox({ x: -5, y: 0, z: 1.5 }, { x: 5, y: 3, z: 2 });
    const pose = { position: { x: 0, y: 1.6, z: 4 }, target: { x: 0, y: 1.6, z: 0 }, fov: 45 };
    const p = pullIn(pose, (o, d, m) => w.raycast(o, d, m));
    assert.ok(p.position.z < 1.5 && p.position.z > 0);
});
test('camera: hidden-mesh layer only hides from the local camera', () => {
    const L = () => ({ m: 1, set(n) { this.m = 1 << n; }, enable(n) { this.m |= 1 << n; }, disable(n) { this.m &= ~(1 << n); } });
    const head = { layers: L() }, local = { layers: L() }, selfie = { layers: L() };
    hideFromLocalCamera([head], local, [selfie]);
    assert.equal(head.layers.m, 1 << FP_HIDDEN_LAYER);
    assert.equal(local.layers.m & head.layers.m, 0);
    assert.notEqual(selfie.layers.m & head.layers.m, 0);
});
test('camera: fuzz random events never leaves an invalid or stuck state', () => {
    const r = rng(42);
    for (let run = 0; run < 200; run++) {
        const c = new CameraController({ headBob: r() < 0.5 });
        let seated = false;
        for (let i = 0; i < 300; i++) {
            const x = r();
            const ctx = { eye: { x: r() * 4, y: 1.2 + r() * 0.5, z: r() * 4 }, a: { x: r(), y: 1.6, z: r() }, b: r() < 0.1 ? undefined : { x: r(), y: 1.5, z: r() }, aspect: 0.4 + r() * 2, speed: r() * 4, seated };
            if (x < 0.4) c.request(STATES[Math.floor(r() * STATES.length)]);
            else if (x < 0.5) c.interrupt();
            else if (x < 0.6) { seated = r() < 0.5; c.recover(seated); assert.ok(FP_FAMILY.includes(c.state)); assert.equal(c.state, seated ? CAM.FIRST_PERSON_SEATED : CAM.FIRST_PERSON); }
            else if (x < 0.7) c.look((r() - 0.5) * 9, (r() - 0.5) * 9);
            else if (x < 0.72) c.update(NaN, ctx);
            const p = c.update(r() * 0.2, ctx);
            assert.ok(STATES.includes(c.state));
            assert.ok(finite(p), `NaN pose in ${c.state}`);
            assert.ok(Math.abs(c.pitch) <= PITCH_LIMIT);
            assert.ok(c.blend.t >= 0 && c.blend.t <= 1);
        }
        c.recover(); assert.equal(c.state, CAM.FIRST_PERSON);
        assert.ok(c.request(CAM.CINEMATIC_PAIR) || c.state === CAM.CINEMATIC_PAIR, 'still usable after fuzz');
    }
});
test('camera: timed cinematics exit by themselves', () => {
    const c = new CameraController(); c.state = CAM.INTRO_CINEMATIC;
    for (let i = 0; i < 200; i++) c.update(0.05, { eye: { x: 0, y: 1.6, z: 0 } });
    assert.equal(c.state, CAM.FIRST_PERSON);
});

// ---------- collision ----------
const room = () => {
    const w = new CollisionWorld();
    w.addBox({ x: -10, y: -1, z: -10 }, { x: 10, y: 0, z: 10 });   // floor
    w.addBox({ x: 3, y: 0, z: -10 }, { x: 3.2, y: 3, z: 10 });      // wall at x=3
    w.addBox({ x: -10, y: 0, z: 3 }, { x: 10, y: 3, z: 3.2 });      // wall at z=3
    return w;
};
const walk = (w, pos, vel, secs, o = {}) => { let g = true; for (let t = 0; t < secs; t += 1 / 60) { const v = { ...vel }; g = moveCapsule(w, pos, v, 1 / 60, { grounded: g, ...o }).grounded; } return g; };
test('collision: stands on floor, falls onto it from above', () => {
    const w = room(), pos = { x: 0, y: 1, z: 0 }, vel = { x: 0, y: 0, z: 0 };
    let g = false; for (let i = 0; i < 120; i++) g = moveCapsule(w, pos, vel, 1 / 60, { grounded: g }).grounded;
    assert.ok(g); assert.ok(Math.abs(pos.y) < 1e-6);
});
test('collision: wall blocks, and at run speed with a huge dt there is no tunnelling', () => {
    const w = room(), pos = { x: 0, y: 0, z: 0 };
    walk(w, pos, { x: 4, y: 0, z: 0 }, 3);
    assert.ok(pos.x <= 3 - 0.28 + 1e-3 && pos.x > 2.6, `x=${pos.x}`);
    const p2 = { x: 0, y: 0, z: 0 }; moveCapsule(w, p2, { x: 40, y: 0, z: 0 }, 0.25, { grounded: true });
    assert.ok(p2.x < 3, 'did not pass through the wall');
});
test('collision: slides along a wall and stops in a corner', () => {
    const w = room(), pos = { x: 2.5, y: 0, z: 0 };
    walk(w, pos, { x: 2, y: 0, z: 2 }, 1);
    assert.ok(pos.z > 1.5, 'kept moving along the wall'); assert.ok(pos.x < 3 - 0.27);
    walk(w, pos, { x: 2, y: 0, z: 2 }, 3);
    assert.ok(pos.x <= 2.72 + 1e-3 && pos.z <= 2.72 + 1e-3 && pos.x > 2.6 && pos.z > 2.6, `corner ${pos.x},${pos.z}`);
});
test('collision: climbs a step below step height, blocked by one above', () => {
    const w = room(); w.addBox({ x: 1, y: 0, z: -1 }, { x: 2, y: 0.2, z: 1 });
    const pos = { x: 0, y: 0, z: 0 }; walk(w, pos, { x: 2, y: 0, z: 0 }, 0.75);
    assert.ok(Math.abs(pos.y - 0.2) < 1e-6 && pos.x > 1, `step ${pos.x},${pos.y}`);
    const w2 = room(); w2.addBox({ x: 1, y: 0, z: -1 }, { x: 2, y: 0.6, z: 1 });
    const p2 = { x: 0, y: 0, z: 0 }; walk(w2, p2, { x: 2, y: 0, z: 0 }, 1);
    assert.ok(p2.x < 1 && p2.y === 0);
});
test('collision: triangle mesh walls, ramps and corners', () => {
    const w = new CollisionWorld();
    // floor quad + ramp up to y=1 between x 2..5 + triangle wall at z = 2
    w.addTriangles(trianglesFromArrays([-5, 0, -5, -5, 0, 5, 2, 0, 5, 2, 0, -5], [0, 1, 2, 0, 2, 3]));
    w.addTriangles([tri({ x: 2, y: 0, z: -5 }, { x: 2, y: 0, z: 5 }, { x: 5, y: 1, z: 5 }), tri({ x: 2, y: 0, z: -5 }, { x: 5, y: 1, z: 5 }, { x: 5, y: 1, z: -5 })]);
    w.addTriangles(trianglesFromArrays([-5, 0, 2, 5, 0, 2, 5, 3, 2, -5, 3, 2], [0, 1, 2, 0, 2, 3]));
    const pos = { x: 0, y: 0, z: 0 }; walk(w, pos, { x: 0, y: 0, z: 3 }, 2);
    assert.ok(pos.z < 2 - 0.27 && pos.z > 1.6, `tri wall z=${pos.z}`);
    const p2 = { x: 0, y: 0, z: -2 }; walk(w, p2, { x: 2, y: 0, z: 0 }, 2);
    assert.ok(p2.x > 3.5 && Math.abs(p2.y - (p2.x - 2) / 3) < 0.02, `ramp ${p2.x},${p2.y}`);
    const p3 = { x: 0, y: 0, z: 0 }; walk(w, p3, { x: -40, y: 0, z: 40 }, 0.1);
    assert.ok(p3.z < 2, 'no tunnelling through a triangle wall');
});
test('player: accelerates, decelerates, locks when seated', () => {
    const w = room(), inp = new Input(), p = new Player(); p.pos.z = -9;
    inp.keyDown('KeyW'); p.update(1 / 60, inp, w);
    const v1 = p.speed; assert.ok(v1 > 0 && v1 < p.walk);
    for (let i = 0; i < 60; i++) p.update(1 / 60, inp, w);
    assert.ok(Math.abs(p.speed - p.walk) < 0.01);
    inp.keyDown('ShiftLeft'); for (let i = 0; i < 60; i++) p.update(1 / 60, inp, w);
    assert.ok(p.speed > p.walk * 1.5);
    inp.keyUp('KeyW'); inp.keyUp('ShiftLeft'); for (let i = 0; i < 60; i++) p.update(1 / 60, inp, w);
    assert.ok(p.speed < 0.01);
    p.sit({ position: { x: 0, y: 0.45, z: -5 }, facing: 0 }); inp.keyDown('KeyW');
    const z = p.pos.z; for (let i = 0; i < 30; i++) p.update(1 / 60, inp, w);
    assert.equal(p.pos.z, z); assert.ok(p.eye().y < 1.3);
    p.stand(); p.update(1 / 60, inp, w); assert.ok(p.speed > 0);
});

// ---------- shared actions ----------
function pair() {
    const ids = { a: 0, b: 0 }, q = [], runs = [];
    let online = true;
    const mk = (me, other) => new SharedAction({
        send: m => q.push([other, structuredClone(m)]), now: () => clock.t, online: () => online,
        newId: () => me + (++ids[me]), on: { run: (a, p, init) => runs.push([me, a, init]) },
    });
    const clock = { t: 0 };
    const A = mk('a', 'b'), B = mk('b', 'a'), by = { a: A, b: B };
    const flush = (shuffle) => { while (q.length) { const i = shuffle ? Math.floor(shuffle() * q.length) : 0; const [to, m] = q.splice(i, 1)[0]; by[to].onRemote(m); } };
    return { A, B, q, runs, flush, clock, setOnline: v => { online = v; } };
}
test('consent: 1/2 then 2/2, align, execute, complete', () => {
    const { A, B, runs, flush } = pair();
    A.request('waltz'); assert.equal(A.phase, PHASE.REQUESTED); assert.equal(A.votes, 1);
    flush(); assert.equal(B.phase, PHASE.INCOMING); assert.equal(B.action, 'waltz');
    B.accept(); flush(); assert.equal(A.phase, PHASE.ALIGN); assert.equal(A.votes, 2);
    A.aligned(); B.aligned(); flush();
    assert.equal(A.phase, PHASE.EXECUTE); assert.equal(B.phase, PHASE.EXECUTE);
    assert.deepEqual(runs.sort(), [['a', 'waltz', true], ['b', 'waltz', false]]);
    A.finished(); flush(); assert.equal(B.phase, PHASE.COMPLETE);
});
test('consent: wire format is the one 3d.html understands', () => {
    const { A, q } = pair();
    A.request('kneel_kiss');
    const [, m] = q[0];
    assert.equal(m.t, 'vote'); assert.equal(m.kind, 'skill'); assert.equal(m.payload.kind, 'kneel');
    assert.equal(fromWire('dance', {}), 'waltz'); assert.equal(fromWire('skill', { kind: 'tiptoe' }), 'tiptoe_kiss');
    assert.deepEqual(toWire('dine').kind, 'dine');
    assert.equal(validMessage({ t: 'vote', id: 'x1', kind: 'dance', payload: { a: { b: { c: { d: { e: 1 } } } } } }), false, 'too deep');
    assert.equal(validMessage({ t: 'vote', id: 'x1', kind: 'dance', payload: { n: Infinity } }), false);
    assert.equal(validMessage({ t: 'act', id: 'x1', ph: 'explode' }), false);
    assert.equal(validMessage({ t: 'vote-ok', id: '<script>' }), false);
});
test('consent: decline, cancel, timeout, disconnect all return to IDLE', () => {
    let s = pair(); s.A.request('waltz'); s.flush(); s.B.decline(); s.flush();
    assert.equal(s.A.phase, PHASE.IDLE); assert.equal(s.B.phase, PHASE.IDLE);
    s = pair(); s.A.request('waltz'); s.flush(); s.B.accept(); s.flush(); s.B.cancel(); s.flush();
    assert.equal(s.A.phase, PHASE.IDLE);
    s = pair(); s.A.request('waltz'); s.flush(); s.clock.t = 26000; s.A.tick(); s.B.tick(); s.flush();
    assert.equal(s.A.phase, PHASE.IDLE); assert.equal(s.B.phase, PHASE.IDLE);
    s = pair(); s.A.request('waltz'); s.flush(); s.B.accept(); s.flush(); s.setOnline(false); s.A.tick(); s.B.disconnect();
    assert.equal(s.A.phase, PHASE.IDLE); assert.equal(s.B.phase, PHASE.IDLE);
});
test('consent: both ask at once counts as agreement with one initiator', () => {
    const { A, B, runs, flush } = pair();
    A.request('tiptoe_kiss'); B.request('tiptoe_kiss'); flush();
    assert.equal(A.phase, PHASE.ALIGN); assert.equal(B.phase, PHASE.ALIGN);
    assert.notEqual(A.initiator, B.initiator);
    A.aligned(); B.aligned(); flush();
    assert.equal(runs.filter(r => r[2]).length, 1);
});
test('consent: duplicated and out-of-order messages are idempotent', () => {
    const { A, B, q, runs, flush } = pair();
    A.request('waltz');
    const vote = q[0][1]; flush();
    B.onRemote(vote); B.onRemote(vote); assert.equal(B.phase, PHASE.INCOMING);
    B.accept(); const ok = q[0][1]; flush();
    assert.equal(A.onRemote(ok), false); assert.equal(A.phase, PHASE.ALIGN);
    B.aligned(); const al = q[0][1]; A.aligned(); flush();
    A.onRemote(al); B.onRemote({ t: 'act', id: A.id, ph: 'align' });
    assert.equal(runs.length, 2);
    A.finished(); const done = q[0][1]; flush(); B.onRemote(done); B.onRemote(done);
    assert.equal(B.phase, PHASE.COMPLETE);
    // late messages about a finished id change nothing
    A.reset(); assert.equal(A.onRemote(vote), false); assert.equal(A.onRemote(ok), false);
    // an ok for an unknown id is ignored
    assert.equal(B.onRemote({ t: 'vote-ok', id: 'zzz' }), false);
});
test('consent: fuzz with shuffled, duplicated delivery never wedges', () => {
    const r = rng(7), acts = ['waltz', 'tiptoe_kiss', 'dine', 'selfie'];
    for (let run = 0; run < 300; run++) {
        const s = pair();
        for (let i = 0; i < 40; i++) {
            const who = r() < 0.5 ? s.A : s.B, x = r();
            if (x < 0.25) who.request(acts[Math.floor(r() * acts.length)]);
            else if (x < 0.4) who.accept(); else if (x < 0.45) who.decline(); else if (x < 0.5) who.cancel();
            else if (x < 0.65) who.aligned(); else if (x < 0.75) who.finished();
            else if (x < 0.8 && s.q.length) s.q.push(s.q[Math.floor(r() * s.q.length)]); // duplicate
            if (r() < 0.5) s.flush(r);
            s.clock.t += r() * 3000; s.A.tick(); s.B.tick();
        }
        s.flush(r);
        s.clock.t += 120000; s.A.tick(); s.B.tick(); s.flush(r); s.A.tick(); s.B.tick();
        assert.equal(s.A.phase, PHASE.IDLE, `run ${run} A`); assert.equal(s.B.phase, PHASE.IDLE, `run ${run} B`);
    }
});

// ---------- prompts ----------
test('interaction: nearest anchor, only implemented actions prompt', () => {
    const im = new InteractionManager();
    const anchors = [{ id: 'c1', type: 'seat', position: { x: 1, y: 0, z: 0 } }, { id: 't', type: 'table', position: { x: 5, y: 0, z: 0 } }];
    const n = im.nearest(anchors, { x: 0, z: 0 });
    assert.equal(n.anchor.id, 'c1'); assert.equal(n.action, 'sit');
    assert.equal(im.nearest(anchors, { x: 0, z: 0 }, { partnerOnline: true }).action, 'sit_together');
    assert.equal(im.nearest(anchors, { x: 20, z: 0 }), null);
    const partner = [{ id: 'p', type: 'partner', position: { x: 0.5, y: 0, z: 0 } }];
    const acts = im.nearest(partner, { x: 0, z: 0 }, { partnerOnline: true }).actions;
    for (const id of acts) assert.ok(ACTIONS[id].implemented, id);
    assert.ok(!acts.includes('hug') && !acts.includes('proposal'));
    assert.equal(im.nearest(partner, { x: 0, z: 0 }), null, 'partner actions need the partner online');
    const flagged = new InteractionManager({ flags: { ...im.flags, kneel_kiss: false } });
    assert.ok(!flagged.nearest(partner, { x: 0, z: 0 }, { partnerOnline: true }).actions.includes('kneel_kiss'));
});

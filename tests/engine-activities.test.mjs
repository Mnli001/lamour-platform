import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Restaurant, STEP, SHARED_STEPS, DURATION, MENU_IDS, cleanOrder, validRestaurantMessage } from '../public/templates/engine/gameplay/restaurant.js';
import { PortraitDate, Drawing, PSTEP, LIMITS, validPng, validPortraitMessage } from '../public/templates/engine/gameplay/portrait.js';
import { SharedAction } from '../public/templates/engine/gameplay/interaction.js';
import { CAM } from '../public/templates/engine/core/camera.js';

const rng = seed => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;

/** Two peers on a queued link. drop/dup are probabilities; deliver() flushes in order. */
function link(o = {}) {
    const clock = { t: 0 }, now = () => clock.t, q = [], wire = [], up = { v: true }, r = o.rand || Math.random;
    const send = to => m => {
        wire.push(m);
        if (!up.v || r() < (o.drop || 0)) return;
        q.push([to, JSON.parse(JSON.stringify(m))]);
        if (r() < (o.dup || 0)) q.push([to, JSON.parse(JSON.stringify(m))]);
    };
    const peers = {};
    const deliver = () => { for (let n = 0; q.length && n < 10000; n++) { const [to, m] = q.shift(); if (up.v) peers[to](m); } };
    return { clock, now, send, peers, deliver, up, wire, q };
}

function restaurantPair(o = {}) {
    const L = link(o), ev = { A: [], B: [] };
    const A = new Restaurant({ role: 'him', send: L.send('B'), now: L.now, online: () => L.up.v, emit: (t, d) => ev.A.push([t, d]) });
    const B = new Restaurant({ role: 'her', send: L.send('A'), now: L.now, online: () => L.up.v, emit: (t, d) => ev.B.push([t, d]) });
    L.peers.A = m => A.onRemote(m); L.peers.B = m => B.onRemote(m);
    const step = (ms = 250) => { L.clock.t += ms; A.tick(); B.tick(); L.deliver(); };
    const run = (sec) => { for (let i = 0; i < sec * 4; i++) step(); };
    return { L, A, B, ev, step, run };
}

// ---------- restaurant ----------
test('restaurant: full happy path for two peers, consent through SharedAction', () => {
    const P = restaurantPair();
    // consent: real SharedAction on both sides, run() starts the restaurant
    const SA = {}, ids = ['aaa', 'bbb'];
    for (const [me, other, R, host] of [['A', 'B', P.A, true], ['B', 'A', P.B, false]]) {
        SA[me] = new SharedAction({ send: m => P.L.q.push(['sa' + other, m]), now: P.L.now, newId: () => ids.shift(),
            on: { run: () => R.begin({ id: SA[me].id, host }), phase: p => R.consentPhase(p) } });
        R.shared = SA[me];
    }
    P.L.peers.saA = m => SA.A.onRemote(m); P.L.peers.saB = m => SA.B.onRemote(m);
    assert.ok(P.A.approach()); assert.ok(P.A.requestSeat()); assert.equal(P.A.step, STEP.CONSENT);
    P.L.deliver(); assert.ok(SA.B.accept()); P.L.deliver();
    SA.A.aligned(); SA.B.aligned(); P.L.deliver();
    assert.equal(P.A.step, 'SEATED'); assert.equal(P.B.step, 'SEATED'); assert.equal(P.A.id, P.B.id);
    assert.ok(P.ev.A.some(([t, d]) => t === 'camera' && d.state === CAM.CINEMATIC_PAIR));
    P.run(3.5); assert.ok(P.ev.A.some(([t, d]) => t === 'camera' && d.state === CAM.FIRST_PERSON_SEATED));
    P.run(12); assert.equal(P.A.step, 'ORDERING'); assert.equal(P.B.step, 'ORDERING');
    // private selections
    assert.ok(P.A.turnPage(1)); assert.ok(P.A.select('main', 'm1')); assert.ok(P.A.select('drink', 'w2')); assert.equal(P.A.select('main', 'zz'), false);
    assert.ok(P.B.select('starter', 's3')); assert.ok(P.B.select('main', 'm5')); assert.ok(P.B.select('drink', 'w4')); assert.ok(P.B.select('dessert', 'd1'));
    const before = JSON.stringify(P.L.wire);
    assert.ok(!/m1|w2|m5|w4|s3|d1/.test(before), 'nothing selected has left either side');
    assert.ok(P.A.confirm()); P.step();
    assert.ok(!JSON.stringify(P.L.wire).includes('m1'), 'host order is not sent before recording');
    assert.equal(P.A.step, 'ORDERING', 'waits for the partner');
    assert.ok(P.B.confirm()); assert.equal(P.B.confirm(), false, 'confirm is once'); P.step();
    assert.equal(P.A.step, 'ORDERS_RECORDED'); assert.equal(P.B.step, 'ORDERS_RECORDED');
    assert.deepEqual(P.B.orders.him, { main: 'm1', drink: 'w2' });
    assert.deepEqual(P.A.orders.her, { starter: 's3', main: 'm5', dessert: 'd1', drink: 'w4' });
    const seen = new Set();
    for (let i = 0; i < 400 && P.A.step !== 'DINING'; i++) { P.step(); seen.add(P.B.step); }
    for (const s of ['DRINKS_POURED', 'FOOD_PREPARING', 'CART_DELIVERY', 'DINING']) assert.ok(seen.has(s), s);
    assert.ok(P.B.clink()); P.step(); assert.equal(P.A.step, 'CLINK'); assert.equal(P.B.step, 'CLINK');
    P.run(5); assert.equal(P.A.step, 'DINING'); assert.equal(P.B.step, 'DINING');
    assert.ok(P.B.leave()); P.run(2);
    assert.equal(P.A.step, STEP.IDLE); assert.equal(P.B.step, STEP.IDLE);
    assert.ok(P.L.wire.every(m => validRestaurantMessage(m) || m.t.startsWith('vote') || m.t === 'act'), 'every restaurant message validates');
});

test('restaurant: solo, the waiter serves one and nothing is sent', () => {
    const sent = [], clock = { t: 0 }, ev = [];
    const R = new Restaurant({ role: 'her', send: m => sent.push(m), now: () => clock.t, emit: (t, d) => ev.push(t) });
    const SA = new SharedAction({ send: m => sent.push(m), now: () => clock.t, online: () => false, on: { run: () => R.begin({ id: 'solo1', host: true, solo: true }) } });
    R.shared = SA; R.approach(); R.requestSeat();
    assert.equal(R.step, 'SEATED');
    const go = s => { for (let i = 0; i < s * 4; i++) { clock.t += 250; R.tick(); } };
    go(15); assert.equal(R.step, 'ORDERING');
    R.select('main', 'm3'); R.select('drink', 'w6'); assert.ok(R.confirm());
    assert.equal(R.step, 'ORDERS_RECORDED');
    go(80); assert.equal(R.step, 'DINING'); assert.ok(R.clink()); assert.equal(R.step, 'CLINK');
    R.leave(); go(3); assert.equal(R.step, STEP.IDLE);
    assert.equal(sent.length, 0); assert.ok(ev.includes('order'));
});

test('restaurant: validation and whitelist', () => {
    assert.equal(cleanOrder({ main: 'm1' }), null);
    assert.deepEqual(cleanOrder({ main: 'm1', drink: 'w1', starter: 'x', extra: 'm2' }), { main: 'm1', drink: 'w1' });
    assert.equal(validRestaurantMessage({ t: 'ro', id: 'abc', o: { main: '<img>', drink: 'w1' } }), false);
    assert.equal(validRestaurantMessage({ t: 'rs', id: 'abc', st: 99, seq: 1, c: {} }), false);
    assert.equal(validRestaurantMessage({ t: 'rs', id: 'A B', st: 0, seq: 1, c: {} }), false);
    assert.equal(validRestaurantMessage({ t: 'rc', id: 'abc', n: 1.5 }), false);
    assert.equal(validRestaurantMessage({ t: 'rx', id: 'abc' }), true);
    // menu ids match 3d.html's MENU
    assert.deepEqual(Object.values(MENU_IDS).flatMap(c => c.items).length, 18);
});

test('restaurant: host disconnect while ordering serves one; guest resyncs on reconnect', () => {
    const P = restaurantPair();
    P.A.begin({ id: 'r1', host: true }); P.B.begin({ id: 'r1', host: false }); P.run(15);
    assert.equal(P.B.step, 'ORDERING');
    P.L.up.v = false; P.step();
    P.A.select('main', 'm2'); P.A.select('drink', 'w1'); P.A.confirm();
    assert.equal(P.A.step, 'ORDERS_RECORDED', 'partner offline: waiter serves one');
    P.run(10); assert.equal(P.B.step, 'ORDERING', 'guest frozen');
    P.L.up.v = true; P.B.reconnect(); P.step();
    assert.equal(P.B.step, P.A.step); assert.deepEqual(P.B.orders.him, { main: 'm2', drink: 'w1' });
});

test('restaurant: guest gives up after grace, never stuck', () => {
    const P = restaurantPair();
    P.A.begin({ id: 'r2', host: true }); P.B.begin({ id: 'r2', host: false }); P.run(2);
    P.L.up.v = false; P.run(60);
    assert.equal(P.B.step, STEP.IDLE);
    P.L.up.v = true; P.run(5); // host heartbeats for a closed id are ignored
    assert.equal(P.B.step, STEP.IDLE);
});

test('restaurant fuzz: 300 random disconnect, duplicate and cancel sequences always end idle', () => {
    const ops = ['tick', 'tick', 'tick', 'drop', 'up', 'leaveA', 'leaveB', 'pickA', 'pickB', 'confA', 'confB', 'clinkA', 'clinkB', 'reconA', 'reconB', 'dupBeginB', 'junk', 'page'];
    for (let seed = 1; seed <= 300; seed++) {
        const r = rng(seed), P = restaurantPair({ rand: r, drop: r() * 0.3, dup: r() * 0.3 });
        const id = 's' + seed;
        P.A.begin({ id, host: true }); if (r() < 0.8) P.B.begin({ id, host: false });
        const any = a => a[(r() * a.length) | 0];
        for (let i = 0; i < 120; i++) {
            const op = any(ops);
            if (op === 'tick') P.step(250 + r() * 8000);
            else if (op === 'drop') { P.L.up.v = false; P.A.disconnect(); P.B.disconnect(); }
            else if (op === 'up') P.L.up.v = true;
            else if (op === 'leaveA') P.A.leave(); else if (op === 'leaveB') P.B.leave();
            else if (op === 'pickA' || op === 'pickB') { const R = op === 'pickA' ? P.A : P.B; const c = any(Object.keys(MENU_IDS)); R.select(c, any(MENU_IDS[c].items)); }
            else if (op === 'confA') P.A.confirm(); else if (op === 'confB') P.B.confirm();
            else if (op === 'clinkA') P.A.clink(); else if (op === 'clinkB') P.B.clink();
            else if (op === 'reconA') P.A.reconnect(); else if (op === 'reconB') P.B.reconnect();
            else if (op === 'dupBeginB') P.B.begin({ id, host: false });
            else if (op === 'junk') { P.A.onRemote({ t: 'rs', id, st: (r() * 20) | 0, seq: (r() * 5) | 0, c: {} }); P.B.onRemote({ t: 'ro', id, o: { main: 'm9' } }); P.B.onRemote(null); }
            else if (op === 'page') P.A.turnPage(r() < 0.5 ? -1 : 1);
            for (const R of [P.A, P.B]) assert.ok(R.step === STEP.IDLE || R.step === STEP.APPROACH || SHARED_STEPS.includes(R.step), `seed ${seed}: bad step ${R.step}`);
        }
        // nobody does anything for long enough: every step has a cap, so both must end idle
        P.L.up.v = true;
        const cap = Object.values(DURATION).reduce((a, b) => a + b, 0) + 120;
        for (let t = 0; t < cap && (P.A.step !== STEP.IDLE || P.B.step !== STEP.IDLE); t += 1) P.step(1000);
        assert.equal(P.A.step, STEP.IDLE, `seed ${seed} host`); assert.equal(P.B.step, STEP.IDLE, `seed ${seed} guest`);
    }
});

// ---------- portrait ----------
const png = (tag, len = 200) => 'data:image/png;base64,' + (tag + 'A'.repeat(len)).replace(/[^A-Za-z0-9+/]/g, 'A');

function portraitPair(o = {}) {
    const L = link(o), ev = { A: [], B: [] }, saved = [];
    const mk = (who, to) => new PortraitDate({ send: L.send(to), online: () => L.up.v, emit: (t, d) => ev[who].push([t, d]),
        render: o.render ? o.render(who) : () => png('img' + who), download: (u, f) => saved.push(f), persist: async rec => saved.push(rec) });
    const A = mk('A', 'B'), B = mk('B', 'A');
    L.peers.A = m => A.onRemote(m); L.peers.B = m => B.onRemote(m);
    return { L, A, B, ev, saved };
}
function scribble(d, n, x = 0.123456) { d.begin({ color: '#ff0000', size: 6 }); for (let i = 0; i < n; i++) d.point(x + i * 1e-4, 0.654321); d.end(); }

test('portrait: drawing model, caps, undo/redo/clear', () => {
    const d = new Drawing();
    scribble(d, 10); scribble(d, 5);
    assert.equal(d.strokes.length, 2); assert.ok(d.undo()); assert.equal(d.strokes.length, 1); assert.ok(d.redo()); assert.equal(d.strokes.length, 2);
    assert.ok(d.clear()); assert.equal(d.strokes.length, 0); assert.ok(d.undo()); assert.equal(d.strokes.length, 2, 'clear is undoable');
    d.begin({ color: 'red', size: 999, eraser: true }); d.point(2, -1); d.end();
    const s = d.strokes.at(-1); assert.equal(s.color, '#222222'); assert.equal(s.size, LIMITS.sizeMax); assert.ok(s.eraser); assert.deepEqual(s.pts, [1, 0]);
    const big = new Drawing(); big.begin({}); for (let i = 0; i < 5000; i++) big.point(0.5, 0.5); big.end();
    assert.equal(big.strokes[0].pts.length / 2, LIMITS.pointsPerStroke);
    for (let i = 0; i < LIMITS.strokes + 10; i++) { big.begin({}); big.point(0.1, 0.1); big.end(); }
    assert.equal(big.strokes.length, LIMITS.strokes); assert.ok(big.pointCount <= LIMITS.points);
});

test('portrait: no stroke data on the wire before the reveal; synced reveal and image exchange', () => {
    const P = portraitPair();
    P.A.begin({ id: 'p1', host: true }); P.B.begin({ id: 'p1', host: false });
    assert.ok(P.ev.A.some(([t, d]) => t === 'camera' && d.state === CAM.PORTRAIT_DRAWING));
    scribble(P.A.drawing, 50, 0.111111); scribble(P.B.drawing, 50, 0.222222);
    P.A.ready(); P.L.deliver();
    assert.equal(P.A.step, PSTEP.READY); assert.equal(P.B.step, PSTEP.DRAWING);
    assert.equal(P.A._send({ t: 'pimg', i: 0, n: 1, d: 'AAAA' }), false, 'images are refused before the handshake');
    assert.ok(P.A.unready()); assert.ok(P.A.ready()); P.L.deliver();
    const pre = JSON.stringify(P.L.wire);
    assert.ok(!/0\.111|0\.222|0\.654|pts|strokes|pimg/.test(pre), 'nothing but phases before the reveal: ' + pre);
    assert.ok(P.L.wire.every(m => m.t === 'pt'));
    P.B.ready(); P.L.deliver();
    assert.equal(P.A.step, PSTEP.DONE); assert.equal(P.B.step, PSTEP.DONE);
    assert.ok(P.ev.A.some(([t, d]) => t === 'camera' && d.state === CAM.CINEMATIC_REVEAL));
    assert.ok(P.ev.B.some(([t, d]) => t === 'camera' && d.state === CAM.CINEMATIC_REVEAL));
    assert.equal(P.A.theirs, png('imgB')); assert.equal(P.B.theirs, png('imgA'));
    const firstImg = P.L.wire.findIndex(m => m.t === 'pimg'), firstReveal = P.L.wire.findIndex(m => m.ph === 'reveal');
    assert.ok(firstReveal >= 0 && firstImg > firstReveal);
    assert.ok(!/0\.111|0\.222|pts|strokes/.test(JSON.stringify(P.L.wire)), 'strokes never sent, even after');
    assert.ok(P.A.download('theirs')); assert.ok(P.saved[0].endsWith('.png'));
    return P.A.saveToMuseum().then(ok => { assert.ok(ok); assert.equal(P.saved[1].mine, png('imgA')); });
});

test('portrait: size caps and PNG validation', () => {
    assert.ok(validPng(png('x')));
    assert.equal(validPng('data:image/jpeg;base64,AAAA'), false);
    assert.equal(validPng('data:image/png;base64,<script>'), false);
    assert.equal(validPng(png('x', LIMITS.imageBytes)), false, 'over the cap');
    assert.equal(validPortraitMessage({ t: 'pimg', id: 'p', i: 0, n: 1, d: 'A'.repeat(LIMITS.chunk + 1) }), false);
    assert.equal(validPortraitMessage({ t: 'pimg', id: 'p', i: 3, n: 2, d: 'A' }), false);
    assert.equal(validPortraitMessage({ t: 'pt', id: 'p', ph: 'strokes' }), false);
    // a large but legal image crosses in chunks, every one valid
    const big = png('big', 100000);
    const P = portraitPair({ render: w => () => w === 'A' ? big : png('small') });
    P.A.begin({ id: 'p2', host: true }); P.B.begin({ id: 'p2', host: false }); P.A.ready(); P.B.ready(); P.L.deliver();
    assert.equal(P.B.theirs, big);
    assert.ok(P.L.wire.filter(m => m.t === 'pimg').length > 1);
    assert.ok(P.L.wire.every(m => validPortraitMessage(m) && JSON.stringify(m).length < 20000));
    // an oversized render is never sent
    const Q = portraitPair({ render: w => () => png('huge', LIMITS.imageBytes + 10) });
    Q.A.begin({ id: 'p3', host: true }); Q.B.begin({ id: 'p3', host: false }); Q.A.ready(); Q.B.ready(); Q.L.deliver();
    assert.equal(Q.L.wire.filter(m => m.t === 'pimg').length, 0);
    assert.ok(Q.ev.A.some(([t, d]) => t === 'toast' && d.reason === 'image_invalid'));
});

test('portrait: disconnect mid-drawing keeps the drawing; reconnect resumes; cancel goes idle', () => {
    const P = portraitPair();
    P.A.begin({ id: 'p4', host: true }); P.B.begin({ id: 'p4', host: false });
    scribble(P.B.drawing, 20); P.B.ready(); P.L.deliver();
    P.L.up.v = false; P.A.tick(); P.B.tick();
    assert.equal(P.A.theyReady, false); assert.equal(P.B.drawing.strokes.length, 1);
    scribble(P.A.drawing, 10); P.A.ready(); assert.equal(P.A.step, PSTEP.READY, 'no reveal while offline');
    P.L.up.v = true; P.A.reconnect(); P.B.reconnect(); P.L.deliver();
    assert.equal(P.A.step, PSTEP.DONE); assert.equal(P.B.step, PSTEP.DONE);
    assert.ok(P.A.cancel()); P.L.deliver();
    assert.equal(P.A.step, PSTEP.IDLE); assert.equal(P.B.step, PSTEP.IDLE);
    assert.equal(P.A.drawing.strokes.length, 1, 'drawing kept after cancel');
    assert.equal(P.A.onRemote({ t: 'pt', id: 'p4', ph: 'ready' }), false, 'closed session ignored');
    const solo = new PortraitDate({ send: () => assert.fail('solo sends nothing'), render: () => png('s') });
    solo.begin({ id: 'p5', host: true, solo: true }); scribble(solo.drawing, 3); solo.ready();
    assert.equal(solo.step, PSTEP.DONE); assert.equal(solo.mine, png('s'));
});

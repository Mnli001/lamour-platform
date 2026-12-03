import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Restaurant, STEP, MENU_IDS, COMPANION_DECIDES_MS, validRestaurantMessage, cleanOrder } from '../public/templates/engine/gameplay/restaurant.js';
import { MENU } from '../public/templates/engine/gameplay/restaurant-menu.js';
import { pairSeat, tableFrame, placeOf, restaurantActivity, RESTAURANT_MSG } from '../public/templates/engine/gameplay/restaurant-view.js';
import { ActivityRunner } from '../public/templates/engine/gameplay/activities.js';
import { validNet } from '../public/templates/engine/core/net.js';

const ROOT = new URL('../', import.meta.url);

test('menu text in the engine is identical to MENU in 3d.html (names, descriptions, colours, ids)', () => {
    const html = readFileSync(new URL('public/templates/3d.html', ROOT), 'utf8');
    const start = html.indexOf('const MENU = {'), end = html.indexOf('const MENU_ORDER', start);
    assert.ok(start > 0 && end > start, 'MENU block found in 3d.html');
    const classic = Function('return ' + html.slice(start + 'const MENU = '.length, end).trim().replace(/;\s*$/, ''))();
    assert.deepEqual(JSON.parse(JSON.stringify(MENU)), classic);
    for (const k of Object.keys(MENU_IDS)) assert.deepEqual(MENU[k].items.map(i => i[0]), MENU_IDS[k].items, k);
});

function solo(rand = () => 0.5) {
    const clock = { t: 0 }, ev = [], sent = [];
    const R = new Restaurant({ role: 'him', send: m => sent.push(m), now: () => clock.t, rand, emit: (t, d) => ev.push([t, d]) });
    R.begin({ id: 'solo1', host: true, solo: true });
    const go = s => { for (let i = 0; i < s * 4; i++) { clock.t += 250; R.tick(); } };
    return { R, ev, sent, go, clock };
}

test('solo: the AI companion orders by itself 7 s into ordering; the waiter then takes both orders', () => {
    const { R, ev, go, sent } = solo();
    go(14); assert.equal(R.step, 'ORDERING');
    assert.equal(R.orders.her, null);
    go(COMPANION_DECIDES_MS / 1000 + 0.5);
    assert.ok(cleanOrder(R.orders.her), 'companion ordered a main and a drink');
    assert.ok(ev.some(([t]) => t === 'companion'));
    assert.equal(R.step, 'ORDERING', 'the waiter still waits for the player');
    R.select('main', 'm1'); R.select('drink', 'w6'); assert.ok(R.confirm());
    assert.equal(R.step, 'ORDERS_RECORDED');
    assert.ok(ev.some(([t, d]) => t === 'order' && d.role === 'her'), 'both orders are read out');
    assert.equal(sent.length, 0, 'solo sends nothing');
});

test('solo: confirming before the companion decided makes it order at once (the waiter never waits)', () => {
    const { R, go } = solo(() => 0.99);
    go(14); R.select('main', 'm2'); R.select('drink', 'w1'); R.confirm();
    assert.equal(R.step, 'ORDERS_RECORDED');
    assert.deepEqual(Object.keys(R.orders.her).sort(), ['drink', 'main'], 'rand 0.99: no dessert');
    assert.ok(MENU_IDS.main.items.includes(R.orders.her.main));
});

test('companion ordering never happens with a real partner', () => {
    const clock = { t: 0 }, R = new Restaurant({ role: 'him', send: () => {}, now: () => clock.t, online: () => true });
    R.begin({ id: 'duo1', host: true });
    for (let i = 0; i < 120; i++) { clock.t += 250; R.tick(); }
    assert.equal(R.step, 'ORDERING'); assert.equal(R.orders.her, null);
});

test('eat and drink: only once the food is served, mirrored to the partner, validated', () => {
    const clock = { t: 0 }, q = [], evA = [], evB = [];
    const A = new Restaurant({ role: 'him', send: m => q.push(['B', m]), now: () => clock.t, online: () => true, emit: (t, d) => evA.push([t, d]) });
    const B = new Restaurant({ role: 'her', send: m => q.push(['A', m]), now: () => clock.t, online: () => true, emit: (t, d) => evB.push([t, d]) });
    const flush = () => { while (q.length) { const [to, m] = q.shift(); (to === 'A' ? A : B).onRemote(JSON.parse(JSON.stringify(m))); } };
    const run = s => { for (let i = 0; i < s * 4; i++) { clock.t += 250; A.tick(); B.tick(); flush(); } };
    A.begin({ id: 'g1', host: true }); flush(); run(14);
    assert.equal(A.gesture('eat'), false, 'no eating before the food');
    A.select('main', 'm1'); A.select('drink', 'w2'); A.confirm(); B.select('main', 'm3'); B.select('drink', 'w5'); B.confirm(); flush();
    for (let i = 0; i < 600 && A.step !== 'DINING'; i++) run(0.25);
    assert.equal(A.step, 'DINING'); assert.equal(B.step, 'DINING');
    assert.ok(B.gesture('drink')); flush();
    assert.ok(evB.some(([t, d]) => t === 'dine' && d.role === 'her' && d.a === 'drink'), 'own gesture shown');
    assert.ok(evA.some(([t, d]) => t === 'dine' && d.role === 'her' && d.a === 'drink'), 'partner sees it on her side');
    assert.equal(A.gesture('dance'), false);
    assert.equal(validRestaurantMessage({ t: 'rd', id: 'g1', a: 'eat' }), true);
    assert.equal(validRestaurantMessage({ t: 'rd', id: 'g1', a: '<script>' }), false);
    assert.equal(A.onRemote({ t: 'rd', id: 'other', a: 'eat' }), false, 'gesture for another session ignored');
});

test('net layer lets every restaurant message type through (and still rejects junk)', () => {
    for (const t of RESTAURANT_MSG) assert.equal(validNet({ t, id: 'abc' }), true, t);
    assert.equal(validNet({ t: 'rzz', id: 'abc' }), false);
});

const seats = [
    { id: 'T1_S1', type: 'dine_seat', position: { x: -4.95, y: 0, z: 4.25 }, target: { x: -4.95, y: 0, z: 3.5 }, facing: Math.PI / 2 },
    { id: 'T1_S2', type: 'dine_seat', position: { x: -3.05, y: 0, z: 4.25 }, target: { x: -3.05, y: 0, z: 3.5 }, facing: -Math.PI / 2 },
    { id: 'T2_S1', type: 'dine_seat', position: { x: 2, y: 0, z: 4.25 }, target: { x: 2, y: 0, z: 3.5 }, facing: Math.PI / 2 },   // a lone seat: no pair
    { id: 'chair', type: 'seat', position: { x: -4, y: 0, z: 2 }, target: { x: -4, y: 0, z: 2 }, facing: Math.PI },
];

test('seat pairing and table layout: the other chair, plates between each diner and the centre, glass to the right', () => {
    assert.equal(pairSeat(seats, seats[0]).id, 'T1_S2'); assert.equal(pairSeat(seats, seats[1]).id, 'T1_S1');
    assert.equal(pairSeat(seats, seats[2]), null); assert.equal(pairSeat(seats, seats[3]), null);
    // a world that names the facing seat (portrait sitters, v1.3) is followed, and a named pair is never split by a third seat
    const P = [{ id: 'A', type: 'portrait_model', pair: 'B', target: { x: 0, z: 0 }, facing: Math.PI / 2 }, { id: 'B', type: 'portrait_model', pair: 'A', target: { x: 3, z: 0 }, facing: -Math.PI / 2 },
        { id: 'M', type: 'portrait_model', target: { x: -3, z: 0.5 }, facing: -Math.PI / 2 }];
    assert.equal(pairSeat(P, P[0]).id, 'B'); assert.equal(pairSeat(P, P[1]).id, 'A'); assert.equal(pairSeat(P, P[2]), null);
    const f = tableFrame(seats[0], seats[1], 0);
    assert.deepEqual([f.c.x, f.c.z], [-4, 3.5]); assert.ok(Math.abs(f.c.y - 0.76) < 1e-9);
    const me = placeOf(f, 'me'), them = placeOf(f, 'partner');
    assert.ok(me.plate.x > -4.95 && me.plate.x < -4, 'my plate between me and the centre');
    assert.ok(them.plate.x < -3.05 && them.plate.x > -4, 'their plate between them and the centre');
    // facing +x, the right hand is -z
    assert.ok(me.glass.z < me.plate.z, 'my glass on my right'); assert.ok(them.glass.z > them.plate.z, 'their glass on their right');
});

test('dine activity: offered only at a seat with a partner chair; the agreeing partner walks to the other chair', () => {
    let walked = null;
    const ctx = { anchors: seats, remote: () => true, say: () => {}, holding: () => false, player: { auto: null, seat: null }, cam: { recover() {} }, companion: { mode: 'follow' },
        st: { set: () => true, state: 'APPROACHING', recover() {} }, walkRoute: a => { walked = a; }, sendSync() {}, shared: { request() {} } };
    const view = restaurantActivity({ THREE: {}, scene: {}, camera: {}, ctx, gift: { him: 'Бат', her: 'Сараа' } });
    const act = view.activity;
    assert.equal(act.available(seats[0], ctx), true); assert.equal(act.available(seats[2], ctx), false);
    const runner = new ActivityRunner({ ctx, list: [act] });
    assert.equal(runner.label(seats[0]), 'ширээнд хамт суух');
    assert.ok(runner.run('dine', 'T1_S1', { initiator: true })); assert.equal(walked.id, 'T1_S1', 'the one who asked takes the chair they chose');
    runner.active = null;
    assert.ok(runner.run('dine', 'T1_S1', { initiator: false })); assert.equal(walked.id, 'T1_S2', 'the partner takes the other chair');
});

test('a guest whose walk to the table failed answers a host snapshot with leave (no ghost dinner); a freshly loaded page stays silent', () => {
    const sent = [];
    const ctx = { anchors: seats, remote: () => true, runnerActive: () => null, net: { sendShared: m => sent.push(m) } };
    const view = restaurantActivity({ THREE: {}, scene: {}, camera: {}, ctx });
    // a page that just loaded (the partner reloaded): silent at any step, the host invites it back
    assert.equal(view.onRemote({ t: 'rs', id: 'abc12', st: 0, seq: 1, c: { him: false, her: false } }), false);
    assert.equal(sent.length, 0);
    // this page agreed and walked to the other chair, but never sat: tell the host while the dinner is only starting
    view.activity.resolve(seats[0], ctx, { initiator: false });
    assert.equal(view.onRemote({ t: 'rs', id: 'abc12', st: 0, seq: 1, c: { him: false, her: false } }), false);
    assert.deepEqual(sent, [{ t: 'rx', id: 'abc12' }]);
    assert.equal(view.machine.step, STEP.IDLE);
    // mid-dinner: silent, the host keeps dining with the AI companion
    assert.equal(view.onRemote({ t: 'rs', id: 'abc12', st: 8, seq: 9, c: { him: true, her: true } }), false);
    assert.equal(sent.length, 1);
});

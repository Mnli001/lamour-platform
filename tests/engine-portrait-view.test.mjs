import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PortraitDate, PSTEP, validPortraitMessage } from '../public/templates/engine/gameplay/portrait.js';
import { portraitActivity, PORTRAIT_MSG, PALETTE, SIZES } from '../public/templates/engine/gameplay/portrait-view.js';
import { ActivityRunner } from '../public/templates/engine/gameplay/activities.js';
import { ACTIONS, fromWire, toWire } from '../public/templates/engine/gameplay/interaction.js';
import { validNet } from '../public/templates/engine/core/net.js';

const png = tag => 'data:image/png;base64,' + (tag + 'A'.repeat(400)).replace(/[^A-Za-z0-9+/]/g, 'A');
const stations = [
    { id: 'P1', type: 'portrait_model', position: { x: 5.35, y: 0, z: -4.3 }, target: { x: 4.6, y: 0, z: -4.3 }, facing: 0 },
    { id: 'P2', type: 'portrait_model', position: { x: 5.35, y: 0, z: -1.7 }, target: { x: 4.6, y: 0, z: -1.7 }, facing: Math.PI },
    { id: 'D1', type: 'dine_seat', position: { x: 4.6, y: 0, z: -3 }, target: { x: 4.6, y: 0, z: -3 }, facing: Math.PI },   // another kind: never paired with a station
];

test('portrait is a shared engine action that survives the wire', () => {
    assert.equal(ACTIONS.portrait.shared, true);
    const w = toWire('portrait', { anchor: 'P1' }); assert.equal(fromWire(w.kind, w.payload), 'portrait');
    for (const t of PORTRAIT_MSG) assert.equal(validNet({ t, id: 'abc' }), true, t);
    assert.ok(PALETTE.length >= 6 && SIZES.length === 3);
});

test('portrait activity: offered at a station with a partner station; the agreeing partner takes the other one', () => {
    let walked = null;
    const ctx = { anchors: stations, remote: () => true, say: () => {}, holding: () => false, player: { auto: null, seat: null }, cam: { recover() {} }, companion: { mode: 'follow' },
        st: { set: () => true, state: 'APPROACHING', recover() {} }, walkRoute: a => { walked = a; }, sendSync() {}, shared: { request() {} } };
    const view = portraitActivity({ THREE: {}, scene: {}, ctx, gift: { him: 'Бат', her: 'Сараа' } });
    assert.equal(view.activity.available(stations[0], ctx), true);
    assert.equal(view.activity.available(stations[2], ctx), false, 'a lone seat of another kind is no station');
    const runner = new ActivityRunner({ ctx, list: [view.activity] });
    assert.equal(runner.label(stations[0]), 'хамтдаа хөрөг зурах');
    runner.run('portrait', 'P1', { initiator: true }); assert.equal(walked.id, 'P1');
    runner.active = null; runner.run('portrait', 'P1', { initiator: false }); assert.equal(walked.id, 'P2');
});

test('portrait over the engine link: the two screens begin at different moments with the vote id; hello recovers the ready state; no strokes ever sent', () => {
    const wire = [], q = [];
    const mk = (to, tag) => new PortraitDate({ send: m => { wire.push(m); q.push([to, JSON.parse(JSON.stringify(m))]); }, render: () => png(tag), online: () => true });
    const A = mk('B', 'host'), B = mk('A', 'guest');
    const flush = () => { while (q.length) { const [to, m] = q.shift(); (to === 'A' ? A : B).onRemote(m); } };
    const id = 'k3v9x2q';                                   // the SharedAction vote id both sides know
    assert.ok(A.begin({ id, host: true })); A.reconnect();   // host sits first and says hello into the void
    A.drawing.begin({ color: '#c25b6e', size: 8 }); A.drawing.point(0.1, 0.2); A.drawing.point(0.3, 0.4); A.drawing.end();
    assert.ok(A.ready()); flush();                          // its 'ready' is lost: the guest has not begun yet
    assert.ok(B.begin({ id, host: false })); B.reconnect(); flush();   // the guest's hello makes the host repeat 'ready'
    assert.equal(B.theyReady, true, 'guest learned the host is ready');
    B.drawing.begin({ color: '#2b2b2b', size: 3 }); B.drawing.point(0.5, 0.5); B.drawing.end();
    assert.ok(B.ready()); flush();
    assert.equal(A.step, PSTEP.DONE); assert.equal(B.step, PSTEP.DONE);
    assert.equal(A.theirs, png('guest')); assert.equal(B.theirs, png('host'));
    const json = JSON.stringify(wire);
    assert.ok(!/pts|0\.1|"color"/.test(json), 'no stroke data on the wire');
    assert.ok(wire.every(validPortraitMessage));
    const firstImg = wire.findIndex(m => m.t === 'pimg'), lastReveal = wire.map(m => m.ph).lastIndexOf('reveal');
    assert.ok(firstImg > lastReveal, 'images only after the reveal handshake');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CinemaSync, validCinemaMessage, HEARTBEAT } from '../public/templates/engine/gameplay/cinema.js';
import { cinemaActivity, adjacentSeat, playlist, CINEMA_MSG } from '../public/templates/engine/gameplay/cinema-view.js';
import { ActivityRunner } from '../public/templates/engine/gameplay/activities.js';
import { ACTIONS } from '../public/templates/engine/gameplay/interaction.js';
import { validNet } from '../public/templates/engine/core/net.js';

function pair(items = 2) {
    const clock = { t: 0 }, q = [], wire = [], up = { v: true }, ev = { A: [], B: [] };
    const mk = (role, to, tag) => new CinemaSync({ role, now: () => clock.t, online: () => up.v, emit: (t, d) => ev[tag].push([t, d]),
        send: m => { wire.push(m); if (up.v) q.push([to, JSON.parse(JSON.stringify(m))]); } });
    const A = mk('him', 'B', 'A'), B = mk('her', 'A', 'B');
    const flush = () => { while (q.length) { const [to, m] = q.shift(); (to === 'A' ? A : B).onRemote(m); } };
    const run = ms => { for (let k = 0; k < ms; k += 100) { clock.t += 100; A.tick(); B.tick(); flush(); } };
    return { A, B, clock, flush, run, wire, up, ev, items };
}

test('cinema: shared engine action, net passes its messages, validation', () => {
    assert.equal(ACTIONS.cinema.shared, true);
    for (const t of CINEMA_MSG) assert.equal(validNet({ t, id: 'abc' }), true, t);
    assert.equal(validCinemaMessage({ t: 'cv', id: 'abc', i: 1, p: true, pos: 12.5, seq: 3, by: 'her' }), true);
    for (const bad of [{ t: 'cv', id: 'abc', i: 12, p: true, pos: 1, seq: 1, by: 'him' }, { t: 'cv', id: 'abc', i: 0, p: 'yes', pos: 1, seq: 1, by: 'him' },
        { t: 'cv', id: 'abc', i: 0, p: true, pos: -1, seq: 1, by: 'him' }, { t: 'cv', id: 'abc', i: 0, p: true, pos: 1, seq: 1, by: 'x' },
        { t: 'cv', id: 'A B', i: 0, p: true, pos: 1, seq: 1, by: 'him' }, { t: 'cv', id: 'abc', i: 0, p: true, pos: 1, seq: 1, by: 'him', url: 'https://x' }.url && { t: 'zz', id: 'abc' }])
        assert.equal(validCinemaMessage(bad), false, JSON.stringify(bad));
});

test('cinema: playlist is the gift\'s videos (photos only when there is no video); empty when nothing', () => {
    const gift = { frames: [{ title: 'А' }, { title: 'Б' }, {}] };
    const both = i => [{ type: 'image', url: 'blob:a' }, { type: 'video', url: 'blob:b' }, { type: 'video', url: 'blob:c' }][i] || null;
    assert.deepEqual(playlist(gift, both).map(x => [x.slot, x.kind, x.title]), [[1, 'video', 'Б'], [2, 'video', 'Дурсамж 3']]);
    assert.deepEqual(playlist(gift, i => (i === 0 ? { type: 'image', url: 'blob:a' } : null)).map(x => x.kind), ['image']);
    assert.deepEqual(playlist(gift, () => null), []);
});

test('cinema sync: late guest catches up, either side controls, crossing presses agree, no URL ever on the wire', () => {
    const P = pair();
    P.A.begin({ id: 'c1', host: true, items: 2 }); P.flush();
    assert.ok(P.A.play()); P.run(4000);
    P.B.begin({ id: 'c1', host: false, items: 2 }); P.flush();             // asks with cq, the host answers
    assert.equal(P.B.p, true); assert.ok(Math.abs(P.B.position() - P.A.position()) < 0.15, 'late guest on the same second');
    assert.ok(P.B.pause()); P.flush(); assert.equal(P.A.p, false, 'the guest can pause for both');
    assert.ok(P.A.seek(30)); P.flush(); assert.ok(Math.abs(P.B.position() - 30) < 0.01);
    // both press at the same moment: different actions, same seq -> both screens settle on the same state
    P.A.select(1); P.B.play(); P.flush();
    assert.deepEqual([P.A.i, P.A.p, Math.round(P.A.position())], [P.B.i, P.B.p, Math.round(P.B.position())]);
    assert.ok(P.wire.every(m => validCinemaMessage(m) && !('url' in m) && !JSON.stringify(m).includes('blob:')));
});

test('cinema sync: host repeats the state while playing; next/ended move on; leave and link loss are handled', () => {
    const P = pair();
    P.A.begin({ id: 'c2', host: true, items: 2 }); P.B.begin({ id: 'c2', host: false, items: 2 }); P.flush();
    P.A.play(); P.flush(); const sent = P.wire.length; P.run(HEARTBEAT + 200);
    assert.ok(P.wire.length > sent, 'heartbeat while playing');
    P.A.ended(); P.flush(); assert.equal(P.B.i, 1, 'the end of a film moves both to the next');
    P.A.ended(); P.flush(); assert.equal(P.B.p, false, 'after the last film both pause');
    P.up.v = false; P.run(300); assert.ok(P.ev.B.some(([t, d]) => t === 'partner' && d.online === false));
    P.A.play(); P.run(500);                                                   // the host goes on alone
    P.up.v = true; P.run(300);                                                // guest asks again on the way back
    assert.equal(P.B.p, true, 'guest resynced after the link came back');
    assert.ok(P.B.leave()); P.flush();
    const left = P.ev.A.find(([t]) => t === 'left'); assert.ok(left); assert.equal(P.A.active, false);
    assert.equal(left[1].p, true, 'the state we were in comes with "left", so the one who stays can carry on');
});

test('cinema activity: only cinema seats with a neighbour; the partner takes the seat beside', () => {
    const seats = [
        { id: 'SEAT_Cinema_R1_1', type: 'seat', position: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 }, facing: Math.PI },
        { id: 'SEAT_Cinema_R1_2', type: 'seat', position: { x: 0.8, y: 0, z: 0 }, target: { x: 0.8, y: 0, z: 0 }, facing: Math.PI },
        { id: 'SEAT_Cinema_R2_1', type: 'seat', position: { x: 0, y: 0, z: 1.2 }, target: { x: 0, y: 0, z: 1.2 }, facing: 0 },     // other row, other way
        { id: 'bench', type: 'seat', position: { x: 5, y: 0, z: 0 }, target: { x: 5, y: 0, z: 0 }, facing: Math.PI },
    ];
    assert.equal(adjacentSeat(seats, seats[0]).id, 'SEAT_Cinema_R1_2'); assert.equal(adjacentSeat(seats, seats[2]), null);
    let walked = null;
    const ctx = { anchors: seats, remote: () => true, say: () => {}, holding: () => false, player: { auto: null, seat: null }, cam: { recover() {} }, companion: { mode: 'follow' },
        st: { set: () => true, state: 'APPROACHING', recover() {} }, walkRoute: a => { walked = a; }, sendSync() {}, shared: { request() {} } };
    const view = cinemaActivity({ THREE: {}, scene: { traverse() {} }, ctx, gift: {}, media: () => null });
    assert.equal(view.activity.available(seats[0]), true); assert.equal(view.activity.available(seats[3]), false);
    const runner = new ActivityRunner({ ctx, list: [view.activity] });
    runner.run('cinema', 'SEAT_Cinema_R1_1', { initiator: false }); assert.equal(walked.id, 'SEAT_Cinema_R1_2');
});

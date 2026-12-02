import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LetterMoment, LSTEP, OPEN_SECONDS, letterParagraphs, validLetterMessage } from '../public/templates/engine/gameplay/letter.js';
import { letterActivity, letterPair, LETTER_MSG } from '../public/templates/engine/gameplay/letter-view.js';
import { ActivityRunner, coreActivities } from '../public/templates/engine/gameplay/activities.js';
import { ACTIONS } from '../public/templates/engine/gameplay/interaction.js';
import { validNet } from '../public/templates/engine/core/net.js';

test('letter text: paragraphs from blank lines, line breaks kept, CRLF, Mongolian, empty', () => {
    assert.deepEqual(letterParagraphs('Хайрт минь,\r\n\r\nӨдөр бүр\r\nҮүрд хамтдаа  \n\n\n— Бат'), ['Хайрт минь,', 'Өдөр бүр\nҮүрд хамтдаа', '— Бат']);
    assert.deepEqual(letterParagraphs(''), []); assert.deepEqual(letterParagraphs('   \n\n  '), []); assert.deepEqual(letterParagraphs(null), []);
    const long = Array.from({ length: 400 }, (_, i) => `Мөр ${i} ёөүү`).join('\n\n');
    assert.equal(letterParagraphs(long).length, 400);
});

test('letter moment: the seal is shared, the text never travels; skip and close; validation', () => {
    const q = [], ev = { A: [], B: [] }, clock = { t: 0 };
    const mk = (to, tag) => new LetterMoment({ now: () => clock.t, emit: (t, d) => ev[tag].push([t, d]), send: m => q.push([to, JSON.parse(JSON.stringify(m))]) });
    const A = mk('B', 'A'), B = mk('A', 'B');
    const flush = () => { while (q.length) { const [to, m] = q.shift(); (to === 'A' ? A : B).onRemote(m); } };
    assert.ok(A.begin({ id: 'v0te12' })); assert.ok(B.begin({ id: 'v0te12' }));
    assert.ok(A.seal()); flush();
    assert.equal(B.step, LSTEP.OPENING, 'the partner\'s envelope opens too');
    assert.ok(ev.B.some(([t, d]) => t === 'step' && d.step === LSTEP.OPENING && d.remote));
    clock.t += OPEN_SECONDS * 1000 + 10; A.tick(); B.tick();
    assert.equal(A.step, LSTEP.READING); assert.equal(B.step, LSTEP.READING);
    assert.ok(A.close()); flush();
    assert.ok(ev.B.some(([t]) => t === 'partner'), 'B hears A finished'); assert.equal(B.step, LSTEP.READING, 'B keeps reading');
    assert.equal(validLetterMessage({ t: 'lv', id: 'v0te12', ph: 'seal' }), true);
    assert.equal(validLetterMessage({ t: 'lv', id: 'v0te12', ph: 'seal', text: 'Хайрт минь' }), false, 'nothing else may ride along');
    assert.equal(validLetterMessage({ t: 'lv', id: 'v0te12', ph: 'open' }), false);
    for (const t of LETTER_MSG) assert.equal(validNet({ t, id: 'abc' }), true);
    // she arrives first and breaks the seal while he is still walking: his envelope opens when he gets there
    const late = new LetterMoment({ send: () => {} });
    assert.equal(late.onRemote({ t: 'lv', id: 'w4lk', ph: 'seal' }), false);
    late.begin({ id: 'w4lk' }); assert.equal(late.step, LSTEP.OPENING, 'the early seal is applied on arrival');
    // solo: nothing is sent; skip goes straight to the letter
    const sent = []; const S = new LetterMoment({ send: m => sent.push(m) });
    S.begin({ id: 'solo1', solo: true }); assert.ok(S.skip()); assert.equal(S.step, LSTEP.READING); S.close(); assert.equal(sent.length, 0);
});

test('letter activity: replaces the old letter card, offered on both anchors; the partner stands at the other one', () => {
    assert.ok(!coreActivities({}).some(a => a.id === 'letter'), 'one letter activity only');
    assert.equal(ACTIONS.letter.shared, true);
    const anchors = [
        { id: 'LOVE_LETTER', type: 'letter', position: { x: 0, y: 1, z: 0.9 }, target: { x: 0, y: 1, z: 0 }, facing: Math.PI },
        { id: 'LOVE_LETTER_Reader', type: 'letter_reader', position: { x: -1.1, y: 0, z: 0.8 }, target: { x: -1.1, y: 0, z: 0.4 }, facing: Math.PI },
    ];
    assert.equal(letterPair(anchors, anchors[0]).id, 'LOVE_LETTER_Reader'); assert.equal(letterPair(anchors, anchors[1]).id, 'LOVE_LETTER');
    let walked = null;
    const ctx = { anchors, remote: () => true, say: () => {}, holding: () => false, player: { auto: null, seat: null, pos: { y: 0 } }, cam: { recover() {} }, companion: { mode: 'follow' },
        st: { set: () => true, state: 'APPROACHING', recover() {} }, walkRoute: a => { walked = a; }, sendSync() {}, shared: { request() {} } };
    const view = letterActivity({ THREE: {}, scene: {}, ctx, gift: { letter: 'x' } });
    const runner = new ActivityRunner({ ctx, list: [view.activity] });
    assert.equal(runner.label(anchors[0]), 'захидлыг нээх'); assert.equal(runner.label(anchors[1]), 'захидлыг нээх');
    runner.run('letter', 'LOVE_LETTER', { initiator: false }); assert.equal(walked.id, 'LOVE_LETTER_Reader');
});

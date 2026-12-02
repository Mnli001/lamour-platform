import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeSettings, loadSettings, saveSettings, DEFAULTS, SETTINGS_KEY, daysTogether, validChat, cleanChat, mapTransform, tourStops, QUICK_LINES, CHAT_MAX } from '../public/templates/engine/ui/state.js';
import { validNet } from '../public/templates/engine/core/net.js';

test('settings: junk and missing values become safe defaults; saved and loaded round trip; a broken store never throws', () => {
    assert.deepEqual(sanitizeSettings(null), { ...DEFAULTS });
    const s = sanitizeSettings({ quality: 'ultra-max', motion: 'reduced', textScale: '1.3', sensitivity: 99, volume: -2, muted: 'yes', minimap: false, evil: '<script>' });
    assert.deepEqual(s, { quality: 'auto', motion: 'reduced', textScale: 1.3, sensitivity: 2.5, volume: 0, muted: false, minimap: false });
    const mem = new Map(), store = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
    assert.ok(saveSettings(store, { ...DEFAULTS, quality: 'low', volume: 0.4 }));
    assert.equal(loadSettings(store).quality, 'low'); assert.equal(loadSettings(store).volume, 0.4);
    mem.set(SETTINGS_KEY, '{not json'); assert.deepEqual(loadSettings(store), { ...DEFAULTS });
    assert.deepEqual(loadSettings({ getItem() { throw new Error('blocked'); } }), { ...DEFAULTS });
    assert.equal(saveSettings({ setItem() { throw new Error('quota'); } }, DEFAULTS), false);
});

test('days together: the first day is day 1; no date or a future date gives nothing', () => {
    const start = '2024-12-01T00:00:00Z';
    assert.equal(daysTogether(start, Date.parse('2024-12-01T10:00:00Z')), 1);
    assert.equal(daysTogether(start, Date.parse('2025-12-01T00:00:00Z')), 366);
    assert.equal(daysTogether('', Date.now()), null); assert.equal(daysTogether('2999-01-01', Date.now()), null); assert.equal(daysTogether(undefined), null);
});

test('chat: plain text 1..200 characters, nothing else rides along; the net layer agrees', () => {
    assert.equal(validChat({ t: 'ch', text: 'Хайртай шүү 💕' }), true);
    for (const bad of [{ t: 'ch', text: '' }, { t: 'ch', text: '   ' }, { t: 'ch', text: 'x'.repeat(CHAT_MAX + 1) }, { t: 'ch', text: 'hi', url: 'x' }, { t: 'ch', text: 5 }, { t: 'ch', text: 'a\u0007b' }, null])
        assert.equal(validChat(bad), false, JSON.stringify(bad));
    assert.equal(cleanChat('  сайн   уу \n хайрт  '), 'сайн уу хайрт');
    assert.equal(cleanChat('x'.repeat(500)).length, CHAT_MAX);
    assert.equal(validNet({ t: 'ch', text: 'hi' }), true); assert.equal(validNet({ t: 'ch', text: 'x'.repeat(201) }), false);
    assert.ok(QUICK_LINES.every(l => validChat({ t: 'ch', text: l })));
});

test('minimap: rooms fit the square with padding, aspect kept, north (-z) up', () => {
    const T = mapTransform([{ min: [-6, -14], max: [6, 6] }], 132, 6);
    const [ax, az] = T.toMap(-6, -14), [bx, bz] = T.toMap(6, 6);
    assert.ok(Math.abs(az - 6) < 1e-9 && Math.abs(bz - 126) < 1e-9, 'tall world fills the height');
    assert.ok(Math.abs((bx - ax) - 12 * T.scale) < 1e-9 && ax > 6 && bx < 126, 'width centred, same scale');
    assert.ok(T.toMap(0, -10)[1] < T.toMap(0, 0)[1], '-z is up');
});

test('tour: only frames that hold something of the couple, in slot order', () => {
    const anchors = [{ type: 'frame', slot: 3 }, { type: 'frame', slot: 0 }, { type: 'frame', slot: 1 }, { type: 'seat' }, { type: 'frame', slot: 7 }];
    const gift = { frames: [{ title: 'А' }, {}, {}, { title: 'Г' }] };
    assert.deepEqual(tourStops(anchors, gift, i => (i === 7 ? { type: 'video', url: 'blob:x' } : null)).map(a => a.slot), [0, 3, 7]);
    assert.deepEqual(tourStops(anchors, {}, () => null), []);
});

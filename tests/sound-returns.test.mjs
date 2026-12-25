import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const page = tier => readFileSync(new URL(`../public/templates/${tier}.html`, import.meta.url), 'utf8');

/** After a call or a locked screen a phone leaves the sound «suspended», an iPhone «interrupted». */
const wakes = (tier, sound, state, on) => {
    const code = page(tier), line = code.match(/addEventListener\('pointerup', (\(\) => \{ if \((?:Audio|Piano)\.[^\n]*!== 'running'\)[^\n]*\})\);/);
    assert.ok(line, `${tier}: a touch looks whether the sound still runs`);
    let woken = 0; const ctx = { state, resume: () => { woken++; return Promise.resolve(); } }, wake = code.match(/function wakeSound\(\) \{[\s\S]*?\n\}/)?.[0] ?? '';
    const it = { ctx, ready: true, enabled: on, on, init() { } };
    Function(sound, 'setSound', 'Hush', 'Music', `let soundWanted = ${on}, soundOff = ${!on}; ${wake}; (${line[1]})();`)(it, () => ctx.resume(), { level: 0 }, {});
    return woken;
};

test('the first touch after a call brings the sound back in all three versions', () => {
    for (const [tier, sound] of [['1d', 'Piano'], ['2d', 'Audio'], ['3d', 'Audio']]) {
        for (const state of ['suspended', 'interrupted']) assert.equal(wakes(tier, sound, state, true), 1, `${tier} ${state}`);
        assert.equal(wakes(tier, sound, 'running', true), 0, `${tier}: a sound that runs is left alone`);
        assert.equal(wakes(tier, sound, 'suspended', false), 0, `${tier}: a sound switched off stays off`);
    }
});

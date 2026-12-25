import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const page = tier => readFileSync(new URL(`../public/templates/${tier}.html`, import.meta.url), 'utf8');
const cut = (code, from, to) => { const i = code.indexOf(from), j = code.indexOf(to, i); assert.ok(i >= 0 && j > i, from); return code.slice(i, j); };
const maths = 'const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, damp = (a, b, l, dt) => lerp(a, b, 1 - Math.exp(-l * dt)), dampA = damp;';

/** One phone walks at 390 a second and says where it is 15 times a second; the other draws 60 pictures a second. */
const watch2d = late => {
    const run = Function('clock', `${maths} const WORLD_L = -260, WORLD_R = 11060, performance = { now: () => clock.t }, MP = { open: true, state: null, near: false, host: true }, me = {}, Input = {}, partner = { x: 1000, mode: 'loco' };
        ${cut(page('2d'), 'function updateRemote(dt) {', '/* ---------- camera')} return { MP, partner, updateRemote };`);
    const clock = { t: 0 }, g = run(clock), steps = []; let mail = [];
    for (let i = 0; i < 240; i++) {
        clock.t += 1000 / 60; const at = Math.min(clock.t, 2500), x = 1000 + 390 * at / 1000;
        if (i % 4 === 0) mail.push({ due: clock.t + late(i), x, v: clock.t < 2500 ? 390 : 0, f: 1 });
        for (const m of mail.filter(m => m.due <= clock.t)) g.MP.state = { ...m, at: clock.t }; mail = mail.filter(m => m.due > clock.t);
        const was = g.partner.x; g.updateRemote(1 / 60); if (i > 60 && i < 140) steps.push(g.partner.x - was);
    }
    return { steps, end: g.partner.x, goal: 1000 + 390 * 2.5 };
};

test('2D: the other person walks evenly between two messages and stops where they stopped', () => {
    const { steps, end, goal } = watch2d(() => 40); const mean = steps.reduce((a, b) => a + b) / steps.length;
    assert.ok(steps.every(s => Math.abs(s - mean) < mean * 0.1), `even: ${Math.min(...steps)} to ${Math.max(...steps)}`);
    assert.ok(Math.abs(end - goal) < 1, `${end} against ${goal}`);
});
test('2D: messages that come late and unevenly never make the other person step back', () => {
    const { steps, end, goal } = watch2d(i => 30 + (i * 37) % 110); assert.ok(Math.min(...steps) > 0); assert.ok(Math.abs(end - goal) < 1);
});
test('2D: without news the other person does not walk on for ever', () => {
    const clock = { t: 0 }, g = Function('clock', `${maths} const WORLD_L = -260, WORLD_R = 11060, performance = { now: () => clock.t }, MP = { open: true, state: { x: 500, v: 390, f: 1, at: 0 } }, me = {}, Input = {}, partner = { x: 500, mode: 'loco' }; ${cut(page('2d'), 'function updateRemote(dt) {', '/* ---------- camera')} return { partner, updateRemote };`)(clock);
    for (let i = 0; i < 300; i++) { clock.t += 1000 / 60; g.updateRemote(1 / 60); } assert.ok(g.partner.x < 500 + 390 * 0.26);
});
test('3D: the other person goes on at their own speed, but never into a wall', () => {
    const go = wall => {
        const clock = { t: 0 }, p = { x: 0, y: 0, z: 0, set() { } }, g = Function('clock', 'p', 'walkable', `${maths} const performance = { now: () => clock.t }, groundY = () => 0, MP = { state: { x: 0, z: 0, h: 0, s: 4, u: 4, w: 0, at: 0 } }, partner = { mode: 'loco', root: { position: p }, vel: { set: () => ({ clampLength() { } }) }, speed: 0, heading: 0 }; ${cut(page('3d'), 'function updateRemote(dt) {', '/* =====')} return updateRemote;`)(clock, p, x => x < wall);
        const steps = []; for (let i = 0; i < 12; i++) { const was = p.x; clock.t += 1000 / 60; g(1 / 60); steps.push(p.x - was); } return { p, steps };
    };
    const free = go(99); assert.ok(free.steps.every(s => Math.abs(s - 4 / 60) < 0.004), free.steps.join()); assert.ok(go(0.3).p.x < 0.3);
});

test('2D: from behind it is he who holds her, in the walk and in the photo booth', () => {
    const code = page('2d'), poses = Function(`${cut(code, 'const COUPLE_POSES = [', '];')}]; return COUPLE_POSES;`)(), p = poses.find(p => p.label === 'Араас тэврэх');
    assert.equal(p.him[1], p.her[1], 'both look the same way'); assert.ok((p.her[0] - p.him[0]) * p.her[1] > 0, 'he stands at her back');
    const arms = code.match(/k === 'backhug'\) \{ to\(HIM, 'hN', HER\.hip/); assert.ok(arms, 'his arms go round her');
    const face = Function('HIM', 'HER', `const sgn = v => v < 0 ? -1 : 1, Duet = { t: 3, kind: 'backhug' }; ${code.match(/if \(Duet\.t > 2 && \(Duet\.kind === 'backhug'[^\n]*/)[0].replace(/ \/\/ .*/, '')}`);
    for (const [him, her] of [[0, 70], [70, 0]]) { const A = { x: him }, B = { x: her }; face(A, B); assert.equal(A.face, Math.sign(her - him)); assert.equal(B.face, A.face); }
});
test('2D booth: face to face, the two heads leave each other free in every pose', () => {
    const poses = Function(`${cut(page('2d'), 'const COUPLE_POSES = [', '];')}]; return COUPLE_POSES;`)(); assert.equal(poses.length, 8);
    for (const p of poses) if (p.him[1] !== p.her[1]) assert.ok(p.her[0] - p.him[0] >= 82, p.label);
});

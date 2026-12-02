// Browser check of the love letter cinematic on the engine fixture (demo.html, ?letter=long|none).
//   node scripts/e2e-letter.mjs      ONLY=solo|duo|mobile reruns one section
// Writes screenshots and results.json to docs/engine/letter/. Exit code 1 when any check fails.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const pw = (() => { for (const p of [process.env.PLAYWRIGHT, 'playwright', path.join(process.env.APPDATA || '', 'npm/node_modules/playwright')].filter(Boolean)) { try { return require(p); } catch { /* next */ } } throw new Error('playwright not found'); })();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/engine/letter'); mkdirSync(OUT, { recursive: true });
const PORT = 8794, only = process.env.ONLY;
const results = { checks: [], shots: [], consoleErrors: [] };
const check = (name, ok, detail = '') => { results.checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: path.join(ROOT, 'public'), stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const url = q => `http://127.0.0.1:${PORT}/templates/engine/demo.html${q ? '?' + q : ''}`;
async function open(ctx, q, tag) {
    const page = await ctx.newPage();
    page.on('console', m => { if (m.type() === 'error') results.consoleErrors.push(`${tag}: ${m.text()}`); });
    page.on('pageerror', e => results.consoleErrors.push(`${tag}: ${e.message}`));
    for (let i = 0; i < 40; i++) { try { await page.goto(url(q)); break; } catch { await sleep(250); } }
    await page.waitForFunction(() => window.__demo && window.__demo.fps > 0, null, { timeout: 30000 });
    return page;
}
const S = (page, fn, arg) => page.evaluate(fn, arg);
const shot = async (page, name) => { await page.screenshot({ path: path.join(OUT, name + '.png') }); results.shots.push(name + '.png'); };
async function goLetter(page, reader = false) {
    await S(page, r => { const s = window.__demo; s.player.pos.x = r ? 3.4 : 4.5; s.player.pos.z = r ? -11.3 : -11.2; s.player.yaw = Math.PI; s.player.pitch = 0; }, reader);
    await page.waitForFunction(id => window.__demo.near?.anchor.id === id, reader ? 'LOVE_LETTER_fixture_Reader' : 'LOVE_LETTER_fixture', { timeout: 5000 });
    await S(page, () => window.__demo.interact());
}
const view = page => S(page, () => { const s = window.__demo, st = document.querySelector('.lv-stage'), P = document.querySelector('.lv-paper');
    return { step: s.letter.moment.step, act: s.runner.active?.act.id, st: s.st.state, cam: s.cam.state, open: st && !st.hidden, paras: P ? P.querySelectorAll('p:not(.lv-sub)').length : 0,
        text: P ? P.textContent.slice(0, 80) : '', scroll: P ? [P.scrollHeight, P.clientHeight] : null }; });

let failed = false;
try {
    const browser = await pw.chromium.launch({ headless: false, args: ['--window-size=1280,760'] });
    if (!only || only === 'solo') {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
        const page = await open(ctx, '', 'solo');
        await goLetter(page);
        await page.waitForFunction(() => window.__demo.runner.active?.act.id === 'letter' && window.__demo.runner.active.phase === 'active', null, { timeout: 15000 });
        await sleep(1600);
        const v1 = await view(page);
        check('solo: composed camera on the lectern, sealed envelope with the couple\'s initials', v1.cam === 'OBJECT_INSPECT' && v1.step === 'SEALED' && v1.open && (await S(page, () => document.querySelector('.lv-seal').textContent)) === 'Б♥С', JSON.stringify(v1));
        await shot(page, 'solo-1-sealed');
        await page.click('.lv-seal'); await sleep(900);
        check('solo: breaking the seal opens the envelope', (await view(page)).step === 'OPENING');
        await shot(page, 'solo-2-opening');
        await page.waitForFunction(() => window.__demo.letter.moment.step === 'READING', null, { timeout: 5000 }); await sleep(1400);
        const v2 = await view(page);
        check('solo: the gift\'s own letter in three paragraphs, focused for reading', v2.paras === 3 && /Хайрт Сараа минь/.test(v2.text) && (await S(page, () => document.activeElement?.classList.contains('lv-paper'))), JSON.stringify(v2));
        await shot(page, 'solo-3-reading');
        await page.keyboard.press('Escape'); await sleep(500);
        const v3 = await view(page);
        check('solo: Esc closes the letter; walking, first-person camera, overlay gone, text cleared', v3.st === 'IDLE' && v3.cam === 'FIRST_PERSON' && !v3.open && v3.text === '' && v3.step === 'IDLE', JSON.stringify(v3));
        // skip path
        await goLetter(page); await page.waitForFunction(() => window.__demo.letter.moment.step === 'SEALED', null, { timeout: 15000 });
        await page.click('.lv-actions button:has-text("Алгасах")'); await sleep(300);
        check('solo: "skip" goes straight to the letter', (await view(page)).step === 'READING');
        await page.click('.lv-actions button:has-text("Захидлыг хаах")'); await sleep(400);
        check('solo: the close button ends it', (await view(page)).st === 'IDLE');
        await ctx.close();
        // long Mongolian letter, and no letter
        const c2 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
        const p2 = await open(c2, 'letter=long', 'long');
        await goLetter(p2); await p2.waitForFunction(() => window.__demo.letter.moment.step === 'SEALED', null, { timeout: 15000 });
        await S(p2, () => window.__demo.interact()); await S(p2, () => window.__demo.interact());   // E breaks the seal, E again skips the opening
        await p2.waitForFunction(() => window.__demo.letter.moment.step === 'READING', null, { timeout: 5000 }); await sleep(1300);
        const L = await view(p2);
        await S(p2, () => { const P = document.querySelector('.lv-paper'); P.scrollTop = P.scrollHeight; }); await sleep(200);
        const last = await S(p2, () => { const ps = [...document.querySelectorAll('.lv-paper p')], P = document.querySelector('.lv-paper'), r = ps[ps.length - 1].getBoundingClientRect(), b = P.getBoundingClientRect(); return { t: ps[ps.length - 1].textContent.slice(0, 40), visible: r.top < b.bottom && r.bottom > b.top, ok: /Ө|Ү|Ё/.test(P.textContent) }; });
        check('long letter: 14 paragraphs, scrolls inside the paper, the last one reachable, Ө/Ү/Ё intact', L.paras === 14 && L.scroll[0] > L.scroll[1] && last.visible && /^14\./.test(last.t) && last.ok, JSON.stringify({ paras: L.paras, scroll: L.scroll, last }));
        await shot(p2, 'long-1-reading-end');
        await p2.keyboard.press('Escape'); await c2.close();
        const c3 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
        const p3 = await open(c3, 'letter=none', 'none');
        await goLetter(p3); await p3.waitForFunction(() => window.__demo.letter.moment.step === 'SEALED', null, { timeout: 15000 });
        await p3.click('.lv-seal'); await p3.waitForFunction(() => window.__demo.letter.moment.step === 'READING', null, { timeout: 5000 }); await sleep(1300);
        check('no letter: a gentle note instead of an empty page', /хараахан бичигдээгүй/.test(await p3.textContent('.lv-paper')));
        await shot(p3, 'none-1-note');
        await p3.keyboard.press('Escape'); await c3.close();
    }
    if (!only || only === 'duo') {
        const ctx = await browser.newContext({ viewport: { width: 960, height: 600 } });
        const A = await open(ctx, 'net=local&role=him&host=1&room=99991234', 'host');
        const B = await open(ctx, 'net=local&role=her&room=99991234', 'guest');
        for (const P of [A, B]) { await P.waitForFunction(() => window.__demo.online, null, { timeout: 20000 });
            await S(P, () => { const n = window.__demo.net, f = n.sendShared.bind(n); window.__wire = []; n.sendShared = d => { window.__wire.push(JSON.stringify(d)); f(d); }; }); }
        await S(A, () => { const s = window.__demo; s.player.pos.x = 2.5; s.player.pos.z = -10.5; });   // he is in the same room (a walk from room A takes > 20 s)
        await goLetter(B, true);                                                         // she asks from the reader spot
        await A.waitForFunction(() => window.__demo.shared.phase === 'INCOMING', null, { timeout: 10000 });
        await S(A, () => window.__demo.interact());
        for (const P of [A, B]) await P.waitForFunction(() => window.__demo.letter.moment.step === 'SEALED', null, { timeout: 20000 });
        const where = await Promise.all([A, B].map(P => S(P, () => window.__demo.runner.active?.anchor.id)));
        check('duo: consent; she reads at the reader spot, he comes to the lectern', where[0] === 'LOVE_LETTER_fixture' && where[1] === 'LOVE_LETTER_fixture_Reader', JSON.stringify(where));
        await B.bringToFront(); await B.click('.lv-seal'); await sleep(500);
        check('duo: she breaks the seal — his envelope opens too', (await view(A)).step !== 'SEALED');
        for (const P of [A, B]) await P.waitForFunction(() => window.__demo.letter.moment.step === 'READING', null, { timeout: 6000 });
        await sleep(1300); await shot(A, 'duo-1-reading-together');
        const wire = (await Promise.all([A, B].map(P => S(P, () => window.__wire)))).flat().map(m => JSON.parse(m)).filter(m => m.t === 'lv');
        check('duo: only the moment travels (lv {t,id,ph}), never a word of the letter', wire.length > 0 && wire.every(m => Object.keys(m).sort().join() === 'id,ph,t'), JSON.stringify(wire));
        await S(B, () => window.__demo.back()); await sleep(600);
        const a = await view(A);
        check('duo: she closes hers — he keeps reading', a.step === 'READING' && a.open, JSON.stringify(a));
        await A.keyboard.press('Escape'); await sleep(300);
        await ctx.close();
    }
    if (!only || only === 'mobile') {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, reducedMotion: 'reduce' });
        const page = await open(ctx, 'touch=1&letter=long', 'mobile');
        await goLetter(page); await page.waitForFunction(() => window.__demo.letter.moment.step === 'SEALED', null, { timeout: 15000 }); await sleep(400);
        const env = await S(page, () => { const r = document.querySelector('.lv-env').getBoundingClientRect(); return { w: r.width, right: r.right, motes: getComputedStyle(document.querySelector('.lv-motes')).display }; });
        await shot(page, 'mobile-1-sealed');
        await page.tap('.lv-seal'); await page.waitForFunction(() => window.__demo.letter.moment.step === 'READING', null, { timeout: 5000 }); await sleep(400);
        const lay = await S(page, () => { const P = document.querySelector('.lv-paper'), r = P.getBoundingClientRect(), c = document.querySelector('.lv-actions button:not([hidden])').getBoundingClientRect();
            return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, font: parseFloat(getComputedStyle(P.querySelector('p:not(.lv-sub)')).fontSize), scroll: P.scrollHeight > P.clientHeight, closeBottom: c.bottom, w: innerWidth, h: innerHeight }; });
        check('mobile: envelope fits; reduced motion turns the motes off', env.right <= 390 && env.motes === 'none', JSON.stringify(env));
        check('mobile: the long letter fits the width, ≥ 16 px type, scrolls, the close button on screen', lay.left >= 0 && lay.right <= lay.w && lay.font >= 16 && lay.scroll && lay.closeBottom <= lay.h, JSON.stringify(lay));
        await shot(page, 'mobile-2-reading');
        await ctx.close();
    }
    await browser.close();
} catch (e) { failed = true; console.error('E2E ERROR', e); results.error = String(e.stack || e); } finally { server.kill(); }
results.consoleErrors = [...new Set(results.consoleErrors)];
check('no console errors', results.consoleErrors.length === 0, results.consoleErrors.slice(0, 5).join(' | '));
writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
const bad = results.checks.filter(c => !c.ok).length;
console.log(`\n${results.checks.length - bad}/${results.checks.length} checks passed; screenshots in docs/engine/letter/`);
process.exit(failed || bad ? 1 : 0);

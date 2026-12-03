// Browser gameplay check of the portrait date on the engine fixture (demo.html), real rendering and real DOM.
//   node scripts/e2e-portrait.mjs        (Playwright with Chromium; PLAYWRIGHT=<path> if it is not resolvable)
// Solo on desktop (draw with the mouse, tools, ready, reveal, download, close), two players in two tabs (consent,
// privacy on the wire, ready handshake, simultaneous reveal, one leaves during the reveal), and a phone viewport with
// touch drawing. Screenshots and results.json go to docs/engine/portrait/. Exit code 1 when any check fails.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const pw = (() => { for (const p of [process.env.PLAYWRIGHT, 'playwright', path.join(process.env.APPDATA || '', 'npm/node_modules/playwright')].filter(Boolean)) { try { return require(p); } catch { /* next */ } } throw new Error('playwright not found'); })();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/engine/portrait'); mkdirSync(OUT, { recursive: true });
const PORT = 8792;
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
async function sitAt(page, n) {
    await S(page, z => { const s = window.__demo; s.player.pos.x = 6.0; s.player.pos.z = z; s.player.yaw = -Math.PI / 2; s.player.pitch = 0; }, n === 1 ? -4.3 : -1.7);
    await page.waitForFunction(id => window.__demo.near?.anchor.id === id, n === 1 ? 'PORTRAIT_fixture_1' : 'PORTRAIT_fixture_2', { timeout: 5000 });
    await S(page, () => window.__demo.interact());
}
/** Draw a stroke on the paper with real pointer input (mouse, or touch-typed pointer events on phones). */
async function draw(page, pts, touch = false) {
    const r = await S(page, () => { const b = document.querySelector('.pd-paper canvas').getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; });
    const P = pts.map(([u, v]) => [r.x + u * r.w, r.y + v * r.h]);
    if (!touch) { await page.mouse.move(...P[0]); await page.mouse.down(); for (const p of P.slice(1)) await page.mouse.move(...p, { steps: 4 }); await page.mouse.up(); return; }
    await S(page, pp => { const c = document.querySelector('.pd-paper canvas'), ev = (t, [x, y]) => c.dispatchEvent(new PointerEvent(t, { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true }));
        ev('pointerdown', pp[0]); for (const p of pp.slice(1)) ev('pointermove', p); ev('pointerup', pp[pp.length - 1]); }, P);
}
const heart = [[0.5, 0.75], [0.3, 0.55], [0.28, 0.38], [0.38, 0.3], [0.5, 0.4], [0.62, 0.3], [0.72, 0.38], [0.7, 0.55], [0.5, 0.75]];
const face = [[0.5, 0.2], [0.3, 0.3], [0.27, 0.55], [0.4, 0.78], [0.6, 0.78], [0.73, 0.55], [0.7, 0.3], [0.5, 0.2]];

let failed = false;
try {
    const browser = await pw.chromium.launch({ headless: false, args: ['--window-size=1280,760'] });

    const only = process.env.ONLY;   // solo | duo | mobile: rerun one section after a fix
    // ------------------------------------------------------------------ 1. solo, desktop
    if (!only || only === 'solo') {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, acceptDownloads: true });
        const page = await open(ctx, '', 'solo');
        await sitAt(page, 1);
        await page.waitForFunction(() => window.__demo.runner.active?.phase === 'active' && !document.querySelector('.pd-pad').hidden, null, { timeout: 15000 });
        const st0 = await S(page, () => { const s = window.__demo; return { st: s.st.state, seat: s.player.seat?.id, cam: s.cam.state, step: s.portrait.machine.step, comp: s.companion.seated, easels: s.portrait.easels?.g.visible }; });
        check('solo: seated at the station, pad open, AI companion opposite, easels placed, seated first-person view', st0.st === 'SITTING' && st0.seat === 'PORTRAIT_fixture_1' && st0.step === 'DRAWING' && st0.comp && st0.easels && st0.cam === 'FIRST_PERSON_SEATED', JSON.stringify(st0));
        await draw(page, face);
        await page.click('.pd-sw[aria-label="Өнгө #c25b6e"]'); await page.click('.pd-tools button.t:has-text("Бүдүүн")');
        await draw(page, heart);
        await page.click('.pd-tools button.t:has-text("Баллуур")'); await draw(page, [[0.45, 0.5], [0.55, 0.5]]);
        let n = await S(page, () => window.__demo.portrait.machine.drawing.strokes.map(s => [s.color, s.size, s.eraser]));
        check('solo: mouse strokes with colour, size and eraser recorded', n.length === 3 && n[1][0] === '#c25b6e' && n[1][1] === 18 && n[2][2] === true, JSON.stringify(n));
        await page.click('.pd-tools button.t:has-text("Буцаах")');
        await page.click('.pd-tools button.t:has-text("Арилгах")');
        const cleared = await S(page, () => window.__demo.portrait.machine.drawing.strokes.length);
        await page.click('.pd-tools button.t:has-text("Буцаах")');
        n = await S(page, () => window.__demo.portrait.machine.drawing.strokes.length);
        check('solo: undo removes the last stroke, clear empties the paper, undo brings the clear back', cleared === 0 && n === 2, `${cleared} → ${n}`);
        await shot(page, 'solo-1-drawing');
        await page.click('.pd-row button.gold');                                  // Бэлэн боллоо
        await page.waitForFunction(() => window.__demo.portrait.machine.step === 'DONE', null, { timeout: 8000 });
        const cam = await S(page, () => window.__demo.cam.state);
        await sleep(2200);
        const rv = await S(page, () => ({ imgs: [...document.querySelectorAll('.pd-reveal img')].map(i => i.src.slice(0, 22)), caps: [...document.querySelectorAll('.pd-reveal figcaption')].map(f => f.textContent), pad: document.querySelector('.pd-pad').hidden }));
        check('solo: ready → reveal in the cinematic reveal camera, my portrait and the companion\'s side by side', cam === 'CINEMATIC_REVEAL' && rv.imgs.length === 2 && rv.imgs.every(s => s === 'data:image/png;base64,') && rv.pad, JSON.stringify({ cam, ...rv }));
        await shot(page, 'solo-2-reveal');
        const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.click('.pd-reveal button.gold')]);
        check('solo: download gives a PNG of my portrait', /\.png$/.test(dl.suggestedFilename()), dl.suggestedFilename());
        await page.click('.pd-reveal button:has-text("Хаах")'); await sleep(500);
        const out = await S(page, () => { const s = window.__demo; return { st: s.st.state, seat: s.player.seat, cam: s.cam.state, step: s.portrait.machine.step, comp: s.companion.seated, easels: s.portrait.easels.g.visible, reveal: !!document.querySelector('.pd-reveal'), pad: document.querySelector('.pd-pad').hidden }; });
        check('solo: closing restores walking, first-person camera, companion and hides pad and easels', out.st === 'IDLE' && !out.seat && out.cam === 'FIRST_PERSON' && out.step === 'IDLE' && !out.comp && !out.easels && !out.reveal && out.pad, JSON.stringify(out));
        // regression: the dinner still starts after a portrait
        await S(page, () => { const s = window.__demo; s.player.pos.x = -4.95; s.player.pos.z = 5.4; s.player.yaw = Math.PI; });
        await page.waitForFunction(() => window.__demo.near?.anchor.id === 'TABLE_fixture_SEAT_1', null, { timeout: 5000 });
        await S(page, () => window.__demo.interact());
        await page.waitForFunction(() => window.__demo.dine.machine.step === 'SEATED', null, { timeout: 15000 });
        await page.keyboard.press('Escape');
        const left = await page.waitForFunction(() => window.__demo.st.state === 'IDLE', null, { timeout: 5000 }).then(() => true, () => false);   // the stand-up takes a moment under load
        check('regression: the restaurant still starts and ends after a portrait', left, await S(page, () => window.__demo.st.state));
        await ctx.close();
    }

    // ------------------------------------------------------------------ 2. two players
    if (!only || only === 'duo') {
        const ctx = await browser.newContext({ viewport: { width: 960, height: 600 } });
        const A = await open(ctx, 'net=local&role=him&host=1&room=77771234', 'host');
        const B = await open(ctx, 'net=local&role=her&room=77771234', 'guest');
        for (const P of [A, B]) {
            await P.waitForFunction(() => window.__demo.online, null, { timeout: 20000 });
            await S(P, () => { const n = window.__demo.net, f = n.sendShared.bind(n); window.__wire = []; n.sendShared = d => { window.__wire.push(JSON.stringify(d)); f(d); }; });
        }
        await sitAt(A, 1);
        await B.waitForFunction(() => window.__demo.shared.phase === 'INCOMING', null, { timeout: 10000 });
        await S(B, () => window.__demo.interact());
        for (const P of [A, B]) await P.waitForFunction(() => window.__demo.runner.active?.phase === 'active' && window.__demo.portrait.machine.step === 'DRAWING', null, { timeout: 20000 });
        const ids = await Promise.all([A, B].map(P => S(P, () => ({ id: window.__demo.portrait.machine.id, seat: window.__demo.player.seat?.id }))));
        check('duo: consent, own stations, one session id from the vote', ids[0].id === ids[1].id && ids[0].seat === 'PORTRAIT_fixture_1' && ids[1].seat === 'PORTRAIT_fixture_2', JSON.stringify(ids));
        await A.bringToFront(); await draw(A, face);
        await B.bringToFront(); await draw(B, heart);
        await A.bringToFront();
        const diag = await Promise.all([A, B].map(P => S(P, () => ({ strokes: window.__demo.portrait.machine.drawing.strokes.length, step: window.__demo.portrait.machine.step, ready: document.querySelector('.pd-row button.gold')?.disabled, pad: document.querySelector('.pd-pad')?.hidden }))));
        console.log('DIAG', JSON.stringify(diag));
        await A.click('.pd-row button.gold', { timeout: 5000 }); await sleep(500);
        const bWait = await S(B, () => ({ theyReady: window.__demo.portrait.machine.theyReady, status: document.querySelector('.pd-status').textContent, theirs: window.__demo.portrait.machine.theirs }));
        check('duo: the host is ready, the guest sees it, nothing of the host\'s drawing has arrived', bWait.theyReady && /дуусгачихлаа/.test(bWait.status) && !bWait.theirs, JSON.stringify(bWait));
        await shot(B, 'duo-1-guest-drawing-partner-ready');
        await B.bringToFront(); await B.click('.pd-row button.gold');
        for (const P of [A, B]) await P.waitForFunction(() => window.__demo.portrait.machine.step === 'DONE' && !!window.__demo.portrait.images.theirs, null, { timeout: 15000 });
        const got = await Promise.all([A, B].map(P => S(P, () => ({ mine: window.__demo.portrait.images.mine, theirs: window.__demo.portrait.images.theirs }))));
        check('duo: simultaneous reveal, each sees the other\'s portrait exactly as drawn', got[0].theirs === got[1].mine && got[1].theirs === got[0].mine && got[0].mine !== got[1].mine);
        const wire = (await Promise.all([A, B].map(P => S(P, () => window.__wire)))).flat().filter(m => /"t":"p(t|img)"/.test(m));
        // keys, not text: base64 image chunks can contain any letters
        const keysOk = wire.map(m => JSON.parse(m)).every(m => Object.keys(m).every(k => ['t', 'id', 'ph', 'i', 'n', 'd'].includes(k)) && (m.t === 'pt' || typeof m.d === 'string'));
        check('duo: privacy on the wire — only phase messages and the final image chunks, no strokes', wire.length > 0 && keysOk, `${wire.length} portrait messages`);
        await sleep(2000); await shot(A, 'duo-2-host-reveal');
        // the guest closes the reveal: the host keeps looking at both portraits
        await B.click('.pd-reveal button:has-text("Хаах")'); await sleep(800);
        const host = await S(A, () => ({ reveal: !!document.querySelector('.pd-reveal'), imgs: document.querySelectorAll('.pd-reveal img').length, act: window.__demo.runner.active?.act.id }));
        check('duo: the partner leaving after the reveal does not take the host\'s portraits away', host.reveal && host.imgs === 2 && host.act === 'portrait', JSON.stringify(host));
        await A.keyboard.press('Escape'); await sleep(400);
        check('duo: Esc closes the reveal and stands up', (await S(A, () => window.__demo.st.state)) === 'IDLE');
        // cancel mid-drawing: the other side is told and stands up
        await sitAt(A, 1); await B.waitForFunction(() => window.__demo.shared.phase === 'INCOMING', null, { timeout: 10000 }); await S(B, () => window.__demo.interact());
        for (const P of [A, B]) await P.waitForFunction(() => window.__demo.portrait.machine.step === 'DRAWING', null, { timeout: 20000 });
        await S(B, () => window.__demo.back()); await sleep(800);
        const cancel = await Promise.all([A, B].map(P => S(P, () => ({ st: window.__demo.st.state, step: window.__demo.portrait.machine.step }))));
        check('duo: leaving mid-drawing ends it on both screens, both free to walk', cancel.every(c => c.st === 'IDLE' && c.step === 'IDLE'), JSON.stringify(cancel));
        await ctx.close();
    }

    // ------------------------------------------------------------------ 3. phone viewport, touch drawing
    if (!only || only === 'mobile') {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
        const page = await open(ctx, 'touch=1', 'mobile');
        await sitAt(page, 1);
        await page.waitForFunction(() => window.__demo.portrait.machine.step === 'DRAWING' && !document.querySelector('.pd-pad').hidden, null, { timeout: 15000 });
        await sleep(300);
        await draw(page, face, true);
        const lay = await S(page, () => { const p = document.querySelector('.pd-pad').getBoundingClientRect(); return { top: p.top, bottom: p.bottom, left: p.left, right: p.right, w: innerWidth, h: innerHeight, strokes: window.__demo.portrait.machine.drawing.strokes.length,
            btns: [...document.querySelectorAll('.pd-pad button.t,.pd-row button')].map(b => Math.round(b.getBoundingClientRect().height)), tc: getComputedStyle(document.querySelector('.tc-btns')).display }; });
        check('mobile: touch stroke drawn; pad inside the screen with the partner view above it; buttons ≥ 40 px; joystick buttons hidden',
            lay.strokes === 1 && lay.top > lay.h * 0.18 && lay.bottom <= lay.h && lay.left >= 0 && lay.right <= lay.w && lay.btns.every(h => h >= 40) && lay.tc === 'none', JSON.stringify(lay));
        await shot(page, 'mobile-1-drawing');
        await page.tap('.pd-row button.gold'); await page.waitForFunction(() => window.__demo.portrait.machine.step === 'DONE', null, { timeout: 8000 }); await sleep(2200);
        const fit = await S(page, () => [...document.querySelectorAll('.pd-reveal img')].map(i => { const r = i.getBoundingClientRect(); return r.right <= innerWidth && r.bottom <= innerHeight; }));
        check('mobile: both portraits fit the screen in the reveal', fit.length === 2 && fit.every(Boolean), JSON.stringify(fit));
        await shot(page, 'mobile-2-reveal');
        await ctx.close();
    }
    await browser.close();
} catch (e) {
    failed = true; console.error('E2E ERROR', e); results.error = String(e.stack || e);
} finally { server.kill(); }
results.consoleErrors = [...new Set(results.consoleErrors)];
check('no console errors', results.consoleErrors.length === 0, results.consoleErrors.slice(0, 5).join(' | '));
writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
const bad = results.checks.filter(c => !c.ok).length;
console.log(`\n${results.checks.length - bad}/${results.checks.length} checks passed; screenshots in docs/engine/portrait/`);
process.exit(failed || bad ? 1 : 0);

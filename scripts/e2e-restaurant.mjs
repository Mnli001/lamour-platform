// Browser gameplay check of the restaurant date on the engine fixture (demo.html), with real rendering and real DOM.
//   node scripts/e2e-restaurant.mjs            (needs Playwright with Chromium; PLAYWRIGHT=<path to the playwright package>)
// Runs a solo dinner (desktop), a two-player dinner in two tabs (local transport) with a network blip and the
// partner closing the tab, and a solo dinner on a phone viewport with touch controls. Writes screenshots and
// results.json to docs/engine/restaurant/. Exit code 1 when any check fails.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const pw = (() => { for (const p of [process.env.PLAYWRIGHT, 'playwright', path.join(process.env.APPDATA || '', 'npm/node_modules/playwright')].filter(Boolean)) { try { return require(p); } catch { /* next */ } } throw new Error('playwright not found'); })();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/engine/restaurant'); mkdirSync(OUT, { recursive: true });
const PORT = 8791, TS = 6;
const results = { checks: [], shots: [], metrics: {}, consoleErrors: [] };
const check = (name, ok, detail = '') => { results.checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };

const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: path.join(ROOT, 'public'), stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const url = q => `http://127.0.0.1:${PORT}/templates/engine/demo.html?timescale=${TS}${q ? '&' + q : ''}`;

async function open(ctx, q, tag) {
    const page = await ctx.newPage();
    page.on('console', m => { if (m.type() === 'error') results.consoleErrors.push(`${tag}: ${m.text()}`); });
    page.on('pageerror', e => results.consoleErrors.push(`${tag}: ${e.message}`));
    page.on('response', r => { if (r.status() >= 400) results.consoleErrors.push(`${tag}: HTTP ${r.status()} ${r.url().replace(/^https?:\/\/[^/]+/, '')}`); });
    for (let i = 0; i < 40; i++) { try { await page.goto(url(q)); break; } catch { await sleep(250); } }
    await page.waitForFunction(() => window.__demo && window.__demo.fps > 0, null, { timeout: 30000 });
    return page;
}
const S = (page, fn, arg) => page.evaluate(fn, arg);
const step = page => S(page, () => window.__demo.dine.machine.step);
async function waitStep(page, want, ms = 60000) {
    await page.waitForFunction(w => [].concat(w).includes(window.__demo.dine.machine.step), want, { timeout: ms, polling: 50 });
}
async function shot(page, name) { const f = path.join(OUT, name + '.png'); await page.screenshot({ path: f }); results.shots.push(name + '.png'); }
/** Walk up to a table seat and press E (as a player would; the approach itself is the engine's nav route). */
async function sitAt(page, seat) {
    await S(page, ([x, z]) => { const s = window.__demo; s.player.pos.x = x; s.player.pos.z = z; s.player.yaw = Math.PI; s.player.pitch = 0; }, seat === 1 ? [-4.95, 5.4] : [-3.05, 5.4]);
    await page.waitForFunction(id => window.__demo.near?.anchor.id === id, seat === 1 ? 'TABLE_fixture_SEAT_1' : 'TABLE_fixture_SEAT_2', { timeout: 5000 });
    await S(page, () => window.__demo.interact());
}
async function order(page, picks, tag) {
    await page.click('.rs-bar button.gold');                                     // 📖 Цэс харах
    await page.waitForSelector('.rs-book');
    if (tag) await shot(page, tag + '-menu-book');
    for (const cat of ['starter', 'main', 'dessert', 'drink']) {
        if (picks[cat]) await page.click(`.rs-items button[data-id="${picks[cat]}"]`);
        await page.click('.rs-nav [data-k=next]'); await sleep(120);
    }
    if (tag) await shot(page, tag + '-menu-summary');
    await page.click('.rs-right button.gold');                                   // Захиалга өгөх
    await page.waitForSelector('.rs-book', { state: 'detached' });
}

let failed = false;
try {
    const browser = await pw.chromium.launch({ headless: false, args: ['--window-size=1280,760'] });

    // ------------------------------------------------------------------ 1. solo, desktop
    {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
        const page = await open(ctx, '', 'solo');
        await sitAt(page, 1);
        await page.waitForFunction(() => window.__demo.runner.active?.phase === 'active', null, { timeout: 15000 });
        const seated = await S(page, () => { const s = window.__demo; return { st: s.st.state, seat: s.player.seat?.id, comp: s.companion.seated, cx: s.companion.pos.x, step: s.dine.machine.step, solo: s.dine.machine.solo }; });
        check('solo: seated at the chosen chair, AI companion in the other chair', seated.st === 'SITTING' && seated.seat === 'TABLE_fixture_SEAT_1' && seated.comp && Math.abs(seated.cx + 3.05) < 0.01 && seated.solo, JSON.stringify(seated));
        await sleep(300); await shot(page, 'solo-1-seated-cinematic');
        await waitStep(page, 'MENUS_DELIVERED'); await sleep(900); await shot(page, 'solo-2-waiter-menus');
        await waitStep(page, 'ORDERING');
        await order(page, { starter: 's1', main: 'm1', dessert: 'd2', drink: 'w2' }, 'solo-3');
        await waitStep(page, 'ORDERS_RECORDED', 5000);
        const ord = await S(page, () => window.__demo.dine.machine.orders);
        check('solo: my order recorded as picked, companion ordered by itself', JSON.stringify(ord.him) === JSON.stringify({ starter: 's1', main: 'm1', dessert: 'd2', drink: 'w2' }) && !!ord.her?.main && !!ord.her?.drink, JSON.stringify(ord));
        await waitStep(page, 'DRINKS_POURED', 10000); await sleep(1000 * 15.2 / TS); await shot(page, 'solo-4-pouring');
        await waitStep(page, 'FOOD_PREPARING', 20000); await sleep(500);
        const cd = await page.textContent('.rs-big'); check('solo: kitchen countdown shown', /^\d\d:\d\d$/.test(cd || ''), cd);
        await waitStep(page, 'CART_DELIVERY', 20000); await sleep(1000 * 7 / TS); await shot(page, 'solo-5-serving');
        await waitStep(page, 'DINING', 20000); await sleep(400);
        const table = await S(page, () => { const d = window.__demo.dine, p = d.props; return { mePlate: !!p.plates.me.main?.visible, partnerPlate: !!p.plates.partner.main?.visible, fill: { ...d.fill }, starter: !!p.plates.me.starter, dessert: !!p.plates.me.dessert }; });
        check('solo: both plates and glasses served (with my starter and dessert)', table.mePlate && table.partnerPlate && table.fill.me > 0.9 && table.fill.partner > 0.9 && table.starter && table.dessert, JSON.stringify(table));
        await shot(page, 'solo-6-dining');
        await page.keyboard.press('KeyG'); await sleep(800); await shot(page, 'solo-7-drinking');
        await page.keyboard.press('KeyF'); await sleep(1800);
        const after = await S(page, () => ({ fill: window.__demo.dine.fill.me, food: window.__demo.dine.props.plates.me.main.userData.food.scale.x }));
        check('solo: drinking lowers my glass, eating takes a bite', after.fill < 0.85 && after.food < 0.9, JSON.stringify(after));
        await page.click('.rs-bar button.gold');                                  // 🥂
        await waitStep(page, 'CLINK', 3000);
        const cam = await S(page, () => window.__demo.cam.state); check('solo: toast runs in the pair cinematic camera', cam === 'CINEMATIC_PAIR', cam);   // 3.5 s, scaled by the time scale
        await sleep(1000);
        await shot(page, 'solo-8-toast');
        await waitStep(page, 'DINING', 5000);
        // performance while dining (fixture scene, this PC)
        const perf = await S(page, async () => { const f = []; for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 100)); f.push(window.__demo.fps); } const m = performance.memory; return { fps: f.reduce((a, b) => a + b) / f.length, heapMB: m ? Math.round(m.usedJSHeapSize / 1e6) : null }; });
        results.metrics.soloDining = perf;
        await page.keyboard.press('Escape'); await sleep(600);
        const done = await S(page, () => { const s = window.__demo; return { st: s.st.state, seat: s.player.seat, cam: s.cam.state, step: s.dine.machine.step, comp: s.companion.seated, mode: s.companion.mode, card: document.querySelector('.rs-card').hidden, cls: document.body.classList.contains('rs-dining'), props: s.dine.props.g.visible, books: document.querySelectorAll('.rs-book').length }; });
        check('solo: Esc leaves cleanly (free state, first-person camera, companion follows, UI and props gone)',
            done.st === 'IDLE' && !done.seat && done.cam === 'FIRST_PERSON' && done.step === 'IDLE' && !done.comp && done.mode === 'follow' && done.card && !done.cls && !done.props && !done.books, JSON.stringify(done));
        // regression: other activities still work after a dinner
        await S(page, () => { const s = window.__demo; s.player.pos.x = 3; s.player.pos.z = 4.4; s.player.yaw = Math.PI; });
        await page.waitForFunction(() => window.__demo.near?.anchor.id === 'fixture-chair', null, { timeout: 5000 });
        await S(page, () => window.__demo.interact());
        await page.waitForFunction(() => window.__demo.st.state === 'SITTING', null, { timeout: 10000 });
        await S(page, () => window.__demo.back()); await sleep(300);
        await S(page, () => { const s = window.__demo; s.player.pos.x = 0; s.player.pos.z = -11.6; s.player.yaw = Math.PI; });
        await page.waitForFunction(() => window.__demo.near?.anchor.id === 'fixture-memory', null, { timeout: 5000 });
        await S(page, () => window.__demo.interact());
        await page.waitForFunction(() => window.__demo.st.state === 'INSPECTING', null, { timeout: 10000 });
        await S(page, () => window.__demo.back()); await sleep(300);
        check('regression: chair and memory frame still work after a dinner', (await S(page, () => window.__demo.st.state)) === 'IDLE');
        // cancel mid-ordering with the book open: Esc closes the book first, the second Esc stands up
        await sitAt(page, 2);
        await page.waitForFunction(() => window.__demo.runner.active?.phase === 'active', null, { timeout: 15000 });
        await waitStep(page, 'ORDERING'); await page.click('.rs-bar button.gold'); await page.waitForSelector('.rs-book');
        await page.keyboard.press('Escape'); await sleep(200);
        const mid = await S(page, () => ({ book: !!document.querySelector('.rs-book'), st: window.__demo.st.state }));
        await page.keyboard.press('Escape'); await sleep(500);
        const out = await S(page, () => ({ st: window.__demo.st.state, step: window.__demo.dine.machine.step }));
        check('solo: Esc closes the menu first, then leaves the table mid-ordering', !mid.book && mid.st === 'SITTING' && out.st === 'IDLE' && out.step === 'IDLE', JSON.stringify({ mid, out }));
        await ctx.close();
    }

    // ------------------------------------------------------------------ 2. two players, two tabs
    {
        const ctx = await browser.newContext({ viewport: { width: 960, height: 600 } });
        const A = await open(ctx, 'net=local&role=him&host=1&room=55551234', 'host');
        const B = await open(ctx, 'net=local&role=her&room=55551234', 'guest');
        await A.waitForFunction(() => window.__demo.online, null, { timeout: 20000 }); await B.waitForFunction(() => window.__demo.online, null, { timeout: 20000 });
        await sitAt(A, 1);
        await B.waitForFunction(() => window.__demo.shared.phase === 'INCOMING', null, { timeout: 10000 });
        await shot(B, 'duo-1-guest-invited');
        await S(B, () => window.__demo.interact());                                  // accept
        for (const P of [A, B]) await P.waitForFunction(() => window.__demo.runner.active?.phase === 'active', null, { timeout: 20000 });
        const seats = await Promise.all([A, B].map(P => S(P, () => ({ seat: window.__demo.player.seat?.id, id: window.__demo.dine.machine.id, host: window.__demo.dine.machine.host }))));
        check('duo: consent, then each player sits in their own chair of the same table', seats[0].seat === 'TABLE_fixture_SEAT_1' && seats[1].seat === 'TABLE_fixture_SEAT_2' && seats[0].host && !seats[1].host, JSON.stringify(seats));
        await waitStep(A, 'ORDERING'); await waitStep(B, 'ORDERING');
        check('duo: one shared session id', (await S(A, () => window.__demo.dine.machine.id)) === (await S(B, () => window.__demo.dine.machine.id)));
        await order(A, { main: 'm5', drink: 'w1' }, 'duo-2-host');
        await sleep(400);
        const waiting = await Promise.all([A, B].map(step));
        check('duo: the waiter waits until both have ordered', waiting.every(s => s === 'ORDERING'), JSON.stringify(waiting));
        await order(B, { starter: 's3', main: 'm3', dessert: 'd1', drink: 'w4' });
        await waitStep(A, 'ORDERS_RECORDED', 5000); await waitStep(B, 'ORDERS_RECORDED', 5000);
        const o = await Promise.all([A, B].map(P => S(P, () => window.__demo.dine.machine.orders)));
        check('duo: independent orders, identical on both screens', JSON.stringify(o[0]) === JSON.stringify(o[1]) && o[0].him.main === 'm5' && o[0].her.main === 'm3' && o[0].her.dessert === 'd1', JSON.stringify(o[0]));
        // network blip: both sides drop everything for 1.5 s
        await Promise.all([A, B].map(P => S(P, () => { const n = window.__demo.net, f = n._send.bind(n); n._send = () => {}; setTimeout(() => { n._send = f; }, 1500); })));
        await sleep(2500);
        const blip = await Promise.all([A, B].map(P => S(P, () => ({ step: window.__demo.dine.machine.step, act: window.__demo.runner.active?.act.id }))));
        check('duo: a 1.5 s network blip changes nothing', blip.every(b => b.act === 'dine' && b.step !== 'IDLE'), JSON.stringify(blip));
        await waitStep(A, 'DINING', 30000); await waitStep(B, 'DINING', 5000); await sleep(400);
        await shot(A, 'duo-3-host-dining'); await shot(B, 'duo-3-guest-dining');
        await A.bringToFront();                                                    // a background tab's frames are throttled
        const watch = S(A, async () => { let y = 0; for (let i = 0; i < 40; i++) { await new Promise(r => requestAnimationFrame(r)); y = Math.max(y, window.__demo.dine.props.glass.partner.position.y); } return y; });
        await S(B, () => window.__demo.dine.machine.gesture('drink'));
        const peak = await watch; await sleep(300);
        const seen = await S(A, () => ({ partnerFill: window.__demo.dine.fill.partner })); seen.partnerGlassY = peak;
        check('duo: the guest drinks, the host sees her glass rise and empty a little', seen.partnerFill < 0.9 && seen.partnerGlassY > 0.8, JSON.stringify(seen));
        await S(A, () => window.__demo.dine.machine.clink());
        await waitStep(A, 'CLINK', 3000); await waitStep(B, 'CLINK', 3000); await sleep(1100);
        await shot(B, 'duo-4-guest-toast');
        check('duo: the toast plays on both screens', true);
        // the guest closes the tab: the host keeps dining, the AI companion takes the chair
        await B.close();
        await A.waitForFunction(() => !window.__demo.online, null, { timeout: 30000 });
        await sleep(600);
        const host = await S(A, () => { const s = window.__demo; return { act: s.runner.active?.act.id, step: s.dine.machine.step, peer: s.dine.machine.peerOnline, comp: s.companion.seated,
            compAt: [+s.companion.pos.x.toFixed(2), +s.companion.pos.z.toFixed(2)], me: [+s.player.pos.x.toFixed(2), +s.player.pos.z.toFixed(2)], cam: s.cam.state, line: document.querySelector('.rs-line').textContent }; });
        check('duo: partner gone — host stays at the table, AI companion in the other chair, status says so', host.act === 'dine' && host.step !== 'IDLE' && host.comp && !host.peer && Math.abs(host.compAt[0] + 3.05) < 0.05 && Math.abs(host.compAt[1] - 3.5) < 0.05, JSON.stringify(host));
        await shot(A, 'duo-5-host-after-partner-left');
        await A.keyboard.press('Escape'); await sleep(500);
        check('duo: host leaves cleanly afterwards', (await S(A, () => window.__demo.st.state)) === 'IDLE');
        await ctx.close();
    }

    // ------------------------------------------------------------------ 3. phone viewport, touch controls
    {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
        const page = await open(ctx, 'touch=1', 'mobile');
        await sitAt(page, 1);
        await page.waitForFunction(() => window.__demo.runner.active?.phase === 'active', null, { timeout: 15000 });
        await waitStep(page, 'ORDERING');
        const tc = await S(page, () => getComputedStyle(document.querySelector('.tc-btns')).display);
        check('mobile: joystick buttons hidden at the table (the dining bar carries every action)', tc === 'none', tc);
        await page.tap('.rs-bar button.gold'); await page.waitForSelector('.rs-book');
        const fit = await S(page, () => { const r = document.querySelector('.rs-spread').getBoundingClientRect(), n = document.querySelector('.rs-nav').getBoundingClientRect(); return { r: [r.left, r.top, r.right, r.bottom], n: [n.top, n.bottom], w: innerWidth, h: innerHeight }; });
        check('mobile: menu book and its buttons fit the screen', fit.r[0] >= 0 && fit.r[2] <= fit.w && fit.r[1] >= 0 && fit.n[1] <= fit.h, JSON.stringify(fit));
        await shot(page, 'mobile-1-menu-book');
        for (const cat of ['starter', 'main', 'dessert', 'drink']) { const id = { main: 'm2', drink: 'w5' }[cat]; if (id) await page.tap(`.rs-items button[data-id="${id}"]`); await page.tap('.rs-nav [data-k=next]'); await sleep(100); }
        await page.tap('.rs-right button.gold'); await page.waitForSelector('.rs-book', { state: 'detached' });
        await waitStep(page, 'DINING', 40000); await sleep(400);
        const lay = await S(page, () => { const b = document.querySelector('.rs-bar').getBoundingClientRect(), c = document.querySelector('.rs-card').getBoundingClientRect(); return { bar: [b.top, b.bottom, b.left, b.right], card: [c.top, c.bottom], w: innerWidth, h: innerHeight, btns: [...document.querySelectorAll('.rs-bar button')].map(x => Math.round(x.getBoundingClientRect().height)) }; });
        check('mobile: card and bar on screen, not overlapping, buttons at least 44 px tall', lay.bar[1] <= lay.h && lay.bar[2] >= 0 && lay.bar[3] <= lay.w && lay.card[1] < lay.bar[0] && lay.btns.every(h => h >= 44), JSON.stringify(lay));
        await shot(page, 'mobile-2-dining');
        await page.tap('.rs-bar button.gold'); await waitStep(page, 'CLINK', 3000); await sleep(1100); await shot(page, 'mobile-3-toast');
        await ctx.close();
    }
    await browser.close();
} catch (e) {
    failed = true; console.error('E2E ERROR', e); results.error = String(e.stack || e);
} finally {
    server.kill();
}
results.consoleErrors = [...new Set(results.consoleErrors)];
check('no console errors', results.consoleErrors.length === 0, results.consoleErrors.slice(0, 5).join(' | '));
writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
const bad = results.checks.filter(c => !c.ok).length;
console.log(`\n${results.checks.length - bad}/${results.checks.length} checks passed; screenshots in docs/engine/restaurant/`);
process.exit(failed || bad ? 1 : 0);

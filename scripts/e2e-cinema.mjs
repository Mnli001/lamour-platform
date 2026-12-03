// Browser gameplay check of the private cinema on the engine fixture (demo.html, two generated test-pattern videos).
//   node scripts/e2e-cinema.mjs     ONLY=solo|duo|edge|mobile reruns one section
// Writes screenshots and results.json to docs/engine/cinema/. Exit code 1 when any check fails.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, statSync, createReadStream } from 'node:fs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const pw = (() => { for (const p of [process.env.PLAYWRIGHT, 'playwright', path.join(process.env.APPDATA || '', 'npm/node_modules/playwright')].filter(Boolean)) { try { return require(p); } catch { /* next */ } } throw new Error('playwright not found'); })();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/engine/cinema'); mkdirSync(OUT, { recursive: true });
const PORT = 8793, only = process.env.ONLY;
const results = { checks: [], shots: [], consoleErrors: [] };
const check = (name, ok, detail = '') => { results.checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
// static server with HTTP Range (videos must be seekable, as they are on R2 and from blob URLs; python's http.server is not)
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.webm': 'video/webm', '.png': 'image/png', '.glb': 'model/gltf-binary', '.css': 'text/css' };
const PUB = path.join(ROOT, 'public');
const server = http.createServer((req, res) => {
    const f = path.join(PUB, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!f.startsWith(PUB)) { res.writeHead(403); return res.end(); }
    let st; try { st = statSync(f); if (!st.isFile()) throw 0; } catch { res.writeHead(404); return res.end(); }
    const type = TYPES[path.extname(f)] || 'application/octet-stream', m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    if (m) { const a = m[1] ? +m[1] : 0, b = m[2] ? +m[2] : st.size - 1;
        res.writeHead(206, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${a}-${b}/${st.size}`, 'Content-Length': b - a + 1 }); return createReadStream(f, { start: a, end: b }).pipe(res); }
    res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': st.size }); createReadStream(f).pipe(res);
}).listen(PORT, '127.0.0.1');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const url = q => `http://127.0.0.1:${PORT}/templates/engine/demo.html${q ? '?' + q : ''}`;
async function open(ctx, q, tag, allow404 = false) {
    const page = await ctx.newPage();
    page.on('console', m => { if (m.type() === 'error' && !(allow404 && /404|missing\.webm/.test(m.text()))) results.consoleErrors.push(`${tag}: ${m.text()}`); });
    page.on('pageerror', e => results.consoleErrors.push(`${tag}: ${e.message}`));
    for (let i = 0; i < 40; i++) { try { await page.goto(url(q)); break; } catch { await sleep(250); } }
    await page.waitForFunction(() => window.__demo && window.__demo.fps > 0, null, { timeout: 30000 });
    return page;
}
const S = (page, fn, arg) => page.evaluate(fn, arg);
const shot = async (page, name) => { await page.screenshot({ path: path.join(OUT, name + '.png') }); results.shots.push(name + '.png'); };
async function sitAt(page, n) {
    await S(page, x => { const s = window.__demo; s.player.pos.x = x; s.player.pos.z = -0.6; s.player.yaw = Math.PI; s.player.pitch = 0; }, n === 1 ? -5.1 : -2.9);
    await page.waitForFunction(id => window.__demo.near?.anchor.id === id, n === 1 ? 'SEAT_Cinema_fixture_1' : 'SEAT_Cinema_fixture_2', { timeout: 5000 });
    await S(page, () => window.__demo.interact());
}
const state = page => S(page, () => { const c = window.__demo.cinema, v = c.video; return { p: c.sync.p, i: c.sync.i, t: v ? +v.currentTime.toFixed(2) : null, paused: v?.paused, src: v?.getAttribute('src'), solo: c.sync.solo, exp: +c.exposure.toFixed(2), act: window.__demo.runner.active?.act.id, cam: window.__demo.cam.state, title: document.querySelector('.cn-title')?.textContent }; });

let failed = false;
try {
    const browser = await pw.chromium.launch({ headless: false, args: ['--window-size=1280,760', '--autoplay-policy=no-user-gesture-required'] });
    if (!only || only === 'solo') {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
        const page = await open(ctx, '', 'solo');
        await sitAt(page, 1);
        await page.waitForFunction(() => window.__demo.runner.active?.act.id === 'cinema' && window.__demo.runner.active.phase === 'active', null, { timeout: 15000 });
        const intro = await state(page);
        check('solo: seated, intro shot on the couple, companion in the seat beside', intro.cam === 'CINEMATIC_PAIR' && (await S(page, () => window.__demo.companion.seated && Math.abs(window.__demo.companion.pos.x + 3.6) < 0.01)), JSON.stringify(intro));
        await sleep(400); await shot(page, 'solo-1-intro');
        await page.waitForFunction(() => window.__demo.cinema.sync.p && window.__demo.cinema.video.currentTime > 1, null, { timeout: 15000 });
        await page.waitForFunction(() => window.__demo.cinema.exposure < 0.6, null, { timeout: 6000 }).catch(() => {});   // the lights dim over ~2 s; slower under load
        const s1 = await state(page);
        check('solo: the first film starts by itself, screen view, room dims', s1.p && !s1.paused && s1.cam === 'FIRST_PERSON_SEATED' && s1.exp < 0.6 && /fixture-memory-a/.test(s1.src) && /анхны аялал/.test(s1.title), JSON.stringify(s1));
        await shot(page, 'solo-2-playing');
        await page.click('.cn-bar .play'); await sleep(300);
        const s2 = await state(page); check('solo: pause', !s2.p && s2.paused, JSON.stringify(s2));
        await page.fill('.cn-bar input[aria-label="Хаана"]', '750'); await page.dispatchEvent('.cn-bar input[aria-label="Хаана"]', 'change'); await sleep(300);
        const s3 = await state(page); check('solo: seek to 75 % of the 8 s film', Math.abs(s3.t - 6) < 0.5, JSON.stringify(s3));
        await page.click('.cn-bar .play'); await page.click('.cn-bar button[aria-label="Дараах"]'); await sleep(800);
        const s4 = await state(page); check('solo: next film', s4.i === 1 && /fixture-memory-b/.test(s4.src) && s4.p, JSON.stringify(s4));
        await page.fill('.cn-bar .cn-vol', '0.3'); await page.dispatchEvent('.cn-bar .cn-vol', 'input');
        check('solo: volume', Math.abs((await S(page, () => window.__demo.cinema.video.volume)) - 0.3) < 0.01);
        await page.click('.cn-bar button[aria-label="Бүтэн дэлгэц"]'); await sleep(600);
        const fs = await S(page, () => document.fullscreenElement === window.__demo.cinema.video);
        await page.keyboard.press('Escape'); await sleep(600);
        const afterEsc = await state(page);
        check('solo: full screen on the film; Esc leaves full screen, not the cinema', fs && afterEsc.act === 'cinema', JSON.stringify({ fs, act: afterEsc.act }));
        await S(page, () => window.__demo.cinema.sync.seek(5.6));               // shared time (a direct currentTime is pulled back by the drift fix)
        await page.waitForFunction(() => !window.__demo.cinema.sync.p, null, { timeout: 8000 });
        check('solo: when the last film ends, playback stops (no endless loop)', (await state(page)).i === 1);
        await page.keyboard.press('Escape'); await sleep(600);
        const out = await state(page);
        const back = await S(page, () => ({ st: window.__demo.st.state, seat: !!window.__demo.player.seat, cseat: !!window.__demo.companion.seated, bar: document.querySelector('.cn-bar').hidden }));
        const restored = back.st === 'IDLE' && !back.seat && !back.cseat && back.bar;
        check('solo: Esc leaves; film stopped, lights back, camera first-person, free to walk', restored && out.paused !== false && !out.src && out.exp === 1 && out.cam === 'FIRST_PERSON', JSON.stringify({ ...out, ...back }));
        await ctx.close();
    }
    if (!only || only === 'duo') {
        const ctx = await browser.newContext({ viewport: { width: 960, height: 600 } });
        const A = await open(ctx, 'net=local&role=him&host=1&room=88881234', 'host');
        const B = await open(ctx, 'net=local&role=her&room=88881234', 'guest');
        for (const P of [A, B]) await P.waitForFunction(() => window.__demo.online, null, { timeout: 20000 });
        await sitAt(A, 1);
        await B.waitForFunction(() => window.__demo.shared.phase === 'INCOMING', null, { timeout: 10000 });
        await S(B, () => window.__demo.interact());
        for (const P of [A, B]) await P.waitForFunction(() => window.__demo.runner.active?.act.id === 'cinema' && window.__demo.cinema.sync.p, null, { timeout: 20000 });
        await sleep(1500);
        const seats = await Promise.all([A, B].map(P => S(P, () => window.__demo.player.seat?.id)));
        const [a, b] = await Promise.all([A, B].map(state));
        check('duo: consent, seats side by side, same film on both screens', seats[0] === 'SEAT_Cinema_fixture_1' && seats[1] === 'SEAT_Cinema_fixture_2' && a.i === b.i && a.p && b.p, JSON.stringify({ seats, a: a.t, b: b.t }));
        check('duo: within the drift limit (0.6 s)', Math.abs(a.t - b.t) < 0.7, `${a.t} vs ${b.t}`);
        await B.bringToFront(); await B.click('.cn-bar .play'); await sleep(500);
        check('duo: the guest pauses — the host pauses too', !(await state(A)).p);
        await A.bringToFront(); await S(A, () => window.__demo.cinema.sync.seek(4)); await S(A, () => window.__demo.cinema.sync.play()); await sleep(700);
        const [a2, b2] = await Promise.all([A, B].map(state));
        check('duo: the host seeks and plays — the guest follows', b2.p && Math.abs(b2.t - a2.t) < 0.7, `${a2.t} vs ${b2.t}`);
        await shot(B, 'duo-1-guest-watching');
        await S(B, () => window.__demo.back()); await sleep(800);
        const a3 = await state(A);
        // the partner is still connected (only left the seat), so no AI takes the chair; the film goes on from where it was
        check('duo: the guest leaves — the host keeps watching from the same second, alone', a3.act === 'cinema' && a3.solo && a3.p && a3.t > 4 && !(await S(A, () => window.__demo.companion.seated)), JSON.stringify(a3));
        await shot(A, 'duo-2-host-after-partner-left');
        await A.keyboard.press('Escape'); await sleep(400);
        await ctx.close();
    }
    if (!only || only === 'edge') {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
        const page = await open(ctx, 'badvideo=1', 'badvideo', true);
        await sitAt(page, 1);
        await page.waitForFunction(() => window.__demo.cinema.sync.i === 1 && window.__demo.cinema.sync.p, null, { timeout: 20000 });
        check('edge: a film that fails to load is skipped to the next with a message', /fixture-memory-b/.test((await state(page)).src));
        await page.keyboard.press('Escape'); await sleep(300); await ctx.close();
        const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
        const p2 = await open(ctx2, 'novideo=1', 'novideo');
        await sitAt(p2, 1);
        await p2.waitForFunction(() => window.__demo.runner.active?.phase === 'active', null, { timeout: 15000 }); await sleep(3500);
        const nv = await S(p2, () => ({ title: document.querySelector('.cn-title').textContent, dis: document.querySelector('.cn-bar .play').disabled, p: window.__demo.cinema.sync.p }));
        check('edge: no video memories — a poster and a clear note, controls disabled, nothing plays', /хараахан алга/.test(nv.title) && nv.dis && !nv.p, JSON.stringify(nv));
        await shot(p2, 'edge-no-videos');
        await p2.keyboard.press('Escape'); await sleep(300); await ctx2.close();
    }
    if (!only || only === 'mobile') {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
        const page = await open(ctx, 'touch=1', 'mobile');
        await sitAt(page, 1);
        await page.waitForFunction(() => window.__demo.cinema.sync.p && window.__demo.cinema.video.currentTime > 0.5, null, { timeout: 15000 }); await sleep(800);
        const lay = await S(page, () => { const b = document.querySelector('.cn-bar').getBoundingClientRect(), t = document.querySelector('.cn-title').getBoundingClientRect(); return { bar: [b.left, b.right, b.top, b.bottom], title: [t.top, t.bottom], w: innerWidth, h: innerHeight,
            btns: [...document.querySelectorAll('.cn-bar button')].map(x => Math.round(x.getBoundingClientRect().height)), tc: getComputedStyle(document.querySelector('.tc-btns')).display }; });
        check('mobile: controls on screen and ≥ 40 px, title clear of them, joystick buttons hidden', lay.bar[0] >= 0 && lay.bar[1] <= lay.w && lay.bar[3] <= lay.h && lay.title[1] < lay.bar[2] && lay.btns.every(h => h >= 40) && lay.tc === 'none', JSON.stringify(lay));
        await page.tap('.cn-bar .play'); await sleep(300); check('mobile: tap pauses', !(await state(page)).p);
        await page.tap('.cn-bar .play'); await sleep(600); await shot(page, 'mobile-1-watching');
        await ctx.close();
    }
    await browser.close();
} catch (e) { failed = true; console.error('E2E ERROR', e); results.error = String(e.stack || e); } finally { server.close(); }
results.consoleErrors = [...new Set(results.consoleErrors)];
check('no console errors', results.consoleErrors.length === 0, results.consoleErrors.slice(0, 5).join(' | '));
writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
const bad = results.checks.filter(c => !c.ok).length;
console.log(`\n${results.checks.length - bad}/${results.checks.length} checks passed; screenshots in docs/engine/cinema/`);
process.exit(failed || bad ? 1 : 0);

// Browser check: a partner who reloads the page in the middle of a shared activity is invited back and rejoins the
// running session (restaurant, portrait, cinema) on the engine fixture (demo.html, two tabs, local transport).
//   node scripts/e2e-rejoin.mjs     ONLY=dine|portrait|cinema reruns one activity
// Writes screenshots and results.json to docs/engine/rejoin/. Exit code 1 when any check fails.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, statSync, createReadStream } from 'node:fs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const pw = (() => { for (const p of [process.env.PLAYWRIGHT, 'playwright', path.join(process.env.APPDATA || '', 'npm/node_modules/playwright')].filter(Boolean)) { try { return require(p); } catch { /* next */ } } throw new Error('playwright not found'); })();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/engine/rejoin'); mkdirSync(OUT, { recursive: true });
const PORT = 8798, only = process.env.ONLY;
const results = { checks: [], shots: [], consoleErrors: [] };
const check = (name, ok, detail = '') => { results.checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
// static server with HTTP Range (the cinema's test videos must be seekable)
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.webm': 'video/webm', '.png': 'image/png', '.glb': 'model/gltf-binary', '.css': 'text/css' };
const PUB = path.join(ROOT, 'public');
http.createServer((req, res) => {
    const f = path.join(PUB, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!f.startsWith(PUB)) { res.writeHead(403); return res.end(); }
    let st; try { st = statSync(f); if (!st.isFile()) throw 0; } catch { res.writeHead(404); return res.end(); }
    const type = TYPES[path.extname(f)] || 'application/octet-stream', m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    if (m) { const a = m[1] ? +m[1] : 0, b = m[2] ? +m[2] : st.size - 1;
        res.writeHead(206, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${a}-${b}/${st.size}`, 'Content-Length': b - a + 1 }); return createReadStream(f, { start: a, end: b }).pipe(res); }
    res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': st.size }); createReadStream(f).pipe(res);
}).listen(PORT, '127.0.0.1');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const S = (page, fn, arg) => page.evaluate(fn, arg);
const shot = async (page, name) => { await page.screenshot({ path: path.join(OUT, name + '.png') }); results.shots.push(name + '.png'); };
const ready = page => page.waitForFunction(() => window.__demo && window.__demo.fps > 0 && window.__demo.online, null, { timeout: 30000 });
async function open(ctx, q, tag) {
    const page = await ctx.newPage();
    page.on('console', m => { if (m.type() === 'error') results.consoleErrors.push(`${tag}: ${m.text()}`); });
    page.on('pageerror', e => results.consoleErrors.push(`${tag}: ${e.message}`));
    await page.goto(`http://127.0.0.1:${PORT}/templates/engine/demo.html?timescale=4&${q}`);
    return page;
}
// where each activity starts on the fixture: stand there facing the seat, press E
const SPOTS = {
    dine: { x: -4.95, z: 5.4, yaw: Math.PI, anchor: 'TABLE_fixture_SEAT_1', other: 'TABLE_fixture_SEAT_2', id: () => window.__demo.dine.machine.id },
    portrait: { x: 6.0, z: -4.3, yaw: -Math.PI / 2, anchor: 'PORTRAIT_fixture_1', other: 'PORTRAIT_fixture_2', id: () => window.__demo.portrait.machine.id },
    cinema: { x: -5.1, z: -0.6, yaw: Math.PI, anchor: 'SEAT_Cinema_fixture_1', other: 'SEAT_Cinema_fixture_2', id: () => window.__demo.cinema.sync.id },
};
const browser = await pw.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
for (const [act, sp] of Object.entries(SPOTS)) {
    if (only && only !== act) continue;
    const ctx = await browser.newContext({ viewport: { width: 960, height: 600 } });
    const room = String(10000000 + Math.floor(Math.random() * 89999999));
    const A = await open(ctx, `net=local&role=him&host=1&room=${room}`, `${act}-host`), B = await open(ctx, `net=local&role=her&room=${room}`, `${act}-guest`);
    await ready(A); await ready(B);
    await S(A, s => { const d = window.__demo; d.player.pos.x = s.x; d.player.pos.z = s.z; d.player.yaw = s.yaw; d.player.pitch = 0; }, { x: sp.x, z: sp.z, yaw: sp.yaw });
    await A.waitForFunction(id => window.__demo.near?.anchor.id === id, sp.anchor, { timeout: 8000 });
    await S(A, () => window.__demo.interact());
    await B.waitForFunction(() => window.__demo.shared.phase === 'INCOMING', null, { timeout: 10000 });
    await S(B, () => window.__demo.interact());
    for (const P of [A, B]) await P.waitForFunction(() => window.__demo.runner.active?.phase === 'active', null, { timeout: 25000 });
    const sid = await S(A, `(${sp.id})()`);
    await sleep(2500);
    // the partner reloads the page
    await B.reload(); await ready(B);
    const hostStayed = await S(A, a => window.__demo.runner.active?.act.id === a, act === 'dine' ? 'dine' : act);
    let invited = false;
    try { await B.waitForFunction(() => window.__demo.shared.phase === 'INCOMING', null, { timeout: 12000 }); invited = true; } catch { /* reported */ }
    await shot(B, `${act}-1-invited-back`);
    check(`${act}: the host stays in the activity and invites the reloaded partner back`, hostStayed && invited, JSON.stringify({ hostStayed, invited }));
    if (!invited) { await ctx.close(); continue; }
    await S(B, () => window.__demo.interact());
    let back = false;
    try { await B.waitForFunction(() => window.__demo.runner.active?.phase === 'active', null, { timeout: 25000 }); back = true; } catch { /* reported */ }
    await B.waitForFunction(get => !!(0, eval)(get)(), `(${sp.id})`, { timeout: 8000 }).catch(() => {});
    await sleep(1500);
    const b = await S(B, `({ seat: window.__demo.player.seat?.id, id: (${sp.id})() })`);
    check(`${act}: the partner walks back to the free seat and joins the same session`, back && b.seat === sp.other && b.id === sid, JSON.stringify({ back, ...b, host: sid }));
    // the session really is shared again
    if (act === 'dine') {
        const [sa, sb] = [await S(A, () => window.__demo.dine.machine.step), await S(B, () => window.__demo.dine.machine.step)];
        check('dine: both screens are at the same step of the dinner', sa === sb && sa !== 'IDLE', JSON.stringify({ host: sa, guest: sb }));
    } else if (act === 'portrait') {
        await S(A, () => window.__demo.portrait.machine.ready()); await S(B, () => window.__demo.portrait.machine.ready());
        let both = false;
        try { for (const P of [A, B]) await P.waitForFunction(() => ['REVEAL', 'DONE'].includes(window.__demo.portrait.machine.step) && !!window.__demo.portrait.machine.theirs, null, { timeout: 15000 }); both = true; } catch { /* reported */ }
        check('portrait: after the rejoin both get ready and see each other\'s drawing', both, JSON.stringify(await Promise.all([A, B].map(P => S(P, () => window.__demo.portrait.machine.step)))));
    } else {
        await S(A, () => { const c = window.__demo.cinema.sync; if (!c.p) c.play(); });
        await sleep(2500);
        const [ca, cb] = [await S(A, () => window.__demo.cinema.sync.state(false)), await S(B, () => window.__demo.cinema.sync.state(false))];
        check('cinema: the same film at the same second on both screens', ca.i === cb.i && ca.p && cb.p && Math.abs(ca.pos - cb.pos) < 1, JSON.stringify({ host: ca, guest: cb }));
    }
    await shot(B, `${act}-2-rejoined`);
    await ctx.close();
}
await browser.close();
const errs = results.consoleErrors.filter(e => !/favicon/i.test(e));
check('no console errors', !errs.length, errs.slice(0, 6).join(' | '));
writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
const failed = results.checks.filter(c => !c.ok).length;
console.log(`${results.checks.length - failed}/${results.checks.length} checks passed; screenshots in docs/engine/rejoin/`);
process.exit(failed ? 1 : 0);

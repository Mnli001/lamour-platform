// Browser check of the unified HUD and UI framework on the engine fixture (demo.html).
//   node scripts/e2e-hud.mjs      ONLY=solo|duo|mobile reruns one section
// Writes screenshots and results.json to docs/engine/hud/. Exit code 1 when any check fails.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const pw = (() => { for (const p of [process.env.PLAYWRIGHT, 'playwright', path.join(process.env.APPDATA || '', 'npm/node_modules/playwright')].filter(Boolean)) { try { return require(p); } catch { /* next */ } } throw new Error('playwright not found'); })();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/engine/hud'); mkdirSync(OUT, { recursive: true });
const PORT = 8796, only = process.env.ONLY;
const results = { checks: [], shots: [], consoleErrors: [] };
const check = (name, ok, detail = '') => { results.checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: path.join(ROOT, 'public'), stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const url = q => `http://127.0.0.1:${PORT}/templates/engine/demo.html${q ? '?' + q : ''}`;
async function open(ctx, q, tag, page) {
    page = page || await ctx.newPage();
    if (!page.__wired) { page.__wired = true; page.on('console', m => { if (m.type() === 'error') results.consoleErrors.push(`${tag}: ${m.text()}`); }); page.on('pageerror', e => results.consoleErrors.push(`${tag}: ${e.message}`)); }
    for (let i = 0; i < 40; i++) { try { await page.goto(url(q)); break; } catch { await sleep(250); } }
    await page.waitForFunction(() => window.__demo && window.__demo.fps > 0, null, { timeout: 30000 });
    await sleep(1200); return page;
}
const S = (page, fn, arg) => page.evaluate(fn, arg);
const shot = async (page, name) => { await page.screenshot({ path: path.join(OUT, name + '.png') }); results.shots.push(name + '.png'); };
const rect = (page, sel) => S(page, s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, vis: getComputedStyle(e).display !== 'none' && +getComputedStyle(e).opacity > 0.05 }; }, sel);
const overlap = (a, b) => a && b && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
const mapHash = page => S(page, () => { const c = document.querySelector('.hud-map'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0, n = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] > 0) n++; h = (h * 31 + d[i] + d[i + 1] * 3 + d[i + 3]) >>> 0; } return { h, n }; });

let failed = false;
try {
    const browser = await pw.chromium.launch({ headless: false, args: ['--window-size=1280,760'] });
    if (!only || only === 'solo') {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
        let page = await open(ctx, '', 'solo');
        const top = await S(page, () => ({ names: document.querySelector('.hud-couple b').textContent, sub: document.querySelector('.hud-couple small').textContent, dot: document.querySelector('.hud-dot').className }));
        check('solo: couple names, days together, AI companion status', top.names === 'Бат ♥ Сараа' && /\d+ дахь өдөр/.test(top.sub) && /AI хамтрагч/.test(top.sub), JSON.stringify(top));
        const m0 = await mapHash(page);
        await S(page, () => { const s = window.__demo; s.player.pos.x = 3; s.player.pos.z = -9; }); await sleep(500);
        const m1 = await mapHash(page);
        check('solo: the minimap is drawn and follows the player', m0.n > 1000 && m0.h !== m1.h, JSON.stringify({ m0, m1 }));
        await shot(page, 'desktop-1-hud');
        // settings persist across a reload
        await S(page, () => { window.__demo.hud.setting('textScale', 1.3); window.__demo.hud.setting('volume', 0.35); window.__demo.hud.setting('sensitivity', 1.6); });
        page = await open(ctx, '', 'solo', page);
        const set = await S(page, () => ({ s: window.__demo.hud.settings, scale: getComputedStyle(document.documentElement).getPropertyValue('--eng-scale').trim(), sens: window.__demo.input.sensitivity, vol: window.__demo.audio.volume }));
        check('solo: settings (text size, volume, look sensitivity) survive a reload and are applied', set.s.textScale === 1.3 && set.scale === '1.3' && set.sens === 1.6 && set.vol === 0.35, JSON.stringify(set));
        await S(page, () => { window.__demo.hud.setting('textScale', 1); window.__demo.hud.setting('sensitivity', 1); });
        // help, and Esc closes a sheet without touching the game
        await page.keyboard.press('Shift+Slash'); await sleep(200);
        const help = await S(page, () => window.__demo.hud.sheetOpen);
        await page.keyboard.press('Escape'); await sleep(200);
        check('solo: ? opens the controls help; Esc closes it first (the game does not see that Esc)', help === 'Тусламж' && !(await S(page, () => window.__demo.hud.sheetOpen)) && (await S(page, () => window.__demo.st.state)) === 'IDLE');
        // couple actions: disabled far away, available beside the partner
        await S(page, () => { const s = window.__demo; s.player.pos.x = 0; s.player.pos.z = 2; s.companion.pos.x = 0.8; s.companion.pos.z = 2; s.companion.mode = 'still'; }); await sleep(300);
        await page.click('button[aria-label="Хосын үйлдэл ба камер"]'); await sleep(200);
        await shot(page, 'desktop-2-actions');
        await page.click('.hud-sheet .hud-list button:first-child'); await sleep(300);
        check('solo: the actions sheet holds hands', (await S(page, () => window.__demo.st.state)) === 'HOLDING_HANDS');
        await S(page, () => window.__demo.toggleHold(true));
        await page.click('button[aria-label="Хосын үйлдэл ба камер"]'); await sleep(200);
        await page.click('.hud-sheet .hud-list button:nth-child(2)'); await sleep(700);
        const cine = await S(page, () => ({ cam: window.__demo.cam.state, cls: document.body.classList.contains('eng-cinematic'), op: getComputedStyle(document.querySelector('.eng-hud')).opacity }));
        check('solo: the pair view hides the HUD (cinematic)', cine.cam === 'CINEMATIC_PAIR' && cine.cls && +cine.op < 0.5, JSON.stringify(cine));
        await shot(page, 'desktop-3-cinematic-quiet');
        await S(page, () => window.__demo.back()); await sleep(700);
        check('solo: back to first person, HUD back', !(await S(page, () => document.body.classList.contains('eng-cinematic'))));
        // chat with the AI companion: a quick line, a bubble, an answer
        await page.keyboard.press('Enter'); await sleep(200);
        await page.click('.hud-quick .eng-chip:first-child'); await sleep(1600);
        const chat = await S(page, () => ({ log: window.__demo.hud.log.map(m => m.who + ':' + m.text), bubble: !document.querySelector('.hud-bubble').hidden }));
        check('solo: Enter opens the chat; a quick line is said and the AI companion answers', chat.log[0] === 'me:Хайртай шүү 💕' && chat.log[1]?.startsWith('ai:'), JSON.stringify(chat));
        await shot(page, 'desktop-4-chat');
        await page.keyboard.press('Escape');
        // guided tour: walks to the memory, the bar stays while it is shown
        await page.click('button[aria-label="Хөтөчтэй аялал"]');
        await page.waitForFunction(() => window.__demo.st.state === 'INSPECTING', null, { timeout: 20000 }); await sleep(600);
        const tour = await S(page, () => ({ bar: document.querySelector('.hud-tour')?.textContent, vis: getComputedStyle(document.querySelector('.hud-tour')).display !== 'none' }));
        check('solo: the guided tour walks to the first memory and keeps its bar on screen', /1 \/ 1/.test(tour.bar) && tour.vis, JSON.stringify(tour));
        await shot(page, 'desktop-5-tour');
        await page.click('button[aria-label="Аяллыг дуусгах"]'); await sleep(500);
        check('solo: ending the tour returns to free walking', (await S(page, () => window.__demo.st.state)) === 'IDLE' && !(await S(page, () => document.querySelector('.hud-tour'))));
        // framework: an activity with its own interface gets the screen; leaving gives it back
        await S(page, () => { const s = window.__demo; s.player.pos.x = -4.95; s.player.pos.z = 5.4; s.player.yaw = Math.PI; });
        await page.waitForFunction(() => window.__demo.near?.anchor.id === 'TABLE_fixture_SEAT_1', null, { timeout: 5000 });
        await S(page, () => window.__demo.interact());
        await page.waitForFunction(() => window.__demo.runner.active?.phase === 'active', null, { timeout: 15000 }); await sleep(300);
        const inAct = await S(page, () => ({ cls: document.body.classList.contains('eng-activity-ui'), tools: getComputedStyle(document.querySelector('.hud-tools')).display, card: !document.querySelector('.rs-card').hidden }));
        await page.keyboard.press('Escape'); await sleep(500);
        const out = await S(page, () => ({ cls: document.body.classList.contains('eng-activity-ui'), tools: getComputedStyle(document.querySelector('.hud-tools')).display, focus: document.activeElement?.id }));
        check('solo: under an activity with its own interface the world HUD steps aside, and returns after', inAct.cls && inAct.tools === 'none' && inAct.card && !out.cls && out.tools !== 'none' && out.focus === 'c', JSON.stringify({ inAct, out }));
        // loading screen component
        await S(page, async () => { const m = await import('./ui/loading.js'); window.__ld = m.createLoading({ title: 'Бат ♥ Сараа' }); window.__ld.set('Өрөө ачаалж байна… 3/12', 0.25); });
        await sleep(300); await shot(page, 'desktop-6-loading');
        await S(page, () => window.__ld.done()); await sleep(1200);
        check('solo: loading screen shows the couple and progress, then fades away', !(await S(page, () => document.querySelector('.eng-loading'))));
        await ctx.close();
    }
    if (!only || only === 'duo') {
        const ctx = await browser.newContext({ viewport: { width: 960, height: 600 } });
        const A = await open(ctx, 'net=local&role=him&host=1&room=44441234', 'host');
        const B = await open(ctx, 'net=local&role=her&room=44441234', 'guest');
        for (const P of [A, B]) await P.waitForFunction(() => window.__demo.online && /хамт байна/.test(document.querySelector('.hud-couple small').textContent), null, { timeout: 20000 });
        check('duo: both see the partner as connected', true);
        // invitation with buttons: decline, then accept
        await S(A, () => { const s = window.__demo; s.player.pos.x = 0; s.player.pos.z = 2; }); await S(B, () => { const s = window.__demo; s.player.pos.x = 0.8; s.player.pos.z = 2; }); await sleep(800);
        await S(A, () => window.__demo.toggleHold());
        await B.waitForSelector('.hud-invite button.eng-btn--primary', { timeout: 8000 });
        const inv = await S(B, () => document.querySelector('.hud-invite p').textContent);
        await shot(B, 'duo-1-invitation');
        await B.click('.hud-invite button:not(.eng-btn--primary)'); await sleep(800);
        const declined = await S(A, () => ({ ph: window.__demo.shared.phase, st: window.__demo.st.state }));
        check('duo: the invitation names who asks and what; "Татгалзах" declines it', /Бат урьж байна: гар хөтлөх/.test(inv) && declined.ph === 'IDLE' && declined.st !== 'HOLDING_HANDS', JSON.stringify({ inv, declined }));
        await S(A, () => window.__demo.toggleHold());
        await B.waitForSelector('.hud-invite button.eng-btn--primary', { timeout: 8000 }); await B.click('.hud-invite button.eng-btn--primary');
        for (const P of [A, B]) await P.waitForFunction(() => window.__demo.st.state === 'HOLDING_HANDS', null, { timeout: 8000 });
        check('duo: "Зөвшөөрөх" — both hold hands', true);
        // chat: text arrives as text, never as HTML
        await A.bringToFront(); await S(A, () => window.__demo.hud.send('<b>сайн уу</b> хайрт минь'));
        await B.waitForFunction(() => window.__demo.hud.log.length > 0, null, { timeout: 5000 }); await sleep(300);
        const got = await S(B, () => ({ log: window.__demo.hud.log, bubble: document.querySelector('.hud-bubble').innerHTML, b: !!document.querySelector('.hud-bubble b') }));
        check('duo: chat reaches the partner as plain text (no HTML), with a bubble', got.log[0]?.who === 'partner' && got.log[0].text === '<b>сайн уу</b> хайрт минь' && !got.b, JSON.stringify(got));
        await B.bringToFront(); await sleep(300); await shot(B, 'duo-2-chat-bubble');
        await ctx.close();
    }
    if (!only || only === 'mobile') {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
        const page = await open(ctx, 'touch=1', 'mobile');
        const [couple, tools, map, tc] = await Promise.all(['.hud-couple', '.hud-tools .eng-row', '.hud-map', '.tc-btns'].map(s => rect(page, s)));
        const btnH = await S(page, () => [...document.querySelectorAll('.hud-tools button')].map(b => Math.round(b.getBoundingClientRect().height)));
        check('mobile: names, tool buttons, minimap and touch buttons never overlap; buttons ≥ 44 px', !overlap(couple, tools) && !overlap(couple, map) && !overlap(tools, tc) && !overlap(map, tc) && btnH.every(h => h >= 44), JSON.stringify({ couple, tools, map, tc, btnH }));
        await shot(page, 'mobile-1-hud');
        await page.tap('button[aria-label="Чат ба хэллэг"]'); await sleep(300);
        await page.fill('.hud-chatrow input', 'Сайн уу хайрт'); await page.tap('.hud-chatrow button'); await sleep(400);
        const sh = await rect(page, '.hud-sheet');
        check('mobile: chat sheet fits the screen, sends, and closes with ✕', sh && sh.l >= 0 && sh.r <= 390 && (await S(page, () => window.__demo.hud.log[0]?.text)) === 'Сайн уу хайрт');
        await shot(page, 'mobile-2-chat');
        await page.tap('.hud-x'); await sleep(200);
        check('mobile: ✕ closed the sheet', !(await S(page, () => window.__demo.hud.sheetOpen)));
        await ctx.close();
    }
    await browser.close();
} catch (e) { failed = true; console.error('E2E ERROR', e); results.error = String(e.stack || e); } finally { server.kill(); }
results.consoleErrors = [...new Set(results.consoleErrors)];
check('no console errors', results.consoleErrors.length === 0, results.consoleErrors.slice(0, 5).join(' | '));
writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
const bad = results.checks.filter(c => !c.ok).length;
console.log(`\n${results.checks.length - bad}/${results.checks.length} checks passed; screenshots in docs/engine/hud/`);
process.exit(failed || bad ? 1 : 0);

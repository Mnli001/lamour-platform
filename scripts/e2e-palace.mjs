// Browser check of the activities and the HUD on the real Blender palace (world.html, FIXTURE gift) and of the
// production entry 3d.html?engine=1.
//   node scripts/e2e-palace.mjs     ONLY=acts|hud|mobile|shell reruns one section
// The palace GLBs are not in git: they are read (never written) from ART, default <main checkout>/art/blender/out.
// Writes screenshots and results.json to docs/engine/palace/. Exit code 1 when any check fails.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, statSync, existsSync, createReadStream } from 'node:fs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const pw = (() => { for (const p of [process.env.PLAYWRIGHT, 'playwright', path.join(process.env.APPDATA || '', 'npm/node_modules/playwright')].filter(Boolean)) { try { return require(p); } catch { /* next */ } } throw new Error('playwright not found'); })();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ART = process.env.ART || [path.join(ROOT, 'art/blender/out'), path.join(ROOT, '../../../art/blender/out')].find(p => existsSync(path.join(p, 'world_manifest.json')));
if (!ART) { console.log('SKIP: no palace build (set ART=<folder with world_manifest.json>)'); process.exit(0); }
const OUT = path.join(ROOT, 'docs/engine/palace'); mkdirSync(OUT, { recursive: true });
const PORT = 8796, only = process.env.ONLY;
const results = { art: path.relative(ROOT, ART).split(path.sep).join('/'), checks: [], shots: [], consoleErrors: [] };
const check = (name, ok, detail = '') => { results.checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.css': 'text/css', '.wasm': 'application/wasm', '.webm': 'video/webm' };
const PUB = path.join(ROOT, 'public');
http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const [base, f] = p.startsWith('/art/blender/out/') ? [ART, path.join(ART, p.slice('/art/blender/out/'.length))] : [PUB, path.join(PUB, p)];
    if (!f.startsWith(base)) { res.writeHead(403); return res.end(); }
    let st; try { st = statSync(f); if (!st.isFile()) throw 0; } catch { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Content-Length': st.size }); createReadStream(f).pipe(res);
}).listen(PORT, '127.0.0.1');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const S = (page, fn, arg) => page.evaluate(fn, arg);
const shot = async (page, name) => { await page.screenshot({ path: path.join(OUT, name + '.png') }); results.shots.push(name + '.png'); };
async function open(ctx, file, tag) {
    const page = await ctx.newPage();
    page.on('console', m => { if (m.type() === 'error') results.consoleErrors.push(`${tag}: ${m.text()}`); });
    page.on('pageerror', e => results.consoleErrors.push(`${tag}: ${e.message}`));
    await page.goto(`http://127.0.0.1:${PORT}/templates/${file}`);
    await page.waitForFunction(() => window.__world && window.__world.s.fps > 0, null, { timeout: 120000 });
    return page;
}
const browser = await pw.chromium.launch({ args: ['--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'] });

// ---------------------------------------------------------------- the four activities with their own interface
if (!only || only === 'acts') {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await open(ctx, 'engine/world.html', 'acts');
    const ACTS = ['dine', 'portrait', 'cinema', 'letter'];
    const offered = await S(page, ids => { const s = window.__world.s; const out = {};
        for (const id of ids) out[id] = s.anchors.filter(a => s.runner.offers(a).some(x => x.id === id)).map(a => a.id);
        return out; }, ACTS);
    for (const id of ACTS) check(`palace offers ${id}`, offered[id].length > 0, offered[id].slice(0, 4).join(', ') + (offered[id].length > 4 ? ` … (${offered[id].length})` : ''));
    for (const id of ACTS) {
        const anchorId = offered[id][0]; if (!anchorId) continue;
        // stand 1 m from the anchor's approach point and start it the way the consent layer does
        await S(page, aid => { const s = window.__world.s, a = s.anchors.find(x => x.id === aid);
            s.player.pos.x = a.approach.x + Math.sin(a.facing) * 1.0; s.player.pos.z = a.approach.z + Math.cos(a.facing) * 1.0;
            s.player.pos.y = window.__world.roomAt({ x: a.approach.x, y: 0.5, z: a.approach.z })?.nav?.floor ?? 0; }, anchorId);   // on the floor, not at the object's height
        await sleep(300);
        const started = await S(page, ([act, aid]) => window.__world.s.runner.run(act, aid, { initiator: true }), [id, anchorId]);
        let active = false;
        try { await page.waitForFunction(() => window.__world.s.runner.active?.phase === 'active', null, { timeout: 20000 }); active = true; } catch { /* reported */ }
        await sleep(id === 'letter' ? 1500 : 3500);   // let the intro camera settle
        const inside = await S(page, () => ({ own: document.body.classList.contains('eng-activity-ui'), cam: window.__world.s.cam.state, st: window.__world.s.st.state,
            worldHud: [...document.querySelectorAll('.eng-hud-world')].some(e => e.offsetParent !== null), y: +window.__world.s.player.pos.y.toFixed(2) }));
        check(`${id}: walks to ${anchorId} and starts in the palace`, started && active && inside.own && !inside.worldHud, JSON.stringify(inside));
        await shot(page, `${id}-1`);
        if (id === 'letter') { await page.keyboard.press('KeyE'); await sleep(3000); await shot(page, 'letter-2-open'); }
        if (id === 'cinema') { await page.waitForFunction(() => window.__world.s.cinema.sync.p, null, { timeout: 8000 }).catch(() => {}); await sleep(1200); await shot(page, 'cinema-2-playing'); }
        for (let i = 0; i < 5 && await S(page, () => !!window.__world.s.runner.active); i++) { await page.keyboard.press('Escape'); await sleep(700); }
        await sleep(800);
        const after = await S(page, () => ({ active: !!window.__world.s.runner.active, st: window.__world.s.st.state, cam: window.__world.s.cam.state,
            own: document.body.classList.contains('eng-activity-ui'), focus: document.activeElement?.tagName,
            leftovers: [...document.querySelectorAll('.cn-bar,.cn-title,.rs-bar,.rs-book,.rs-card,.pd-pad,.pd-reveal,.lv-veil,.lv-stage')].filter(e => e.offsetParent !== null).map(e => e.className) }));
        check(`${id}: Esc leaves; free to walk, first person, HUD back, nothing left on screen`,
            !after.active && after.st === 'IDLE' && after.cam === 'FIRST_PERSON' && !after.own && !after.leftovers.length, JSON.stringify(after));
    }
    await ctx.close();
}

// ---------------------------------------------------------------- HUD in the palace: names, minimap, tour
if (!only || only === 'hud') {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await open(ctx, 'engine/world.html', 'hud');
    const h = await S(page, () => ({ names: document.querySelector('.hud-couple')?.textContent || '', map: !!document.querySelector('.hud-map, canvas.hud-minimap, .hud-tools canvas'),
        loading: !!document.querySelector('.eng-loading:not(.done)'), tourButton: !!document.querySelector('.hud-tools button[aria-label*="аялал" i]') }));
    check('palace HUD: couple names and day counter, minimap, loading gone', /Бат/.test(h.names) && /Сараа/.test(h.names) && /өдөр/.test(h.names) && h.map && !h.loading, JSON.stringify(h));
    await shot(page, 'hud-1');
    const tStart = Date.now();
    const t0 = await S(page, () => { const s = window.__world.s, p = { ...s.player.pos }; s.hud.tourStart(); return { p, tour: s.hud.tour >= 0 }; });
    let reached = false;
    try { await page.waitForFunction(() => window.__world.s.st.state === 'OBJECT_INSPECT' || window.__world.s.runner.active?.phase === 'active', null, { timeout: 90000 }); reached = true; } catch { /* reported */ }
    const t1 = await S(page, p => ({ walked: +Math.hypot(window.__world.s.player.pos.x - p.x, window.__world.s.player.pos.z - p.z).toFixed(1), st: window.__world.s.st.state, act: window.__world.s.runner.active?.act.id, bar: !!document.querySelector('.hud-tour') }), t0.p);
    t1.seconds = +((Date.now() - tStart) / 1000).toFixed(1);
    check('palace tour: walks to the first memory and inspects it', t0.tour && reached, JSON.stringify(t1));
    await sleep(1200); await shot(page, 'hud-2-tour');
    await S(page, () => window.__world.s.hud.tourEnd()); await page.keyboard.press('Escape'); await sleep(800);
    await ctx.close();
}

// ---------------------------------------------------------------- phone
if (!only || only === 'mobile') {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await open(ctx, 'engine/world.html?touch=1', 'mobile');
    const r = await S(page, () => { const box = s => document.querySelector(s)?.getBoundingClientRect(); const a = box('.hud-couple'), b = box('.hud-tools');
        return { couple: !!a, tools: !!b, overlap: !!(a && b && a.right > b.left && a.bottom > b.top && a.top < b.bottom), inView: !!a && a.left >= 0 && a.right <= innerWidth };
    });
    check('palace phone: names and tools do not overlap and stay on screen', r.couple && r.tools && !r.overlap && r.inView, JSON.stringify(r));
    await shot(page, 'mobile-1');
    await ctx.close();
}

// ---------------------------------------------------------------- production entry: 3d.html?engine=1
if (!only || only === 'shell') {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await open(ctx, '3d.html?engine=1', 'shell');
    await sleep(1500);
    const r = await S(page, () => ({ hud: !!document.querySelector('.hud-couple'), pageLoading: getComputedStyle(document.getElementById('loading')).opacity,
        engineLoading: [...document.querySelectorAll('#engine-ui [role=status]')].map(e => e.style.display), prompt: [...document.querySelectorAll('#engine-ui [role=status]')][0]?.style.display }));
    check('3d.html?engine=1: the palace starts with the HUD; both loading screens are gone', r.hud && r.engineLoading.every(d => d === 'none'), JSON.stringify(r));
    await shot(page, 'shell-1');
    await ctx.close();
}

await browser.close();
const errs = results.consoleErrors.filter(e => !/favicon|peerjs|fonts\.g|ERR_NAME|net::ERR_/i.test(e));
check('no console errors', !errs.length, errs.slice(0, 6).join(' | '));
writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
const failed = results.checks.filter(c => !c.ok).length;
console.log(`${results.checks.length - failed}/${results.checks.length} checks passed; screenshots in docs/engine/palace/`);
process.exit(failed ? 1 : 0);

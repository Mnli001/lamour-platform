// L'AMOUR 3D V3 audit runner (plan §"Бүх Phase", §10.1). Shots, load timing and route performance with
// repeatable conditions. Needs scripts/v3-serve.mjs running (fixtures, no private media).
//   node audit-v3.mjs --phase P00 --set before --shots zones [--slug v3-full12] [--size 1440x900] [--mobile]
//   node audit-v3.mjs --phase P00 --set before --load   (3 cold + 3 warm loads, medians)
//   node audit-v3.mjs --phase P00 --set before --perf   (4 routes x 30 s walked with Guide.goPoint)
// Exit code 1 on any load error, stalled render, exception or failed shot; results never fake a value.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { verdict } from './audit-v3-status.mjs';
import { SETS } from './audit-v3-shots.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const PHASE = arg('phase', 'P00'), SET = arg('set', 'before'), SLUG = arg('slug', 'v3-full12');
const [W, H] = String(arg('size', '1440x900')).split('x').map(Number), MOBILE = !!arg('mobile', false);
const DPR = Number(arg('dpr', MOBILE ? 2 : 1));
if (!(DPR > 0 && DPR <= 4)) throw new Error('--dpr must be in (0, 4]');
const BASE = arg('base', process.env.V3_BASE || 'http://127.0.0.1:3310');
const ROLE = arg('role', 'him'), MODE = arg('mode', 'free');
const PERF_SEC = Number(arg('perf-sec', 30)), SETTLE_SEC = Number(arg('settle-sec', 10));
const RUN = arg('run', new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15));
const OUT = path.resolve(arg('out', path.join('audit_v3', PHASE, RUN, SET)));
const URL_ = `${BASE}/${arg('page', 'templates/3d.html')}?slug=${SLUG}${arg('qs', '') ? '&' + arg('qs') : ''}`;
fs.mkdirSync(OUT, { recursive: true });

const CHROME = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(p => p && fs.existsSync(p));
if (!CHROME) throw new Error('Chrome not found (set CHROME_PATH)');
const wait = ms => new Promise(r => setTimeout(r, ms));
const T = { url: URL_, phase: PHASE, set: SET, slug: SLUG, viewport: [W, H], dpr: DPR, mobile: MOBILE, role: ROLE, mode: MODE, chrome: CHROME,
  startedAt: new Date().toISOString(), loads: [], shots: [], perf: [], errors: [], exceptions: [], console: [], status: 'RUNNING' };

async function launch(userDir) {
  const port = 9300 + Math.floor(Math.random() * 500);
  const proc = spawn(CHROME, [`--remote-debugging-port=${port}`, `--user-data-dir=${userDir}`, '--no-first-run', '--no-default-browser-check',
    '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling', '--autoplay-policy=no-user-gesture-required',
    // A minimised/covered headed window flips document.hidden and stops rAF mid-measurement; headless keeps the real GPU via ANGLE.
    ...(process.env.V3_HEADED ? [] : ['--headless=new', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []), '--ignore-gpu-blocklist', '--enable-gpu-rasterization']), `--window-size=${W + 16},${H + 140}`, 'about:blank'], { stdio: 'ignore' });
  let wsUrl;
  for (let i = 0; i < 60 && !wsUrl; i++) {
    try { wsUrl = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {}
    if (!wsUrl) await wait(250);
  }
  if (!wsUrl) throw new Error('CDP not reachable');
  const ws = new WebSocket(wsUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0; const pend = new Map();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') T.exceptions.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 400));
    else if (m.method === 'Debugger.paused') T.paused = m.params.callFrames.slice(0, 14).map(f => `${f.functionName || '(anon)'}@${f.location.lineNumber + 1}`);
    else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) T.console.push(`[${m.params.type}] ` + m.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 300));
  };
  const cdp = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pend.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async expr => {
    const r = await cdp('Runtime.evaluate', { expression: `(async () => { const A = window.__AUDIT; ${expr} })()`, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text).slice(0, 300));
    return r.result.value;
  };
  await cdp('Page.enable'); await cdp('Runtime.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: MOBILE });
  // this Windows host reports prefers-reduced-motion: reduce by default; --motion pins it (no-preference | reduce)
  if (arg('motion', false)) await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: String(arg('motion')) }] });
  if (MOBILE) await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  return { proc, cdp, ev, close: () => { try { ws.close(); } catch {}
    // Windows: kill the whole tree, a bare kill() can leave the GPU process running and slow every later measurement
    if (process.platform === 'win32') spawnSync('taskkill', ['/T', '/F', '/PID', String(proc.pid)], { stdio: 'ignore' }); else proc.kill(); } };
}

async function load(b) {
  const t0 = Date.now();
  await b.cdp('Page.navigate', { url: URL_ });
  const limit = Number(process.env.AUDIT_READY_TIMEOUT_MS || 60000);
  while (Date.now() - t0 < limit) {
    let s = null; try { s = await b.ev(`const e = document.getElementById('err'); return { err: e && getComputedStyle(e).display !== 'none' ? e.textContent.trim().slice(0, 200) : '', out: !!document.getElementById('loading')?.classList.contains('out'), cv: !!document.querySelector('canvas')?.width, hook: !!A, btn: !document.getElementById('btn-enter')?.disabled };`); } catch {}
    if (s?.err) throw new Error('ERR_OVERLAY: ' + s.err);
    if (s?.out && s.cv && s.hook && s.btn) return Date.now() - t0;
    await wait(150);
  }
  throw new Error(`TIMEOUT ${limit}ms waiting for #loading.out + canvas + __AUDIT`);
}

async function enter(b) {
  await b.ev(`document.getElementById('role-${ROLE}')?.click(); document.getElementById('${MODE === 'story' ? 'btn-enter-tour' : 'btn-enter'}').click();`);
  await wait(1200);
  await b.ev(`if (A.IntroCine?.on) A.IntroCine.skip(); document.getElementById('gd-close')?.click(); if (A.V3Menu?.isOpen) A.V3Menu.close();`);
  await wait(900);
}

const frameOk = b => b.ev(`return await new Promise(r => { const t = setTimeout(() => r(false), 3000); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); r(true); })); });`);

async function shoot(b, s) {
  if (s.run) await b.ev(s.run);
  if (s.cam) await b.ev(`window.__CAM = { p: [${s.cam.slice(0, 3)}], l: [${s.cam.slice(3)}] }; A.camera.fov = ${s.fov || 55}; A.camera.updateProjectionMatrix();`);
  else {
    await b.ev(`window.__CAM = null;`);
    if (s.follow) { const [x, z, yaw, pitch, dist] = s.follow; await b.ev(`A.Guide.stop(); A.teleport(${x}, ${z}, ${yaw}); A.Cam.fp = false; A.Cam.mode = 'follow'; A.Cam.yaw = ${yaw}; A.Cam.pitch = ${pitch}; A.Cam.dist = A.Cam.distT = ${dist}; A.Cam.manualT = 0; A.Cam.snap = true; A.camera.fov = ${s.fov || 55}; A.camera.updateProjectionMatrix();`); }
  }
  await wait(s.wait ?? 700);
  if (!(await frameOk(b))) throw new Error('RENDER_STALLED before ' + s.name);
  const meta = await b.ev(`const c = A.camera, i = A.renderer.info.render, me = A.me?.root?.position; return { cam: c.position.toArray().map(v => +v.toFixed(2)), fov: +c.fov.toFixed(1), me: me ? [me.x, me.z].map(v => +v.toFixed(2)) : null, room: me ? A.roomAt(me.x, me.z) : null, calls: i.calls, tris: i.triangles, pr: A.renderer.getPixelRatio() };`);
  const { data } = await b.cdp('Page.captureScreenshot', { format: 'jpeg', quality: 86 });
  const buf = Buffer.from(data, 'base64'); fs.writeFileSync(path.join(OUT, s.name + '.jpg'), buf);
  T.shots.push({ name: s.name, spec: s.cam || s.follow || null, bytes: buf.length, ...meta });
  console.log(`  ✓ ${s.name}  calls=${meta.calls} tris=${meta.tris} cam=${meta.cam}`);
}

// Real frame-to-frame times from performance.now() in the page's own rAF; renderer.info sampled each second.
const PERF_ROUTES = [
  { name: 'forest-to-gate', from: [0, 52, Math.PI], to: [0, 24] },
  { name: 'hall-to-waltz', from: [0, 8.6, Math.PI], to: [0, -9] },
  { name: 'lake-to-park', from: [14, -22, -Math.PI / 2], to: [28, -46] },
  { name: 'finale-garden', from: [0, -12.8, Math.PI], to: [0, -24] },
];
async function perfRoute(b, r) {
  await b.ev(`window.__CAM = null; A.Guide.stop(); A.teleport(${r.from}); A.Cam.mode = 'follow'; A.Cam.snap = true;`);
  await wait(SETTLE_SEC * 1000); // settle (plan §10.1.3)
  return b.ev(`
    const dts = [], info = []; let last = performance.now(), on = true, legs = 0;
    const go = () => { A.Guide.goPoint(${r.to[0]}, ${r.to[1]}, 'audit'); legs++; };
    go();
    const tick = now => { if (!on) return; dts.push(now - last); last = now; requestAnimationFrame(tick); };
    requestAnimationFrame(n => { last = n; requestAnimationFrame(tick); });
    const iv = setInterval(() => { const i = A.renderer.info; info.push({ calls: i.render.calls, tris: i.render.triangles, tex: i.memory.textures, geo: i.memory.geometries });
      if (!A.Guide.auto) { A.teleport(${r.from}); A.Cam.snap = true; go(); } }, 1000);
    await new Promise(res => setTimeout(res, ${PERF_SEC * 1000})); on = false; clearInterval(iv); A.Guide.stop();
    if (dts.length < 10) throw new Error('RENDER_STALLED: only ' + dts.length + ' frames in perf window, visibility=' + document.visibilityState);
    const s = dts.slice(1).sort((a, b) => a - b), q = p => +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(1);
    const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
    return { frames: s.length, fpsMedian: +(1000 / q(0.5)).toFixed(1), p50: q(0.5), p95: q(0.95), worst: +s[s.length - 1].toFixed(1),
      calls: med(info.map(x => x.calls)), tris: med(info.map(x => x.tris)), textures: info.at(-1).tex, geometries: info.at(-1).geo,
      pixelRatio: A.renderer.getPixelRatio(), quality: A.QUALITY, legs };`);
}

// Phase 3: play the opening without skipping. One frame + state record every ~0.45 s, first rAF frames after the click,
// optional skip at an intro time, a long wait at the hand-hold choice, double clicks, mute, and a replay from the menu.
const ST = `const I = A.IntroCine, $ = id => document.getElementById(id), c = $('intro-center');
  return { on: !!I.on, t: +(I.time || 0).toFixed(2), scene: I._sceneIdx, joined: !!I.joined, next: !$('ic-next').hidden,
    veil: +getComputedStyle($('veil')).opacity, fog: A.scene.fog ? +A.scene.fog.density.toFixed(4) : null, door: +(A.dyn.mainGateOpen || 0).toFixed(3),
    me: A.me.root.position.toArray().map(v => +v.toFixed(2)), pa: A.partner.root.position.toArray().map(v => +v.toFixed(2)),
    cam: A.camera.position.toArray().map(v => +v.toFixed(2)), mode: A.Cam.mode, center: c && c.classList.contains('show') ? $('ic-c-main').textContent : '',
    title: $('ic-title').textContent, cardHidden: $('intro-cine').classList.contains('hidden'), cine: document.body.classList.contains('cine'),
    playing: document.body.classList.contains('playing'), snd: !!A.Audio.enabled, lamps: (A.dyn.approachLamps || []).filter(L => L.sp.visible).length,
    tour: !!A.Tour?.on, guide: !!A.Guide?.tgt, hold: !!A.IntroCine.joined, calm: !!A.IntroCine.calm, fxr: document.body.classList.contains('fx-reduced'), room: document.getElementById('loc-pill-txt')?.textContent, pillShown: !!document.getElementById('loc-pill')?.offsetParent, mz: A.me ? +A.me.root.position.z.toFixed(1) : null };`;
async function introPlay(b, dir, opt) {
  fs.mkdirSync(dir, { recursive: true });
  const log = []; let i = 0, nextClicked = false, choiceAt = null, skipped = false; const t0 = Date.now();
  while (Date.now() - t0 < 140000) {
    const st = await b.ev(ST); st.wall = Date.now() - t0; log.push(st);
    const { data } = await b.cdp('Page.captureScreenshot', { format: 'jpeg', quality: 62 });
    fs.writeFileSync(path.join(dir, `f${String(i++).padStart(3, '0')}-t${st.t.toFixed(1)}.jpg`), Buffer.from(data, 'base64'));
    if (!st.on) break;
    if (opt.skipAt !== null && !skipped && st.t >= opt.skipAt) {
      await b.ev(`document.getElementById('ic-skip').click(); ${opt.double ? "document.getElementById('ic-skip').click();" : ''}`); skipped = true; continue;
    }
    if (st.next && !nextClicked) {
      choiceAt ??= Date.now();
      if (Date.now() - choiceAt >= opt.waitChoice * 1000) { await b.ev(`document.getElementById('ic-next').click(); ${opt.double ? "document.getElementById('ic-next').click();" : ''}`); nextClicked = true; }
    }
    await wait(200);
  }
  await wait(2500);
  const end = await b.ev(ST);
  return { log, end, choiceWaitMs: choiceAt ? log.find(l => l.joined)?.wall - (choiceAt - t0) : null };
}
async function introRun(b) {
  const opt = { waitChoice: +arg('intro-wait', 15), skipAt: arg('intro-skip-at', null) === null ? null : +arg('intro-skip-at'), double: !!arg('double', false) };
  const pre = await b.ev(`return { titleCamZ: +A.camera.position.z.toFixed(2), titleCam: A.camera.position.toArray().map(v => +v.toFixed(2)), mode: A.Cam.mode };`);
  const { data } = await b.cdp('Page.captureScreenshot', { format: 'jpeg', quality: 70 });
  fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, 'title.jpg'), Buffer.from(data, 'base64'));
  // count sounds and gate starts so double clicks can be checked
  await b.ev(`window.__N = { door: 0, next: 0, chime: 0 }; const P = A.Phase10; if (P?.sfx) { const o = P.sfx.door; P.sfx.door = function () { __N.door++; return o.apply(this, arguments); }; }
    const I = A.IntroCine, on = I.next; I.next = function () { __N.next++; return on.apply(this, arguments); };
    const ch = A.Audio.chime; A.Audio.chime = function () { __N.chime++; return ch.apply(this, arguments); };`);
  await b.ev(`window.__IF = []; const t0 = performance.now(), $ = id => document.getElementById(id);
    const f = () => { __IF.push({ ms: Math.round(performance.now() - t0), veil: +getComputedStyle($('veil')).opacity, title: +getComputedStyle($('title')).opacity, center: +getComputedStyle($('intro-center')).opacity, cam: A.Cam.mode, camZ: +A.camera.position.z.toFixed(2) }); if (__IF.length < 140) requestAnimationFrame(f); };
    $('role-${ROLE}')?.click(); $('${MODE === 'story' ? 'btn-enter-tour' : 'btn-enter'}').click(); requestAnimationFrame(f);`);
  if (arg('mute', false)) await b.ev(`document.getElementById('btn-sound').click();`);
  const run = await introPlay(b, path.join(OUT, 'intro'), opt);
  const first = await b.ev(`return __IF;`), counts = await b.ev(`return { ...__N };`);
  const out = { opt, pre, first, counts, ...run };
  if (arg('replay', false)) {
    await b.ev(`document.getElementById('set-replay-intro').click();`); await wait(300);
    out.replay = await introPlay(b, path.join(OUT, 'intro-replay'), { ...opt, skipAt: null });
  }
  return out;
}

let code = 0, b = null;
try {
  if (arg('load', false)) {
    for (const kind of ['cold', 'warm']) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v3-load-'));
      for (let i = 0; i < 3; i++) {
        if (kind === 'cold' && b) { b.close(); await wait(600); }
        if (kind === 'cold' || !b) { b = await launch(kind === 'cold' ? fs.mkdtempSync(path.join(os.tmpdir(), 'v3-cold-')) : dir); if (kind === 'warm') { const ms = await load(b); T.loads.push({ kind: 'warm-prime', ms }); console.log(`  warm prime (not counted): ${ms} ms`); } }
        const ms = await load(b); T.loads.push({ kind, ms }); console.log(`  ${kind} load ${i + 1}: ${ms} ms`);
      }
      b.close(); b = null; await wait(600);
    }
    const med = k => T.loads.filter(l => l.kind === k).map(l => l.ms).sort((a, c) => a - c)[1];
    T.loadMedian = { cold: med('cold'), warm: med('warm') };
  } else {
    b = await launch(fs.mkdtempSync(path.join(os.tmpdir(), 'v3-audit-')));
    T.loads.push({ kind: 'single', ms: await load(b) });
    if (arg('intro', false)) { T.intro = await introRun(b); fs.writeFileSync(path.join(OUT, 'intro.json'), JSON.stringify(T.intro, null, 1)); const e = T.intro.end; console.log(`  intro: ${T.intro.log.length} frames, end on=${e.on} mode=${e.mode} playing=${e.playing} veil=${e.veil} fog=${e.fog} counts=${JSON.stringify(T.intro.counts)}`); }
    else if (!arg('raw', false)) await enter(b); // --raw: a --script taps the entry buttons itself
    if (arg('perf', false)) {
      T.gpu = await b.ev(`const gl = A.renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown';`);
      for (const r of PERF_ROUTES) { const m = await perfRoute(b, r); T.perf.push({ route: r.name, ...m }); console.log(`  ${r.name}: ${JSON.stringify(m)}`); }
    }
    if (arg('dump', false)) {
      // Phase 0 registry: places, interactions, obstacles, lights (duplicates), frame slots + a walk map image
      const R = await b.ev(`
        const G = A.Guide; if (!G.grid) G.buildGrid();
        const { x0, z0, s, nx, nz } = G.G, cv = document.createElement('canvas'), k = 4; cv.width = nx * k; cv.height = nz * k;
        const g = cv.getContext('2d'), rooms = {}, pal = ['#d8b875','#741d39','#3d6fa8','#5a9a6b','#a86b3d','#8a5ab0','#3da8a0','#b0a03d','#c4607a','#607ac4','#7ac460','#c4a060','#60c4c4','#a0a0a0'];
        g.fillStyle = '#152139'; g.fillRect(0, 0, cv.width, cv.height);
        for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
          const x = x0 + (i + .5) * s, z = z0 + (j + .5) * s; if (!A.walkable(x, z)) continue;
          const r = A.roomAt(x, z) || '?'; if (!(r in rooms)) rooms[r] = pal[Object.keys(rooms).length % pal.length];
          g.globalAlpha = G.grid[j * nx + i] ? 0.85 : 0.35; g.fillStyle = rooms[r]; g.fillRect(i * k, j * k, k, k);
        }
        g.globalAlpha = 1; const P = (x, z) => [(x - x0) / s * k, (z - z0) / s * k];
        g.font = '12px sans-serif'; g.fillStyle = '#fff';
        A.INTER.forEach(it => { const [px, pz] = P(it.x, it.z); g.strokeStyle = '#fff'; g.beginPath(); g.arc(px, pz, it.r / s * k, 0, 6.283); g.stroke(); });
        Object.entries(A.W_PLACES).forEach(([key, p]) => { const [px, pz] = P(p[0], p[1]); g.fillStyle = '#F4E7D2'; g.fillRect(px - 3, pz - 3, 6, 6); g.fillText(key, px + 5, pz + 4); });
        const lights = []; A.scene.traverse(o => { if (o.isLight) { const w = o.getWorldPosition(new o.position.constructor()); lights.push({ type: o.type, name: o.name || '', pos: w.toArray().map(v => +v.toFixed(2)), intensity: +o.intensity.toFixed(2), dist: o.distance ?? null, visible: o.visible, shadow: !!o.castShadow }); } });
        const dupLights = []; for (let i = 0; i < lights.length; i++) for (let j = i + 1; j < lights.length; j++) { const a = lights[i], c = lights[j]; if (a.type === c.type && Math.hypot(a.pos[0]-c.pos[0], a.pos[1]-c.pos[1], a.pos[2]-c.pos[2]) < 0.5) dupLights.push([i, j]); }
        let meshes = 0, instanced = 0; A.scene.traverse(o => { if (o.isInstancedMesh) instanced++; else if (o.isMesh) meshes++; });
        return { map: cv.toDataURL('image/png').split(',')[1], legend: rooms, grid: G.G,
          places: A.W_PLACES, rooms: A.ROOM_NAMES, rest: { table: A.REST.table.toArray(), door: A.REST.door.toArray(), x0: A.REST.x0, x1: A.REST.x1, z0: A.REST.z0, z1: A.REST.z1 },
          inter: A.INTER.map(it => ({ kind: it.kind, idx: it.idx ?? null, x: +it.x.toFixed(2), z: +it.z.toFixed(2), r: it.r, room: A.roomAt(it.x, it.z), walkable: A.walkable(it.x, it.z) })),
          obstacles: A.obstacles.map(o => ({ ...o, room: A.roomAt(o.x, o.z) })),
          frames: A.FRAMES.map((f, i) => ({ i, pos: f.slot.pos.toArray().map(v => +v.toFixed(2)), ry: +f.slot.ry.toFixed(3), room: f.slot.room })),
          gateDoors: (A.dyn.mainGateDoors || []).map(d => d.position.toArray()), lights, dupLights, meshes, instanced };`);
      fs.writeFileSync(path.join(OUT, 'walk-map.png'), Buffer.from(R.map, 'base64')); delete R.map;
      fs.writeFileSync(path.join(OUT, 'registry.json'), JSON.stringify(R, null, 1));
      console.log(`  registry: ${R.inter.length} interactions, ${R.obstacles.length} obstacles, ${R.lights.length} lights (${R.dupLights.length} duplicate pairs), ${R.frames.length} frames, ${R.meshes} meshes + ${R.instanced} instanced`);
    }
    if (arg('replay-probe', false)) {
      // replay the opening from the settings menu after a skipped one; if the page stops answering, pause it and keep the JS stack
      await b.ev(`document.getElementById('set-replay-intro').click();`); T.replay = [];
      for (let k = 0; k < 40; k++) {
        const r = await Promise.race([b.ev(`return { t: +A.IntroCine.time.toFixed(2), on: A.IntroCine.on, guide: !!A.Guide.tgt };`), wait(6000).then(() => null)]);
        if (!r) { await b.cdp('Debugger.enable'); await b.cdp('Debugger.pause'); await wait(2000); T.replay.push('HUNG'); console.log('  replay HUNG, stack:', JSON.stringify(T.paused)); break; }
        T.replay.push(r); if (!r.on) break; await wait(1000);
      }
      console.log('  replay', JSON.stringify(T.replay.slice(-4)));
    }
    if (arg('eval', false)) { T.eval = await b.ev(String(arg('eval'))); console.log('  eval', JSON.stringify(T.eval)); }
    if (arg('fix02', false)) {
      const fx = T.fix02 = {};
      // F01: the largest test photo (frame 3 = 4096x2048 in v3-full12) must reach the reel as real pixels
      await wait(4000); // background media queue
      fx.F01 = await b.ev(`
        const i = 3, m = A.media[i]; if (!m || !m.tex?.image) return { status: 'FAIL', why: 'media 3 not decoded' };
        A.startTour(0); A.Tour.reel = [i]; A.Tour.age = 0; A.Tour.slide = -1; A.updateReel();
        const el = document.querySelector('#memory-reel canvas, #memory-reel img'), src = m.tex.image;
        if (!el) return { status: 'FAIL', why: 'no reel element' };
        const pick = s => { const c = document.createElement('canvas'); c.width = 64; c.height = 32; const g = c.getContext('2d'); g.drawImage(s, 0, 0, 64, 32); return g.getImageData(0, 0, 64, 32).data; };
        if (el.tagName === 'IMG' && !el.complete) await new Promise(r => { el.onload = el.onerror = r; });
        const a = pick(src), c = pick(el); let maxDiff = 0, nonEmpty = 0;
        for (const [x, y] of [[8, 8], [32, 16], [56, 24], [16, 28], [48, 4]]) { const o = (y * 64 + x) * 4; for (let k = 0; k < 4; k++) maxDiff = Math.max(maxDiff, Math.abs(a[o + k] - c[o + k])); if (c[o + 3] > 0 && c[o] + c[o + 1] + c[o + 2] > 0) nonEmpty++; }
        const out = { srcW: src.width, srcH: src.height, reelTag: el.tagName, reelW: el.width, reelH: el.height, maxDiff, nonEmptySamples: nonEmpty };
        A.stopTour(true); out.status = maxDiff <= 8 && nonEmpty === 5 ? 'PASS' : 'FAIL'; return out;`);
      console.log('  F01', JSON.stringify(fx.F01));
      // F03: master gain 0 / 0.0001 / 0.72 survives pause->resume, pause->next chapter, pause->exit
      fx.F03 = await b.ev(`
        if (!A.Audio.ctx) { try { A.Audio.init?.(); } catch (e) {} }
        if (!A.Audio.ctx || !A.Audio.master) return { status: 'BLOCKED', why: 'no AudioContext (needs user gesture)' };
        A.Audio.enabled = true; const rows = [], sleep = ms => new Promise(r => setTimeout(r, ms));
        for (const g of [0, 0.0001, 0.72]) for (const path of ['resume', 'next', 'exit']) {
          A.startTour(0); await sleep(300); A.Audio.master.gain.cancelScheduledValues(0); A.Audio.master.gain.value = g; await sleep(50);
          A.toggleTourPause(); await sleep(500);
          if (path === 'resume') A.toggleTourPause(); else if (path === 'next') A.tourRun(Math.min(1, A.Tour.steps.length - 1)); else A.stopTour(true);
          await sleep(1500); const v = A.Audio.master.gain.value; rows.push({ g, path, after: +v.toFixed(5), ok: Math.abs(v - g) <= Math.max(0.002, g * 0.02) });
          if (A.Tour.on) A.stopTour(true); await sleep(200);
        }
        return { status: rows.every(r => r.ok) ? 'PASS' : 'FAIL', rows };`);
      console.log('  F03', JSON.stringify(fx.F03));
    }
    if (arg('fix02v', false)) {
      // F02 (run with --slug v3-mixed): story paused while a frame video is (re)loading must not start or advance it
      (T.fix02 ||= {}).F02 = await b.ev(`
        const sleep = ms => new Promise(r => setTimeout(r, ms)), vids = A.media.flatMap((m, i) => m?.type === 'video' && m.el ? [i] : []);
        if (!vids.length) return { status: 'BLOCKED', why: 'no decoded frame video in fixture' };
        const i = vids[0], v = A.media[i].el, s = A.FRAMES[i].slot.pos;
        A.startTour(0); await sleep(300); A.toggleTourPause(); await sleep(200);
        v.load(); const t0 = v.currentTime;                          // pause lands while loading
        A.teleport(s.x, s.z + 2.2, 0); A.Cam.snap = true;            // walk right up to the frame
        v.dispatchEvent(new Event('loadeddata')); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus'));
        await sleep(3500);
        const during = { paused: v.paused, t0: +t0.toFixed(3), t1: +v.currentTime.toFixed(3), readyState: v.readyState };
        A.toggleTourPause(); await sleep(2500);
        const after = { paused: v.paused, t: +v.currentTime.toFixed(3) }; A.stopTour(true);
        return { status: during.paused && Math.abs(during.t1 - during.t0) < 0.05 ? 'PASS' : 'FAIL', frame: i, vids, during, afterResume: after };`);
      console.log('  F02', JSON.stringify(T.fix02.F02));
    }
    if (arg('script', false)) {
      // First-date scenario scripts: real taps on visible buttons (CDP mouse/touch at the element centre), timed shots, page probes.
      // The module's default export gets this context and returns { status: 'PASS'|'FAIL'|'BLOCKED', ... }.
      const mod = await import(pathToFileURL(path.resolve(String(arg('script')))).href);
      const ctx = { ev: b.ev, cdp: b.cdp, wait, OUT, MOBILE, W, H, arg,
        shot: async name => {
          if (!(await frameOk(b))) throw new Error('RENDER_STALLED before ' + name);
          const { data } = await b.cdp('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
          const buf = Buffer.from(data, 'base64'); fs.writeFileSync(path.join(OUT, name + '.jpg'), buf);
          T.shots.push({ name, bytes: buf.length, script: true }); return buf.length;
        },
        tap: async (sel, opt = {}) => {
          // wait (up to 3 s) until the button is laid out and is the element under its own centre
          let r = null;
          for (let t0 = Date.now(); ; await wait(100)) {
            r = await b.ev(`const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const q = e.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2, h = document.elementFromPoint(x, y);
            return { x, y, w: +q.width.toFixed(1), h: +q.height.toFixed(1), hit: h ? (h.id || String(h.className).slice(0, 40) || h.tagName) : null, ok: !!h && (h === e || e.contains(h)), shown: q.width > 0 && q.height > 0 && getComputedStyle(e).visibility !== 'hidden' };`);
            if ((r && r.ok) || opt.force || Date.now() - t0 > (opt.waitMs ?? 3000)) break;
          }
          if (!r) throw new Error('tap: no element ' + sel);
          if (!r.ok && !opt.force) throw new Error(`tap: ${sel} is covered by ${r.hit} at ${Math.round(r.x)},${Math.round(r.y)}`);
          if (MOBILE) {
            await b.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y }] });
            await wait(60); await b.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          } else {
            for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await b.cdp('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 });
          }
          return r;
        } };
      T.script = await mod.default(ctx);
      fs.writeFileSync(path.join(OUT, 'script.json'), JSON.stringify(T.script, null, 1));
      console.log('  script', JSON.stringify(T.script).slice(0, 600));
    }
    const setName = arg('shots', '');
    if (setName) for (const s of SETS[setName]()) {
      try { await shoot(b, s); } catch (e) { T.errors.push(`${s.name}: ${e.message}`); console.error(`  ✗ ${s.name}: ${e.message}`); if (/STALLED/.test(e.message)) throw e; }
    }
  }
} catch (e) { T.errors.push(e.message); console.error('FATAL', e.message); }
finally { if (b) b.close(); }
{ // V3.1 F1: every requested check must prove PASS; FAIL/BLOCKED/missing results are never an overall PASS
  const setName = arg('shots', ''), v = verdict(T, { fix02: !!arg('fix02', false), fix02v: !!arg('fix02v', false), perf: !!arg('perf', false), load: !!arg('load', false), script: !!arg('script', false), shots: setName, expectedShots: setName && SETS[setName] ? SETS[setName]().length : 0 });
  T.status = v.status; T.reasons = v.reasons; code = Math.max(code, v.code);
  if (v.reasons.length) console.log('  reasons: ' + v.reasons.join('; '));
}
T.finishedAt = new Date().toISOString();
fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(T, null, 2));
console.log(`${T.status}: ${T.shots.length} shots, ${T.errors.length} errors, ${T.exceptions.length} exceptions, ${T.console.length} console msgs -> ${OUT}`);
process.exit(code);

// Profiles /templates/3d.html (or any URL) in headless Chromium through Playwright + CDP.
// Measurement is injected with addInitScript only; the template file is never touched.
// usage: node scripts/profile-3d.mjs <url> <label> [cpuRate=1] [mobile=0]  -> prints one JSON line
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
// Playwright is not a project dependency: use the local one if present, else the global install.
const req = createRequire(import.meta.url);
let pw; try { pw = req('playwright'); } catch { pw = req(execSync('npm root -g').toString().trim() + '/playwright'); }
const { chromium } = pw;

const [url, label = 'run', rateArg = '1', mobileArg = '0'] = process.argv.slice(2);
const rate = +rateArg, mobile = mobileArg === '1';
if (!url) { console.error('usage: profile-3d.mjs <url> <label> [cpuRate] [mobile]'); process.exit(2); }

// Runs inside the page before any template script.
const INJECT = () => {
  const P = (window.__perf = { marks: [], frames: [], gl: { compile: 0, link: 0, linkMs: 0, compileMs: 0, tex: 0, texMs: 0, texBytes: 0, bufBytes: 0, bufMs: 0 }, draws: 0, tris: 0, perFrame: [] });
  const now = () => performance.now();
  const mark = (n) => P.marks.push([n, Math.round(now())]);
  mark('inject');
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') P.fcp = e.startTime; }).observe({ type: 'paint', buffered: true }); } catch (e) {}
  new MutationObserver(() => {
    const s = document.getElementById('load-status'); if (s && s.textContent !== P._last) { P._last = s.textContent; mark('status:' + (document.getElementById('load-bar')?.style.width || '')); }
    const l = document.getElementById('loading'); if (l && l.classList.contains('out') && !P.out) { P.out = 1; mark('loading-out'); }
  }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  const wrap = (proto, name, fn) => { const o = proto[name]; if (o) proto[name] = function (...a) { return fn.call(this, o, a); }; };
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext].filter(Boolean)) {
    const p = C.prototype;
    wrap(p, 'compileShader', function (o, a) { const t = now(); const r = o.apply(this, a); P.gl.compile++; P.gl.compileMs += now() - t; return r; });
    // getProgramParameter(LINK_STATUS) is where the driver actually blocks; time link + first status query
    wrap(p, 'linkProgram', function (o, a) { const t = now(); const r = o.apply(this, a); P.gl.link++; P.gl.linkMs += now() - t; return r; });
    for (const n of ['getProgramInfoLog', 'getShaderInfoLog', 'getShaderParameter']) wrap(p, n, function (o, a) { const t = now(); const r = o.apply(this, a); P.gl.linkMs += now() - t; return r; });
    wrap(p, 'getProgramParameter', function (o, a) { const t = now(); const r = o.apply(this, a); P.gl.linkMs += now() - t; return r; });
    wrap(p, 'texImage2D', function (o, a) { const t = now(); const r = o.apply(this, a); P.gl.tex++; P.gl.texMs += now() - t; const s = a[a.length - 1]; const w = a.length >= 9 ? a[3] : (s && (s.width || s.videoWidth)) || 0, h = a.length >= 9 ? a[4] : (s && (s.height || s.videoHeight)) || 0; P.gl.texBytes += w * h * 4; return r; });
    wrap(p, 'texStorage2D', function (o, a) { P.gl.texBytes += a[3] * a[4] * 4 * (a[1] > 1 ? 1.33 : 1); return o.apply(this, a); });
    wrap(p, 'texSubImage2D', function (o, a) { const t = now(); const r = o.apply(this, a); P.gl.tex++; P.gl.texMs += now() - t; return r; });
    wrap(p, 'bufferData', function (o, a) { const t = now(); const r = o.apply(this, a); P.gl.bufMs += now() - t; const d = a[1]; P.gl.bufBytes += typeof d === 'number' ? d : (d && d.byteLength) || 0; return r; });
    const tri = (mode, n) => (mode === 4 ? n / 3 : mode === 5 || mode === 6 ? Math.max(0, n - 2) : 0);
    wrap(p, 'drawElements', function (o, a) { P.draws++; P.tris += tri(a[0], a[1]); return o.apply(this, a); });
    wrap(p, 'drawArrays', function (o, a) { P.draws++; P.tris += tri(a[0], a[2]); return o.apply(this, a); });
    wrap(p, 'drawElementsInstanced', function (o, a) { P.draws++; P.tris += tri(a[0], a[1]) * a[4]; return o.apply(this, a); });
    wrap(p, 'drawArraysInstanced', function (o, a) { P.draws++; P.tris += tri(a[0], a[2]) * a[3]; return o.apply(this, a); });
  }
  const raf = window.requestAnimationFrame.bind(window);
  const tick = (t) => { P.frames.push(t); P.perFrame.push([P.draws, Math.round(P.tris)]); P.draws = 0; P.tris = 0; raf(tick); };
  raf(tick);
  const gc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, ...r) { const c = gc.call(this, t, ...r); if (/webgl/.test(t) && c && !P.glInfo) { const e = c.getExtension('WEBGL_debug_renderer_info'); P.glInfo = e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : c.getParameter(c.RENDERER); mark('webgl-context'); } else if (t === '2d') P.canvas2d = (P.canvas2d || 0) + 1; return c; };
};

const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
const ctx = await browser.newContext(mobile
  ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true }
  : { viewport: { width: 1366, height: 768 } });
await ctx.addInitScript(INJECT);
// Profile another branch's template without checking it out: SWAP_HTML / SWAP_THREE are local files whose bodies
// replace /templates/3d.html and /assets/three.r170.lamour.js. Status and headers (CSP, cache) still come from the server.
const { readFileSync } = await import('node:fs');
for (const [glob, file, type] of [['**/templates/3d.html', process.env.SWAP_HTML, 'text/html; charset=utf-8'], ['**/assets/three.r170.lamour.js', process.env.SWAP_THREE, 'application/javascript']]) {
  if (!file) continue;
  const body = readFileSync(file);
  await ctx.route(glob, async (route) => {
    const res = await route.fetch().catch(() => null);
    const headers = res && res.ok() ? res.headers() : { 'content-type': type, 'cache-control': 'public, max-age=0' };
    delete headers['content-length']; delete headers['content-encoding']; headers['content-type'] = type;
    await route.fulfill({ status: 200, headers, body });
  });
}
// BLOCK=regex aborts matching requests (attribution experiments, e.g. BLOCK=peerjs)
if (process.env.BLOCK) await ctx.route(new RegExp(process.env.BLOCK), (r) => r.abort());
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
await cdp.send('Performance.enable');
if (rate > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate });
const reqs = new Map();
cdp.on('Network.requestWillBeSent', (e) => reqs.set(e.requestId, { url: e.request.url, start: e.timestamp }));
cdp.on('Network.responseReceived', (e) => { const r = reqs.get(e.requestId); if (r) r.ttfb = e.timestamp; });
cdp.on('Network.loadingFinished', (e) => { const r = reqs.get(e.requestId); if (r) { r.end = e.timestamp; r.bytes = e.encodedDataLength; } });
const trace = [];
cdp.on('Tracing.dataCollected', (e) => trace.push(...e.value));
await cdp.send('Tracing.start', { categories: 'devtools.timeline,v8,v8.execute,disabled-by-default-v8.compile,blink', transferMode: 'ReportEvents' });
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start');

const t0 = Date.now();
await page.goto(url, { waitUntil: 'load', timeout: 180000 });
await page.waitForFunction(() => window.__perf && window.__perf.out, null, { timeout: 180000, polling: 200 });
const tInteractive = Date.now() - t0;
const { profile } = await cdp.send('Profiler.stop');
const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
await cdp.send('Tracing.end'); await done;
const metricsLoad = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
// steady state: 10 s of frames, idle camera on the title screen
const f0 = await page.evaluate(() => window.__perf.frames.length);
await page.waitForTimeout(10000);
const perf = await page.evaluate(() => window.__perf);
const metrics = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
await browser.close();

// --- reduce ---
const fr = perf.frames.slice(f0), dts = fr.slice(1).map((t, i) => t - fr[i]).sort((a, b) => a - b);
const pf = perf.perFrame.slice(f0 + 1).filter(([d]) => d > 0);
const median = (a) => a.length ? a[a.length >> 1] : 0;
const nav = [...reqs.values()].filter((r) => r.end).sort((a, b) => a.start - b.start);
const base = nav[0]?.start || 0;
const waterfall = nav.map((r) => ({ url: r.url.replace(/^https?:\/\/[^/]+/, '').slice(0, 70), startMs: Math.round((r.start - base) * 1000), ttfbMs: Math.round(((r.ttfb || r.end) - r.start) * 1000), totalMs: Math.round((r.end - r.start) * 1000), kB: Math.round((r.bytes || 0) / 1024) }));
const sum = (pred) => Math.round(trace.filter((e) => e.ph === 'X' && pred(e)).reduce((a, e) => a + (e.dur || 0), 0) / 1000);
const parseCompile = {
  parseHTMLms: sum((e) => e.name === 'ParseHTML'),
  v8CompileMs: sum((e) => e.name === 'v8.compile' || e.name === 'V8.CompileCode'),
  v8ParseFnMs: sum((e) => e.name === 'V8.ParseFunction' || e.name === 'v8.parseOnBackground'),
  evaluateScriptMs: sum((e) => e.name === 'EvaluateScript'),
  compileScriptMs: sum((e) => e.name === 'v8.compileModule' || e.name === 'CompileScript' || e.name === 'v8.produceCache'),
  gcMs: sum((e) => /GC|MinorGC|MajorGC/.test(e.name)),
  evalByUrl: Object.fromEntries(Object.entries(trace.filter((e) => e.ph === 'X' && e.name === 'EvaluateScript').reduce((m, e) => { const u = (e.args?.data?.url || 'inline').split('/').pop(); m[u] = (m[u] || 0) + e.dur / 1000; return m; }, {})).map(([k, v]) => [k, Math.round(v)])),
  longTasks: trace.filter((e) => e.ph === 'X' && e.name === 'RunTask' && e.dur > 50000).length,
  longestTaskMs: Math.round(Math.max(0, ...trace.filter((e) => e.ph === 'X' && e.name === 'RunTask').map((e) => e.dur)) / 1000),
};
// self time per function from the CPU profile
const self = new Map(), dt = (profile.endTime - profile.startTime) / 1000 / Math.max(1, profile.samples.length);
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const counts = new Map(); for (const s of profile.samples) counts.set(s, (counts.get(s) || 0) + 1);
for (const [id, c] of counts) { const n = byId.get(id), cf = n.callFrame; const k = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop().split('?')[0]}:${cf.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + c * dt); }
const topSelf = [...self].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => [k, Math.round(v)]);
const marks = perf.marks;
const gap = (a, b) => { const x = marks.find((m) => m[0].startsWith(a)), y = marks.find((m) => m[0].startsWith(b)); return x && y ? y[1] - x[1] : null; };
const loadDts = perf.frames.map((t, i) => i ? t - perf.frames[i - 1] : 0);
const iMax = loadDts.indexOf(Math.max(...loadDts));
const out = {
  longestLoadFrame: { ms: Math.round(loadDts[iMax]), endsAt: Math.round(perf.frames[iMax]) }, fcpMs: Math.round(perf.fcp || 0),
  label, rate, mobile, url, gpu: perf.glInfo, tInteractiveMs: tInteractive,
  marks, phases: { procedural14to28: gap('status:14', 'status:28'), rotunda28to42: gap('status:28', 'status:42'), wings42to55: gap('status:42', 'status:55'), conservatory55to66: gap('status:55', 'status:66'), frames66to76: gap('status:66', 'status:76'), avatars76to84: gap('status:76', 'status:84'), media84to94: gap('status:84', 'status:94'), compile94to100: gap('status:94', 'status:100'), firstStatusToOut: gap('status:', 'loading-out') },
  gl: Object.fromEntries(Object.entries(perf.gl).map(([k, v]) => [k, Math.round(v)])), canvas2d: perf.canvas2d,
  waterfall, parseCompile, topSelf,
  heapMB: { atInteractive: +(metricsLoad.JSHeapUsedSize / 1048576).toFixed(1), after10s: +(metrics.JSHeapUsedSize / 1048576).toFixed(1) },
  gpuMemEstMB: +((perf.gl.texBytes + perf.gl.bufBytes) / 1048576).toFixed(1),
  steady: { frames: fr.length, fps: +(fr.length / 10).toFixed(1), p50FrameMs: +median(dts).toFixed(1), p95FrameMs: +(dts[Math.floor(dts.length * 0.95)] || 0).toFixed(1), drawCalls: median(pf.map((x) => x[0]).sort((a, b) => a - b)), triangles: median(pf.map((x) => x[1]).sort((a, b) => a - b)) },
};
console.log(JSON.stringify(out));

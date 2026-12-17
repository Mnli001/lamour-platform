import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

let URL = process.argv[2] || 'http://localhost:3000/templates/3d.html';
let autoServer = null;

async function ensureLocalServer() {
  if (process.argv[2]) return;
  try {
    const r = await fetch(URL, { method: 'HEAD' });
    if (r.ok) return;
  } catch {}
  const pubDir = path.resolve('public');
  const mime = {
    '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
    '.wav': 'audio/wav', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.woff': 'font/woff',
  };
  autoServer = http.createServer((req, res) => {
    const reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
    const fp = path.join(pubDir, reqPath === '/' ? 'templates/3d.html' : reqPath);
    if (!fp.startsWith(pubDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
      res.writeHead(404); res.end('Not found'); return;
    }
    const ext = path.extname(fp).toLowerCase();
    res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise((resolve) => autoServer.listen(0, '127.0.0.1', resolve));
  const { port } = autoServer.address();
  URL = `http://127.0.0.1:${port}/templates/3d.html`;
  console.log(`Auto-started local static server at ${URL}`);
}
await ensureLocalServer();

const OUT = path.resolve(process.env.AUDIT_OUT_DIR || 'audit_fix02/after');
fs.mkdirSync(OUT, { recursive: true });

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ];
  const pwDir = path.join(os.homedir(), 'Library/Caches/ms-playwright');
  if (fs.existsSync(pwDir)) {
    for (const d of fs.readdirSync(pwDir)) {
      if (!d.startsWith('chromium-')) continue;
      for (const sub of [
        'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
        'chrome-mac/Chromium.app/Contents/MacOS/Chromium',
      ]) candidates.push(path.join(pwDir, d, sub));
    }
  }
  const found = candidates.find((p) => p && fs.existsSync(p));
  if (!found) throw new Error('Chrome эсвэл Chromium олдсонгүй.');
  return found;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9300 + Math.floor(Math.random() * 400);
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lamour-fixes-audit-'));
const chrome = spawn(findChrome(), [
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${userDir}`,
  '--no-first-run',
  // Windows stops requestAnimationFrame for covered windows; screenshots would then repeat a stale frame.
  '--disable-features=CalculateNativeWinOcclusion',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  '--disable-background-timer-throttling',
  // headless keeps document.visible while the user works in other windows; ANGLE keeps the real GPU
  ...(process.env.V3_HEADED ? [] : ['--headless=new', '--use-angle=d3d11', '--ignore-gpu-blocklist']),
  '--no-default-browser-check',
  '--window-size=1440,900',
  '--autoplay-policy=no-user-gesture-required',
  'about:blank',
], { stdio: 'ignore' });

const report = {
  url: URL,
  startedAt: new Date().toISOString(),
  loadMs: 0,
  romBarHiddenOnHandkiss: null,
  pauseCheck: null,
  shots: [],
  consoleErrors: [],
  exceptions: [],
};

let ws;
try {
  let wsUrl = null;
  for (let i = 0; i < 45; i++) {
    try {
      const list = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json());
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
    await wait(250);
  }
  if (!wsUrl) throw new Error('Chrome CDP холбогдсонгүй.');

  ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });

  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(msg.error.message));
      else res(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const txt = msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'Exception';
      report.exceptions.push(txt);
      console.error('  [EXC]', txt.slice(0, 140));
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
      const txt = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
      report.consoleErrors.push(txt);
      console.error('  [ERR]', txt.slice(0, 140));
    }
  });

  const cdp = (method, params = {}) => new Promise((res, rej) => {
    const id = ++seq;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });

  const ev = async (expr) => {
    const r = await cdp('Runtime.evaluate', { expression: `(() => { ${expr} })()`, returnByValue: true, awaitPromise: true });
    return r?.result?.value;
  };

  const shot = async (name, delay = 550) => {
    await wait(delay);
    if (!(await ev('return new Promise(r => { const t = setTimeout(() => r(false), 3000); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); r(true); })); });'))) throw new Error('RENDER_STALLED: requestAnimationFrame did not advance before screenshot');
    const { data } = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 86 });
    fs.writeFileSync(path.join(OUT, name), Buffer.from(data, 'base64'));
    report.shots.push(name);
    console.log(`[${String(report.shots.length).padStart(2, '0')}/08] ✓ ${name}`);
  };

  const waitReady = async (t0 = Date.now()) => {
    const timeoutMs = Number(process.env.AUDIT_READY_TIMEOUT_MS || 20000);
    while (Date.now() - t0 < timeoutMs) {
      const state = await ev(`
        const err = document.getElementById('err');
        const errVis = err && getComputedStyle(err).display !== 'none' && err.textContent.trim().length > 0;
        const ld = document.getElementById('loading');
        const loaded = !!ld && ld.classList.contains('out');
        const btn = document.getElementById('btn-story') || document.getElementById('btn-enter');
        const btnReady = !btn || !btn.disabled;
        const cv = document.querySelector('canvas');
        const cvReady = !!(cv && cv.width > 0 && cv.height > 0);
        return { errVis, errText: errVis ? err.textContent.trim().slice(0, 200) : '', loaded, btnReady, cvReady, hook: !!window.__AUDIT };
      `);
      if (state?.errVis) {
        report.loadMs = null;
        report.loadError = 'ERR_OVERLAY: ' + state.errText;
        throw new Error(report.loadError);
      }
      if (state?.loaded && state?.btnReady && state?.cvReady && state?.hook) {
        return Date.now() - t0;
      }
      await wait(200);
    }
    report.loadMs = null;
    report.loadError = 'TIMEOUT waiting for #loading.out + canvas + __AUDIT';
    throw new Error(report.loadError);
  };

  const cleanState = async () => {
    await ev(`
      const A = window.__AUDIT; if (!A) return;
      if (A.IntroCine?.on) A.IntroCine.skip();
      if (A.Tour?.on) A.stopTour(true);
      if (A.Dance?.on) A.stopDance(true);
      if (A.Skill?.on) A.stopSkill(true);
      if (A.RomSys?.on) A.RomSys.stop(false);
      if (A.Phase6FX?.ride) A.Phase6FX.stopRide();
      if (A.Dine?.active) A.Dine.leave(true);
      if (A.Insp?.on) A.closeInspect();
      if (A.Letter?.on) A.closeLetter();
      if (A.Selfie?.on) A.Selfie.close();
      if (A.Photo?.on) A.endPhoto();
      if (A.PianoSys?.isOpen) A.PianoSys.close();
      if (A.CoupleQuiz?.on) A.CoupleQuiz.stop(false);
      if (A.EmoteSys?.open) A.EmoteSys.close();
      if (A.V3Menu?.isOpen) A.V3Menu.close();
      if (A.WorldMap?.open) A.WorldMap.close();
      if (A.Phase8?.closeModal) A.Phase8.closeModal();
      if (A.Phase8?.closeAlbum) A.Phase8.closeAlbum();
      document.getElementById('journey')?.close?.();
      document.getElementById('set-modal')?.classList.add('hidden');
    `);
  };

  await cdp('Page.enable');
  await cdp('Runtime.enable');

  console.log('\n=== FIXES-ONLY VERIFICATION (8 SHOTS, 1440x900) ===');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  const navT0 = Date.now();
  await cdp('Page.navigate', { url: URL });
  report.loadMs = await waitReady(navT0);
  console.log(`Loaded in ${report.loadMs}ms`);

  // Enter the world by clicking the title screen button, then skip intro immediately
  await ev(`(document.getElementById('btn-enter') || document.getElementById('btn-story'))?.click();`);
  await wait(800);
  await cleanState();
  await wait(300);

  // 1. 27-rom-05-handkiss.jpg: Start forehead first, then stop -> kneel to verify stale #rom-bar is hidden
  await ev(`
    const A = window.__AUDIT;
    A.teleport(0, 6.8, 0);
    A.RomSys.start('forehead', { cx: 0, cz: 6.8, yaw: 0, actor: 'him' }, false);
  `);
  await wait(450);
  await ev(`
    const A = window.__AUDIT;
    if (A.RomSys?.on) A.RomSys.stop(false);
    A.beginSkill('kneel', 0, 6.8, 0, false);
  `);
  await shot('27-rom-05-handkiss.jpg', 900);
  report.romBarHiddenOnHandkiss = await ev(`return document.getElementById('rom-bar')?.classList.contains('hidden') ?? null;`);

  // 2. 31-rom-09-piggyback.jpg: Verify HER.skirt.mesh / rider.skirt.mesh fix (0 exceptions!)
  await cleanState();
  await ev(`window.__AUDIT.teleport(0, 6.8, 0);`);
  await wait(150);
  await ev(`window.__AUDIT.RomSys.start('piggyback', { cx: 0, cz: 6.8, yaw: 0, actor: 'him' }, false);`);
  await shot('31-rom-09-piggyback.jpg', 1500);

  // 3. 35-rom-13-umbrella.jpg: Verify umbrella grip position & rotation
  await cleanState();
  await ev(`window.__AUDIT.teleport(0, 6.8, 0);`);
  await wait(150);
  await ev(`window.__AUDIT.RomSys.start('umbrella', { cx: 0, cz: 6.8, yaw: 0, actor: 'him' }, false);`);
  await shot('35-rom-13-umbrella.jpg', 1500);

  // 4. 36-rom-14-gift.jpg: Verify gift box pose before Selfie.open()
  await cleanState();
  await ev(`window.__AUDIT.teleport(0, 6.8, 0);`);
  await wait(150);
  await ev(`window.__AUDIT.RomSys.start('gift', { cx: 0, cz: 6.8, yaw: 0, actor: 'him' }, false);`);
  await shot('36-rom-14-gift.jpg', 1500);

  // 5. 37-rom-15-photo.jpg: NO manual cleanState() — prove Selfie.open() stops RomSys (hides gift) & wider solo framing
  await ev(`window.__AUDIT.Selfie.open();`);
  await shot('37-rom-15-photo.jpg', 750);

  // 6. 47-story-ch4-embrace.jpg: Verify no floating red gift box
  await cleanState();
  await ev(`
    const A = window.__AUDIT;
    A.startTour(0);
    const i = A.Tour.steps.findIndex(s => s.stage === 'embrace');
    if (i >= 0) A.tourRun(i);
  `);
  await shot('47-story-ch4-embrace.jpg', 950);

  // 7. 48-story-ch5-waltz.jpg: Verify no floating red gift box & straight knees
  await ev(`
    const A = window.__AUDIT;
    const i = A.Tour.steps.findIndex(s => s.stage === 'waltz');
    if (i >= 0) A.tourRun(i);
  `);
  await shot('48-story-ch5-waltz.jpg', 950);

  // 8. 49-story-ch5-paused.jpg: Verify Tour.age stays frozen
  await ev(`window.__AUDIT.toggleTourPause();`);
  const ageBefore = await ev(`return window.__AUDIT.Tour.age;`);
  await shot('49-story-ch5-paused.jpg', 1800);
  const ageAfter = await ev(`return window.__AUDIT.Tour.age;`);
  report.pauseCheck = { ageBefore, ageAfter, frozen: Math.abs(ageAfter - ageBefore) < 0.001 };
  await ev(`window.__AUDIT.toggleTourPause();`);

  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`\nDONE! ${report.shots.length} screenshots saved to ${OUT}`);
  console.log(`Errors: ${report.consoleErrors.length}, Exceptions: ${report.exceptions.length}`);
  console.log(`rom-bar hidden on handkiss: ${report.romBarHiddenOnHandkiss}`);
  console.log(`Pause frozen: ${report.pauseCheck?.frozen}`);
} catch (e) {
  report.failed = true;
  report.error = String(e?.message || e);
  report.finishedAt = new Date().toISOString();
  try { fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2)); } catch {}
  console.error('AUDIT FAILED:', report.error);
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch {}
  try { chrome.kill('SIGTERM'); } catch {}
  try { autoServer?.close(); } catch {}
  try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
}

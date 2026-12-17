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

const OUT = path.resolve(process.env.AUDIT_OUT_DIR || 'audit_locations_4side_drone');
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
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lamour-4side-drone-'));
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

const LOCATIONS = [
  { slug: '01-castle-exterior', x: 0, z: 38.0, sideDist: 10.5, sidePitch: 0.16, droneDist: 28, dronePitch: 0.92 },
  { slug: '02-lantern-street',  x: 0, z: 48.0, sideDist: 8.5,  sidePitch: 0.16, droneDist: 22, dronePitch: 0.95 },
  { slug: '03-grand-palace',    x: 0, z: 2.0,  sideDist: 7.5,  sidePitch: 0.14, droneDist: 11, dronePitch: 0.85 },
  { slug: '04-gallery-east',    x: 18, z: 0.0, sideDist: 6.5,  sidePitch: 0.12, droneDist: 10, dronePitch: 0.82 },
  { slug: '05-gallery-west',    x: -18, z: 0.0, sideDist: 6.5, sidePitch: 0.12, droneDist: 10, dronePitch: 0.82 },
  { slug: '06-restaurant',      x: 0, z: 21.0, sideDist: 6.5,  sidePitch: 0.12, droneDist: 10, dronePitch: 0.82 },
  { slug: '07-rose-garden',     x: -22, z: -22, sideDist: 8.5, sidePitch: 0.18, droneDist: 20, dronePitch: 0.95 },
  { slug: '08-gazebo',          x: -25, z: -45, sideDist: 8.0, sidePitch: 0.18, droneDist: 18, dronePitch: 0.92 },
  { slug: '09-ice-lake',        x: 24, z: -22, sideDist: 10.0, sidePitch: 0.18, droneDist: 26, dronePitch: 0.95 },
  { slug: '10-sled-hill',       x: 46, z: -14, sideDist: 10.0, sidePitch: 0.18, droneDist: 26, dronePitch: 0.92 },
  { slug: '11-market-ferris',   x: 24, z: -44, sideDist: 10.0, sidePitch: 0.18, droneDist: 26, dronePitch: 0.92 },
  { slug: '12-observatory',     x: 0, z: -21,  sideDist: 9.0,  sidePitch: 0.18, droneDist: 22, dronePitch: 0.95 },
];

const SIDES = [
  { key: 'front', yaw: 0 },
  { key: 'right', yaw: Math.PI / 2 },
  { key: 'back',  yaw: Math.PI },
  { key: 'left',  yaw: -Math.PI / 2 },
];

const report = {
  url: URL,
  startedAt: new Date().toISOString(),
  loadMs: 0,
  totalExpected: 1 + LOCATIONS.length * 5,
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

  const shot = async (name, delay = 420) => {
    await wait(delay);
    if (!(await ev('return new Promise(r => { const t = setTimeout(() => r(false), 3000); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); r(true); })); });'))) throw new Error('RENDER_STALLED: requestAnimationFrame did not advance before screenshot');
    const { data } = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 84 });
    fs.writeFileSync(path.join(OUT, name), Buffer.from(data, 'base64'));
    report.shots.push(name);
    console.log(`[${String(report.shots.length).padStart(2, '0')}/${report.totalExpected}] ✓ ${name}`);
  };

  const waitReady = async (t0 = Date.now()) => {
    const timeoutMs = Number(process.env.AUDIT_READY_TIMEOUT_MS || 25000);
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

  const setView = async (x, z, yaw, pitch, dist) => {
    await ev(`
      const A = window.__AUDIT; if (!A) return;
      A.teleport(${x}, ${z}, ${yaw});
      A.Cam.fp = false;
      A.Cam.mode = 'follow';
      A.Cam.yaw = ${yaw};
      A.Cam.pitch = ${pitch};
      A.Cam.dist = ${dist};
      A.Cam.distT = ${dist};
      A.Cam.manualT = 0;
      A.Cam.snap = true;
    `);
  };

  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  console.log('\n=== 4-SIDE + DRONE AUDIT (61 SHOTS, 1440x900) ===');
  const navT0 = Date.now();
  await cdp('Page.navigate', { url: URL });
  report.loadMs = await waitReady(navT0);
  console.log(`Loaded in ${report.loadMs}ms`);

  // Enter world & skip intro
  await ev(`(document.getElementById('btn-enter') || document.getElementById('btn-story'))?.click();`);
  await wait(800);
  await ev(`const A = window.__AUDIT; if (A?.IntroCine?.on) A.IntroCine.skip(); if (A?.Tour?.on) A.stopTour(true);`);
  await wait(300);

  // Full-world high drone overview
  await setView(0, 0, 0.35, 1.08, 62);
  await shot('00-world-drone-overview.jpg', 650);

  // 12 locations x (4 sides + 1 drone)
  for (const loc of LOCATIONS) {
    for (let i = 0; i < SIDES.length; i++) {
      const s = SIDES[i];
      await setView(loc.x, loc.z, s.yaw, loc.sidePitch, loc.sideDist);
      await shot(`${loc.slug}-0${i + 1}-${s.key}.jpg`, 420);
    }
    await setView(loc.x, loc.z, 0.55, loc.dronePitch, loc.droneDist);
    await shot(`${loc.slug}-05-drone.jpg`, 520);
  }

  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`\nDONE! ${report.shots.length} screenshots saved to ${OUT}`);
  console.log(`Errors: ${report.consoleErrors.length}, Exceptions: ${report.exceptions.length}`);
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

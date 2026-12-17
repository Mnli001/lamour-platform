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

const runId = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const OUT = path.resolve(process.env.AUDIT_OUT_DIR || path.join('audit_v3', 'P00', runId));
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
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lamour-v3-diag-'));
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

const telemetry = {
  url: URL,
  outDir: OUT,
  startedAt: new Date().toISOString(),
  loadMs: null,
  loadError: null,
  consoleErrors: [],
  exceptions: [],
  shots: [],
  measurements: {},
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
      telemetry.exceptions.push(txt);
      console.error('  [EXC]', txt.slice(0, 140));
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
      const txt = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
      telemetry.consoleErrors.push(txt);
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

  const sampleCamAndAvatars = async () => ev(`
    const A = window.__AUDIT; if (!A) return null;
    const round = n => Math.round(n * 1000) / 1000;
    const p3 = o => o ? [round(o.x), round(o.y), round(o.z)] : null;
    const c = A.camera;
    const res = {
      camPos: c ? p3(c.position) : null,
      camFov: c ? round(c.fov) : null,
      mePos: A.me?.root ? p3(A.me.root.position) : null,
      partnerPos: A.partner?.root ? p3(A.partner.root.position) : null,
      partnerVis: A.partner?.root ? !!A.partner.root.visible : null,
      romOn: !!A.RomSys?.on,
      romId: A.RomSys?.id || null,
      giftVis: !!(A.RomSys?.props?.gift?.visible),
      umbVis: !!(A.RomSys?.props?.umb?.visible),
    };
    return res;
  `);

  const shot = async (name, delay = 450, extraMeasure = null) => {
    await wait(delay);
    if (!(await ev('return new Promise(r => { const t = setTimeout(() => r(false), 3000); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); r(true); })); });'))) throw new Error('RENDER_STALLED: requestAnimationFrame did not advance before screenshot');
    const { data } = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 86 });
    fs.writeFileSync(path.join(OUT, name), Buffer.from(data, 'base64'));
    const meta = await sampleCamAndAvatars();
    telemetry.shots.push({ file: name, ...meta, ...(extraMeasure || {}) });
    console.log(`[${String(telemetry.shots.length).padStart(2, '0')}] ✓ ${name}`);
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
        telemetry.loadMs = null;
        telemetry.loadError = 'ERR_OVERLAY: ' + state.errText;
        throw new Error(telemetry.loadError);
      }
      if (state?.loaded && state?.btnReady && state?.cvReady && state?.hook) {
        return Date.now() - t0;
      }
      await wait(200);
    }
    telemetry.loadMs = null;
    telemetry.loadError = 'TIMEOUT waiting for #loading.out + canvas + __AUDIT';
    throw new Error(telemetry.loadError);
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
      if (A.V3Menu?.isOpen) A.V3Menu.close();
      if (A.WorldMap?.open) A.WorldMap.close();
    `);
  };

  const setView = async (x, z, yaw, pitch, dist, fov = null) => {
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
      if (${fov !== null}) { A.camera.fov = ${fov}; A.camera.updateProjectionMatrix(); }
    `);
  };

  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  console.log('\n=== V3 DIAGNOSTIC + TELEMETRY AUDIT (1440x900) ===');
  const navT0 = Date.now();
  await cdp('Page.navigate', { url: URL });
  telemetry.loadMs = await waitReady(navT0);
  console.log(`Loaded in ${telemetry.loadMs}ms`);

  // Enter world & skip intro
  await ev(`(document.getElementById('btn-enter') || document.getElementById('btn-story'))?.click();`);
  await wait(800);
  await cleanState();
  await wait(300);

  // 1. World overview + key exterior/route/axis views
  await setView(0, 0, 0.35, 1.08, 62, 55);
  await shot('00-world-drone.jpg', 600);

  await setView(0, 39, 0, 0.16, 11, 52);
  await shot('01-castle-front-wide.jpg', 450);

  await setView(0, 27.6, 0, 0.08, 4.2, 36);
  await shot('02-castle-gate-closeup.jpg', 450);

  await setView(0, 24.8, Math.PI, 0.12, 3.2, 50);
  await shot('03-south-to-rotunda-axis.jpg', 450);

  await setView(0, 48.0, 0, 0.14, 7.5, 52);
  await shot('04-lantern-street-eye.jpg', 450);

  // 2. Key interiors & outdoor zones (eye-level + drone)
  await setView(0, 2.0, Math.PI, 0.14, 7.5, 52);
  await shot('05-rotunda-eye.jpg', 450);

  await setView(0, 2.0, 0.55, 0.85, 11, 55);
  await shot('06-rotunda-drone.jpg', 450);

  await setView(18, 0, -Math.PI / 2, 0.12, 6.2, 52);
  await shot('07-gallery-east-eye.jpg', 450);

  await setView(-18, 0, Math.PI / 2, 0.12, 6.2, 52);
  await shot('08-gallery-west-eye.jpg', 450);

  await setView(0, 19.0, 0.55, 0.24, 4.2, 42);
  await shot('09-restaurant-table-closeup.jpg', 450);

  await setView(-22, -22, 0.55, 0.95, 20, 55);
  await shot('10-rose-garden-drone.jpg', 450);

  await setView(-25, -45, 0.55, 0.92, 18, 55);
  await shot('11-gazebo-drone.jpg', 450);

  await setView(24, -22, 0.85, 0.18, 9.5, 52);
  await shot('12-ice-lake-to-castle.jpg', 450);

  await setView(24, -44, 0.55, 0.92, 26, 55);
  await shot('13-market-ferris-drone.jpg', 450);

  await setView(0, -21, 0.55, 0.95, 22, 55);
  await shot('14-observatory-drone.jpg', 450);

  await setView(46, -14, 0.55, 0.92, 26, 55);
  await shot('15-sled-hill-drone.jpg', 450);

  // 3. F05 Umbrella: orthogonal front & side close-ups + exact 3D wrist↔grip distance
  await cleanState();
  await ev(`window.__AUDIT.teleport(0, 6.8, 0); window.__AUDIT.RomSys.start('umbrella', { cx: 0, cz: 6.8, yaw: 0, actor: 'him' }, false);`);
  await wait(1200);
  const umbDist = await ev(`
    const A = window.__AUDIT;
    const wr = A.HIM?.arms?.R?.wr;
    const umb = A.RomSys?.props?.umb;
    if (!wr || !umb) return null;
    wr.updateWorldMatrix(true, false);
    umb.updateMatrixWorld(true);
    const wp = wr.getWorldPosition(A.camera.position.clone().set(0,0,0));
    const up = umb.getWorldPosition(A.camera.position.clone().set(0,0,0));
    const dist = Math.hypot(wp.x - up.x, wp.y - up.y, wp.z - up.z);
    return {
      wrist: [+wp.x.toFixed(3), +wp.y.toFixed(3), +wp.z.toFixed(3)],
      umbPos: [+up.x.toFixed(3), +up.y.toFixed(3), +up.z.toFixed(3)],
      wristToGripDist: +dist.toFixed(4),
      gripLocalY: umb.userData?.gripLocalY ?? null,
    };
  `);
  telemetry.measurements.f05Umbrella = umbDist;

  await ev(`const A = window.__AUDIT; A.Cam.fp=false; A.Cam.mode='follow'; A.Cam.yaw=0; A.Cam.pitch=0.08; A.Cam.dist=1.8; A.Cam.distT=1.8; A.Cam.snap=true; A.camera.fov=36; A.camera.updateProjectionMatrix();`);
  await shot('16-f05-umbrella-front-close.jpg', 450, { umbDist });

  await ev(`const A = window.__AUDIT; A.Cam.yaw=Math.PI/2; A.Cam.pitch=0.06; A.Cam.dist=1.8; A.Cam.distT=1.8; A.Cam.snap=true;`);
  await shot('17-f05-umbrella-side-close.jpg', 450, { umbDist });

  await ev(`const A = window.__AUDIT; A.Cam.yaw=0.45; A.Cam.pitch=0.14; A.Cam.dist=3.6; A.Cam.distT=3.6; A.Cam.snap=true; A.camera.fov=50; A.camera.updateProjectionMatrix();`);
  await shot('18-f05-umbrella-wide.jpg', 450);

  // 4. F06 Gift -> Solo Selfie -> Couple Selfie (no manual cleanState between gift & selfie!)
  await cleanState();
  await ev(`window.__AUDIT.teleport(0, 6.8, 0); window.__AUDIT.RomSys.start('gift', { cx: 0, cz: 6.8, yaw: 0, actor: 'him' }, false);`);
  await shot('19-f06-gift-pose.jpg', 1200);

  await ev(`window.__AUDIT.Selfie.open();`);
  await shot('20-f06-solo-selfie.jpg', 650);
  telemetry.measurements.f06SoloSelfie = await ev(`
    const A = window.__AUDIT;
    return {
      partnerRootVis: !!A.partner?.root?.visible,
      partnerHeadVis: !!A.partner?.head?.visible,
      romOn: !!A.RomSys?.on,
      giftVis: !!(A.RomSys?.props?.gift?.visible),
    };
  `);

  await ev(`window.__AUDIT.Selfie.setMode('couple');`);
  await shot('21-f06-couple-selfie.jpg', 650);
  await ev(`window.__AUDIT.Selfie.close();`);

  // 5. F07 Waltz Paused Badge & UI Ellipsis / 44px hit target telemetry (1440x900 and 568x320)
  await cleanState();
  await ev(`const A = window.__AUDIT; A.startTour(0); const i = A.Tour.steps.findIndex(s => s.stage === 'waltz'); if (i >= 0) A.tourRun(i);`);
  await wait(850);
  await ev(`window.__AUDIT.toggleTourPause();`);
  const pauseUiCheck = async () => ev(`
    const hud = document.getElementById('tour-hud');
    const lbl = document.getElementById('tour-lbl');
    const badge = document.getElementById('tour-paused-badge');
    const btn = document.getElementById('btn-tour-pause');
    const br = btn?.getBoundingClientRect();
    const bdg = badge?.getBoundingClientRect();
    return {
      badgeHidden: badge ? badge.hidden : null,
      badgeText: badge?.textContent || '',
      badgeWidth: bdg ? Math.round(bdg.width) : 0,
      ariaLabel: btn?.getAttribute('aria-label') || null,
      ariaPressed: btn?.getAttribute('aria-pressed') || null,
      btnSize: br ? [Math.round(br.width), Math.round(br.height)] : null,
      hudOverflow: hud ? hud.scrollWidth > hud.clientWidth + 1 : null,
      lblTruncated: lbl ? lbl.scrollWidth > lbl.clientWidth + 1 : null,
    };
  `);
  telemetry.measurements.f07Desktop = await pauseUiCheck();
  await shot('22-f07-waltz-paused-desktop.jpg', 550, telemetry.measurements.f07Desktop);

  await cdp('Emulation.setDeviceMetricsOverride', { width: 568, height: 320, deviceScaleFactor: 2, mobile: true });
  await wait(450);
  telemetry.measurements.f07SmallMobile = await pauseUiCheck();
  await shot('23-f07-waltz-paused-mobile.jpg', 500, telemetry.measurements.f07SmallMobile);

  // Restore desktop for ground/foot macro shots
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await cleanState();
  await setView(0, 27.7, Math.PI / 2, -0.02, 2.2, 34);
  await shot('24-feet-ground-steps.jpg', 450);

  await setView(0, 5.0, Math.PI / 2, -0.02, 2.2, 34);
  await shot('25-feet-ground-rotunda.jpg', 450);

  telemetry.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(telemetry, null, 2));
  console.log(`\nDONE! ${telemetry.shots.length} diagnostic screenshots + telemetry.json saved to ${OUT}`);
  console.log(`Errors: ${telemetry.consoleErrors.length}, Exceptions: ${telemetry.exceptions.length}`);
  console.log('F05 umbrella wrist↔grip:', JSON.stringify(telemetry.measurements.f05Umbrella));
  console.log('F06 solo selfie:', JSON.stringify(telemetry.measurements.f06SoloSelfie));
  console.log('F07 desktop:', JSON.stringify(telemetry.measurements.f07Desktop));
  console.log('F07 568x320:', JSON.stringify(telemetry.measurements.f07SmallMobile));
} catch (e) {
  telemetry.failed = true;
  telemetry.error = String(e?.message || e);
  telemetry.finishedAt = new Date().toISOString();
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(telemetry, null, 2)); } catch {}
  console.error('AUDIT FAILED:', telemetry.error);
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch {}
  try { chrome.kill('SIGTERM'); } catch {}
  try { autoServer?.close(); } catch {}
  try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
}

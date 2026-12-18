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
const OUT = path.resolve(process.env.AUDIT_OUT_DIR || 'audit_v2_full');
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
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lamour-v2-audit-'));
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
  fpsDesktop: 0,
  fpsMobile: 0,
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
    const { data } = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 84 });
    fs.writeFileSync(path.join(OUT, name), Buffer.from(data, 'base64'));
    report.shots.push(name);
    console.log(`[${String(report.shots.length).padStart(2, '0')}] ✓ ${name}`);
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

  // ==================== PART 1: DESKTOP (1440 x 900) ====================
  console.log('\n=== DESKTOP 1440x900 ===');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  const navT0 = Date.now();
  await cdp('Page.navigate', { url: URL });
  report.loadMs = await waitReady(navT0);
  console.log(`Loaded in ${report.loadMs}ms`);

  // 1. Title & Opening 5 Scenes
  await shot('01-title.jpg', 700);
  await ev(`document.getElementById('btn-story')?.click() || document.getElementById('btn-enter')?.click();`);
  await shot('02-opening-s1-dark.jpg', 1200);

  await ev(`const ic = window.__AUDIT.IntroCine; if (ic && ic.on) { ic.time = 7.5; ic.advance(0.05); }`);
  await shot('03-opening-s2-snow.jpg', 700);

  await ev(`const ic = window.__AUDIT.IntroCine; if (ic && ic.on) { ic.time = 16.5; ic.advance(0.05); }`);
  await shot('04-opening-s3-approach.jpg', 700);

  await ev(`const ic = window.__AUDIT.IntroCine; if (ic && ic.on) { ic.time = 22.0; ic.advance(0.05); }`);
  await shot('05-opening-s3-prompt.jpg', 700);

  await ev(`window.__AUDIT.IntroCine?.next(); const ic = window.__AUDIT.IntroCine; if (ic && ic.on) { ic.time = 27.5; ic.advance(0.05); }`);
  await shot('06-opening-s4-castle.jpg', 900);

  await ev(`const ic = window.__AUDIT.IntroCine; if (ic && ic.on) { ic.time = 37.0; ic.advance(0.05); }`);
  await shot('07-opening-s5-walkin.jpg', 700);

  await cleanState();
  await ev(`window.__AUDIT.teleport(0, 5.5, Math.PI);`);
  await shot('08-freeroam-hud.jpg', 700);

  // Measure Desktop FPS
  await wait(2400);
  report.fpsDesktop = await ev(`return window.__AUDIT?.Phase12Opt?.getFps?.() || 0;`);
  console.log(`Desktop FPS: ${report.fpsDesktop}`);

  // 2. All 11 Locations
  const locations = [
    ['09-loc-castle-exterior.jpg', 0, 38.0, 0],
    ['10-loc-lantern-street.jpg', 0, 48.0, 0],
    ['11-loc-grand-palace.jpg', 0, 5.0, Math.PI],
    ['12-loc-gallery-east.jpg', 18.0, 0, -Math.PI / 2],
    ['13-loc-gallery-west.jpg', -18.0, 0, Math.PI / 2],
    ['15-loc-restaurant-door.jpg', 0, 24.5, 0],
    ['17-loc-rose-garden.jpg', -22.0, -22.0, Math.PI],
    ['18-loc-gazebo.jpg', -25.0, -45.0, Math.PI],
    ['19-loc-ice-lake.jpg', 24.0, -22.0, Math.PI / 2],
    ['20-loc-sled-hill.jpg', 46.0, -14.0, 0.7],
    ['21-loc-market-ferris.jpg', 24.0, -44.0, -0.35],
    ['22-loc-observatory.jpg', 0, -21.0, Math.PI],
  ];
  for (const [file, x, z, h] of locations) {
    await ev(`window.__AUDIT.teleport(${x}, ${z}, ${h});`);
    await shot(file, 500);
    if (file === '13-loc-gallery-west.jpg') {
      await ev(`window.__AUDIT.openInspect(0);`);
      await shot('14-loc-gallery-inspect.jpg', 650);
      await ev(`window.__AUDIT.closeInspect();`);
    }
    if (file === '15-loc-restaurant-door.jpg') {
      await ev(`const A = window.__AUDIT; A.Dine.seat(A.me); A.Dine.seat(A.partner); A.Dine.begin(); A.Dine.go('arrive');`);
      await shot('16-loc-restaurant-dinner.jpg', 900);
      await ev(`window.__AUDIT.Dine.leave(true);`);
    }
  }

  // 3. ALL 15 Romantic Actions (inside Grand Palace rotunda for clear lighting)
  const romActs = [
    ['23-rom-01-hold.jpg', 'hold'],
    ['24-rom-02-hug.jpg', 'hug'],
    ['25-rom-03-backhug.jpg', 'backhug'],
    ['26-rom-04-forehead.jpg', 'forehead'],
    ['27-rom-05-handkiss.jpg', 'handkiss'],
    ['28-rom-06-cheek.jpg', 'cheek'],
    ['29-rom-07-shoulder.jpg', 'shoulder'],
    ['30-rom-08-rose.jpg', 'rose'],
    ['31-rom-09-piggyback.jpg', 'piggyback'],
    ['32-rom-10-spin.jpg', 'spin'],
    ['33-rom-11-dance.jpg', 'dance'],
    ['34-rom-12-stargaze.jpg', 'stargaze'],
    ['35-rom-13-umbrella.jpg', 'umbrella'],
    ['36-rom-14-gift.jpg', 'gift'],
    ['37-rom-15-photo.jpg', 'photo'],
  ];
  for (const [file, id] of romActs) {
    await cleanState();
    await ev(`window.__AUDIT.teleport(0, 6.8, 0);`);
    await wait(150);
    if (id === 'dance') {
      await ev(`window.__AUDIT.startDance(false);`);
      await shot(file, 950);
    } else if (id === 'photo') {
      await ev(`window.__AUDIT.Selfie.open();`);
      await shot(file, 700);
    } else if (id === 'handkiss') {
      await ev(`window.__AUDIT.beginSkill('kneel', 0, 6.8, 0, false);`);
      await shot(file, 900);
    } else {
      await ev(`window.__AUDIT.RomSys.start('${id}', { cx: 0, cz: 6.8, yaw: 0, actor: 'him' }, false);`);
      await shot(file, 1500);
    }
  }

  // 4. Phase 6 Rides & Mini-Games
  await cleanState();
  await ev(`window.__AUDIT.Phase6FX.startRide('ferris');`);
  await shot('38-ride-ferris.jpg', 900);
  await ev(`window.__AUDIT.Phase6FX.startRide('carousel');`);
  await shot('39-ride-carousel.jpg', 900);
  await ev(`window.__AUDIT.Phase6FX.startRide('piano');`);
  await shot('40-ride-piano.jpg', 900);
  await cleanState();
  await ev(`window.__AUDIT.PianoSys?.open?.();`);
  await shot('41-game-piano-ui.jpg', 600);
  await cleanState();
  await ev(`window.__AUDIT.CoupleQuiz?.openQuiz?.() || window.__AUDIT.CoupleQuiz?.start?.();`);
  await shot('42-game-quiz.jpg', 600);
  await cleanState();
  await ev(`window.__AUDIT.EmoteSys?.toggle?.();`);
  await shot('43-game-emotes.jpg', 600);

  // 5. Story Mode Chapters + Pause Check + Letter + Finale + Cameras
  await cleanState();
  await ev(`window.__AUDIT.openJourney();`);
  await shot('44-story-journey-modal.jpg', 550);
  await ev(`document.getElementById('journey')?.close?.(); window.__AUDIT.startTour(0);`);
  await shot('45-story-ch2-exhibit.jpg', 850);

  await ev(`const T = window.__AUDIT.Tour; const i = T.steps.findIndex(s => s.stage === 'dinner'); if (i >= 0) window.__AUDIT.tourRun(i);`);
  await shot('46-story-ch3-dinner.jpg', 950);

  await ev(`const T = window.__AUDIT.Tour; const i = T.steps.findIndex(s => s.stage === 'embrace'); if (i >= 0) window.__AUDIT.tourRun(i);`);
  await shot('47-story-ch4-embrace.jpg', 950);

  await ev(`const T = window.__AUDIT.Tour; const i = T.steps.findIndex(s => s.stage === 'waltz'); if (i >= 0) window.__AUDIT.tourRun(i);`);
  await shot('48-story-ch5-waltz.jpg', 950);

  // Real Pause Check (freeze 2s and verify Tour.age delta === 0)
  await ev(`window.__AUDIT.toggleTourPause();`);
  const ageBefore = await ev(`return window.__AUDIT.Tour.age;`);
  await shot('49-story-ch5-paused.jpg', 1800);
  const ageAfter = await ev(`return window.__AUDIT.Tour.age;`);
  report.pauseCheck = { ageBefore, ageAfter, frozen: Math.abs(ageAfter - ageBefore) < 0.001 };
  await ev(`window.__AUDIT.toggleTourPause();`);

  await ev(`const T = window.__AUDIT.Tour; const i = T.steps.findIndex(s => s.stage === 'letter'); if (i >= 0) window.__AUDIT.tourRun(i);`);
  await shot('50-story-ch6-letter.jpg', 1000);

  await ev(`const T = window.__AUDIT.Tour; const i = T.steps.findIndex(s => s.stage === 'finale'); if (i >= 0) window.__AUDIT.tourRun(i);`);
  await shot('51-story-finale-sky.jpg', 1200);

  await cleanState();
  await ev(`window.__AUDIT.teleport(0, 34, Math.PI); window.__AUDIT.Phase10?.setPreset('crane', 5);`);
  await shot('52-cam-crane.jpg', 750);
  await ev(`window.__AUDIT.teleport(0, 4, Math.PI); window.__AUDIT.Phase10?.setPreset('orbit', 5);`);
  await shot('53-cam-orbit.jpg', 750);

  // 6. Phase 3 & Phase 8 UI Modals
  await cleanState();
  await ev(`window.__AUDIT.teleport(0, 5, Math.PI); window.__AUDIT.V3Menu?.open('root');`);
  await shot('54-ui-v3menu-root.jpg', 450);
  await ev(`window.__AUDIT.V3Menu?.open('places');`);
  await shot('55-ui-v3menu-places.jpg', 450);
  await ev(`window.__AUDIT.V3Menu?.open('rom');`);
  await shot('56-ui-v3menu-rom.jpg', 450);
  await cleanState();
  await ev(`window.__AUDIT.WorldMap?.show?.();`);
  await shot('57-ui-worldmap.jpg', 550);
  await cleanState();
  await ev(`window.__AUDIT.Phase8?.openModal('love');`);
  await shot('58-ui-p8-love.jpg', 450);
  await ev(`window.__AUDIT.Phase8?.openModal('missions');`);
  await shot('59-ui-p8-missions.jpg', 450);
  await ev(`window.__AUDIT.Phase8?.openModal('secrets');`);
  await shot('60-ui-p8-secrets.jpg', 450);
  await cleanState();
  await ev(`window.__AUDIT.Phase8?.openAlbum();`);
  await shot('61-ui-album.jpg', 450);
  await cleanState();
  await ev(`document.getElementById('set-modal')?.classList.remove('hidden');`);
  await shot('62-ui-settings.jpg', 450);

  // ==================== PART 2: MOBILE TOUCH LANDSCAPE (896 x 414) ====================
  console.log('\n=== MOBILE TOUCH 896x414 ===');
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await cdp('Emulation.setDeviceMetricsOverride', { width: 896, height: 414, deviceScaleFactor: 2, mobile: true });
  await cdp('Page.navigate', { url: URL });
  await waitReady();

  await shot('63-mob-title.jpg', 700);
  await ev(`document.getElementById('btn-story')?.click() || document.getElementById('btn-enter')?.click();`);
  await shot('64-mob-opening-s1.jpg', 1200);

  await ev(`const ic = window.__AUDIT.IntroCine; if (ic && ic.on) { ic.time = 22.0; ic.advance(0.05); ic.next(); ic.time = 27.5; ic.advance(0.05); }`);
  await shot('65-mob-opening-s4.jpg', 900);

  // Skip immediately into Story Mode to check zero overlap!
  await ev(`window.__AUDIT.IntroCine?.skip();`);
  await shot('66-mob-skip-clean.jpg', 900);

  await cleanState();
  await ev(`window.__AUDIT.teleport(0, 5.5, Math.PI);`);
  await shot('67-mob-freeroam-hud.jpg', 700);
  await wait(2400);
  report.fpsMobile = await ev(`return window.__AUDIT?.Phase12Opt?.getFps?.() || 0;`);

  await ev(`window.__AUDIT.startTour(0); const T = window.__AUDIT.Tour; const i = T.steps.findIndex(s => s.stage === 'embrace'); if (i >= 0) window.__AUDIT.tourRun(i);`);
  await shot('68-mob-story-embrace.jpg', 950);

  await ev(`const T = window.__AUDIT.Tour; const i = T.steps.findIndex(s => s.stage === 'waltz'); if (i >= 0) window.__AUDIT.tourRun(i);`);
  await shot('69-mob-story-waltz.jpg', 950);

  await ev(`const T = window.__AUDIT.Tour; const i = T.steps.findIndex(s => s.stage === 'letter'); if (i >= 0) window.__AUDIT.tourRun(i);`);
  await shot('70-mob-story-letter.jpg', 1000);

  await ev(`const T = window.__AUDIT.Tour; const i = T.steps.findIndex(s => s.stage === 'finale'); if (i >= 0) window.__AUDIT.tourRun(i);`);
  await shot('71-mob-finale.jpg', 1100);

  await cleanState();
  await ev(`window.__AUDIT.V3Menu?.open('root');`);
  await shot('72-mob-v3menu.jpg', 500);

  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`\nDONE! ${report.shots.length} screenshots saved to ${OUT}`);
  console.log(`Errors: ${report.consoleErrors.length}, Exceptions: ${report.exceptions.length}, Pause frozen: ${report.pauseCheck?.frozen}`);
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

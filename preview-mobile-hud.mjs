import http from 'node:http';
import { spawn, exec } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ARGS = new Set(process.argv.slice(2));
const LIVE_MODE = ARGS.has('--live');
const START_2D = ARGS.has('--2d');

const PUB = path.resolve('public');
const OUT = path.resolve('audit_mobile');
if (!LIVE_MODE) {
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) {
    if (f.endsWith('.png')) fs.unlinkSync(path.join(OUT, f));
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.woff2': 'font/woff2',
};

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

const MOCK_MUSEUM = {
  v: 2,
  id: 'mobile-hud-preview',
  slug: 'manlai-khair',
  tier: START_2D ? '2d' : '3d',
  him: 'Манлай',
  her: 'Хайр',
  start: '2024-12-01',
  letter: 'Чамтай учирсан өдөр бүр миний хамгийн нандин дурсамж. Үүрд хамтдаа алхая, хайрт минь.',
  creatorRole: 'him',
  giftMode: true,
  theme: 'newyear',
  look: { skinHim: 2, skinHer: 1, hairHim: 0, hairHer: 1, dress: 0, suit: 0 },
  frames: Array.from({ length: 12 }, (_, i) => ({
    title: `Дурсамж ${i + 1}`,
    date: '2025.01.01',
    desc: 'Бидний нандин мөч',
    mediaUrl: `/mob-art/${i + 1}.svg`,
    mediaType: 'image',
  })),
  sculpt: Array.from({ length: 3 }, (_, i) => ({
    title: `Баримал ${i + 1}`,
    sub: 'Музей',
    desc: 'Дурсамж',
  })),
};

function makeArtSvg(n) {
  const hues = [340, 22, 200, 280, 15, 320, 40, 220, 350, 165, 260, 30];
  const h = hues[(n - 1) % hues.length];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="hsl(${h},48%,24%)"/>
      <stop offset="100%" stop-color="hsl(${(h + 32) % 360},55%,44%)"/>
    </linearGradient></defs>
    <rect width="800" height="600" fill="url(#g)"/>
    <circle cx="400" cy="250" r="95" fill="rgba(255,240,210,0.22)"/>
    <text x="400" y="265" text-anchor="middle" fill="#fff3dc" font-family="Georgia,serif" font-size="46">♥ ${n}</text>
    <text x="400" y="340" text-anchor="middle" fill="#f7dca8" font-family="Inter,sans-serif" font-size="24">Бидний дурсамж #${n}</text>
  </svg>`;
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/api/museum') {
    const is2dReq = (req.headers.referer || '').includes('2d.html') || START_2D;
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ ...MOCK_MUSEUM, tier: is2dReq ? '2d' : '3d' }));
  }
  const m = u.pathname.match(/^\/mob-art\/(\d+)\.svg$/);
  if (m) {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
    return res.end(makeArtSvg(Number(m[1])));
  }
  const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
  const fp = path.join(PUB, rel);
  if (!fp.startsWith(PUB) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
    res.writeHead(404);
    return res.end('Not found');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const basePort = server.address().port;
const url3d = `http://127.0.0.1:${basePort}/templates/3d.html?slug=manlai-khair`;
const url2d = `http://127.0.0.1:${basePort}/templates/2d.html?slug=manlai-khair`;

function findChrome() {
  const list = [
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
      ]) list.push(path.join(pwDir, d, sub));
    }
  }
  const found = list.find((p) => fs.existsSync(p));
  if (!found) throw new Error('Chrome олдсонгүй.');
  return found;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const cdpPort = 9222 + Math.floor(Math.random() * 500);
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lamour-mobile-'));
const winW = LIVE_MODE ? 880 : 920;
const winH = LIVE_MODE ? 520 : 920;

const chrome = spawn(
  findChrome(),
  [
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${userDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    `--window-size=${winW},${winH}`,
    'about:blank',
  ],
  { stdio: 'ignore' }
);

let ws;
const cleanup = () => {
  try { ws?.close(); } catch {}
  try { chrome.kill(); } catch {}
  try { server.close(); } catch {}
  try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
};

process.on('SIGINT', () => { cleanup(); process.exit(0); });
process.on('SIGTERM', () => { cleanup(); process.exit(0); });

try {
  let wsUrl = null;
  for (let i = 0; i < 40; i++) {
    try {
      const tabs = await fetch(`http://127.0.0.1:${cdpPort}/json`).then((r) => r.json());
      const page = tabs.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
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
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) rej(new Error(m.error.message));
      else res(m.result);
    }
  });

  const cdp = (method, params = {}) =>
    new Promise((res, rej) => {
      const id = ++seq;
      pending.set(id, { res, rej });
      ws.send(JSON.stringify({ id, method, params }));
    });

  const ev = async (expr) =>
    (await cdp('Runtime.evaluate', {
      expression: `(() => { ${expr} })()`,
      returnByValue: true,
      awaitPromise: true,
    }))?.result?.value;

  const setPhone = async (landscape) => {
    await cdp('Emulation.setUserAgentOverride', { userAgent: IPHONE_UA, platform: 'iPhone' });
    await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await cdp('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
    await cdp('Emulation.setDeviceMetricsOverride', {
      width: landscape ? 844 : 390,
      height: landscape ? 390 : 844,
      deviceScaleFactor: 3,
      mobile: true,
      screenOrientation: landscape
        ? { type: 'landscapePrimary', angle: 90 }
        : { type: 'portraitPrimary', angle: 0 },
    });
  };

  const shot = async (name, delay = 900) => {
    await wait(delay);
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT, name), Buffer.from(data, 'base64'));
    console.log('✓', name);
  };

  await cdp('Page.enable');
  await cdp('Runtime.enable');

  if (LIVE_MODE) {
    const targetUrl = START_2D ? url2d : url3d;
    await setPhone(true);
    await cdp('Page.navigate', { url: targetUrl });
    console.log(`\n📱 Гар утасны шууд HUD горим (iPhone 844×390, touch идэвхтэй)`);
    console.log(`🌐 Хаяг: ${targetUrl}`);
    console.log(`✋ Хаах бол Ctrl+C дарна уу.\n`);
    await new Promise((resolve) => chrome.on('exit', resolve));
    cleanup();
    process.exit(0);
  }

  console.log('\n📱 Энгийн гар утасны (iPhone 390×844 / 844×390, touch) HUD зургуудыг авч байна...\n');

  // 1. 3D Portrait (нэвтрэх дэлгэц / босоо горим)
  await setPhone(false);
  await cdp('Page.navigate', { url: url3d });
  for (let i = 0; i < 80; i++) {
    const ready = await ev(`const l=document.getElementById('loading'), b=document.getElementById('btn-enter'); return !!(b && (!l || l.classList.contains('out')));`);
    if (ready) break;
    await wait(250);
  }
  await shot('01-3d-portrait-title.png', 700);

  // 2. 3D Landscape — үндсэн тоглоомын HUD (джойстик + баруун товчлуур + мини-мап)
  await setPhone(true);
  await wait(500);
  await ev(`document.getElementById('btn-enter')?.click();`);
  await wait(900);
  await ev(`document.getElementById('ic-skip')?.click();`);
  await wait(500);
  await ev(`document.getElementById('gd-ok')?.click(); document.getElementById('guide-modal')?.classList.add('hidden');`);
  await ev(`document.body.classList.add('touch'); document.body.classList.add('hud-clean');`);
  await shot('02-3d-landscape-hud.png', 1000);

  // 3. 3D Landscape — баруун дээд цэс нээлттэй үед
  await ev(`document.body.classList.remove('hud-clean');`);
  await shot('03-3d-landscape-menu.png', 600);
  await ev(`document.body.classList.add('hud-clean');`);

  // 4. 3D Landscape — Сүүдрэвч (индэр дээр зогсох үеийн 2 хүний камер + #gz-bar)
  await ev(`window.__AUDIT?.GazeboScene?.stepPodium?.(false);`);
  await shot('04-3d-landscape-gazebo-podium.png', 1200);

  // 5. 3D Landscape — Сүүдрэвч (яриа эхэлсэн үед: ойртуулсан дурсамжийн зураг + субтитр)
  await ev(`document.querySelector('#gz-bar [data-gz="startSpeech"]')?.click();`);
  await shot('05-3d-landscape-gazebo-speech.png', 1800);
  await ev(`window.__AUDIT?.GazeboScene?.leave?.(false);`);
  await wait(400);

  // 6. 3D Landscape — Ле Кёр Ресторан утасны HUD
  await ev(`window.__AUDIT?.Dine?.enter?.(false);`);
  await shot('06-3d-landscape-restaurant.png', 1200);
  await ev(`window.__AUDIT?.Dine?.leave?.(false);`);

  // 7. 2D Landscape — 2D Музейн утасны HUD
  await cdp('Page.navigate', { url: url2d });
  for (let i = 0; i < 60; i++) {
    const ready = await ev(`return !!document.getElementById('btn-enter');`);
    if (ready) break;
    await wait(250);
  }
  await ev(`document.getElementById('btn-enter')?.click();`);
  await wait(800);
  await ev(`document.body.classList.add('touch');`);
  await shot('07-2d-landscape-hud.png', 1000);

  console.log(`\n✅ Бэлэн! Бүх 7 гар утасны HUD зураг ${OUT}/ хавтаст хадгалагдлаа.`);
  exec(`open "${OUT}"`);
} finally {
  if (!LIVE_MODE) cleanup();
}

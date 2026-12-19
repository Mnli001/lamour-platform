import http from 'node:http';
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PUB = path.resolve('public');
const OUT = path.resolve('audit_gazebo');
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (f.endsWith('.png')) fs.unlinkSync(path.join(OUT, f));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.woff2': 'font/woff2' };
const MOCK_MUSEUM = {
  v: 2, id: 'gazebo-qa', slug: 'manlai-khair', tier: '3d',
  him: 'Манлай', her: 'Хайр', start: '2024-12-01',
  letter: 'Чамтай учирсан мөч бүр миний амьдралын хамгийн гэрэлтэй дурсамж.\nҮүрд хамтдаа алхая, хайрт минь.',
  creatorRole: 'him', giftMode: true, theme: 'newyear',
  look: { skinHim: 2, skinHer: 1, hairHim: 0, hairHer: 1, dress: 0, suit: 0 },
  frames: Array.from({ length: 12 }, (_, i) => ({ title: `Бидний дурсамж #${i + 1}`, date: '2025.02.14', desc: 'Хамгийн сайхан мөч', mediaUrl: '', mediaType: null })),
  sculpt: Array.from({ length: 3 }, (_, i) => ({ title: `Баримал ${i + 1}`, sub: 'Музей', desc: 'Дурсамж' })),
};

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/api/museum') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify(MOCK_MUSEUM));
  }
  const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
  const fp = path.join(PUB, rel);
  if (!fp.startsWith(PUB) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const localUrl = `http://127.0.0.1:${server.address().port}/templates/3d.html?slug=manlai-khair`;

function findChrome() {
  const list = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'];
  const pwDir = path.join(os.homedir(), 'Library/Caches/ms-playwright');
  if (fs.existsSync(pwDir)) {
    for (const d of fs.readdirSync(pwDir)) {
      if (!d.startsWith('chromium-')) continue;
      for (const sub of ['chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium']) list.push(path.join(pwDir, d, sub));
    }
  }
  const found = list.find((p) => fs.existsSync(p));
  if (!found) throw new Error('Chrome олдсонгүй.');
  return found;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9222 + Math.floor(Math.random() * 500);
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lamour-gzqa-'));
const chrome = spawn(findChrome(), [`--remote-debugging-port=${port}`, `--user-data-dir=${userDir}`, '--no-first-run', '--no-default-browser-check', '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });

let ws;
try {
  let wsUrl = null;
  for (let i = 0; i < 40; i++) {
    try {
      const tabs = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json());
      const page = tabs.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
    await wait(250);
  }
  ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); if (m.error) rej(new Error(m.error.message)); else res(m.result); }
  });
  const cdp = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expr) => (await cdp('Runtime.evaluate', { expression: `(() => { ${expr} })()`, returnByValue: true, awaitPromise: true }))?.result?.value;
  const pressKey = async (code, key, ms = 80) => { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', code, key }); await wait(ms); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', code, key }); };
  const shot = async (name, delay = 1400) => { await wait(delay); const { data } = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, name), Buffer.from(data, 'base64')); console.log('✓', name); };

  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
  await cdp('Page.navigate', { url: localUrl });

  for (let i = 0; i < 80; i++) {
    if (await ev(`const l=document.getElementById('loading'), b=document.getElementById('btn-enter'); return !!(b && (!l || l.classList.contains('out')));`)) break;
    await wait(250);
  }
  await wait(400);
  await ev(`document.getElementById('btn-enter')?.click();`); await wait(1000);
  await ev(`document.getElementById('ic-skip')?.click();`); await wait(400);
  await ev(`document.getElementById('gd-start')?.click();`); await wait(500);

  // Teleport straight to Gazebo
  await ev(`document.getElementById('mini')?.click();`); await wait(300);
  await ev(`document.querySelector('.wmap-item[data-id="gazebo"]')?.click();`); await wait(200);
  await ev(`document.getElementById('wmap-go')?.click();`); await wait(1200);

  // Walk in & sit on sofa
  for (let i = 0; i < 20; i++) {
    if (await ev(`return !!document.querySelector('#prompt.show');`)) break;
    await pressKey('KeyW', 'w', 240); await wait(80);
  }
  await pressKey('KeyE', 'e');
  // 1. Speaking phase with floating 3D memory frames on left & right!
  await shot('01-gazebo-speaking-memories.png', 2400);

  // 2. Finish speech -> walkout -> kneeling present (ZERO camera clipping!)
  await ev(`window.__AUDIT?.GazeboScene?.finishSpeech(false);`);
  await shot('02-gazebo-presenting-noclip.png', 3600);

  // 3. Accept bouquet -> stand up -> check clean ergonomic grip + "Цэцэг тавих" button!
  await ev(`window.__AUDIT?.GazeboScene?.acceptBouquet(false);`);
  await wait(1200);
  await ev(`window.__AUDIT?.GazeboScene?.leave(false);`);
  await ev(`const C = window.__AUDIT?.Cam, M = window.__AUDIT?.me; if (C && M) { C.yaw = M.heading; C.pitch = 0.10; C.distT = 2.4; }`);
  await shot('03-bouquet-held-clean.png', 1400);

  // 4. Open Couple Selfie -> verify bouquet auto-hides & heart pose is 100% clean!
  await pressKey('KeyP', 'p'); await wait(600);
  await ev(`document.querySelector('#sf-modes [data-m="couple"]')?.click();`); await wait(600);
  await ev(`document.querySelector('#sf-row-pose-him [data-p="heart"]')?.click(); document.querySelector('#sf-row-pose-her [data-p="heart"]')?.click();`);
  await shot('04-selfie-bouquet-autohide.png', 1300);

  // 5. Close Selfie -> click "💐 Цэцэг тавих" -> verify bouquet dropped!
  await ev(`document.getElementById('sf-close')?.click();`); await wait(600);
  await ev(`document.getElementById('btn-drop-bq')?.click();`);
  await shot('05-bouquet-dropped.png', 1000);

  console.log('\nБэлэн! Сүүдрэвч & цэцгийн QA зургууд audit_gazebo/ хавтаст хадгалагдлаа.');
  execSync(`open "${OUT}"`);
} finally {
  try { ws?.close(); } catch {}
  try { chrome.kill(); } catch {}
  try { server.close(); } catch {}
  try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
}

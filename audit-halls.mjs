import http from 'node:http';
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PUB = path.resolve('public');
const OUT = path.resolve('audit_halls');
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (f.endsWith('.png')) fs.unlinkSync(path.join(OUT, f));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.woff2': 'font/woff2' };
const MOCK_MUSEUM = {
  v: 2, id: 'local-halls', slug: 'manlai-khair', tier: '3d',
  him: 'Манлай', her: 'Хайр', start: '2024-12-01',
  letter: 'Бидний дурсамжийн 3D музейд тавтай морил.',
  creatorRole: 'him', giftMode: true, theme: 'newyear',
  look: { skinHim: 2, skinHer: 1, hairHim: 0, hairHer: 1, dress: 0, suit: 0 },
  frames: Array.from({ length: 12 }, (_, i) => ({ title: `Дурсамж ${i + 1}`, date: '2025.01.01', desc: 'Бидний дурсамж', mediaUrl: '', mediaType: null })),
  sculpt: Array.from({ length: 3 }, (_, i) => ({ title: `Баримал ${i + 1}`, sub: 'Музей', desc: 'Дурсамж' }))
};

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/api/museum') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify(MOCK_MUSEUM));
  }
  const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
  const fp = path.join(PUB, rel);
  if (!fp.startsWith(PUB) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
    res.writeHead(404); return res.end('Not found');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const localUrl = `http://127.0.0.1:${server.address().port}/templates/3d.html?slug=manlai-khair`;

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
const port = 9222 + Math.floor(Math.random() * 500);
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lamour-halls-'));
const chrome = spawn(findChrome(), [
  `--remote-debugging-port=${port}`, `--user-data-dir=${userDir}`,
  '--no-first-run', '--no-default-browser-check', '--window-size=1440,900', 'about:blank',
], { stdio: 'ignore' });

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
  if (!wsUrl) throw new Error('Chrome CDP холбогдсонгүй.');

  ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });

  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) rej(new Error(m.error.message)); else res(m.result);
    }
  });
  const cdp = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expr) => (await cdp('Runtime.evaluate', { expression: `(() => { ${expr} })()`, returnByValue: true, awaitPromise: true }))?.result?.value;
  const pressKey = async (code, key, ms = 80) => { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', code, key }); await wait(ms); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', code, key }); };
  const shot = async (name, delay = 1400) => { await wait(delay); const { data } = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, name), Buffer.from(data, 'base64')); console.log('✓', name); };

  const gotoPin = async (id) => {
    await ev(`document.getElementById('mini')?.click();`);
    await wait(350);
    await ev(`document.querySelector('.wmap-item[data-id="${id}"]')?.click();`);
    await wait(250);
    await ev(`document.getElementById('wmap-go')?.click();`);
    await wait(1200);
  };

  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
  await cdp('Page.navigate', { url: localUrl });

  for (let i = 0; i < 80; i++) {
    const ready = await ev(`const l=document.getElementById('loading'), b=document.getElementById('btn-enter'); return !!(b && (!l || l.classList.contains('out')));`);
    if (ready) break;
    await wait(300);
  }
  await wait(500);
  await ev(`document.getElementById('btn-enter')?.click();`);
  await wait(1100);
  await ev(`document.getElementById('ic-skip')?.click();`);
  await wait(400);
  await ev(`document.getElementById('gd-start')?.click();`);
  await wait(600);

  // 1. Төв Танхим (Rotunda)
  await gotoPin('rotunda');
  await shot('01-hall-rotunda.png', 1200);

  // 2. Баруун жигүүр (West gallery)
  await gotoPin('west');
  await shot('02-hall-west.png', 1200);

  // 3. Зүүн жигүүр (East gallery)
  await gotoPin('east');
  await shot('03-hall-east.png', 1200);

  // 4. Сарны Дэнж (North Moon Terrace)
  await gotoPin('north');
  await shot('04-hall-north.png', 1200);

  // 5. Ле Кёр ресторан — ерөнхий харагдац
  await gotoPin('dine');
  await shot('05-restaurant-overview.png', 1200);

  // 6. Ресторан — ширээнд суух (лаа хажуудаа, алтан тавагтай, нүдний түвшин)
  for (let i = 0; i < 24; i++) {
    if (await ev(`return !!document.querySelector('#prompt.show');`)) break;
    await pressKey('KeyW', 'w', 240);
    await wait(90);
  }
  if (await ev(`return !!document.querySelector('#prompt.show');`)) {
    await pressKey('KeyE', 'e');
    await shot('06-restaurant-dining.png', 2200);
    // 7. Захиалсан хоол ирээд сэрээгээр хоолоо идэж буй мөч
    await ev(`const D = window.__AUDIT?.Dine; if (D) { D.orders = { him: { main: 'steak', drink: 'wine' }, her: { main: 'pasta', drink: 'champagne', dessert: 'tiramisu' } }; D.dressPlates(); D.enter('eating'); setTimeout(() => D.eat('her'), 150); }`);
    await shot('07-restaurant-eating.png', 1350);
  } else {
    console.log('! Рестораны ширээний prompt гарсангүй');
  }

  console.log('\nБэлэн! Ордны танхим ба рестораны зургууд audit_halls/ хавтаст хадгалагдлаа.');
  execSync(`open "${OUT}"`);
} finally {
  try { ws?.close(); } catch {}
  try { chrome.kill(); } catch {}
  try { server.close(); } catch {}
  try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
}

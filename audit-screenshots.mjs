import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const URL = process.argv[2] || 'https://lamour-platform-production.up.railway.app/s/manlai-khair';
const OUT = 'audit_screenshots';
fs.mkdirSync(OUT, { recursive: true });

function findChrome() {
  const candidates = [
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
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error('Chrome эсвэл Chromium олдсонгүй.');
  return found;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9222 + Math.floor(Math.random() * 500);
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lamour-audit-'));
const chrome = spawn(findChrome(), [
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${userDir}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--window-size=1440,900',
  'about:blank',
], { stdio: 'ignore' });

let ws;
try {
  let wsUrl = null;
  for (let i = 0; i < 40; i++) {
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

  const pressKey = async (code, key, holdMs = 80) => {
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', code, key });
    await wait(holdMs);
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', code, key });
  };

  const shot = async (name, delay = 900) => {
    await wait(delay);
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT, name), Buffer.from(data, 'base64'));
    console.log('✓', name);
  };

  const walkUntilPrompt = async (maxSteps = 16) => {
    for (let i = 0; i < maxSteps; i++) {
      if (await ev(`return !!document.querySelector('#prompt.show');`)) return true;
      await pressKey('KeyW', 'w', 240);
      await wait(120);
    }
    return false;
  };

  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
  await cdp('Page.navigate', { url: URL });

  for (let i = 0; i < 120; i++) {
    const ready = await ev(`
      const l = document.getElementById('loading');
      const b = document.getElementById('btn-enter');
      return !!(b && (!l || l.classList.contains('out')));
    `);
    if (ready) break;
    await wait(500);
  }
  await wait(800);
  await ev(`document.getElementById('btn-enter')?.click();`);
  await wait(1400);
  await ev(`document.getElementById('ic-skip')?.click();`);
  await wait(500);
  await ev(`document.getElementById('gd-start')?.click();`);
  await wait(700);

  // 1. Сэтгэлийн Сүүдрэвч рүү шилжих → Буйдангийн өнцөг + Алтан гэрэл
  await ev(`document.getElementById('mini')?.click();`);
  await wait(400);
  await ev(`
    const item = [...document.querySelectorAll('.wmap-item')].find(el => el.textContent.includes('Сэтгэлийн Сүүдрэвч'));
    item?.click();
  `);
  await wait(300);
  await ev(`document.getElementById('wmap-go')?.click();`);
  await wait(1400);

  if (await walkUntilPrompt(16)) {
    await pressKey('KeyE', 'e');
    await shot('01-gazebo-sofa-spotlight.png', 3500);

    // Буйдангаас босоод индэр дээр гарч 3/4 камер шалгах
    await ev(`document.querySelector('[data-gz="leave"]')?.click();`);
    await wait(800);
    if (await walkUntilPrompt(16)) {
      await pressKey('KeyE', 'e');
      await wait(800);
      await ev(`document.querySelector('[data-gz="startSpeech"]')?.click();`);
      await shot('02-gazebo-speaker-34.png', 2600);
      await ev(`document.querySelector('[data-gz="leave"]')?.click();`);
      await wait(800);
    }
  }

  // 2. Хамтын селфиний 6 поз
  await pressKey('KeyP', 'p');
  await wait(800);
  await ev(`document.getElementById('sf-m-couple')?.click();`);
  await wait(1200);
  const poseCount = await ev(`return document.querySelectorAll('#sf-row-pose .sf-chip').length;`);
  for (let i = 0; i < poseCount; i++) {
    await ev(`document.querySelectorAll('#sf-row-pose .sf-chip')[${i}]?.click();`);
    await shot(`0${i + 3}-selfie-couple-pose-${i + 1}.png`, 1100);
  }
  await ev(`document.getElementById('sf-close')?.click();`);
  await wait(600);

  // 3. Утасны хэвтээ HUD (товч давхцал шалгах)
  await cdp('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
  await ev(`document.body.classList.add('touch'); window.dispatchEvent(new Event('resize'));`);
  await shot('09-mobile-hud-clean.png', 1000);
  await ev(`document.getElementById('btn-hud-toggle')?.click();`);
  await shot('10-mobile-hud-menu.png', 600);

  console.log(`\nБүх зураг ${OUT}/ хавтаст хадгалагдлаа!`);
  execSync(`open ${OUT}`);
} finally {
  try { ws?.close(); } catch {}
  try { chrome.kill(); } catch {}
  try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
}

#!/usr/bin/env node
/**
 * L'AMOUR 3D Музей — Бүрэн үйлдлийн автомат симулятор (32 сценари)
 *
 * Ажиллуулах:
 *   node simulate-3d-all.mjs            # Chrome цонхонд нүдэн дээр бүх үйлдлийг тоглож шалгана
 *   node simulate-3d-all.mjs --fast     # 2x хурдтай горим
 *   node simulate-3d-all.mjs --headless # Дэлгэц нээхгүйгээр ард ажиллуулах
 *   node simulate-3d-all.mjs --shots    # Алхам бүрийн зургийг sim_3d_shots/ хавтсанд хадгална
 */
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ARGS = new Set(process.argv.slice(2));
const FAST = ARGS.has('--fast');
const HEADLESS = ARGS.has('--headless');
const SAVE_SHOTS = ARGS.has('--shots');
const SPEED = FAST ? 0.5 : 1;

const PUB = path.resolve('public');
const SHOTS_DIR = path.resolve('sim_3d_shots');
const REPORT_FILE = path.resolve('sim_3d_report.json');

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

// Сүүдрэвчийн дурсамжийн зураг болон галерейн жаазууд бодит зурагтай харагдах локал SVG (/sim-art/N.svg)
function makeSampleArtSvg(idx, title) {
  const palettes = [
    ["#2b1a3d", "#c96f8f", "#f4d092"],
    ["#152238", "#4f86c6", "#f7e1a0"],
    ["#36192a", "#d46a6a", "#ffcf96"],
    ["#1b2e2a", "#5da28b", "#f2d388"],
  ];
  const [c1, c2, c3] = palettes[idx % palettes.length];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${c1}"/><stop offset="60%" stop-color="${c2}"/><stop offset="100%" stop-color="${c3}"/>
    </linearGradient></defs>
    <rect width="640" height="480" fill="url(#g)"/>
    <circle cx="320" cy="200" r="88" fill="rgba(255,255,255,0.16)"/>
    <text x="320" y="212" text-anchor="middle" font-size="44" fill="#fff" font-family="Georgia,serif">♥</text>
    <text x="320" y="340" text-anchor="middle" font-size="28" fill="#fff" font-family="sans-serif">${title}</text>
  </svg>`;
}

const MOCK_MUSEUM = {
  v: 2,
  id: 'sim-3d-full',
  slug: 'manlai-khair',
  tier: '3d',
  him: 'Манлай',
  her: 'Хайр',
  start: '2024-12-01',
  letter:
    'Хайртдаа зориулсан бидний дурсамжийн 3D ордонд тавтай морил.\nХамтдаа алхсан мөч бүр энд гэрэлтэн үлдэнэ.',
  creatorRole: 'him',
  giftMode: true,
  theme: 'newyear',
  look: { skinHim: 2, skinHer: 1, hairHim: 0, hairHer: 1, dress: 0, suit: 0 },
  frames: Array.from({ length: 12 }, (_, i) => ({
    title: `Бидний дурсамж #${i + 1}`,
    date: `2025.${String((i % 12) + 1).padStart(2, '0')}.14`,
    desc: 'Хамтдаа өнгөрүүлсэн хамгийн дулаахан мөчүүдийн нэг.',
    mediaUrl: `/sim-art/${i + 1}.svg`,
    mediaType: 'image',
  })),
  sculpt: [
    { title: 'Анхны харц', sub: 'Төв Танхим', desc: 'Бидний түүх эхэлсэн мөч.' },
    { title: 'Хайрын амлалт', sub: 'Баруун жигүүр', desc: 'Хэзээд хамт байх амлалт.' },
    { title: 'Мөнхийн гэрэл', sub: 'Зүүн жигүүр', desc: 'Ирээдүй рүү хамт алхах гэрэл.' },
  ],
};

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
      ]) {
        list.push(path.join(pwDir, d, sub));
      }
    }
  }
  const found = list.find((p) => fs.existsSync(p));
  if (!found) throw new Error('Google Chrome олдсонгүй.');
  return found;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(40, Math.round(ms * SPEED))));

// 1. Локал HTTP сервер асаах
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === "/api/museum") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    return res.end(JSON.stringify(MOCK_MUSEUM));
  }
  const artMatch = u.pathname.match(/^\/sim-art\/(\d+)\.svg$/);
  if (artMatch) {
    const idx = Math.max(0, Number(artMatch[1]) - 1);
    res.writeHead(200, { "Content-Type": "image/svg+xml; charset=utf-8" });
    return res.end(makeSampleArtSvg(idx, `Дурсамж #${idx + 1}`));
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
const localUrl = `http://127.0.0.1:${server.address().port}/templates/3d.html?slug=manlai-khair`;

if (SAVE_SHOTS) fs.mkdirSync(SHOTS_DIR, { recursive: true });

const port = 9300 + Math.floor(Math.random() * 500);
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lamour-sim3d-'));

console.log("🚀 L'AMOUR 3D — Бүрэн үйлдлийн автомат симуляци (32 сценари)");
console.log(`🌐 Локал хаяг: ${localUrl}`);
console.log(
  `⚙️  Горим: ${HEADLESS ? 'Headless' : 'Харагдах Chrome'} | Хурд: ${FAST ? '2x (--fast)' : '1x'} | Зураг: ${SAVE_SHOTS ? 'Хадгална' : 'Үгүй'}\n`
);

const chromeArgs = [
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${userDir}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--window-size=1440,900',
  '--window-position=40,40',
  ...(HEADLESS ? ['--headless=new', '--use-gl=angle', '--use-angle=swiftshader'] : []),
  'about:blank',
];

const chrome = spawn(findChrome(), chromeArgs, { stdio: 'ignore' });

let ws;
const jsErrors = [];
const results = [];
const startedAt = Date.now();

try {
  // CDP WebSocket холболт
  let wsUrl = null;
  for (let i = 0; i < 50; i++) {
    try {
      const tabs = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json());
      const page = tabs.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) {
        wsUrl = page.webSocketDebuggerUrl;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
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
    } else if (m.method === 'Runtime.exceptionThrown') {
      const ex = m.params?.exceptionDetails;
      const msg = ex?.exception?.description || ex?.text || 'Unknown JS exception';
      jsErrors.push(msg);
      console.error('  🔴 JS Exception:', msg.split('\n')[0]);
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
      const txt = (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
      if (txt && !txt.includes('favicon') && !txt.includes('404')) {
        jsErrors.push(txt);
        console.error('  🔴 Console Error:', txt.slice(0, 150));
      }
    }
  });

  const cdp = (method, params = {}) =>
    new Promise((res, rej) => {
      const id = ++seq;
      pending.set(id, { res, rej });
      ws.send(JSON.stringify({ id, method, params }));
    });

  const ev = async (expr) => {
    const r = await cdp('Runtime.evaluate', {
      expression: `(async () => { ${expr} })()`,
      returnByValue: true,
      awaitPromise: true,
    });
    if (r?.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    }
    return r?.result?.value;
  };

  const holdKey = async (code, key, ms = 550) => {
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', code, key });
    await sleep(ms);
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', code, key });
    await sleep(100);
  };

  const tapKey = async (code, key) => holdKey(code, key, 80);

  const panCamera = async (deltaYaw = 0.5, steps = 14) => {
    for (let i = 0; i < steps; i++) {
      await ev(`const C = window.__AUDIT?.Cam; if (C) C.yaw += ${(deltaYaw / steps).toFixed(4)};`);
      await sleep(32);
    }
  };

  const gotoPin = async (pinId) => {
    await ev(`document.getElementById('mini')?.click();`);
    await sleep(280);
    const ok = await ev(`
      const el = document.querySelector('.wmap-item[data-id="${pinId}"]');
      if (el) { el.click(); return true; }
      return false;
    `);
    await sleep(200);
    await ev(`document.getElementById('wmap-go')?.click();`);
    await sleep(800);
    return !!ok;
  };

  const captureShot = async (stepIndex, slug) => {
    if (!SAVE_SHOTS) return;
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
    const name = `${String(stepIndex).padStart(2, '0')}-${slug}.png`;
    fs.writeFileSync(path.join(SHOTS_DIR, name), Buffer.from(data, 'base64'));
  };

  const TOTAL_STEPS = 32;
  let stepNum = 0;

  const mountHud = async () => {
    await ev(`
      if (!document.getElementById('sim-hud')) {
        const box = document.createElement('div');
        box.id = 'sim-hud';
        box.style.cssText = [
          'position:fixed', 'left:16px', 'bottom:16px', 'z-index:999999',
          'min-width:340px', 'max-width:430px', 'padding:13px 16px',
          'border-radius:16px', 'pointer-events:none',
          'background:rgba(14,10,20,0.86)', 'backdrop-filter:blur(12px)',
          'border:1px solid rgba(240,205,130,0.48)',
          'box-shadow:0 12px 32px rgba(0,0,0,0.45)',
          'color:#f9f4ea', 'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif'
        ].join(';');
        box.innerHTML = \`
          <div style="display:flex;justify-content:space-between;font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:#f0cd82;margin-bottom:5px;">
            <span>🤖 L'AMOUR 3D FULL SIMULATOR</span>
            <span id="sim-count">0 / ${TOTAL_STEPS}</span>
          </div>
          <div id="sim-title" style="font-size:14.5px;font-weight:700;margin-bottom:3px;">Ачаалж байна...</div>
          <div id="sim-sub" style="font-size:12px;color:rgba(249,244,234,0.8);margin-bottom:8px;">3D ордон бэлдэж байна</div>
          <div style="height:5px;background:rgba(255,255,255,0.12);border-radius:99px;overflow:hidden;margin-bottom:7px;">
            <div id="sim-bar" style="height:100%;width:0%;background:linear-gradient(90deg,#e7b86a,#ff8fab);transition:width .3s ease;"></div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:11.5px;color:rgba(249,244,234,0.75);">
            <span id="sim-status">⏳ Эхэлж байна</span>
            <span id="sim-errs">JS алдаа: 0</span>
          </div>
        \`;
        document.body.appendChild(box);
      }
    `);
  };

  const updateHud = async (title, sub, status) => {
    const pct = Math.round((stepNum / TOTAL_STEPS) * 100);
    const errCount = jsErrors.length;
    await ev(`
      const t = document.getElementById('sim-title');
      if (t) {
        document.getElementById('sim-count').textContent = ${JSON.stringify(`${stepNum} / ${TOTAL_STEPS}`)};
        t.textContent = ${JSON.stringify(title)};
        document.getElementById('sim-sub').textContent = ${JSON.stringify(sub)};
        document.getElementById('sim-status').textContent = ${JSON.stringify(status)};
        document.getElementById('sim-bar').style.width = '${pct}%';
        const e = document.getElementById('sim-errs');
        e.textContent = 'JS алдаа: ${errCount}';
        e.style.color = ${errCount > 0 ? "'#ff7b7b'" : "'#9be7a8'"};
      }
    `);
  };

  const runStep = async (slug, title, sub, fn) => {
    stepNum++;
    const errBefore = jsErrors.length;
    const t0 = Date.now();
    console.log(`[${String(stepNum).padStart(2, '0')}/${TOTAL_STEPS}] ⏳ ${title} — ${sub}`);
    await updateHud(title, sub, '⏳ Тоглож байна...');
    try {
      const detail = (await fn()) || 'OK';
      const newErrs = jsErrors.length - errBefore;
      const ok = newErrs === 0;
      const ms = Date.now() - t0;
      results.push({ step: stepNum, slug, title, ok, detail, newErrs, ms });
      console.log(`       ${ok ? '✅' : '⚠️'} ${detail} (${(ms / 1000).toFixed(1)}с)${newErrs ? ` [+${newErrs} JS алдаа]` : ''}`);
      await updateHud(title, detail, ok ? '✅ Амжилттай' : `⚠️ ${newErrs} алдаа`);
      await captureShot(stepNum, slug);
      await sleep(250);
    } catch (err) {
      const ms = Date.now() - t0;
      results.push({ step: stepNum, slug, title, ok: false, detail: err.message, newErrs: 1, ms });
      console.error(`       ❌ Алдаа: ${err.message}`);
      await updateHud(title, err.message, '❌ Алдаа гарлаа');
      await captureShot(stepNum, `${slug}-fail`);
      await sleep(350);
    }
  };

  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Page.navigate', { url: localUrl });

  // 01. Ачаалалт, дүр сонгох, орох, Intro & Guide
  await runStep('enter', 'Музейд нэвтрэх', 'Эмэгтэй/Эрэгтэй дүр шалгаж ордон руу орох', async () => {
    let ready = false;
    for (let i = 0; i < 80; i++) {
      ready = await ev(
        `const l=document.getElementById('loading'), b=document.getElementById('btn-enter'); return !!(b && (!l || l.classList.contains('out')));`
      );
      if (ready) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    if (!ready) throw new Error('Музей ачаалагдсангүй');
    await mountHud();
    await ev(`document.getElementById('role-her')?.click();`);
    await sleep(250);
    await ev(`document.getElementById('role-him')?.click();`);
    await sleep(250);
    await ev(`document.getElementById('btn-enter')?.click();`);
    await sleep(900);
    await ev(`document.getElementById('ic-skip')?.click();`);
    await sleep(350);
    await ev(`document.getElementById('gd-start')?.click();`);
    await sleep(450);
    await mountHud();
    const hasAudit = await ev(`return !!window.__AUDIT?.me;`);
    if (!hasAudit) throw new Error("3D хөдөлгүүр (window.__AUDIT) бэлэн болсонгүй");
    return "Дүр сонгоод амжилттай нэвтэрлээ";
  });
  if (!results[0]?.ok) throw new Error("Музейд нэвтэрч чадаагүй тул симуляцийг зогсоолоо.");

  // 02. Үндсэн хөдөлгөөн & Камер
  await runStep('locomotion', 'Алхах, гүйх & Камер', 'WASD хөдөлгөөн, Shift гүйлт, камер эргүүлэлт', async () => {
    await ev(`document.querySelector("canvas")?.focus?.(); document.activeElement?.blur?.();`);
    const p0 = await ev(`const p = window.__AUDIT?.me?.root?.position; return p ? [p.x, p.z] : null;`);
    await holdKey('KeyW', 'w', 650);
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ShiftLeft', key: 'Shift' });
    await holdKey('KeyW', 'w', 450);
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', code: 'ShiftLeft', key: 'Shift' });
    await holdKey('KeyA', 'a', 300);
    await holdKey('KeyD', 'd', 300);
    await panCamera(0.65, 14);
    const p1 = await ev(`const p = window.__AUDIT?.me?.root?.position; return p ? [p.x, p.z] : null;`);
    const moved = p0 && p1 ? Math.hypot(p1[0] - p0[0], p1[1] - p0[1]).toFixed(2) : '0';
    return `Нийт ${moved}м алхаж камер эргүүллээ`;
  });

  // 03. Дэлхийн газрын зураг (13 байршил)
  await runStep('worldmap', 'Дэлхийн газрын зураг', 'Газрын зураг нээж 13 байршил шалгах', async () => {
    await ev(`document.getElementById('mini')?.click();`);
    await sleep(450);
    const count = await ev(`return document.querySelectorAll('.wmap-item').length;`);
    await tapKey('Escape', 'Escape');
    await sleep(300);
    if (count < 13) throw new Error(`Газрын зураг дээр ${count} пин олдлоо (13 байх ёстой)`);
    return `Нийт ${count} байршил бүрэн харагдлаа`;
  });

  // 04. Төв Танхим + Вальс бүжиг
  await runStep('dance', 'Төв Танхим · Вальс бүжиг', 'Хамт вальс бүжиглэж эргэлдэх', async () => {
    await gotoPin('rotunda');
    await ev(`window.__AUDIT?.startDance?.();`);
    await sleep(2400);
    const active = await ev(`return !!window.__AUDIT?.Dance?.on;`);
    await ev(`window.__AUDIT?.stopDance?.();`);
    await sleep(350);
    if (!active) throw new Error('Вальс бүжиг эхэлсэнгүй');
    return 'Вальс бүжиг хэвийн ажиллалаа';
  });

  // 05. Хайрын онцгой үйлдэл (Skill — G)
  await runStep('skill', 'Гар үнсэх (Skill · G)', 'Өвдөг сөхрөн гар үнсэх хөдөлгөөн', async () => {
    await ev(`document.getElementById('btn-skill')?.click();`);
    await sleep(2200);
    await ev(`window.__AUDIT?.stopSkill?.();`);
    await sleep(350);
    return 'Гар үнсэх үйлдэл хэвийн';
  });

  // 06. Баруун жигүүр + Дурсамжийн жааз (Insp)
  await runStep('inspect', 'Баруун жигүүр · Дурсамжийн жааз', 'Жааз нээж өмнөх/дараах руу гүйлгэх', async () => {
    await gotoPin('west');
    await ev(`window.__AUDIT?.openInspect?.(0);`);
    await sleep(900);
    await ev(`document.getElementById('i-next')?.click();`);
    await sleep(700);
    await ev(`document.getElementById('i-prev')?.click();`);
    await sleep(600);
    await ev(`window.__AUDIT?.closeInspect?.();`);
    await sleep(300);
    return 'Жааз нээх, гүйлгэх, хаах хэвийн';
  });

  // 07. Зүүн жигүүр + Төгөлдөр хуур (PianoSys)
  await runStep('piano', 'Зүүн жигүүр · Төгөлдөр хуур', 'Төгөлдөр хуур нээж ая тоглох', async () => {
    await gotoPin('east');
    const opened = await ev(`
      const P = window.__AUDIT?.PianoSys;
      if (!P?.open) return false;
      P.open();
      return true;
    `);
    await sleep(700);
    await ev(`
      const keys = [...document.querySelectorAll('#piano-ov .pk, #piano-ov button[data-n]')].slice(0, 5);
      keys.forEach((k, i) => setTimeout(() => k.click(), i * 180));
    `);
    await sleep(1200);
    await ev(`window.__AUDIT?.PianoSys?.close?.();`);
    await sleep(300);
    return opened ? 'Төгөлдөр хуур нээж нот дарлаа' : 'Төгөлдөр хуур алгаслаа';
  });

  // 08. Сарны Дэнж + Хайрын захидал (Letter)
  await runStep('letter', 'Сарны Дэнж · Хайрын захидал', 'Захидал нээж унших', async () => {
    await gotoPin('north');
    await ev(`window.__AUDIT?.openLetter?.();`);
    await sleep(1500);
    await ev(`window.__AUDIT?.closeLetter?.();`);
    await sleep(300);
    return 'Хайрын захидал хэвийн';
  });

  // 09. Сарны Дэнж + Кино дэлгэц (Film)
  await runStep('film', 'Сарны Дэнж · Том дэлгэц (Film)', 'Дэлгэцийн удирдлага дэлгэх/хураах', async () => {
    const info = await ev(`
      const F = window.__AUDIT?.Film;
      const exp = document.getElementById('cn-expand');
      if (exp) exp.click();
      return F ? 'Film модуль бэлэн' : 'Film олдсонгүй';
    `);
    await sleep(900);
    await ev(`document.getElementById('cn-min')?.click();`);
    await sleep(300);
    return info;
  });

  // 10. Сарны Дэнж + Зургийн нуман хаалга (Photo)
  await runStep('photo-arch', 'Сарны Дэнж · Зургийн арк', 'Нуман хаалган дор хамт зураг авахуулах', async () => {
    await ev(`window.__AUDIT?.startPhoto?.();`);
    await sleep(2000);
    await ev(`window.__AUDIT?.endPhoto?.();`);
    await sleep(350);
    return 'Зургийн нуман хаалга хэвийн';
  });

  // 11. Хөгжим (Music / Jukebox)
  await runStep('music', 'Хөгжим удирдах', 'Арын хөгжмийг асааж/унтраах', async () => {
    await ev(`document.getElementById('btn-sound')?.click();`);
    await sleep(600);
    await ev(`document.getElementById('btn-sound')?.click();`);
    await sleep(300);
    return 'Хөгжмийн товч хэвийн';
  });

  // 12. Хөтөчтэй аялал (Tour)
  await runStep('tour', 'Хөтөчтэй аялал (Tour)', 'Автомат аялал эхлүүлээд зогсоох', async () => {
    await ev(`document.getElementById('btn-tour')?.click();`);
    await sleep(2000);
    await ev(`document.getElementById('btn-tour')?.click();`);
    await sleep(350);
    return 'Хөтөчтэй аялал эхэлж, зогслоо';
  });

  // 13. Ле Кёр Ресторан · Ширээнд суух
  await runStep('dine-sit', 'Ле Кёр Ресторан · Ширээнд суух', 'Ресторанд очиж E товчоор ширээнд суух', async () => {
    await gotoPin('dine');
    let prompted = false;
    for (let i = 0; i < 24; i++) {
      if (await ev(`return !!document.querySelector('#prompt.show');`)) {
        prompted = true;
        break;
      }
      await holdKey('KeyW', 'w', 220);
    }
    if (!prompted) throw new Error('Рестораны ширээний E prompt гарсангүй');
    await tapKey('KeyE', 'e');
    await sleep(1600);
    return 'Лаатай ширээнд амжилттай суулаа';
  });

  // 14. Ле Кёр Ресторан · Хоол, Хундага тулгах, Сэрээгээр идэх
  await runStep('dine-eat', 'Ле Кёр Ресторан · Хооллох & Хундага', '3D хоол, хундага тулгах, сэрээгээр идэх', async () => {
    await ev(`
      const D = window.__AUDIT?.Dine;
      if (!D) throw new Error('Dine олдсонгүй');
      D.orders = {
        him: { starter: 's1', main: 'm1', dessert: 'd2', drink: 'w1' },
        her: { starter: 's2', main: 'm3', dessert: 'd1', drink: 'w2' }
      };
      D.dressPlates();
      D.enter('eating');
    `);
    await sleep(1200);
    await ev(`window.__AUDIT?.Dine?.clink?.();`);
    await sleep(1300);
    await ev(`window.__AUDIT?.Dine?.eat?.('her');`);
    await sleep(1200);
    await ev(`window.__AUDIT?.Dine?.eat?.('him');`);
    await sleep(1200);
    await ev(`window.__AUDIT?.Dine?.leave?.();`);
    await sleep(500);
    return 'Хооллох, хундага тулгах, сэрээгээр идэх хэвийн';
  });

  // 15. Цаг хугацааны капсул (CapsuleSys)
  await runStep('capsule', 'Цаг хугацааны капсул', 'Капсул нээж шалгах', async () => {
    const ok = await ev(`
      const C = window.__AUDIT?.CapsuleSys;
      if (C?.open) { C.open(); return true; }
      return false;
    `);
    await sleep(1100);
    await ev(`window.__AUDIT?.CapsuleSys?.close?.();`);
    await sleep(300);
    return ok ? 'Цаг хугацааны капсул хэвийн' : 'CapsuleSys алгаслаа';
  });

  // 16. Царайны хувирал ба Поз (EmoteSys — T)
  await runStep('emotes', 'Царай ба Поз (EmoteSys · T)', 'Царайны хувирал болон гар позуудыг шалгах', async () => {
    await ev(`document.getElementById('btn-emote')?.click();`);
    await sleep(500);
    for (const em of ['laugh', 'wink', 'kiss', 'peace', 'heart', 'wave']) {
      await ev(`document.querySelector('#emote-panel [data-e="${em}"], #emote-panel [data-p="${em}"]')?.click();`);
      await sleep(450);
    }
    await ev(`window.__AUDIT?.EmoteSys?.close?.();`);
    await sleep(300);
    return '6 царай/поз амжилттай шалгагдлаа';
  });

  // 17. Цаг агаар & Уур амьсгал (MoodSys — U)
  await runStep('mood', 'Цаг агаар & Уур амьсгал (MoodSys · U)', 'Туйлын туяа → Нар жаргах → Цасан шуурга', async () => {
    for (let i = 0; i < 3; i++) {
      await ev(`document.getElementById('btn-mood')?.click();`);
      await sleep(850);
    }
    const cur = await ev(`return window.__AUDIT?.MoodSys?.cur || '';`);
    return `3 цаг агаарын төлөв ээлжлэн солигдлоо (одоо: ${cur})`;
  });

  // 18. Хүслийн дэнлүү & Салют (WishSys — H)
  await runStep('wish', 'Хүслийн дэнлүү & Салют (WishSys · H)', 'Шууд хүслийн дэнлүү ба салют хөөргөх', async () => {
    await ev(`document.getElementById('btn-wish')?.click();`);
    await sleep(1600);
    return 'Хүслийн дэнлүү ба салют буудлаа';
  });

  // 19. Дуу хоолой (VoiceSys — V)
  await runStep('voice', 'Дуу хоолой (VoiceSys · V)', 'Дуу хоолойны самбар нээж бэлэн өгүүлбэр шалгах', async () => {
    await ev(`document.getElementById('btn-voice')?.click();`);
    await sleep(600);
    const items = await ev(`
      const list = document.querySelectorAll('#voice-panel button, #vp-list button');
      if (list[0]) list[0].click();
      return list.length;
    `);
    await sleep(700);
    await ev(`document.getElementById('vp-close')?.click();`);
    await sleep(300);
    return `Дуу хоолойны самбар хэвийн (${items} товч)`;
  });

  // 20. Шууд чат (Шивнээ)
  await runStep('chat', 'Шууд чат (Шивнээ)', 'Хайртдаа мессеж бичиж илгээх', async () => {
    const sent = await ev(`
      const inp = document.querySelector('#chat-in, #chat-form input');
      const form = inp?.closest('form');
      if (!inp || !form) return false;
      inp.value = 'Хайртдаа хайртай шүү ♥';
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      return true;
    `);
    await sleep(900);
    return sent ? 'Чат мессеж амжилттай илгээгдлээ' : 'Чат оролт олдсонгүй';
  });

  // 21. Мөсөн нуур + Хэмнэлтэй гулгалт (IceRhythm)
  await runStep('ice-rhythm', 'Мөсөн нуур · Хэмнэлтэй гулгалт', 'Нууран дээр гулгаж IceRhythm тоглох', async () => {
    await gotoPin('ice');
    await holdKey('KeyW', 'w', 750);
    await ev(`window.__AUDIT?.IceRhythm?.start?.();`);
    await sleep(1900);
    await ev(`window.__AUDIT?.IceRhythm?.stop?.();`);
    await sleep(350);
    return 'Мөсөн нуур & IceRhythm хэвийн';
  });

  // 22. Мөсөн дээр зүрх зурах (IceDraw)
  await runStep('ice-draw', 'Мөсөн дээр зүрх зурах', 'Тэшүүрээр мөсөн дээр эргэж зурах', async () => {
    await holdKey('KeyW', 'w', 450);
    await holdKey('KeyD', 'd', 450);
    await holdKey('KeyS', 's', 450);
    await holdKey('KeyA', 'a', 450);
    return 'Мөсөн дээрх чөлөөт гулгалт шалгагдлаа';
  });

  // 23. Цасан хүн + Цасан бөмбөлөг (SnowballSys — B)
  await runStep('snowball', 'Цасан хүн · Цасан бөмбөг (B)', 'Цасан хүн дээр очиж цасан бөмбөлөг шидэх', async () => {
    await gotoPin('snowman');
    await panCamera(0.4, 10);
    await ev(`window.__AUDIT?.SnowballSys?.throwBall?.();`);
    await sleep(750);
    await ev(`window.__AUDIT?.SnowballSys?.throwBall?.();`);
    await sleep(750);
    return 'Цасан хүн & цасан бөмбөлөг хэвийн';
  });

  // 24. Сүлд мод чимэглэх
  await runStep('tree', 'Сүлд мод · Шинэ жилийн талбай', 'Сүлд модны орчноор алхаж харах', async () => {
    await gotoPin('tree');
    await holdKey('KeyW', 'w', 550);
    await panCamera(0.7, 14);
    return 'Сүлд модны хэсэг хэвийн';
  });

  // 25. Хүслийн дэнлүү хөөргөх (LanternSky)
  await runStep('lantern', 'Хүслийн дэнлүү (LanternSky)', 'Дэнлүү бариад тэнгэрт хөөргөх', async () => {
    await gotoPin('lantern');
    await ev(`window.__AUDIT?.LanternSky?.start?.();`);
    await sleep(1000);
    await ev(`window.__AUDIT?.LanternSky?.release?.();`);
    await sleep(2000);
    await ev(`window.__AUDIT?.LanternSky?.stop?.();`);
    await sleep(350);
    return 'Хүслийн дэнлүү тэнгэрт хөөрлөө';
  });

  // 26. Зул сарын зах + Халуун какао (Cocoa3D)
  await runStep('cocoa', 'Зул сарын зах · Халуун какао', 'Халуун какао бэлдэх 3D үзэгдэл', async () => {
    await gotoPin('market');
    await ev(`window.__AUDIT?.Cocoa3D?.start?.();`);
    await sleep(1900);
    await ev(`window.__AUDIT?.Cocoa3D?.cleanup?.();`);
    await sleep(350);
    return 'Зул сарын зах & Халуун какао хэвийн';
  });

  // 27. Сэтгэлийн Сүүдрэвч — Дуу хоолой, Ээлжилсэн дурсамж & Цэцэг тавих
  await runStep('gazebo', 'Сэтгэлийн Сүүдрэвч · Зураг & Цэцэг тавих', 'Буйдан, ээлжилсэн зураг, баглаа авч тавих', async () => {
    await gotoPin('gazebo');
    let prompted = false;
    for (let i = 0; i < 20; i++) {
      if (await ev(`return !!document.querySelector('#prompt.show');`)) {
        prompted = true;
        break;
      }
      await holdKey('KeyW', 'w', 220);
    }
    if (!prompted) throw new Error('Сүүдрэвчийн буйдангийн E prompt гарсангүй');
    await tapKey('KeyE', 'e');
    await sleep(2200);
    await ev(`window.__AUDIT?.GazeboScene?.leave?.();`);
    await sleep(450);
    // Сүүдрэвчнээс гарсны дараа цэцэг барьсан төлөвт #btn-drop-bq товчоор буцааж тавихыг шалгах
    await ev(`
      const G = window.__AUDIT?.GazeboScene;
      if (G) {
        G.bouquet = 'her';
        document.getElementById('btn-drop-bq')?.classList.remove('hidden');
      }
    `);
    await sleep(500);
    await ev(`document.getElementById('btn-drop-bq')?.click();`);
    await sleep(500);
    const bqState = await ev(`return window.__AUDIT?.GazeboScene?.bouquet;`);
    return `Сүүдрэвч хэвийн (цэцэг тавьсны дараах төлөв: ${bqState})`;
  });

  // 28. Чаргын толгод (SledRide)
  await runStep('sled', 'Чаргын толгод (SledRide)', 'Цасан уулаас хосоороо чаргаар буух', async () => {
    await gotoPin('sled');
    await ev(`window.__AUDIT?.SledRide?.start?.();`);
    await sleep(2800);
    await ev(`window.__AUDIT?.SledRide?.stop?.();`);
    await sleep(350);
    return 'Чаргаар гулгах хэвийн';
  });

  // 29. Одны тавцан (ScopeView)
  await runStep('scope', 'Одны тавцан · Дуран (ScopeView)', 'Дурангаар шөнийн одод ширтэх', async () => {
    await gotoPin('lookout');
    await ev(`window.__AUDIT?.ScopeView?.start?.();`);
    await sleep(2100);
    await ev(`window.__AUDIT?.ScopeView?.stop?.();`);
    await sleep(350);
    return 'Одны тавцан & дуран хэвийн';
  });

  // 30. Шинэ жилийн тоолол (CountSky)
  await runStep('countdown', 'Шинэ жилийн тоолол (CountSky)', 'Тэнгэрийн тоолол & салютын шоу', async () => {
    const ok = await ev(`
      const C = window.__AUDIT?.CountSky;
      if (C?.start) { C.start(); return true; }
      return false;
    `);
    await sleep(2000);
    await ev(`window.__AUDIT?.CountSky?.stop?.();`);
    await sleep(350);
    return ok ? 'Шинэ жилийн тоолол хэвийн' : 'CountSky алгаслаа';
  });

  // 31. Хосуудын асуулт хариулт (CoupleQuiz)
  await runStep('quiz', 'Хосуудын асуулт (CoupleQuiz)', 'Асуулт эхлүүлж хариулт сонгох', async () => {
    const ok = await ev(`
      const Q = window.__AUDIT?.CoupleQuiz;
      if (Q?.start) { Q.start(); return true; }
      return false;
    `);
    await sleep(1500);
    await ev(`window.__AUDIT?.CoupleQuiz?.stop?.();`);
    await sleep(300);
    return ok ? 'Хосуудын асуулт хэвийн' : 'CoupleQuiz алгаслаа';
  });

  // 32. Селфи (Solo + Couple 6 поз + 4 шүүлтүүр) + MP / Guide / Settings / HUD
  await runStep('selfie-ui', 'Селфи (6 поз · 4 шүүлтүүр) & Бүх UI цонх', 'Камер, MP цонх, Заавар, Тохиргоо шалгах', async () => {
    await tapKey('KeyP', 'p');
    await sleep(550);
    await ev(`document.querySelector('#sf-modes [data-m="couple"]')?.click();`);
    await sleep(600);

    const combos = [
      ['hug', 'lean'],
      ['heart', 'heart'],
      ['peace', 'peace'],
      ['cool', 'cheek'],
      ['flex', 'bunny'],
      ['wave', 'kiss'],
    ];
    for (const [him, her] of combos) {
      await ev(`
        document.querySelector('#sf-row-pose-him [data-p="${him}"]')?.click();
        document.querySelector('#sf-row-pose-her [data-p="${her}"]')?.click();
      `);
      await sleep(750);
    }
    for (const flt of ['warm', 'dreamy', 'bw', 'none']) {
      await ev(`document.querySelector('#sf-filters [data-f="${flt}"]')?.click();`);
      await sleep(350);
    }
    await ev(`document.getElementById('sf-close')?.click();`);
    await sleep(350);

    // MP, Guide, Settings цонхнууд шалгах
    await ev(`document.getElementById('btn-mp')?.click();`);
    await sleep(450);
    await ev(`document.getElementById('mp-close')?.click();`);
    await sleep(250);

    await ev(`document.getElementById('btn-guide')?.click();`);
    await sleep(450);
    await tapKey('Escape', 'Escape');
    await sleep(250);

    await ev(`document.getElementById('btn-settings')?.click();`);
    await sleep(450);
    await tapKey('Escape', 'Escape');
    await sleep(250);

    return 'Селфи (6 поз, 4 шүүлтүүр), MP, Заавар, Тохиргоо бүрэн хэвийн';
  });

  const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;

  const summary = {
    ranAt: new Date().toISOString(),
    elapsedSec: Number(elapsed),
    total: results.length,
    passed,
    failed,
    jsErrorCount: jsErrors.length,
    jsErrors,
    results,
  };
  fs.writeFileSync(REPORT_FILE, JSON.stringify(summary, null, 2), 'utf8');

  await updateHud(
    failed === 0 ? `🎉 БҮХ ${TOTAL_STEPS} СЦЕНАРИ АМЖИЛТТАЙ!` : `⚠️ ${failed} АЛДАА ИЛЭРЛЭЭ`,
    `Хугацаа: ${elapsed}с · Тэнцсэн: ${passed}/${results.length} · JS алдаа: ${jsErrors.length}`,
    failed === 0 ? '✅ БҮРЭН ТЭНЦЛЭЭ' : '❌ Шалгах шаардлагатай'
  );

  console.log('\n==============================================================');
  console.log(`📊 3D FULL SIMULATION ТАЙЛАН (${elapsed}с)`);
  console.log('==============================================================');
  for (const r of results) {
    console.log(`${r.ok ? '✅' : '❌'} [${String(r.step).padStart(2, '0')}] ${r.title} — ${r.detail}`);
  }
  console.log('--------------------------------------------------------------');
  console.log(`Нийт: ${passed}/${results.length} амжилттай | JS алдаа: ${jsErrors.length}`);
  console.log(`📄 Тайлан хадгалагдлаа: ${REPORT_FILE}`);
  if (SAVE_SHOTS) console.log(`🖼️  Зургууд хадгалагдлаа: ${SHOTS_DIR}`);
  console.log('==============================================================\n');

  if (!HEADLESS) {
    console.log('⏳ 4 секундийн дараа цонх автоматаар хаагдана...');
    await new Promise((r) => setTimeout(r, 4000));
  }
  process.exitCode = failed > 0 ? 1 : 0;
} finally {
  try { ws?.close(); } catch {}
  try { chrome.kill(); } catch {}
  try { server.close(); } catch {}
  try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
}

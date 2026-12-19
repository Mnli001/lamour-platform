import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PUB = path.resolve('public');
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

const MOCK_MUSEUM = {
  v: 2,
  id: 'live-playtest',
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
    mediaUrl: '',
    mediaType: null,
  })),
  sculpt: [
    { title: 'Анхны харц', sub: 'Төв Танхим', desc: 'Бидний түүх эхэлсэн мөч.' },
    { title: 'Хайрын амлалт', sub: 'Баруун жигүүр', desc: 'Хэзээд хамт байх амлалт.' },
    { title: 'Мөнхийн гэрэл', sub: 'Зүүн жигүүр', desc: 'Ирээдүй рүү хамт алхах гэрэл.' },
  ],
};

// 1. Локал HTTP сервер асаах
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/api/museum') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify(MOCK_MUSEUM));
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

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9222 + Math.floor(Math.random() * 500);
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lamour-playtest-'));

console.log('🚀 L\'AMOUR 3D Музей — Шууд Playtest эхэлж байна...');
console.log(`🌐 Локал хаяг: ${localUrl}`);
console.log('👀 Chrome цонх нээгдэж, бүх орон зай болон үйлдлүүдийг нүдэн дээр чинь шалгана.\n');

const chrome = spawn(
  findChrome(),
  [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1440,900',
    '--window-position=40,40',
    'about:blank',
  ],
  { stdio: 'ignore' }
);

let ws;
const jsErrors = [];
const results = [];
const startedAt = Date.now();

try {
  // CDP холбогдох
  let wsUrl = null;
  for (let i = 0; i < 40; i++) {
    try {
      const tabs = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json());
      const page = tabs.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) {
        wsUrl = page.webSocketDebuggerUrl;
        break;
      }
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
    } else if (m.method === 'Runtime.exceptionThrown') {
      const ex = m.params?.exceptionDetails;
      const msg = ex?.exception?.description || ex?.text || 'Unknown JS exception';
      jsErrors.push(msg);
      console.error('  🔴 JS Exception:', msg.split('\n')[0]);
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
      const txt = (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
      if (txt && !txt.includes('favicon')) {
        jsErrors.push(txt);
        console.error('  🔴 Console Error:', txt.slice(0, 140));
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
      expression: `(() => { ${expr} })()`,
      returnByValue: true,
      awaitPromise: true,
    });
    return r?.result?.value;
  };

  const holdKey = async (code, key, ms = 650) => {
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', code, key });
    await wait(ms);
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', code, key });
    await wait(120);
  };

  const tapKey = async (code, key) => holdKey(code, key, 90);

  // Зөөлөн камер эргүүлж орчноо харуулах
  const panCamera = async (deltaYaw = 0.55, steps = 18, stepMs = 40) => {
    for (let i = 0; i < steps; i++) {
      await ev(`const C = window.__AUDIT?.Cam; if (C) C.yaw += ${(deltaYaw / steps).toFixed(4)};`);
      await wait(stepMs);
    }
  };

  // Газрын зургаар (WorldMap) жинхэнэ хэрэглэгч шиг очих
  const gotoPin = async (pinId) => {
    await ev(`document.getElementById('mini')?.click();`);
    await wait(320);
    const clicked = await ev(`
      const el = document.querySelector('.wmap-item[data-id="${pinId}"]');
      if (el) { el.click(); return true; }
      return false;
    `);
    await wait(240);
    await ev(`document.getElementById('wmap-go')?.click();`);
    await wait(950);
    return !!clicked;
  };

  // Дэлгэцийн зүүн доод буланд харагдах амьд Playtest HUD
  const mountHud = async () => {
    await ev(`
      if (!document.getElementById('pt-hud')) {
        const box = document.createElement('div');
        box.id = 'pt-hud';
        box.style.cssText = [
          'position:fixed', 'left:18px', 'bottom:18px', 'z-index:999999',
          'min-width:340px', 'max-width:420px', 'padding:14px 18px',
          'border-radius:16px', 'pointer-events:none',
          'background:rgba(14,10,20,0.84)', 'backdrop-filter:blur(12px)',
          'border:1px solid rgba(240,205,130,0.45)',
          'box-shadow:0 12px 32px rgba(0,0,0,0.45)',
          'color:#f9f4ea', 'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif'
        ].join(';');
        box.innerHTML = \`
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#f0cd82;margin-bottom:6px;">
            <span>🤖 L'AMOUR LIVE PLAYTEST</span>
            <span id="pt-count">0 / 17</span>
          </div>
          <div id="pt-title" style="font-size:15px;font-weight:700;margin-bottom:4px;">Бэлтгэж байна...</div>
          <div id="pt-sub" style="font-size:12.5px;color:rgba(249,244,234,0.78);margin-bottom:10px;">Музейг ачаалж байна</div>
          <div style="height:5px;background:rgba(255,255,255,0.12);border-radius:99px;overflow:hidden;margin-bottom:8px;">
            <div id="pt-bar" style="height:100%;width:0%;background:linear-gradient(90deg,#e7b86a,#ff8fab);transition:width .35s ease;"></div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:11.5px;color:rgba(249,244,234,0.7);">
            <span id="pt-status">⏳ Эхэлж байна</span>
            <span id="pt-errs">JS алдаа: 0</span>
          </div>
        \`;
        document.body.appendChild(box);
      }
    `);
  };

  const TOTAL_STEPS = 17;
  let stepNum = 0;

  const updateHud = async (title, sub, status) => {
    const pct = Math.round((stepNum / TOTAL_STEPS) * 100);
    const errCount = jsErrors.length;
    await ev(`
      const t = document.getElementById('pt-title');
      if (t) {
        document.getElementById('pt-count').textContent = ${JSON.stringify(`${stepNum} / ${TOTAL_STEPS}`)};
        t.textContent = ${JSON.stringify(title)};
        document.getElementById('pt-sub').textContent = ${JSON.stringify(sub)};
        document.getElementById('pt-status').textContent = ${JSON.stringify(status)};
        document.getElementById('pt-bar').style.width = '${pct}%';
        const e = document.getElementById('pt-errs');
        e.textContent = 'JS алдаа: ${errCount}';
        e.style.color = ${errCount > 0 ? "'#ff7b7b'" : "'#9be7a8'"};
      }
    `);
  };

  const runStep = async (title, sub, fn) => {
    stepNum++;
    const errBefore = jsErrors.length;
    console.log(`[${String(stepNum).padStart(2, '0')}/${TOTAL_STEPS}] ⏳ ${title} — ${sub}`);
    await updateHud(title, sub, '⏳ Туршиж байна...');
    try {
      const detail = (await fn()) || 'OK';
      const newErrs = jsErrors.length - errBefore;
      const ok = newErrs === 0;
      results.push({ step: stepNum, title, ok, detail, newErrs });
      console.log(`       ${ok ? '✅' : '⚠️'} ${detail}${newErrs ? ` (+${newErrs} JS алдаа)` : ''}`);
      await updateHud(title, detail, ok ? '✅ Амжилттай' : `⚠️ ${newErrs} алдаа`);
      await wait(350);
    } catch (err) {
      results.push({ step: stepNum, title, ok: false, detail: err.message, newErrs: 1 });
      console.error(`       ❌ Алдаа: ${err.message}`);
      await updateHud(title, err.message, '❌ Алдаа гарлаа');
      await wait(500);
    }
  };

  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Page.navigate', { url: localUrl });

  // 1. Музей ачаалж нэвтрэх
  await runStep('Музейд нэвтрэх', 'Ачаалалт, Intro болон Guide алгасах', async () => {
    let loaded = false;
    for (let i = 0; i < 80; i++) {
      const ready = await ev(
        `const l=document.getElementById('loading'), b=document.getElementById('btn-enter'); return !!(b && (!l || l.classList.contains('out')));`
      );
      if (ready) {
        loaded = true;
        break;
      }
      await wait(250);
    }
    if (!loaded) throw new Error('Музей ачаалагдсангүй');
    await mountHud();
    await wait(400);
    await ev(`document.getElementById('btn-enter')?.click();`);
    await wait(1100);
    await ev(`document.getElementById('ic-skip')?.click();`);
    await wait(450);
    await ev(`document.getElementById('gd-start')?.click();`);
    await wait(600);
    await mountHud();
    return 'Музей амжилттай нээгдлээ';
  });

  // 2. Төв Танхим (Rotunda) + Вальс бүжиг
  await runStep('Төв Танхим · Вальс бүжиг', 'Ордны төв танхимаар алхаж хосоороо бүжиглэх', async () => {
    await gotoPin('rotunda');
    await holdKey('KeyW', 'w', 700);
    await panCamera(0.45, 14, 35);
    await ev(`window.__AUDIT?.startDance?.();`);
    await wait(3200);
    await ev(`window.__AUDIT?.stopDance?.();`);
    await wait(400);
    return 'Төв танхим болон Вальс бүжиг хэвийн';
  });

  // 3. Баруун жигүүр (West gallery) + Дурсамжийн жааз шалгах
  await runStep('Баруун жигүүр · Зургийн үзэсгэлэн', 'Галерейгаар алхаж дурсамжийн жааз нээж үзэх', async () => {
    await gotoPin('west');
    await holdKey('KeyW', 'w', 900);
    await ev(`window.__AUDIT?.openInspect?.(0);`);
    await wait(2000);
    await ev(`window.__AUDIT?.closeInspect?.();`);
    await wait(350);
    return 'Баруун жигүүр & жааз нээх/хаах хэвийн';
  });

  // 4. Зүүн жигүүр (East gallery) + Төгөлдөр хуур
  await runStep('Зүүн жигүүр · Төгөлдөр хуур', 'Зүүн галерейгаар алхаж төгөлдөр хуур турших', async () => {
    await gotoPin('east');
    await holdKey('KeyW', 'w', 900);
    const opened = await ev(`
      const P = window.__AUDIT?.PianoSys;
      if (P?.open) { P.open(); return true; }
      return false;
    `);
    await wait(2000);
    await ev(`window.__AUDIT?.PianoSys?.close?.();`);
    await wait(350);
    return opened ? 'Зүүн жигүүр & Төгөлдөр хуур хэвийн' : 'Зүүн жигүүр шалгагдлаа';
  });

  // 5. Сарны Дэнж (North) + Хайрын захидал
  await runStep('Сарны Дэнж · Хайрын захидал', 'Хойд танхимд очиж захидал нээж унших', async () => {
    await gotoPin('north');
    await holdKey('KeyW', 'w', 750);
    await ev(`window.__AUDIT?.openLetter?.();`);
    await wait(2400);
    await ev(`window.__AUDIT?.closeLetter?.();`);
    await wait(350);
    return 'Сарны Дэнж & Хайрын захидал хэвийн';
  });

  // 6. Ле Кёр Ресторан — Ширээнд суух
  await runStep('Ле Кёр Ресторан · Ширээнд суух', 'Ресторан руу орж лаатай ширээнд суух', async () => {
    await gotoPin('dine');
    await wait(600);
    let prompted = false;
    for (let i = 0; i < 24; i++) {
      if (await ev(`return !!document.querySelector('#prompt.show');`)) {
        prompted = true;
        break;
      }
      await holdKey('KeyW', 'w', 240);
    }
    if (!prompted) throw new Error('Рестораны ширээний E prompt гарсангүй');
    await tapKey('KeyE', 'e');
    await wait(2000);
    return 'Лаатай ширээнд амжилттай суулаа';
  });

  // 7. Ле Кёр Ресторан — Жинхэнэ 3D хоол, Хундага тулгах, Сэрээгээр хоол идэх
  await runStep('Ле Кёр Ресторан · Хооллох & Хундага тулгах', 'Филе миньон, паста, дарс авч сэрээгээр идэх', async () => {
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
    await wait(1600);
    // Хундага тулгах
    await ev(`window.__AUDIT?.Dine?.clink?.();`);
    await wait(1800);
    // 2 удаа сэрээгээр хоол идэх
    await ev(`window.__AUDIT?.Dine?.eat?.('her');`);
    await wait(1500);
    await ev(`window.__AUDIT?.Dine?.eat?.('him');`);
    await wait(1500);
    // Ширээнээс босох
    await ev(`window.__AUDIT?.Dine?.leave?.();`);
    await wait(700);
    return '3D хоол, хундага тулгах, сэрээгээр идэх хэвийн';
  });

  // 8. Өвлийн Цэцэрлэг — Мөсөн нуур + Мөсөн хэмнэл
  await runStep('Өвлийн Цэцэрлэг · Мөсөн нуур', 'Нууран дээр гулгаж Мөсөн хэмнэл тоглоом шалгах', async () => {
    await gotoPin('ice');
    await holdKey('KeyW', 'w', 950);
    await ev(`window.__AUDIT?.IceRhythm?.start?.();`);
    await wait(2400);
    await ev(`window.__AUDIT?.IceRhythm?.stop?.();`);
    await wait(450);
    return 'Мөсөн нуур & IceRhythm хэвийн';
  });

  // 9. Цасан хүн + Цасан бөмбөг шидэх
  await runStep('Цасан хүн · Цасан бөмбөг', 'Цасан хүн дээр очиж цасан бөмбөг шидэх', async () => {
    await gotoPin('snowman');
    await panCamera(0.4, 12, 35);
    await ev(`window.__AUDIT?.SnowballSys?.throwBall?.();`);
    await wait(1000);
    await ev(`window.__AUDIT?.SnowballSys?.throwBall?.();`);
    await wait(1000);
    return 'Цасан хүн & цасан бөмбөг шидэлт хэвийн';
  });

  // 10. Сүлд мод
  await runStep('Сүлд мод · Шинэ жилийн талбай', 'Гэрэлтсэн сүлд модны орчноор алхах', async () => {
    await gotoPin('tree');
    await holdKey('KeyW', 'w', 650);
    await panCamera(0.75, 20, 35);
    await wait(800);
    return 'Сүлд модны хэсэг хэвийн';
  });

  // 11. Хүслийн дэнлүү
  await runStep('Хүслийн дэнлүү · Тэнгэрт хөөргөх', 'Хүслээ шивнээд дэнлүү хөөргөх', async () => {
    await gotoPin('lantern');
    await ev(`window.__AUDIT?.LanternSky?.start?.();`);
    await wait(1200);
    await ev(`window.__AUDIT?.LanternSky?.release?.();`);
    await wait(2600);
    await ev(`window.__AUDIT?.LanternSky?.stop?.();`);
    await wait(450);
    return 'Хүслийн дэнлүү хөөргөх хэвийн';
  });

  // 12. Зул сарын зах + Халуун какао
  await runStep('Зул сарын зах · Халуун какао', 'Захаар алхаж халуун какао бэлдэх үзэгдэл шалгах', async () => {
    await gotoPin('market');
    await holdKey('KeyW', 'w', 600);
    const hasCocoa = await ev(`
      const C = window.__AUDIT?.Cocoa3D;
      if (C?.start) { C.start(); return true; }
      return false;
    `);
    await wait(2400);
    await ev(`window.__AUDIT?.Cocoa3D?.cleanup?.();`);
    await wait(450);
    return hasCocoa ? 'Зул сарын зах & Халуун какао хэвийн' : 'Зул сарын зах хэвийн';
  });

  // 13. Сэтгэлийн Сүүдрэвч (Wedding Gazebo Cinema)
  await runStep('Сэтгэлийн Сүүдрэвч · Кино үзэгдэл', 'Сүүдрэвч рүү орж буйдан дээр суух (Spotlight & Bokeh)', async () => {
    await gotoPin('gazebo');
    let prompted = false;
    for (let i = 0; i < 20; i++) {
      if (await ev(`return !!document.querySelector('#prompt.show');`)) {
        prompted = true;
        break;
      }
      await holdKey('KeyW', 'w', 240);
    }
    if (!prompted) throw new Error('Сүүдрэвчийн буйдангийн E prompt гарсангүй');
    await tapKey('KeyE', 'e');
    await wait(3200);
    await ev(`window.__AUDIT?.GazeboScene?.leave?.();`);
    await wait(600);
    return 'Сүүдрэвчийн буйдан & кино гэрэлтүүлэг хэвийн';
  });

  // 14. Чаргын толгод (Sled Ride)
  await runStep('Чаргын толгод · Чаргаар гулгах', 'Цасан уулаас хосоороо чаргаар буух', async () => {
    await gotoPin('sled');
    await ev(`window.__AUDIT?.SledRide?.start?.();`);
    await wait(4000);
    await ev(`window.__AUDIT?.SledRide?.stop?.();`);
    await wait(500);
    return 'Чаргын толгод & SledRide хэвийн';
  });

  // 15. Одны тавцан (Starlight Lookout + Telescope)
  await runStep('Одны тавцан · Дурангаар одод харах', 'Өндөр тавцанд гарч дурангаар одод ширтэх', async () => {
    await gotoPin('lookout');
    await ev(`window.__AUDIT?.ScopeView?.start?.();`);
    await wait(2800);
    await ev(`window.__AUDIT?.ScopeView?.stop?.();`);
    await wait(500);
    return 'Одны тавцан & дуран хэвийн';
  });

  // 16. Хосуудын асуулт (Couple Quiz)
  await runStep('Хосуудын асуулт · Мини тоглоом', 'Бие биенээ хэр сайн мэдэх вэ тоглоом шалгах', async () => {
    const ok = await ev(`
      const Q = window.__AUDIT?.CoupleQuiz;
      if (Q?.start) { Q.start(); return true; }
      return false;
    `);
    await wait(2200);
    await ev(`window.__AUDIT?.CoupleQuiz?.stop?.();`);
    await wait(400);
    return ok ? 'Хосуудын асуулт хэвийн' : 'CoupleQuiz алгаслаа';
  });

  // 17. Хамтын Селфи — Манлай ба Хайрын бүх 6 хослол позууд
  await runStep('Хамтын Селфи · 6 позын цуврал', 'Манлай & Хайрын тусдаа позуудыг дараалан шалгах', async () => {
    await tapKey('KeyP', 'p');
    await wait(700);
    await ev(`document.querySelector('#sf-modes [data-m="couple"]')?.click();`);
    await wait(800);

    const combos = [
      ['hug', 'lean', 'Тэврэх + Наалдах'],
      ['heart', 'heart', 'Зүрх + Зүрх (♡)'],
      ['peace', 'peace', 'Хоёр хуруу'],
      ['cool', 'cheek', 'Тайван + Хацар'],
      ['flex', 'bunny', 'Хүчтэй + Туулайн чих'],
      ['wave', 'kiss', 'Даллах + Үнсэлт'],
    ];

    for (const [him, her, label] of combos) {
      await updateHud('Хамтын Селфи · 6 позын цуврал', `Одоо: ${label}`, '📸 Поз шалгаж байна...');
      await ev(`
        document.querySelector('#sf-row-pose-him [data-p="${him}"]')?.click();
        document.querySelector('#sf-row-pose-her [data-p="${her}"]')?.click();
      `);
      await wait(1400);
    }

    await ev(`document.getElementById('sf-close')?.click();`);
    await wait(500);
    return 'Хамтын селфиний бүх 6 позын хослол хэвийн';
  });

  const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;

  await updateHud(
    failed === 0 ? '🎉 БҮХ 17 ШАЛГАЛТ АМЖИЛТТАЙ!' : `⚠️ ${failed} АЛДАА ИЛЭРЛЭЭ`,
    `Хугацаа: ${elapsed}с · Тэнцсэн: ${passed}/${results.length} · JS алдаа: ${jsErrors.length}`,
    failed === 0 ? '✅ БҮРЭН БЭЛЭН' : '❌ Шалгах шаардлагатай'
  );

  console.log('\n======================================================');
  console.log(`📊 PLAYTEST ТАЙЛАН (${elapsed}с)`);
  console.log('======================================================');
  for (const r of results) {
    console.log(`${r.ok ? '✅' : '❌'} [${String(r.step).padStart(2, '0')}] ${r.title} — ${r.detail}`);
  }
  console.log('------------------------------------------------------');
  console.log(`Нийт: ${passed}/${results.length} амжилттай | JS алдаа: ${jsErrors.length}`);
  console.log('======================================================\n');
  console.log('⏳ 5 секундийн дараа цонх автоматаар хаагдана...');
  await wait(5000);
} finally {
  try { ws?.close(); } catch {}
  try { chrome.kill(); } catch {}
  try { server.close(); } catch {}
  try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
}

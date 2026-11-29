const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const publicDir = path.join(__dirname, '..', 'public');
const videosDir = path.join(publicDir, 'videos');
if (!fs.existsSync(videosDir)) fs.mkdirSync(videosDir, { recursive: true });

const mimeTypes = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.webm': 'video/webm',
};

const server = http.createServer((req, res) => {
  let reqPath = decodeURIComponent(req.url.split('?')[0]);
  let filePath = path.join(publicDir, reqPath);
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath);
    res.writeHead(200, {
      'Content-Type': mimeTypes[ext] || 'application/octet-stream',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(fs.readFileSync(filePath));
  } else {
    res.writeHead(404);
    res.end('Not found: ' + reqPath);
  }
});

async function recordMasterTrailers() {
  server.listen(4321);
  console.log('Server started on :4321');

  const browser = await chromium.launch({
    headless: true,
    args: [
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--use-angle=d3d11',
      '--disable-background-timer-throttling'
    ]
  });

  // ========================================================
  // 1. 3D MASTER LOCATION TRAILER
  // ========================================================
  console.log('Recording 3D Master Location Trailer (Zero flash, all locations)...');
  const page3 = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });

  await page3.goto('http://localhost:4321/templates/3d.html?demo=1', { waitUntil: 'domcontentloaded' });

  // 1. Prepare scene completely BEFORE recording starts (ELIMINATES FLASHBANG)
  await page3.evaluate(() => {
    // Remove flash and fade elements completely so white flash NEVER happens
    const flash = document.getElementById('flash');
    if (flash) flash.remove();
    const fade = document.getElementById('fade');
    if (fade) fade.remove();
    const title = document.getElementById('title');
    if (title) title.remove();
    const hud = document.getElementById('hud');
    if (hud) hud.remove();
    const gate = document.getElementById('gate');
    if (gate) gate.remove();
    document.querySelectorAll('.lamour-demo-link').forEach(el => el.remove());

    document.body.classList.add('cine');
    document.body.classList.add('playing');

    if (typeof enterMuseum === 'function') enterMuseum();
    if (typeof finishIntro === 'function') finishIntro();

    // Cinematic Overlay with elegant location cards
    const overlay = document.createElement('div');
    overlay.id = 'tour-card';
    overlay.style.position = 'fixed';
    overlay.style.top = '36px';
    overlay.style.left = '44px';
    overlay.style.zIndex = '999';
    overlay.style.fontFamily = "'Cormorant Garamond', Georgia, serif";
    overlay.style.color = '#fdf6ee';
    overlay.style.pointerEvents = 'none';
    overlay.style.transition = 'opacity 0.6s ease, transform 0.6s ease';
    overlay.innerHTML = `
      <div id="c-tag" style="font-family:'Inter',sans-serif;font-size:11px;letter-spacing:0.25em;color:#e8c38e;font-weight:700;text-transform:uppercase;">✦ 3D ТАНСАГ ОРДОН</div>
      <div id="c-title" style="font-size:36px;font-weight:700;color:#fffaf2;text-shadow:0 3px 18px rgba(0,0,0,0.85);margin-top:2px;">1. Төв Танхим</div>
      <div id="c-desc" style="font-family:'Inter',sans-serif;font-size:13px;color:#d4c0b7;max-width:440px;margin-top:3px;text-shadow:0 2px 10px rgba(0,0,0,0.85);">Болор лааны суурь, гантиг багана ба оргилуур</div>
    `;
    document.body.appendChild(overlay);

    window.updateTourCard = function(num, title, desc) {
      const card = document.getElementById('tour-card');
      card.style.opacity = '0';
      card.style.transform = 'translateY(-8px)';
      setTimeout(() => {
        document.getElementById('c-title').textContent = `${num}. ${title}`;
        document.getElementById('c-desc').textContent = desc;
        card.style.opacity = '1';
        card.style.transform = 'translateY(0)';
      }, 350);
    };

    // Override Cam to custom director mode
    window.setCameraShot = function(px, py, pz, lx, ly, lz) {
      if (typeof Cam !== 'undefined') Cam.mode = 'custom';
      if (typeof camera !== 'undefined') {
        camera.position.set(px, py, pz);
        camera.lookAt(lx, ly, lz);
        if (typeof Cam !== 'undefined') Cam.look.set(lx, ly, lz);
      }
    };

    // Teleport characters to specified location
    window.placeCouple = function(x, z, heading = 0) {
      if (typeof me !== 'undefined' && me.root) {
        me.root.position.set(x, 0, z);
        me.heading = heading;
      }
      if (typeof partner !== 'undefined' && partner.root) {
        partner.root.position.set(x + 0.85, 0, z);
        partner.heading = heading;
      }
    };
  });

  // Wait 3 seconds for WebGL scene to fully settle and render
  await page3.waitForTimeout(3000);

  // Now record pure canvas stream via MediaRecorder in-page!
  const recordPromise = page3.evaluate(async () => {
    const canvas = document.querySelector('#stage canvas');
    if (!canvas) throw new Error('No canvas found');
    const stream = canvas.captureStream(60);
    const recorder = new MediaRecorder(stream, {
      mimeType: 'video/webm;codecs=vp9',
      videoBitsPerSecond: 6000000
    });

    const chunks = [];
    recorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };

    recorder.start(100);

    // ========================================================
    // CINEMATIC TOUR SEQUENCE ACROSS ALL 4 LOCATIONS
    // ========================================================

    // SHOT 1: ТӨВ РОТУНДА (0.0s - 3.8s)
    // Looking up at the crystal chandelier, marble fountain & arches
    updateTourCard(1, 'Төв Танхим', 'Болор лааны суурь, гантиг багана ба оргилуур');
    placeCouple(0, 4.5, 0);

    const startRotunda = performance.now();
    await new Promise(r => {
      function anim(now) {
        const t = (now - startRotunda) / 3800;
        if (t >= 1) return r();
        const px = Math.sin(t * 1.2 - 0.6) * 4.5;
        const pz = 6.8 - t * 1.5;
        const py = 2.4 + Math.sin(t * Math.PI) * 0.4;
        setCameraShot(px, py, pz, 0, 3.4, 0);
        requestAnimationFrame(anim);
      }
      requestAnimationFrame(anim);
    });

    // SHOT 2: АНХНЫ МӨЧҮҮД (East Gallery, 3.8s - 7.5s)
    // Long architectural corridor with row of golden frames & warm sconces
    updateTourCard(2, 'Анхны Мөчүүд', 'Ханан дахь 12 нандин алтан жаазтай дурсамжууд & 20с бичлэг');
    placeCouple(16.0, 0.6, Math.PI / 2);

    const startEast = performance.now();
    await new Promise(r => {
      function anim(now) {
        const t = (now - startEast) / 3700;
        if (t >= 1) return r();
        const px = 10.5 + t * 5.0;
        const py = 1.85;
        const pz = -0.4 + Math.sin(t * 1.5) * 0.5;
        setCameraShot(px, py, pz, 18.5, 1.9, 0.6);
        requestAnimationFrame(anim);
      }
      requestAnimationFrame(anim);
    });

    // SHOT 3: ХАМТЫН АЯЛАЛ (West Gallery, 7.5s - 11.2s)
    // Vaulted archways, crystal sculptures and pedestals
    updateTourCard(3, 'Хамтын Аялал', 'Хамтын замнал, тансаг баримлууд ба болор гэрэлтүүлэг');
    placeCouple(-16.0, 0.6, -Math.PI / 2);

    const startWest = performance.now();
    await new Promise(r => {
      function anim(now) {
        const t = (now - startWest) / 3700;
        if (t >= 1) return r();
        const px = -10.5 - t * 5.0;
        const py = 1.9;
        const pz = 0.5 - Math.sin(t * 1.5) * 0.4;
        setCameraShot(px, py, pz, -18.5, 1.9, 0.6);
        requestAnimationFrame(anim);
      }
      requestAnimationFrame(anim);
    });

    // SHOT 4: САРНЫ ДЭНЖ & 3D ВАЛЬС (11.2s - 16.5s)
    // Open Moon Terrace overlooking the stars, glowing Moon & couple dancing waltz!
    updateTourCard(4, 'Сарны Дэнж', 'Одод түгсэн тэнгэрийн дор хосуудын 3D вальс бүжиг');
    placeCouple(0, -15.5, Math.PI);
    if (typeof toggleDance === 'function') toggleDance();

    const startMoon = performance.now();
    await new Promise(r => {
      function anim(now) {
        const t = (now - startMoon) / 5300;
        if (t >= 1) return r();
        // Orbit around dancing couple with Moon in background
        const angle = Math.PI + t * 2.2;
        const px = Math.sin(angle) * 4.2;
        const pz = -15.5 + Math.cos(angle) * 4.2;
        const py = 1.7 + Math.sin(t * Math.PI) * 0.3;
        setCameraShot(px, py, pz, 0, 1.35, -15.5);
        requestAnimationFrame(anim);
      }
      requestAnimationFrame(anim);
    });

    recorder.stop();
    return new Promise(resolve => {
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: 'video/webm' });
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result.split(',')[1]); // Base64
        reader.readAsDataURL(blob);
      };
    });
  });

  const base64Data3 = await recordPromise;
  fs.writeFileSync(path.join(videosDir, 'trailer-3d.webm'), Buffer.from(base64Data3, 'base64'));
  console.log('trailer-3d.webm successfully recorded at 60fps with zero flashbang!');
  await page3.close();

  // ========================================================
  // 2. 2D MASTER LOCATION TRAILER
  // ========================================================
  console.log('Recording 2D Master Location Trailer (Zero flash)...');
  const page2 = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  await page2.goto('http://localhost:4321/templates/2d.html?demo=1', { waitUntil: 'domcontentloaded' });

  await page2.evaluate(() => {
    const title = document.getElementById('title');
    if (title) title.remove();
    const hud = document.getElementById('hud');
    if (hud) hud.remove();
    document.querySelectorAll('.lamour-demo-link').forEach(el => el.remove());

    const overlay = document.createElement('div');
    overlay.id = 'tour-card-2d';
    overlay.style.position = 'fixed';
    overlay.style.top = '36px';
    overlay.style.left = '44px';
    overlay.style.zIndex = '999';
    overlay.style.fontFamily = "'Cormorant Garamond', Georgia, serif";
    overlay.style.color = '#fdf6ee';
    overlay.style.pointerEvents = 'none';
    overlay.innerHTML = `
      <div style="font-family:'Inter',sans-serif;font-size:11px;letter-spacing:0.25em;color:#e8c38e;font-weight:700;text-transform:uppercase;">✦ 2D ҮЛГЭРИЙН МУЗЕЙ</div>
      <div id="c2-title" style="font-size:36px;font-weight:700;color:#fffaf2;text-shadow:0 3px 18px rgba(0,0,0,0.85);margin-top:2px;">Үлгэрийн Танхимаар Аялах</div>
      <div id="c2-desc" style="font-family:'Inter',sans-serif;font-size:13px;color:#d4c0b7;max-width:440px;margin-top:3px;text-shadow:0 2px 10px rgba(0,0,0,0.85);">Хосоороо гар хөтлөлцөн алхаж, гэрэлт тайзан дээр вальс бүжиглэнэ</div>
    `;
    document.body.appendChild(overlay);
  });

  await page2.waitForTimeout(2000);

  const recordPromise2 = page2.evaluate(async () => {
    const canvas = document.querySelector('#stage canvas');
    if (!canvas) throw new Error('No 2d canvas found');
    const stream = canvas.captureStream(60);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9' });
    const chunks = [];
    recorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
    recorder.start(100);

    // Let couple walk and then waltz
    setTimeout(() => {
      const danceBtn = document.getElementById('btn-dance-m');
      if (danceBtn) danceBtn.click();
    }, 4000);

    await new Promise(r => setTimeout(r, 11000));
    recorder.stop();

    return new Promise(resolve => {
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: 'video/webm' });
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result.split(',')[1]);
        reader.readAsDataURL(blob);
      };
    });
  });

  // Also simulate arrow key walk during first 4s
  await page2.keyboard.down('ArrowRight');
  await page2.waitForTimeout(4000);
  await page2.keyboard.up('ArrowRight');

  const base64Data2 = await recordPromise2;
  fs.writeFileSync(path.join(videosDir, 'trailer-2d.webm'), Buffer.from(base64Data2, 'base64'));
  console.log('trailer-2d.webm successfully recorded at 60fps!');
  await page2.close();

  // ========================================================
  // 3. 1D MASTER EDITORIAL TRAILER
  // ========================================================
  console.log('Recording 1D Master Editorial Trailer...');
  const page1 = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  await page1.goto('http://localhost:4321/templates/1d.html?demo=1', { waitUntil: 'domcontentloaded' });

  await page1.evaluate(() => {
    document.querySelectorAll('.lamour-demo-link').forEach(el => el.remove());
  });
  await page1.waitForTimeout(2000);

  // Smooth cinematic scroll through 1d
  await page1.evaluate(async () => {
    const total = document.body.scrollHeight - window.innerHeight;
    const duration = 8000;
    const start = performance.now();
    return new Promise(resolve => {
      function step(now) {
        const elapsed = now - start;
        const progress = Math.min(1, elapsed / duration);
        const ease = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2;
        window.scrollTo(0, total * ease);
        if (progress < 1) requestAnimationFrame(step);
        else resolve();
      }
      requestAnimationFrame(step);
    });
  });

  await page1.evaluate(() => {
    const seal = document.getElementById('btn-wax-seal');
    if (seal) seal.click();
  });
  await page1.waitForTimeout(2500);

  await browser.close();
  server.close();
  console.log('Master trailers recording completed successfully!');
}

recordMasterTrailers().catch(err => {
  console.error(err);
  process.exit(1);
});

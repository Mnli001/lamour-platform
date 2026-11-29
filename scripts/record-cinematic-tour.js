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

async function recordCinematicTour() {
  server.listen(4321);
  console.log('Server started on :4321');

  const browser = await chromium.launch({
    headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=d3d11']
  });

  // ========================================================
  // 1. RECORD 3D CINEMATIC LOCATION TOUR (PURE CINEMA, NO UI)
  // ========================================================
  console.log('Recording 3D Cinematic Location Tour...');
  const ctx3 = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: videosDir, size: { width: 1280, height: 720 } }
  });
  const page3 = await ctx3.newPage();
  await page3.goto('http://localhost:4321/templates/3d.html?demo=1', { waitUntil: 'domcontentloaded' });
  await page3.waitForTimeout(1800);

  // ENTER MUSEUM & REMOVE ALL COVER / HUD / POPUPS
  await page3.evaluate(() => {
    // 1. Enter museum
    if (typeof enterMuseum === 'function') enterMuseum();
    if (typeof finishIntro === 'function') finishIntro();

    // 2. Hide all covers, title screens, dialogs and hud
    const title = document.getElementById('title');
    if (title) title.style.display = 'none';

    const hud = document.getElementById('hud');
    if (hud) hud.style.display = 'none';

    const gate = document.getElementById('gate');
    if (gate) gate.style.display = 'none';

    // Remove any demo link floating badge
    document.querySelectorAll('.lamour-demo-link').forEach(el => el.remove());

    // Add cinematic letterbox mode
    document.body.classList.add('cine');
    document.body.classList.add('playing');

    // Create a luxury cinematic location title overlay
    const overlay = document.createElement('div');
    overlay.id = 'cine-tour-overlay';
    overlay.style.position = 'fixed';
    overlay.style.top = '36px';
    overlay.style.left = '48px';
    overlay.style.zIndex = '999';
    overlay.style.fontFamily = "'Cormorant Garamond', Georgia, serif";
    overlay.style.color = '#fdf6ee';
    overlay.style.pointerEvents = 'none';
    overlay.style.transition = 'opacity 0.8s ease, transform 0.8s ease';
    overlay.innerHTML = `
      <div id="tour-tag" style="font-family: 'Inter', sans-serif; font-size: 11px; letter-spacing: 0.28em; color: #e8c38e; font-weight: 700; text-transform: uppercase;">✦ 3D ТАНСАГ ОРДОН</div>
      <div id="tour-name" style="font-size: 38px; font-weight: 700; color: #fffaf2; text-shadow: 0 4px 20px rgba(0,0,0,0.8); line-height: 1.1; margin-top: 2px;">Төв Танхим</div>
      <div id="tour-desc" style="font-family: 'Inter', sans-serif; font-size: 13px; color: #d2beb5; max-width: 420px; margin-top: 4px; text-shadow: 0 2px 10px rgba(0,0,0,0.8);">Болор лааны суурь, гантиг багана ба дурсамжийн хөшөө</div>
    `;
    document.body.appendChild(overlay);

    window.setTourLocation = function(name, desc) {
      const el = document.getElementById('cine-tour-overlay');
      if (!el) return;
      el.style.opacity = '0';
      el.style.transform = 'translateY(-10px)';
      setTimeout(() => {
        document.getElementById('tour-name').textContent = name;
        document.getElementById('tour-desc').textContent = desc;
        el.style.opacity = '1';
        el.style.transform = 'translateY(0)';
      }, 400);
    };

    // Continuous camera smooth orbit
    window.startContinuousOrbit = function(speed = 0.012) {
      window._tourInterval = setInterval(() => {
        if (typeof Cam !== 'undefined') {
          Cam.yaw += speed;
          Cam.pitch = 0.12 + Math.sin(performance.now() * 0.0008) * 0.06;
        }
      }, 16);
    };

    // Teleport player to room
    window.teleportToRoom = function(x, z, heading = 0) {
      if (typeof me !== 'undefined' && me.root) {
        me.root.position.set(x, 0, z);
        me.heading = heading;
      }
      if (typeof partner !== 'undefined' && partner.root) {
        partner.root.position.set(x + 0.8, 0, z);
        partner.heading = heading;
      }
      if (typeof Cam !== 'undefined') {
        Cam.snap = true;
      }
    };
  });

  // Location 1: ТӨВ ТАНХИМ (Grand Rotunda [0, 7.5])
  await page3.evaluate(() => {
    teleportToRoom(0, 7.5);
    startContinuousOrbit(0.015);
  });
  await page3.waitForTimeout(4000); // 4 seconds in Rotunda

  // Location 2: АНХНЫ МӨЧҮҮД (East Gallery [16.6, 0.6])
  await page3.evaluate(() => {
    setTourLocation('Анхны Мөчүүд', 'Ханан дахь 12 нандин алтан жаазтай дурсамжууд & 20с бичлэг');
    teleportToRoom(16.6, 0.6, Math.PI / 2);
  });
  await page3.waitForTimeout(4500); // 4.5 seconds in Gallery

  // Location 3: ХАМТЫН АЯЛАЛ (West Hall [-16.6, 0.6])
  await page3.evaluate(() => {
    setTourLocation('Хамтын Аялал', 'Хамтын замнал, тансаг баримлууд ба болор гэрэлтүүлэг');
    teleportToRoom(-16.6, 0.6, -Math.PI / 2);
  });
  await page3.waitForTimeout(4000); // 4 seconds in West Hall

  // Location 4: САРНЫ ДЭНЖ (North Terrace [0, -15.6] with 3D WALTZ)
  await page3.evaluate(() => {
    setTourLocation('Сарны Дэнж', 'Одод түгсэн тэнгэрийн дор хосуудын 3D вальс бүжиг');
    teleportToRoom(0, -15.6, Math.PI);
    // Start Waltz Dance on Balcony
    const danceBtn = document.getElementById('btn-dance-m');
    if (danceBtn) danceBtn.click();
    else if (typeof toggleDance === 'function') toggleDance();
  });
  await page3.waitForTimeout(5500); // 5.5 seconds of 3D Waltz under the stars

  const v3 = await page3.video();
  await page3.close();
  await ctx3.close();
  if (v3) {
    const p = await v3.path();
    fs.renameSync(p, path.join(videosDir, 'trailer-3d.webm'));
    console.log('3D Cinematic Location Tour finished!');
  }

  // ========================================================
  // 2. RECORD 2D CINEMATIC LOCATION TOUR (PURE CINEMA, NO UI)
  // ========================================================
  console.log('Recording 2D Cinematic Location Tour...');
  const ctx2 = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: videosDir, size: { width: 1280, height: 720 } }
  });
  const page2 = await ctx2.newPage();
  await page2.goto('http://localhost:4321/templates/2d.html?demo=1', { waitUntil: 'domcontentloaded' });
  await page2.waitForTimeout(1800);

  // Clean 2D UI
  await page2.evaluate(() => {
    // Hide title card & hud
    const title = document.getElementById('title');
    if (title) title.classList.add('out');
    const hud = document.getElementById('hud');
    if (hud) hud.style.display = 'none';
    document.querySelectorAll('.lamour-demo-link').forEach(el => el.remove());

    // Location overlay
    const overlay = document.createElement('div');
    overlay.id = 'cine-tour-overlay-2d';
    overlay.style.position = 'fixed';
    overlay.style.top = '36px';
    overlay.style.left = '48px';
    overlay.style.zIndex = '999';
    overlay.style.fontFamily = "'Cormorant Garamond', Georgia, serif";
    overlay.style.color = '#fdf6ee';
    overlay.style.pointerEvents = 'none';
    overlay.style.transition = 'opacity 0.8s ease';
    overlay.innerHTML = `
      <div style="font-family: 'Inter', sans-serif; font-size: 11px; letter-spacing: 0.28em; color: #e8c38e; font-weight: 700; text-transform: uppercase;">✦ 2D ҮЛГЭРИЙН МУЗЕЙ</div>
      <div id="t2d-name" style="font-size: 38px; font-weight: 700; color: #fffaf2; text-shadow: 0 4px 20px rgba(0,0,0,0.8); line-height: 1.1; margin-top: 2px;">Үлгэрийн Танхим</div>
      <div id="t2d-desc" style="font-family: 'Inter', sans-serif; font-size: 13px; color: #d2beb5; max-width: 420px; margin-top: 4px; text-shadow: 0 2px 10px rgba(0,0,0,0.8);">Хосоороо гар хөтлөлцөн алхах 2D урлагийн ертөнц</div>
    `;
    document.body.appendChild(overlay);

    window.setTour2D = function(name, desc) {
      document.getElementById('t2d-name').textContent = name;
      document.getElementById('t2d-desc').textContent = desc;
    };
  });

  // Walk through gallery
  await page2.keyboard.down('ArrowRight');
  await page2.waitForTimeout(3000);
  await page2.keyboard.up('ArrowRight');

  // Waltz on Stage
  await page2.evaluate(() => {
    setTour2D('Сарны Вальс Бүжиг', 'Төгөлдөр хуурын аялгуунд эргэлдэн бүжиглэх мөч');
    const danceBtn = document.getElementById('btn-dance-m');
    if (danceBtn) danceBtn.click();
  });
  await page2.waitForTimeout(5500);

  const v2 = await page2.video();
  await page2.close();
  await ctx2.close();
  if (v2) {
    const p = await v2.path();
    fs.renameSync(p, path.join(videosDir, 'trailer-2d.webm'));
    console.log('2D Cinematic Location Tour finished!');
  }

  // ========================================================
  // 3. RECORD 1D CINEMATIC LOCATION TOUR (PURE CINEMA, NO UI)
  // ========================================================
  console.log('Recording 1D Cinematic Location Tour...');
  const ctx1 = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: videosDir, size: { width: 1280, height: 720 } }
  });
  const page1 = await ctx1.newPage();
  await page1.goto('http://localhost:4321/templates/1d.html?demo=1', { waitUntil: 'domcontentloaded' });
  await page1.waitForTimeout(1800);

  // Clean 1D UI
  await page1.evaluate(() => {
    document.querySelectorAll('.lamour-demo-link').forEach(el => el.remove());

    const overlay = document.createElement('div');
    overlay.id = 'cine-tour-overlay-1d';
    overlay.style.position = 'fixed';
    overlay.style.top = '36px';
    overlay.style.left = '48px';
    overlay.style.zIndex = '999';
    overlay.style.fontFamily = "'Cormorant Garamond', Georgia, serif";
    overlay.style.color = '#fdf6ee';
    overlay.style.pointerEvents = 'none';
    overlay.innerHTML = `
      <div style="font-family: 'Inter', sans-serif; font-size: 11px; letter-spacing: 0.28em; color: #e8c38e; font-weight: 700; text-transform: uppercase;">✦ 1D ДУРСАМЖИЙН ЦОМОГ</div>
      <div style="font-size: 38px; font-weight: 700; color: #fffaf2; text-shadow: 0 4px 20px rgba(0,0,0,0.8); line-height: 1.1; margin-top: 2px;">4 Танхимаар Аялах</div>
      <div style="font-family: 'Inter', sans-serif; font-size: 13px; color: #d2beb5; max-width: 420px; margin-top: 4px; text-shadow: 0 2px 10px rgba(0,0,0,0.8);">12 Нандин дурсамжийн жааз ба улаан лацтай сэтгэлийн захидал</div>
    `;
    document.body.appendChild(overlay);
  });

  // Smooth cinematic scroll through the 4 halls
  await page1.evaluate(async () => {
    const total = document.body.scrollHeight - window.innerHeight;
    const duration = 7500;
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

  // Open wax letter at end
  await page1.evaluate(() => {
    const seal = document.getElementById('btn-wax-seal');
    if (seal) seal.click();
  });
  await page1.waitForTimeout(3000);

  const v1 = await page1.video();
  await page1.close();
  await ctx1.close();
  if (v1) {
    const p = await v1.path();
    fs.renameSync(p, path.join(videosDir, 'trailer-1d.webm'));
    console.log('1D Cinematic Location Tour finished!');
  }

  await browser.close();
  server.close();
  console.log('All cinematic tours finished!');
}

recordCinematicTour().catch(err => {
  console.error(err);
  process.exit(1);
});

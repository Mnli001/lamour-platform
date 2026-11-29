const http = require('http');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { chromium } = require('playwright');

const publicDir = path.join(__dirname, '..', 'public');
const videosDir = path.join(publicDir, 'videos');
const tempDir = path.join(__dirname, '..', 'temp_recordings');
if (!fs.existsSync(videosDir)) fs.mkdirSync(videosDir, { recursive: true });
if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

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

async function main() {
  server.listen(4325);
  console.log('HTTP Server listening on :4325');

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
  // 1. 3D FLAWLESS CINEMATIC MULTI-ROOM TRAILER
  // ========================================================
  console.log('\n========================================================');
  console.log('[1/3] RECORDING 3D TRAILER (4 Halls: Rotunda -> East Gallery -> West Sculptures -> Moon Waltz)');
  console.log('========================================================');
  const context3D = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: tempDir, size: { width: 1280, height: 720 } }
  });
  const page3D = await context3D.newPage();
  const t0_3D = Date.now();

  await page3D.goto('http://localhost:4325/templates/3d.html?demo=1', { waitUntil: 'domcontentloaded' });
  await page3D.waitForTimeout(3000);

  // Safely dismiss title & loading, and hide all HUD elements
  await page3D.evaluate(() => {
    const btn = document.getElementById('btn-enter');
    if (btn) btn.click();
    if (typeof finishIntro === 'function') finishIntro();

    ['title', 'loading', 'flash', 'fade', 'hud', 'gate', 'curtain', 'countdown'].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.classList.add('out');
        el.style.display = 'none';
        el.style.opacity = '0';
        el.style.visibility = 'hidden';
      }
    });
    document.querySelectorAll('.lamour-demo-link').forEach(el => el.style.display = 'none');

    // Camera shot 1: Rotunda looking up at chandelier and fountain
    window.__CAM = { p: [0.0, 2.2, 6.8], l: [0.0, 3.2, 0.0] };

    window.setCouplePos = function(x, z, heading) {
      if (typeof me !== 'undefined' && me.root) {
        me.root.position.set(x, 0, z);
        me.heading = heading || 0;
      }
      if (typeof partner !== 'undefined' && partner.root) {
        partner.root.position.set(x + 0.85, 0, z);
        partner.heading = heading || 0;
      }
    };
  });

  await page3D.waitForTimeout(1000);

  // Mark exact start time after all loading is finished
  const tStart_3D = (Date.now() - t0_3D) / 1000;
  console.log(`3D Recording started at: ${tStart_3D.toFixed(2)}s`);

  // SHOT 1: Grand Rotunda (0s - 3.8s) - Fountain, chandelier & arches
  console.log('-> Shot 1: Grand Rotunda (Chandelier & Fountain)');
  await page3D.evaluate(async () => {
    setCouplePos(0, 4.2, 0);
    const start = performance.now();
    return new Promise(r => {
      function tick(now) {
        const u = (now - start) / 3800;
        if (u >= 1) return r();
        const px = Math.sin(u * 1.2 - 0.6) * 4.2;
        const pz = 6.8 - u * 1.5;
        const py = 2.2 + Math.sin(u * Math.PI) * 0.4;
        window.__CAM = { p: [px, py, pz], l: [0, 3.3, 0] };
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  });

  // SHOT 2: East Wing Memory Gallery (3.8s - 7.6s) - Corridor with framed photos
  console.log('-> Shot 2: East Wing Memory Gallery (12 Golden Frames)');
  await page3D.evaluate(async () => {
    setCouplePos(18.0, 0.6, Math.PI / 2);
    const start = performance.now();
    return new Promise(r => {
      function tick(now) {
        const u = (now - start) / 3800;
        if (u >= 1) return r();
        const px = 11.0 + u * 6.0;
        const py = 1.85;
        const pz = -0.3 + Math.sin(u * 1.5) * 0.4;
        window.__CAM = { p: [px, py, pz], l: [23.0, 1.85, 0.6] };
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  });

  // SHOT 3: West Wing Sculpture Hall (7.6s - 11.4s) - Armillary sculpture & starry hall
  console.log('-> Shot 3: West Wing Sculpture Hall');
  await page3D.evaluate(async () => {
    setCouplePos(-18.0, 0.6, -Math.PI / 2);
    const start = performance.now();
    return new Promise(r => {
      function tick(now) {
        const u = (now - start) / 3800;
        if (u >= 1) return r();
        const px = -11.0 - u * 6.0;
        const py = 1.85;
        const pz = 0.3 - Math.sin(u * 1.5) * 0.4;
        window.__CAM = { p: [px, py, pz], l: [-23.0, 1.85, 0.6] };
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  });

  // SHOT 4: Moon Terrace & 3D Waltz Dance (11.4s - 16.5s)
  console.log('-> Shot 4: Moon Terrace & 3D Waltz under starry sky');
  await page3D.evaluate(async () => {
    setCouplePos(0, -15.5, Math.PI);
    if (typeof startDance === 'function') startDance();
    else if (typeof toggleDance === 'function') toggleDance();
    const start = performance.now();
    return new Promise(r => {
      function tick(now) {
        const u = (now - start) / 5100;
        if (u >= 1) return r();
        const angle = Math.PI + u * 2.2;
        const px = Math.sin(angle) * 4.2;
        const pz = -15.5 + Math.cos(angle) * 4.2;
        const py = 1.7 + Math.sin(u * Math.PI) * 0.35;
        window.__CAM = { p: [px, py, pz], l: [0, 1.35, -15.5] };
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  });

  const tEnd_3D = (Date.now() - t0_3D) / 1000;
  const duration3D = (tEnd_3D - tStart_3D).toFixed(2);
  console.log(`3D Recording finished at: ${tEnd_3D.toFixed(2)}s (Duration: ${duration3D}s)`);

  const videoObj3 = await page3D.video();
  await page3D.close();
  await context3D.close();
  const rawVideoPath3 = await videoObj3.path();

  const final3D = path.join(videosDir, 'trailer-3d.webm');
  console.log(`Trimming 3D trailer with ffmpeg (-ss ${tStart_3D.toFixed(2)} -t ${duration3D})...`);
  execSync(`ffmpeg -y -ss ${tStart_3D.toFixed(2)} -i "${rawVideoPath3}" -t ${duration3D} -c:v libvpx-vp9 -b:v 3000k -crf 20 -an "${final3D}"`, { stdio: 'inherit' });
  console.log('✓ trailer-3d.webm successfully created!');

  // ========================================================
  // 2. 2D FLAWLESS CINEMATIC MULTI-ROOM TRAILER
  // ========================================================
  console.log('\n========================================================');
  console.log('[2/3] RECORDING 2D TRAILER (Parallax Walk -> Waltz Dance)');
  console.log('========================================================');
  const context2D = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: tempDir, size: { width: 1280, height: 720 } }
  });
  const page2D = await context2D.newPage();
  const t0_2D = Date.now();

  await page2D.goto('http://localhost:4325/templates/2d.html?demo=1', { waitUntil: 'domcontentloaded' });
  await page2D.waitForTimeout(3000);

  await page2D.evaluate(() => {
    const btn = document.getElementById('btn-enter');
    if (btn) btn.click();
    if (typeof finishIntro === 'function') finishIntro();

    ['title', 'loading', 'flash', 'fade', 'hud', 'gate'].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.classList.add('out');
        el.style.display = 'none';
        el.style.opacity = '0';
        el.style.visibility = 'hidden';
      }
    });
    document.querySelectorAll('.lamour-demo-link').forEach(el => el.style.display = 'none');
    document.body.classList.add('playing');
  });

  await page2D.waitForTimeout(1000);
  const tStart_2D = (Date.now() - t0_2D) / 1000;
  console.log(`2D Recording started at: ${tStart_2D.toFixed(2)}s`);

  // Move right across the rooms with couple
  await page2D.keyboard.down('ArrowRight');
  await page2D.waitForTimeout(4000);
  await page2D.keyboard.up('ArrowRight');

  // Trigger Waltz Dance in ballroom
  await page2D.evaluate(() => {
    const btn = document.getElementById('btn-dance-m');
    if (btn) btn.click();
  });
  await page2D.waitForTimeout(5500);

  const tEnd_2D = (Date.now() - t0_2D) / 1000;
  const duration2D = (tEnd_2D - tStart_2D).toFixed(2);

  const videoObj2 = await page2D.video();
  await page2D.close();
  await context2D.close();
  const rawVideoPath2 = await videoObj2.path();

  const final2D = path.join(videosDir, 'trailer-2d.webm');
  console.log(`Trimming 2D trailer with ffmpeg (-ss ${tStart_2D.toFixed(2)} -t ${duration2D})...`);
  execSync(`ffmpeg -y -ss ${tStart_2D.toFixed(2)} -i "${rawVideoPath2}" -t ${duration2D} -c:v libvpx-vp9 -b:v 2500k -crf 22 -an "${final2D}"`, { stdio: 'inherit' });
  console.log('✓ trailer-2d.webm successfully created!');

  // ========================================================
  // 3. 1D FLAWLESS CINEMATIC EDITORIAL SCROLL TRAILER
  // ========================================================
  console.log('\n========================================================');
  console.log('[3/3] RECORDING 1D TRAILER (Editorial scroll -> Wax seal letter)');
  console.log('========================================================');
  const context1D = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: tempDir, size: { width: 1280, height: 720 } }
  });
  const page1D = await context1D.newPage();
  const t0_1D = Date.now();

  await page1D.goto('http://localhost:4325/templates/1d.html?demo=1', { waitUntil: 'domcontentloaded' });
  await page1D.waitForTimeout(3000);

  await page1D.evaluate(() => {
    ['loading', 'flash', 'fade'].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.style.display = 'none';
        el.style.opacity = '0';
      }
    });
    document.querySelectorAll('.lamour-demo-link').forEach(el => el.style.display = 'none');
  });

  await page1D.waitForTimeout(1000);
  const tStart_1D = (Date.now() - t0_1D) / 1000;
  console.log(`1D Recording started at: ${tStart_1D.toFixed(2)}s`);

  // Smooth scroll through the 4 halls
  await page1D.evaluate(async () => {
    const total = document.body.scrollHeight - window.innerHeight;
    const duration = 6500;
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

  // Break wax seal to unfold handwritten letter
  await page1D.evaluate(() => {
    const seal = document.getElementById('btn-wax-seal');
    if (seal) seal.click();
  });
  await page1D.waitForTimeout(4000);

  const tEnd_1D = (Date.now() - t0_1D) / 1000;
  const duration1D = (tEnd_1D - tStart_1D).toFixed(2);

  const videoObj1 = await page1D.video();
  await page1D.close();
  await context1D.close();
  const rawVideoPath1 = await videoObj1.path();

  const final1D = path.join(videosDir, 'trailer-1d.webm');
  console.log(`Trimming 1D trailer with ffmpeg (-ss ${tStart_1D.toFixed(2)} -t ${duration1D})...`);
  execSync(`ffmpeg -y -ss ${tStart_1D.toFixed(2)} -i "${rawVideoPath1}" -t ${duration1D} -c:v libvpx-vp9 -b:v 2000k -crf 22 -an "${final1D}"`, { stdio: 'inherit' });
  console.log('✓ trailer-1d.webm successfully created!');

  // Clean up temp recordings
  fs.rmSync(tempDir, { recursive: true, force: true });

  await browser.close();
  server.close();
  console.log('\n======================================================');
  console.log('ALL 3 FLAWLESS TRAILERS RECORDED & TRIMMED WITH FFMPEG!');
  console.log('Zero flashbang, zero dialogs, pristine multi-room angles!');
  console.log('======================================================\n');
}

main().catch(err => {
  console.error('Recording failed:', err);
  process.exit(1);
});

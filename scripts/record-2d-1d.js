const http = require('http');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { chromium } = require('playwright');

const publicDir = path.join(__dirname, '..', 'public');
const videosDir = path.join(publicDir, 'videos');
const tempDir = path.join(__dirname, '..', 'temp_recordings_2');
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
  server.listen(4326);
  console.log('Server started on :4326');

  const browser = await chromium.launch({
    headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=d3d11']
  });

  // ==========================================
  // 1. RECORD 2D FAIRYTALE MUSEUM
  // ==========================================
  console.log('Recording 2D Fairytale Museum...');
  const ctx2 = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: tempDir, size: { width: 1280, height: 720 } }
  });
  const page2 = await ctx2.newPage();
  const t0_2 = Date.now();

  await page2.goto('http://localhost:4326/templates/2d.html?demo=1', { waitUntil: 'domcontentloaded' });
  await page2.waitForTimeout(3000);

  await page2.evaluate(() => {
    const btn = document.getElementById('btn-enter');
    if (btn) btn.click();
    if (typeof finishIntro === 'function') finishIntro();

    ['title', 'loading', 'flash', 'fade', 'hud', 'gate', 'dance-hud'].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.classList.add('out');
        el.style.display = 'none';
        el.style.opacity = '0';
      }
    });
    document.querySelectorAll('.lamour-demo-link').forEach(el => el.style.display = 'none');
  });

  await page2.waitForTimeout(1000);
  const tStart_2 = (Date.now() - t0_2) / 1000;

  // Walk couple across first hall
  await page2.keyboard.down('ArrowRight');
  await page2.waitForTimeout(3500);
  await page2.keyboard.up('ArrowRight');

  // Trigger Waltz Dance
  await page2.evaluate(() => {
    if (typeof beginDance === 'function' && typeof DANCE_X !== 'undefined') {
      [HIM, HER].forEach(P => { P.x = DANCE_X + (P === HIM ? -45 : 45); P.vx = 0; });
      if (typeof Cam !== 'undefined') Cam.x = DANCE_X;
      beginDance(DANCE_X);
    } else if (typeof startDance === 'function') {
      startDance();
    }
  });
  await page2.waitForTimeout(6000);

  const tEnd_2 = (Date.now() - t0_2) / 1000;
  const dur2 = (tEnd_2 - tStart_2).toFixed(2);

  const vid2 = await page2.video();
  await page2.close();
  await ctx2.close();
  const raw2 = await vid2.path();

  const final2D = path.join(videosDir, 'trailer-2d.webm');
  execSync(`ffmpeg -y -ss ${tStart_2.toFixed(2)} -i "${raw2}" -t ${dur2} -c:v libvpx-vp9 -b:v 2500k -crf 20 -an "${final2D}"`, { stdio: 'inherit' });
  console.log('✓ trailer-2d.webm successfully created!');

  // ==========================================
  // 2. RECORD 1D MEMORY ALBUM
  // ==========================================
  console.log('Recording 1D Memory Album...');
  const ctx1 = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: tempDir, size: { width: 1280, height: 720 } }
  });
  const page1 = await ctx1.newPage();
  const t0_1 = Date.now();

  await page1.goto('http://localhost:4326/templates/1d.html?demo=1', { waitUntil: 'domcontentloaded' });
  await page1.waitForTimeout(2500);

  await page1.evaluate(() => {
    // Click enter to unlock body scroll
    const btn = document.getElementById('btn-enter');
    if (btn) btn.click();

    ['loading', 'flash', 'fade', 'hud'].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.style.display = 'none';
        el.style.opacity = '0';
      }
    });
    document.querySelectorAll('.lamour-demo-link').forEach(el => el.style.display = 'none');
  });

  await page1.waitForTimeout(1000);
  const tStart_1 = (Date.now() - t0_1) / 1000;

  // Smooth cinematic scroll through all 4 halls
  await page1.evaluate(async () => {
    const total = document.body.scrollHeight - window.innerHeight;
    const duration = 7000;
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

  // Break wax seal on love letter
  await page1.evaluate(() => {
    const seal = document.getElementById('btn-wax-seal');
    if (seal) seal.click();
  });
  await page1.waitForTimeout(3500);

  const tEnd_1 = (Date.now() - t0_1) / 1000;
  const dur1 = (tEnd_1 - tStart_1).toFixed(2);

  const vid1 = await page1.video();
  await page1.close();
  await ctx1.close();
  const raw1 = await vid1.path();

  const final1D = path.join(videosDir, 'trailer-1d.webm');
  execSync(`ffmpeg -y -ss ${tStart_1.toFixed(2)} -i "${raw1}" -t ${dur1} -c:v libvpx-vp9 -b:v 2000k -crf 22 -an "${final1D}"`, { stdio: 'inherit' });
  console.log('✓ trailer-1d.webm successfully created!');

  fs.rmSync(tempDir, { recursive: true, force: true });
  await browser.close();
  server.close();
  console.log('All trailers completed!');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

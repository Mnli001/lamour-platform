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

async function recordAll() {
  server.listen(4321);
  console.log('Local server listening on :4321');

  const browser = await chromium.launch({
    headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=d3d11']
  });

  // 1. RECORD 1D TRAILER (Smooth luxury album scroll)
  console.log('Recording trailer-1d.webm...');
  const ctx1 = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: videosDir, size: { width: 1280, height: 720 } }
  });
  const page1 = await ctx1.newPage();
  await page1.goto('http://localhost:4321/templates/1d.html?demo=1', { waitUntil: 'domcontentloaded' });
  await page1.waitForTimeout(1200);

  // Smooth cinematic scroll down through the halls
  await page1.evaluate(async () => {
    const total = document.body.scrollHeight - window.innerHeight;
    const duration = 7500;
    const start = performance.now();
    return new Promise(resolve => {
      function step(now) {
        const elapsed = now - start;
        const progress = Math.min(1, elapsed / duration);
        // EaseInOutQuad
        const ease = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2;
        window.scrollTo(0, total * ease);
        if (progress < 1) requestAnimationFrame(step);
        else resolve();
      }
      requestAnimationFrame(step);
    });
  });
  await page1.waitForTimeout(1000);
  const video1 = await page1.video();
  await page1.close();
  await ctx1.close();
  if (video1) {
    const p = await video1.path();
    fs.renameSync(p, path.join(videosDir, 'trailer-1d.webm'));
    console.log('trailer-1d.webm ready!');
  }

  // 2. RECORD 2D TRAILER (Walk through museum & Waltz dance)
  console.log('Recording trailer-2d.webm...');
  const ctx2 = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: videosDir, size: { width: 1280, height: 720 } }
  });
  const page2 = await ctx2.newPage();
  await page2.goto('http://localhost:4321/templates/2d.html?demo=1', { waitUntil: 'domcontentloaded' });
  await page2.waitForTimeout(1800);

  // Walk right for 3.5s
  await page2.keyboard.down('ArrowRight');
  await page2.waitForTimeout(3500);
  await page2.keyboard.up('ArrowRight');

  // Trigger waltz dance
  const danceBtn = await page2.$('#btn-dance-m');
  if (danceBtn) {
    await danceBtn.click().catch(() => {});
  } else {
    await page2.keyboard.press('w').catch(() => {});
  }
  // Let them waltz for 5.5s
  await page2.waitForTimeout(5500);

  const video2 = await page2.video();
  await page2.close();
  await ctx2.close();
  if (video2) {
    const p = await video2.path();
    fs.renameSync(p, path.join(videosDir, 'trailer-2d.webm'));
    console.log('trailer-2d.webm ready!');
  }

  // 3. RECORD 3D TRAILER (Camera sweep past palace chandeliers & 3D waltz)
  console.log('Recording trailer-3d.webm...');
  const ctx3 = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: videosDir, size: { width: 1280, height: 720 } }
  });
  const page3 = await ctx3.newPage();
  await page3.goto('http://localhost:4321/templates/3d.html?demo=1', { waitUntil: 'domcontentloaded' });
  await page3.waitForTimeout(2500);

  // Smooth mouse drag to pan 3D camera
  await page3.mouse.move(640, 360);
  await page3.mouse.down();
  for (let x = 640; x > 280; x -= 8) {
    await page3.mouse.move(x, 340 + Math.sin(x / 50) * 15);
    await page3.waitForTimeout(50);
  }
  await page3.mouse.up();

  // Walk forward a bit
  await page3.keyboard.down('KeyW');
  await page3.waitForTimeout(2500);
  await page3.keyboard.up('KeyW');

  // Trigger waltz dance
  const danceBtn3 = await page3.$('#btn-dance-m');
  if (danceBtn3) {
    await danceBtn3.click().catch(() => {});
  }
  await page3.waitForTimeout(4000);

  const video3 = await page3.video();
  await page3.close();
  await ctx3.close();
  if (video3) {
    const p = await video3.path();
    fs.renameSync(p, path.join(videosDir, 'trailer-3d.webm'));
    console.log('trailer-3d.webm ready!');
  }

  await browser.close();
  server.close();
  console.log('All 3 trailers recorded successfully!');
}

recordAll().catch(err => {
  console.error('Recording error:', err);
  process.exit(1);
});

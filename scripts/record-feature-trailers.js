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

async function recordFeatureTrailers() {
  server.listen(4321);
  console.log('Server started on :4321');

  const browser = await chromium.launch({
    headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=d3d11']
  });

  // ==========================================
  // 1. RECORD 1D FEATURE SHOWCASE TRAILER
  // ==========================================
  console.log('Recording 1D Feature Showcase Trailer...');
  const ctx1 = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: videosDir, size: { width: 1280, height: 720 } }
  });
  const page1 = await ctx1.newPage();
  await page1.goto('http://localhost:4321/templates/1d.html?demo=1', { waitUntil: 'domcontentloaded' });
  await page1.waitForTimeout(1800);

  // Scene A: Couple Header & Live Days Counter
  await page1.waitForTimeout(2000);

  // Scene B: Scroll into Room 1 & Open Frame Inspection Lightbox
  await page1.evaluate(() => {
    window.scrollTo({ top: 850, behavior: 'smooth' });
    setTimeout(() => {
      if (typeof openInspect === 'function') openInspect(0);
    }, 1200);
  });
  await page1.waitForTimeout(3500); // Admire open photo lightbox with date & description

  // Close inspection lightbox
  await page1.evaluate(() => {
    if (typeof closeInspect === 'function') closeInspect();
  });
  await page1.waitForTimeout(800);

  // Scene C: Scroll down to Room 4 Moon Terrace & open Wax Letter
  await page1.evaluate(() => {
    const seal = document.getElementById('btn-wax-seal');
    if (seal) {
      seal.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => seal.click(), 1400);
    }
  });
  await page1.waitForTimeout(5000); // Admire unfolded love letter on vintage parchment paper

  const v1 = await page1.video();
  await page1.close();
  await ctx1.close();
  if (v1) {
    const p = await v1.path();
    fs.renameSync(p, path.join(videosDir, 'trailer-1d.webm'));
    console.log('1D Feature Trailer finished!');
  }

  // ==========================================
  // 2. RECORD 2D FEATURE SHOWCASE TRAILER
  // ==========================================
  console.log('Recording 2D Feature Showcase Trailer...');
  const ctx2 = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: videosDir, size: { width: 1280, height: 720 } }
  });
  const page2 = await ctx2.newPage();
  await page2.goto('http://localhost:4321/templates/2d.html?demo=1', { waitUntil: 'domcontentloaded' });
  await page2.waitForTimeout(2000);

  // Scene A: Walk couple avatars past exhibits
  await page2.keyboard.down('ArrowRight');
  await page2.waitForTimeout(3000);
  await page2.keyboard.up('ArrowRight');

  // Scene B: Open an exhibit inspection
  await page2.keyboard.press('Space');
  await page2.waitForTimeout(2200);
  await page2.keyboard.press('Escape');
  await page2.waitForTimeout(600);

  // Scene C: Walk to the ballroom stage & trigger Waltz Dance
  await page2.keyboard.down('ArrowRight');
  await page2.waitForTimeout(2000);
  await page2.keyboard.up('ArrowRight');

  await page2.evaluate(() => {
    const btn = document.getElementById('btn-dance-m');
    if (btn) btn.click();
  });
  await page2.waitForTimeout(6000); // 6 seconds of couple dancing the waltz

  const v2 = await page2.video();
  await page2.close();
  await ctx2.close();
  if (v2) {
    const p = await v2.path();
    fs.renameSync(p, path.join(videosDir, 'trailer-2d.webm'));
    console.log('2D Feature Trailer finished!');
  }

  // ==========================================
  // 3. RECORD 3D FEATURE SHOWCASE TRAILER
  // ==========================================
  console.log('Recording 3D Feature Showcase Trailer...');
  const ctx3 = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: videosDir, size: { width: 1280, height: 720 } }
  });
  const page3 = await ctx3.newPage();
  await page3.goto('http://localhost:4321/templates/3d.html?demo=1', { waitUntil: 'domcontentloaded' });
  await page3.waitForTimeout(2500);

  // Scene A: Camera sweeping 360 across palace hall
  await page3.mouse.move(640, 360);
  await page3.mouse.down();
  for (let x = 640; x > 280; x -= 5) {
    await page3.mouse.move(x, 350);
    await page3.waitForTimeout(35);
  }
  await page3.mouse.up();
  await page3.waitForTimeout(1000);

  // Scene B: Inspect a 3D painting up close
  await page3.evaluate(() => {
    if (typeof Insp !== 'undefined' && Insp.open) Insp.open(0);
  });
  await page3.waitForTimeout(2500);
  await page3.evaluate(() => {
    if (typeof Insp !== 'undefined' && Insp.close) Insp.close();
  });
  await page3.waitForTimeout(1000);

  // Scene C: 3D Waltz Dance on Moon Terrace Balcony
  await page3.evaluate(() => {
    const btn = document.getElementById('btn-dance-m');
    if (btn) btn.click();
  });
  await page3.waitForTimeout(6000); // 6 seconds of 3D camera orbiting dancing couple

  const v3 = await page3.video();
  await page3.close();
  await ctx3.close();
  if (v3) {
    const p = await v3.path();
    fs.renameSync(p, path.join(videosDir, 'trailer-3d.webm'));
    console.log('3D Feature Trailer finished!');
  }

  await browser.close();
  server.close();
  console.log('All feature trailers recorded successfully!');
}

recordFeatureTrailers().catch(err => {
  console.error(err);
  process.exit(1);
});

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';

const PORT = 4199;
const PUB = path.resolve('public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.woff2': 'font/woff2',
};

const PHOTO_POOL = ['/videos/poster-1d.jpg', '/videos/poster-2d.jpg', '/videos/poster-3d.jpg'];
const VIDEO_POOL = ['/videos/trailer-1d.mp4', '/videos/trailer-2d.mp4', '/videos/trailer-3d.mp4'];

function buildMuseum(tier) {
  const frames = [];
  // Frames 1–6: 6 real photos (distinct query string so each loads independently)
  for (let i = 0; i < 6; i++) {
    frames.push({
      title: `Зураг #${i + 1}`,
      date: `2025.0${i + 1}.14`,
      desc: `Туршилтын зураг ${i + 1} (бодит JPEG файл).`,
      mediaUrl: `${PHOTO_POOL[i % PHOTO_POOL.length]}?slot=${i + 1}`,
      mediaType: 'image',
    });
  }
  // Frames 7–12: 6 real MP4 videos (3.7MB–5.8MB each, distinct query string so browser spawns 6 independent video decoders)
  for (let i = 0; i < 6; i++) {
    frames.push({
      title: `Бичлэг #${i + 1}`,
      date: `2025.0${i + 7 > 9 ? i + 7 : '0' + (i + 7)}.14`.replace('.00', '.0'),
      desc: `Туршилтын бичлэг ${i + 1} (бодит MP4 видео).`,
      mediaUrl: `${VIDEO_POOL[i % VIDEO_POOL.length]}?slot=${i + 7}`,
      mediaType: 'video',
    });
  }
  return {
    v: 2,
    id: `stress-${tier}`,
    slug: `stress-${tier}`,
    tier,
    him: 'Манлай',
    her: 'Хайр',
    start: '2024-12-01',
    letter: '6 зураг + 6 бодит MP4 бичлэгтэй гүйцэтгэлийн туршилт.\nБүх танхимаар алхаад гацаж байгаа эсэхийг шалгаарай.',
    creatorRole: 'him',
    giftMode: true,
    theme: 'newyear',
    look: { skinHim: 2, skinHer: 1, hairHim: 0, hairHer: 1, dress: 0, suit: 0 },
    frames,
    sculpt: [
      { title: 'Анхны харц', sub: 'Баримал 1', desc: 'Бидний түүх эхэлсэн мөч.' },
      { title: 'Хамтын алхам', sub: 'Баримал 2', desc: 'Өдөр бүрийн дулаан дурсамж.' },
      { title: 'Мөнхийн амлалт', sub: 'Баримал 3', desc: 'Үүрд хамтдаа.' },
    ],
  };
}

const LAUNCHER_HTML = `<!doctype html>
<html lang="mn">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L'AMOUR — 6 Зураг + 6 Бичлэг Стресс Тест</title>
<style>
  body { margin:0; min-height:100vh; display:grid; place-items:center; background:#0f090c; color:#f4ede1; font-family:Inter,system-ui,sans-serif; padding:24px; }
  .box { max-width:560px; width:100%; background:#181014; border:1px solid rgba(232,195,142,.22); border-radius:14px; padding:28px; }
  h1 { margin:0 0 8px; font-size:22px; font-weight:600; color:#f4dfc0; }
  p { margin:0 0 20px; font-size:14px; color:#b9ada6; line-height:1.55; }
  .grid { display:grid; grid-template-columns:repeat(3,1fr); gap:12px; }
  a { display:flex; flex-direction:column; align-items:center; gap:6px; padding:18px 12px; border-radius:10px; text-decoration:none; color:#180e12; background:#e4c48e; font-weight:600; font-size:15px; transition:filter .15s; }
  a:hover { filter:brightness(1.08); }
  a span { font-size:11.5px; font-weight:500; opacity:.78; }
  .meta { margin-top:18px; padding-top:14px; border-top:1px solid rgba(232,195,142,.14); font-size:12px; color:#9e9088; line-height:1.6; }
</style>
</head>
<body>
  <div class="box">
    <h1>6 Зураг + 6 Бодит Бичлэг — Туршилт</h1>
    <p>Жааз 1–6 дээр 6 бодит JPEG зураг, Жааз 7–12 дээр 6 бодит MP4 бичлэг (3.7MB–5.8MB тус бүр) ачаалагдсан. Доороос хувилбараа сонгоод гацалт, FPS, видео тоглуулалтаа шалгаарай.</p>
    <div class="grid">
      <a href="/templates/1d.html?slug=stress-1d" target="_blank">1D Цомог<span>6 зураг + 6 видео</span></a>
      <a href="/templates/2d.html?slug=stress-2d" target="_blank">2D Музей<span>6 зураг + 6 видео</span></a>
      <a href="/templates/3d.html?slug=stress-3d" target="_blank">3D Ордон<span>6 зураг + 6 видео</span></a>
    </div>
    <div class="meta">
      Зөвлөмж: Chrome дээр <b>Option + Cmd + I</b> → <b>Rendering → Frame Rendering Stats</b> асаагаад үзвэл бодит FPS нь дэлгэцийн буланд шууд харагдана.
    </div>
  </div>
</body>
</html>`;

function serveFileWithRange(req, res, fp) {
  const stat = fs.statSync(fp);
  const ext = path.extname(fp).toLowerCase();
  const ct = MIME[ext] || 'application/octet-stream';
  const range = req.headers.range;
  if (range) {
    const m = range.match(/bytes=(\d*)-(\d*)/);
    const start = m && m[1] ? parseInt(m[1], 10) : 0;
    const end = m && m[2] ? parseInt(m[2], 10) : stat.size - 1;
    if (start >= stat.size || end >= stat.size) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      return res.end();
    }
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      'Content-Type': ct,
    });
    return fs.createReadStream(fp, { start, end }).pipe(res);
  }
  res.writeHead(200, {
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
    'Content-Type': ct,
  });
  fs.createReadStream(fp).pipe(res);
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (u.pathname === '/' || u.pathname === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(LAUNCHER_HTML);
  }
  if (u.pathname === '/api/museum') {
    const slug = u.searchParams.get('slug') || '';
    const ref = req.headers.referer || '';
    const tier = slug.includes('1d') || ref.includes('1d.html')
      ? '1d'
      : slug.includes('2d') || ref.includes('2d.html')
        ? '2d'
        : '3d';
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(buildMuseum(tier)));
  }
  const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
  const fp = path.join(PUB, rel);
  if (!fp.startsWith(PUB) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
    res.writeHead(404);
    return res.end('Not found');
  }
  serveFileWithRange(req, res, fp);
});

server.listen(PORT, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${PORT}`;
  console.log(`\n6 Зураг + 6 Бодит MP4 Бичлэг туршилтын сервер аслаа:`);
  console.log(`  Нүүр сонголт: ${url}`);
  console.log(`  1D Цомог:     ${url}/templates/1d.html?slug=stress-1d`);
  console.log(`  2D Музей:     ${url}/templates/2d.html?slug=stress-2d`);
  console.log(`  3D Ордон:     ${url}/templates/3d.html?slug=stress-3d`);
  console.log(`\nЗогсоох бол Ctrl+C дарна уу.\n`);
  exec(`open "${url}"`);
});

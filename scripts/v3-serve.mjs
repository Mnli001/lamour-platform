// L'AMOUR 3D V3 test server: serves public/, answers /api/museum?slug=v3-* with synthetic
// fixtures (no private media, no database) and draws fixture images as SVG under /__fx/.
// Usage: node scripts/v3-serve.mjs [port]   (default 3310)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const PORT = Number(process.argv[2] || process.env.V3_PORT || 3310);
const PUB = path.resolve('public');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff2': 'font/woff2', '.woff': 'font/woff', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm',
};

// Fixture image: /__fx/<w>x<h>-<hue>-<label>.svg — a gradient with a face-height marker and corner ticks,
// so stretching, cropping and colour shifts are visible in screenshots.
function svg(w, h, hue, label) {
  const fs_ = Math.round(Math.min(w, h) / 9);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},55%,62%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360},50%,28%)"/></linearGradient></defs>
<rect width="${w}" height="${h}" fill="url(#g)"/>
<circle cx="${w / 2}" cy="${h * 0.36}" r="${Math.min(w, h) * 0.12}" fill="#F4E7D2" stroke="#741D39" stroke-width="${Math.max(2, Math.min(w, h) / 120)}"/>
<rect x="2" y="2" width="${w - 4}" height="${h - 4}" fill="none" stroke="#D8B875" stroke-width="${Math.max(3, Math.min(w, h) / 80)}"/>
<text x="${w / 2}" y="${h * 0.72}" font-family="Georgia,serif" font-size="${fs_}" fill="#fff" text-anchor="middle">${label}</text>
<text x="${w / 2}" y="${h * 0.72 + fs_ * 1.1}" font-family="Arial" font-size="${fs_ * 0.45}" fill="#fff" text-anchor="middle">${w}×${h}</text>
</svg>`;
}

const LOOK = { skinHim: 1, skinHer: 1, hairHim: 1, hairHer: 2, dress: 1, suit: 1 };
const SCULPT = [{ title: 'Анхны уулзалт', sub: '', desc: '' }, { title: 'Бидний аялал', sub: '', desc: '' }, { title: 'Үүрд хамтдаа', sub: '', desc: '' }];
const emptyFrame = () => ({ title: '', date: '', desc: '', mediaType: null, mediaUrl: '' });
const img = (w, h, hue, label) => ({ mediaType: 'image', mediaUrl: `/__fx/${w}x${h}-${hue}-${encodeURIComponent(label)}.svg` });
const base = (slug, over) => ({
  v: 2, id: slug, slug, tier: '3d', creatorRole: 'him', giftMode: false, theme: 'newyear',
  him: 'Бат', her: 'Сараа', start: '2023-02-14', letter: 'Хайрт минь, чамтай өнгөрүүлсэн өдөр бүр бэлэг.',
  look: { ...LOOK }, frames: Array.from({ length: 12 }, emptyFrame), sculpt: SCULPT.map(s => ({ ...s })), ...over,
});
const SIZES = [[1600, 1200], [1200, 1600], [1400, 1400], [4096, 2048], [2048, 4096], [320, 240], [1920, 1080], [1080, 1920], [1200, 900], [900, 1200], [1500, 1000], [1000, 1500]];
const titled = (i, extra) => ({ title: `Дурсамж ${i + 1}`, date: `2024.0${(i % 9) + 1}.1${i % 9}`, desc: `Туршилтын тайлбар ${i + 1}.`, ...extra });

const FIXTURES = {
  'v3-empty': base('v3-empty', { him: '', her: '', start: '', letter: '' }),
  'v3-partial': base('v3-partial', {
    frames: Array.from({ length: 12 }, (_, i) => i < 5 ? titled(i, img(...SIZES[i], i * 30, `P${i + 1}`)) : emptyFrame()),
  }),
  'v3-full12': base('v3-full12', {
    speechAudio: '/assets/voices/her-1.mp3',
    letter: 'Хайрт минь,\n\n' + 'Чамтай хамт байх мөч бүр миний амьдралын хамгийн гэрэлтэй хэсэг. '.repeat(18) + '\n\nҮүрд чинийх.',
    frames: Array.from({ length: 12 }, (_, i) => titled(i, img(...SIZES[i], i * 30, `F${i + 1}`))),
  }),
  'v3-mixed': base('v3-mixed', {
    frames: Array.from({ length: 12 }, (_, i) => {
      if (i === 2 || i === 7) return titled(i, { mediaType: 'video', mediaUrl: i === 2 ? '/videos/trailer-1d.mp4' : '/videos/trailer-2d.webm' });
      if (i === 5) return titled(i, { mediaType: 'image', mediaUrl: '/__fx/missing-broken.jpg' });
      if (i === 10) return titled(i, { mediaType: 'video', mediaUrl: '/__fx/missing-broken.mp4' });
      return titled(i, img(...SIZES[i], i * 30, `M${i + 1}`));
    }),
  }),
  'v3-longnames': base('v3-longnames', {
    him: 'Батмөнхийн Төмөрбаатар-Эрдэнэсүрэнгийн Ганхуяг Цогтбаатар Ариунболд Өлзийбаяр', // 79
    her: 'Сарантуяагийн Оюун-Эрдэнэ Энхжаргал Цэцэгмаагийн Мөнхзул Гэрэлтуяа Номин-Эрдэнэ',
    frames: Array.from({ length: 12 }, (_, i) => ({
      title: 'Бидний хамгийн анхны хамтдаа өнгөрүүлсэн өвлийн урт шөнийн гэрэлт мөч ' + (i + 1),
      date: '2024 оны 12 дугаар сарын 31-ний шөнө', // 37 of 40
      desc: 'Энэ бол маш урт монгол тайлбар. '.repeat(30),
      ...(i % 2 ? img(...SIZES[i], i * 30, `L${i + 1}`) : { mediaType: null, mediaUrl: '' }),
    })),
  }),
};
for (const [k, v] of Object.entries(FIXTURES)) for (const lk of Object.keys(v)) if (['him', 'her'].includes(lk) && v[lk].length > 80) throw new Error(`${k}.${lk} > 80`);

const server = http.createServer((req, res) => {
  const u = new URL(req.url || '/', 'http://x');
  if (u.pathname === '/api/museum') {
    const fx = FIXTURES[u.searchParams.get('slug')];
    res.writeHead(fx ? 200 : 404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(fx || { error: 'not found' }));
  }
  const m = u.pathname.match(/^\/__fx\/(\d+)x(\d+)-(\d+)-(.+)\.svg$/);
  if (m) {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
    return res.end(svg(+m[1], +m[2], +m[3], decodeURIComponent(m[4])));
  }
  const p = decodeURIComponent(u.pathname === '/' ? '/templates/3d.html' : u.pathname);
  const fp = path.join(PUB, p);
  if (!fp.startsWith(PUB) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
  const size = fs.statSync(fp).size, type = MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream';
  const range = req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
  if (range) { // media elements need ranges to seek
    const s = range[1] ? +range[1] : 0, e = range[2] ? +range[2] : size - 1;
    res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${s}-${e}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': e - s + 1 });
    return fs.createReadStream(fp, { start: s, end: e }).pipe(res);
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' });
  fs.createReadStream(fp).pipe(res);
});
server.listen(PORT, '127.0.0.1', () => console.log(`v3-serve ready http://127.0.0.1:${PORT}/templates/3d.html?slug=v3-full12`));

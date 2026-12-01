// Setup (no manifest/lockfile edits): npm install --no-save --package-lock=false playwright@1.60.0 && npx playwright install chromium firefox webkit
// Run: node scripts/qa-1d.cjs
// QA_BROWSER=webkit or firefox selects another installed Playwright engine.
const assert = require('node:assert/strict');
const { mkdir, readFile } = require('node:fs/promises');
const { createServer } = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const playwright = require('playwright');

const root = path.resolve(__dirname, '..');
const engine = process.env.QA_BROWSER || 'chromium';
const out = path.join(root, '.playwright-mcp', '1d-review', engine);
const template = '/templates/1d.html';
const letter = 'Өглөөний анхны гэрлээс үдшийн сүүлчийн од хүртэл чамтай хамт алхах дуртай.\n\nХайртай шүү.';
const titles = ['Нар мандахын өмнө', 'Нуурын эрэг дээр', 'Замд таарсан гэрэл', 'Цонхон дээрх бороо'];
const draft = {
  v: 2, id: 'synthetic', tier: '1d', slug: 'our-album', him: 'Тэмүүлэн', her: 'Саруул',
  start: '2024-03-18', creatorRole: 'her', giftMode: false, letter,
  look: { skinHim: 2, skinHer: 1, hairHim: 0, hairHer: 1, dress: 0, suit: 0 },
  frames: Array.from({ length: 12 }, (_, i) => ({
    title: titles[i] || 'Дурсамж ' + (i + 1), desc: 'Бидний хамт өнгөрүүлсэн нэгэн өдөр.', date: '2024.03.18',
    mediaType: ['image', 'image', 'video'][i] || null,
    mediaUrl: ['/landscape.svg', '/portrait.svg', '/walk.webm'][i] || ''
  })),
  sculpt: ['Уулзалт', 'Хоёр зүрх', 'Үүрд хамт'].map(title => ({ title, sub: 'Уран баримал', desc: 'Хамтдаа.' }))
};

function landscape(portrait) {
  const w = portrait ? 420 : 960;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="640" viewBox="0 0 960 640" preserveAspectRatio="xMidYMid slice">
    <defs><linearGradient id="sky" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#614b58"/><stop offset=".57" stop-color="#df9a77"/><stop offset="1" stop-color="#e8c4a4"/></linearGradient></defs>
    <rect width="960" height="640" fill="url(#sky)"/><circle cx="540" cy="245" r="70" fill="#f8d7a7"/>
    <path d="M0 340L184 274l95 46 186-63 168 63 121-45 206 62v303H0" fill="#977676"/>
    <path d="M0 360l171 20 133-42 233 23 189-52 234 46v285H0" fill="#735f67"/>
    <path d="M0 424q224-62 444-34t516-31v281H0" fill="#514855"/>
    <path d="M0 480q195-31 339-16t357-34 264 10v200H0" fill="#393641"/></svg>`;
}

const html = () => readFile(path.join(root, 'public/templates/1d.html'));
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === template) {
      res.setHeader('content-type', 'text/html;charset=utf-8');
      return res.end(await html());
    }
    if (url.pathname === '/legacy-gift') {
      const gift = {
        id:'older-1d', giftMode:true, him:'Хангай', her:'Ану', letter:'Миний дурсамж',
        frames:[{title:'Хуучин зураг'}], media:[{type:'image',
          data:'data:image/png;base64,' + (await readFile(path.join(out,'desktop-cover.png'))).toString('base64')}]
      };
      const tag = '<script type="application/json" id="lamour-data">';
      res.setHeader('content-type','text/html;charset=utf-8');
      return res.end((await html()).toString().replace(tag + '</script>', tag + JSON.stringify(gift) + '</script>'));
    }
    if (url.pathname === '/studio-fixture') {
      res.setHeader('content-type', 'text/html;charset=utf-8');
      return res.end(`<script>onmessage=e=>{if(e.origin===location.origin&&e.data.type==='lamour-ready')
        e.source.postMessage({type:'lamour-data',data:${JSON.stringify(draft)}},location.origin)}</script>
        <iframe src="${template}?preview=1&season=off" style="width:95vw;height:95vh"></iframe>`);
    }
    if (url.pathname === '/api/museum' && url.searchParams.get('slug') === draft.slug) {
      res.setHeader('content-type', 'application/json');
      return res.end(JSON.stringify(draft));
    }
    if (['/landscape.svg', '/portrait.svg'].includes(url.pathname)) {
      res.setHeader('content-type', 'image/svg+xml');
      return res.end(landscape(url.pathname === '/portrait.svg'));
    }
    if (url.pathname === '/walk.webm') {
      res.setHeader('content-type', 'video/webm');
      return res.end(await readFile(path.join(root, 'public/videos/trailer-1d.webm')));
    }
    res.writeHead(404).end();
  } catch (error) { res.writeHead(500).end(String(error)); }
});

async function ready(page) {
  await page.locator('#loading').waitFor({state: 'hidden'});
}
async function enter(page) {
  await page.locator('#btn-enter').click();
  await page.locator('#cover').waitFor({state: 'hidden'});
}
async function screenshot(page, name) {
  await page.screenshot({ path: path.join(out, name + '.png') });
}
async function download(page, selector, filename) {
  const [item] = await Promise.all([page.waitForEvent('download'), page.locator(selector).click()]);
  const file = path.join(out, filename);
  await item.saveAs(file);
  return file;
}

async function published(page, origin, mobile) {
  const variant = mobile ? 'mobile' : 'desktop';
  await page.goto(origin + template + '?slug=our-album&season=off');
  await ready(page);
  assert.equal(await page.locator('#btn-edit').isVisible(), false);
  assert.deepEqual(await page.evaluate(() => window.openedDatabases), []);
  assert.equal(await page.locator('#cover-names').textContent(), 'Тэмүүлэн & Саруул');
  await screenshot(page, variant + '-cover');
  await enter(page);
  assert.equal(await page.locator('.exhibit-card').count(), 12);
  assert.equal(await page.locator('.sculpture-showcase').count(), 3);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await screenshot(page, variant + '-gallery');
  await page.locator('#ex-card-0').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#i-title').textContent(), titles[0]);
  const seen = new Set();
  for (let i = 0; i < 15; i++) {
    seen.add(await page.locator('#i-title').textContent());
    await page.locator('#i-next').click();
  }
  assert.equal(seen.size, 15);
  assert.equal(await page.locator('#i-title').textContent(), titles[0]);
  await page.locator('#i-close').click();
  await page.locator('#ex-card-2').scrollIntoViewIfNeeded();
  const checkVideo = paused => page.waitForFunction(wanted => {
    const v = document.querySelector('#vp-2 video');
    return v && v.paused === wanted;
  }, paused, { timeout: 10000 });
  await checkVideo(mobile);
  assert.equal(await page.locator('#ex-card-1').getAttribute('data-composition'), 'portrait');
  await page.locator('.r-tab[data-target="room-north"]').click();
  await page.locator('#btn-wax-seal').scrollIntoViewIfNeeded();
  await checkVideo(true);
  await screenshot(page, variant + '-seal');
  await page.locator('#btn-wax-seal').click();
  await page.waitForFunction(expected => document.getElementById('l-body').textContent === expected, letter);
  assert.ok((await page.locator('#l-to').textContent()).includes(draft.him));
  await page.locator('#letter-paper').evaluate(el => window.scrollBy({
    top: el.getBoundingClientRect().top - 110, behavior:'instant'
  }));
  await screenshot(page, variant + '-letter');
  await page.locator('#letter-save').click();
  const file = await download(page, '#snap-save', variant + '-keepsake.png');
  const png = await readFile(file);
  assert.equal(png.subarray(1,4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), 1080);
  assert.equal(png.readUInt32BE(20), 1350);
  await page.locator('#snap-close').click();
  await page.locator('#read-again').click();
  await page.locator('#btn-enter').waitFor({state:'visible'});
  console.log('PASS ' + variant + ' published names, lock, layout, 15 exhibits, video pause, letter, PNG, replay');
}

async function preview(page, origin) {
  await page.goto(origin + '/studio-fixture');
  const frame = page.frameLocator('iframe');
  await frame.locator('#loading').waitFor({state:'hidden'});
  assert.equal(await frame.locator('#btn-edit').isVisible(), false);
  assert.deepEqual(await frame.locator('html').evaluate(() => window.openedDatabases), []);
  const edit = structuredClone(draft);
  edit.frames[0].title = 'Шинэ өдөр';
  edit.him = 'Тэнүүн';
  await page.evaluate(data => document.querySelector('iframe').contentWindow.postMessage({type:'lamour-data', data}, location.origin), edit);
  await frame.getByText(edit.frames[0].title, {exact:true}).first().waitFor({state:'attached'});
  assert.ok((await frame.locator('#cover-names').textContent()).includes(edit.him));
  for (const count of [1, 12, 0]) {
    const update = structuredClone(edit);
    for (const [i, entry] of update.frames.entries()) {
      entry.mediaType = i < count ? 'image' : null;
      entry.mediaUrl = i < count ? '/portrait.svg' : '';
    }
    await page.evaluate(data => document.querySelector('iframe').contentWindow.postMessage({type:'lamour-data', data}, location.origin), update);
    const inside = page.frames().find(f => f.url().includes('?preview'));
    await inside.waitForFunction(n => document.querySelectorAll('.exhibit-card img').length === n,count);
    assert.equal(await frame.locator('.exhibit-card').count(), 12);
  }
  console.log('PASS same-origin Studio handshake, edits, lock, 1 / 12 / 0 images');
}

async function standalone(page, origin) {
  await page.goto(origin + template + '?season=ny');
  await ready(page);
  await enter(page);
  await page.locator('#btn-edit').click();
  await page.locator('[data-k="her"]').fill('Номин');
  await page.locator('input[data-up="0"]').setInputFiles({
    name:'memory.png', mimeType:'image/png', buffer: await readFile(path.join(out, 'desktop-cover.png'))
  });
  await page.locator('[data-rst="0"]').waitFor({state:'visible'});
  await page.locator('#ed-done').click();
  await page.locator('#editor.on').waitFor({state:'detached'});
  await page.reload();
  await ready(page);
  assert.ok((await page.locator('#cover-names').textContent()).includes('Номин'));
  await enter(page);
  await page.locator('#btn-edit').click();
  const file = await download(page, '#ed-gift', 'standalone-gift.html');
  await page.goto(pathToFileURL(file).href);
  await ready(page);
  assert.equal(await page.locator('#btn-edit').isVisible(), false);
  assert.ok((await page.locator('#cover-names').textContent()).includes('Номин'));
  await enter(page);
  await page.locator('#ex-card-0').click();
  await page.waitForFunction(() => document.querySelector('#i-media img')?.naturalWidth > 0);
  console.log('PASS editor, upload, IndexedDB reload, HTML export, file:// gift reopened with embedded image and gift lock');
}

async function main() {
  await mkdir(out, { recursive: true });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await playwright[engine].launch();
    console.log(engine + ' ' + browser.version());
    for (const mobile of [false, true]) {
      const context = await browser.newContext({
        viewport: mobile ? {width:390,height:844} : {width:1440,height:900},
        hasTouch:mobile, reducedMotion:mobile ? 'reduce' : 'no-preference',
        locale:'mn-MN', timezoneId:'Asia/Ulaanbaatar', acceptDownloads:true
      });
      await context.route(/^https?:\/\//, route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
      await context.addInitScript(() => {
        window.openedDatabases = [];
        const open = IDBFactory.prototype.open;
        IDBFactory.prototype.open = function(...args) {
          window.openedDatabases.push(args[0]);
          return open.apply(this, args);
        };
      });
      const page = await context.newPage();
      page.setDefaultTimeout(30000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await published(page, origin, mobile);
      if (!mobile) {
        await page.goto(origin + template + '?demo=1&season=ny');
        await ready(page);
        assert.equal(await page.locator('#btn-edit').isVisible(), false);
        assert.equal(await page.locator('.lamour-demo-link').getAttribute('href'), '/create?tier=1d');
        await screenshot(page, 'demo-seasonal-cover');
        await enter(page);
        await page.locator('#btn-fireworks').click();
        await page.locator('#btn-music').click();
        assert.deepEqual(await page.evaluate(() => window.openedDatabases), []);
        await page.goto(origin + template + '?slug=missing');
        await page.getByText('Энэ холбоосоор нээгдэх музей олдсонгүй.').waitFor();
        console.log('PASS isolated seasonal demo and unavailable gift state');
        await page.goto(origin + '/legacy-gift');
        await ready(page);
        assert.equal(await page.locator('#btn-edit').isVisible(), false);
        assert.equal(await page.locator('#cover-names').textContent(),'Хангай & Ану');
        await enter(page);
        assert.equal(await page.locator('.exhibit-card').count(),12);
        await page.locator('#ex-card-0').click();
        assert.equal(await page.locator('#i-title').textContent(),'Хуучин зураг');
        await page.waitForFunction(() => document.querySelector('#i-media img')?.naturalWidth > 0);
        assert.deepEqual(await page.evaluate(() => window.openedDatabases), []);
        console.log('PASS sparse legacy embed with inline media, gift lock, no draft storage');
        await preview(page, origin);
        await standalone(page, origin);
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser?.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}
main().catch(error => {console.error(error); process.exitCode = 1;});

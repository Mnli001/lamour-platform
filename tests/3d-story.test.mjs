import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext, Script } from 'node:vm';

// CRLF checkouts (Windows autocrlf) must match the same '\n' anchors as LF ones.
const html = readFileSync(new URL('../public/templates/3d.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
function section(start, end) {
  const i = html.indexOf(start);
  const j = html.indexOf(end, i + 1);
  assert.ok(i >= 0 && j > i, start);
  return html.slice(i, j);
}

test('classic museum script parses and has one video distance controller', () => {
  new Script(section('<script>\n(function ()', '</script>').slice('<script>'.length));
  assert.doesNotMatch(html, /Insp\.idx|fr && fr\.pos/);
});

test('tour keeps the letter and memories open until an explicit action', () => {
  const story = section('function storyChapters()', 'function openJourney()');
  assert.doesNotMatch(story, /setTimeout|setInterval/);
  for (const trial of [false, true]) {
    const context = {
      TRIAL_LOCKED: trial,
      data: { frames: [{}, { mediaType: 'video' }], sculpt: [{ title: 'Хамт' }] },
      Insp: { list: [{ kind: 'frame', idx: 0 }, { kind: 'sculpt', idx: 0 }, { kind: 'frame', idx: 1 }] },
      daysTogether: () => 400,
    };
    const chapters = Array.from(runInNewContext(story + '\nstoryChapters()', context));
    assert.deepEqual(chapters.slice(0,2).map(c => c.i), [1,2]);
    assert.equal(chapters.some(c => c.stage === 'dinner'), !trial);
    assert.deepEqual(chapters.slice(-4).map(c => c.stage), ['embrace', 'waltz', 'letter', 'finale']);
  }
});

test('tour bookmark survives reopening and tolerates disabled browser storage', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key), setItem: (key,val) => values.set(key,val) };
  const bookmark = (id, localStorage) => runInNewContext(
    section('function storyBookmark(', 'function startTour(') + '\nstoryBookmark',
    { W_KEY: () => id, localStorage }
  );
  bookmark('gift-a', storage)(9);
  assert.equal(bookmark('gift-a', storage)(), 9);
  assert.equal(bookmark('gift-b', storage)(), 0);
  assert.equal(bookmark('gift-a', null)(8), 0);
});

test('an inspected video stays playing away from the avatar, and pauses on exit', () => {
  const el = { paused: true, play() { this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; } };
  const tick = runInNewContext(section('function manageVideos(', 'let _livTick')+'\nmanageVideos', {
    media: [{ type: 'video', el }], _vidTick: 0, FRAMES: [{ slot: { pos: { x: 0, z: 0 } } }],
  });
  const far = { x: 40, z: 2 };
  tick(.6, far, 0);
  assert.equal(el.paused, false);
  tick(.6, far, -1);
  assert.equal(el.paused, true);
  tick(.6, { x: 2, z: 2 }, -1);
  assert.equal(el.paused, false);
});

test('hosted media uses the boot queue, subsequent Studio changes update only one frame', () => {
  const mediaLoadQueue = [], changed = [];
  const frames = Array.from({ length: 12 }, (_, i) => ({ mediaType: 'image', mediaUrl: '/img/' + i }));
  const sync = runInNewContext(section('function syncFrameMedia(', 'function refreshPreview(')+'\nsyncFrameMedia', {
    mediaLoadQueue, data: { frames }, resetMedia() {}, applyMedia: async i => changed.push(i),
  });
  sync(null);
  assert.equal(mediaLoadQueue.length, 12);
  assert.deepEqual(changed, []);
  const old = structuredClone(frames);
  frames[8].mediaUrl = '/img/new';
  sync({ frames: old });
  assert.deepEqual(changed, [8]);
});

test('GEMINI-3D-FIX-01: opening IK, doorway trim, music mood, unified pause, and InstancedMesh', () => {
  assert.doesNotMatch(html, /hand\.t\.set\(0,\s*1\.08,\s*6\.12\)/);
  assert.match(html, /if \(IntroCine\.joined && t > 22\) holdHands/);
  assert.doesNotMatch(html, /trim\(W,\s*cx,\s*z1 - 0\.03,\s*0\)/);
  assert.match(html, /\[-1,\s*1\]\.forEach\(side => trim\(7\.8,\s*side \* 5\.75,\s*z1 - 0\.03,\s*0\)\)/);
  assert.match(html, /if \(IntroCine && IntroCine\.on\) return \(IntroCine\.joined && IntroCine\.time >= 22\) \? 'castle' : 'intro'/);
  assert.match(html, /fNeedles\.frustumCulled = false;\s*fFrost\.frustumCulled = false;/);
  assert.match(html, /body\.inspect #story-card,body\.lett #story-card,body\.ending #story-card/);
  assert.match(html, /Tour\.on && Tour\.paused && Tour\._pausedMs/);
  assert.match(html, /const simDt = storyPaused \? 0 : dt;/);
});

test('GEMINI-3D-FIX-01: Phase12Opt measures real 10 FPS on 100ms frames and scales 4096x2048 textures per quality', () => {
  const optSrc = section('const Phase12Opt = (() => {', '})();\n\nboot().catch');
  let nowMs = 1000;
  const bodyClasses = new Set();
  const doc = {
    hidden: false,
    body: {
      classList: {
        add: c => bodyClasses.add(c),
        remove: c => bodyClasses.delete(c),
      },
    },
    addEventListener() {},
    createElement(tag) {
      assert.equal(tag, 'canvas');
      return { width: 0, height: 0, getContext: () => ({ drawImage() {} }) };
    },
  };
  const makeCtx = (quality) => {
    nowMs = 1000;
    const ctx = {
      QUALITY: quality,
      IS_MOBILE: false,
      renderer: { shadowMap: {} },
      PERF: { cap: 1 },
      THREE: { PCFSoftShadowMap: 1, BasicShadowMap: 2 },
      dirLight: {},
      scene: { traverse() {} },
      dyn: {},
      performance: { now: () => nowMs },
      document: doc,
      window: { addEventListener() {} },
    };
    const opt = runInNewContext(optSrc + '})();\nPhase12Opt', ctx);
    opt.init();
    return opt;
  };

  // 10 FPS simulation (100ms per frame over 2.4s)
  const optHigh = makeCtx('high');
  optHigh.tick();
  for (let i = 0; i < 24; i++) {
    nowMs += 100;
    optHigh.tick();
  }
  assert.ok(Math.abs(optHigh.getFps() - 10) <= 1, `expected ~10 FPS, got ${optHigh.getFps()}`);

  // 4096x2048 scaling across Low (512), Medium (1024), High (2048) without mutating original image
  const origImg = { naturalWidth: 4096, naturalHeight: 2048 };
  for (const [q, expW, expH] of [['low', 512, 256], ['medium', 1024, 512], ['high', 2048, 1024]]) {
    const optQ = makeCtx(q);
    const scaled = optQ.scaleImageForTex(origImg);
    assert.equal(scaled.width, expW);
    assert.equal(scaled.height, expH);
    assert.equal(origImg.naturalWidth, 4096);
    assert.equal(origImg.naturalHeight, 2048);
  }
});

test('Multi-agent audit: zero burstHearts typos, unculled garden InstancedMeshes, all Phase8 secrets walkable', () => {
  assert.doesNotMatch(html, /\bburstHearts\b/);
  assert.match(html, /rm\.frustumCulled = false;/);
  assert.match(html, /lm\.frustumCulled = false;/);
  assert.match(html, /pm\.frustumCulled = false;/);
  assert.match(html, /wRM\.frustumCulled = false;/);
  assert.match(html, /wLM\.frustumCulled = false;/);
  const walkSrc = section('function walkable(', 'const BODY_R =');
  const walkable = runInNewContext(walkSrc + '\nwalkable', {
    TRIAL_LOCKED: false,
    fpZ: x => -24 + Math.sin((x - 44) * 0.14) * 3,
    LOOK: { x: 66.5, z: -24, r: 4.5 },
  });
  for (const [id, x, z] of [
    ['note', -18.5, -26.5],
    ['photo', 17.2, -12.8],
    ['quote', 19.5, -36.5],
    ['anim', -25.0, -41.5],
    ['path', 7.8, 33.5],
  ]) {
    assert.equal(walkable(x, z), true, `Phase8 secret ${id} at (${x}, ${z}) must be walkable`);
  }
});
test('GEMINI-3D-FIX-02 F01: updateReel copies canvas pixels via drawImage and styles canvas like img', () => {
  assert.match(html, /#memory-reel img,#memory-reel canvas\{/);
  let drew = false;
  const fakeSrcCanvas = { width: 512, height: 256, getContext: () => ({}), tagName: 'CANVAS' };
  const appended = [];
  const reelRoot = {
    hidden: false,
    querySelectorAll: () => [],
    replaceChildren() { this.children = []; },
    append(...els) { appended.push(...els); },
  };
  const doc = {
    getElementById: id => id === 'memory-reel' ? reelRoot : null,
    createElement(tag) {
      if (tag === 'canvas') {
        return {
          width: 0, height: 0, attrs: {},
          setAttribute(k, v) { this.attrs[k] = v; },
          getContext: () => ({ drawImage(src, x, y, w, h) { drew = (src === fakeSrcCanvas && w === 512 && h === 256); } }),
        };
      }
      return { textContent: '' };
    },
  };
  const fnSrc = section('function cleanupMemoryReel()', 'function syncTourPauseUI()') + '\n' + section('function updateReel()', 'function storyHug()');
  const updateReel = runInNewContext(fnSrc + '\nupdateReel', {
    document: doc,
    $: id => doc.getElementById(id),
    Tour: { on: true, paused: false, age: 0, slide: -1, reel: [0] },
    media: [{ type: 'image', tex: { image: fakeSrcCanvas } }],
    data: { frames: [{ title: 'Төгсгөлийн зураг', date: '2026.12.17' }] },
    daysTogether: () => 400,
    HTMLCanvasElement: class {},
  });
  updateReel();
  assert.equal(drew, true, 'updateReel must drawImage pixels from scaled canvas instead of cloneNode(false)');
  assert.equal(appended[0]?.attrs?.role, 'img');
  assert.equal(appended[0]?.attrs?.['aria-label'], 'Төгсгөлийн зураг');
  assert.equal(appended[1]?.textContent, '2026.12.17 · Төгсгөлийн зураг');
});

test('GEMINI-3D-FIX-02 F02: manageVideos never calls play() while Story Mode is paused', () => {
  let playCalls = 0;
  const el = { paused: true, play() { playCalls++; this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; } };
  const tick = runInNewContext(section('function manageVideos(', 'let _livTick') + '\nmanageVideos', {
    Tour: { on: true, paused: true },
    media: [{ type: 'video', el }],
    _vidTick: 0,
    FRAMES: [{ slot: { pos: { x: 0, z: 0 } } }],
  });
  tick(0.6, { x: 0, z: 0 }, 0);
  assert.equal(playCalls, 0);
  assert.equal(el.paused, true);
  assert.match(html, /function unlockFrameVideos\(\) \{\s*if \(isStoryPaused\(\)\) return;/);
  assert.match(html, /Film\._hidPaused && Film\.m && !Film\.userPaused && !isStoryPaused\(\)/);
});

test('GEMINI-3D-FIX-02 F03: restoreTourAudio restores saved gain on exit without replaying old chapter media', () => {
  let gainVal = 0.0001;
  let mediaPlayed = 0;
  let voicePlayed = 0;
  let musicPlayed = 0;
  const Tour = {
    on: true, paused: false, _pausedMs: 1000,
    _pausedMedia: [0], _pausedReelVideo: false, _pausedVoice: true,
    _wasAudioEnabled: true, _wasMusicPlaying: true, _prevMasterGain: 0.72,
  };
  const restore = runInNewContext(section('function restoreTourAudio(', 'function toggleTourPause()') + '\nrestoreTourAudio', {
    Tour,
    Dance: { on: false, t0: 0 },
    Dine: { active: false },
    media: [{ type: 'video', el: { play() { mediaPlayed++; return Promise.resolve(); } } }],
    $: () => ({ ended: false, play() { voicePlayed++; return Promise.resolve(); }, querySelector: () => null }),
    Audio: { enabled: true, ctx: { currentTime: 10 }, master: { gain: { setTargetAtTime(v) { gainVal = v; } } } },
    Music: { on: true, ducked: false, el: { play() { musicPlayed++; return Promise.resolve(); } } },
    performance: { now: () => 6000 },
  });
  restore(false);
  assert.equal(mediaPlayed, 0);
  assert.equal(voicePlayed, 0);
  assert.equal(musicPlayed, 0);
  assert.equal(gainVal, 0.72);
  Tour._prevMasterGain = 0;
  Tour._wasAudioEnabled = true;
  restore(false);
  assert.equal(gainVal, 0);
  assert.equal(Tour._pausedMs, 0);
});

test('GEMINI-3D-FIX-02 F04: audit scripts check #loading.out and fail on timeout instead of faking loadMs', () => {
  for (const fname of ['../audit-v2-full.mjs', '../audit-fixes-only.mjs']) {
    const scriptSrc = readFileSync(new URL(fname, import.meta.url), 'utf8');
    assert.match(scriptSrc, /classList\.contains\('out'\)/);
    assert.doesNotMatch(scriptSrc, /classList\.contains\('off'\)/);
    assert.match(scriptSrc, /report\.loadMs = null;/);
    assert.match(scriptSrc, /process\.exitCode = 1;/);
  }
});

test('GEMINI-3D-FIX-02 F05-F07: umbrella grip marker, solo selfie visibility resolver, and non-truncating paused badge', () => {
  assert.match(html, /umb\.userData\.gripLocalY = 0\.0;/);
  assert.match(html, /function applyAvatarVisibility\(showMe = true\)/);
  assert.match(html, /const hidePartner = typeof Selfie !== 'undefined' && Selfie\.on && Selfie\.cam === 'solo';/);
  assert.match(html, /\} finally \{[\s\S]*applyAvatarVisibility\(true\)/);
  assert.match(html, /id="tour-paused-badge"/);
  assert.doesNotMatch(html, /body\.tour-paused #tour-lbl::after\{/);
  assert.match(html, /btn\.setAttribute\('aria-label', paused \? 'Үргэлжлүүлэх' : 'Түр зогсоох'\)/);
});


test('film loading and muted retry respect a story pause and a replaced film', async () => {
  let paused = true, plays = 0;
  const m = {};
  const ctx = {
    m, userPaused: false, isStoryPaused: () => paused,
    v: { play() { plays++; return Promise.reject(new Error('blocked')); } },
  };
  const start = runInNewContext('const m = this.m; ' + section('const canStart = () => this.m === m', "v.addEventListener('loadeddata'") + '\nstartFilm', ctx);
  start();
  assert.equal(plays, 0);
  paused = false;
  start();
  paused = true;
  await Promise.resolve();
  assert.equal(plays, 1);
  paused = false;
  ctx.m = {};
  start();
  assert.equal(plays, 1);
});

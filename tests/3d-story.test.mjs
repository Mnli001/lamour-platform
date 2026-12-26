import { test } from 'node:test';
import { palWords } from '../src/lib/feel.mjs';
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
      data: { letter: 'Чамдаа', frames: [{}, { mediaType: 'video' }], sculpt: [{ title: 'Хамт' }] },
      Insp: { list: [{ kind: 'frame', idx: 0 }, { kind: 'sculpt', idx: 0 }, { kind: 'frame', idx: 1 }] },
      daysTogether: () => 400, FRAMES: [],
    };
    const chapters = Array.from(runInNewContext(story + '\nstoryChapters()', context));
    assert.deepEqual(chapters.slice(0,2).map(c => c.i), [2,1]); // a clip of theirs comes before a sculpture
    assert.equal(chapters.some(c => c.stage === 'dinner'), !trial);
    assert.deepEqual(chapters.slice(-4).map(c => c.stage), ['embrace', 'waltz', 'letter', 'finale']);
    // nobody wrote and nobody spoke: no letter is announced; a recorded voice alone still is one
    context.data.letter = '';
    assert.equal(runInNewContext(story + '\nstoryChapters()', context).some(c => c.stage === 'letter'), false);
    context.data.speechAudio = '/api/media/voice';
    assert.equal(runInNewContext(story + '\nstoryChapters()', context).some(c => c.stage === 'letter'), true);
  }
});

test('a photograph the network never delivered is not one of the three the story asks about', () => {
  const FRAMES = Array.from({ length: 5 }, () => ({})), data = { letter: '', sculpt: [], frames: FRAMES.map((_, i) => ({ mediaType: 'image', mediaUrl: '/m/' + i, title: i === 1 ? 'Зун' : '' })) };
  const memories = runInNewContext(section('function storyMemories()', 'function storyBookmark(') + '\nstoryMemories', { data, FRAMES, Insp: { list: FRAMES.map((_, idx) => ({ kind: 'frame', idx })) } });
  assert.deepEqual(Array.from(memories(), m => m.rank), [0, 0, 0, 0, 0]);
  FRAMES[1].lost = FRAMES[2].lost = {};
  assert.deepEqual(Array.from(memories(), m => [m.i, m.rank].join()), ['0,0', '1,1', '3,0', '4,0']); // its own words stay, an empty frame without words does not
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
  assert.match(html, /if \(IntroCine\.joined && t > 22\) \{ if \(!pals\(\)\) holdHands/);
  assert.doesNotMatch(html, /trim\(W,\s*cx,\s*z1 - 0\.03,\s*0\)/);
  assert.match(html, /\[-1,\s*1\]\.forEach\(side => trim\(7\.8,\s*side \* 5\.75,\s*z1 - 0\.03,\s*0\)\)/);
  assert.match(html, /if \(IntroCine && IntroCine\.on\) return \(IntroCine\.joined && IntroCine\.time >= 22\) \? 'castle' : 'intro'/);
  assert.ok(html.includes("[fNeedles,fFrost,fTrunks]) addSpatialInstances(scene,part,18)"));
  assert.match(html, /body\.insp #story-card,body\.lett #story-card,body\.ending #story-card/);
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
      navigator: { deviceMemory: 4 },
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

  // 4096x2048 scaling across Low (1024), Medium (1024), High (2048) without mutating original image
  const origImg = { naturalWidth: 4096, naturalHeight: 2048 };
  for (const [q, expW, expH] of [['low', 1024, 512], ['medium', 1024, 512], ['high', 2048, 1024]]) {
    const optQ = makeCtx(q);
    const scaled = optQ.scaleImageForTex(origImg);
    assert.equal(scaled.width, expW);
    assert.equal(scaled.height, expH);
    assert.equal(origImg.naturalWidth, 4096);
    assert.equal(origImg.naturalHeight, 2048);
  }
});

test('Multi-agent audit: zero burstHearts typos, bounded garden instance cells, all Phase8 secrets walkable', () => {
  assert.doesNotMatch(html, /\bburstHearts\b/);
  assert.ok(html.includes("addSpatialInstances(scene,rm,"));
  assert.ok(html.includes("addSpatialInstances(scene,lm,"));
  assert.match(html, /pm\.frustumCulled = false;/);
  assert.ok(html.includes("addSpatialInstances(scene,wRM,"));
  assert.ok(html.includes("addSpatialInstances(scene,wLM,"));
  const walkSrc = section('function walkable(', 'const BODY_R =');
  const walkable = runInNewContext(walkSrc + '\nwalkable', {
    TRIAL_LOCKED: false, Club: null,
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
test('the last light raises every photograph and clip that is really there, not only the three of the story', () => {
  const canvas = { width: 512, height: 256 }, clip = { videoWidth: 320 };
  const Ending = runInNewContext(section('const Ending = {', '/** one voice from beginning to end') + '\nEnding', {
    storyMemories: () => [0, 1, 2, 3, 4].map(i => ({ i })),
    Insp: { list: [{ kind: 'frame', idx: 0 }, { kind: 'frame', idx: 1 }, { kind: 'frame', idx: 2 }, { kind: 'sculpt', idx: 0 }, { kind: 'frame', idx: 3 }] },
    media: [{ type: 'image', tex: { image: canvas } }, { type: 'video', el: clip }, null, { type: 'image', tex: null }],
  });
  assert.deepEqual(Array.from(Ending.photos()), [canvas, clip]);
  // the program adds no fireworks, hearts or chimes of its own while the story is being told
  for (const start of ['chime() {', 'function heartBurst(', 'function nyBurst(']) assert.match(section(start, '\n    for (').slice(0, 220), /inStory\(\)/);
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
  // the badge over the picture is gone: the one gold button itself says how to go on
  assert.match(html, /\$\('btn-tour-next'\)\.textContent = paused \? 'Үргэлжлүүлэх' : 'Цааш';/);
  assert.doesNotMatch(html, /body\.tour-paused #tour-lbl::after\{/);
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

test('GEMINI-01-PARK: Ferris wheel upright gondolas, unified ride sync/exit, fence clearance, and park walkways', () => {
  // 1. Fence clearance & InstancedMesh bulb optimization checks
  assert.match(html, /cx:\s*39\.35,\s*cy:\s*7\.85,\s*cz:\s*-51\.5,\s*r:\s*5\.4/);
  assert.match(html, /const fwBulbs = new THREE\.InstancedMesh\(new THREE\.SphereGeometry\(0\.072,\s*8,\s*8\),\s*pkWarmGlowMat,\s*64\)/);
  assert.match(html, /const carBulbs = new THREE\.InstancedMesh\(new THREE\.SphereGeometry\(0\.068,\s*8,\s*8\),\s*pkBulbMat,\s*18\)/);
  // Signpost moved off walkway/arch pillar & Date Park fork post added
  assert.doesNotMatch(html, /addFingerPost\(26\.2,\s*-40\.8,/);
  assert.match(html, /addFingerPost\(23\.3,\s*-37\.15,/);
  assert.match(html, /addFingerPost\(30\.25,\s*-40\.15,/);

  // 2. Verify walkable() accepts both Ferris & Carousel safe exit points and stays inside fence (x < 41.4)
  const walkSrc = section('function walkable(', 'const BODY_R =');
  const walkable = runInNewContext(walkSrc + '\nwalkable', {
    TRIAL_LOCKED: false, Club: null,
    fpZ: x => -24 + Math.sin((x - 44) * 0.14) * 3,
    LOOK: { x: 66.5, z: -24, r: 4.5 },
  });
  for (const [label, x, z] of [
    ['ferris exitHIM', 36.85, -48.95],
    ['ferris exitHER', 37.35, -48.65],
    ['carousel exitHIM', 35.15, -33.15],
    ['carousel exitHER', 35.85, -33.15],
  ]) {
    assert.equal(walkable(x, z), true, `${label} (${x}, ${z}) must be walkable`);
  }
  assert.ok(39.35 + 1.12 < 41.4 - 0.5, 'Ferris wheel east A-frame leg must stay clear of estate fence');

  // 3. Simulate Phase6FX Ferris ride lifecycle across 0%, 25%, 50%, 75%, 100% + cancel/stopRide
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
    multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  }
  const makeAvatar = (pelvis, seatY) => ({
    D: { pelvis, seatY },
    mode: 'loco',
    speed: 0,
    mb: 0,
    heading: 0,
    vel: new Vec3(),
    ik: { L: { w: 1 }, R: { w: 1 } },
    root: {
      position: new Vec3(37.1, 0, -48.9),
      rotation: { set() {} },
      updateMatrixWorld() {},
    },
    pelvis: { position: { y: pelvis } },
    spine: { rotation: { x: 0 } },
    chest: { rotation: { x: 0 } },
    head: { rotation: { x: 0, y: 0 } },
    legs: { L: { hip: { rotation: { set() {} } }, knee: { rotation: { set() {} } } }, R: { hip: { rotation: { set() {} } }, knee: { rotation: { set() {} } } } },
    arms: { L: { sh: { rotation: { set() {} } }, el: { rotation: { x: 0 } } }, R: { sh: { rotation: { set() {} } }, el: { rotation: { x: 0 } } } },
  });
  const HIM = makeAvatar(1.018, 0.588);
  const HER = makeAvatar(0.955, 0.578);
  const wheel = { rotation: { x: 0 }, updateMatrixWorld() {} };
  const gondolas = Array.from({ length: 8 }, (_, i) => {
    const base = (i / 8) * Math.PI * 2;
    return {
      rotation: { x: 0 },
      localToWorld(v) {
        const rx = wheel.rotation.x;
        const a = base - rx;
        const hy = 7.85 + Math.sin(a) * 5.4;
        const hz = -51.5 + Math.cos(a) * 5.4;
        v.x += 39.35;
        v.y += hy;
        v.z += hz;
        return v;
      },
    };
  });
  const romBar = { classList: { hidden: true, add() { this.hidden = true; }, remove() { this.hidden = false; } } };
  const camera = { zoom: 1.15, aspect: 390 / 844, updateProjectionMatrix() {} };
  const p6Src = section('const Phase6FX = {', 'function buildPhase6Locations()');
  const Phase6FX = runInNewContext(p6Src + '\nPhase6FX', {
    THREE: { Vector3: Vec3 },
    camera,
    TAU: Math.PI * 2,
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    ease: t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
    HIM,
    HER,
    me: HIM,
    // An embedded music player is a cross-origin WindowProxy, never a gallery frame.
    frames: [new Proxy({}, { get() { throw new Error('Unexpected cross-origin iframe access'); } })],
    onIce: () => false,
    Tour: { on: false },
    Dance: { on: false },
    Skill: { on: false },
    Insp: { on: false },
    Cam: { snap: false },
    walkable,
    pushOut: () => {},
    groundY: () => 0,
    showToast: () => {},
    window: {},
    $: id => (id === 'rom-bar' ? romBar : { textContent: '' }),
  });
  Phase6FX.ferrisWheel = wheel;
  Phase6FX.gondolas = gondolas;

  Phase6FX.startRide('ferris');
  assert.equal(Phase6FX.ride, 'ferris');
  assert.equal(HIM.mode, 'ride');
  assert.equal(HER.mode, 'ride');

  for (const frac of [0, 0.25, 0.5, 0.75]) {
    Phase6FX.rideT = frac * Phase6FX.rideDur;
    Phase6FX.tick(0, Phase6FX.rideT);
    Phase6FX.placeAvatars();
    const gon = gondolas[Phase6FX.rideGondolaIdx];
    assert.ok(Math.abs(gon.rotation.x + wheel.rotation.x) < 1e-9, `gondola must remain upright at ${frac * 100}%`);
    const eye = new Vec3(), look = new Vec3();
    assert.equal(Phase6FX.cam(eye, look), true);
    const origin = gon.localToWorld(new Vec3(0, 0, 0));
    assert.ok(eye.x > origin.x - 0.725 && eye.x < origin.x, 'camera clears front rim');
    assert.ok(eye.y > origin.y - 1.39 && eye.y < origin.y - 0.39, 'camera between rail and roof');
    const expHim = gon.localToWorld(new Vec3(Phase6FX.ferrisSpec.seatHIM.x, Phase6FX.ferrisSpec.seatHIM.y, Phase6FX.ferrisSpec.seatHIM.z));
    const expHer = gon.localToWorld(new Vec3(Phase6FX.ferrisSpec.seatHER.x, Phase6FX.ferrisSpec.seatHER.y, Phase6FX.ferrisSpec.seatHER.z));
    assert.ok(Math.hypot(HIM.root.position.x - expHim.x, HIM.root.position.y - expHim.y, HIM.root.position.z - expHim.z) < 1e-6);
    assert.ok(Math.hypot(HER.root.position.x - expHer.x, HER.root.position.y - expHer.y, HER.root.position.z - expHer.z) < 1e-6);
  }

  assert.ok(camera.zoom < 1, 'portrait ride must widen framing');
  Phase6FX.stopRide();
  assert.equal(camera.zoom, 1.15, 'restore original zoom on exit');
  assert.equal(Phase6FX.ride, null);
  for (const A of [HIM, HER]) {
    assert.equal(A.mode, 'loco');
    assert.equal(A.pelvis.position.y, A.D.pelvis);
    assert.equal(A.ik.L.w, 0);
    assert.equal(A.ik.R.w, 0);
    assert.equal(A.root.position.y, 0);
    assert.equal(walkable(A.root.position.x, A.root.position.z), true);
  }
  assert.equal(romBar.classList.hidden, true);
});

test('Romantic camera frames adjacent shoulders from the front and follows rotating poses', () => {
  class Vec {
    set(x,y,z) { Object.assign(this,{x,y,z}); return this; }
    copy(v) { return this.set(v.x,v.y,v.z); }
    length() { return Math.hypot(this.x,this.y,this.z); }
    normalize() { const n = this.length(); return this.set(this.x/n,this.y/n,this.z/n); }
    addScaledVector(v,n) { return this.set(this.x+n*v.x,this.y+n*v.y,this.z+n*v.z); }
  }
  const clamp = (x,l,h) => Math.min(h,Math.max(l,x));
  const ease = x => x*x*(3-2*x);
  const { RomSys: rom, ROM_SHOTS: shots, ROM_ACTS: acts } = runInNewContext(
    section('const ROM_ACTS =', 'window.RomSys =') + '\n({RomSys, ROM_SHOTS, ROM_ACTS})', {
      TAU: 2*Math.PI, groundY: () => 0, ceilingAt: () => 8, camera: {aspect: 1.6},
      _dir: new Vec(), camCollide: (from,dir,distance) => distance,
      HIM: {sitB:1}, clamp, ease, lerp: (a,b,t) => a+(b-a)*t,
      smooth: (a,b,x) => ease(clamp((x-a)/(b-a),0,1))
    });
  const eye = new Vec(), aim = new Vec();
  for (const [id, act] of Object.entries(acts)) {
    if (act.mode !== 'cine') continue;
    assert.ok(shots[id], id);
    for (const yaw of [0, 1.75, -2.9]) {
      Object.assign(rom,{on:true,mode:act.mode,id,yaw,dur:act.dur,entryRadius:3,entryAngle:yaw+Math.PI});
      for (const u of [0,0.12,0.4,0.5,0.8,0.99]) {
        rom.t = act.dur*u;
        assert.equal(rom.cam(eye,aim),true);
        assert.ok(Number.isFinite(eye.length()+aim.length()), id);
        if (id === 'shoulder' && rom.t >= 1.2) {
          assert.ok(Math.abs(eye.x*Math.cos(yaw)-eye.z*Math.sin(yaw)) < 1e-6);
          assert.ok(eye.x*Math.sin(yaw)+eye.z*Math.cos(yaw) > 1.2);
        }
        if (id === 'spin' && rom.t >= 1.2) {
          const facing = yaw + ease(u)*3*Math.PI;
          assert.ok(Math.abs(eye.x*Math.cos(facing)-eye.z*Math.sin(facing)) > 1.5);
        }
      }
    }
  }
  rom.on = false;
  assert.equal(rom.cam(eye,aim),false);
});

test('winter promenade follows the same bend in both directions and leaves east routes alone', () => {
  const { walk, label } = runInNewContext(section('const ROSE_WALK =', 'function buildRoseWalk(') +
    '\n({walk:ROSE_WALK, label:westGardenLabel})', { tongue: words => words });
  const guide = runInNewContext('({' + section('    find(sx, sz, tx, tz) {', '    gridPath(sx, sz, tx, tz) {') + '})', {
    ROSE_WALK: walk,
    V3: class { constructor(x, y, z) { Object.assign(this, {x, y, z}); } },
    THREE: { CatmullRomCurve3: class {
      constructor(points) { this.points = points; }
      getSpacedPoints() { return this.points; }
    } }
  });
  guide.gridPath = (x,z,u,v) => [[x,z],[u,v]];
  const fromArch = guide.find(-10.4,-20,-25,-31.75);
  assert.ok(fromArch.some(([x,z])=>x===-24.75 && z===-24.3));
  const mid = guide.find(-17.6,-21.15,-25,-31.75);
  assert.ok(mid.every(([x])=>x<=-17.6));
  const forward = guide.find(0,0,-25,-31.75);
  assert.equal(JSON.stringify(forward.slice(1,1+walk.length)), JSON.stringify(walk));
  assert.ok(forward.slice(1+walk.length).every(([x]) => Math.abs(x+25)<.5));
  assert.equal(JSON.stringify(guide.find(-25,-31.75,0,0)), JSON.stringify(forward.reverse()));
  assert.deepEqual(guide.find(0,0,24,-23), [[0,0],[24,-23]]);
  assert.equal(label(-15,-20), 'Гэрэлт зам');
  assert.equal(label(-29,-24), 'Сарнайн цэцэрлэг');
  assert.equal(label(-25,-31.75), 'Сарнайн нуман хаалга');
  assert.equal(label(-27.35,-15.18), 'Халуун какао');
  assert.equal(label(-34.4,-24), 'Хүслийн дэнлүү');
  assert.equal(label(24,-23), '');
});

test('a secret on the gazebo path never interrupts guided walking with a spin', () => {
  const calls = [];
  const context = {
    Guide: { auto: true }, RomSys: { on: false, request: id => calls.push(id) },
    state: { foundSecrets: [] }, secretMeshes: [], save() {}, addLove() {}, showToast() {}, tongue: words => words
  };
  const open = runInNewContext(section('    function openSecret(s) {', '\n    }') + '\n    }\nopenSecret', context);
  open({id:'anim'});
  assert.deepEqual(context.state.foundSecrets, ['anim']);
  assert.deepEqual(calls, []);
  context.Guide.auto = false;
  open({id:'anim'});
  assert.deepEqual(calls, ['spin']);
  assert.doesNotMatch(html, /RomSys\.trigger\(/);
});

test('rose fountain jets land in the basin and the animation runs from the frame loop', () => {
  const jet = runInNewContext(section('      const jet=(k,u,p)=>', '      for (let k=0;k<8;k++){') + '\njet',
    { fx: -29, fz: -24, TAU: 2*Math.PI });
  const point = {set: (...xyz) => xyz};
  for(let i=0;i<8;i++){
    const [x,y,z] = jet(i,1,point);
    assert.ok(Math.abs(Math.hypot(x+29,z+24)-1.28)<1e-6);
    assert.ok(Math.abs(y-.52)<1e-6);
    assert.ok(jet(i,.3,point)[1] > jet(i,0,point)[1]);
  }
  assert.match(html,/dyn\.roseBasin\(t,me\.root\.position\.x,me\.root\.position\.z\)/);
});

test('computeResponsiveFov keeps hysteresis dead-bands and syncRenderScale preserves FOV', () => {
  const fnCode = section('function computeResponsiveFov(', 'function onResize() {');
  const ctx = {
    _lastRW: 1280, _lastRH: 720, innerWidth: 1280, innerHeight: 720,
    document: { documentElement: { clientWidth: 1280, clientHeight: 720 } },
    camera: { fov: 62 },
    renderer: {
      getSize() { return {x:1280,y:720}; },
      setSize() { assert.fail("DPR-only sync must not allocate a second buffer"); },
      domElement: { style: {} },
      getDrawingBufferSize(v) { v.x = 1280; v.y = 720; }
    },
    THREE: { Vector2: class { constructor() { this.x = 0; this.y = 0; } } },
    glowS: { mat: { uniforms: { uScale: { value: 0 } } } },
    glowD: null, heartFX: null,
    Selfie: { on: false, layout() {} }
  };
  const { computeResponsiveFov, syncRenderScale } = runInNewContext(fnCode + '\n({ computeResponsiveFov, syncRenderScale })', ctx);
  // Height dead-band around 500
  assert.equal(computeResponsiveFov(1.5, 480, 52), 54);
  assert.equal(computeResponsiveFov(1.5, 499, 54), 54);
  assert.equal(computeResponsiveFov(1.5, 500, 54), 54);
  assert.equal(computeResponsiveFov(1.5, 501, 54), 54);
  assert.equal(computeResponsiveFov(1.5, 500, 52), 52);
  assert.equal(computeResponsiveFov(1.5, 520, 54), 52);
  // Aspect dead-bands around 0.8 and 1.2
  assert.equal(computeResponsiveFov(0.79, 800, 62), 62);
  assert.equal(computeResponsiveFov(0.81, 800, 62), 62);
  assert.equal(computeResponsiveFov(0.81, 800, 58), 58);
  assert.equal(computeResponsiveFov(1.19, 800, 58), 58);
  assert.equal(computeResponsiveFov(1.21, 800, 58), 58);
  assert.equal(computeResponsiveFov(1.21, 800, 52), 52);
  // DPR-only scale sync must never overwrite camera.fov
  ctx.camera.fov = 41;
  syncRenderScale(1280, 720);
  assert.equal(ctx.camera.fov, 41);
  assert.ok(ctx.glowS.mat.uniforms.uScale.value > 0);
});

test('dyn.roseLights stays calm and skips redundant GPU uploads when stationary', () => {
  const block = section('    const color=new THREE.Color(),phase=new Float32Array(7),applied=new Float32Array(7);', '    dyn.roseLights(0,-10,-20);');
  const createColor = () => ({
    r: 1, g: 1, b: 1,
    copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; },
    multiplyScalar(s) { this.r *= s; this.g *= s; this.b *= s; return this; }
  });
  const written = [];
  const bulbs = {
    instanceColor: { array: new Float32Array(6), needsUpdate: false },
    setColorAt(i, c) { written[i] = c.r; }
  };
  const haloGeo = { attributes: {}, setAttribute(name, attr) { this.attributes[name] = attr; } };
  const dyn = {};
  const ctx = {
    THREE: {
      Color: function() { return createColor(); },
      BufferAttribute: class { constructor(arr, itemSize) { this.array = arr; this.itemSize = itemSize; this.needsUpdate = false; } }
    },
    arches: [[0,0,0],[2,0,0],[4,0,0],[6,0,0],[8,0,0],[10,0,0],[12,0,0]],
    lights: [[0,0,0,0,createColor(),0.1],[0,0,0,1,createColor(),0.1]],
    bulbs, haloGeo, dyn,
    clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)),
    window: { matchMedia: () => ({ matches: false }) }
  };
  runInNewContext(block, ctx);
  dyn.roseLights(0, -10, -20);
  assert.ok(Math.abs(written[0] - 0.94) < 1e-6);
  assert.ok(Math.abs(written[1] - 0.94) < 1e-6);
  assert.ok(haloGeo.attributes.color, 'haloGeo.attributes.color must be attached during first upload');
  bulbs.instanceColor.needsUpdate = false;
  haloGeo.attributes.color.needsUpdate = false;
  // Stationary player: no redundant GPU upload
  dyn.roseLights(1.0, -10, -20);
  assert.equal(bulbs.instanceColor.needsUpdate, false);
  assert.equal(haloGeo.attributes.color.needsUpdate, false);
  // Close approach: gentle bounded lift <= 0.99
  dyn.roseLights(2.0, 0, 0);
  assert.ok(written[0] > 0.94 && written[0] <= 0.9901);
  assert.equal(bulbs.instanceColor.needsUpdate, true);
});

test('followDesired camera collision pulls in instantly and holds 160ms before releasing', () => {
  class V3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
    lerp(v, t) { this.x += (v.x - this.x) * t; this.y += (v.y - this.y) * t; this.z += (v.z - this.z) * t; return this; }
  }
  let fakeHit = 4.4;
  const Cam = {
    mode: 'follow', fp: false, yaw: 0, pitch: 0.2, dist: 4.4, distT: 4.4,
    _colDist: null, _colClearT: 0, _sideBias: 1, manualT: 0,
    isFP() { return false; }
  };
  const ctx = {
    Cam,
    me: { root: { position: new V3(0, 0, 0) }, mode: 'loco', heading: 0, speed: 0 },
    partner: null, camera: { aspect: 1.6 }, curInter: null, media: [],
    RomSys: { on: false, walkView: null, holdLock: false },
    Input: { moveMag: 0, mr: 0, mf: 0 },
    _dir: new V3(), _v1: new V3(),
    camCollide: () => fakeHit,
    ceilingAt: () => 10,
    clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)),
    damp: (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)),
    dampA: (a, b) => b,
    smooth: (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); },
    wrapA: a => a
  };
  const followDesired = runInNewContext(section('function followDesired(', 'const Studio =') + '\nfollowDesired', ctx);
  const outPos = new V3(), outLook = new V3();
  followDesired(0.016, outPos, outLook);
  assert.ok(Math.abs(Cam._colDist - 4.4) < 1e-6);
  // Instant pull-in on obstruction
  fakeHit = 1.6;
  followDesired(0.016, outPos, outLook);
  assert.ok(Math.abs(Cam._colDist - 1.6) < 1e-6);
  // Clear for < 160ms: holds tight at 1.6
  fakeHit = 4.4;
  followDesired(0.10, outPos, outLook);
  assert.ok(Math.abs(Cam._colDist - 1.6) < 1e-6);
  // Clear for >= 160ms: releases smoothly outward (not snapping straight to 4.4)
  followDesired(0.08, outPos, outLook);
  assert.ok(Cam._colDist > 1.6 && Cam._colDist < 4.4);
});

test('follow camera holds its radius through a reversal while respecting walls', () => {
  class Vec {
    constructor(x=0,y=0,z=0){this.set(x,y,z)}
    set(x,y,z){Object.assign(this,{x,y,z});return this}
    length(){return Math.hypot(this.x,this.y,this.z)}
    subVectors(a,b){return this.set(a.x-b.x,a.y-b.y,a.z-b.z)}
    copy(v){return this.set(v.x,v.y,v.z)}
    addScaledVector(v,f){return this.set(this.x+v.x*f,this.y+v.y*f,this.z+v.z*f)}
    lerp(v,f){return this.addScaledVector(new Vec().subVectors(v,this),f)}
  }
  const position=new Vec(0,1,4.4), look=new Vec(0,1,0);
  let limit=10;
  const orbit=runInNewContext(section('function followOrbit(', 'function updateCamera(')+'\nfollowOrbit',{
    camera:{position},Cam:{look},_cp:new Vec(0,1,-4.4),_cl:look,_dir:new Vec(),
    wrapA:a=>Math.atan2(Math.sin(a),Math.cos(a)),lerp:(a,b,t)=>a+(b-a)*t,
    camCollide:(_,dir,d)=>Math.min(limit,d),clamp:(v,a,b)=>Math.min(b,Math.max(a,v)),ceilingAt:()=>10
  });
  for(let i=0;i<60;i++){
    orbit(.15,.2);
    assert.ok(Math.abs(Math.hypot(position.x,position.z)-4.4)<1e-6);
  }
  limit=1.2;
  orbit(.15,.2);
  assert.ok(Math.abs(Math.hypot(position.x,position.z)-1.2)<1e-6);
});

test('garden detail has a stable transition band and uses the active camera', () => {
  const near={},far={},mesh={geometry:near,boundingSphere:{radius:2,center:{}}};
  const update=runInNewContext(section('function updateDetailCells(', 'function addSpatialInstances(')+'\nupdateDetailCells',
    {detailCells:[{mesh,near,far,limit:10}],Lite:{near:1}});
  for (const [distance,expected] of [[13,near],[15,far],[13,far],[11,near]]) {
    update({distanceToSquared:()=>distance**2});
    assert.equal(mesh.geometry,expected);
  }
});

test('spatial batches preserve every transform and colour, including negative coordinates', () => {
  const cells=[];
  class Matrix4 {elements=[]}
  class Color {}
  class InstancedMesh {
    constructor(geometry, material, count) { this.count=count;this.x=[];this.colours=[]; }
    setMatrixAt(i,m) { this.x[i]=m.elements[12]; }
    setColorAt(i,c) { this.colours[i]=c.value; }
    computeBoundingSphere() { this.bound=this.x.slice(); }
  }
  const add=runInNewContext(section('function addSpatialInstances(', 'function buildInstances(')+'\naddSpatialInstances',
    {THREE:{Matrix4,Color,InstancedMesh}});
  const xs=[-20.1,2,-19.9,9.9,10];
  add({add:m=>cells.push(m)},{
    count:xs.length,instanceColor:true,
    getMatrixAt(i,m){m.elements[12]=xs[i];m.elements[14]=0},
    getColorAt(i,c){c.value=i}
  },10);
  assert.equal(cells.length,4);
  assert.equal(cells.reduce((sum,m)=>sum+m.count,0),xs.length);
  for(const m of cells){
    assert.deepEqual(m.bound,m.x);
    m.colours.forEach((sourceID,i)=>assert.equal(m.x[i],xs[sourceID]));
  }
});

test('inactive gazebo never changes the viewport lens and releases a completed shot', () => {
  const camera={fov:52,updateProjectionMatrix(){}};
  const tick=runInNewContext('(function(dt){'+section('        const ownsLens = this.camActive();','        // Pavilion ambient')+'})',
    {camera,Selfie:{on:false},ENGINE_MODE:false,viewportFov:52,me:{},damp:(a,b)=>a+(b-a)*.5});
  const scene={active:false,camActive(){return this.active}};
  tick.call(scene,.016);
  assert.equal(camera.fov,52);
  scene.active=true;tick.call(scene,.016);
  assert.ok(camera.fov<52);
  scene.active=false;
  for(let i=0;i<15;i++)tick.call(scene,.016);
  assert.equal(camera.fov,52);
  assert.equal(scene.restoringFov,false);
});

test('winter date requires three local actions in order and releases its photo after the wish', () => {
  const ctx = {
    TRIAL_LOCKED:false, ENGINE_MODE:false, IntroCine:{on:false}, Tour:{on:false}, MP:{open:false},
    W_SPOT:{cocoa:[-28,-13.6],lantern:[-36,-24]}, W_PLACES:{roses:[-25,-31.75]},
    Guide:{tgt:null}, clearTimeout(){}, Image:class {}, $:()=>({}), me:{root:{position:{x:0,z:0}}}
  };
  const date=runInNewContext(section('const WinterDate = {', "$('date-next').onclick")+'\nWinterDate',ctx);
  date.render=()=>{};
  date.index=0;
  const move=(x,z)=>Object.assign(ctx.me.root.position,{x,z});
  date.finishStep('cocoa');
  assert.equal(date.index,0);
  move(-27.4,-15.2);
  date.finishStep('cocoa');
  date.finishStep('lantern');
  assert.equal(date.index,1);
  move(-25,-31.7);
  date.finishStep('roses');
  assert.equal(date.index,1);
  date.finishStep('roses','data:image/jpeg;base64,test');
  assert.equal(date.index,2);
  move(-34.2,-24);
  assert.equal(date.finishStep('lantern').src,'data:image/jpeg;base64,test');
  assert.equal(date.index,-1);
  assert.equal(date.photo,null);
  ctx.MP.open=true;
  assert.equal(date.allowed(),false);
  ctx.MP.open=false;
  ctx.TRIAL_LOCKED=true;
  assert.equal(date.allowed(),false);
});

test('photo milestones only count a successful capture, never the menu or first task',()=>{
  assert.equal((html.match(/Phase8\.onPhoto\(\)/g)||[]).length,1);
  assert.doesNotMatch(section('    function onTask(id) {','    function tick(dt, t) {'),/onPhoto\(\)/);
});

test('guided date separates the two guests and never fast-travels a remote partner', () => {
  const HIM={},HER={},calls=[];
  const ctx={
    TRIAL_LOCKED:false, ENGINE_MODE:false, IntroCine:{on:false}, Tour:{on:false},
    MP:{open:true,send:d=>calls.push(d.t)}, HIM,HER,me:HIM, Vote:{ask:k=>calls.push(k)},
    W_PLACES:{cocoa:[-27.35,-15.18],lantern:[-34.4,-24],roses:[-25,-31.75]},
    Guide:{auto:true,arrive(){calls.push('arrive')},stop(){calls.push('stop')}},
    canMove:()=>true,Winter:{busy:()=>false},walkable:()=>true,groundY:()=>0,
    fadeThen:fn=>{ctx.done=fn},Cam:{},$:()=>({})
  };
  const date=runInNewContext(section('const WinterDate = {', "$('date-next').onclick")+'\nWinterDate',ctx);
  date.start();
  assert.deepEqual(calls,['winterDate']);
  assert.equal(date.index,-1);
  date.shared=true;date.index=0;
  for (const key of ['cocoa','roses','lantern']){
    ctx.me=HIM; const a=date.destination(key);
    ctx.me=HER; const b=date.destination(key);
    assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])>.65);
  }
  HER.root={position:{set(){calls.push('move')}}};HER.vel={set(){}};
  date.ownTarget=ctx.Guide.tgt={key:'cocoa',x:-27,z:-15};
  date.skipWalk();ctx.done();
  assert.deepEqual(calls,['winterDate','move','arrive']);
  date.skipWalk();date.cancel();ctx.done();
  assert.deepEqual(calls.slice(3),['w-date-end','stop']);
  assert.equal(date.shared,false);
  assert.equal(date.allowed(),false);
  ctx.TRIAL_LOCKED=true;
  assert.equal(date.available(),false);
});

test('date platform heights and deck boundaries match the rendered surfaces',()=>{
  const ground=runInNewContext(section('function groundY(', 'function updateLivingIdle(')+'\ngroundY',{
    Club:null,clamp:(x,lo,hi)=>Math.max(lo,Math.min(x,hi)),BRIDGE:{w:1.62,z0:37.9,z1:45.1},daisY:()=>.22
  });
  assert.equal(ground(-36,-24),.165);
  assert.equal(ground(-36,-21.5),0);
  assert.ok(ground(-36,-22)>.01 && ground(-36,-22)<.165);
  assert.ok(Math.abs(ground(73.2,-25)-.04)<1e-6);
  assert.equal(ground(76,-25),0);
  assert.equal(ground(6.7,4.4),.22);
});

test('snapshot rendering does not resize the display or count a failed encode',()=>{
  const source=section('    async saveShot(session)', '    hangOnWall(shot)');
  assert.doesNotMatch(source,/\.setPixelRatio\(|\.setSize\(|\.toDataURL\(/);
  assert.match(source,/R\.readRenderTargetPixelsAsync/);
  assert.match(source,/finally \{ target\.dispose\(\); \}/);
  assert.match(source,/out\.toBlob[\s\S]*if \(session !== this.session\) return;[\s\S]*Tasks.hit\('selfie'\)/);
  assert.doesNotMatch(html,/Selfie.capture\(\); Tasks.hit/);
});

test('portrait does not suspend the game clock and the directions work before the first path',()=>{
  assert.doesNotMatch(html,/document.hidden \|\| \(IS_TOUCH && innerWidth <= 900/);
  assert.doesNotMatch(html,/body\.touch #rotate-lock\{display:flex/);
  const free=runInNewContext('({'+section('    free(x, z) {','    nearFree(c)')+'}).free');
  const ctx={cell:()=>0,buildGrid(){this.grid=[1]}};
  assert.ok(free.call(ctx,0,0));
});

test('short tour keeps the full gallery and resumes old chapters after the highlights', () => {
  const values = new Map();
  const list = Array.from({length:15}, (_,i) =>
    i%5===4 ? {kind:'sculpt',idx:Math.floor(i/5)} : {kind:'frame',idx:i-Math.floor(i/5)});
  const ctx = {
    data:{letter:'Чамдаа', frames:Array.from({length:12},()=>({mediaType:'video'})), sculpt:Array(3).fill({title:'Сарнай'})},
    TRIAL_LOCKED:false, daysTogether:()=>365, Insp:{list}, W_KEY:()=>'date', FRAMES:[],
    localStorage:{getItem:k=>values.get(k)??null, setItem:(k,v)=>values.set(k,v)}
  };
  const {storyChapters,storyBookmark,storyMemories} = runInNewContext(
    section('function storyChapters()', 'function startTour(')+'\n({storyChapters,storyBookmark,storyMemories})', ctx);
  assert.equal(storyMemories().length,15);
  assert.deepEqual(Array.from(storyChapters().slice(0,3),s=>s.i),[0,7,13]);
  for(const [old,expected] of [[0,0],[7,1],[14,2],[15,3],[18,6],[19,7],[42,0],['bad',0]]){
    values.set('date-story-v2',String(old));
    assert.equal(storyBookmark(),expected);
  }
  storyBookmark(0);
  values.set('date-story-v2','18');
  assert.equal(storyBookmark(),0);
  ctx.TRIAL_LOCKED=true;
  ctx.data.frames.fill({});
  assert.deepEqual(Array.from(storyChapters().slice(0,3),s=>s.i),[4,9,14]);
  assert.equal(storyChapters()[3].stage,'embrace');
});

test('camera return steers around a planter even if it is not a camera wall', () => {
  const vec = {set() {}};
  const Guide = {free:(x,z)=>z<2 || Math.abs(x)>1};
  const clear = runInNewContext('({'+section('    clearView(away) {','    isFP() {')+'}).clearView', {
    me:{root:{position:{x:0,y:0,z:0}}}, _v1:vec, _v2:vec, Guide, camCollide:(_a,_b,reach)=>reach
  });
  for(const fp of [true,false]){
    const cam={fp,pitch:.05,distT:3};
    const angle=clear.call(cam,0);
    for(let n=1;n<=10;n++) assert.ok(Guide.free(Math.sin(angle)*n/2,Math.cos(angle)*n/2));
    assert.equal(clear.call(cam,Math.PI),Math.PI);
  }
});

test('ride transitions ignore duplicate taps, walking away and stale exits', () => {
  const queue=[], p={x:0,z:0}, spot={x:0,z:0,r:2};
  const ride=runInNewContext('({'+section('    boardRide(kind, spot) {','    startRide(kind) {')+'})',{
    fadeThen:fn=>queue.push(fn),canMove:()=>true,me:{root:{position:p}},Tour:{on:false},Winter:{busy:()=>false}
  });
  ride.startRide=kind=>{ride.ride=kind;};
  ride.stopRide=()=>{ride.exiting=null; ride.ride=null;};
  ride.boardRide('carousel',spot);
  ride.boardRide('carousel',spot);
  assert.equal(queue.length,1);
  p.x=3;
  queue.shift()();
  assert.ok(!ride.ride);
  p.x=0;
  ride.boardRide('carousel',spot);
  queue.shift()();
  assert.equal(ride.ride,'carousel');
  ride.finishRide();
  ride.finishRide();
  assert.equal(queue.length,1);
  ride.stopRide();
  ride.startRide('ferris');
  queue.shift()();
  assert.equal(ride.ride,'ferris');
  ride.finishRide();
  queue.shift()();
  assert.equal(ride.ride,null);
});

test('walking feet stay planted through support on both rigs at 30, 60 and 120 Hz', () => {
  const {strideHz,poseLoco}=runInNewContext(
    section('const clamp = (v, a, b)', 'const $ = (id)')+
    section('function toWorld(A,', '/* ---------- FK poses')+
    section('function strideHz(', 'function groundY(')+'\n({strideHz,poseLoco})',
    {TAU:Math.PI*2,groundY:()=>0,updateLivingIdle(){}});
  const joint=()=>({rotation:{},position:{}});
  const vector=()=>({set(x,y,z){Object.assign(this,{x,y,z});}});
  for(const fem of [false,true]) for(const fps of [30,60,120]) for(const speed of [1.45,1.8,1.85]){
    const A={fem,speed,mb:1,heading:0,turnRate:0,root:joint(),pelvis:joint(),spine:joint(),chest:joint(),head:joint(),
      ft:{},arms:{},stepPrev:{},D:fem?{hipY:-.03,ankle:.105,pelvis:.955,thigh:.43,shin:.42}:{hipY:-.035,ankle:.075,pelvis:1.018,thigh:.46,shin:.45}};
    for (const side of ['L','R']){
      A.ft[side]={p:vector(),pole:vector()};
      A.arms[side]={sh:joint(),el:joint()};
    }
    let start;
    for(let i=0;i*strideHz(speed)/fps<.5;i++){
      A.phase=i*strideHz(speed)/fps;
      A.root.position={x:0,y:0,z:speed*i/fps};
      poseLoco(A,i/fps,1/fps);
      start??=A.ft.L.p.z;
      assert.ok(Math.abs(A.ft.L.p.z-start)<1e-6);
      assert.ok(Number.isFinite(A.pelvis.position.y));
    }
  }
});

test('standing together and stopping at a wall do not keep the companion walking or turning',()=>{
  class Vec {set(x,y,z){ Object.assign(this,{x,y,z}); return this; }}
  const actor=x=>({root:{position:new Vec().set(x,0,0)},vel:new Vec().set(0,0,0),heading:Math.PI,
    mode:'loco',speed:0,mb:0,phase:0,walkDX:0,walkDZ:0});
  const me=actor(0),partner=actor(.57);
  const ctx={me,partner,HER:partner,V3:Vec,holdW:1,Photo:{},Cocoa3D:{},RomSys:{isCine:()=>false},
    walkable:()=>true,groundY:()=>0,pushOut(){},moveCollide(p,dx,dz){p.x+=dx;p.z+=dz;}};
  const tick=runInNewContext(section('const clamp = (v, a, b)','const $ = (id)')+
    section('const PAIR_GAP =','function updateRemote(')+'\nupdateCompanion',ctx);
  me.vel.z=-1.8; // Control held against an obstacle, real displacement zero.
  for(let i=0;i<150;i++) tick(1/60);
  assert.equal(partner.speed,0);
  assert.equal(partner.heading,Math.PI);
  assert.equal(partner.root.position.z,0);
});

test('Retina walking buffer stays within budget while CSS dimensions stay unchanged',()=>{
  const ratio=runInNewContext(section('function scenePixelRatio(', 'function initRenderer()')+'\nscenePixelRatio',
    {devicePixelRatio:2,QUALITY:'high',IS_MOBILE:false});
  assert.ok(1440*900*ratio(1440,900)**2 <= 2200001);
  assert.equal(ratio(600,400),2);
  assert.equal(ratio(2560,1440),1);
});

test('gallery video keeps its cover through metadata and ignores stale decodes', () => {
  const v = {videoWidth: 1280, videoHeight: 720, readyState: 1};
  const m = {}, tex = {}, media = [m], fr = {picMat: {map: {}}};
  let swaps = 0;
  const reveal = runInNewContext(section('const revealVideo = () =>', "for (const event of ['loadeddata'") + 'revealVideo', {
    i: 0, media, m, tex, v, fr, setFrameTexture(i, map) { fr.picMat.map = map; swaps++; },
  });
  reveal();
  assert.equal(swaps, 0);
  v.readyState = 2;
  media[0] = null;
  reveal();
  assert.equal(swaps, 0);
  media[0] = m;
  reveal();
  reveal();
  assert.equal(swaps, 1);
  assert.equal(fr.picMat.map, tex);
});

test('the intro clock waits for a choice and cannot accept the invitation itself', () => {
  const advance = section('advance(dt) {\n        // The animation', 'update(dt, pos, look)');
  assert.match(advance, /Math\.min\(22,/);
  assert.doesNotMatch(advance, /this\.next\(|this\.joined\s*=\s*true/);
});

test('YouTube entry reuses the loaded player and only manual changes go to the peer', () => {
  const calls = [], sent = [], nodes = {};
  const player = {
    unMute() { calls.push('sound'); },
    playVideo() { calls.push('play'); },
    seekTo() { calls.push('seek'); },
  };
  const ctx = {
    $: id => nodes[id] ??= {classList: {add() {}}, getBoundingClientRect: () => ({width:200,top:0,bottom:236})},
    EntranceSong: {running:false}, document: {hidden:false}, innerHeight:390, soundWanted:true, Audio:{enabled:true},
    MP:{open:true,send: msg => sent.push(msg)}, clearTimeout() {}, setTimeout() {},
  };
  const box = runInNewContext('({' + section('    startYT() {', '    render() {\n        const L =') + '})', ctx);
  box.parseYT = x => x;
  box.render = () => {};
  box.prepareYT = vid => { box.ytSession ??= {vid, ready:true, player}; };
  box.clearYT = () => { box.ytSession = null; };
  box.prepareYT('initial');
  const loaded = box.ytSession;
  box.playYT('initial', false, Date.now(), true);
  assert.equal(box.ytSession, loaded);
  assert.deepEqual(calls, ['sound','play']);
  assert.equal(sent.length, 0);
  box.playYT('manual');
  assert.equal(sent.length, 1);
  box.playYT('remote', true, Date.now()-3000);
  assert.equal(sent.length, 1);
  assert.deepEqual(calls.slice(-3), ['seek','sound','play']);
});

test('an older iPhone can read the whole script: no look-behind anywhere', () => {
  assert.doesNotMatch(html, /\(\?<[=!]/);
});

test('messages to the couple carry no emoji', () => {
  const picture = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{FE0F}]/u, found = [];
  for (const m of html.matchAll(/(?:showToast|this\.say|bubble)\([^\n]{0,240}/g)) { const line = m[0].split(');')[0]; if (picture.test(line)) found.push(line.slice(0, 90)); }
  assert.deepEqual(found, []);
});

test('days are counted the same way on the plaque and in the last line', () => {
  const count = days => runInNewContext(section('const daysText = ', 'function daysTogether') + '\ndaysText()', { daysTogether: () => days });
  assert.equal(count(0), '0'); assert.equal(count(752), '752'); assert.equal(count(1407), '1,407'); assert.equal(count(12045), '12,045');
});

test('a sentence spoken at the edge of the screen stays whole', () => {
  const ctx = { innerWidth: 390, clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)) };
  const at = runInNewContext(section('function bubbleX(', 'function projectBubbles(') + '\nbubbleX', ctx);
  const el = { textContent: 'Сайн байна уу', offsetWidth: 260 };
  assert.equal(at(el, -40), 140); assert.equal(at(el, 200), 200); assert.equal(at(el, 900), 250);
  assert.equal(at({ textContent: 'x', offsetWidth: 600 }, 10), 195);
});

test('at dinner the one across the table is in the picture on a phone and on a desktop', () => {
  class V {
    constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(v) { return this.set(v.x, v.y, v.z); }
    normalize() { const l = Math.hypot(this.x, this.y, this.z); return this.set(this.x / l, this.y / l, this.z / l); }
    addScaledVector(v, s) { return this.set(this.x + v.x * s, this.y + v.y * s, this.z + v.z * s); }
  }
  const fov = runInNewContext(section('function computeResponsiveFov(', 'function syncRenderScale(') + '\ncomputeResponsiveFov');
  const HIM = {}, HER = {}, clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  for (const [aspect, both] of [[390 / 844, false], [844 / 390, true], [1.6, true]]) for (const me of [HER, HIM]) {
    const ctx = { REST: { table: new V(0, 0, 19) }, me, HER, HIM, camera: { aspect }, Cam: { distT: 4.4 }, _dir: new V(), clamp, lerp: (a, b, t) => a + (b - a) * t, calmMotion: () => true, camCollide: (a, b, d) => d };
    const cp = new V(), cl = new V();
    runInNewContext(section('const DINECAM = ', 'const Dine = {') + '\n({ va: 0, el: () => 0, ' + section('    shot(dt, cp, cl) {', '    turn(dx) {') + '})', ctx).shot(.016, cp, cl);
    const across = me === HER ? -1.1 : 1.1, half = Math.atan(Math.tan(fov(aspect, aspect > 2 ? 390 : 844) * Math.PI / 360) * aspect);
    const off = x => { const a = Math.atan2(cl.x - cp.x, cl.z - cp.z), b = Math.atan2(x - cp.x, 19 - cp.z); return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))); };
    assert.ok(off(across) < half, 'across the table, aspect ' + aspect);
    if (both) assert.ok(off(-across) < half, 'both of them, aspect ' + aspect);
  }
});

test('in a preview the story leads, because two phones cannot meet there yet', () => {
  assert.match(html, /const lead = \$\(data\.giftMode && !TRIAL_LOCKED \? 'btn-enter-mp' : 'btn-enter-tour'\);/);
});

test('one of them speaks at a time, and nobody loses a sentence', () => {
  let now = 0; const timers = new Map(); let id = 0;
  const box = () => ({ style: { opacity: '0' }, textContent: '' }), els = { 'bubble-0': box(), 'bubble-1': box() };
  const bubble = runInNewContext(section('function bubble(k, text', '/* ---------- photo capture') + '\nbubble', {
    $: k => els[k], performance: { now: () => now }, clearTimeout: t => timers.delete(t), setTimeout: (fn, ms) => (timers.set(++id, { fn, at: now + ms }), id),
  });
  const run = to => { for (;;) { const due = [...timers].filter(([, t]) => t.at <= to).sort((a, b) => a[1].at - b[1].at)[0]; if (!due) break; timers.delete(due[0]); now = due[1].at; due[1].fn(); } now = to; };
  bubble(0, 'нэг'); bubble(1, 'хоёр');
  assert.equal(els['bubble-0'].style.opacity, '1'); assert.equal(els['bubble-1'].style.opacity, '0');
  run(1700);
  assert.equal(els['bubble-0'].style.opacity, '0'); assert.equal(els['bubble-1'].style.opacity, '1'); assert.equal(els['bubble-1'].textContent, 'хоёр');
  run(9000);
  assert.equal(els['bubble-1'].style.opacity, '0');
});

test('at midnight the two of them stand in front of the camera, with the sky above', () => {
  const vec = () => ({ set(x, y, z) { Object.assign(this, { x, y, z }); } }), who = () => ({ root: { position: vec(), rotation: vec() }, spine: { rotation: vec() }, head: { rotation: vec() } });
  const HIM = who(), HER = who(), cp = vec(), cl = vec(), camera = { aspect: 390 / 844 };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), lerp = (a, b, t) => a + (b - a) * t;
  let friends = false;
  const scene = runInNewContext(section('const HUG = {', '\n};') + '\n};' + section('function embrace(', '\n}\n') + '\n}\n' + section('function sideTogether(', '\n}\n') + '\n}\n({ on: true, celebT: 5, ' + section('    placeAvatars() {\n        if (!this.on) return;\n        const [cx, cz] = W_SPOT.clock;', '    armsActive() { return this.on && this.phase === \'fire\'; }') +
    section('    camTarget(cp, cl) {\n        const [cx, cz] = W_SPOT.clock;', '    onRemote(d) {\n        if (!this.on) return;\n        if (d.act === \'stop\') { this.stop(true, true); return; }\n        if (d.act === \'tap\')') + '})',
    { pals: () => friends, W_SPOT: { clock: [24, -35.8] }, HIM, HER, camera, ease: x => x, lerp, clamp, smooth: (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); } });
  for (const phase of ['count', 'fire']) {
    scene.phase = phase; scene.placeAvatars(); scene.camTarget(cp, cl);
    const look = Math.atan2(cl.x - cp.x, cl.z - cp.z), half = Math.atan(Math.tan(31 * Math.PI / 180) * 390 / 844);
    for (const A of [HIM, HER]) assert.ok(Math.abs(Math.atan2(A.root.position.x - cp.x, A.root.position.z - cp.z) - look) < half, phase);
    assert.ok(cl.y > cp.y, 'looks up');
  }
  assert.ok(HIM.root.rotation.y < -1.5 && HER.root.rotation.y > 1.5 && HER.root.position.x < HIM.root.position.x, 'they hold each other face to face, as in the story');
  camera.aspect = 844 / 390; scene.camTarget(cp, cl);
  const off = Math.abs(Math.atan2(24 - cp.x, -35.8 - cp.z) - Math.atan2(cl.x - cp.x, cl.z - cp.z));
  assert.ok(off > Math.atan(Math.tan(25 * Math.PI / 180) * 844 / 390) + .1, 'the street clock does not stand behind the buttons of a sideways phone');
  friends = true; camera.aspect = 390 / 844; scene.placeAvatars(); scene.camTarget(cp, cl);
  const apart = Math.abs(HIM.root.position.x - HER.root.position.x), same = Math.cos(HIM.root.rotation.y - HER.root.rotation.y);
  assert.ok(apart > .3 && same > .999, 'two friends stand side by side and look the same way');
  const look = Math.atan2(cl.x - cp.x, cl.z - cp.z), half = Math.atan(Math.tan(31 * Math.PI / 180) * 390 / 844);
  for (const A of [HIM, HER]) assert.ok(Math.abs(Math.atan2(A.root.position.x - cp.x, A.root.position.z - cp.z) - look) < half, 'both in a phone picture');
});

test('an iPhone on iOS 15 gets the two small things it lacks before anything uses them', () => {
  // the shared part brings Array.at for all three gifts, the palace its own rounded corners
  const at = section('if (![].at) Object', '\n'), fill = at + section('if (!CanvasRenderingContext2D.prototype.roundRect)', "const host = createMuseumHost('3d', EMBEDDED);");
  assert.ok(html.indexOf(at) < html.indexOf('.at('), 'before anything uses it');
  const path = [], rec = name => (...a) => path.push([name, ...a]);
  const list = runInNewContext('delete Array.prototype.at; function CanvasRenderingContext2D() {}\n' + fill + '\n({ last: [1, 2, 3].at(-1), first: [1, 2, 3].at(0), none: [].at(-1), keys: Object.keys([1]).length, R: CanvasRenderingContext2D })');
  assert.deepEqual([list.last, list.first, list.none, list.keys], [3, 1, undefined, 1]);
  const g = Object.assign(new list.R(), { moveTo: rec('m'), arcTo: rec('a'), closePath: rec('z') }); g.roundRect(0, 0, 40, 20, 99);
  assert.deepEqual(path.map(p => p[0]), ['m', 'a', 'a', 'a', 'a', 'z']); assert.equal(path[1].at(-1), 10, 'no corner is rounder than half the box');
});

test('nobody is graded with empty stars, and midnight shows none at all', () => {
  assert.doesNotMatch(html, /☆/);
  assert.equal(runInNewContext(section('const starStr = ', ';') + '; starStr(0) + starStr(2)'), '★★');
  assert.doesNotMatch(section('    tap(fromRemote) {\n        if (!this.on || this.phase !== \'count\') return;', '    tick(dt, t) {'), /starStr|heartBurst/);
});

test('a locked phone hears nothing, and only what was playing goes on afterwards', () => {
  const player = paused => ({ paused, pause() { this.paused = true; }, play() { this.paused = false; return Promise.resolve(); } });
  const music = player(false), voice = player(true), song = player(false), calls = [], ctx = { state: 'running', suspend() { calls.push('off'); this.state = 'suspended'; return Promise.resolve(); }, resume() { calls.push('on'); this.state = 'running'; return Promise.resolve(); } };
  const Quiet = runInNewContext(section('const Quiet = {', '\n};') + '\n}; Quiet', { document: { querySelectorAll: () => [music, voice] }, Music: { el: music }, EntranceSong: { el: song }, Audio: { ctx } });
  Quiet.set(true); assert.ok(music.paused && voice.paused && song.paused); assert.equal(ctx.state, 'suspended');
  Quiet.set(false); assert.ok(!music.paused && voice.paused && !song.paused); assert.deepEqual(calls, ['off', 'on']);
  ctx.state = 'suspended'; music.paused = song.paused = true; Quiet.set(true); Quiet.set(false);
  assert.ok(music.paused && song.paused && ctx.state === 'suspended', 'who had the sound off keeps it off');
});

test('two phones: he at the door reads about her, and no code of an error is shown to them', () => {
  const line = section('            // on two phones one of them stands at the door', '            else if (line === 2 || line === 5)');
  const read = (me, no, names = { him: 'Бат', her: 'Сараа' }) => { let said = ''; runInNewContext(`(function () { ${line} }).call(T)`, { T: { near: 'her', far: 'him', say: t => { said = t; } }, me, line: no, name: A => names[A] }); return said; };
  assert.equal(read('her', 1), 'Хэн нэгэн чамайг хүлээж байна.'); assert.equal(read('her', 3), 'Бат байна.');
  assert.equal(read('him', 1), 'Сараа чам руу ирж байна.'); assert.equal(read('him', 3), 'Сараа байна.');
  assert.equal(read('him', 1, {}), 'Хэн нэгэн чам руу ирж байна.');
  for (const friends of [false, true]) {
    const trouble = runInNewContext(section('const mpTrouble = et => ({', 'const startHost') + '; mpTrouble', { tongue: words => friends ? palWords(words) : words });
    for (const et of ['peer-unavailable', 'room-full', 'too-many', 'busy', 'network', 'anything']) assert.match(trouble(et), /^[А-ЯӨҮ][^a-zA-Z{}]+\.$/);
    assert.equal(/хайр/i.test(trouble('peer-unavailable')), !friends);
  }
});

test('the dishes on the menu are painted, not typed as pictures of a phone', () => {
  const ids = [...section('const MENU = {', '\n};').matchAll(/\['([a-z]\d+)'/g)].map(m => m[1]), art = section('const DISH_ART = ', '\nfunction dishCanvas');
  assert.equal(ids.length, 18); for (const id of ids.filter(id => id[0] !== 'w')) assert.match(art, new RegExp(`\\b${id}\\b`), id);
  assert.doesNotMatch(section('function dishCanvas(', '\n}\n'), /fillText/);
});

test('after an embrace the two go on side by side, he on the left, both seen', () => {
  const code = section('function sideBySide(', '\nfunction stopTour(');
  for (const yaw of [0, Math.PI, 1.1]) {
    const person = (x, z) => ({ root: { position: { x, z, set(a, b, c) { this.x = a; this.z = c; } }, rotation: { set() {} } }, vel: { set() {} } });
    const HIM = person(3, 5), HER = person(3.4, 5), Cam = { yaw: 9 };
    runInNewContext(code + '\nsideBySide(yaw)', { HIM, HER, Cam, yaw });
    // the camera stands behind them, at +yaw: right on the screen is (cos yaw, -sin yaw)
    const right = p => p.root.position.x * Math.cos(yaw) - p.root.position.z * Math.sin(yaw), deep = p => p.root.position.x * Math.sin(yaw) + p.root.position.z * Math.cos(yaw);
    assert.ok(right(HER) - right(HIM) > .5); assert.ok(Math.abs(deep(HER) - deep(HIM)) < 1e-9);
    assert.equal(HIM.heading, HER.heading); assert.equal(Cam.yaw, yaw); assert.ok(Cam.snap);
  }
  assert.match(section('function stopTour(', '\n}\n'), /held = storyHug\(\);[\s\S]*leaveChapter\(\)[\s\S]*if \(held\) sideBySide\(\)/);
});

test('whoever closed the page in the middle goes on from there, and the letter stays a surprise', () => {
  const read = (ended, at) => { const calls = [], T = { marks: () => new Set(ended ? ['ended'] : []), enter: o => calls.push({ ...o }) };
    const list = runInNewContext(`({ ${section('    choices() {', '\n    light(done)').trim().replace(/,$/, '')} }).choices.call(T)`, { T, storyBookmark: () => at, storyChapters: () => Array(9), storyMemories: () => [1], data: { letter: 'Чамдаа' } });
    list[0].onClick(); return [list.map(c => c.label).join(), calls[0]]; };
  assert.deepEqual(read(false, 4), ['Үргэлжлүүлэх,Эхнээс нь дахин үзэх', { to: 'story', at: 4 }]);
  assert.equal(read(false, 0)[0], 'Захидал,Дурсамжууд,Эхнээс нь дахин үзэх');
  assert.equal(read(true, 4)[1].to, 'letter');
});

test('a frame whose photograph never came holds their own words, never a sample', () => {
  const made = [], ink = new Proxy({}, { get: (o, k) => k in o ? o[k] : k === 'measureText' ? t => ({ width: t.length * parseInt(o.font.slice(11)) * .5 }) : k === 'fillText' ? t => made.push(t) : () => {}, set: (o, k, v) => (o[k] = v, true) });
  const run = (title, SAMPLE_ART = false) => { made.length = 0; const FRAMES = [{}]; let set = 0;
    runInNewContext(section('function loseMedia(', '\nasync function applyMedia(') + '\nloseMedia(0, rec, "")', { FRAMES, rec: 7, SAMPLE_ART, showToast() {}, frameWords: () => ({ title }), canvasTex: (w, h, draw) => draw(ink, w, h), paintEmptyFrame() {}, setFrameTexture() { set++; } });
    assert.equal(FRAMES[0].lost, 7); return [set, made.join(' '), made.length]; };
  assert.deepEqual(run('Анхны цас'), [1, 'Анхны цас', 1]);
  const long = 'Хамгийн анх хамтдаа Хөвсгөл нуур руу явсан зуны нэг мартагдашгүй өдөр', out = run(long);
  assert.equal(out[1], long); assert.ok(out[2] <= 3);
  assert.deepEqual(run(''), [0, '', 0]); assert.deepEqual(run('Зураг', true), [0, '', 0]);
});

test('the palace tries the machine first: sharpness goes only when dots cost the time, and never below what is allowed', () => {
  const Gauge = runInNewContext(section('const Gauge = {', '\n};') + '\n};\nGauge', { window: {} });
  const area = 360 * 720, at = (base, dot, ratio) => [base + dot * area * ratio * ratio, area * ratio * ratio];
  const plan = (base, dot) => Gauge.plan(at(base, dot, 1), at(base, dot, 1.5), area, 1, 1.5, 24);
  assert.deepEqual({ ...plan(5, 1e-6) }, { level: 0, ratio: 1.5 });               // a good phone keeps everything
  assert.equal(plan(40, 1e-7).ratio, 1.5); assert.equal(plan(40, 1e-7).level, 3); // a slow processor: small things go, the picture stays sharp
  const chip = plan(4, 4e-5); assert.equal(chip.level, 0); assert.ok(chip.ratio >= 1 && chip.ratio < 1.5); // a weak chip: fewer dots
  assert.equal(plan(4, 4e-4).ratio, 1);
  Gauge.dots = .1; assert.equal(Gauge.helps(1.5, 1.35), false);
  Gauge.dots = 20; assert.equal(Gauge.helps(1.5, 1.35), true);
  Gauge.dots = null; assert.equal(Gauge.helps(1.5, 1.35), true);
});

test('on a weak machine a still thing is placed once, and again when it or its holder has moved', () => {
  const lib = readFileSync(new URL('../public/assets/three.r170.lamour.js', import.meta.url), 'utf8');
  const context = { QUALITY: 'low', console }; context.window = context.self = context.globalThis = context;
  runInNewContext(lib + ';globalThis.T = typeof THREE === "undefined" ? globalThis.THREE : THREE;' + '{const THREE = globalThis.T;' + section("if (QUALITY === 'low') {\n    const O = THREE.Object3D.prototype", '/* What a weak machine leaves out') + '}', context);
  const { Object3D } = context.T, top = new Object3D(), hand = new Object3D(), rose = new Object3D(); top.add(hand); hand.add(rose); rose.position.set(1, 0, 0);
  const at = () => { top.updateMatrixWorld(); return Array.from(rose.matrixWorld.elements).slice(12, 15).map(v => +v.toFixed(3)); };
  assert.deepEqual(at(), [1, 0, 0]);
  hand.position.y = 2; assert.deepEqual(at(), [1, 2, 0]);
  hand.rotation.z = Math.PI / 2; assert.deepEqual(at(), [0, 3, 0]);
  hand.remove(rose); hand.position.y = 5; top.updateMatrixWorld(); hand.add(rose); assert.deepEqual(at(), [0, 6, 0]); // put away while its holder went on
  rose.scale.setScalar(3); at(); assert.equal(+Math.hypot(...Array.from(rose.matrixWorld.elements).slice(0, 3)).toFixed(3), 3);
  top.attach(rose); assert.deepEqual(at(), [0, 6, 0]);
});

test('a gift offers its surprises to whoever walks on their own', () => {
    const css = html.match(/body\.insp #rand-ev-bar,[^{]*\{/)[0], show = html.match(/function showRandBar\([\s\S]*?const bar = /)[0];
    for (const part of [css, show]) assert.doesNotMatch(part, /gift/, 'a rose or a dance is never offered in silence');
    assert.match(show, /Tour\.on \|\| Insp\.on \|\| Letter\.on/, 'and never over the story, a photo or the letter');
});

test('while two phones are together no surprise speaks for the other person', () => {
    const events = html.slice(html.indexOf('function triggerRandomEvent('), html.indexOf('function activateReward('));
    const said = [...events.matchAll(/showRandBar\(tongue\(MP\.open \? '([^']+)' : '([^']+)'\), MP\.open \? 'Урих'/g)];
    assert.equal(said.length, 2);
    for (const [, together, alone] of said) { assert.match(together, /урих уу\?$/); assert.doesNotMatch(together, /[Хх]айрт чинь/); assert.match(alone, /^Хайрт чинь/); }
    assert.equal(events.match(/Хайрт чинь/g).length, 2, 'nobody else is quoted');
    for (const [, together] of said) assert.doesNotMatch(palWords(together), /хайрт/i, 'friends are called friends');
});

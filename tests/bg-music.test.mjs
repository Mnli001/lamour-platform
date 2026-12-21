import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import { matchesMuseumContract } from "../src/lib/museum-contract.mjs";

const root = new URL("../", import.meta.url);
const html3d = await readFile(new URL("public/templates/3d.html", root), "utf8");
const studioEditorSrc = await readFile(new URL("src/components/StudioEditor.tsx", root), "utf8");
const stepsSrc = await readFile(new URL("src/components/studio/steps.tsx", root), "utf8");

function sampleMuseum(extra = {}) {
  return {
    v: 2, id: "m_bgm_test", tier: "3d", slug: "bat-saraa", him: "Бат", her: "Сараа",
    start: "2024-12-01", letter: "Чамдаа", creatorRole: "him", giftMode: false,
    look: { skinHim: 1, skinHer: 1, hairHim: 0, hairHer: 1, dress: 0, suit: 0 },
    frames: Array.from({ length: 12 }, () => ({ title: "", date: "", desc: "", mediaUrl: "", mediaType: null })),
    sculpt: Array.from({ length: 3 }, () => ({ title: "", sub: "", desc: "" })),
    ...extra,
  };
}

/** Extract the exact EntranceSong object literal from public/templates/3d.html and run it in a controlled VM. */
function loadEntranceSongHarness({ host = true, mpOpen = false, rtt = 60, off = 0, duration = 180, blockPlay = false } = {}) {
  const startIdx = html3d.indexOf("const EntranceSong = {");
  const endIdx = html3d.indexOf("const _unlockEntranceSong =", startIdx);
  assert.ok(startIdx > 0 && endIdx > startIdx, "EntranceSong block must exist in 3d.html");
  const snippet = html3d.slice(startIdx, endIdx);

  let nowMs = 10_000;
  const sent = [];
  const duckCalls = [];
  const toasts = [];
  const createdAudios = [];
  const storage = new Map();
  const dom = new Map();
  let ctxResumed = 0;

  class FakeAudio {
    constructor() {
      this.preload = "";
      this.loop = false;
      this.playsInline = false;
      this.volume = 1;
      this.muted = false;
      this.paused = true;
      this.readyState = 4;
      this.duration = duration;
      this.currentTime = 0;
      this.playbackRate = 1.0;
      this.src = "";
      this.attrs = {};
      createdAudios.push(this);
    }
    setAttribute(k, v) { this.attrs[k] = v; }
    removeAttribute(k) { delete this.attrs[k]; if (k === "src") this.src = ""; }
    load() {}
    pause() { this.paused = true; }
    play() {
      if (state.blockPlay) return Promise.reject(new Error("NotAllowedError"));
      this.paused = false;
      if (typeof this.onplaying === "function") this.onplaying();
      return Promise.resolve();
    }
  }

  const state = { blockPlay };
  const makeEl = (id) => {
    const classes = new Set();
    return {
      id,
      type: "",
      textContent: "",
      onclick: null,
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
      },
    };
  };

  const MP = {
    open: mpOpen,
    host,
    rtt,
    off,
    send: (msg) => sent.push(msg),
  };

  const Music = {
    vol: 0.26,
    on: true,
    ducked: false,
    el: { volume: 0.26 },
    duck: (on, who) => {
      Music.ducked = on;
      duckCalls.push({ on, who });
    },
  };

  const Audio = {
    ctx: { state: "suspended", resume: () => { ctxResumed++; Audio.ctx.state = "running"; return Promise.resolve(); } },
  };

  const timers = [];
  const context = {
    MP,
    Music,
    Audio,
    soundWanted: true,
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    performance: { now: () => nowMs },
    localStorage: {
      getItem: (k) => storage.get(k) ?? null,
      setItem: (k, v) => storage.set(k, String(v)),
    },
    window: { Audio: FakeAudio },
    document: {
      createElement: () => makeEl(""),
      body: {
        appendChild: (el) => { if (el.id) dom.set(el.id, el); return el; },
      },
    },
    $: (id) => dom.get(id) ?? null,
    showToast: (msg) => toasts.push(msg),
    setTimeout: (fn, ms) => { const id = timers.length + 1; timers.push({ id, fn, at: nowMs + ms, cleared: false }); return id; },
    clearTimeout: (id) => { const t = timers.find(x => x.id === id); if (t) t.cleared = true; },
    setInterval: () => 1,
    clearInterval: () => {},
  };

  const EntranceSong = vm.runInNewContext(snippet + "\nEntranceSong;", context);

  return {
    EntranceSong,
    MP,
    Music,
    Audio,
    state,
    sent,
    duckCalls,
    toasts,
    createdAudios,
    storage,
    dom,
    getCtxResumed: () => ctxResumed,
    getNow: () => nowMs,
    advance(ms) {
      nowMs += ms;
      for (const a of createdAudios) {
        if (!a.paused && Number.isFinite(a.duration) && a.duration > 0) {
          a.currentTime = (a.currentTime + (ms / 1000) * a.playbackRate) % a.duration;
        }
      }
      for (const t of timers) {
        if (!t.cleared && t.at <= nowMs) {
          t.cleared = true;
          t.fn();
        }
      }
    },
    setNow(ms) { nowMs = ms; },
  };
}

test("contract accepts bgMusic + bgMusicName independently from ytMusic and keeps legacy MP3 valid", () => {
  const mp3 = "/api/media/1777777777777-abcdef0123456789.mp3";
  const m4aSigned = "/api/media/1777777777777-abcdef0123456789.m4a?e=1800000000&s=" + "a".repeat(64);
  const yt = "https://youtu.be/abcdefghijk";

  assert.equal(matchesMuseumContract(sampleMuseum({ bgMusic: mp3, bgMusicName: "Бидний дуу", ytMusic: yt })), true);
  assert.equal(matchesMuseumContract(sampleMuseum({ bgMusic: m4aSigned, bgMusicName: "Love Song" })), true);
  assert.equal(matchesMuseumContract(sampleMuseum({ ytMusic: mp3 })), true); // legacy compatibility

  for (const badBg of ["https://evil.example/a.mp3", "/api/media/../a.mp3", "/api/media/photo.jpg", "javascript:alert(1)"]) {
    assert.equal(matchesMuseumContract(sampleMuseum({ bgMusic: badBg })), false);
  }
  assert.equal(matchesMuseumContract(sampleMuseum({ bgMusic: mp3, bgMusicName: "x".repeat(121) })), false);
});

test("Solo EntranceSong starts immediately, loops, prevents double music, and avoids duplicate audio instances", async () => {
  const h = loadEntranceSongHarness({ mpOpen: false });
  const song1 = "/api/media/1777777777777-abcdef0123456789.mp3";
  const song2 = "/api/media/1777777777778-abcdef0123456789.mp3";

  h.EntranceSong.prepare(song1);
  h.EntranceSong.prepare(song1); // idempotent
  assert.equal(h.createdAudios.length, 1);

  h.EntranceSong.prepare(song2); // replaces cleanly
  assert.equal(h.createdAudios.length, 2);
  assert.equal(h.createdAudios[0].src, "");
  assert.equal(h.EntranceSong.el.loop, true);
  assert.equal(h.EntranceSong.el.playsInline, true);

  h.EntranceSong.enter();
  await Promise.resolve();
  assert.equal(h.EntranceSong.running, true);
  assert.equal(h.EntranceSong.el.paused, false);
  assert.equal(h.Music.ducked, true);
  assert.ok(h.duckCalls.some(c => c.on === true && c.who === "entrance"));
});

test("Multiplayer sync: ready handshake, <100ms drift convergence, late-joiner & reconnect seek without restarting at 0:00", async () => {
  const song = "/api/media/1777777777777-abcdef0123456789.mp3";
  const host = loadEntranceSongHarness({ host: true, mpOpen: true, rtt: 40, off: 0, duration: 200 });
  const guest = loadEntranceSongHarness({ host: false, mpOpen: true, rtt: 40, off: 180, duration: 200 });
  // Guest clock is 180ms behind host (host.now = guest.now + 180)
  host.setNow(10_180);
  guest.setNow(10_000);

  host.EntranceSong.prepare(song);
  guest.EntranceSong.prepare(song);
  host.EntranceSong.enter();
  guest.EntranceSong.enter();

  // Guest sends bg-ready -> Host schedules unified start (+700ms) -> Guest receives bg-start
  assert.equal(guest.sent.length, 1);
  assert.equal(guest.sent[0].t, "bg-ready");
  host.EntranceSong.receive(guest.sent[0]);
  assert.equal(host.sent.length, 1);
  assert.equal(host.sent[0].t, "bg-start");
  guest.EntranceSong.receive(host.sent[0]);

  // Advance 700ms so both start together
  host.advance(700);
  guest.advance(700);
  await Promise.resolve();
  assert.equal(host.EntranceSong.el.paused, false);
  assert.equal(guest.EntranceSong.el.paused, false);
  assert.ok(Math.abs(host.EntranceSong.el.currentTime - guest.EntranceSong.el.currentTime) < 0.05);

  // Inject +140ms drift on guest -> playbackRate nudges smoothly without hard seek, converging < 100ms
  guest.EntranceSong.el.currentTime -= 0.14;
  guest.advance(900);
  guest.EntranceSong.tick();
  assert.ok(guest.EntranceSong.el.playbackRate > 1.0 && guest.EntranceSong.el.playbackRate <= 1.04);

  // Simulate convergence over 3.6 seconds
  for (let i = 0; i < 4; i++) {
    guest.advance(900);
    guest.EntranceSong.tick();
  }
  const stats = guest.EntranceSong.getSyncStats();
  assert.ok(stats.lastDriftMs < 100, `Expected drift < 100ms, got ${stats.lastDriftMs}ms`);

  // Late-joiner / Reconnect test: host has been playing for 42.5 seconds (> 5s!)
  host.advance(42_500);
  const lateGuest = loadEntranceSongHarness({ host: false, mpOpen: true, rtt: 50, off: 180, duration: 200 });
  lateGuest.setNow(host.getNow() - 180);
  lateGuest.EntranceSong.prepare(song);
  lateGuest.EntranceSong.enter();
  assert.equal(lateGuest.sent[0].t, "bg-ready");
  host.EntranceSong.receive(lateGuest.sent[0]);
  const reply = host.sent[host.sent.length - 1];
  lateGuest.EntranceSong.receive(reply);
  await Promise.resolve();
  assert.equal(lateGuest.EntranceSong.el.paused, false);
  assert.ok(Math.abs(lateGuest.EntranceSong.el.currentTime - host.EntranceSong.el.currentTime) < 0.1,
    `Late joiner must join at live time (~${host.EntranceSong.el.currentTime}s), got ${lateGuest.EntranceSong.el.currentTime}s`);

  // Local mute isolation: muting guest does not send any MP message or affect host
  const sentBefore = guest.sent.length;
  guest.EntranceSong.setMuted(true);
  assert.equal(guest.EntranceSong.el.muted, true);
  assert.equal(host.EntranceSong.el.muted, false);
  assert.equal(guest.sent.length, sentBefore);
});

test("Safari autoplay block shows #bgm-unlock-btn (no video popup) and resumes cleanly on tap & visibilitychange", async () => {
  const h = loadEntranceSongHarness({ mpOpen: false, blockPlay: true, duration: 180 });
  h.EntranceSong.prepare("/api/media/1777777777777-abcdef0123456789.mp3");
  h.EntranceSong.enter();
  await new Promise(r => setImmediate(r));

  assert.equal(h.EntranceSong.retry, true);
  const btn = h.dom.get("bgm-unlock-btn");
  assert.ok(btn, "#bgm-unlock-btn should be created on autoplay rejection");
  assert.equal(btn.classList.contains("on"), true);

  // User taps unlock button
  h.state.blockPlay = false;
  btn.onclick({ stopPropagation() {} });
  await Promise.resolve();
  assert.equal(h.getCtxResumed(), 1);
  assert.equal(btn.classList.contains("on"), false);
  assert.equal(h.EntranceSong.el.paused, false);

  // Background -> foreground resume seeks to synced elapsed time
  h.EntranceSong.el.pause();
  h.advance(12_000);
  h.EntranceSong.onResumeVisible();
  await Promise.resolve();
  assert.equal(h.EntranceSong.el.paused, false);
  assert.ok(h.EntranceSong.el.currentTime >= 11.9);
});

test("Audio mixing: multi-owner ducking to 18% during video/voice and smooth restore + Settings volume", async () => {
  const h = loadEntranceSongHarness({ mpOpen: false });
  h.EntranceSong.prepare("/api/media/1777777777777-abcdef0123456789.mp3");
  h.EntranceSong.enter();
  await Promise.resolve();

  h.EntranceSong.setVolume(0.8);
  assert.equal(h.EntranceSong.targetVol(), 0.8);
  assert.equal(h.storage.get("lamour-bgm-vol"), "0.8");

  // Voice starts -> ducks to 18% of baseVol
  h.EntranceSong.setDuck(true, "voice", 0.18);
  assert.ok(Math.abs(h.EntranceSong.targetVol() - 0.8 * 0.18) < 0.001);

  // Video also starts -> remains ducked
  h.EntranceSong.setDuck(true, "media", 0.18);
  h.EntranceSong.setDuck(false, "voice");
  assert.ok(Math.abs(h.EntranceSong.targetVol() - 0.8 * 0.18) < 0.001);

  // Video ends -> restores to 100% of baseVol
  h.EntranceSong.setDuck(false, "media");
  assert.equal(h.EntranceSong.targetVol(), 0.8);
});

test("Studio & 3d.html wiring preserve YouTube links, separate bgMusic, and keep lighting budget <= 16", () => {
  assert.ok(studioEditorSrc.includes("bgMusic: url"), "StudioEditor must store uploaded audio in bgMusic");
  assert.ok(studioEditorSrc.includes("bgMusicName: cleanName"), "StudioEditor must store song name in bgMusicName");
  assert.ok(stepsSrc.includes("activeBgAudio"), "steps.tsx must support bgMusic + legacy ytMusic fallback");
  assert.ok(stepsSrc.includes("fmtAudioDuration"), "steps.tsx must display audio duration");
  assert.ok(html3d.includes("id=\"set-vol\"") && html3d.includes("id=\"set-mute\""), "3d.html Settings must include volume and mute");
  assert.ok(html3d.includes("EntranceSong.onResumeVisible()"), "3d.html visibilitychange must resume EntranceSong");
  const lightCount = (html3d.match(/new THREE\.(PointLight|SpotLight)\b/g) || []).length;
  assert.ok(lightCount <= 16, `PointLight/SpotLight count must stay <= 16, got ${lightCount}`);
});

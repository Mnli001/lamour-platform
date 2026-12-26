/* The couple's second, playful dance: thirty-two beats to a tune of our own, the same in the 2D museum and the 3D palace.
   Everything here follows from the beat alone, so two telephones that begin together stay together. */
export const FUN_BEAT = 60 / 110;
/** @returns (beat, calm) => how a dancer stands on that beat. near and far: a hand as [forward, up] in arm lengths from its shoulder. */
export const funPose = (() => {
  const soft = v => v < 0 ? 0 : v > 1 ? 1 : v * v * (3 - 2 * v), mix = (a, b, u) => a + (b - a) * u;
  const snap = v => { v = Math.min(1, v / 0.55); return 1 + 1.9 * Math.pow(v - 1, 3) + 0.9 * Math.pow(v - 1, 2); }; // quickly into the pose and a little past it
  const pose = (near, far, more = {}) => ({ near, far, lean: 0, head: 0, side: 0, crouch: 0, jump: 0, liftN: 0, liftF: 0, eyes: 0, ...more });
  const hip = [[0.42, -0.5], [-0.52, -0.5]], love = [[0.86, 0.5], [0.8, 0.12]];
  const swayR = pose([1, 0.22], [0.72, -0.1], { lean: 0.12, head: 0.1, side: 7, liftF: 7 }), swayL = pose([-0.72, -0.1], [-1, 0.22], { lean: -0.12, head: -0.1, side: -7, liftN: 7 });
  const high = pose([0.78, 0.66], hip[1], { lean: -0.12, head: -0.1, side: 7, liftF: 6 }), low = pose([-0.1, -0.66], hip[1], { lean: 0.1, head: 0.1, side: -7, crouch: 7 });
  const hipR = pose(hip[0], hip[1], { side: 11, crouch: 5, lean: -0.12, head: 0.13 }), hipL = pose(hip[0], hip[1], { side: -11, crouch: 5, lean: 0.12, head: -0.12 });
  const rollA = side => pose([0.7, -0.06], [0.44, -0.34], { lean: side / 80, crouch: 8, side }), rollB = pose([0.44, -0.34], [0.7, -0.06], { crouch: 2 });
  const heartA = pose(...love, { heart: 1, lean: 0.13, head: 0.04, eyes: 1 }), heartB = pose(...love, { heart: 1, lean: 0.05, head: -0.06 });
  const sway = [[0, swayR], [1, swayL], [2, swayR], [3, swayL], [4, rollA(5)], [4.5, rollB], [5, rollA(-5)], [5.5, rollB], [6, pose([0.62, -0.55], [-0.62, -0.55], { crouch: 11, head: 0.1 })], [7, pose([0.8, 0.62], [-0.8, 0.62], { jump: 22, head: -0.08, eyes: 1 })]];
  const disco = [[0, high], [1, low], [2, high], [3, low], [4, hipR], [5, hipL], [6, hipR], [6.5, hipL], [7, pose([0.95, -0.05], [-0.95, -0.05], { crouch: 10, head: 0.05 })]];
  const heart = [[0, pose([0.9, -0.05], [-0.9, -0.05], { turn: 1, crouch: 2 })], [2, pose([0.6, -0.1], [0.6, -0.1], { crouch: 8, lean: 0.05, clap: 1 })], [3, pose([0.6, -0.1], [0.6, -0.1], { crouch: 8, lean: -0.05, clap: 1 })], [4, heartA], [5, heartB], [6, heartA], [7, heartB]];
  const parts = [sway, disco, heart, sway], rest = pose([0.3, -0.6], [-0.3, -0.6]);
  return (beat, calm = false) => {
    const b = Math.max(0, beat), part = Math.floor(b / 8), q = b - part * 8, list = parts[part % 4]; let i = 0; while (i + 1 < list.length && list[i + 1][0] <= q + 1e-6) i++;
    const last = parts[(part + 3) % 4], now = list[i][1], old = i ? list[i - 1][1] : part ? last[last.length - 1][1] : rest, age = q - list[i][0], u = snap(age / Math.min(1, (list[i + 1]?.[0] ?? 8) - list[i][0])), to = Math.min(1, u), o = { beat: b, on: beat > 0 };
    for (const k of ["lean", "head", "side", "crouch", "liftN", "liftF"]) o[k] = mix(old[k], now[k], u);
    for (const k of ["near", "far"]) o[k] = [mix(old[k][0], now[k][0], u), mix(old[k][1], now[k][1], u)];
    o.jump = now.jump * Math.sin(Math.PI * Math.min(1, age / 0.85)); o.crouch += (calm ? 2 : 5) * Math.cos(Math.PI * 2 * b) * (o.on ? 1 : 0); o.eyes = now.eyes;
    o.heart = now.heart ? (old.heart ? 1 : to) : 0; o.palms = now.clap ? (old.clap ? 1 : to) : 0; o.clap = now.clap ? 1 - Math.min(1, Math.abs(age - 0.12) / 0.3) : 0;
    o.turn = now.turn ? soft(age / 1.7) * Math.PI * 2 : 0; o.turning = o.turn > 0 && o.turn < 6.28;
    if (calm) { o.jump = o.liftN = o.liftF = o.turn = 0; o.turning = false; } // no hops and no spins for whoever asked for less motion
    return o;
  };
})();
/** which clap or heart of the dance has just begun: nothing, or a number that is new every time */
export const funCue = beat => { const q = Math.floor(beat) % 32; return beat > 0 && (q === 18 || q === 19 || q >= 20 && q < 24) ? { id: Math.floor(beat) + 1, clap: q < 20 } : null; };

/* The tune, in half beats: eight bars that go round. Written for this dance; nobody else's recording is in it. */
const FUN_BARS = [[38, [66, 69, 74]], [33, [64, 69, 73]], [35, [66, 71, 74]], [31, [67, 71, 74]]];
const FUN_TUNE = [{ 0: 78, 2: 81, 4: 83, 5: 81, 6: 78 }, { 0: 76, 2: 76, 3: 78, 5: 76, 6: 73 }, { 0: 74, 2: 78, 4: 81, 5: 78, 6: 74 }, { 0: 71, 2: 74, 3: 76, 5: 74, 6: 71 }, { 0: 81, 1: 81, 3: 83, 5: 81, 6: 78 }, { 0: 76, 3: 73, 4: 76, 6: 81 }, { 0: 78, 1: 78, 3: 76, 5: 74 }, { 0: 76, 2: 78, 4: 79, 5: 78, 6: 76 }];
/** one half beat of it, played on the palace's own piano and three small drums; drums: how loud they are beside that piano */
export function funBeat(audio, out, k, t, drums) {
  const { ctx } = audio, half = FUN_BEAT / 2, at = ((k % 64) + 64) % 64, bar = Math.floor(at / 8), e = at % 8, second = Math.floor(k / 64) % 2 === 1;
  const drum = (from, to, len, loud) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + len * 0.6); g.gain.setValueAtTime(loud * drums, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.02); };
  const brush = (tone, len, loud) => {
    const size = Math.floor(ctx.sampleRate * len), buffer = ctx.createBuffer(1, size, ctx.sampleRate), d = buffer.getChannelData(0); for (let i = 0; i < size; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / size, 4);
    const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); n.buffer = buffer; f.type = "bandpass"; f.frequency.value = tone; f.Q.value = 0.7; g.gain.value = loud * drums; n.connect(f); f.connect(g); g.connect(out); n.start(t);
  };
  if (k < 0) { if (e % 2 === 0) brush(2600, 0.07, 0.4); return; } // counted in
  const [bass, chord] = FUN_BARS[bar % 4];
  if (e % 2 === 0) drum(118, 46, 0.2, 0.5); else brush(7600, 0.045, 0.22);
  if (e === 2 || e === 6) brush(1900, 0.13, 0.5);
  audio.piano(e % 2 ? bass + 12 : bass, t, half * 0.7, e % 2 ? 0.4 : 0.58);
  if (e === 1 || e === 3 || e === 6) for (const m of chord) audio.piano(m - 12, t, half * 0.6, 0.3);
  const note = FUN_TUNE[bar][e]; if (note) { audio.piano(note, t, half * 1.3, 0.6); if (second) audio.piano(note + 12, t, half, 0.24); }
}

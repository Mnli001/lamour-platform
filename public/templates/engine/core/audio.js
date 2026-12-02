// Audio manager: Web Audio, every sound synthesised at runtime (no files, so no licences and nothing to download).
// Spatial cues use PannerNodes at world positions; the listener follows the camera. Starts on the first user gesture
// (autoplay rules). Footsteps change with the floor surface; each room has a quiet ambience bed that crossfades.

const SURF = {   // filter cutoff (Hz), decay (s), gain
    marble: [2600, 0.09, 0.55], wood: [900, 0.12, 0.6], carpet: [450, 0.08, 0.35], grass: [1800, 0.16, 0.3], stone: [1600, 0.1, 0.5]
};

export class AudioManager {
    constructor() { this.ctx = null; this.master = null; this.amb = null; this.ambRoom = null; this.volume = 0.8; this.muted = false; this._noise = null; }
    /** Call from a user gesture (click/key/touch). Safe to call many times. */
    unlock() {
        if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
        const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return;
        this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : this.volume; this.master.connect(this.ctx.destination);
        const n = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate), d = n.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        this._noise = n;
    }
    get ready() { return !!this.ctx && this.ctx.state === 'running'; }
    setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = this.muted ? 0 : v; }
    mute(m) { this.muted = m; this.setVolume(this.volume); }
    /** Listener = camera. */
    listen(pos, fwd) {
        if (!this.ready) return; const L = this.ctx.listener, t = this.ctx.currentTime;
        if (L.positionX) { L.positionX.setValueAtTime(pos.x, t); L.positionY.setValueAtTime(pos.y, t); L.positionZ.setValueAtTime(pos.z, t);
            L.forwardX.setValueAtTime(fwd.x, t); L.forwardY.setValueAtTime(fwd.y, t); L.forwardZ.setValueAtTime(fwd.z, t); L.upX.setValueAtTime(0, t); L.upY.setValueAtTime(1, t); L.upZ.setValueAtTime(0, t); }
        else { L.setPosition(pos.x, pos.y, pos.z); L.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0); }
    }
    _out(pos) {
        if (!pos) return this.master;
        const p = this.ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1.2; p.maxDistance = 40; p.rolloffFactor = 1.2;
        p.positionX ? (p.positionX.value = pos.x, p.positionY.value = pos.y ?? 1, p.positionZ.value = pos.z) : p.setPosition(pos.x, pos.y ?? 1, pos.z);
        p.connect(this.master); return p;
    }
    /** One footstep at `pos` on `surface`. */
    step(pos, surface = 'marble', loud = 1) {
        if (!this.ready) return; const c = this.ctx, t = c.currentTime, [f, dec, g] = SURF[surface] || SURF.marble;
        const src = c.createBufferSource(); src.buffer = this._noise; src.playbackRate.value = 0.8 + Math.random() * 0.4;
        const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * (0.85 + Math.random() * 0.3); bp.Q.value = 1.2;
        const e = c.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g * 0.35 * loud, t + 0.006); e.gain.exponentialRampToValueAtTime(0.0005, t + dec);
        src.connect(bp).connect(e).connect(this._out(pos)); src.start(t, Math.random() * 0.5, dec + 0.05);
    }
    /** Short cues: chime (memory), paper (letter), sit, stand, ok (accepted), soft (prompt), shutter, heart. */
    play(name, pos) {
        if (!this.ready) return; const c = this.ctx, t = c.currentTime, out = this._out(pos && name !== 'ok' && name !== 'soft' ? pos : null);
        const tone = (freq, at, dur, g = 0.12, type = 'sine') => { const o = c.createOscillator(), e = c.createGain(); o.type = type; o.frequency.value = freq;
            e.gain.setValueAtTime(0, t + at); e.gain.linearRampToValueAtTime(g, t + at + 0.015); e.gain.exponentialRampToValueAtTime(0.0005, t + at + dur); o.connect(e).connect(out); o.start(t + at); o.stop(t + at + dur + 0.05); };
        const noise = (f, dur, g) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), e = c.createGain(); s.buffer = this._noise; b.type = 'highpass'; b.frequency.value = f;
            e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(0.0005, t + dur); s.connect(b).connect(e).connect(out); s.start(t, Math.random() * 0.5, dur + 0.05); };
        switch (name) {
            case 'chime': tone(880, 0, 1.4, 0.07); tone(1318.5, 0.08, 1.6, 0.05); tone(1760, 0.16, 1.8, 0.03); break;
            case 'paper': noise(2500, 0.25, 0.18); noise(4000, 0.15, 0.08); break;
            case 'sit': noise(300, 0.18, 0.25); break;
            case 'stand': noise(400, 0.14, 0.18); break;
            case 'ok': tone(659.3, 0, 0.35, 0.08); tone(987.8, 0.09, 0.5, 0.07); break;
            case 'soft': tone(1046.5, 0, 0.25, 0.04); break;
            case 'heart': tone(523.3, 0, 0.6, 0.08, 'triangle'); tone(659.3, 0.12, 0.7, 0.07, 'triangle'); tone(784, 0.24, 0.9, 0.06, 'triangle'); break;
            case 'shutter': noise(1500, 0.06, 0.4); noise(3000, 0.05, 0.25); break;
        }
    }
    /** A soft piano-like note (additive partials, fast attack, long decay) at `pos`. */
    note(freq, pos, vel = 1) {
        if (!this.ready) return; const c = this.ctx, t = c.currentTime, out = this._out(pos), g = c.createGain();
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16 * vel, t + 0.008); g.gain.exponentialRampToValueAtTime(0.03 * vel, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0005, t + 2.6);
        g.connect(out);
        for (const [m, a, type] of [[1, 1, 'triangle'], [2, 0.35, 'sine'], [3, 0.12, 'sine'], [4, 0.05, 'sine']]) {
            const o = c.createOscillator(), og = c.createGain(); o.type = type; o.frequency.value = freq * m * (1 + (m - 1) * 0.0008); og.gain.value = a; o.connect(og).connect(g); o.start(t); o.stop(t + 2.7);
        }
    }
    /** Room ambience: low filtered noise ("room tone") + a soft warm drone; crossfades over 1.5 s on room change. */
    ambience(room, kind = 'hall') {
        if (!this.ready || room === this.ambRoom) return; this.ambRoom = room;
        const c = this.ctx, t = c.currentTime, old = this.amb;
        if (old) { old.g.gain.setTargetAtTime(0, t, 0.5); setTimeout(() => old.nodes.forEach(n => { try { n.stop(); } catch { /* stopped */ } }), 3000); }
        const g = c.createGain(); g.gain.value = 0; g.connect(this.master);
        const src = c.createBufferSource(); src.buffer = this._noise; src.loop = true;
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = kind === 'outdoor' ? 1400 : kind === 'garden' ? 2200 : 420;
        const ng = c.createGain(); ng.gain.value = kind === 'outdoor' || kind === 'garden' ? 0.05 : 0.025; src.connect(lp).connect(ng).connect(g); src.start();
        const nodes = [src];
        if (kind !== 'outdoor') for (const f of [110, 164.8, 220]) { const o = c.createOscillator(), og = c.createGain(); o.frequency.value = f * (kind === 'garden' ? 2 : 1); og.gain.value = 0.006; o.connect(og).connect(g); o.start(); nodes.push(o); }
        g.gain.setTargetAtTime(1, t, 0.6);
        this.amb = { g, nodes };
    }
}

/** Floor surface by material name (room GLB materials) or room id fallback. */
export function surfaceFor(roomId) {
    return roomId === '11' || roomId === '00' ? 'grass' : roomId === '10' ? 'stone' : roomId === '12' ? 'carpet' : roomId === '06' ? 'wood' : 'marble';
}

/** A gentle synthesised 3/4 waltz loop (D major, 84 bpm) for the ballroom; returns stop(). */
export function waltzMusic(am) {
    if (!am.ready) return () => {};
    const c = am.ctx, out = c.createGain(); out.gain.value = 0; out.connect(am.master); out.gain.setTargetAtTime(0.5, c.currentTime, 0.8);
    const beat = 60 / 84, bars = [[146.8, 293.7, 370, 440], [110, 277.2, 329.6, 440], [123.5, 293.7, 370, 493.9], [110, 277.2, 329.6, 392]];
    const mel = [587.3, 659.3, 740, 880, 740, 659.3, 587.3, 554.4, 587.3, 659.3, 587.3, 493.9];
    let bar = 0, t0 = c.currentTime + 0.1, stopped = false;
    const note = (f, at, dur, g, type) => { const o = c.createOscillator(), e = c.createGain(); o.type = type; o.frequency.value = f;
        e.gain.setValueAtTime(0, at); e.gain.linearRampToValueAtTime(g, at + 0.02); e.gain.exponentialRampToValueAtTime(0.0005, at + dur); o.connect(e).connect(out); o.start(at); o.stop(at + dur + 0.05); };
    const schedule = () => {
        if (stopped) return;
        while (t0 < c.currentTime + 1.5) {
            const ch = bars[bar % 4];
            note(ch[0], t0, beat * 2.6, 0.09, 'triangle');                                  // oom
            for (const k of [1, 2]) for (const f of ch.slice(1)) note(f, t0 + k * beat, beat * 0.8, 0.025, 'sine');   // pah pah
            note(mel[(bar * 3) % mel.length], t0, beat * 1.8, 0.05, 'sine');
            note(mel[(bar * 3 + 1) % mel.length], t0 + 2 * beat, beat * 0.9, 0.04, 'sine');
            t0 += beat * 3; bar++;
        }
        setTimeout(schedule, 400);
    };
    schedule();
    return () => { stopped = true; out.gain.setTargetAtTime(0, c.currentTime, 0.5); setTimeout(() => out.disconnect(), 3000); };
}

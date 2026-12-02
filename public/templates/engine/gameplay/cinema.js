// Private cinema playback sync. Pure logic: no DOM, no THREE, no media URLs (they never leave the device).
// Both partners may press play, pause, seek or change the film. Every change is a full state {i, p, pos, seq, by};
// the higher (seq, by) wins, so two crossing presses settle on the same state on both screens. The host repeats the
// state while playing (heartbeat), so a late or reconnected partner catches up; the guest asks with 'cq'.
import { mpShape } from './interaction.js';

const ID_RE = /^[a-z0-9]{1,16}$/;
export const MAX_ITEMS = 12, MAX_POS = 36000;
export const HEARTBEAT = 3000;      // ms between host state repeats while playing
export const DRIFT = 0.6;           // seconds of difference before a player seeks to the shared time

/** cv {id, i, p, pos, seq, by} state · cq {id} ask for state · cx {id} left the cinema. */
export function validCinemaMessage(m) {
    if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.t !== 'string') return false;
    let json; try { json = JSON.stringify(m); } catch { return false; }
    if (!json || json.length > 2000 || !mpShape(m, 0) || !ID_RE.test(String(m.id))) return false;
    if (m.t === 'cq' || m.t === 'cx') return true;
    if (m.t !== 'cv') return false;
    return Number.isInteger(m.i) && m.i >= 0 && m.i < MAX_ITEMS && typeof m.p === 'boolean' && Number.isFinite(m.pos) && m.pos >= 0 && m.pos <= MAX_POS
        && Number.isInteger(m.seq) && m.seq >= 0 && m.seq <= 1e9 && (m.by === 'him' || m.by === 'her');
}

/**
 * @param {{send:(m:object)=>void, now?:()=>number, emit?:(t:string,d:object)=>void, online?:()=>boolean, role?:'him'|'her'}} o
 * Events: state {i, p, pos, remote} (apply to the player) · left {i, p, pos} (partner left; the state we were in) · partner {online}
 */
export class CinemaSync {
    constructor(o) {
        this.send = o.send; this.now = o.now || (() => performance.now()); this.emitFn = o.emit || (() => {}); this.online = o.online || (() => true);
        this.role = o.role === 'her' ? 'her' : 'him'; this.closed = new Set(); this._reset();
    }
    _reset() { this.id = null; this.host = false; this.solo = true; this.items = 0; this.i = 0; this.p = false; this.pos0 = 0; this.t0 = this.now(); this.seq = 0; this.by = this.role; this.lastBeat = 0; this.peer = false; }
    get active() { return !!this.id; }
    _emit(t, d) { try { this.emitFn(t, d); } catch { /* the view must not break sync */ } }
    _tx(m) { if (!this.solo && this.id) this.send({ ...m, id: this.id }); }
    /** Shared position in seconds now. */
    position() { return this.p ? this.pos0 + (this.now() - this.t0) / 1000 : this.pos0; }
    /** @param {{id:string, host:boolean, solo?:boolean, items:number, start?:{i:number,p:boolean,pos:number}}} o  start: carry on where we were (partner left) */
    begin(o) {
        if (!o || !ID_RE.test(String(o.id)) || this.closed.has(o.id) || !(o.items >= 0)) return false;
        this._reset(); this.id = o.id; this.solo = !!o.solo; this.host = this.solo || !!o.host; this.items = Math.min(MAX_ITEMS, o.items | 0); this.peer = !this.solo;
        const s = o.start; if (s && Number.isInteger(s.i) && s.i >= 0 && s.i < this.items) { this.i = s.i; this.p = !!s.p; this.pos0 = Math.max(0, +s.pos || 0); }
        this._emit('state', this.state(false));
        if (!this.solo) this._tx(this.host ? this._wire() : { t: 'cq' });   // the guest asks where the host is
        return true;
    }
    state(remote) { return { i: this.i, p: this.p, pos: this.position(), remote }; }
    _wire() { return { t: 'cv', i: this.i, p: this.p, pos: Math.round(this.position() * 1000) / 1000, seq: this.seq, by: this.by }; }
    _apply(i, p, pos, remote) {
        this.i = i; this.p = p; this.pos0 = Math.max(0, pos); this.t0 = this.now();
        this._emit('state', this.state(remote));
    }
    _local(i, p, pos) {
        if (!this.active) return false;
        this.seq++; this.by = this.role; this._apply(i, p, pos, false); this.lastBeat = this.now();
        this._tx(this._wire()); return true;
    }
    play() { return this.items > 0 && this._local(this.i, true, this.position()); }
    pause() { return this._local(this.i, false, this.position()); }
    seek(sec) { return Number.isFinite(sec) && this._local(this.i, this.p, Math.min(MAX_POS, Math.max(0, sec))); }
    select(i) { return Number.isInteger(i) && i >= 0 && i < this.items && this._local(i, true, 0); }
    next() { return this.items > 0 && this._local((this.i + 1) % this.items, true, 0); }
    prev() { return this.items > 0 && this._local((this.i - 1 + this.items) % this.items, true, 0); }
    /** The film reached its end on this screen: the host moves on (the guest follows the host). */
    ended() { if (this.host && this.active) { if (this.i + 1 < this.items) this.next(); else this.pause(); } }
    leave() { if (!this.active) return false; this._tx({ t: 'cx' }); this.closed.add(this.id); this._reset(); return true; }
    onRemote(m) {
        if (!validCinemaMessage(m) || this.closed.has(m.id) || m.id !== this.id || this.solo) return false;
        this.peer = true;
        if (m.t === 'cx') { const last = this.state(true); this.closed.add(this.id); this._reset(); this._emit('left', last); return true; }   // where we were, to carry on alone
        if (m.t === 'cq') { if (this.host) this._tx(this._wire()); return true; }
        // a newer state wins; equal seq: 'her' wins over 'him' (same rule on both screens)
        if (m.seq < this.seq || (m.seq === this.seq && (m.by === this.by || m.by === 'him'))) return false;
        if (m.i >= this.items) return false;
        this.seq = m.seq; this.by = m.by; this._apply(m.i, m.p, m.pos, true);
        return true;
    }
    tick() {
        if (!this.active || this.solo) return;
        const on = this.online();
        if (!on && this.peer) { this.peer = false; this._emit('partner', { online: false }); }
        if (on && !this.peer) { this.peer = true; this._emit('partner', { online: true }); if (!this.host) this._tx({ t: 'cq' }); }
        if (this.host && on && this.p && this.now() - this.lastBeat >= HEARTBEAT) { this.lastBeat = this.now(); this._tx(this._wire()); }
    }
}

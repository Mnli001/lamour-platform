// Two-player networking for the engine. Same room naming, PeerJS options and message checks as 3d.html,
// so the transport is proven; on top: sequence numbers, snapshot interpolation, reconnection, state resync.
// Transports: PeerJS (real play) and BroadcastChannel (two tabs on one machine, for tests and offline dev).
import { mpShape } from '../gameplay/interaction.js';

export const PEER_OPTS = { config: { iceServers: [
    { urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' },
    { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
    { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
    { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' }
], iceCandidatePoolSize: 4 } };
/** 3d.html room id: gift slug + 8-digit code. */
export const roomId = (slug, code) => 'lamour-3d-' + String(slug || 'local').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40) + '-' + code;
export function newCode() { const a = new Uint32Array(1); crypto.getRandomValues(a); return String(10000000 + (a[0] % 90000000)); }

const LIMIT = 500;                 // metres: no position outside this box is believed
const finite = (v, lim = LIMIT) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim;
const STATES = new Set(['IDLE', 'WALKING', 'RUNNING', 'APPROACHING', 'SITTING', 'INSPECTING', 'INTERACTING', 'DANCING', 'IN_COUPLE_ACTION', 'HOLDING_HANDS', 'DRAWING', 'PHOTOGRAPHING']);
/** Engine message check: generic shape/size like 3d.html's mpValid, then per type. */
export function validNet(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d) || typeof d.t !== 'string' || d.t.length > 16) return false;
    let json; try { json = JSON.stringify(d); } catch { return false; }
    if (!json || json.length > 20000 || !mpShape(d, 0)) return false;
    switch (d.t) {
        case 'st': return Number.isInteger(d.q) && d.q >= 0 && finite(d.x) && finite(d.y, 50) && finite(d.z) && finite(d.h, 100) && finite(d.v, 20) && finite(d.ts, 1e12);
        case 'sync': return Number.isInteger(d.q) && d.q >= 0 && STATES.has(d.s) && (d.seat == null || (typeof d.seat === 'string' && d.seat.length <= 48));
        case 'hello': return (d.role === 'him' || d.role === 'her') && typeof d.sid === 'string' && d.sid.length <= 24;
        case 'ping': case 'pong': return finite(d.ts, 1e12);
        case 'bye': return true;
        case 'note': return Number.isInteger(d.i) && d.i >= 0 && d.i < 8;
        case 'vote': case 'vote-ok': case 'vote-no': case 'act': return true;     // SharedAction.onRemote validates these itself
        case 'rs': case 'ro': case 'rc': case 'rx': case 'rq': case 'rd': return true;   // the restaurant (validRestaurantMessage) validates these itself
        case 'pt': case 'pimg': return true;
        case 'cv': case 'cq': case 'cx': return true;
        case 'lv': return true;
        case 'x': return typeof d.k === 'string' && d.k.length >= 1 && d.k.length <= 16;   // extras: render/wonders.js and the page validate the rest
        case 'ch': return typeof d.text === 'string' && d.text.length >= 1 && d.text.length <= 200;   // chat; the HUD shows it as text only                                                             // the love letter (validLetterMessage) validates it itself                                     // the cinema (validCinemaMessage) validates these itself                                              // the portrait date (validPortraitMessage) validates these itself
        default: return false;
    }
}

/** Snapshot buffer with interpolation `delay` ms behind the newest data, short extrapolation after it. */
export class RemoteTrack {
    constructor(delay = 100) { this.baseDelay = this.delay = delay; this.buf = []; this.offset = null; this.jit = 0; }
    push(s, now) {
        // clock offset from the first sample, then the smallest seen (network delay only adds)
        const off = now - s.ts; this.offset = this.offset == null ? off : Math.min(this.offset, off);
        // adaptive playout delay: stay behind the late packets of a jittery or lossy link (decays back when it calms)
        this.jit = Math.max(off - this.offset, (this.jit || 0) * 0.98);
        this.delay = Math.max(this.baseDelay, Math.min(400, this.jit + 70));
        if (this.buf.length && s.ts <= this.buf[this.buf.length - 1].ts) return false;
        this.buf.push(s); if (this.buf.length > 30) this.buf.shift(); return true;
    }
    /** Interpolated {x,y,z,h,v} at local time now, or null with no data. */
    sample(now) {
        const b = this.buf; if (!b.length) return null;
        // monotonic render clock: a faster packet lowering the offset must not move the partner backwards in time
        const t = this.lastT = Math.max(this.lastT ?? -Infinity, now - this.offset - this.delay);
        if (t <= b[0].ts) return { ...b[0] };
        for (let i = 1; i < b.length; i++) if (b[i].ts >= t) {
            const a = b[i - 1], c = b[i], k = (t - a.ts) / (c.ts - a.ts || 1);
            return { x: a.x + (c.x - a.x) * k, y: a.y + (c.y - a.y) * k, z: a.z + (c.z - a.z) * k, h: a.h + wrap(c.h - a.h) * k, v: a.v + (c.v - a.v) * k };
        }
        const l = b[b.length - 1], ex = Math.min(0.2, (t - l.ts) / 1000);       // extrapolate at most 200 ms
        return { x: l.x + Math.sin(l.h) * l.v * ex, y: l.y, z: l.z + Math.cos(l.h) * l.v * ex, h: l.h, v: l.v };
    }
    get age() { return this.buf.length ? this.buf[this.buf.length - 1].ts : -Infinity; }
    clear() { this.buf = []; this.offset = null; this.lastT = null; }
}
const wrap = a => ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;

/** BroadcastChannel transport: two tabs of the same origin. Mirrors the PeerJS connection surface we use. */
export function localTransport(room) {
    const ch = new BroadcastChannel('lamour-net-' + room), handlers = {}, me = Math.random().toString(36).slice(2, 10);
    const conn = { open: true, send: d => ch.postMessage({ from: me, d }), close: () => { ch.postMessage({ from: me, d: { t: 'bye' } }); ch.close(); handlers.close?.(); },
        on: (ev, fn) => { handlers[ev] = fn; } };
    ch.onmessage = e => { if (e.data && e.data.from !== me) handlers.data?.(e.data.d); };
    queueMicrotask(() => handlers.open?.());
    return conn;
}

/**
 * Network session. Owns one connection; reconnects the joiner; resyncs state on every (re)connect.
 * @param {{ role:'him'|'her', send?:any, transport?:'peer'|'local', room:string, host:boolean,
 *   onState?:(s)=>void, onSync?:(s)=>void, onStatus?:(status:string)=>void, onShared?:(d)=>void, now?:()=>number }} o
 */
export class NetSession {
    constructor(o) {
        Object.assign(this, { role: o.role, room: o.room, host: !!o.host, kind: o.transport || 'peer' });
        this.cb = { onStatus: o.onStatus || (() => {}), onSync: o.onSync || (() => {}), onShared: o.onShared || (() => {}), onHello: o.onHello || (() => {}) };
        this.now = o.now || (() => performance.now());
        this.sid = Math.random().toString(36).slice(2, 12);      // this session; a new one after reload
        this.conn = null; this.peer = null; this.status = 'offline';
        this.q = 0; this.lastQ = { st: -1, sync: -1 }; this.remoteSid = null;
        this.track = new RemoteTrack(100);
        this.lastSend = 0; this.lastRecv = 0; this.rtt = null; this.retries = 0; this.stats = { sent: 0, bytes: 0, dropped: 0 };
        this.syncState = null;
        // fault injection for tests and ?netfault=latency,jitter,loss: delays every message, drops only position updates
        // (the data channel is reliable; 'st' loss models a congested link where stale positions are worthless)
        this.fault = o.fault || null;
    }
    _status(s) { if (this.status !== s) { this.status = s; this.cb.onStatus(s); } }
    connect() {
        this._status('connecting');
        // a connection that never opens (signalling down, NAT) is retried, never left hanging (3d.html waits 12 s)
        clearTimeout(this._ct);
        this._ct = setTimeout(() => { if (this.status === 'connecting') { this.peer?.destroy(); this.peer = null; this.status = 'reconnecting'; this.cb.onStatus('reconnecting'); this._retry(); } }, 15000);
        if (this.kind === 'local') return this._attach(localTransport(this.room));
        const Peer = globalThis.Peer; if (typeof Peer !== 'function') return this._status('no-library');
        this.peer?.destroy();
        if (this.host) {
            this.peer = new Peer(this.room, PEER_OPTS);
            this.peer.on('open', () => { clearTimeout(this._ct); if (this.status === 'connecting') this._status('waiting'); });   // room is up: wait for the partner as long as it takes
            this.peer.on('connection', c => { if (this.conn?.open) { try { c.close(); } catch { /* already closed */ } return; } this._attach(c); });  // one partner only
        } else {
            this.peer = new Peer(PEER_OPTS);
            this.peer.on('open', () => this._attach(this.peer.connect(this.room, { reliable: true, serialization: 'json' })));
        }
        this.peer.on('error', () => this._lost());
    }
    _attach(c) {
        this.conn = c;
        const open = () => { clearTimeout(this._ct); this.retries = 0; this._status('open'); this.lastRecv = this.now(); this._send({ t: 'hello', role: this.role, sid: this.sid }); if (this.syncState) this.sendSync(this.syncState); };
        if (c.open && this.kind !== 'local') open(); else c.on('open', open);
        c.on('data', d => this._recv(d));
        c.on('close', () => this._lost()); c.on('error', () => this._lost());
    }
    _lost() {
        if (this.status === 'closed') return;
        this.conn = null; this.track.clear(); this.remoteSid = null;
        this._status('reconnecting');
        if (this.host && this.kind === 'peer' && this.peer && !this.peer.destroyed) return;   // the host keeps its room open; the joiner comes back
        this._retry();
    }
    _retry() {
        const wait = Math.min(8000, 1000 * 2 ** this.retries++);
        clearTimeout(this._rt); this._rt = setTimeout(() => this.status === 'reconnecting' && this.connect(), wait);
    }
    close() { this._send({ t: 'bye' }); this._status('closed'); clearTimeout(this._rt); clearTimeout(this._ct); try { this.conn?.close(); } catch { /* gone */ } this.peer?.destroy(); this.conn = null; }
    _send(d) {
        if (!this.conn) return;
        const f = this.fault, conn = this.conn;
        if (f && d.t === 'st' && Math.random() < (f.loss || 0)) return;
        const go = () => { try { conn.send(d); this.stats.sent++; this.stats.bytes += JSON.stringify(d).length; } catch { /* dropped */ } };
        if (f && (f.latency || f.jitter)) setTimeout(go, (f.latency || 0) + Math.random() * (f.jitter || 0)); else go();
    }
    get online() { return this.status === 'open' && this.remoteSid != null; }

    _recv(d) {
        if (!validNet(d)) { this.stats.dropped++; return; }
        this.lastRecv = this.now();
        switch (d.t) {
            case 'hello':
                if (this.remoteSid !== d.sid) { this.remoteSid = d.sid; this.lastQ = { st: -1, sync: -1 }; this.track.clear(); this._send({ t: 'hello', role: this.role, sid: this.sid }); if (this.syncState) this.sendSync(this.syncState); this.cb.onHello(d); }
                return;
            case 'st': if (d.q <= this.lastQ.st) { this.stats.dropped++; return; } this.lastQ.st = d.q; this.track.push(d, this.now()); return;
            case 'sync': if (d.q <= this.lastQ.sync) { this.stats.dropped++; return; } this.lastQ.sync = d.q; this.cb.onSync(d); return;
            case 'ping': this._send({ t: 'pong', ts: d.ts }); return;
            case 'pong': this.rtt = this.now() - d.ts; return;
            case 'bye': this._lost(); return;
            default: if (this.remoteSid) this.cb.onShared(d);
        }
    }
    /** Called every frame; sends at `hz` with a sequence number. */
    tick(me) {
        if (this.status !== 'open') return;
        const t = this.now();
        if (t - this.lastSend >= 1000 / 15) {
            this.lastSend = t;
            this._send({ t: 'st', q: ++this.q, ts: Math.round(t), x: +me.x.toFixed(3), y: +me.y.toFixed(3), z: +me.z.toFixed(3), h: +me.h.toFixed(3), v: +me.v.toFixed(2) });
            if (this.q % 30 === 0) this._send({ t: 'ping', ts: Math.round(t) });
        }
        if (this.remoteSid && t - this.lastRecv > 6000) this._lost();     // silent partner: treat as gone
    }
    /** Discrete state (seated, holding hands...) on change and on every reconnect. */
    sendSync(s) { this.syncState = s; this._send({ t: 'sync', q: ++this.q, ...s }); }
    sendShared(d) { this._send(d); }
}

// Portrait Date: both sit opposite and draw each other. Pure logic: no THREE, no DOM.
// Privacy rule, enforced here: strokes never leave this module. After both are ready and the reveal handshake
// completes, each side sends only its final PNG (rendered by an injected function), in chunks that pass mpValid.

import { mpShape } from './interaction.js';
import { CAM } from '../core/camera.js';

export const LIMITS = Object.freeze({ strokes: 300, points: 20000, pointsPerStroke: 2000, sizeMin: 1, sizeMax: 64,
    imageBytes: 240000, chunk: 15000 }); // a chunk stays under mpValid's 20 kB; 16 chunks max
const COLOR_RE = /^#[0-9a-f]{6}$/i;
const PNG_RE = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
const ID_RE = /^[a-z0-9]{1,16}$/;
/** True for a data:image/png base64 URL within the size cap. */
export const validPng = (s) => typeof s === 'string' && s.length <= LIMITS.imageBytes && PNG_RE.test(s);

/** Strokes in normalized 0..1 canvas coordinates, with undo/redo/clear and hard caps. */
export class Drawing {
    constructor() { this.strokes = []; this.redoStack = []; this.cleared = null; this.cur = null; this.locked = false; }
    get pointCount() { return this.strokes.reduce((n, s) => n + s.pts.length / 2, 0) + (this.cur ? this.cur.pts.length / 2 : 0); }
    /** @param {{color?:string,size?:number,eraser?:boolean}} o */
    begin(o = {}) {
        if (this.locked || this.cur || this.strokes.length >= LIMITS.strokes) return false;
        const size = Math.min(LIMITS.sizeMax, Math.max(LIMITS.sizeMin, Number(o.size) || 4));
        this.cur = { color: COLOR_RE.test(o.color) ? o.color.toLowerCase() : '#222222', size, eraser: !!o.eraser, pts: [] };
        return true;
    }
    point(x, y) {
        if (!this.cur || !Number.isFinite(x) || !Number.isFinite(y)) return false;
        if (this.cur.pts.length / 2 >= LIMITS.pointsPerStroke || this.pointCount >= LIMITS.points) return false;
        this.cur.pts.push(Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y)));
        return true;
    }
    end() {
        if (!this.cur) return false;
        const s = this.cur; this.cur = null;
        if (!s.pts.length) return false;
        this.strokes.push(s); this.redoStack = []; this.cleared = null;
        return true;
    }
    undo() {
        if (this.locked) return false;
        if (this.strokes.length) { this.redoStack.push(this.strokes.pop()); return true; }
        if (this.cleared) { this.strokes = this.cleared; this.cleared = null; return true; } // undo a clear
        return false;
    }
    redo() { if (this.locked || !this.redoStack.length) return false; this.strokes.push(this.redoStack.pop()); return true; }
    clear() { if (this.locked || !this.strokes.length) return false; this.cleared = this.strokes; this.strokes = []; this.redoStack = []; this.cur = null; return true; }
}

export const PSTEP = Object.freeze({ IDLE: 'IDLE', DRAWING: 'DRAWING', READY: 'READY', REVEAL: 'REVEAL', DONE: 'DONE' });
const PH = ['ready', 'unready', 'reveal', 'hello', 'cancel'];

/** {t:'pt', id, ph} phases · {t:'pimg', id, i, n, d} one chunk of the final PNG dataURL. Same generic rules as mpValid. */
export function validPortraitMessage(m) {
    if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.t !== 'string' || m.t.length > 16) return false;
    let json; try { json = JSON.stringify(m); } catch (e) { return false; }
    if (!json || json.length > 20000 || !mpShape(m, 0) || !ID_RE.test(String(m.id))) return false;
    if (m.t === 'pt') return PH.includes(m.ph);
    if (m.t === 'pimg') {
        const max = Math.ceil(LIMITS.imageBytes / LIMITS.chunk);
        return Number.isInteger(m.n) && m.n >= 1 && m.n <= max && Number.isInteger(m.i) && m.i >= 0 && m.i < m.n
            && typeof m.d === 'string' && m.d.length >= 1 && m.d.length <= LIMITS.chunk;
    }
    return false;
}

/**
 * @typedef {{send:(m:object)=>void, emit?:(type:string,data:object)=>void, render:(d:Drawing)=>string,
 *   download?:(dataUrl:string, filename:string)=>void, persist?:(rec:{id:string,mine:string,theirs:string|null})=>Promise<any>,
 *   online?:()=>boolean}} PortraitOptions
 * Events: step {step} · camera {state} or {recover:true} · partner {ready} or {online} · image {who:'mine'|'theirs', dataUrl} · toast {reason}
 */
export class PortraitDate {
    /** @param {PortraitOptions} o */
    constructor(o) {
        this.sendFn = o.send; this.emitFn = o.emit || (() => {}); this.render = o.render;
        this.downloadFn = o.download || null; this.persist = o.persist || null; this.online = o.online || (() => true);
        this.drawing = new Drawing(); this.closed = new Set();
        this._reset();
    }
    _reset() { this.step = PSTEP.IDLE; this.id = null; this.host = false; this.solo = false; this.theyReady = false; this.revealSent = false; this.revealGot = false;
        this.mine = null; this.theirs = null; this.parts = null; this.peerOnline = false; this.drawing.locked = false; }
    _emit(t, d) { try { this.emitFn(t, d); } catch (e) { /* view errors must not break the machine */ } }
    _set(step) { this.step = step; this._emit('step', { step }); }
    /** Every outgoing message passes here. Images only after both reveal messages; nothing ever carries strokes. */
    _send(m) {
        if (this.solo || !this.id) return false;
        if (m.t === 'pimg' && !(this.revealSent && this.revealGot)) return false;
        if (!validPortraitMessage({ ...m, id: this.id })) return false;
        this.sendFn({ ...m, id: this.id }); return true;
    }

    /** Seated opposite: start drawing. Call after SharedAction consent (or alone with solo:true). @param {{id:string,host:boolean,solo?:boolean}} o */
    begin(o) {
        if (!o || !ID_RE.test(String(o.id)) || this.closed.has(o.id) || this.step !== PSTEP.IDLE) return false;
        this._reset(); this.drawing = new Drawing();
        this.id = o.id; this.solo = !!o.solo; this.host = this.solo || !!o.host; this.peerOnline = !this.solo;
        this._set(PSTEP.DRAWING); this._emit('camera', { state: CAM.PORTRAIT_DRAWING });
        return true;
    }
    /** Lock the drawing and say ready. */
    ready() {
        if (this.step !== PSTEP.DRAWING) return false;
        this.drawing.end(); this.drawing.locked = true;
        this._set(PSTEP.READY); this._send({ t: 'pt', ph: 'ready' });
        this._maybeReveal(); return true;
    }
    /** Back to drawing before the reveal. */
    unready() {
        if (this.step !== PSTEP.READY) return false;
        this.drawing.locked = false; this._set(PSTEP.DRAWING); this._send({ t: 'pt', ph: 'unready' }); return true;
    }
    /** Host starts the reveal when both are ready (solo: at once). */
    _maybeReveal() {
        if (this.step !== PSTEP.READY || !this.host) return;
        if (this.solo) { this._enterReveal(); this.revealGot = true; this._finish(); return; }
        if (this.theyReady && this.peerOnline) { this._enterReveal(); this.revealSent = true; this._send({ t: 'pt', ph: 'reveal' }); }
    }
    _enterReveal() { this._set(PSTEP.REVEAL); this._emit('camera', { state: CAM.CINEMATIC_REVEAL }); }
    /** Handshake done on this side: render and send my image once. */
    _finish() {
        if (this.mine) return;
        const url = this.render(this.drawing);
        this.mine = validPng(url) ? url : null;
        if (!this.mine) { this._emit('toast', { reason: 'image_invalid' }); return; }
        this._emit('image', { who: 'mine', dataUrl: this.mine });
        const n = Math.ceil(this.mine.length / LIMITS.chunk);
        for (let i = 0; i < n; i++) this._send({ t: 'pimg', i, n, d: this.mine.slice(i * LIMITS.chunk, (i + 1) * LIMITS.chunk) });
        this._maybeDone();
    }
    _maybeDone() { if (this.step === PSTEP.REVEAL && this.mine && (this.theirs || this.solo)) { this._set(PSTEP.DONE); } }

    /** Partner message. Invalid, duplicate and stale ones are ignored. Never throws. */
    onRemote(m) {
        if (!validPortraitMessage(m) || this.closed.has(m.id) || m.id !== this.id || this.solo || this.step === PSTEP.IDLE) return false;
        if (!this.peerOnline) { this.peerOnline = true; this._emit('partner', { online: true }); }
        if (m.t === 'pt') {
            if (m.ph === 'cancel') { this._close('partner_left'); return true; }
            if (m.ph === 'hello') { if (this.step === PSTEP.READY) this._send({ t: 'pt', ph: 'ready' }); if (this.revealSent && !this.revealGot) this._send({ t: 'pt', ph: 'reveal' }); return true; }
            if (m.ph === 'ready' || m.ph === 'unready') {
                if (this.step !== PSTEP.DRAWING && this.step !== PSTEP.READY) return false;
                const r = m.ph === 'ready'; if (this.theyReady === r) return false;
                this.theyReady = r; this._emit('partner', { ready: r }); this._maybeReveal(); return true;
            }
            if (m.ph === 'reveal') {
                if (this.revealGot) return false;
                if (this.host) { if (this.step !== PSTEP.REVEAL) return false; this.revealGot = true; this._finish(); return true; } // guest's ack
                if (this.step !== PSTEP.READY && this.step !== PSTEP.DRAWING) return false; // host is authoritative: a crossing unready loses
                this.drawing.end(); this.drawing.locked = true; this.revealGot = true; this._enterReveal(); this.revealSent = true; this._send({ t: 'pt', ph: 'reveal' }); this._finish(); return true;
            }
            return false;
        }
        // pimg: only after the handshake
        if (this.step !== PSTEP.REVEAL && this.step !== PSTEP.DONE) return false;
        if (this.theirs || !(this.revealSent && this.revealGot)) return false;
        if (!this.parts || this.parts.n !== m.n) this.parts = { n: m.n, got: new Array(m.n) };
        this.parts.got[m.i] = m.d;
        if (this.parts.got.filter(x => x != null).length < m.n) return true;
        const url = this.parts.got.join(''); this.parts = null;
        if (!validPng(url)) { this._emit('toast', { reason: 'image_invalid' }); return false; }
        this.theirs = url; this._emit('image', { who: 'theirs', dataUrl: url }); this._maybeDone(); return true;
    }

    /** Link dropped: keep the local drawing; partner state is forgotten. */
    disconnect() {
        if (this.step === PSTEP.IDLE || this.solo) return;
        this.peerOnline = false; this.theyReady = false; this.parts = null;
        this._emit('partner', { online: false });
        if (this.step === PSTEP.REVEAL && this.mine) this._set(PSTEP.DONE); // keep my image; theirs may never come
    }
    /** Link back: say hello; the partner repeats its ready/reveal state. */
    reconnect() { if (this.step !== PSTEP.IDLE && !this.solo) { this.peerOnline = true; this._send({ t: 'pt', ph: 'hello' }); if (this.step === PSTEP.READY) this._send({ t: 'pt', ph: 'ready' }); } }
    tick() { if (this.step !== PSTEP.IDLE && !this.solo && this.peerOnline && !this.online()) this.disconnect(); }
    /** Cancel or leave at any step. The drawing object stays until the next begin(). */
    cancel() { if (this.step === PSTEP.IDLE) return false; this._send({ t: 'pt', ph: 'cancel' }); this._close('cancel'); return true; }
    _close(reason) { if (this.id) this.closed.add(this.id); const d = this.drawing; this._reset(); this.drawing = d; d.locked = false; this._emit('camera', { recover: true }); this._set(PSTEP.IDLE); this._emit('toast', { reason }); }

    /** Download hook: my image, or theirs. */
    download(which = 'mine') {
        const url = which === 'theirs' ? this.theirs : this.mine;
        if (!url || !this.downloadFn) return false;
        this.downloadFn(url, `lamour-portrait-${which}-${this.id || 'local'}.png`); return true;
    }
    /**
     * Save to the museum through the injected persist function.
     * TODO(server): no endpoint yet. It needs a backend authorization design (who may write to which museum, size quotas,
     * moderation) before anything is uploaded. Until then persist is a no-op the integration owner leaves unset.
     */
    async saveToMuseum() {
        if (!this.persist || !this.mine) return false;
        await this.persist({ id: this.id, mine: this.mine, theirs: this.theirs });
        return true;
    }
}

// Love letter: the reading moment as a small state machine. Pure logic: no DOM, no THREE.
// The letter text never travels: both screens already have the gift. Only the moment is shared — when one of the
// couple breaks the seal, the other's envelope opens too; each closes at their own pace.
import { mpShape } from './interaction.js';

export const LSTEP = Object.freeze({ IDLE: 'IDLE', SEALED: 'SEALED', OPENING: 'OPENING', READING: 'READING' });
const ID_RE = /^[a-z0-9]{1,16}$/;
export const OPEN_SECONDS = 2.4;     // seal breaks, flap lifts, the letter rises and unfolds

/** lv {id, ph:'seal'|'done'} */
export function validLetterMessage(m) {
    if (!m || typeof m !== 'object' || Array.isArray(m) || m.t !== 'lv') return false;
    let json; try { json = JSON.stringify(m); } catch { return false; }
    return !!json && json.length <= 200 && mpShape(m, 0) && ID_RE.test(String(m.id)) && (m.ph === 'seal' || m.ph === 'done') && Object.keys(m).length === 3;
}

/** Paragraphs of a letter: CRLF-safe, blank lines split paragraphs, single line breaks stay inside one. */
export function letterParagraphs(text) {
    if (typeof text !== 'string') return [];
    return text.replace(/\r\n?/g, '\n').split(/\n\s*\n+/).map(p => p.replace(/[ \t]+$/gm, '').trim()).filter(Boolean);
}

/**
 * @param {{send:(m:object)=>void, emit?:(t:string,d:object)=>void, now?:()=>number}} o
 * Events: step {step, remote} · partner {done:true}
 */
export class LetterMoment {
    constructor(o) { this.send = o.send; this.emitFn = o.emit || (() => {}); this.now = o.now || (() => performance.now()); this.step = LSTEP.IDLE; this.id = null; this.solo = true; this.t0 = 0; this.closed = new Set(); this.early = new Set(); }
    _emit(t, d) { try { this.emitFn(t, d); } catch { /* the view must not break the moment */ } }
    _set(step, remote = false) { this.step = step; this.t0 = this.now(); this._emit('step', { step, remote }); }
    /** @param {{id:string, solo?:boolean}} o */
    begin(o) {
        if (!o || !ID_RE.test(String(o.id)) || this.closed.has(o.id)) return false;
        this.id = o.id; this.solo = !!o.solo; this._set(LSTEP.SEALED);
        if (this.early.delete(o.id)) this.seal(true);       // the partner arrived first and already broke the seal
        return true;
    }
    /** Break the seal (or the partner did). */
    seal(remote = false) {
        if (this.step !== LSTEP.SEALED) return false;
        this._set(LSTEP.OPENING, remote);
        if (!remote && !this.solo) this.send({ t: 'lv', id: this.id, ph: 'seal' });
        return true;
    }
    /** Skip the opening: straight to the letter (local only). */
    skip() { if (this.step !== LSTEP.SEALED && this.step !== LSTEP.OPENING) return false; if (this.step === LSTEP.SEALED && !this.solo) this.send({ t: 'lv', id: this.id, ph: 'seal' }); this._set(LSTEP.READING); return true; }
    tick() { if (this.step === LSTEP.OPENING && this.now() - this.t0 >= OPEN_SECONDS * 1000) this._set(LSTEP.READING); }
    /** Close the letter; the partner hears that we finished (no content). */
    close() { if (this.step === LSTEP.IDLE) return false; if (!this.solo && this.id) this.send({ t: 'lv', id: this.id, ph: 'done' }); this.closed.add(this.id); this.step = LSTEP.IDLE; this.id = null; this._emit('step', { step: LSTEP.IDLE }); return true; }
    onRemote(m) {
        if (!validLetterMessage(m) || this.closed.has(m.id)) return false;
        if (m.id !== this.id) { if (m.ph === 'seal' && this.early.size < 8) this.early.add(m.id); return false; }   // still walking to the letter
        if (this.solo) return false;
        if (m.ph === 'seal') return this.seal(true);
        this._emit('partner', { done: true }); return true;
    }
}

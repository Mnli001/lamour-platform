// Interaction prompts and the shared-action consent machine.
// Wire protocol is the one 3d.html already uses: {t:'vote',id,kind,payload} / {t:'vote-ok',id} / {t:'vote-no',id},
// checked with the same mpValid/mpShape rules. One new message, {t:'act',id,ph}, carries align/exec/done/cancel
// phases; an old client ignores it (unknown t) and old kinds keep their old payloads.

/** @typedef {{id:string,type:string,position:{x:number,y:number,z:number},facing?:number,radius?:number,actions?:string[],approach?:any,seat?:any,participants?:number}} Anchor */

/**
 * Every action the game knows. legacy = {kind,payload} the current 3d.html Vote understands.
 * implemented=false means no animation yet: the flag is off and no prompt is shown.
 */
export const ACTIONS = Object.freeze({
    sit: { label: 'Sit', shared: false, implemented: true, legacy: { kind: 'sit' } },
    sit_together: { label: 'Sit together', shared: true, implemented: true, legacy: { kind: 'sit' } },
    dine: { label: 'Dine together', shared: true, implemented: true, legacy: { kind: 'dine' } },
    waltz: { label: 'Waltz', shared: true, implemented: true, legacy: { kind: 'dance' } },
    hold_hands: { label: 'Hold hands', shared: true, implemented: true, legacy: null }, // 3d.html: walking together hand in hand
    kneel_kiss: { label: 'Kneel and kiss her hand', shared: true, implemented: true, legacy: { kind: 'skill', payload: { kind: 'kneel' } } },
    tiptoe_kiss: { label: 'Tiptoe kiss', shared: true, implemented: true, legacy: { kind: 'skill', payload: { kind: 'tiptoe' } } },
    selfie: { label: 'Selfie together', shared: true, implemented: true, legacy: { kind: 'selfie' } },
    portrait: { label: 'Portrait date', shared: true, implemented: true, legacy: null },
    cinema: { label: 'Private cinema', shared: true, implemented: true, legacy: null },   // engine only
    letter: { label: 'Read the love letter', shared: true, implemented: true, legacy: null },   // engine only   // engine only; 3d.html has no portrait date
    inspect: { label: 'Look closer', shared: false, implemented: true, legacy: null },
    hug: { label: 'Hug', shared: true, implemented: false },
    embrace: { label: 'Embrace', shared: true, implemented: false },
    forehead_kiss: { label: 'Forehead kiss', shared: true, implemented: false },
    cheek_kiss: { label: 'Cheek kiss', shared: true, implemented: false },
    romantic_kiss: { label: 'Kiss', shared: true, implemented: false },
    both_hands: { label: 'Hold both hands', shared: true, implemented: false },
    give_flowers: { label: 'Give flowers', shared: true, implemented: false },
    give_gift: { label: 'Give a gift', shared: true, implemented: false },
    proposal: { label: 'Propose', shared: true, implemented: false },
    high_five: { label: 'High five', shared: true, implemented: false },
});

/** Default actions per anchor type (the manifest may list its own in anchor.actions). */
export const ANCHOR_ACTIONS = { seat: ['sit', 'sit_together'], bench: ['sit', 'sit_together'], table: ['dine'], dance_floor: ['waltz'], photo_spot: ['selfie'], exhibit: ['inspect'],
    partner: ['hold_hands', 'kneel_kiss', 'tiptoe_kiss', 'hug', 'embrace', 'forehead_kiss', 'cheek_kiss', 'romantic_kiss', 'both_hands', 'give_flowers', 'give_gift', 'proposal', 'high_five'] };

/** Default feature flags: on exactly for implemented actions. Pass overrides to turn things on for testing. */
export const defaultFlags = (over = {}) => Object.fromEntries(Object.entries(ACTIONS).map(([k, a]) => [k, over[k] != null ? !!over[k] : a.implemented]));

// ----- message validation: same rules as 3d.html's mpShape/mpValid -----
export function mpShape(val, depth) {
    if (typeof val === 'number') return Number.isFinite(val);
    if (val === null || typeof val === 'string' || typeof val === 'boolean') return true;
    if (typeof val !== 'object' || depth > 3) return false;
    const vals = Array.isArray(val) ? val : Object.values(val);
    return vals.length <= 64 && vals.every(x => mpShape(x, depth + 1));
}
const ID_RE = /^[a-z0-9]{1,16}$/;
const PHASES = ['align', 'exec', 'done', 'cancel'];
/** Validate a shared-action message. Generic checks first (as mpValid), then per-type shape. */
export function validMessage(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d) || typeof d.t !== 'string' || d.t.length > 16) return false;
    let json; try { json = JSON.stringify(d); } catch (e) { return false; }
    if (!json || json.length > 20000 || !mpShape(d, 0)) return false;
    if (!ID_RE.test(String(d.id))) return false;
    if (d.t === 'vote') return typeof d.kind === 'string' && d.kind.length <= 24 && (d.payload == null || (typeof d.payload === 'object' && !Array.isArray(d.payload)));
    if (d.t === 'vote-ok' || d.t === 'vote-no') return true;
    if (d.t === 'act') return PHASES.includes(d.ph);
    return false;
}

/** Map an action id to the vote kind/payload on the wire (legacy kinds for existing skills). */
export function toWire(actionId, payload = {}) {
    const a = ACTIONS[actionId], l = a && a.legacy;
    return l ? { kind: l.kind, payload: { ...(l.payload || {}), ...payload, action: actionId } } : { kind: actionId, payload: { ...payload, action: actionId } };
}
/** Inverse of toWire. Unknown kinds return null. */
export function fromWire(kind, payload = {}) {
    if (payload && typeof payload.action === 'string' && ACTIONS[payload.action]) return payload.action;
    if (ACTIONS[kind]) return kind;
    if (kind === 'dance') return 'waltz';
    if (kind === 'sit') return 'sit_together';
    if (kind === 'skill') return payload && payload.kind === 'kneel' ? 'kneel_kiss' : 'tiptoe_kiss';
    return ['dine', 'selfie'].includes(kind) ? kind : null;
}

// ----- prompts -----
export class InteractionManager {
    /** @param {{flags?:Record<string,boolean>, range?:number}} [o] */
    constructor(o = {}) { this.flags = o.flags || defaultFlags(); this.range = o.range || 1.6; }
    enabled(id) { return !!(ACTIONS[id] && ACTIONS[id].implemented && this.flags[id]); }
    /** Actions an anchor offers right now. partnerNear gates shared ones (alone, shared falls back to solo). */
    actionsFor(anchor, { partnerOnline = false } = {}) {
        const ids = anchor.actions || ANCHOR_ACTIONS[anchor.type] || [];
        return ids.filter(id => {
            if (!this.enabled(id)) return false;
            if (anchor.type === 'partner' || id === 'sit_together') return partnerOnline; // needs the other person
            if (id === 'sit' && partnerOnline && ids.includes('sit_together') && this.enabled('sit_together')) return false;
            return true;
        });
    }
    /**
     * The nearest anchor within range that has at least one enabled action, with the first action as prompt.
     * @param {Anchor[]} anchors @param {{x:number,z:number}} pos @param {{partnerOnline?:boolean, yaw?:number}} [o]
     */
    nearest(anchors, pos, o = {}) {
        let best = null;
        for (const an of anchors) {
            if (!an || !an.position) continue;
            const d = Math.hypot(an.position.x - pos.x, an.position.z - pos.z);
            if (d > (an.radius || this.range)) continue;
            if (o.yaw != null) { // must be roughly in front of the player
                const dx = an.position.x - pos.x, dz = an.position.z - pos.z;
                if (d > 0.3 && (Math.sin(o.yaw) * dx + Math.cos(o.yaw) * dz) / d < 0.2) continue;
            }
            const acts = this.actionsFor(an, o);
            if (!acts.length) continue;
            if (!best || d < best.dist) best = { anchor: an, actions: acts, action: acts[0], prompt: ACTIONS[acts[0]].label, dist: d };
        }
        return best;
    }
}

// ----- shared action state machine -----
export const PHASE = Object.freeze({ IDLE: 'IDLE', REQUESTED: 'REQUESTED', INCOMING: 'INCOMING', ALIGN: 'ALIGN', EXECUTE: 'EXECUTE', COMPLETE: 'COMPLETE' });
const TIMEOUT = { REQUESTED: 25000, INCOMING: 25000, ALIGN: 8000, EXECUTE: 60000, COMPLETE: 1400 }; // 25 s matches 3d.html

/**
 * request -> consent (1/2 -> 2/2) -> align -> execute -> complete. Cancel, timeout and disconnect from any phase.
 * Duplicate and out-of-order messages are ignored. Never throws on network input.
 */
export class SharedAction {
    /**
     * @param {{send:(m:object)=>void, now?:()=>number, online?:()=>boolean, newId?:()=>string,
     *   on?:{phase?:(p:string,s:SharedAction)=>void, run?:(action:string,payload:object,initiator:boolean)=>void, toast?:(msg:string)=>void}}} o
     */
    constructor(o) {
        this.send = o.send; this.now = o.now || (() => Date.now()); this.online = o.online || (() => true);
        this.newId = o.newId || (() => Math.random().toString(36).slice(2, 9));
        this.on = o.on || {};
        this.reset();
        this.done = new Set(); // ids that already finished or were refused: later messages about them are no-ops
    }
    reset() { this.phase = PHASE.IDLE; this.id = null; this.action = null; this.payload = null; this.mine = false; this.initiator = false; this.since = this.now ? this.now() : 0; this.alignedMe = this.alignedThem = false; }
    get votes() { return this.phase === PHASE.REQUESTED || this.phase === PHASE.INCOMING ? 1 : this.phase === PHASE.IDLE ? 0 : 2; }
    _to(p) { this.phase = p; this.since = this.now(); this.on.phase && this.on.phase(p, this); }
    _close(id) { if (id) this.done.add(id); this.reset(); this.on.phase && this.on.phase(PHASE.IDLE, this); }

    /** Local player asks. Alone, it runs at once (as in 3d.html). */
    request(actionId, payload = {}) {
        if (!ACTIONS[actionId]) return false;
        if (!ACTIONS[actionId].shared || !this.online()) {
            this.on.run && this.on.run(actionId, payload, true);
            return true;
        }
        if (this.phase === PHASE.INCOMING && this.action === actionId) return this.accept(); // both pressed the same thing
        if (this.phase === PHASE.REQUESTED && this.action === actionId) { this.cancel(); return false; } // press again withdraws
        if (this.phase !== PHASE.IDLE) this.cancel();
        this.id = this.newId(); this.action = actionId; this.payload = payload; this.mine = true; this.alignedMe = this.alignedThem = false;
        const w = toWire(actionId, payload);
        this.send({ t: 'vote', id: this.id, kind: w.kind, payload: w.payload });
        this._to(PHASE.REQUESTED);
        return true;
    }
    accept() {
        if (this.phase !== PHASE.INCOMING) return false;
        this.send({ t: 'vote-ok', id: this.id });
        this.initiator = false;
        this._to(PHASE.ALIGN);
        return true;
    }
    decline() {
        if (this.phase !== PHASE.INCOMING) return false;
        this.send({ t: 'vote-no', id: this.id });
        this._close(this.id);
        return true;
    }
    /** Cancel from any phase; tells the partner. */
    cancel(reason = 'cancel') {
        if (this.phase === PHASE.IDLE) return false;
        const id = this.id;
        if (this.phase === PHASE.REQUESTED || this.phase === PHASE.INCOMING) this.send({ t: 'vote-no', id });
        else this.send({ t: 'act', id, ph: 'cancel' });
        this._close(id);
        this.on.toast && this.on.toast(reason);
        return true;
    }
    /** Local alignment (walk to approach point) finished. */
    aligned() {
        if (this.phase !== PHASE.ALIGN || this.alignedMe) return false;
        this.alignedMe = true;
        this.send({ t: 'act', id: this.id, ph: 'align' });
        this._maybeExec();
        return true;
    }
    _maybeExec() {
        if (this.phase === PHASE.ALIGN && this.alignedMe && this.alignedThem) {
            this._to(PHASE.EXECUTE);
            this.on.run && this.on.run(this.action, this.payload || {}, this.initiator);
        }
    }
    /** Local animation finished. */
    finished() {
        if (this.phase !== PHASE.EXECUTE) return false;
        this.send({ t: 'act', id: this.id, ph: 'done' });
        this.done.add(this.id);
        this._to(PHASE.COMPLETE);
        return true;
    }
    /** Connection dropped: abandon whatever is going on without sending. */
    disconnect() { if (this.phase !== PHASE.IDLE) this._close(this.id); }
    /** Timeouts. Call every frame or every second. */
    tick() {
        if (this.phase === PHASE.IDLE) return;
        if (this.phase !== PHASE.COMPLETE && !this.online()) { this.disconnect(); return; }
        if (this.now() - this.since > TIMEOUT[this.phase]) {
            if (this.phase === PHASE.COMPLETE) this._close(this.id);
            else this.cancel('timeout');
        }
    }
    /** Handle a partner message. Invalid, duplicate or stale ones are ignored. Returns true if it changed state. */
    onRemote(d) {
        if (!validMessage(d) || this.done.has(d.id)) return false;
        if (d.t === 'vote') {
            const action = fromWire(d.kind, d.payload || {});
            if (!action || !ACTIONS[action].shared) return false;
            if (this.id === d.id) return false; // duplicate
            if (this.phase === PHASE.REQUESTED && this.action === action) { // both asked at once: agreement
                // both sides settle on the lower id; its owner initiates so exactly one side drives the animation
                this.initiator = this.id < d.id;
                this.send({ t: 'vote-ok', id: d.id });
                this.done.add(this.initiator ? d.id : this.id);
                if (!this.initiator) this.id = d.id;
                this._to(PHASE.ALIGN);
                return true;
            }
            if (this.phase === PHASE.ALIGN || this.phase === PHASE.EXECUTE) return false; // busy: their request will time out
            if (this.phase === PHASE.REQUESTED) this.send({ t: 'vote-no', id: this.id }), this.done.add(this.id);
            this.id = d.id; this.action = action; this.payload = d.payload || {}; this.mine = false; this.alignedMe = this.alignedThem = false;
            this._to(PHASE.INCOMING);
            return true;
        }
        if (d.id !== this.id) return false; // about something else (stale or out of order)
        if (d.t === 'vote-ok') {
            if (this.phase !== PHASE.REQUESTED) return false;
            this.initiator = true;
            this._to(PHASE.ALIGN);
            return true;
        }
        if (d.t === 'vote-no') {
            if (this.phase === PHASE.IDLE) return false;
            this._close(d.id);
            this.on.toast && this.on.toast('declined');
            return true;
        }
        // act
        if (d.ph === 'cancel') { this._close(d.id); this.on.toast && this.on.toast('cancelled'); return true; }
        if (d.ph === 'align') {
            // may arrive before our own vote-ok was processed: remember it
            if (this.alignedThem || (this.phase !== PHASE.ALIGN && this.phase !== PHASE.REQUESTED)) return false;
            this.alignedThem = true; this._maybeExec(); return true;
        }
        if (d.ph === 'exec') return false; // reserved
        if (d.ph === 'done') {
            if (this.phase !== PHASE.EXECUTE) return false;
            this.done.add(d.id); this._to(PHASE.COMPLETE); return true;
        }
        return false;
    }
}

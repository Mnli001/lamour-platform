// Le Cœur dinner as an explicit, host-authoritative state machine. Pure logic: no THREE, no DOM.
// It drives the waiter, props and camera through emit(type, data) events; 3d.html's Dine plays them.
// Consent stays with SharedAction ('dine'); this module starts when SharedAction runs the action.

import { mpShape } from './interaction.js';
import { CAM } from '../core/camera.js';

/** Menu item ids per category, the same ids as MENU in 3d.html (labels, prices and art stay there). need = required. */
export const MENU_IDS = Object.freeze({
    starter: { need: false, items: ['s1', 's2', 's3'] },
    main: { need: true, items: ['m1', 'm2', 'm3', 'm4', 'm5'] },
    dessert: { need: false, items: ['d1', 'd2', 'd3', 'd4'] },
    drink: { need: true, items: ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'] },
});
export const MENU_ORDER = ['starter', 'main', 'dessert', 'drink'];
/** Menu book pages: one per category, then the order summary (as Book in 3d.html). */
export const MENU_PAGES = [...MENU_ORDER, 'summary'];

export const STEP = Object.freeze({
    IDLE: 'IDLE', APPROACH: 'APPROACH', CONSENT: 'CONSENT', // local only, before the session exists
    SEATED: 'SEATED', WAITER_APPROACH: 'WAITER_APPROACH', MENUS_DELIVERED: 'MENUS_DELIVERED', ORDERING: 'ORDERING',
    ORDERS_RECORDED: 'ORDERS_RECORDED', DRINKS_POURED: 'DRINKS_POURED', FOOD_PREPARING: 'FOOD_PREPARING', CART_DELIVERY: 'CART_DELIVERY',
    DINING: 'DINING', CLINK: 'CLINK', LEAVING: 'LEAVING',
});
/** Shared steps in order. The wire carries the index. */
export const SHARED_STEPS = ['SEATED', 'WAITER_APPROACH', 'MENUS_DELIVERED', 'ORDERING', 'ORDERS_RECORDED', 'DRINKS_POURED', 'FOOD_PREPARING', 'CART_DELIVERY', 'DINING', 'CLINK', 'LEAVING'];
/** Seconds per step on the host clock (from the 3d.html timeline). ORDERING and DINING wait for players and use a cap. */
export const DURATION = { SEATED: 3, WAITER_APPROACH: 5.2, MENUS_DELIVERED: 5.4, ORDERING: 300, ORDERS_RECORDED: 4.9, DRINKS_POURED: 27.6, FOOD_PREPARING: 20, CART_DELIVERY: 22, DINING: 1200, CLINK: 4, LEAVING: 1.5 };
/** Animation cue emitted on entering each step. */
export const STEP_ANIM = { SEATED: 'sit_opposite', WAITER_APPROACH: 'waiter_walk_to_table', MENUS_DELIVERED: 'waiter_place_menus', ORDERING: 'waiter_wait',
    ORDERS_RECORDED: 'waiter_write_order', DRINKS_POURED: 'waiter_pour', FOOD_PREPARING: 'waiter_to_kitchen', CART_DELIVERY: 'waiter_cart_serve', DINING: 'dine_idle', CLINK: 'clink_glasses', LEAVING: 'stand_up' };
const HEARTBEAT = 5000, GUEST_SILENCE = 20000, GRACE = 30000;
/** Solo: the AI companion reads its own menu and decides this long after ORDERING starts (as Dine.partnerDecides in 3d.html). */
export const COMPANION_DECIDES_MS = 7000;
/** Cosmetic dining gestures, mirrored to the partner (no state change). */
export const DINE_GESTURES = Object.freeze(['eat', 'drink']);
const ID_RE = /^[a-z0-9]{1,16}$/;
const ROLES = ['him', 'her'];

/** Keep only whitelisted ids; null unless main and drink are present. @returns {Record<string,string>|null} */
export function cleanOrder(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    const out = {};
    for (const k of MENU_ORDER) if (MENU_IDS[k].items.includes(o[k])) out[k] = o[k];
    return out.main && out.drink ? out : null;
}

/**
 * Restaurant messages. Same generic rules as mpValid (object, t ≤ 16 chars, ≤ 20 kB, mpShape), then per type:
 * rs {id, st:int, seq:int, c:{him,her}:bool, o?:{him?,her?}} host snapshot · ro {id, o} order · rc {id, n:int} clink · rx {id} leave · rq {id} resync
 * · rd {id, a:'eat'|'drink'} a gesture the partner shows.
 */
export function validRestaurantMessage(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d) || typeof d.t !== 'string' || d.t.length > 16) return false;
    let json; try { json = JSON.stringify(d); } catch (e) { return false; }
    if (!json || json.length > 20000 || !mpShape(d, 0) || !ID_RE.test(String(d.id))) return false;
    const int = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
    switch (d.t) {
        case 'rs': return int(d.st, SHARED_STEPS.length - 1) && int(d.seq, 1e6) && !!d.c && typeof d.c === 'object'
            && (d.o == null || (typeof d.o === 'object' && Object.keys(d.o).every(r => ROLES.includes(r))));
        case 'ro': return cleanOrder(d.o) !== null;
        case 'rc': return int(d.n, 1000);
        case 'rx': case 'rq': return true;
        case 'rd': return DINE_GESTURES.includes(d.a);
        default: return false;
    }
}

/**
 * @typedef {{send:(m:object)=>void, emit?:(type:string,data:object)=>void, now?:()=>number, online?:()=>boolean,
 *   role:'him'|'her', shared?:{request:(id:string)=>any}, rand?:()=>number}} RestaurantOptions
 * Events: step {step,prev} · camera {state} or {recover:true} · anim {name,step} · order {role,order} · confirmed {role}
 *   · page {page,name} · pick {cat,id} · toast {reason} · partner {online} · dine {role,a}
 */
export class Restaurant {
    /** @param {RestaurantOptions} o */
    constructor(o) {
        this.send = o.send; this.emitFn = o.emit || (() => {}); this.now = o.now || (() => Date.now());
        this.online = o.online || (() => true); this.role = o.role === 'her' ? 'her' : 'him'; this.shared = o.shared || null;
        this.rand = o.rand || Math.random;
        this.closed = new Set(); // finished session ids: later messages about them are no-ops
        this._clear();
    }
    get partnerRole() { return this.role === 'him' ? 'her' : 'him'; }
    get active() { return SHARED_STEPS.includes(this.step); }
    _clear() {
        this.step = STEP.IDLE; this.id = null; this.host = false; this.solo = false; this.seq = 0; this.since = this.now();
        this.orders = { him: null, her: null }; this.pick = {}; this.page = 0; this.clinks = 0;
        this.peerOnline = false; this.lastHeard = this.now(); this.lastBeat = 0; this.lostAt = 0; this.cinematic = 0;
    }
    _emit(t, d) { try { this.emitFn(t, d); } catch (e) { /* a broken view must not break the machine */ } }
    _tx(m) { if (!this.solo) this.send({ ...m, id: this.id }); }

    // ----- before the session: approach and consent -----
    /** Player walks to the table. */
    approach() { if (this.step !== STEP.IDLE) return false; this._set(STEP.APPROACH); return true; }
    /** At the table: ask through SharedAction ('dine'). With no partner it runs at once. */
    requestSeat() {
        if (this.step !== STEP.APPROACH) return false;
        this._set(STEP.CONSENT);
        if (this.shared) this.shared.request('dine');
        return true;
    }
    /** Forward SharedAction on.phase here: back to IDLE without a run means declined, cancelled or timed out. */
    consentPhase(phase) { if (phase === 'IDLE' && this.step === STEP.CONSENT) { this._set(STEP.IDLE); this._emit('toast', { reason: 'declined' }); } }

    /**
     * Start the session; call from SharedAction on.run('dine'). Host = the room host (Dine.auth() in 3d.html) or solo.
     * @param {{id:string, host:boolean, solo?:boolean}} o
     */
    begin(o) {
        if (!o || !ID_RE.test(String(o.id)) || this.closed.has(o.id)) return false;
        if (this.active && this.id === o.id) return false; // duplicate run
        if (this.active) this._end('replaced', false);
        this._clear();
        this.id = o.id; this.solo = !!o.solo; this.host = this.solo || !!o.host; this.peerOnline = !this.solo;
        this._enter(0);
        if (this.host) this._snapshot();
        return true;
    }

    // ----- per-player menu: private until confirmed -----
    turnPage(d) {
        if (![STEP.MENUS_DELIVERED, STEP.ORDERING].includes(this.step)) return false;
        const p = Math.max(0, Math.min(MENU_PAGES.length - 1, this.page + Math.sign(d)));
        if (p === this.page) return false;
        this.page = p; this._emit('page', { page: p, name: MENU_PAGES[p] }); return true;
    }
    /** Select an item (id null clears an optional category). Never sent. */
    select(cat, id) {
        if (this.step !== STEP.ORDERING || this.orders[this.role] || !MENU_IDS[cat]) return false;
        if (id == null) { if (MENU_IDS[cat].need) return false; delete this.pick[cat]; }
        else if (!MENU_IDS[cat].items.includes(id)) return false;
        else this.pick[cat] = id;
        this._emit('pick', { cat, id }); return true;
    }
    /** Confirm my order. The only moment a selection leaves this machine. */
    confirm() {
        if (this.step !== STEP.ORDERING || this.orders[this.role]) return false;
        const o = cleanOrder(this.pick); if (!o) return false;
        this._record(this.role, o);
        if (this.solo) this._companionOrders();       // the companion never keeps the waiter waiting
        if (!this.host) this._tx({ t: 'ro', o });
        else { this._snapshot(); this._maybeTake(); }
        return true;
    }
    _record(r, o) { this.orders[r] = o; this._emit('confirmed', { role: r }); }
    /** Solo: the AI companion picks a main and a drink (dessert 60 %), like 3d.html. Only in solo, only once. */
    _companionOrders() {
        const r = this.partnerRole;
        if (!this.solo || this.orders[r] || this.step !== STEP.ORDERING) return false;
        const one = k => MENU_IDS[k].items[Math.floor(this.rand() * MENU_IDS[k].items.length) % MENU_IDS[k].items.length];
        const o = { main: one('main'), drink: one('drink') }; if (this.rand() < 0.6) o.dessert = one('dessert');
        this._record(r, cleanOrder(o)); this._emit('companion', { order: this.orders[r] });
        return true;
    }
    /** Eat or drink: a gesture both screens show. Only at the table once the food is served. */
    gesture(a) {
        if (!DINE_GESTURES.includes(a) || ![STEP.DINING, STEP.CLINK].includes(this.step)) return false;
        this._emit('dine', { role: this.role, a }); this._tx({ t: 'rd', a });
        return true;
    }

    // ----- dining -----
    clink() {
        if (this.step !== STEP.DINING) return false;
        if (this.host) { this.clinks++; this._enter(SHARED_STEPS.indexOf('CLINK')); this._snapshot(); }
        else this._tx({ t: 'rc', n: this.clinks + 1 });
        return true;
    }
    /** Leave or cancel at any step; tells the partner. */
    leave(reason = 'leave') {
        if (this.step === STEP.IDLE) return false;
        if (!this.active) { this._set(STEP.IDLE); return true; }
        if (this.host && this.step !== STEP.LEAVING) { this._enter(SHARED_STEPS.indexOf('LEAVING')); this._snapshot(); return true; }
        this._end(reason, true); return true;
    }

    // ----- connection -----
    /** Link dropped. Host carries on serving one; guest freezes and waits GRACE ms for a resync, then leaves. */
    disconnect() {
        if (!this.active || this.solo) return;
        if (this.peerOnline) { this.peerOnline = false; this._emit('partner', { online: false }); }
        if (this.host) this._maybeTake();
        else if (!this.lostAt) this.lostAt = this.now();
    }
    /** Link back. The guest asks the host for a snapshot; the host pushes one. */
    reconnect() {
        if (!this.active || this.solo) return;
        if (this.host) this._snapshot(); else this._tx({ t: 'rq' });
    }

    /** Timers. Call every frame or every second. */
    tick() {
        const now = this.now();
        if (this.cinematic && now >= this.cinematic) { this.cinematic = 0; if (this.active) this._emit('camera', { state: CAM.FIRST_PERSON_SEATED }); }
        if (!this.active) return;
        if (!this.solo && !this.online()) this.disconnect();
        if (this.host) {
            const st = this.step;
            if (this.solo && st === STEP.ORDERING && now - this.since >= COMPANION_DECIDES_MS) this._companionOrders();
            if (now - this.since > DURATION[st] * 1000) {
                if (st === STEP.ORDERING || st === STEP.DINING) { this._emit('toast', { reason: 'timeout' }); this.leave('timeout'); }
                else if (st === STEP.LEAVING) this._end('leave', true);
                else if (st === STEP.CLINK) this._enter(SHARED_STEPS.indexOf('DINING'));
                else this._enter(SHARED_STEPS.indexOf(st) + 1);
                if (this.active) this._snapshot();
            } else if (!this.solo && now - this.lastBeat >= HEARTBEAT) this._snapshot();
        } else {
            if (!this.lostAt && now - this.lastHeard > GUEST_SILENCE) this.lostAt = now;
            if (this.lostAt && now - this.lostAt > GRACE) { this._emit('toast', { reason: 'lost' }); this._end('lost', false); return; }
            if (this.step === STEP.ORDERING && this.orders[this.role] && now - this.lastBeat >= HEARTBEAT) { this.lastBeat = now; this._tx({ t: 'ro', o: this.orders[this.role] }); } // resend until acked
        }
    }

    /** Partner message. Invalid, duplicate and stale ones are ignored. Never throws. */
    onRemote(d) {
        if (!validRestaurantMessage(d) || this.closed.has(d.id)) return false;
        if (this.host) {
            if (!this.active || d.id !== this.id) { if (d.t !== 'rx' && d.t !== 'rs') this.send({ t: 'rx', id: d.id }); return false; } // unknown session: tell them to stand up
            this.lastHeard = this.now();
            if (!this.peerOnline) { this.peerOnline = true; this._emit('partner', { online: true }); }
            if (d.t === 'rq') { this._snapshot(); return true; }
            if (d.t === 'rd') return this._partnerGesture(d.a);
            if (d.t === 'rx') { this._end('partner_left', false); this._emit('toast', { reason: 'partner_left' }); return true; }
            if (d.t === 'ro') {
                const r = this.partnerRole;
                if (this.step !== STEP.ORDERING || this.orders[r]) { this._snapshot(); return false; } // duplicate: re-ack
                this._record(r, cleanOrder(d.o)); this._snapshot(); this._maybeTake(); return true;
            }
            if (d.t === 'rc') {
                if (this.step !== STEP.DINING || d.n !== this.clinks + 1) return false;
                this.clinks++; this._enter(SHARED_STEPS.indexOf('CLINK')); this._snapshot(); return true;
            }
            return false;
        }
        // guest
        if (d.t === 'rx') { if (d.id !== this.id) return false; this._end('partner_left', false); this._emit('toast', { reason: 'partner_left' }); return true; }
        if (d.t === 'rd') return d.id === this.id && this._partnerGesture(d.a);
        if (d.t !== 'rs') return false;
        if (d.id !== this.id) { // a new session from the host (or the first snapshot before our own run)
            if (SHARED_STEPS[d.st] === 'LEAVING') return false;
            if (this.active) this._end('replaced', false);
            this._clear(); this.id = d.id; this.peerOnline = true; this.seq = -1;
        }
        this.lastHeard = this.now(); this.lostAt = 0;
        if (!this.peerOnline) { this.peerOnline = true; this._emit('partner', { online: true }); }
        if (d.o) for (const r of ROLES) { const o = cleanOrder(d.o[r]); if (o && !this.orders[r]) this._record(r, o); }
        if (d.c && d.c[this.role] === false && this.orders[this.role] && this.step === STEP.ORDERING) this._tx({ t: 'ro', o: this.orders[this.role] });
        if (d.seq <= this.seq) return false; // heartbeat or stale
        this.seq = d.seq;
        if (SHARED_STEPS[d.st] === 'LEAVING') { this._end('leave', false); return true; }
        if (SHARED_STEPS[d.st] === 'CLINK') this.clinks++;
        if (SHARED_STEPS[d.st] !== this.step) this._enter(d.st);
        return true;
    }

    _partnerGesture(a) {
        if (![STEP.DINING, STEP.CLINK].includes(this.step)) return false;
        this._emit('dine', { role: this.partnerRole, a }); return true;
    }

    // ----- internals -----
    _set(step) { const prev = this.step; this.step = step; this.since = this.now(); this._emit('step', { step, prev }); }
    _enter(i) {
        const step = SHARED_STEPS[i]; this._set(step);
        if (this.host) this.seq++;
        this._emit('anim', { name: STEP_ANIM[step], step });
        if (step === 'SEATED' || step === 'CLINK') { this._emit('camera', { state: CAM.CINEMATIC_PAIR }); this.cinematic = this.now() + (step === 'SEATED' ? 2500 : 3500); }
        if (step === 'WAITER_APPROACH') this._emit('camera', { state: CAM.FIRST_PERSON_SEATED });
        if (step === 'MENUS_DELIVERED') this.page = 0;
        if (step === 'ORDERS_RECORDED') for (const r of ROLES) if (this.orders[r]) this._emit('order', { role: r, order: this.orders[r] });
        if (step === 'LEAVING') this._emit('camera', { recover: true });
    }
    _snapshot() {
        if (this.solo || !this.active) return;
        this.lastBeat = this.now();
        const i = SHARED_STEPS.indexOf(this.step), m = { t: 'rs', st: i, seq: this.seq, c: { him: !!this.orders.him, her: !!this.orders.her } };
        if (i >= SHARED_STEPS.indexOf('ORDERS_RECORDED')) m.o = Object.fromEntries(ROLES.filter(r => this.orders[r]).map(r => [r, this.orders[r]])); // confirmed orders only, and only once recorded
        this._tx(m);
    }
    /** Host: everyone who is here has ordered → the waiter records. Solo or partner offline: the waiter serves one. */
    _maybeTake() {
        if (!this.host || this.step !== STEP.ORDERING || !this.orders[this.role]) return;
        if (this.solo || !this.peerOnline || this.orders[this.partnerRole]) { this._enter(SHARED_STEPS.indexOf('ORDERS_RECORDED')); this._snapshot(); }
    }
    _end(reason, tell) {
        const id = this.id;
        if (tell && id) this._tx({ t: 'rx' });
        if (id) this.closed.add(id);
        if (this.active) this._emit('camera', { recover: true });
        this._clear(); this._emit('step', { step: STEP.IDLE, prev: null, reason });
    }
}

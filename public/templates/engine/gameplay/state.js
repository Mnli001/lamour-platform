// Player gameplay state: one state at a time, explicit transitions, timeouts. Replaces scattered booleans.

export const PS = Object.freeze({
    IDLE: 'IDLE', WALKING: 'WALKING', RUNNING: 'RUNNING', APPROACHING: 'APPROACHING', SITTING: 'SITTING',
    INSPECTING: 'INSPECTING', INTERACTING: 'INTERACTING', DANCING: 'DANCING', IN_COUPLE_ACTION: 'IN_COUPLE_ACTION',
    HOLDING_HANDS: 'HOLDING_HANDS', DRAWING: 'DRAWING', PHOTOGRAPHING: 'PHOTOGRAPHING'
});
const LOCO = [PS.IDLE, PS.WALKING, PS.RUNNING];
const FREE = [...LOCO, PS.HOLDING_HANDS];
/** from -> allowed targets. Locomotion states move among themselves freely. */
export const PLAYER_TRANSITIONS = Object.freeze({
    [PS.IDLE]: [PS.WALKING, PS.RUNNING, PS.APPROACHING, PS.INSPECTING, PS.INTERACTING, PS.IN_COUPLE_ACTION, PS.HOLDING_HANDS, PS.PHOTOGRAPHING, PS.DRAWING, PS.DANCING, PS.SITTING],
    [PS.WALKING]: [PS.IDLE, PS.RUNNING, PS.APPROACHING, PS.INSPECTING, PS.INTERACTING, PS.IN_COUPLE_ACTION, PS.HOLDING_HANDS],
    [PS.RUNNING]: [PS.IDLE, PS.WALKING, PS.APPROACHING, PS.IN_COUPLE_ACTION],
    [PS.HOLDING_HANDS]: [PS.IDLE, PS.APPROACHING, PS.IN_COUPLE_ACTION],
    [PS.APPROACHING]: [...FREE, PS.SITTING, PS.INSPECTING, PS.INTERACTING, PS.IN_COUPLE_ACTION, PS.DANCING, PS.DRAWING, PS.PHOTOGRAPHING],
    [PS.SITTING]: [PS.IDLE, PS.INSPECTING, PS.IN_COUPLE_ACTION, PS.PHOTOGRAPHING, PS.DRAWING],
    [PS.INSPECTING]: [PS.IDLE, PS.SITTING],
    [PS.INTERACTING]: [PS.IDLE, PS.SITTING],
    [PS.DANCING]: [PS.IDLE],
    [PS.IN_COUPLE_ACTION]: [PS.IDLE, PS.SITTING, PS.HOLDING_HANDS],
    [PS.DRAWING]: [PS.IDLE, PS.SITTING],
    [PS.PHOTOGRAPHING]: [PS.IDLE, PS.SITTING],
});
/** States that end on their own if nothing completes them (s). */
// APPROACHING times out after 8 s *without progress* (update() is told the speed): a long walk across rooms
// (the guided tour, a partner coming from another room) is never cut short, a stuck one still ends.
const TIMEOUT = { [PS.APPROACHING]: 8, [PS.IN_COUPLE_ACTION]: 30, [PS.INTERACTING]: 60 };

export class PlayerState {
    constructor() { this.state = PS.IDLE; this.prev = null; this.timeIn = 0; this.ctx = null; this.listeners = []; }
    can(to) { return to === this.state || (PLAYER_TRANSITIONS[this.state] || []).includes(to); }
    /** @returns {boolean} false and no change when the table forbids it */
    set(to, ctx = null) {
        if (!PS[to]) throw new Error(`unknown player state ${to}`);
        if (to === this.state) { this.ctx = ctx ?? this.ctx; return true; }
        if (!this.can(to)) return false;
        this.prev = this.state; this.state = to; this.timeIn = 0; this.ctx = ctx;
        for (const f of this.listeners) f(to, this.prev, ctx);
        return true;
    }
    /** Cancel whatever is happening: seated stays seated, everything else returns to IDLE. */
    recover(seated = false) {
        const to = seated ? PS.SITTING : PS.IDLE;
        if (this.state === to) return;
        this.prev = this.state; this.state = to; this.timeIn = 0; this.ctx = null;
        for (const f of this.listeners) f(to, this.prev, null);
    }
    get locomotion() { return LOCO.includes(this.state); }
    get canMove() { return FREE.includes(this.state); }
    /** Locomotion follows speed; other states only time out. */
    update(dt, speed = 0, running = false) {
        this.timeIn += dt;
        if (this.state === PS.APPROACHING && speed > 0.25) this.timeIn = 0;   // still walking there
        if (TIMEOUT[this.state] && this.timeIn > TIMEOUT[this.state]) return this.recover(), 'timeout';
        if (this.locomotion) this.set(speed < 0.15 ? PS.IDLE : running && speed > 2.2 ? PS.RUNNING : PS.WALKING);
        return null;
    }
    on(f) { this.listeners.push(f); return () => { this.listeners = this.listeners.filter(g => g !== f); }; }
}

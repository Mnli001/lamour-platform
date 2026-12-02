// Steering for the second character: solo companion (AI) and hand-holding partner.
// Arrive-steering with smooth turning, collision through the same capsule mover as the player. Never teleports.
import { moveCapsule } from '../core/collision.js';
import { PathFollower } from '../core/nav.js';

const TAU = Math.PI * 2;
export const wrapAngle = a => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;

/** Hand-holding side offset: partner walks this far to the player's side (m). */
export const HOLD_SIDE = 0.55;

export class Companion {
    /** @param {{ walk?:number, run?:number, radius?:number, height?:number, follow?:number, turnRate?:number }} [o] */
    constructor(o = {}) {
        this.pos = { x: 0, y: 0, z: 0 }; this.vel = { x: 0, y: 0, z: 0 }; this.yaw = 0;
        this.walk = o.walk || 1.6; this.run = o.run || 3.4;
        this.radius = o.radius || 0.26; this.height = o.height || 1.6;
        this.follow = o.follow || 1.1;            // comfortable following distance
        this.turnRate = o.turnRate || 6;           // rad/s cap
        this.mode = 'follow';                      // 'follow' | 'hold' | 'goto' | 'still'
        this.goal = null;                          // { x, z, facing?, onArrive? }
        this.grounded = true;
        this.side = -1;                            // hold: -1 = player's right, +1 = left
        this.nav = o.nav || null;                  // NavGrid: route around furniture and through doors
        this.follower = this.nav ? new PathFollower(this.nav) : null;
        this.lostT = 0;                            // seconds with no route while far away
        this.onCatchUp = o.onCatchUp || null;      // last-resort reposition (called, not silent)
    }
    /** Route to `t` through the nav grid when the straight line is blocked. Returns the point to steer at. */
    _route(t, dt) {
        if (!this.nav) return t;
        const from = { x: this.pos.x, y: this.pos.y, z: this.pos.z }, to = { x: t.x, y: this.pos.y, z: t.z };
        if (this.nav.clear(from, to)) { this.follower.clear(); return t; }
        const g = this.follower.goal;
        if (!g || Math.hypot(g.x - to.x, g.z - to.z) > 0.6) this.follower.setGoal(from, to);
        const w = this.follower.next(from, dt);
        return w ? { x: w.x, z: w.z, slack: 0.05, via: true } : t;
    }
    get speed() { return Math.hypot(this.vel.x, this.vel.z); }
    goTo(x, z, facing, onArrive) { this.mode = 'goto'; this.goal = { x, z, facing, onArrive }; }
    stop() { this.mode = 'still'; this.goal = null; }

    /** Desired position this frame from the leader (player). */
    _target(leader) {
        const s = Math.sin(leader.yaw), c = Math.cos(leader.yaw);
        if (this.mode === 'hold') {          // beside the leader, half a step behind the shoulder line
            const rx = -c * this.side, rz = s * this.side;     // leader's right when side = -1 ... see wrap below
            return { x: leader.pos.x - rx * HOLD_SIDE - s * 0.05, z: leader.pos.z - rz * HOLD_SIDE - c * 0.05, slack: 0.05 };
        }
        if (this.mode === 'goto' && this.goal) return { x: this.goal.x, z: this.goal.z, slack: 0.08 };
        if (this.mode === 'follow') {        // stay behind-beside, only move when too far
            const dx = this.pos.x - leader.pos.x, dz = this.pos.z - leader.pos.z, d = Math.hypot(dx, dz) || 1;
            return { x: leader.pos.x + dx / d * this.follow, z: leader.pos.z + dz / d * this.follow, slack: 0.35 };
        }
        return null;
    }

    /** @param {number} dt @param {{pos:{x,z}, yaw:number, speed?:number}} leader @param {import('../core/collision.js').CollisionWorld} [world] */
    update(dt, leader, world) {
        let tgt = this._target(leader);
        if (tgt && this.mode !== 'hold') tgt = { ...tgt, ...this._route(tgt, dt) };
        // stuck far away with no route for 6 s: ask the game to reposition (it fades, never a silent jump)
        const far = Math.hypot(leader.pos.x - this.pos.x, leader.pos.z - this.pos.z) > 6;
        this.lostT = far && this.follower?.failed ? this.lostT + dt : 0;
        // first try again from scratch (fresh nav cache, new route); only after 12 s does the game get asked to reposition
        if (this.lostT > 4 && this.lostT - dt <= 4 && this.follower) { this.nav.invalidate(); this.follower.goal = null; this.follower.failed = false; }
        if (this.lostT > 12 && this.onCatchUp && this.onCatchUp(this)) this.lostT = 0;
        let tx = 0, tz = 0, faceYaw = null;
        if (tgt) {
            const dx = tgt.x - this.pos.x, dz = tgt.z - this.pos.z, d = Math.hypot(dx, dz);
            if (d > tgt.slack) {
                // arrive: slow down inside 1 m; in hold mode match the leader's speed plus a correction
                const v = tgt.via ? this.walk : this.mode === 'hold' ? Math.min(this.run, (leader.speed || 0) + d * 4)
                    : (d > 4 ? this.run : this.walk) * Math.min(1, d / 1.0);
                tx = dx / d * v; tz = dz / d * v;
            } else if (!tgt.via && this.mode === 'goto' && this.goal) {
                const g = this.goal; this.goal = null; this.mode = 'still';
                if (g.facing != null) faceYaw = g.facing;
                g.onArrive?.();
            }
        }
        const k = 1 - Math.exp(-(tx || tz ? 8 : 12) * dt);
        this.vel.x += (tx - this.vel.x) * k; this.vel.z += (tz - this.vel.z) * k;
        if (this.speed > 0.2) faceYaw = Math.atan2(this.vel.x, this.vel.z);
        else if (this.mode === 'hold') faceYaw = leader.yaw;
        else if (this.mode !== 'goto' && faceYaw == null) faceYaw = Math.atan2(leader.pos.x - this.pos.x, leader.pos.z - this.pos.z); // turn toward the player
        if (faceYaw != null) {
            const dy = wrapAngle(faceYaw - this.yaw), m = this.turnRate * dt;
            this.yaw = wrapAngle(this.yaw + Math.max(-m, Math.min(m, dy)));
        }
        if (world) {
            const r = moveCapsule(world, this.pos, this.vel, dt, { radius: this.radius, height: this.height, stepHeight: 0.3, grounded: this.grounded });
            this.grounded = r.grounded;
        } else { this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; }
    }
}

/** World position of the hand contact between two people side by side (midpoint between their near hands). */
export function holdContact(a, b, handY = 0.85) {
    return { x: (a.pos.x + b.pos.x) / 2, y: handY, z: (a.pos.z + b.pos.z) / 2 };
}

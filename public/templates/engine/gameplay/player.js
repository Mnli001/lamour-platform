// Local first-person player: acceleration, deceleration, run, look, locks, collision.
import { moveCapsule } from '../core/collision.js';
import { eyeHeight, seatedEyeHeight, clamp, PITCH_LIMIT } from '../core/camera.js';

export class Player {
    /** @param {{avatar?:{height?:number,eyeAnchor?:{y:number}}, walk?:number, run?:number, accel?:number, decel?:number, radius?:number, stepHeight?:number}} [o] */
    constructor(o = {}) {
        this.avatar = o.avatar || { height: 1.7 };
        this.pos = { x: 0, y: 0, z: 0 };
        this.vel = { x: 0, y: 0, z: 0 };
        this.yaw = 0; this.pitch = 0;
        this.walk = o.walk || 1.7; this.runSpeed = o.run || 3.6;
        this.accel = o.accel || 10; this.decel = o.decel || 14;
        this.radius = o.radius || 0.28; this.stepHeight = o.stepHeight != null ? o.stepHeight : 0.3;   // real stairs are <= 18 cm; bigger drops are asset errors (ER-9)
        this.grounded = true;
        this.locks = new Set();                // 'seated' | 'interaction' | anything else that freezes walking
        this.seat = null;                      // { position, facing, y }
        this.auto = null;                      // smooth approach: { x, z, facing?, onArrive?, onCancel? }
    }
    get height() { return this.avatar.height || 1.7; }
    get speed() { return Math.hypot(this.vel.x, this.vel.z); }
    lock(reason) { this.locks.add(reason); this.vel.x = this.vel.z = 0; }
    unlock(reason) { this.locks.delete(reason); }
    get locked() { return this.locks.size > 0; }

    /** Walk on its own to (x, z), then turn to `facing`. Any movement input cancels it. */
    approach(x, z, facing, onArrive, onCancel, fast = false) { this.auto = { x, z, facing, onArrive, onCancel, fast }; }
    cancelApproach() { const a = this.auto; this.auto = null; a?.onCancel?.(); }

    /** Sit on a seat {position:{x,y,z}, facing:radians}. Feet go to the seat; walking is locked. */
    sit(seat) {
        this.seat = seat;
        this.pos.x = seat.position.x; this.pos.z = seat.position.z; this.pos.y = seat.floorY || 0;
        this.yaw = seat.facing || 0; this.pitch = 0;
        this.lock('seated');
    }
    stand() {
        if (!this.seat) return;
        const s = this.seat; this.seat = null; this.unlock('seated');
        const f = s.facing || 0;            // step out in front of the seat
        this.pos.x += Math.sin(f) * 0.55; this.pos.z += Math.cos(f) * 0.55;
    }
    /** World eye position for the camera: standing or seated. */
    eye() {
        const y = this.seat ? (this.seat.floorY || 0) + seatedEyeHeight(this.avatar, this.seat.position.y - (this.seat.floorY || 0)) : this.pos.y + eyeHeight(this.avatar);
        return { x: this.pos.x, y, z: this.pos.z };
    }

    /** @param {number} dt @param {import('../core/input.js').Input} input @param {import('../core/collision.js').CollisionWorld} world */
    update(dt, input, world) {
        const look = input.consumeLook();
        this.yaw += look.dx;
        this.pitch = clamp(this.pitch + look.dy, -PITCH_LIMIT, PITCH_LIMIT);
        if (this.seat) this.yaw = clamp(this.yaw, (this.seat.facing || 0) - 1.4, (this.seat.facing || 0) + 1.4); // can turn the head, not spin
        let ax = 0, az = 0;
        if (!this.locked) {
            const a = input.axes(), s = Math.sin(this.yaw), c = Math.cos(this.yaw);
            // yaw 0 faces +z; strafe right is -x in that frame (right-handed, y up)
            ax = a.z * s - a.x * c; az = a.z * c + a.x * s;
            if ((ax || az) && this.auto) this.cancelApproach();
            else if (this.auto) {               // arrive-steering toward the approach point
                const dx = this.auto.x - this.pos.x, dz = this.auto.z - this.pos.z, d = Math.hypot(dx, dz);
                if (d < 0.06) {
                    const au = this.auto;
                    if (au.facing != null) {        // turn in place before handing over
                        const dy = Math.atan2(Math.sin(au.facing - this.yaw), Math.cos(au.facing - this.yaw));
                        this.yaw += Math.sign(dy) * Math.min(Math.abs(dy), 5 * dt);
                        if (Math.abs(dy) > 0.02) { this.vel.x = this.vel.z = 0; return; }
                    }
                    this.auto = null; this.vel.x = this.vel.z = 0; au.onArrive?.(); return;
                }
                const k = Math.min(1, d / 0.6);
                ax = dx / d * k; az = dz / d * k;
                const want = Math.atan2(dx, dz), dy = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
                if (d > 0.3) this.yaw += Math.sign(dy) * Math.min(Math.abs(dy), 4 * dt);   // look where we walk
            }
        }
        const target = (input.run || this.auto?.fast ? this.runSpeed : this.walk);
        const tx = ax * target, tz = az * target;
        const rate = (ax || az) ? this.accel : this.decel;
        const k = 1 - Math.exp(-rate * dt);
        this.vel.x += (tx - this.vel.x) * k; this.vel.z += (tz - this.vel.z) * k;
        if (Math.abs(this.vel.x) < 1e-3 && !ax) this.vel.x = 0;
        if (Math.abs(this.vel.z) < 1e-3 && !az) this.vel.z = 0;
        if (this.seat || !world) return;
        const r = moveCapsule(world, this.pos, this.vel, dt, { radius: this.radius, height: this.height, stepHeight: this.stepHeight, grounded: this.grounded });
        this.grounded = r.grounded;
    }
}

// L'AMOUR camera controller. Pure math and state; THREE is only touched in apply() and the layer helper.
// The camera is local only and is never sent over the network.

/** @typedef {{x:number,y:number,z:number}} Vec3 */
/** @typedef {{position:Vec3,target:Vec3,fov:number}} Pose */

export const CAM = Object.freeze({
    FIRST_PERSON: 'FIRST_PERSON',
    FIRST_PERSON_SEATED: 'FIRST_PERSON_SEATED',
    FIRST_PERSON_INTERACTION: 'FIRST_PERSON_INTERACTION',
    OBJECT_INSPECT: 'OBJECT_INSPECT',
    PORTRAIT_DRAWING: 'PORTRAIT_DRAWING',
    CINEMATIC_PAIR: 'CINEMATIC_PAIR',
    CINEMATIC_DANCE: 'CINEMATIC_DANCE',
    CINEMATIC_REVEAL: 'CINEMATIC_REVEAL',
    PHOTO_MODE: 'PHOTO_MODE',
    INTRO_CINEMATIC: 'INTRO_CINEMATIC',
    OUTRO_CINEMATIC: 'OUTRO_CINEMATIC',
});
const S = CAM;
const FP_FAMILY = [S.FIRST_PERSON, S.FIRST_PERSON_SEATED, S.FIRST_PERSON_INTERACTION];
const CINEMATIC = [S.CINEMATIC_PAIR, S.CINEMATIC_DANCE, S.CINEMATIC_REVEAL];

/** Allowed transitions: from -> list of targets. Anything else is refused. */
export const TRANSITIONS = Object.freeze({
    [S.INTRO_CINEMATIC]: [S.FIRST_PERSON],
    [S.FIRST_PERSON]: [S.FIRST_PERSON_SEATED, S.FIRST_PERSON_INTERACTION, S.OBJECT_INSPECT, S.PORTRAIT_DRAWING, ...CINEMATIC, S.PHOTO_MODE, S.OUTRO_CINEMATIC],
    [S.FIRST_PERSON_SEATED]: [S.FIRST_PERSON, S.FIRST_PERSON_INTERACTION, S.OBJECT_INSPECT, S.PORTRAIT_DRAWING, S.CINEMATIC_PAIR, S.CINEMATIC_REVEAL, S.PHOTO_MODE],
    [S.FIRST_PERSON_INTERACTION]: [S.FIRST_PERSON, S.FIRST_PERSON_SEATED, ...CINEMATIC, S.PHOTO_MODE],
    [S.OBJECT_INSPECT]: [S.FIRST_PERSON, S.FIRST_PERSON_SEATED],
    [S.PORTRAIT_DRAWING]: [S.FIRST_PERSON, S.FIRST_PERSON_SEATED],
    [S.CINEMATIC_PAIR]: [S.FIRST_PERSON, S.FIRST_PERSON_SEATED, S.FIRST_PERSON_INTERACTION, S.CINEMATIC_DANCE, S.PHOTO_MODE],
    [S.CINEMATIC_DANCE]: [S.FIRST_PERSON, S.CINEMATIC_PAIR],
    [S.CINEMATIC_REVEAL]: [S.FIRST_PERSON, S.FIRST_PERSON_SEATED],
    [S.PHOTO_MODE]: [S.FIRST_PERSON, S.FIRST_PERSON_SEATED, S.FIRST_PERSON_INTERACTION],
    [S.OUTRO_CINEMATIC]: [S.FIRST_PERSON],
});

/** Timed states fall back on their own so nothing can hang (seconds). */
const AUTO_EXIT = { [S.INTRO_CINEMATIC]: 8, [S.OUTRO_CINEMATIC]: 10, [S.CINEMATIC_REVEAL]: 6 };

export const NEAR = 0.05;
export const PITCH_LIMIT = 1.45;
export const FP_HIDDEN_LAYER = 1;

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const easeInOut = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const lerp = (a, b, t) => a + (b - a) * t;
const lerpV = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) });
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const add = (a, b, k = 1) => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
const len = v => Math.hypot(v.x, v.y, v.z);
const finite = v => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);

/** Eye height from an avatar: its eye anchor if present, else ~0.93 of its height. */
export function eyeHeight(avatar = {}) {
    if (avatar.eyeAnchor && Number.isFinite(avatar.eyeAnchor.y)) return avatar.eyeAnchor.y;
    return (Number.isFinite(avatar.height) ? avatar.height : 1.7) * 0.93;
}
/** Seated eye height: a seat at seatY, plus roughly the sitting torso of this avatar. */
export const seatedEyeHeight = (avatar, seatY = 0.45) => seatY + eyeHeight(avatar) * 0.48;

/** Forward vector for yaw (0 = +z) and pitch (up positive). */
export function forward(yaw, pitch) {
    const cp = Math.cos(pitch);
    return { x: Math.sin(yaw) * cp, y: Math.sin(pitch), z: Math.cos(yaw) * cp };
}

/**
 * Composed two-character shot. a and b are head positions; returns a camera pose.
 * kind: 'two-shot' | 'medium' | 'close' | 'ots' | 'profile' | 'orbit'
 * @param {string} kind @param {Vec3} a @param {Vec3} b @param {number} aspect @param {{fov?:number,t?:number}} [o]
 * @returns {Pose}
 */
export function composeShot(kind, a, b, aspect, o = {}) {
    const fov = o.fov || 45;
    const mid = lerpV(a, b, 0.5);
    let ab = sub(b, a); ab.y = 0;
    let sep = Math.hypot(ab.x, ab.z);
    if (sep < 1e-4) { ab = { x: 1, y: 0, z: 0 }; sep = 0.0001; }
    const dir = { x: ab.x / sep, y: 0, z: ab.z / sep };
    const side = { x: -dir.z, y: 0, z: dir.x }; // perpendicular to the pair line
    const hfov = 2 * Math.atan(Math.tan(fov * Math.PI / 360) * Math.max(0.3, aspect));
    // distance that fits the pair plus a margin in the horizontal frame; narrow screens push back
    const fit = m => (sep / 2 + m) / Math.tan(hfov / 2);
    const at = (d, h, s = side) => ({ position: add(add(mid, s, d), { x: 0, y: h, z: 0 }), target: add(mid, { x: 0, y: -0.08, z: 0 }), fov });
    switch (kind) {
        case 'medium': return at(fit(0.35), 0.02);
        case 'close': return at(Math.max(0.6, fit(0.12)), 0);
        case 'profile': return at(Math.max(0.9, fit(0.2)), 0);
        case 'ots': { // over a's shoulder, looking at b
            const p = add(add(a, dir, -0.55), side, 0.32);
            return { position: add(p, { x: 0, y: 0.1, z: 0 }), target: b, fov };
        }
        case 'orbit': {
            // world-fixed slow orbit: dancers turn on their own, so a pair-relative orbit would swing behind one of them
            const t = o.t || 0, d = Math.max(2.4, fit(0.6));
            return at(d, 0.45, { x: Math.cos(t), y: 0, z: Math.sin(t) });
        }
        default: return at(fit(0.7), 0.15); // 'two-shot'
    }
}

/**
 * Pull a camera in toward its target when geometry is in the way.
 * raycast(from, dir, maxDist) -> hit distance or Infinity.
 */
export function pullIn(pose, raycast, pad = 0.2) {
    if (!raycast) return pose;
    const d = sub(pose.position, pose.target), L = len(d);
    if (L < 1e-4) return pose;
    const n = { x: d.x / L, y: d.y / L, z: d.z / L };
    const hit = raycast(pose.target, n, L);
    if (!(hit < L)) return pose;
    return { ...pose, position: add(pose.target, n, Math.max(0.25, hit - pad)) };
}

/**
 * Hide the local head and hair from the local camera only. Other cameras (selfie, mirror) still see them.
 * @param {Array<{layers:any}>} meshes @param {{layers:any}} localCamera @param {Array<{layers:any}>} [otherCameras]
 */
export function hideFromLocalCamera(meshes, localCamera, otherCameras = []) {
    for (const m of meshes) m.layers.set(FP_HIDDEN_LAYER);
    localCamera.layers.disable(FP_HIDDEN_LAYER);
    for (const c of otherCameras) c.layers.enable(FP_HIDDEN_LAYER);
}

const BLEND = { default: 0.6, toFP: 0.45, seat: 0.5, snap: 0 };
const SHOT_FOR = { [S.CINEMATIC_PAIR]: 'two-shot', [S.CINEMATIC_DANCE]: 'orbit', [S.CINEMATIC_REVEAL]: 'medium', [S.PORTRAIT_DRAWING]: 'profile', [S.PHOTO_MODE]: 'medium', [S.OUTRO_CINEMATIC]: 'orbit' };

export class CameraController {
    /** @param {{fov?:number, headBob?:boolean, reducedMotion?:boolean, raycast?:Function}} [o] */
    constructor(o = {}) {
        this.state = S.FIRST_PERSON;
        this.baseFov = clamp(o.fov || 70, 40, 95);
        this.headBob = !!o.headBob;           // off by default
        this.reducedMotion = !!o.reducedMotion;
        this.raycast = o.raycast || null;
        this.yaw = 0; this.pitch = 0;
        this.shot = null;                     // { kind, t } for cinematic states
        this.focus = null;                    // inspect / interaction look target
        this.blend = { from: null, t: 1, dur: 0 };
        this.timeIn = 0;
        this.bobPhase = 0;
        this.third = 0;                       // > 0: third person at this distance (m)
        /** @type {Pose} */
        this.pose = { position: { x: 0, y: 1.6, z: 0 }, target: { x: 0, y: 1.6, z: 1 }, fov: this.baseFov };
    }
    setFov(f) { this.baseFov = clamp(f, 40, 95); }
    look(dYaw, dPitch) {
        this.yaw += dYaw;
        this.pitch = clamp(this.pitch + dPitch, -PITCH_LIMIT, PITCH_LIMIT);
    }
    can(to) { return (TRANSITIONS[this.state] || []).includes(to); }
    /**
     * Ask for a state. Returns false (and changes nothing) if the table forbids it.
     * @param {string} to @param {{shot?:string, focus?:Vec3, blend?:number, distance?:number}} [o]
     */
    request(to, o = {}) {
        if (to === this.state || !this.can(to)) return false;
        this._enter(to, o);
        return true;
    }
    _enter(to, o = {}) {
        this.blend = { from: { ...this.pose, position: { ...this.pose.position }, target: { ...this.pose.target } }, t: 0,
            dur: o.blend != null ? o.blend : FP_FAMILY.includes(to) ? (to === S.FIRST_PERSON_SEATED ? BLEND.seat : BLEND.toFP) : BLEND.default };
        this.state = to;
        this.timeIn = 0;
        this.shot = SHOT_FOR[to] ? { kind: o.shot || SHOT_FOR[to], t: 0 } : null;
        this.focus = o.focus || null;
        this.inspectDist = o.distance || 0.6;   // OBJECT_INSPECT: metres from the focus (size the object to the screen)
    }
    /** Something broke (partner left, action cancelled): go back to plain first person now. */
    interrupt() { this.recover(); }
    /** Always ends in a valid first-person state; seated if still seated. */
    recover(seated = false) {
        const to = seated ? S.FIRST_PERSON_SEATED : S.FIRST_PERSON;
        if (this.state !== to) this._enter(to);
        this.shot = null; this.focus = null;
        if (!Number.isFinite(this.yaw)) this.yaw = 0;
        this.pitch = Number.isFinite(this.pitch) ? clamp(this.pitch, -PITCH_LIMIT, PITCH_LIMIT) : 0;
    }
    get isFirstPerson() { return FP_FAMILY.includes(this.state); }
    /** you can see your own body: third person, or any composed shot */
    get showsSelf() { return !this.isFirstPerson || (this.third > 0 && !this._close && this.state !== S.FIRST_PERSON_INTERACTION); }

    /**
     * Advance and compute this frame's pose.
     * ctx.eye: local eye world position (already at standing or seated height).
     * ctx.a / ctx.b: the two characters' head positions for composed shots. ctx.speed: m/s for head bob.
     * @param {number} dt @param {{eye:Vec3, a?:Vec3, b?:Vec3, aspect?:number, speed?:number, seated?:boolean}} ctx
     * @returns {Pose}
     */
    update(dt, ctx) {
        dt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
        this.timeIn += dt;
        const auto = AUTO_EXIT[this.state];
        if (auto && this.timeIn > auto) this.recover(!!ctx.seated);
        let want = this._target(dt, ctx);
        if (!finite(want.position) || !finite(want.target)) { this.recover(!!ctx.seated); want = this._target(0, ctx); }
        const b = this.blend;
        if (b.from && b.t < 1) {
            b.t = b.dur > 0 ? Math.min(1, b.t + dt / b.dur) : 1;
            const k = easeInOut(b.t);
            want = { position: lerpV(b.from.position, want.position, k), target: lerpV(b.from.target, want.target, k), fov: lerp(b.from.fov, want.fov, k) };
        }
        this.pose = want;
        return want;
    }
    _target(dt, ctx) {
        const eye = ctx.eye || { x: 0, y: 1.6, z: 0 };
        const fpPose = () => {
            let p = { ...eye };
            if (this.headBob && !this.reducedMotion && this.state === S.FIRST_PERSON && (ctx.speed || 0) > 0.1) {
                this.bobPhase += dt * (ctx.speed || 0) * 5.5;
                p = add(p, { x: 0, y: Math.sin(this.bobPhase) * 0.012, z: 0 }); // small: about a centimetre
            }
            const f = forward(this.yaw, this.pitch);
            if (this.third > 0 && this.state !== S.FIRST_PERSON_INTERACTION) {   // third person: behind and a little above, walls pull it in
                const t = add(p, { x: 0, y: -0.15, z: 0 });
                // test the line from the head back to the camera: the look-at point may already be inside the wall in front
                // seated: the seat back is usually against a wall, so look at the couple from the front instead of from behind
                const back = this.state === S.FIRST_PERSON_SEATED ? -1 : 1;
                const q = { ...pullIn({ position: add(add(t, f, -this.third * back), { x: 0, y: 0.35 + this.third * 0.12, z: 0 }), target: t, fov: this.baseFov }, this.raycast), target: back > 0 ? add(t, f, 0.6) : t };
                // a wall right behind: the camera would sit inside your own head, so look from your eyes until there is room
                const d = len(sub(q.position, t)); this._close = d < (this._close ? 1.1 : 0.9);   // a little hysteresis so it does not flicker
                if (!this._close) return q;
            } else this._close = false;
            return { position: p, target: add(p, f), fov: this.baseFov };
        };
        switch (this.state) {
            case S.FIRST_PERSON: case S.FIRST_PERSON_SEATED: return fpPose();
            case S.FIRST_PERSON_INTERACTION:
                if (this.focus) return { position: { ...eye }, target: this.focus, fov: this.baseFov };
                return fpPose();
            case S.OBJECT_INSPECT: {
                const f = this.focus || add(eye, forward(this.yaw, this.pitch));
                // level gaze at the object's height, `inspectDist` in front of it on the side the player stands
                const h = { x: eye.x - f.x, y: 0, z: eye.z - f.z }, hl = Math.max(0.01, len(h)), d = Math.min(hl, this.inspectDist || 0.6);
                return { position: { x: f.x + h.x / hl * d, y: f.y, z: f.z + h.z / hl * d }, target: f, fov: this.baseFov * 0.8 };
            }
            case S.INTRO_CINEMATIC: { // slow pull from above down to the eye
                const k = easeInOut(clamp(this.timeIn / AUTO_EXIT[S.INTRO_CINEMATIC], 0, 1));
                const f = forward(this.yaw, 0);
                return { position: add(eye, { x: -f.x * 4 * (1 - k), y: 3 * (1 - k), z: -f.z * 4 * (1 - k) }), target: add(eye, f), fov: this.baseFov };
            }
            default: { // composed shots
                const a = ctx.a || eye, bb = ctx.b || add(eye, forward(this.yaw, 0), 1.2);
                if (this.shot) this.shot.t += dt * (this.reducedMotion ? 0 : 0.25);
                const kind = this.shot ? this.shot.kind : 'two-shot', so = { fov: this.baseFov * 0.75, t: this.shot ? this.shot.t : 0 };
                const shoot = flip => pullIn(composeShot(kind, flip ? bb : a, flip ? a : bb, ctx.aspect || 16 / 9, so), this.raycast);
                const pose = shoot(!!this._flip);
                if (kind === 'orbit' || kind === 'ots') return pose;
                // a wall beside the pair (they stand by a door) pulls the camera into their backs: shoot from the side with more room
                const alt = shoot(!this._flip), room = q => Math.hypot(q.position.x - q.target.x, q.position.z - q.target.z);
                if (room(alt) > room(pose) + 0.4) { this._flip = !this._flip; return alt; }
                return pose;
            }
        }
    }
    /** Write the pose to a THREE.PerspectiveCamera. */
    apply(camera) {
        const p = this.pose;
        camera.position.set(p.position.x, p.position.y, p.position.z);
        camera.lookAt(p.target.x, p.target.y, p.target.z);
        if (camera.near !== NEAR || Math.abs(camera.fov - p.fov) > 1e-3) { camera.near = NEAR; camera.fov = p.fov; camera.updateProjectionMatrix(); }
    }
}

export const STATES = Object.values(CAM);
export { FP_FAMILY };

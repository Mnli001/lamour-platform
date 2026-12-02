// Character animation runtime: asset loading interface, clip library (retargeted per skeleton), AnimationMixer
// state machine with crossfades and speed-matched locomotion, root-motion policy,
// two-bone IK targets and synced start for paired actions. three.js is passed in (no import by path).
// Not yet: masked upper-body overlay layer (talk, wave) - needs those clips first.
//
// Root-motion policy (engine-wide): the controller moves the character. Clips are played IN PLACE: the root
// bone's horizontal translation is removed at load; vertical bob stays. Locomotion playback rate follows the
// controller's speed (rate = speed / clip.speed) so feet do not slide. Nothing moves the character twice.
import { restFromObject3D, retargetClip, identityPairs, sanitizeBoneName } from './retarget.js';
import { ANIMATION_CLIPS } from '../contracts/character.js';

/** Clip metadata: in-place ground speed (m/s at rate 1, measured on m1), loop, layer. Missing clip = not shipped. */
export const CLIP_META = Object.freeze({
    idle: { loop: true }, walk: { loop: true, speed: 0.88 }, run: { loop: true, speed: 1.75 },
    hold_hand_walk: { loop: true, speed: 0.85 }, sit_idle: { loop: true }, sit_down: { loop: false }, stand_up: { loop: false },
    waltz_lead: { loop: true, paired: 'waltz_follow' }, waltz_follow: { loop: true, paired: 'waltz_lead' },
});
/** Clips a GLB character needs before it may replace the procedural fallback (never a T-pose in gameplay). */
export const REQUIRED_FOR_GAMEPLAY = ['idle', 'walk'];

// ------------------------------------------------------------------------------------------------ conversion
export function toPlainClip(clip) {
    return { name: clip.name, duration: clip.duration, tracks: clip.tracks.map(t => {
        const i = t.name.lastIndexOf('.');
        return { bone: t.name.slice(0, i), path: t.name.slice(i + 1), times: Array.from(t.times), values: Array.from(t.values) };
    }) };
}
export function fromPlainClip(THREE, c) {
    return new THREE.AnimationClip(c.name, c.duration, c.tracks.map(t => t.path === 'quaternion'
        ? new THREE.QuaternionKeyframeTrack(`${t.bone}.quaternion`, t.times, t.values)
        : new THREE.VectorKeyframeTrack(`${t.bone}.${t.path}`, t.times, t.values)));
}
/** Root-motion policy: zero the root's horizontal travel (keeps the first frame's x/z), keep vertical. */
export function stripRootMotion(plain, rootBone) {
    for (const t of plain.tracks) if (t.bone === rootBone && t.path === 'position') {
        const x0 = t.values[0], z0 = t.values[2];
        for (let i = 0; i < t.values.length; i += 3) { t.values[i] = x0; t.values[i + 2] = z0; }
    }
    return plain;
}

// ------------------------------------------------------------------------------------------------ assets
/** Character asset loading interface: GLB url -> { root, rest, bones, meshes }. Missing skeleton -> throws. */
export async function loadCharacter(loader, url) {
    const gltf = await loader.loadAsync(url);
    const root = gltf.scene, bones = new Map(), meshes = [];
    root.traverse(o => { if (o.isBone) bones.set(o.name, o); if (o.isSkinnedMesh) meshes.push(o); });
    if (!bones.size || !meshes.length) throw new Error(`${url}: no skinned skeleton`);
    return { gltf, root, rest: restFromObject3D(root), bones, meshes };
}

/** Clip library: animation-only GLBs, retargeted once per target skeleton and cached. */
export class ClipLibrary {
    constructor(THREE, loader) { this.THREE = THREE; this.loader = loader; this.sources = new Map(); this.cache = new Map(); }
    /** @param {string} name ANIMATION_CLIPS name @param {string} url animation-only GLB */
    async add(name, url) {
        const g = await this.loader.loadAsync(url);
        const clip = g.animations.find(a => a.name === name) || g.animations[0];
        if (!clip) throw new Error(`${url}: no animation`);
        this.sources.set(name, { rest: restFromObject3D(g.scene), plain: toPlainClip(clip) });
    }
    has(name) { return this.sources.has(name); }
    /** THREE.AnimationClip for `name` on the skeleton `rest` (key = any stable id of that skeleton). */
    get(name, rest, key) {
        const ck = name + '|' + key; if (this.cache.has(ck)) return this.cache.get(ck);
        const src = this.sources.get(name); if (!src) return null;
        const plain = retargetClip(src.plain, src.rest, rest, { pairs: identityPairs(src.rest, rest) });
        stripRootMotion(plain, rest.names[0]);
        const clip = fromPlainClip(this.THREE, { ...plain, name });
        this.cache.set(ck, clip); return clip;
    }
}

// ------------------------------------------------------------------------------------------------ IK
/**
 * Analytic two-bone IK on world positions (works across MakeHuman split bones: pass the joints that bend).
 * a: upper joint bone (upperarm01), b: middle joint bone (lowerarm01), c: end bone (wrist).
 * Moves c's origin to target; pole (optional world point) picks the bend plane. weight blends with the animation.
 */
export function solveTwoBone(THREE, a, b, c, target, pole = null, weight = 1) {
    if (weight <= 0) return false;
    const V = THREE.Vector3, Q = THREE.Quaternion;
    const pa = a.getWorldPosition(new V()), pb = b.getWorldPosition(new V()), pc = c.getWorldPosition(new V());
    const l1 = pa.distanceTo(pb), l2 = pb.distanceTo(pc);
    const t = new V().copy(target).sub(pa);
    const d = Math.min(Math.max(t.length(), Math.abs(l1 - l2) + 1e-4), l1 + l2 - 1e-4);
    // 1) bend the middle joint so |a->c| == d
    const ab = new V().subVectors(pb, pa), cb = new V().subVectors(pc, pb);
    const cur = ab.clone().negate().angleTo(cb), want = Math.acos(THREE.MathUtils.clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
    let n = new V().crossVectors(ab, cb);
    if (pole) n = new V().crossVectors(ab, new V().subVectors(pole, pa)).normalize().negate();
    if (n.lengthSq() < 1e-10) n.set(1, 0, 0); n.normalize();
    rotateWorld(THREE, b, n, (cur - want) * weight);
    // 2) swing the upper joint so the end points at the target
    b.updateMatrixWorld(true);
    const pc2 = c.getWorldPosition(new V()), from = pc2.sub(pa).normalize(), to = t.normalize();
    const q = new Q().setFromUnitVectors(from, to);
    const ident = new Q(); q.slerp(ident, 1 - weight);
    applyWorldRotation(THREE, a, q);
    a.updateMatrixWorld(true);
    return true;
}
function rotateWorld(THREE, bone, axisWorld, angle) { applyWorldRotation(THREE, bone, new THREE.Quaternion().setFromAxisAngle(axisWorld, angle)); }
function applyWorldRotation(THREE, bone, qWorld) {
    const pw = new THREE.Quaternion(); bone.parent.getWorldQuaternion(pw);
    const bw = new THREE.Quaternion(); bone.getWorldQuaternion(bw);
    bone.quaternion.copy(pw.clone().invert().multiply(qWorld.clone().multiply(bw)));
    bone.updateMatrixWorld(true);
}

// ------------------------------------------------------------------------------------------------ animator
/**
 * Per-character animation controller.
 * States: locomotion (idle <-> walk <-> run by speed), and any one-shot or looping action clip on top.
 * One base layer for now; IK runs after it.
 */
export class CharacterAnimator {
    /** @param {any} THREE @param {{ root:any, rest:any, bones:Map<string,any> }} character @param {ClipLibrary} lib @param {string} key */
    constructor(THREE, character, lib, key) {
        this.THREE = THREE; this.ch = character; this.lib = lib; this.key = key;
        this.mixer = new THREE.AnimationMixer(character.root);
        this.actions = new Map(); this.state = null; this.speed = 0; this.events = [];
        this.ik = new Map();   // side -> { target: Vector3, pole?: Vector3, weight }
        this.missing = REQUIRED_FOR_GAMEPLAY.filter(n => !lib.has(n));
    }
    /** True only when every gameplay-critical clip exists: otherwise keep the procedural character. */
    get ready() { return this.missing.length === 0; }
    action(name) {
        if (this.actions.has(name)) return this.actions.get(name);
        const clip = this.lib.get(name, this.ch.rest, this.key); if (!clip) return null;
        const a = this.mixer.clipAction(clip); const m = CLIP_META[name] || {};
        a.setLoop(m.loop === false ? this.THREE.LoopOnce : this.THREE.LoopRepeat, Infinity); a.clampWhenFinished = m.loop === false;
        this.actions.set(name, a); return a;
    }
    /** Crossfade to a state clip. Returns false if the clip does not exist (caller keeps its fallback). */
    play(name, fade = 0.25) {
        if (this.state === name) return true;
        const next = this.action(name); if (!next) return false;
        const prev = this.state && this.actions.get(this.state);
        next.reset().setEffectiveWeight(1).play();
        if (prev) prev.crossFadeTo(next, fade, false);
        this.state = name; return true;
    }
    /** Locomotion from controller speed: picks walk/run, matches playback rate to speed so feet stick. */
    locomote(speed, running = false) {
        this.speed = speed;
        const want = speed < 0.12 ? 'idle' : running && speed > 2.2 && this.lib.has('run') ? 'run' : 'walk';
        if (!this.play(want) && want === 'idle') this.play('walk');       // shortcut: no idle clip yet -> walk at rate 0
        const a = this.actions.get(this.state), m = CLIP_META[this.state] || {};
        if (a) a.timeScale = m.speed ? (speed < 0.12 ? 0 : speed / m.speed) : 1;
    }
    /** Paired actions: both clients start the clip at the same shared clock (ms since a common epoch). */
    playSynced(name, startAtMs, nowMs) {
        if (!this.play(name, 0.3)) return false;
        const a = this.actions.get(name); a.time = Math.max(0, (nowMs - startAtMs) / 1000) % a.getClip().duration; return true;
    }
    /** IK target interface: hands (and later feet/head) reach world points after the animation pose. */
    setHandTarget(side, target, weight = 1, pole = null) { if (target) this.ik.set(side, { target, weight, pole }); else this.ik.delete(side); }
    /**
     * Palm-based IK: put the palm centre (not the wrist) on `position` with the palm facing `normal` (world, unit).
     * Until the rig has palm_L/R anchors (ER-11) the palm is estimated: halfway from the wrist to the middle finger's
     * first joint, normal from the knuckle line. Pass null to release.
     */
    setPalmTarget(side, t, weight = 1, pole = null) { if (t) this.ik.set(side, { palm: t, weight, pole }); else this.ik.delete(side); }
    /** World palm centre, palm normal (out of the palm) and finger direction for side 'left'|'right'. */
    palm(side) {
        const V = this.THREE.Vector3, s = side === 'left' ? 'L' : 'R', B = n => this.ch.bones.get(sanitizeBoneName(n));
        const anchor = this.ch.root.getObjectByName(`palm_${s}`);
        const w = B(`wrist.${s}`).getWorldPosition(new V()), mid = B(`finger3-1.${s}`).getWorldPosition(new V());
        const idx = B(`finger2-1.${s}`).getWorldPosition(new V()), lit = B(`finger5-1.${s}`).getWorldPosition(new V());
        const along = mid.clone().sub(w).normalize(), across = (s === 'L' ? lit.clone().sub(idx) : idx.clone().sub(lit)).normalize();
        const normal = new V().crossVectors(across, along).normalize();
        const centre = anchor ? anchor.getWorldPosition(new V()) : w.clone().lerp(mid, 0.5);
        return { centre, normal, along };
    }
    update(dt) {
        this.mixer.update(dt);
        this.ch.root.updateMatrixWorld(true);
        const B = n => this.ch.bones.get(sanitizeBoneName(n));
        for (const [side, k] of this.ik) {
            const s = side === 'left' ? 'L' : 'R';
            if (k.palm) { this._palmIK(side, k); continue; }
            // a few passes: twist helper bones between the joints make one analytic pass land a few cm off
            for (let i = 0; i < (k.weight >= 1 ? 4 : 1); i++) solveTwoBone(this.THREE, B(`upperarm01.${s}`), B(`lowerarm01.${s}`), B(`wrist.${s}`), k.target, k.pole, k.weight);
        }
    }
    _palmIK(side, k) {
        const T = this.THREE, s = side === 'left' ? 'L' : 'R', B = n => this.ch.bones.get(sanitizeBoneName(n));
        const wrist = B(`wrist.${s}`);
        // 1) turn the hand so the palm faces the wanted way (blend by weight), remember that world orientation
        const p0 = this.palm(side), q = new T.Quaternion().setFromUnitVectors(p0.normal, k.palm.normal.clone().normalize());
        q.slerp(new T.Quaternion(), 1 - k.weight);
        applyWorldRotation(T, wrist, q);
        if (k.palm.fingers) {     // twist about the palm normal so the fingers point the wanted way (down-forward when walking)
            const n = k.palm.normal.clone().normalize(), a = this.palm(side).along.projectOnPlane(n).normalize(), b = k.palm.fingers.clone().projectOnPlane(n).normalize();
            if (a.lengthSq() > 0.5 && b.lengthSq() > 0.5) applyWorldRotation(T, wrist, new T.Quaternion().setFromUnitVectors(a, b).slerp(new T.Quaternion(), 1 - k.weight));
        }
        const keep = wrist.getWorldQuaternion(new T.Quaternion());
        // 2) reach: the wrist goes where the palm centre lands on the target
        for (let i = 0; i < (k.weight >= 1 ? 4 : 1); i++) {
            const off = this.palm(side).centre.sub(wrist.getWorldPosition(new T.Vector3()));
            solveTwoBone(T, B(`upperarm01.${s}`), B(`lowerarm01.${s}`), wrist, k.palm.position.clone().sub(off), k.pole, k.weight);
            // 3) the arm moved the hand: put the hand orientation back
            const pw = wrist.parent.getWorldQuaternion(new T.Quaternion());
            wrist.quaternion.copy(pw.invert().multiply(keep)); wrist.updateMatrixWorld(true);
        }
    }
    dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.ch.root); }
}
export { ANIMATION_CLIPS };

/**
 * Shared hand-contact point for two people of any heights: on the line between their shoulders, split by arm
 * reach (the shorter arm travels less), dropped to a relaxed height. Both arms can reach it when the gap allows;
 * callers release the hands (never stretch) when shoulders are further apart than reachA + reachB.
 * @returns {{point:any, reachable:boolean}}
 */
export function handContact(THREE, shoulderA, reachA, shoulderB, reachB, drop = 0.35) {
    const d = shoulderA.distanceTo(shoulderB), k = reachA / (reachA + reachB);
    const p = new THREE.Vector3().lerpVectors(shoulderA, shoulderB, k);
    const slack = Math.max(0, Math.min(reachA, reachB) * 0.9 - d * Math.min(k, 1 - k));
    p.y -= Math.min(drop, slack);                       // lower the joined hands only as far as both arms allow
    return { point: p, reachable: d <= (reachA + reachB) * 0.95 };
}

/**
 * Palm-to-palm contact for holding hands: both palms meet at `point`, facing each other across the line between
 * the bodies, offset by half a hand's thickness so the hands touch instead of passing through each other.
 * @returns {{ a:{position:any, normal:any}, b:{position:any, normal:any} }}
 */
export function palmContact(THREE, point, bodyA, bodyB, halfThickness = 0.016, forward = null) {
    const n = new THREE.Vector3(bodyB.x - bodyA.x, 0, bodyB.z - bodyA.z).normalize();   // from A toward B
    // fingers hang down and a little forward (walking direction), like a relaxed hand-in-hand
    const fingers = new THREE.Vector3(0, -1, 0).addScaledVector(forward || new THREE.Vector3(), 0.6).normalize();
    return { a: { position: point.clone().addScaledVector(n, -halfThickness), normal: n.clone(), fingers },
             b: { position: point.clone().addScaledVector(n, halfThickness), normal: n.clone().negate(), fingers: fingers.clone() } };
}

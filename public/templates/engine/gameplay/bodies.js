// Body-to-body collision between the two characters, with a per-activity policy.
// Each body is a vertical capsule; walking keeps them apart, couple actions let them come exactly as close as the
// action needs (holding hands: shoulder to shoulder; hug: chest to chest), never through each other.
import { PS } from './state.js';

/** Minimum distance between the two body axes (m) for the current pair of states. */
export const BODY_POLICY = Object.freeze({
    default: 0.54,          // two 0.27 m capsules touching
    [PS.HOLDING_HANDS]: 0.42,
    [PS.IN_COUPLE_ACTION]: 0.24, // hug / kiss: torsos touch, faces close
    [PS.DANCING]: 0.30,
    [PS.SITTING]: 0.40,     // side by side on a bench
});
export function minBodyDistance(stateA, stateB) {
    const pick = s => BODY_POLICY[s] ?? BODY_POLICY.default;
    return Math.min(pick(stateA), pick(stateB));
}

/**
 * Push two bodies apart to at least `min` (xz only). wa / wb: how much of the correction each takes
 * (local player vs remote player: 1 / 0, because each client resolves only its own body).
 * @returns {number} correction applied (m)
 */
export function separate(a, b, min, wa = 0.5, wb = 0.5, maxStep = Infinity) {   // maxStep: per call, so a push can never jump a wall
    const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz);
    if (d >= min || wa + wb <= 0) return 0;
    const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0, pen = Math.min(min - d, maxStep), k = 1 / (wa + wb);
    a.x += nx * pen * wa * k; a.z += nz * pen * wa * k;
    b.x -= nx * pen * wb * k; b.z -= nz * pen * wb * k;
    return pen;
}

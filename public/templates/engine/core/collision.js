// Capsule movement against AABBs and triangle meshes. Pure math, no THREE.
// Capsule: feet at pos, vertical, radius r, height h. Walls block the part above stepHeight;
// walkable surfaces below that are handled by the ground probe, so low steps are climbed, not blocked.

/** @typedef {{x:number,y:number,z:number}} Vec3 */
/** @typedef {{min:Vec3,max:Vec3}} AABB */
/** @typedef {{a:Vec3,b:Vec3,c:Vec3,n:Vec3,minX:number,maxX:number,minZ:number,maxZ:number,minY:number,maxY:number}} Tri */

const WALKABLE_NY = 0.65; // about 49 degrees

const v = (x, y, z) => ({ x, y, z });
const sub = (a, b) => v(a.x - b.x, a.y - b.y, a.z - b.z);
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const addS = (a, b, k) => v(a.x + b.x * k, a.y + b.y * k, a.z + b.z * k);

/** Make a triangle record (normal and bounds cached). */
export function tri(a, b, c) {
    const n = cross(sub(b, a), sub(c, a)), L = Math.hypot(n.x, n.y, n.z) || 1;
    return { a, b, c, n: v(n.x / L, n.y / L, n.z / L),
        minX: Math.min(a.x, b.x, c.x), maxX: Math.max(a.x, b.x, c.x), minZ: Math.min(a.z, b.z, c.z), maxZ: Math.max(a.z, b.z, c.z),
        minY: Math.min(a.y, b.y, c.y), maxY: Math.max(a.y, b.y, c.y) };
}

/**
 * Triangles from a flat position array (x,y,z,...) and optional index array — the shape of a
 * manifest collision mesh or a BufferGeometry's attributes. Optional 4x4 column-major matrix.
 */
export function trianglesFromArrays(positions, indices, matrix) {
    const P = i => {
        const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
        if (!matrix) return v(x, y, z);
        const e = matrix;
        return v(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
    };
    const out = [], n = indices ? indices.length : positions.length / 3;
    for (let i = 0; i + 2 < n; i += 3) {
        const ia = indices ? indices[i] : i, ib = indices ? indices[i + 1] : i + 1, ic = indices ? indices[i + 2] : i + 2;
        out.push(tri(P(ia), P(ib), P(ic)));
    }
    return out;
}

/** Closest point on triangle to point p (Ericson, Real-Time Collision Detection 5.1.5). */
export function closestOnTri(p, t) {
    const { a, b, c } = t, ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
    const d1 = dot(ab, ap), d2 = dot(ac, ap);
    if (d1 <= 0 && d2 <= 0) return a;
    const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
    if (d3 >= 0 && d4 <= d3) return b;
    const vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) return addS(a, ab, d1 / (d1 - d3));
    const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
    if (d6 >= 0 && d5 <= d6) return c;
    const vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) return addS(a, ac, d2 / (d2 - d6));
    const va = d3 * d6 - d5 * d4;
    if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return addS(b, sub(c, b), (d4 - d3) / ((d4 - d3) + (d5 - d6)));
    const den = 1 / (va + vb + vc);
    return addS(addS(a, ab, vb * den), ac, vc * den);
}

/** A collision world. Shapes live in a uniform xz grid (spatial hash), so queries only touch nearby cells. */
const SOFT = 0.06;   // raised walkable areas (tiers, landings) rise 0.32-0.35 m: climbable although the step height is 0.30

export class CollisionWorld {
    /** @param {{cell?:number}} [o] cell: grid size in metres */
    constructor(o = {}) {
        /** @type {AABB[]} */ this.boxes = []; /** @type {Tri[]} */ this.tris = [];
        this.obbs = [];                        // rotated boxes' solid interiors (their 12 triangles are only a shell)
        this.cell = o.cell || 2;
        this.grid = new Map();                 // "ix,iz" -> { b: AABB[], t: Tri[] }
        this._stamp = 0;
        this.stats = { queries: 0, candidates: 0 };   // for the debug overlay and perf tests
    }
    _cells(minX, minZ, maxX, maxZ, fn) {
        const c = this.cell, x0 = Math.floor(minX / c), x1 = Math.floor(maxX / c), z0 = Math.floor(minZ / c), z1 = Math.floor(maxZ / c);
        // shortcut: a shape spanning > 4096 cells (a 128 m floor slab) is still inserted cell by cell; fine for rooms
        for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) fn(ix + ',' + iz);
    }
    _bucket(k) { let b = this.grid.get(k); if (!b) this.grid.set(k, b = { b: [], t: [] }); return b; }
    addBox(min, max) { const b = { min, max, _s: 0 }; this.boxes.push(b); this._cells(min.x, min.z, max.x, max.z, k => this._bucket(k).b.push(b)); return this; }
    /**
     * Oriented box (manifest obb: yaw about +Y, local x' = dx cos - dz sin, z' = dx sin + dz cos) as 12 triangles,
     * so rotated walls (round rooms) are exact instead of a fat AABB. Axis-aligned ones stay boxes (cheaper).
     */
    addObb(center, half, yaw) {
        const c = Math.cos(yaw), s = Math.sin(yaw);
        if (Math.abs(s) < 1e-4 || Math.abs(c) < 1e-4) {
            const hx = Math.abs(c) > 0.5 ? half.x : half.z, hz = Math.abs(c) > 0.5 ? half.z : half.x;
            return this.addBox({ x: center.x - hx, y: center.y - half.y, z: center.z - hz }, { x: center.x + hx, y: center.y + half.y, z: center.z + hz });
        }
        const P = [];
        for (const [lx, ly, lz] of [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1], [-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]]) {
            const x = lx * half.x, z = lz * half.z;
            P.push(center.x + x * c + z * s, center.y + ly * half.y, center.z - x * s + z * c);
        }
        this.obbs.push({ c: center, h: half, cos: c, sin: s });
        const I = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
        return this.addTriangles(trianglesFromArrays(P, I));
    }
    addTriangles(list) { for (const t of list) { t._s = 0; this.tris.push(t); this._cells(t.minX, t.minZ, t.maxX, t.maxZ, k => this._bucket(k).t.push(t)); } return this; }
    /** Boxes and triangles whose xz bounds may overlap the rectangle, each once. */
    query(minX, minZ, maxX, maxZ) {
        const s = ++this._stamp, boxes = [], tris = [];
        this._cells(minX, minZ, maxX, maxZ, k => {
            const b = this.grid.get(k); if (!b) return;
            for (const x of b.b) if (x._s !== s) { x._s = s; boxes.push(x); }
            for (const x of b.t) if (x._s !== s) { x._s = s; tris.push(x); }
        });
        this.stats.queries++; this.stats.candidates += boxes.length + tris.length;
        return { boxes, tris };
    }

    /** Highest walkable surface under (x,z) between yTop and yBottom, or null. */
    groundAt(x, z, yTop, yBottom) {
        let best = null;
        const q = this.query(x, z, x, z);
        for (const b of q.boxes) {
            if (x < b.min.x || x > b.max.x || z < b.min.z || z > b.max.z) continue;
            const y = b.max.y;
            if (y <= yTop + (b.soft ? SOFT : 0) + 1e-6 && y >= yBottom && (best === null || y > best)) best = y;
        }
        for (const t of q.tris) {
            if (t.n.y < WALKABLE_NY && t.n.y > -WALKABLE_NY) continue;
            if (x < t.minX || x > t.maxX || z < t.minZ || z > t.maxZ) continue;
            const y = triHeightAt(t, x, z);
            if (y !== null && y <= yTop + (t.soft ? SOFT : 0) + 1e-6 && y >= yBottom && (best === null || y > best)) best = y;
        }
        return best;
    }

    /** Ray against everything; returns hit distance or Infinity. Used for camera pull-in. */
    raycast(o, d, maxDist = Infinity) {
        let best = maxDist;
        // finite rays (camera pull-in, line of sight) only look at the cells around the segment
        const q = Number.isFinite(maxDist) ? this.query(Math.min(o.x, o.x + d.x * maxDist), Math.min(o.z, o.z + d.z * maxDist),
            Math.max(o.x, o.x + d.x * maxDist), Math.max(o.z, o.z + d.z * maxDist)) : { boxes: this.boxes, tris: this.tris };
        for (const b of q.boxes) { const t = rayBox(o, d, b); if (t !== null && t < best) best = t; }
        for (const t of q.tris) { const h = rayTri(o, d, t); if (h !== null && h < best) best = h; }
        return best < maxDist ? best : Infinity;
    }

    /**
     * Push a capsule out of walls at its current feet position. Returns the summed push normal (xz) or null.
     * @param {Vec3} pos feet, modified in place
     */
    depenetrate(pos, r, h, stepHeight) {
        const y0 = pos.y + stepHeight + r, y1 = Math.max(y0, pos.y + h - r);
        let nx = 0, nz = 0, hit = false;
        const q = this.query(pos.x - r - 0.5, pos.z - r - 0.5, pos.x + r + 0.5, pos.z + r + 0.5);   // 0.5 m slack covers the pushes below
        for (let iter = 0; iter < 4; iter++) {
            let moved = false;
            for (const b of q.boxes) {
                if (b.max.y <= pos.y + stepHeight + (b.soft ? SOFT : 0) + 1e-4 || b.min.y >= pos.y + h) continue;
                const qx = clamp(pos.x, b.min.x, b.max.x), qz = clamp(pos.z, b.min.z, b.max.z);
                const dy = Math.max(0, Math.max(b.min.y - y1, y0 - b.max.y));
                let dx = pos.x - qx, dz = pos.z - qz, d = Math.hypot(dx, dz);
                if (d === 0) { // centre inside box: leave by the nearest side
                    const opts = [[pos.x - b.min.x, -1, 0], [b.max.x - pos.x, 1, 0], [pos.z - b.min.z, 0, -1], [b.max.z - pos.z, 0, 1]].sort((p, q) => p[0] - q[0]);
                    const [depth, ox, oz] = opts[0];
                    pos.x += ox * (depth + r); pos.z += oz * (depth + r); nx += ox; nz += oz; moved = hit = true; continue;
                }
                const pen = r - Math.hypot(d, dy);
                if (pen > 0 && dy < r) { dx /= d; dz /= d; pos.x += dx * pen; pos.z += dz * pen; nx += dx; nz += dz; moved = hit = true; }
            }
            for (const o of this.obbs) {   // centre inside a rotated box: leave by the nearest side (the shell triangles only push near a face)
                if (o.soft || o.c.y + o.h.y <= pos.y + stepHeight + 1e-4 || o.c.y - o.h.y >= pos.y + h) continue;
                const dx = pos.x - o.c.x, dz = pos.z - o.c.z, lx = dx * o.cos - dz * o.sin, lz = dx * o.sin + dz * o.cos;
                if (Math.abs(lx) >= o.h.x || Math.abs(lz) >= o.h.z) continue;
                const px = o.h.x - Math.abs(lx), pz = o.h.z - Math.abs(lz), ax = px < pz ? (Math.sign(lx) || 1) : 0, az = px < pz ? 0 : (Math.sign(lz) || 1), d = Math.min(px, pz) + r;
                const wx = ax * o.cos + az * o.sin, wz = -ax * o.sin + az * o.cos;
                pos.x += wx * d; pos.z += wz * d; nx += wx; nz += wz; moved = hit = true;
            }
            for (const t of q.tris) {
                if (Math.abs(t.n.y) >= WALKABLE_NY) continue; // floors, ramps, box tops/undersides: ground probe
                if (t.maxY <= pos.y + stepHeight + (t.soft ? SOFT : 0) + 1e-4 || t.minY >= pos.y + h) continue;
                if (pos.x + r < t.minX || pos.x - r > t.maxX || pos.z + r < t.minZ || pos.z - r > t.maxZ) continue;
                // closest points between a vertical segment and the triangle: a few alternations converge
                let s = v(pos.x, (y0 + y1) / 2, pos.z), q = closestOnTri(s, t);
                for (let k = 0; k < 3; k++) { s = v(pos.x, clamp(q.y, y0, y1), pos.z); q = closestOnTri(s, t); }
                let dx = s.x - q.x, dz = s.z - q.z;
                const dy = s.y - q.y, d = Math.hypot(dx, dy, dz);
                if (d >= r) continue;
                let hl = Math.hypot(dx, dz);
                if (hl < 1e-6) { dx = t.n.x; dz = t.n.z; hl = Math.hypot(dx, dz) || 1; } // on the plane: use its normal
                const pen = r - d;
                dx /= hl; dz /= hl;
                pos.x += dx * pen; pos.z += dz * pen; nx += dx; nz += dz; moved = hit = true;
            }
            if (!moved) break;
        }
        if (!hit) return null;
        const L = Math.hypot(nx, nz) || 1;
        return { x: nx / L, z: nz / L };
    }
}

/**
 * Move a capsule by vel*dt with substeps (no tunnelling), sliding along walls, stepping up
 * and snapping to ground. pos and vel are modified in place.
 * @returns {{grounded:boolean, hitWall:boolean}}
 */
export function moveCapsule(world, pos, vel, dt, o = {}) {
    const r = o.radius || 0.28, h = o.height || 1.7, step = o.stepHeight != null ? o.stepHeight : 0.3, gravity = o.gravity != null ? o.gravity : 9.8;
    const wasGrounded = !!o.grounded;
    if (!wasGrounded) vel.y -= gravity * dt;
    const dist = Math.hypot(vel.x, vel.y, vel.z) * dt;
    const n = Math.min(32, Math.max(1, Math.ceil(dist / (r * 0.5))));
    const sdt = dt / n;
    let grounded = false, hitWall = false;
    for (let i = 0; i < n; i++) {
        pos.x += vel.x * sdt; pos.z += vel.z * sdt;
        const nrm = world.depenetrate(pos, r, h, step);
        if (nrm) { // slide: drop the velocity part going into the wall
            hitWall = true;
            const into = vel.x * nrm.x + vel.z * nrm.z;
            if (into < 0) { vel.x -= into * nrm.x; vel.z -= into * nrm.z; }
        }
        const prevY = pos.y;
        pos.y += vel.y * sdt;
        // ground probe from step height above the old feet down to the new feet (plus a snap when walking)
        const snap = (wasGrounded || grounded) && vel.y <= 0 ? step : 0;
        const g = world.groundAt(pos.x, pos.z, prevY + step, Math.min(pos.y, prevY) - snap - 1e-4);
        if (g !== null && vel.y <= 0) { pos.y = g; vel.y = 0; grounded = true; }
        else grounded = false;
    }
    return { grounded, hitWall };
}

function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }

function triHeightAt(t, x, z) {
    const { a, b, c, n } = t;
    if (Math.abs(n.y) < 1e-6) return null;
    // barycentric in xz
    const v0x = c.x - a.x, v0z = c.z - a.z, v1x = b.x - a.x, v1z = b.z - a.z, v2x = x - a.x, v2z = z - a.z;
    const d00 = v0x * v0x + v0z * v0z, d01 = v0x * v1x + v0z * v1z, d11 = v1x * v1x + v1z * v1z, d20 = v2x * v0x + v2z * v0z, d21 = v2x * v1x + v2z * v1z;
    const den = d00 * d11 - d01 * d01;
    if (Math.abs(den) < 1e-12) return null;
    const u = (d11 * d20 - d01 * d21) / den, w = (d00 * d21 - d01 * d20) / den;
    if (u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6) return null;
    return a.y + u * (c.y - a.y) + w * (b.y - a.y);
}

function rayBox(o, d, b) {
    let t0 = 0, t1 = Infinity;
    for (const k of ['x', 'y', 'z']) {
        if (Math.abs(d[k]) < 1e-12) { if (o[k] < b.min[k] || o[k] > b.max[k]) return null; continue; }
        let ta = (b.min[k] - o[k]) / d[k], tb = (b.max[k] - o[k]) / d[k];
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
        if (t0 > t1) return null;
    }
    return t0;
}

function rayTri(o, d, t) { // Möller–Trumbore, two-sided
    const e1 = sub(t.b, t.a), e2 = sub(t.c, t.a), p = cross(d, e2), det = dot(e1, p);
    if (Math.abs(det) < 1e-10) return null;
    const inv = 1 / det, s = sub(o, t.a), u = dot(s, p) * inv;
    if (u < 0 || u > 1) return null;
    const q = cross(s, e1), w = dot(d, q) * inv;
    if (w < 0 || u + w > 1) return null;
    const tt = dot(e2, q) * inv;
    return tt >= 0 ? tt : null;
}

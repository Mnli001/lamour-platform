// Grid navigation on top of CollisionWorld: A* over lazily-probed cells, line-of-sight path smoothing,
// and a path follower with stuck detection and replanning. Pure math, no THREE.
// A cell is walkable when there is ground within step height of its neighbour and a capsule of `radius`
// fits there without being pushed (so doorways narrower than the body are closed, furniture is avoided).

export class NavGrid {
    /** @param {import('./collision.js').CollisionWorld} world @param {{cell?:number, radius?:number, step?:number, height?:number, maxNodes?:number}} [o] */
    constructor(world, o = {}) {
        this.world = world; this.cell = o.cell || 0.25; this.radius = o.radius || 0.28;
        this.step = o.step != null ? o.step : 0.36; this.height = o.height || 1.6; this.maxNodes = o.maxNodes || 150000;
        this.cache = new Map();               // "ix,iz,floorBand" -> ground y | null
    }
    key(ix, iz) { return ix + ',' + iz; }
    /** Ground y at a cell reachable from height `fromY`, or null when blocked / no floor. */
    probe(ix, iz, fromY) {
        const band = Math.round(fromY / 0.05), k = ix + ',' + iz + ',' + band;   // 5 cm bands: stairs give different answers per step
        if (this.cache.has(k)) return this.cache.get(k);
        const x = (ix + 0.5) * this.cell, z = (iz + 0.5) * this.cell;
        let y = this.world.groundAt(x, z, fromY + this.step, fromY - this.step - 0.05);
        if (y !== null) {
            const p = { x, y, z };
            this.world.depenetrate(p, this.radius, this.height, this.step);
            if (Math.hypot(p.x - x, p.z - z) > 0.06) y = null;     // something in the way at body height (a few cm of brushing is walkable)
        }
        this.cache.set(k, y);
        return y;
    }
    invalidate() { this.cache.clear(); }
    toCell(p) { return [Math.floor(p.x / this.cell), Math.floor(p.z / this.cell)]; }
    center(ix, iz, y) { return { x: (ix + 0.5) * this.cell, y, z: (iz + 0.5) * this.cell }; }

    /** A* from `a` to `b` (feet positions). Returns waypoints (smoothed) or null when unreachable. */
    findPath(a, b) {
        let [sx, sz] = this.toCell(a);
        if (this.probe(sx, sz, a.y) === null) {                  // start squeezed against furniture: leave from the nearest free cell
            const s0 = this.nearestFree(sx, sz, a.y, Math.ceil(1 / this.cell)); if (!s0) return null; [sx, sz] = s0;
        }
        let [gx, gz] = this.toCell(b);
        if (this.probe(gx, gz, b.y ?? a.y) === null) {          // goal inside furniture: nearest free cell within 2 m
            const g = this.nearestFree(gx, gz, b.y ?? a.y, Math.ceil(2 / this.cell));
            if (!g) return null;
            [gx, gz] = g; b = this.center(gx, gz, b.y ?? a.y);
        }
        const h = (x, z) => Math.hypot(x - gx, z - gz);
        const open = [[h(sx, sz), sx, sz, a.y]], g = new Map([[this.key(sx, sz), 0]]), came = new Map(), ys = new Map([[this.key(sx, sz), a.y]]);
        let n = 0, best = null, bestH = Infinity;
        const N8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
        const closed = new Set();
        while (open.length && n++ < this.maxNodes) {
            const [, x, z, y] = heapPop(open);
            const ck = this.key(x, z); if (closed.has(ck)) continue; closed.add(ck);
            const hh = h(x, z);
            if (hh < bestH) { bestH = hh; best = [x, z]; }
            if (x === gx && z === gz) { best = [x, z]; bestH = 0; break; }
            for (const [dx, dz, c] of N8) {
                const nx = x + dx, nz = z + dz, ny = this.probe(nx, nz, y);
                if (ny === null) continue;
                if (dx && dz && (this.probe(x + dx, z, y) === null || this.probe(x, z + dz, y) === null)) continue;   // no corner cutting
                const nk = this.key(nx, nz), ng = g.get(ck) + c;
                if (ng < (g.get(nk) ?? Infinity)) { g.set(nk, ng); came.set(nk, ck); ys.set(nk, ny); heapPush(open, [ng + h(nx, nz) * 1.001, nx, nz, ny]); }
            }
        }
        if (bestH > 1.5) return null;            // could not get within ~1.5 cells of the goal
        const cells = []; let k = this.key(best[0], best[1]);
        while (k) { const [x, z] = k.split(',').map(Number); cells.push(this.center(x, z, ys.get(k))); k = came.get(k); }
        cells.reverse();
        if (bestH === 0) cells[cells.length - 1] = { x: b.x, y: cells[cells.length - 1].y, z: b.z };
        return this.smooth(cells);
    }
    /** Closest walkable cell to (ix, iz) within `rings` cells, or null. */
    nearestFree(ix, iz, y, rings) {
        for (let k = 1; k <= rings; k++) {
            let best = null, bd = Infinity;
            for (let dx = -k; dx <= k; dx++) for (const dz of (Math.abs(dx) === k ? range(-k, k) : [-k, k])) {
                if (this.probe(ix + dx, iz + dz, y) === null) continue;
                const d = dx * dx + dz * dz; if (d < bd) { bd = d; best = [ix + dx, iz + dz]; }
            }
            if (best) return best;
        }
        return null;
    }
    /** Drop waypoints that a straight walk can skip (string pulling on the grid). */
    smooth(pts) {
        if (pts.length < 3) return pts;
        const out = [pts[0]]; let i = 0;
        while (i < pts.length - 1) {
            let j = pts.length - 1;
            while (j > i + 1 && !this.clear(pts[i], pts[j])) j--;
            out.push(pts[j]); i = j;
        }
        return out;
    }
    /** Straight walk from a to b stays on walkable cells with no step larger than step height. */
    clear(a, b) {
        const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / (this.cell * 0.5));
        let y = a.y;
        for (let i = 1; i <= n; i++) {
            const t = i / n, [ix, iz] = this.toCell({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
            const ny = this.probe(ix, iz, y); if (ny === null) return false; y = ny;
        }
        return true;
    }
}

/** Follows a path to a goal; replans when blocked or stuck. Feed it the agent position every step. */
export class PathFollower {
    constructor(nav) { this.nav = nav; this.path = null; this.i = 0; this.goal = null; this.stuckT = 0; this.lastD = Infinity; this.replans = 0; this.failed = false; }
    setGoal(pos, goal) { this.goal = goal; this.replans = 0; this.failed = false; this._plan(pos); }
    _plan(pos) { this.path = this.nav.findPath(pos, this.goal); this.i = 1; this.stuckT = 0; this.lastD = Infinity; this.failed = !this.path; }
    clear() { this.path = null; this.goal = null; }
    /** Next point to steer at, or null (no goal / arrived / unreachable). */
    next(pos, dt) {
        if (!this.path || !this.goal) return null;
        while (this.i < this.path.length - 1 && Math.hypot(this.path[this.i].x - pos.x, this.path[this.i].z - pos.z) < 0.3) this.i++;
        const w = this.path[Math.min(this.i, this.path.length - 1)], d = Math.hypot(w.x - pos.x, w.z - pos.z);
        // stuck: no progress toward the waypoint for 1.2 s -> replan (e.g. the partner stands in the doorway)
        if (d < this.lastD - 0.05) { this.lastD = d; this.stuckT = 0; } else this.stuckT += dt;
        if (this.stuckT > 1.2) {
            if (++this.replans > 4) { this.failed = true; this.path = null; return null; }
            this.nav.invalidate(); this._plan(pos); return this.path ? this.next(pos, 0) : null;
        }
        return w;
    }
}

// binary min-heap on item[0]
function heapPush(a, it) { a.push(it); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
function heapPop(a) {
    const top = a[0], last = a.pop();
    if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } }
    return top;
}

function range(a, b) { const r = []; for (let i = a; i <= b; i++) r.push(i); return r; }

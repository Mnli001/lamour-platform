/* The New Year dressing of every room, on top of festive.js (door garlands, one tree per room):
   - the rotunda's grand tree (8.6 m) with its gift piles, and a tree in every indoor room that had none (searched clear spot);
   - pine swags with fairy lights under the cornices (in the rotunda from capital to capital), bows and tails at the piers;
   - baubles and red ribbons hanging from every chandelier;
   - candles and greenery on the consoles, stockings on the entrance consoles, New Year dinner tables in the restaurant;
   - frost and snowflakes on the window glass; a gold "Шинэ жилийн мэнд хүргэе 2027" banner in the entrance.
   Same rules as festive.js: instanced per kind per room group, unlit vertex colour; floor pieces get colliders and stay
   0.3 m clear of every anchor's approach point. */
import { ROOMS, WINDOWS, T as WALL_T, wallSegments, roomAt, roomById } from '../world/plan.js';
import { buildRaw } from '../world/raw.js';
import { segFrame } from '../world/kit.js';

export function buildNewYear({ THREE, merge, shade, solid, KINDS, put, sprig, tree, slot, groups, trees, rnd, pick, GREENS, WARM, BAUBLE, GIFT, world, clear }) {
    const C = h => new THREE.Color(h), RED = C(0x9a0d20), GOLD = C(0xd4a64e), IVORY = C(0xf1e7d0), BERRY = C(0xa50f1e);
    const I = new THREE.Matrix4(), Vt = new THREE.Vector3();
    // ---- extra kinds (each one draw per room)
    KINDS.tuft = [shade(new THREE.OctahedronGeometry(1, 0).scale(0.5, 0.12, 0.22), 0xffffff, 0.4), solid, true];   // one needle tuft, 8 triangles
    KINDS.spark = [new THREE.OctahedronGeometry(0.032, 0), KINDS.bulb[1], true];   // a fairy light at 8 triangles (festive's bulb is 48)
    KINDS.gball = [shade(new THREE.SphereGeometry(1, 8, 5), 0xffffff, 0.35, 0.55), solid, true];
    KINDS.streamer = [shade(new THREE.BoxGeometry(1, 1, 1).translate(0, -0.5, 0), 0x9a0d20, 0.55, 0.15), solid, false];
    KINDS.candle = [shade(new THREE.CylinderGeometry(1, 1, 1, 10).translate(0, 0.5, 0), 0xffffff, 0.62, 0.25), solid, true];
    KINDS.dish = [shade(new THREE.CylinderGeometry(1, 0.55, 1, 10).translate(0, 0.5, 0), 0xd4a64e, 0.5, 0.5), solid, false];
    KINDS.bowlite = [merge([...[1, -1].flatMap(s => [shade(new THREE.TorusGeometry(0.12, 0.042, 4, 8).scale(1, 0.62, 0.7).rotateZ(s * 0.25).translate(s * 0.13, 0.02, 0), 0x9a0d20, 0.45, 0.08),
        shade(new THREE.BoxGeometry(0.07, 0.3, 0.02).translate(0, -0.15, 0).rotateZ(s * 0.32).translate(s * 0.02, -0.03, -0.01), 0x9a0d20, 0.45, 0.05)]),
        shade(new THREE.OctahedronGeometry(0.055, 0), 0xa8101f, 0.45, 0.4)]), solid, false];
    KINDS.cracker = [merge([shade(new THREE.CylinderGeometry(0.022, 0.022, 0.12, 8).rotateZ(Math.PI / 2), 0xffffff, 0.55, 0.3),
        ...[1, -1].flatMap(s => [shade(new THREE.CylinderGeometry(0.024, 0.012, 0.035, 8).rotateZ(-s * Math.PI / 2).translate(s * 0.078, 0, 0), 0xffffff, 0.55, 0.3),
            shade(new THREE.CylinderGeometry(0.012, 0.024, 0.04, 8).rotateZ(-s * Math.PI / 2).translate(s * 0.115, 0, 0), 0xffffff, 0.55, 0.3)])]), solid, true];
    KINDS.band = [shade(new THREE.CylinderGeometry(0.024, 0.024, 0.014, 8).rotateZ(Math.PI / 2), 0xd4a64e, 0.5, 0.6), solid, false];
    KINDS.stock = [(() => { const s = new THREE.Shape(); s.moveTo(-0.08, 0); s.lineTo(0.08, 0); s.lineTo(0.08, -0.26); s.bezierCurveTo(0.09, -0.3, 0.2, -0.3, 0.21, -0.36);
        s.bezierCurveTo(0.22, -0.44, 0.06, -0.47, -0.02, -0.44); s.bezierCurveTo(-0.08, -0.42, -0.08, -0.36, -0.08, -0.3); s.lineTo(-0.08, 0);
        return shade(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 1, curveSegments: 5 }).translate(0, 0, -0.025), 0xffffff, 0.5, 0.15); })(), solid, true];
    KINDS.cuff = [merge([shade(new THREE.BoxGeometry(0.2, 0.08, 0.1).translate(0, -0.03, 0), 0xf3ecdc, 0.6), shade(new THREE.SphereGeometry(0.022, 6, 4).translate(0.11, -0.07, 0.04), 0xd9a441, 0.5, 0.6)]), solid, false];
    // a six-armed snowflake facing +z (arms with two pairs of side branches), ~70 triangles
    KINDS.flake = [(() => { const L = [], q = (w, h, x, y, a) => new THREE.PlaneGeometry(w, h).translate(x, y, 0).rotateZ(a);
        for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3;
            L.push(q(0.07, 1, 0, 0.5, a));
            for (const [y, l] of [[0.42, 0.32], [0.7, 0.2]]) for (const s of [1, -1]) L.push(new THREE.PlaneGeometry(0.055, l).translate(0, l / 2, 0).rotateZ(s * 0.85).translate(0, y, 0).rotateZ(a)); }
        L.push(new THREE.CircleGeometry(0.14, 6)); return merge(L.map(g => { g.deleteAttribute('uv'); return g; })); })(),
        new THREE.MeshBasicMaterial({ color: 0xeef6ff, transparent: true, opacity: 0.88, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, name: 'ny_flake' }), false];
    KINDS.frost = [new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ map: frostTexture(THREE), color: 0xe4f0ff, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, name: 'ny_frost' }), false];

    const raw = buildRaw(), segs = wallSegments(), report = { placed: [], skipped: [] };
    const approach = raw.anchors.map(a => a.approach_three || a.position_three).filter(Boolean);
    // floor footprint (circle) clear of every anchor's approach point by 0.3 m plus a body
    const freeOfAnchors = (x, z, r) => approach.every(p => Math.hypot(p[0] - x, p[2] - z) > r + 0.3 + 0.28);
    const P = id => slot(id);
    // a light bauble on a thread (festive's capped bauble is ~190 triangles; this one ~70)
    const bauble = (Pr, F, x, y, z, r, hang) => { put(Pr, 'gball', F, x, y, z, r, pick(BAUBLE)); if (hang) put(Pr, 'thread', F, x, y + r, z, [1, hang, 1]); };

    // ---- pine rope along a path (world points), lights every ~0.22 m
    function rope(Pr, pts, s = 0.22, bulbEvery = 0.22) {
        let acc = 0;
        for (let i = 0; i < pts.length; i++) { const p = pts[i]; if (i) acc += p.distanceTo(pts[i - 1]);
            put(Pr, 'tuft', I, p.x + (rnd() - 0.5) * 0.07, p.y + (rnd() - 0.5) * 0.07, p.z + (rnd() - 0.5) * 0.07, s * (1.05 + rnd() * 0.5),   // one larger tuft per step (phone budget)
            pick(GREENS), [rnd() * 6, rnd() * 6, rnd() * 6]);
            if (acc >= bulbEvery) { acc = 0; put(Pr, 'spark', I, p.x + (rnd() - 0.5) * 0.1, p.y - 0.03, p.z + (rnd() - 0.5) * 0.1, 0.9, pick(WARM)); } }
    }
    const line = (a, b, step) => { const n = Math.max(1, Math.round(a.distanceTo(b) / step)), out = []; for (let i = 0; i <= n; i++) out.push(a.clone().lerp(b, i / n)); return out; };
    const sagLine = (a, b, sag, step) => line(a, b, step).map((p, i, A) => { const t = i / (A.length - 1); p.y -= sag * 4 * t * (1 - t); return p; });
    // a swag between two pier points (world), the rope sagging, with bows and tails at the ends; nx,nz: into the room
    function swag(Pr, a, b, sag, nx, nz, tails = true, s = 0.22) {
        const pts = sagLine(a, b, sag, 0.1); rope(Pr, pts, s);
        const mid = pts[pts.length >> 1]; bauble(Pr, I, mid.x + nx * 0.06, mid.y - 0.12, mid.z + nz * 0.06, 0.07, 0.06);
        for (const e of [a, b]) {
            put(Pr, 'bowlite', I, e.x + nx * 0.12, e.y + 0.05, e.z + nz * 0.12, 1.3, null, [0, Math.atan2(nx, nz), 0]);
            if (tails) { rope(Pr, line(e.clone().setY(e.y - 0.05), e.clone().setY(e.y - 0.75), 0.09), s * 0.85, 0.3);
                bauble(Pr, I, e.x + nx * 0.06, e.y - 0.88, e.z + nz * 0.06, 0.075, 0.08); }
        }
    }

    // ---- 1. cornice swags round every indoor room (bays between the piers; doors only where the swag clears their garland)
    const skipBanner = (s, u) => s.room === '01' && s.side === 'n' && Math.abs(segFrame(s).at(u, 0, 0).x) < 3.4;
    for (const s of segs) {
        const r = roomById(s.room); if (!r || r.open || s.passage || r.id === '02') continue;
        const F = segFrame(s), y = r.h - 0.82, sag = r.h > 9 ? 0.55 : 0.42, low = y - sag - 0.1, w = -(WALL_T / 2) - 0.16;
        const u0 = (s.side === 'n' || s.side === 's' ? WALL_T : 0) + 0.45, u1 = F.L - u0;
        const cut = s.openings.filter(o => o.sill + o.h > low - 0.4).map(o => [o.u - o.w / 2 - 0.5, o.u + o.w / 2 + 0.5]);   // doors whose garland reaches the swag
        const runs = []; let u = u0; for (const [a, b] of cut.sort((p, q) => p[0] - q[0])) { if (a - u > 1.2) runs.push([u, Math.min(a, u1)]); u = Math.max(u, b); } if (u1 - u > 1.2) runs.push([u, u1]);
        for (const [a, b] of runs) { const n = Math.max(1, Math.round((b - a) / 3.3));
            for (let k = 0; k < n; k++) { const ua = a + (b - a) * k / n, ub = a + (b - a) * (k + 1) / n;
                if (skipBanner(s, ua) || skipBanner(s, ub)) continue;
                swag(P(s.room), F.at(ua, y, w), F.at(ub, y, w), sag, s.nx, s.nz, true); } }
    }
    // rotunda: swags from capital to capital round the colonnade, a long tail down every column
    { const R = 14.1 - 1.35, y = 11.4;
        for (let k = 0; k < 16; k++) { const a0 = (k + 0.5) / 16 * Math.PI * 2, a1 = (k + 1.5) / 16 * Math.PI * 2, am = (a0 + a1) / 2;
            swag(P('02'), new THREE.Vector3(Math.cos(a0) * R, y, Math.sin(a0) * R), new THREE.Vector3(Math.cos(a1) * R, y, Math.sin(a1) * R), 1.0, -Math.cos(am), -Math.sin(am), false, 0.3);
            const c = new THREE.Vector3(Math.cos(a0) * R, y, Math.sin(a0) * R);
            rope(P('02'), line(c.clone().setY(y - 0.1), c.clone().setY(y - 2.2), 0.1), 0.28, 0.3);
            bauble(P('02'), I, c.x - Math.cos(a0) * 0.1, y - 2.4, c.z - Math.sin(a0) * 0.1, 0.12, 0.1); }
    }

    // ---- 2. baubles and ribbons from the chandeliers: [room, x, ring y, z, ring radius, scale]
    const CHAND = [['01', 0, 5.42, 27, 1.1, 1.4], ...[[9.5, 0], [-9.5, 0], [0, 9.5], [0, -9.5]].map(([x, z]) => ['02', x, 8.4, z, 0.86, 1.15]),
        ...[-35, -25].map(x => ['03', x, 5.27, 0, 0.78, 1]), ...[-59, -49].map(x => ['04', x, 5.27, 0, 0.78, 1]), ['06', -77, 4.96, 0, 0.74, 0.95],
        ...[-27, -34, -41].map(z => ['07', 0, 7.28, z, 0.8, 1.4]), ...[[-35, 0.9], [-27, 1.15], [-19, 0.9]].map(([x, s]) => ['08', x, 5.6 - s + 0.02, -37, 0.55 * s, s]),
        ['09', 32.4, 4.74, 24.4, 0.6, 0.9]];
    for (const [id, x, y, z, R, s] of CHAND) { const Pr = P(id), n = 12;
        for (let i = 0; i < n; i++) { const a = (i + 0.25) / n * Math.PI * 2, hang = (0.16 + ((i * 5) % 4) * 0.11) * s;
            const col = [RED, GOLD, IVORY, BERRY][i % 4], br = (i % 2 ? 0.05 : 0.065) * s, bx = x + Math.cos(a) * R * 0.92, bz = z + Math.sin(a) * R * 0.92;
            put(Pr, 'gball', I, bx, y - hang - br, bz, br, col); put(Pr, 'thread', I, bx, y, bz, [1, hang, 1]);
            if (i % 3 === 0) { const ra = a + 0.26, rx = x + Math.cos(ra) * R * 0.8, rz = z + Math.sin(ra) * R * 0.8, L = (0.55 + (i % 2) * 0.2) * s;
                for (const t of [-0.12, 0.12]) put(Pr, 'streamer', I, rx, y + 0.02, rz, [0.03 * s, L * 0.8, 0.005], null, [0, -ra, t]);
                put(Pr, 'bowlite', I, rx, y + 0.06, rz, 0.5 * s, null, [0, Math.PI / 2 - ra, 0]); }
        }
        put(Pr, 'gball', I, x, y - 0.55 * s, z, 0.1 * s, GOLD); put(Pr, 'thread', I, x, y - 0.1 * s, z, [1, 0.35 * s, 1]);   // a big gold bauble under the bowl
    }

    // ---- 3. candles and greenery on tables and consoles
    const candle = (Pr, x, y, z, h, r = 0.032, col = IVORY) => { put(Pr, 'dish', I, x, y, z, [r * 1.6, 0.018, r * 1.6]); put(Pr, 'candle', I, x, y + 0.016, z, [r, h, r], col);
        put(Pr, 'bulb', I, x, y + 0.016 + h + 0.035, z, [0.55, 1.5, 0.55], WARM[1]); };
    const berries = (Pr, x, y, z, n = 5) => { for (let i = 0; i < n; i++) put(Pr, 'gball', I, x + (rnd() - 0.5) * 0.06, y + rnd() * 0.03, z + (rnd() - 0.5) * 0.06, 0.012, BERRY); };
    // a flat ring of pine round (x, z) at table height y: berries and small gold baubles in it
    function wreathFlat(Pr, x, y, z, rad, n = 26) {
        for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2;
            for (let j = 0; j < 2; j++) put(Pr, 'tuft', I, x + Math.cos(a) * (rad + (rnd() - 0.5) * 0.05), y + 0.02 + rnd() * 0.03, z + Math.sin(a) * (rad + (rnd() - 0.5) * 0.05), 0.11 * (0.8 + rnd() * 0.4), pick(GREENS), [(rnd() - 0.5) * 0.6, -a + Math.PI / 2 + (rnd() - 0.5), (rnd() - 0.5) * 0.6]);
            if (i % 4 === 0) berries(Pr, x + Math.cos(a) * rad, y + 0.05, z + Math.sin(a) * rad, 4);
            if (i % 4 === 2) put(Pr, 'gball', I, x + Math.cos(a) * rad, y + 0.06, z + Math.sin(a) * rad, 0.026, i % 8 === 2 ? GOLD : RED); }
    }
    // a pine runner from a to b (world) at height of a, draped down at both ends
    function runner(Pr, a, b, drop = 0.35) { rope(Pr, line(a, b, 0.07), 0.15, 0.16);
        for (const e of [a, b]) rope(Pr, line(e, e.clone().setY(e.y - drop), 0.07), 0.13, 0.2);
        for (const p of line(a, b, 0.3)) { berries(Pr, p.x, p.y + 0.04, p.z, 3); } }
    // restaurant: a pine ring with berries round each bowl of roses, gold votives on the diagonals, a cracker on every plate
    for (const [, name, tx, tz] of raw.rooms.find(r => r.id === '08').collision.filter(b => /^table_/.test(b.name)).map(b => [0, b.name, b.obb.center[0], b.obb.center[2]])) {
        const Pr = P('08'), y = 0.78; wreathFlat(Pr, tx, y, tz, 0.17, 22);
        for (const [dx, dz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) candle(Pr, tx + dx * 0.25, y, tz + dz * 0.25, 0.07 + rnd() * 0.05, 0.026, GOLD);
        const dirs = /^table_d/.test(name) ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0], [0, 1], [0, -1]];
        dirs.forEach(([dx, dz], k) => { const px = tx + dx * 0.55, pz = tz + dz * 0.55, yaw = Math.atan2(dz, dx) + Math.PI / 2;   // across the plate
            put(Pr, 'cracker', I, px, y + 0.04, pz, 1, [RED, GOLD, C(0x1f5a33), IVORY][(k + Math.round(tx)) % 4], [0, -yaw, 0]);
            for (const s of [1, -1]) put(Pr, 'band', I, px + Math.cos(yaw) * s * 0.06, y + 0.04, pz - Math.sin(yaw) * s * 0.06, 1, null, [0, -yaw, 0]); });
    }
    // entrance consoles (gilt, black marble, mirror over them): a garland along the back, a cluster of candles and baubles, two stockings
    for (const side of [-1, 1]) { const Pr = P('01'), xw = side * 10, n = -side, y = 0.86;
        const L = (lx, ly, lz) => new THREE.Vector3(xw + n * lz, ly, 27 + lx);   // lx along the wall, lz into the room
        runner(Pr, L(-0.8, y + 0.02, 0.14), L(0.8, y + 0.02, 0.14), 0.42);
        for (const [lx, h] of [[-0.12, 0.2], [0, 0.3], [0.12, 0.15]]) { const p = L(lx, y, 0.3); candle(Pr, p.x, p.y, p.z, h, 0.035); }
        for (const lx of [-0.3, 0.27, 0.36]) { const p = L(lx, y, 0.36); put(Pr, 'gball', I, p.x, p.y + 0.045, p.z, 0.04, lx > 0.3 ? GOLD : RED); }
        for (const [lx, col] of [[-0.42, RED], [0.42, C(0x1f5a33)]]) { const p = L(lx, y - 0.02, 0.56);   // faces into the room
            put(Pr, 'cuff', I, p.x, p.y, p.z, 1, null, [0, Math.PI / 2 * n, 0]); put(Pr, 'stock', I, p.x, p.y - 0.07, p.z, 1, col, [0, Math.PI / 2 * n, 0]); }
    }
    // ballroom consoles: a swag along the front edge with bows and tails, berries along the back
    for (const b of raw.rooms.find(r => r.id === '07').collision.filter(c => /^console_/.test(c.name))) {
        const x = b.obb.center[0], north = b.obb.center[2] < -34, zw = north ? -48 : -20, nz = north ? 1 : -1, Pr = P('07');
        const a = new THREE.Vector3(x - 0.62, 0.87, zw + nz * 0.47), e = new THREE.Vector3(x + 0.62, 0.87, zw + nz * 0.47);
        swag(Pr, a, e, 0.16, 0, nz, true, 0.16);
        for (const p of line(a.clone().setZ(zw + nz * 0.1), e.clone().setZ(zw + nz * 0.1), 0.25)) berries(Pr, p.x, 0.9, p.z, 3);
    }
    // gallery guéridons and the entrance salon tables: a pine ring with berries round what stands on them, two candles
    for (const [id, re] of [['03', /^gueridon_/], ['04', /^gueridon_/], ['01', /^table_[WE]$/]]) for (const b of raw.rooms.find(r => r.id === id).collision.filter(c => re.test(c.name))) {
        const x = b.obb.center[0], z = b.obb.center[2], y = 0.78, Pr = P(id), rad = id === '01' ? 0.3 : 0.32;   // guéridon tops (story.js)
        wreathFlat(Pr, x, y, z, rad, 24); for (const s of [1, -1]) candle(Pr, x + s * (rad + 0.02), y, z + s * 0.12, 0.16, 0.03);
    }

    // ---- 4. frost and snowflakes on the window glass (inside, 5 cm in front of the pane)
    for (const s of segs) {
        const r = roomById(s.room); if (!r || r.open || s.passage) continue;
        const F = segFrame(s), X = new THREE.Vector3(F.tx, 0, F.tz), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(s.nx, 0, s.nz), B = new THREE.Matrix4().makeBasis(X, Y, Z);
        for (const o of s.openings) { if (o.kind !== 'window' || o.clerestory) continue;
            const Pr = P(s.room), rect = o.h - o.w / 2, fr = (lu, ly) => B.clone().setPosition(F.at(o.u + lu, o.sill + ly, -0.05));
            put(Pr, 'frost', fr(0, 0), 0, 0, 0, [o.w, rect * 0.62, 1]);
            for (let i = 0; i < 9; i++) { const big = i < 2, sx = i % 2 ? 1 : -1, lu = sx * (o.w / 2 - (big ? 0.26 : 0.08 + rnd() * 0.3)), ly = big ? 0.3 + rnd() * 0.35 : rnd() * rect * 0.55 + 0.05;
                put(Pr, 'flake', fr(lu, ly), 0, 0, -0.002 * i, big ? 0.17 + rnd() * 0.05 : 0.05 + rnd() * 0.06, null, [0, 0, rnd()]); }
            for (let i = 0; i < 3; i++) put(Pr, 'flake', fr((rnd() - 0.5) * o.w * 0.5, rect + o.w * 0.18 + rnd() * o.w * 0.15), 0, 0, 0, 0.05 + rnd() * 0.04, null, [0, 0, rnd()]);   // a few in the arch head
        }
    }

    // ---- 5. the banner over the arch to the rotunda in the entrance hall, a garland along its top
    { const g = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 1.55), new THREE.MeshBasicMaterial({ map: bannerTexture(THREE), transparent: true, alphaTest: 0.05, toneMapped: false, name: 'ny_banner' }));
        g.position.set(0, 6.55, 21.06); g.name = 'newyear_banner'; groups.get('01')?.add(g);
        rope(P('01'), sagLine(new THREE.Vector3(-3.25, 7.38, 21.16), new THREE.Vector3(3.25, 7.38, 21.16), 0.08, 0.07), 0.2, 0.18);
        for (const x of [-3.25, 3.25]) { put(P('01'), 'bowlite', I, x, 7.4, 21.25, 1.4); rope(P('01'), line(new THREE.Vector3(x, 7.35, 21.16), new THREE.Vector3(x, 6.3, 21.16), 0.08), 0.18, 0.25); } }

    // ---- 6. trees: the rotunda's grand tree, and one in every indoor room that has none
    function grandTree(Pr, x, z, w, h) {   // unit tree as festive's, w wide and h tall per unit; ~8.6 m at h 2.6
        put(Pr, 'core', I, x, 0, z, [w, h, w]);
        for (let y = 0.5; y < 3.15; y += 0.1) {
            const r = 1.18 * (1 - (y - 0.45) / 2.8) * (0.86 + 0.14 * ((y * 4.3) % 1)), n = Math.max(6, Math.round(2 * Math.PI * r * w * 0.8 / 0.38));
            for (let i = 0; i < n; i++) { const a = (i + rnd() * 0.6) / n * Math.PI * 2, rr = r * (0.82 + rnd() * 0.22) * 0.8;
                sprig(Pr, I, x + Math.cos(a) * rr * w, y * h, z + Math.sin(a) * rr * w, 0.46, [0, -a, -0.25 - rnd() * 0.3]); }
        }
        for (let i = 0; i < 190; i++) { const u = i / 189, y = 0.6 + u * 2.45, r = 1.16 * (1 - (y - 0.45) / 2.8) * 0.8 + 0.05, a = i * 0.71;   // lights in a spiral
            put(Pr, 'spark', I, x + Math.cos(a) * r * w * 1.12, y * h, z + Math.sin(a) * r * w * 1.12, i % 4 ? 1.4 : 2, pick(WARM)); }
        for (let i = 0; i < 95; i++) { const y = 0.62 + rnd() * 2.35, r = 1.16 * (1 - (y - 0.45) / 2.8) * 0.8 + 0.04, a = rnd() * Math.PI * 2;
            put(Pr, 'gball', I, x + Math.cos(a) * r * w * 1.1, y * h, z + Math.sin(a) * r * w * 1.1, 0.08 + rnd() * 0.07, pick(BAUBLE)); }
        for (let i = 0; i < 7; i++) { const y = 0.9 + i * 0.32;   // a red velvet ribbon spiralling down, as bows round the tree
            for (let j = 0; j < 3; j++) { const a = i * 1.3 + j * 2.09, r = 1.16 * (1 - (y - 0.45) / 2.8) * 0.8 + 0.06;
                put(Pr, 'bowlite', I, x + Math.cos(a) * r * w * 1.1, y * h, z + Math.sin(a) * r * w * 1.1, 1.6, null, [0, Math.PI / 2 - a, 0]); } }
        put(Pr, 'star', I, x, 3.3 * h, z, 2.6); put(Pr, 'bulb', I, x, 3.3 * h, z, 5, WARM[0]);
        // gift piles on the skirt, kept to the tree's outer side (away from the north door path)
        for (let i = 0; i < 16; i++) { const a = -0.6 + i / 15 * 3.6 + 1.2, d = 1.25 + (i % 3) * 0.32, ww = 0.3 + rnd() * 0.25, hh = 0.2 + rnd() * 0.25, rot = [0, rnd() * 3, 0];
            const gx = x + Math.cos(a) * d, gz = z + Math.sin(a) * d * 0.9, wz = ww * (0.8 + rnd() * 0.4);
            put(Pr, 'box', I, gx, 0.03, gz, [ww, hh, wz], pick(GIFT), rot); put(Pr, 'ribbon', I, gx, 0.03, gz, [ww, hh, wz], null, rot);
            put(Pr, 'bowlite', I, gx, 0.03 + hh + 0.03, gz, 0.8, null, [-Math.PI / 2 + 0.3, 0, rot[1]]);
            if (i % 3 === 0) { const w2 = ww * 0.6, h2 = 0.12 + rnd() * 0.12; put(Pr, 'box', I, gx, 0.03 + hh, gz, [w2, h2, w2], pick(GIFT), rot); put(Pr, 'ribbon', I, gx, 0.03 + hh, gz, [w2, h2, w2], null, rot); } }
    }
    // the rotunda: north-west of the fountain, between the ballroom door path (|x| < 2.2) and the swan's plinth, inside the colonnade
    { const x = -4.6, z = -9.6, rad = 2.05;
        if (freeOfAnchors(x, z, rad) && Math.hypot(x, z) - rad > 4.3 && x + rad < -2.4) {
            grandTree(P('02'), x, z, 1.75, 2.6); trees.push({ p: new THREE.Vector3(x, 0, z), door: [0, 0, 0] });   // the wish spot (wonders.js) on the fountain side
            for (let i = 0; i < 4; i++) world?.addObb?.({ x, y: 1, z }, { x: rad * Math.cos(Math.PI / 8), y: 1, z: rad * Math.sin(Math.PI / 8) }, i * Math.PI / 4);
            report.placed.push(['02', x, z, 'grand']);
        } else report.skipped.push(['02', 'grand tree spot not clear']);
    }
    const has = new Set(trees.map(t => roomAt(t.p.x, t.p.z)));
    const photo = raw.photo_slots.map(p => p.position_three);
    for (const r of ROOMS) { if (r.open || has.has(r.id)) continue;
        const b = r.shape === 'rect' ? [r.x0, r.z0, r.x1, r.z1] : [r.c[0] - r.a, r.c[1] - r.a, r.c[0] + r.a, r.c[1] + r.a], [cx, cz] = r.c || [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];
        let best = null;
        for (const h of [1, 0.85, 0.72]) { const rad = 1.22 * h;
            for (let x = b[0] + rad; x <= b[2] - rad; x += 0.25) for (let z = b[1] + rad; z <= b[3] - rad; z += 0.25) {
                if (roomAt(x, z) !== r.id || !freeOfAnchors(x, z, rad) || photo.some(p => Math.hypot(p[0] - x, p[2] - z) < rad + 1.1)) continue;
                const score = Math.hypot(x - cx, z - cz);   // as far into a corner as it goes
                if (best && score <= best.score) continue;
                if (!clear(new THREE.Vector3(x, 0, z), 0, rad)) continue;
                best = { x, z, h, score, rad }; }
            if (best) break; }
        if (!best) { report.skipped.push([r.id, 'no clear floor']); continue; }
        tree(P(r.id), I, best.x, best.z, best.h); trees.push({ p: new THREE.Vector3(best.x, 0, best.z), door: [cx, 0, cz] });   // the wish spot faces the room report.placed.push([r.id, best.x, best.z, best.h]);
    }
    return report;
}

// frost creeping in from the bottom and the lower corners: white crystal ferns on transparent (alpha carries the frost)
function frostTexture(THREE) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d');
    let s = 7; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const band = g.createLinearGradient(0, 256, 0, 0); band.addColorStop(0, 'rgba(255,255,255,0.55)'); band.addColorStop(0.25, 'rgba(255,255,255,0.18)'); band.addColorStop(0.6, 'rgba(255,255,255,0)');
    g.fillStyle = band; g.fillRect(0, 0, 256, 256);
    for (const cx of [0, 256]) { const rg = g.createRadialGradient(cx, 256, 0, cx, 256, 150); rg.addColorStop(0, 'rgba(255,255,255,0.5)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.fillRect(0, 0, 256, 256); }
    g.lineCap = 'round';
    const fern = (x, y, a, len, w, depth) => { if (depth > 3 || len < 4) return; const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
        g.strokeStyle = `rgba(255,255,255,${0.35 + 0.15 * (3 - depth) / 3})`; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
        for (let t = 0.3; t < 1; t += 0.22) { const bx = x + (x2 - x) * t, by = y + (y2 - y) * t; for (const sd of [-1, 1]) fern(bx, by, a + sd * (0.7 + r() * 0.3), len * 0.38, w * 0.6, depth + 1); }
        fern(x2, y2, a + (r() - 0.5) * 0.5, len * 0.6, w * 0.8, depth + 1); };
    for (let i = 0; i < 26; i++) { const edge = r(); let x, y, a;
        if (edge < 0.5) { x = r() * 256; y = 256; a = -Math.PI / 2 + (r() - 0.5) * 1.4; } else { x = edge < 0.75 ? 0 : 256; y = 140 + r() * 116; a = (x ? Math.PI : 0) + (r() - 0.5) * 1.2 - (x ? -0.4 : 0.4); }
        fern(x, y, a, 30 + r() * 50, 1.6, 0); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// burgundy velvet ribbon with swallowtail ends, gilt borders, gold lettering
function bannerTexture(THREE) {
    const W = 2048, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const notch = 90, path = () => { g.beginPath(); g.moveTo(0, 40); g.lineTo(W, 40); g.lineTo(W - notch, H / 2); g.lineTo(W, H - 40); g.lineTo(0, H - 40); g.lineTo(notch, H / 2); g.closePath(); };
    const vel = g.createLinearGradient(0, 40, 0, H - 40); vel.addColorStop(0, '#5e0814'); vel.addColorStop(0.45, '#8e1124'); vel.addColorStop(0.55, '#7d0e1f'); vel.addColorStop(1, '#4a0610');
    path(); g.fillStyle = vel; g.fill();
    const gold = (y0, y1) => { const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, '#fff3c8'); gr.addColorStop(0.35, '#f0cf7e'); gr.addColorStop(0.6, '#b9842f'); gr.addColorStop(1, '#f3d48a'); return gr; };
    g.save(); path(); g.clip(); g.strokeStyle = gold(40, H - 40); g.lineWidth = 7;
    for (const y of [62, H - 62]) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); } g.lineWidth = 2; for (const y of [76, H - 76]) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); } g.restore();
    path(); g.lineWidth = 10; g.strokeStyle = gold(40, H - 40); g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const text = (str, y, px, sp = 0) => { const font = p => `600 ${p}px Georgia, "Times New Roman", "Noto Serif", serif`; g.font = font(px); if ('letterSpacing' in g) g.letterSpacing = sp + 'px';
        const fit = (W - 2 * notch - 160) / g.measureText(str).width; if (fit < 1) { px = Math.floor(px * fit); g.font = font(px); }   // the Cyrillic line runs wide in some fonts
        g.shadowColor = 'rgba(30,0,4,0.7)'; g.shadowBlur = 10; g.shadowOffsetY = 4; g.fillStyle = gold(y - px / 2, y + px / 2); g.fillText(str, W / 2, y); g.shadowColor = 'transparent';
        g.lineWidth = 1.5; g.strokeStyle = 'rgba(90,40,8,0.6)'; g.strokeText(str, W / 2, y); };
    text('Шинэ жилийн мэнд хүргэе', 205, 150, 4); text('2027', 372, 112, 30);
    g.font = '64px Georgia, serif'; g.fillStyle = gold(330, 410); for (const dx of [-250, 250]) g.fillText('✦', W / 2 + dx, 372);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

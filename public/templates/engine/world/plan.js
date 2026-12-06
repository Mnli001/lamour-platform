// L'Amour Palace — the one plan. Every wall, floor, door, collider, camera stop and the drawn plan
// come from this file, so what you see, what you bump into and what the map shows always agree.
// Units: metres. +X east, +Y up, +Z south (the entrance side). All floors are at y = 0.
// Zoning (the evening as a story; every door has a reason):
//   south  ARRIVAL   forecourt → portico → 01 entrance → 02 rotunda (fountain framed from the front door)
//   west   OUR STORY 02 → 03 First Memories → 04 Our Journey → 06 Portrait Studio (today's photo ends the story)
//   north  EVENING   02 → 07 ballroom → 10 lake terrace; 08 restaurant opens off the ballroom (dinner, then dance)
//   east   INTIMATE  02 → 13 observatory → 11 secret garden → 12 cinema → 09 gift room (the climax, found last)
// Social and intimate wings never touch; dead ends (06, 09) open to the park so nobody walks back.

export const T = 0.6;            // wall thickness
export const DOOR = { w: 4.4, h: 5.6 };
export const CORR = 5;           // corridor clear width
export const FENCE = { x0: -100, x1: 100, z0: -66, z1: 96 };
export const LAKE_Z = -64;       // shoreline (water beyond)

// shape 'rect': interior bounds. shape 'poly': regular N-gon by apothem a (inner face), first facet faces +X.
export const ROOMS = [
    { id: '02', name: 'Их бөмбөгөр танхим', en: 'Grand Rotunda', shape: 'poly', c: [0, 0], a: 16, n: 16, h: 18, dome: true },
    { id: '01', name: 'Гол орох танхим', en: 'Grand Entrance', shape: 'rect', x0: -10, x1: 10, z0: 21, z1: 33, h: 8 },
    // west: our story
    { id: '03', name: 'Анхны дурсамжууд', en: 'First Memories', shape: 'rect', x0: -40, x1: -20, z0: -7, z1: 7, h: 7.5 },
    { id: '04', name: 'Бидний аялал', en: 'Our Journey', shape: 'rect', x0: -64, x1: -44, z0: -7, z1: 7, h: 7.5 },
    { id: '06', name: 'Хөрөг зургийн студи', en: 'Portrait Studio', shape: 'poly', c: [-77, 0], a: 9, n: 12, h: 7, dome: true },
    // north: the evening
    { id: '07', name: 'Их бүжгийн танхим', en: 'Grand Ballroom', shape: 'rect', x0: -10, x1: 10, z0: -48, z1: -20, h: 11 },
    { id: '08', name: 'Ресторан', en: 'Restaurant', shape: 'rect', x0: -40, x1: -14, z0: -46, z1: -28, h: 6.5 },
    // east: intimate
    { id: '13', name: 'Одны ажиглалтын цамхаг', en: 'Star Observatory', shape: 'poly', c: [29, 0], a: 9, n: 12, h: 10, dome: true },
    { id: '12', name: 'Хувийн кино танхим', en: 'Private Cinema', shape: 'poly', c: [53.4, 24.4], a: 9, n: 12, h: 7, dome: true },
    { id: '09', name: 'Нууц бэлгийн өрөө', en: 'Secret Gift Room', shape: 'rect', x0: 24.4, x1: 40.4, z0: 18.4, z1: 30.4, h: 6.5 },
    // open-air rooms: no walls of their own (balustrade / hedge become low colliders)
    { id: '10', name: 'Нуурын дэнж', en: 'Lake Terrace', shape: 'rect', x0: -16, x1: 16, z0: -61, z1: -48.6, open: true },
    { id: '11', name: 'Нууц цэцэрлэг', en: 'Secret Garden', shape: 'circle', c: [53.4, 0], r: 12, open: true },
    { id: '00', name: 'Гадна талбай', en: 'Grounds', shape: 'rect', x0: FENCE.x0, x1: FENCE.x1, z0: FENCE.z0, z1: FENCE.z1, open: true },
];

// Doorways cut through a room's wall. room: whose wall; at: [x,z] on the wall's centre line (any point
// on the wall line works, it is projected). kind: 'door' (double leaves), 'arch' (open archway), 'french' (glazed).
export const OPENINGS = [
    // arrival
    { room: '01', at: [0, 33.3], kind: 'door', to: '00', main: true },
    { room: '02', at: [0, 16.3], kind: 'door', to: '01' }, { room: '01', at: [0, 20.7], kind: 'arch', to: '02' },
    // our story
    { room: '02', at: [-16.3, 0], kind: 'door', to: '03' }, { room: '03', at: [-19.7, 0], kind: 'arch', to: '02' },
    { room: '03', at: [-40.3, 0], kind: 'arch', to: '04' }, { room: '04', at: [-43.7, 0], kind: 'arch', to: '03' },
    { room: '04', at: [-64.3, 0], kind: 'arch', to: '06' }, { room: '06', at: [-67.7, 0], kind: 'door', to: '04' },
    { room: '06', at: [-86.3, 0], kind: 'french', to: '00' },
    // evening
    { room: '02', at: [0, -16.3], kind: 'door', to: '07' }, { room: '07', at: [0, -19.7], kind: 'arch', to: '02' },
    { room: '07', at: [-10.3, -37], kind: 'arch', to: '08' }, { room: '08', at: [-13.7, -37], kind: 'arch', to: '07' },
    ...[-6.5, 0, 6.5].map(x => ({ room: '07', at: [x, -48.3], kind: 'french', to: '10' })),
    { room: '08', at: [-27, -46.3], kind: 'french', to: '00' },
    // intimate
    { room: '02', at: [16.3, 0], kind: 'door', to: '13' }, { room: '13', at: [19.7, 0], kind: 'door', to: '02' },
    { room: '13', at: [38.3, 0], kind: 'arch', to: '11' },
    { room: '12', at: [53.4, 15.1], kind: 'door', to: '11' },
    { room: '12', at: [44.1, 24.4], kind: 'door', to: '09' }, { room: '09', at: [40.7, 24.4], kind: 'arch', to: '12' },
    { room: '09', at: [32.4, 30.7], kind: 'french', to: '00' },
];

// Short vaulted passages between two facing walls (side walls only; their ends are the doorways).
export const PASSAGES = [
    { from: '02', to: '01', ax: 'z', x0: -2.5, x1: 2.5, z0: 16.6, z1: 20.4, h: 6.2 },
    { from: '02', to: '03', ax: 'x', x0: -19.4, x1: -16.6, z0: -2.5, z1: 2.5, h: 6.2 },
    { from: '03', to: '04', ax: 'x', x0: -43.4, x1: -40.6, z0: -2.5, z1: 2.5, h: 6.2 },
    { from: '04', to: '06', ax: 'x', x0: -67.4, x1: -64.6, z0: -2.5, z1: 2.5, h: 6.2 },
    { from: '02', to: '07', ax: 'z', x0: -2.5, x1: 2.5, z0: -19.4, z1: -16.6, h: 6.2 },
    { from: '07', to: '08', ax: 'x', x0: -13.4, x1: -10.6, z0: -39.5, z1: -34.5, h: 6.2 },
    { from: '02', to: '13', ax: 'x', x0: 16.6, x1: 19.4, z0: -2.5, z1: 2.5, h: 6.2 },
    { from: '13', to: '11', ax: 'x', x0: 38.6, x1: 41.4, z0: -2.5, z1: 2.5, h: 6.2 },
    { from: '11', to: '12', ax: 'z', x0: 50.9, x1: 55.9, z0: 11.8, z1: 14.8, h: 6.2 },
    { from: '12', to: '09', ax: 'x', x0: 41, x1: 43.8, z0: 21.9, z1: 26.9, h: 4.6 },
];

// Window bays per room wall side, as [x,z] points on wall centre lines. Generated rather than listed
// where they repeat. Windows: sill 0.9, arched head.
function rowX(z, x0, x1, n) { const out = []; for (let i = 0; i < n; i++) out.push([x0 + (x1 - x0) * (i + 0.5) / n, z]); return out; }
function rowZ(x, z0, z1, n) { const out = []; for (let i = 0; i < n; i++) out.push([x, z0 + (z1 - z0) * (i + 0.5) / n]); return out; }
export const WINDOWS = [
    // ballroom: 6 tall bays per long side; west skips the restaurant arch, east skips the stage
    ...rowZ(-10.3, -48, -20, 6).filter(p => Math.abs(p[1] + 37) > 3.5).map(at => ({ room: '07', at, w: 2.4, h: 6.2, sill: 1.2 })),
    ...rowZ(10.3, -48, -20, 6).filter(p => Math.abs(p[1] + 34) > 7).map(at => ({ room: '07', at, w: 2.4, h: 6.2, sill: 1.2 })),
    // restaurant: west, the lake (north) and the moon court (south)
    ...rowZ(-40.3, -46, -28, 4).map(at => ({ room: '08', at, w: 2.0, h: 3.9, sill: 0.9 })),
    ...rowX(-46.3, -40, -14, 5).filter(p => Math.abs(p[0] + 27) > 3).map(at => ({ room: '08', at, w: 2.0, h: 3.9, sill: 0.9 })),
    ...rowX(-27.7, -40, -14, 5).map(at => ({ room: '08', at, w: 2.0, h: 3.9, sill: 0.9 })),
    // entrance: either side of the front door and on both side walls
    ...[-6.5, 6.5].map(x => ({ room: '01', at: [x, 33.3], w: 2.0, h: 4.6, sill: 1.0 })),
    ...[-10.3, 10.3].flatMap(x => rowZ(x, 21, 33, 2).map(at => ({ room: '01', at, w: 2.0, h: 4.6, sill: 1.0 }))),
    // galleries, cinema, gift room: blind walls on purpose (photos, screen, curtains)
];
// round rooms get windows in the facets that are not doorways (handled by the builder via polyWindows)
export const POLY_WINDOWS = { '06': { w: 1.8, h: 4.4, sill: 0.8 }, '13': { w: 1.4, h: 5.2, sill: 1.2 }, '02': { w: 2.0, h: 3.0, sill: 13.2, clerestory: true } };

// ---------- derived geometry: wall segments ----------
// A segment: centre line (x0,z0)->(x1,z1), thickness T, height h, inward normal (nx,nz), the room it
// belongs to, and openings [{u: distance along from start to centre, w, h, sill, kind}].
// Rect walls: the two walls along X run past the corners by T so corners are solid without overlap.
// Poly walls: mitred (the builder scales each vertex along the wall by its depth so facets meet exactly).

function rectSegments(r) {
    const h = r.h, t = T, segs = [];
    segs.push({ x0: r.x0 - t, z0: r.z0 - t / 2, x1: r.x1 + t, z1: r.z0 - t / 2, nx: 0, nz: 1 });   // north
    segs.push({ x0: r.x1 + t, z0: r.z1 + t / 2, x1: r.x0 - t, z1: r.z1 + t / 2, nx: 0, nz: -1 });  // south
    segs.push({ x0: r.x1 + t / 2, z0: r.z0, x1: r.x1 + t / 2, z1: r.z1, nx: -1, nz: 0 });         // east
    segs.push({ x0: r.x0 - t / 2, z0: r.z1, x1: r.x0 - t / 2, z1: r.z0, nx: 1, nz: 0 });          // west
    return segs.map((s, i) => ({ ...s, room: r.id, h, side: ['n', 's', 'e', 'w'][i] }));
}

function polySegments(r) {
    const segs = [], R = r.a + T / 2, half = R * Math.tan(Math.PI / r.n);
    for (let k = 0; k < r.n; k++) {
        const ang = (k / r.n) * Math.PI * 2, cx = r.c[0] + Math.cos(ang) * R, cz = r.c[1] + Math.sin(ang) * R;
        const tx = -Math.sin(ang), tz = Math.cos(ang);
        segs.push({ room: r.id, h: r.h, facet: k, ang, miter: { R, n: r.n },
            x0: cx - tx * half, z0: cz - tz * half, x1: cx + tx * half, z1: cz + tz * half, nx: -Math.cos(ang), nz: -Math.sin(ang) });
    }
    return segs;
}

function passageSegments(p) {
    const along = p.ax, t = T, segs = [];   // the axis the passage runs along (its ends are the doorways)
    if (along === 'z') {
        segs.push({ x0: p.x0 - t / 2, z0: p.z0, x1: p.x0 - t / 2, z1: p.z1, nx: 1, nz: 0 });
        segs.push({ x0: p.x1 + t / 2, z0: p.z1, x1: p.x1 + t / 2, z1: p.z0, nx: -1, nz: 0 });
    } else {
        segs.push({ x0: p.x1, z0: p.z0 - t / 2, x1: p.x0, z1: p.z0 - t / 2, nx: 0, nz: 1 });
        segs.push({ x0: p.x0, z0: p.z1 + t / 2, x1: p.x1, z1: p.z1 + t / 2, nx: 0, nz: -1 });
    }
    return segs.map(s => ({ ...s, room: 'P' + p.from + p.to, h: p.h, passage: true }));
}

// where on a segment a world point falls: u along (0..len), d off the centre line
export function onSegment(s, x, z) {
    const dx = s.x1 - s.x0, dz = s.z1 - s.z0, L = Math.hypot(dx, dz);
    const u = ((x - s.x0) * dx + (z - s.z0) * dz) / L, d = Math.abs((x - s.x0) * dz - (z - s.z0) * dx) / L;
    return { u, d, L };
}

function attach(segs, items, mk) {
    for (const it of items) {
        let best = null, bd = 1e9;
        for (const s of segs) {
            if (s.room !== it.room) continue;
            const { u, d, L } = onSegment(s, it.at[0], it.at[1]);
            if (u < 0 || u > L) continue;
            if (d < bd) { bd = d; best = { s, u }; }
        }
        if (!best || bd > 0.5) throw new Error('plan: opening off its wall ' + JSON.stringify(it));
        (best.s.openings || (best.s.openings = [])).push(mk(it, best.u));
    }
}

export function wallSegments() {
    const segs = [];
    for (const r of ROOMS) {
        if (r.open) continue;
        segs.push(...(r.shape === 'rect' ? rectSegments(r) : polySegments(r)).map(s => ({ ...s, glass: !!r.glass })));
    }
    for (const p of PASSAGES) segs.push(...passageSegments(p));
    attach(segs, OPENINGS, (o, u) => ({ u, w: o.kind === 'french' ? 3.2 : DOOR.w, h: o.kind === 'french' ? 4.6 : DOOR.h, sill: 0, kind: o.kind, to: o.to, main: !!o.main }));
    attach(segs, WINDOWS, (o, u) => ({ u, w: o.w, h: o.h, sill: o.sill, kind: 'window' }));
    // round rooms: a window in every facet that has no doorway (rotunda: clerestory)
    for (const s of segs) {
        const pw = POLY_WINDOWS[s.room];
        if (!pw || s.facet === undefined || s.openings) continue;
        const { L } = onSegment(s, s.x1, s.z1);
        s.openings = [{ u: L / 2, w: pw.w, h: pw.h, sill: pw.sill, kind: 'window', clerestory: !!pw.clerestory }];
    }
    for (const s of segs) {
        s.openings = (s.openings || []).sort((a, b) => a.u - b.u);
        const L = Math.hypot(s.x1 - s.x0, s.z1 - s.z0);
        s.openings.forEach((o, i, A) => {   // the plan must never put an opening off a wall end or overlapping another
            if (o.u - o.w / 2 < 0.2 || o.u + o.w / 2 > L - 0.2) throw new Error(`plan: opening runs off wall ${s.room} ${o.kind} u=${o.u.toFixed(2)} L=${L.toFixed(2)}`);
            if (i && A[i - 1].u + A[i - 1].w / 2 > o.u - o.w / 2 - 0.3) throw new Error(`plan: openings overlap on ${s.room}`);
            if (o.sill + o.h > s.h - 0.3) throw new Error(`plan: opening taller than wall ${s.room}`);
        });
    }
    return segs;
}

export const roomById = id => ROOMS.find(r => r.id === id);

// Which room a floor point is in (interiors first, then passages count as the nearer room, then outside).
export function roomAt(x, z) {
    for (const r of ROOMS) {
        if (r.id === '00') continue;
        if (r.shape === 'rect' && x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r.id;
        if (r.shape === 'circle' && Math.hypot(x - r.c[0], z - r.c[1]) <= r.r) return r.id;
        if (r.shape === 'poly') {
            const dx = x - r.c[0], dz = z - r.c[1], ang = Math.atan2(dz, dx), k = Math.round(ang / (Math.PI * 2 / r.n));
            const a0 = k * Math.PI * 2 / r.n;
            if (dx * Math.cos(a0) + dz * Math.sin(a0) <= r.a) return r.id;
        }
    }
    for (const p of PASSAGES) if (x >= p.x0 - 0.01 && x <= p.x1 + 0.01 && z >= p.z0 - 0.01 && z <= p.z1 + 0.01) return p.to;
    return '00';
}

// Centre of a room's floor (spawn / travel target).
export function roomCentre(id) {
    const r = roomById(id);
    return r.c ? [r.c[0], r.c[1]] : [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];
}

// ---------- the site (landscape and outdoor architecture) ----------
export const SITE = {
    portico: { x0: -9, x1: 9, z0: 33.6, z1: 40, cols: 6, h: 9 },          // pedimented porch on the axis
    forecourt: { x0: -13.4, x1: 13.4, z0: 40, z1: 92 },                     // cour d'honneur, paved
    fountain: { c: [0, 64], r: 5.5 },                                       // three-tier fountain in a round basin
    parterres: [[-11, 52, -4, 58], [4, 52, 11, 58], [-11, 70, -4, 76], [4, 70, 11, 76]],   // [x0,z0,x1,z1] clipped box lawns
    lamps: (() => { const a = []; for (let z = 46; z <= 92; z += 6) a.push([-7, z], [7, z]); return a; })(),
    // moon courts between the galleries and the pavilions: a long reflecting pool each
    pools: [{ x0: -42, x1: -22, z0: -21, z1: -15 }, { x0: 22, x1: 42, z0: -21, z1: -15 }],
    terrace: { x0: -16, x1: 16, z0: -61, z1: -48.6, steps: [[-16, -55], [16, -55]] },   // balustrade W,N,E; side stairs (flush) to the lawn
    garden: { c: [53.4, 0], r: 12, gates: [180, 90, 0], pathR: 8, beds: 8 },   // gates: observatory, cinema, park (deg, +x = 0, +z = 90)             // hedge ring, gravel ring path, sundial, rose beds
    lake: { z: LAKE_Z },
};

// ---------- the landscape park round the formal core (picturesque, English-garden manner) ----------
// The formal ring (forecourt, parterres, moon courts, terrace, secret garden) stays symmetric; beyond it the park is
// free: a gravel promenade loops from the forecourt round both wings and pavilions to the terrace stairs, the lake
// shore bays in and out, groves of oaks frame views, a serpentine pond lies in the south-east meadow.
const mirrorX = pts => pts.map(([x, z]) => [-x, z]);
const westWalk = [[-13.4, 50], [-30, 52], [-46, 48], [-58, 38], [-70, 26], [-84, 16], [-93, 2], [-90, -14], [-78, -24], [-62, -30], [-50, -44], [-36, -53], [-17, -55]];
export const PARK = {
    // closed shoreline polygon of the lake (water to the north of it)
    shore: [[-100, -67], [-86, -67], [-74, -69.5], [-62, -66.5], [-50, -70], [-38, -67.5], [-26, -65.6], [-14, -64.6], [0, -64.4], [14, -64.6], [26, -65.6], [38, -68], [50, -71.5], [63, -67.5], [75, -70], [86, -67], [100, -67], [100, -100], [-100, -100]],
    walks: [{ w: 3.6, pts: westWalk }, { w: 3.6, pts: mirrorX(westWalk) }],
    // spur from the promenade into the secret garden's west gate and to the observatory's lawn
    spurs: [{ w: 2.6, pts: [[-93, 2], [-87, 0]] }, { w: 2.6, pts: [[93, 2], [65.4, 0]] }, { w: 2.6, pts: [[32.4, 31], [33, 51.6]] }],   // studio, garden and gift-room doors to the park
    pond: { pts: [[37, 64], [44, 58.5], [53, 59], [60, 63.5], [63, 70], [59, 77], [50, 78.5], [43, 75], [39, 70.5]], island: [52, 68, 3.2] },
    meadow: { c: [-46, 70], r: 13 },   // open wildflower meadow, kept clear of trees
};
// tree placement: allées and groves, deterministic; trees never stand on the building, the formal ring, water or walks
// stone benches along the park walks, about every 22 m on alternating sides, facing the path (drawn by shell.js, colliders in raw.js)
export function parkBenches() {
    const out = [];
    for (const w of PARK.walks) {
        const P = w.pts, seg = []; let L = 0;
        for (let i = 1; i < P.length; i++) { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); seg.push([P[i - 1], P[i], L, l]); L += l; }
        const n = Math.floor(L / 22);
        for (let i = 1; i < n; i++) {
            const d = L * i / n, [a, b, s0, l] = seg.find(([, , st, ln]) => d <= st + ln), t = (d - s0) / l, tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, side = i % 2 ? 1 : -1;
            out.push({ x: a[0] + (b[0] - a[0]) * t - tz * side * (w.w / 2 + 1.5), z: a[1] + (b[1] - a[1]) * t + tx * side * (w.w / 2 + 1.5), yaw: Math.atan2(-tz, tx), side });
        }
    }
    return out;
}
export const FORECOURT_URNS = (() => { const a = []; for (let z = SITE.forecourt.z0 + 3; z <= SITE.forecourt.z1 - 3; z += 6) a.push([-10.5, z], [10.5, z]); return a; })();
export function parkTrees() {
    let s = 99; const r = (a, b) => { s = (s * 16807) % 2147483647; return a + (b - a) * s / 2147483647; };
    const out = [];
    for (let z = 46; z <= 92; z += 4) for (const x of [-17, 17]) out.push({ x, z, r: 0.9, kind: 'cypress' });   // forecourt allées
    for (const p of SITE.pools) for (const x of [p.x0 - 2.5, p.x1 + 2.5]) for (const z of [p.z0 + 0.5, p.z1 - 0.5]) out.push({ x, z, r: 2.4, kind: 'blossom' });
    const groves = [[-66, 52, 12, 16], [78, 40, 10, 10], [-72, -42, 12, 12], [62, -36, 14, 14], [-38, 86, 9, 8], [78, 86, 10, 9], [-90, 34, 6, 7], [88, 22, 6, 6], [30, 88, 8, 7], [-28, -58, 5, 3], [28, -58, 5, 3], [-96, -30, 5, 5]];
    for (const [cx, cz, rad, n] of groves) for (let i = 0; i < n * 2; i++) {
        const a = r(0, Math.PI * 2), d = Math.sqrt(r(0, 1)) * rad, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, tr = r(2.2, 3.6);
        if (siteBlocked(x, z, tr) || out.some(t => Math.hypot(t.x - x, t.z - z) < (t.r + tr) * 0.8)) continue;
        out.push({ x, z, r: tr, kind: r(0, 1) < 0.18 ? 'blossom' : 'oak' }); if (out.filter(t => t.g === cx).length >= n) break; out.at(-1).g = cx;
    }
    return out;
}
function inPoly(x, z, P) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; }
export function distToWalk(x, z, pts) { let m = 1e9; for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return m; }
export function siteBlocked(x, z, pad = 0) {
    if (x < FENCE.x0 + 2 || x > FENCE.x1 - 2 || z > FENCE.z1 - 2) return true;
    if (inPoly(x, z, PARK.shore) || z < -62 - pad) return true;
    if (inPoly(x, z, PARK.pond.pts) || Math.hypot(x - 50, z - 69) < 12 + pad) return true;
    if (Math.hypot(x - PARK.meadow.c[0], z - PARK.meadow.c[1]) < PARK.meadow.r) return true;
    for (const w of [...PARK.walks, ...PARK.spurs]) if (distToWalk(x, z, w.pts) < w.w / 2 + pad + 0.5) return true;
    // every room, passage and the formal ring, with a clear margin
    const m = pad + 3;
    for (const r of ROOMS) {
        if (r.id === '00') continue;
        if (r.shape === 'rect' && x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m) return true;
        if (r.shape !== 'rect' && Math.hypot(x - r.c[0], z - r.c[1]) < (r.r || r.a / Math.cos(Math.PI / r.n) + T) + m) return true;
    }
    for (const q of SITE.pools) if (x > q.x0 - m && x < q.x1 + m && z > q.z0 - m && z < q.z1 + m) return true;
    if (Math.abs(x) < 19 + pad && z > 33) return true;
    return false;
}

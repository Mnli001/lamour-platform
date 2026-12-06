// The evening wing furnished in code: 07 ballroom, 08 restaurant "Le Cœur", 10 lake terrace, after the reference renders
// (20/CAM_B1, CAM_D1/D4/D5): cream ballroom with red stage curtain, red settees and side tables, shaded brass chandeliers;
// wine-red restaurant with gold curtains on brass rods, white round tables and dark high-back chairs, a long bar with two
// bottle cabinets on the west end wall, Persian rugs, landscape paintings and brass candle sconces.
// Every collider-backed piece sits on its FURNITURE row (raw.js); seats sit under their anchors.
// Plain meshes are merged by kit.batch (one draw per material); repeats are InstancedMesh (userData.keep).
// Real light fixtures are declared in inside.userData.lights ({ p, color, power, dist }); they stay emissive regardless.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, cyl, lathe, flat, rectPoly } from '../kit.js';
import { roomById, SITE, WINDOWS, T as WALL_T } from '../plan.js';

const TAU = Math.PI * 2, Y = new THREE.Vector3(0, 1, 0);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TRS = (x, y, z, ry = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(Y, ry), V(sx, sy, sz));
const TRSe = (x, y, z, rx, ry, rz, sx, sy, sz) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V(sx, sy, sz));
const B = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const C = (rt, rb, h, x, y, z, seg = 8) => new THREE.CylinderGeometry(rt, rb, h, seg).translate(x, y, z);
const L = (pts, seg) => new THREE.LatheGeometry(pts.map(([a, c]) => new THREE.Vector2(a, c)), seg);
const add = (P, geo, mat) => { const m = new THREE.Mesh(geo, mat); P.add(m); return m; };
const yawOf = (fx, fz) => Math.atan2(fx, fz);   // rotation.y that turns local +z to (fx, fz)
const light = (P, x, y, z, power = 0.3, dist = 6, color = '#ffcf9a') => (P.userData.lights ||= []).push({ p: [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)], color, power, dist });
// a group standing on a wall's inner face, local +z into the room
const onWall = (P, x, z, nx, nz) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yawOf(nx, nz); P.add(g); g.updateMatrix(); return g; };
const W2 = (g, x, y, z) => V(x, y, z).applyMatrix4(g.matrix);   // group-local point to room coordinates

// ------------------------------------------------------------------ layout: the evening wing's collider rows, same form as raw.js FURNITURE
// [room, name, x, z, half x, half z, yaw, height]. These are copied into raw.js FURNITURE; until they are, a row here
// overrides a raw.js row of the same name (the bar moved), so the props and the colliders always share these numbers.
export const EVENING_FURNITURE = [
    // 07 ballroom: two more settees, a side table by every settee, palms in the corners, flower stands at the arches,
    // consoles under gilt mirrors on the end walls, torchères at the stage ends, the stage's two full-width steps
    ['07', 'settee_W3', -9.1, -24.67, 0.45, 1.1, 0, 0.9], ['07', 'settee_E2', 9.1, -43.3, 0.45, 1.1, 0, 0.9],
    ...[['W1', -9.55, -42.45], ['W2', -9.55, -30.55], ['W3', -9.55, -26.2], ['E', 9.55, -21.95], ['E2', 9.55, -41.8]].map(([n, x, z]) => ['07', 'sidetable_' + n, x, z, 0.21, 0.31, 0, 0.62]),
    ...[['NW', -9.3, -47.3], ['NE', 9.3, -47.3], ['SW', -9.3, -20.7], ['SE', 9.3, -20.7]].map(([n, x, z]) => ['07', 'palm_' + n, x, z, 0.35, 0.35, 0, 2.3]),
    ...[['S1', -3.0, -20.55], ['S2', 3.0, -20.55], ['W1', -9.6, -40.1], ['W2', -9.6, -33.9]].map(([n, x, z]) => ['07', 'flowers_' + n, x, z, 0.22, 0.22, 0, 1.6]),
    ...[['N1', -3.25, -47.775], ['N2', 3.25, -47.775], ['S1', -6.3, -20.225], ['S2', 6.3, -20.225]].map(([n, x, z]) => ['07', 'console_' + n, x, z, 0.65, 0.23, 0, 0.9]),
    ...[['S1', -4.6, -20.5], ['S2', 4.6, -20.5], ['S3', -8.0, -20.5], ['S4', 8.0, -20.5]].map(([n, x, z]) => ['07', 'chair_' + n, x, z, 0.27, 0.27, 0, 0.95]),
    ['07', 'chair_W1', -9.5, -32.9, 0.27, 0.27, 0, 0.95], ['07', 'chair_W2', -9.5, -32.15, 0.27, 0.27, 0, 0.95],
    ['07', 'torchere_1', 6.45, -40.5, 0.25, 0.25, 0, 2.1], ['07', 'torchere_2', 6.45, -27.5, 0.25, 0.25, 0, 2.1],
    ['07', 'stage_step_1', 7.0, -34, 0.2, 6, 0, 0.267], ['07', 'stage_step_2', 7.4, -34, 0.2, 6, 0, 0.533],   // walkable: each rise 0.267 < step 0.30
    // 08 restaurant: the bar on the west end wall (replaces raw.js 'bar'), six tables for two, rose pedestals at the lake door, palms
    ['08', 'bar', -38.85, -37, 1.15, 5.4, 0, 1.1],
    ...[[1, -30.8, -43.2], [2, -23.2, -43.2], [3, -30.8, -30.8], [4, -23.2, -30.8], [5, -15.3, -43.4], [6, -15.3, -30.6]].map(([n, x, z]) => ['08', 'table_d' + n, x, z, 0.88, 1.36, 0, 0.78]),
    ['08', 'rose_pedestal_W', -29.15, -45.5, 0.22, 0.22, 0, 1.3], ['08', 'rose_pedestal_E', -24.85, -45.5, 0.22, 0.22, 0, 1.3],
    ...[['NW', -39.45, -45.45], ['SW', -39.45, -28.55], ['NE', -14.55, -45.45], ['SE', -14.55, -28.55]].map(([n, x, z]) => ['08', 'palm_' + n, x, z, 0.35, 0.35, 0, 2.2]),
    // 10 terrace: planters, festoon posts, four café tables for two
    ...[[-3.25, -49.35], [3.25, -49.35], [-11.5, -49.35], [11.5, -49.35], [-15.2, -52], [15.2, -52]].map(([x, z], i) => ['10', 'planter_' + (i + 1), x, z, 0.43, 0.43, 0, 1.0]),
    ...[[-13.5, -60.3], [13.5, -60.3], [13.5, -49.6], [-13.5, -49.6]].map(([x, z], i) => ['10', 'festoon_' + (i + 1), x, z, 0.17, 0.17, 0, 4.3]),
    ...[['W', -12.3, -57.3], ['E', 12.3, -57.3], ['SW', -9.6, -51.8], ['SE', 9.6, -51.8]].map(([n, x, z]) => ['10', 'cafe_' + n, x, z, 1.0, 0.45, 0, 0.95]),
];
const rowsOf = (id, F) => { const mine = EVENING_FURNITURE.filter(f => f[0] === id), names = new Set(mine.map(f => f[1])); return [...F.filter(f => !names.has(f[1])), ...mine]; };

// ------------------------------------------------------------------ procedural pictures (canvas, no downloads)
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
let s0 = 99; const rnd = (a = 0, b = 1) => { s0 = (s0 * 16807) % 2147483647; return a + (b - a) * s0 / 2147483647; };
// Persian rug: madder field, indigo and gold borders, a central medallion and scattered motifs
function persian(g, w, h) {
    g.fillStyle = '#6a1a1e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) { g.fillStyle = ['#7d2226', '#561317', '#83302a'][i % 3]; g.fillRect(rnd(0, w), rnd(0, h), 2, 2); }
    const band = (o, t, c) => { g.strokeStyle = c; g.lineWidth = t; g.strokeRect(o + t / 2, o + t / 2, w - 2 * o - t, h - 2 * o - t); };
    band(0, 10, '#2a1410'); band(10, 34, '#1d2442'); band(44, 5, '#c9a24a'); band(52, 14, '#7a2226'); band(66, 4, '#c9a24a');
    g.fillStyle = '#c9a24a'; for (let x = 30; x < w - 20; x += 26) { g.fillRect(x, 22, 8, 8); g.fillRect(x, h - 30, 8, 8); } for (let y = 30; y < h - 20; y += 26) { g.fillRect(22, y, 8, 8); g.fillRect(w - 30, y, 8, 8); }
    const cx = w / 2, cy = h / 2, dia = (r, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(cx, cy - r * 1.35); g.lineTo(cx + r, cy); g.lineTo(cx, cy + r * 1.35); g.lineTo(cx - r, cy); g.fill(); };
    dia(130, '#1d2442'); dia(112, '#c9a24a'); dia(104, '#8a2a2a'); dia(70, '#1d2442'); dia(30, '#e8d3a0');
    for (const [fx, fy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { g.fillStyle = '#1d2442'; g.beginPath(); g.moveTo(70 + fx * (w - 140), 70 + fy * (h - 140)); g.lineTo(70 + fx * (w - 140) + (fx ? -90 : 90), 70 + fy * (h - 140)); g.lineTo(70 + fx * (w - 140), 70 + fy * (h - 140) + (fy ? -110 : 110)); g.fill(); }
    for (let i = 0; i < 70; i++) { const x = rnd(80, w - 80), y = rnd(80, h - 80); if (Math.abs(x - cx) < 120 && Math.abs(y - cy) < 170) continue;
        g.fillStyle = ['#c9a24a', '#e8d3a0', '#1d2442', '#2f5a3a'][i % 4]; g.beginPath(); g.arc(x, y, rnd(3, 7), 0, TAU); g.fill(); }
}
// impressionist landscapes: a sea cliff with a meadow, and a lake under hills
function seascape(g, w, h) {
    let gr = g.createLinearGradient(0, 0, 0, h * 0.4); gr.addColorStop(0, '#9bb7d4'); gr.addColorStop(1, '#e6dcc8'); g.fillStyle = gr; g.fillRect(0, 0, w, h * 0.4);
    gr = g.createLinearGradient(0, h * 0.35, 0, h); gr.addColorStop(0, '#5f8fa8'); gr.addColorStop(1, '#2f6a6e'); g.fillStyle = gr; g.fillRect(0, h * 0.35, w, h);
    for (let i = 0; i < 900; i++) { g.fillStyle = ['#e9f1f0', '#7fb0b8', '#3d7480', '#a6c9c9'][i % 4]; g.globalAlpha = 0.6; g.fillRect(rnd(0, w), rnd(h * 0.36, h), rnd(4, 12), 2); } g.globalAlpha = 1;
    g.fillStyle = '#6f7b3c'; g.beginPath(); g.moveTo(0, h * 0.3); g.bezierCurveTo(w * 0.15, h * 0.25, w * 0.3, h * 0.4, w * 0.36, h * 0.62); g.lineTo(w * 0.42, h); g.lineTo(0, h); g.fill();
    for (let i = 0; i < 1400; i++) { const x = rnd(0, w * 0.4), y = rnd(h * 0.3, h); if (y < h * 0.3 + x * 0.9) continue; g.fillStyle = ['#9aa84a', '#c98a5a', '#5a6b2f', '#d8b080', '#b0587a'][i % 5]; g.fillRect(x, y, 3, 3); }
}
function lakescape(g, w, h) {
    let gr = g.createLinearGradient(0, 0, 0, h * 0.5); gr.addColorStop(0, '#f0c9a0'); gr.addColorStop(1, '#f6e3c6'); g.fillStyle = gr; g.fillRect(0, 0, w, h * 0.5);
    g.fillStyle = '#7c8a9c'; g.beginPath(); g.moveTo(0, h * 0.5); for (let x = 0; x <= w; x += 20) g.lineTo(x, h * 0.36 + Math.sin(x * 0.02) * 18 + rnd(0, 8)); g.lineTo(w, h * 0.5); g.fill();
    gr = g.createLinearGradient(0, h * 0.5, 0, h * 0.75); gr.addColorStop(0, '#d9b998'); gr.addColorStop(1, '#6f8ea0'); g.fillStyle = gr; g.fillRect(0, h * 0.5, w, h * 0.25);
    g.fillStyle = '#3f5a2c'; g.fillRect(0, h * 0.72, w, h);
    for (let i = 0; i < 1600; i++) { g.fillStyle = ['#56743a', '#2f4722', '#8aa050', '#c0a060'][i % 4]; g.fillRect(rnd(0, w), rnd(h * 0.7, h), 3, 3); }
    for (let k = 0; k < 3; k++) { const x = w * (0.15 + k * 0.33); g.fillStyle = '#2b3d20'; g.beginPath(); g.ellipse(x, h * 0.62, 26, 70, 0, 0, TAU); g.fill(); }
}

// ------------------------------------------------------------------ shared materials and geometry (cached on K)
function shared(K) {
    if (K.__evening) return K.__evening;
    const m = K.mat;
    m.velvetBurgundy ||= K.velvet('#6a1325');
    m.velvetRed ||= K.velvet('#8e1a20');
    m.velvetGold ||= K.velvet('#c99a4a');
    m.leather ||= new THREE.MeshStandardMaterial({ color: '#2b1913', roughness: 0.55, envMapIntensity: 0.4, name: 'leather_dark' });
    m.mirror ||= new THREE.MeshStandardMaterial({ color: '#cfd6d9', metalness: 1, roughness: 0.05, envMap: K.envGold, envMapIntensity: 0.75, name: 'mirror' });
    m.bottle ||= new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.08, metalness: 0.25, envMap: K.envGold, envMapIntensity: 0.8, name: 'bottle_glass' });
    m.barFront ||= new THREE.MeshStandardMaterial({ color: '#c9a56a', roughness: 0.42, metalness: 0.45, envMap: K.envGold, envMapIntensity: 0.6, name: 'bar_front' });
    m.glowCore ||= K.glow('#ffe0a8', 1.35);
    m.soundboard ||= new THREE.MeshStandardMaterial({ color: '#c99a5b', roughness: 0.5, name: 'piano_soundboard' });
    m.persian ||= new THREE.MeshStandardMaterial({ map: canvasTex(512, 768, persian), roughness: 1, envMapIntensity: 0.1, name: 'rug_persian' });
    const paint = draw => { const t = canvasTex(512, 352, draw); return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0.15, roughness: 0.8, name: 'painting' }); };
    m.paintSea ||= paint(seascape); m.paintLake ||= paint(lakescape);
    const np = g => g.index ? g.toNonIndexed() : g;
    // Parsons dining chair (tall upholstered back, rolled top, dark legs): seat centre at origin, front +z, seat top 0.47
    const body = [B(0.46, 0.09, 0.46, 0, 0.425, 0), B(0.46, 0.66, 0.08, 0, 0.8, -0.215),
        new THREE.CylinderGeometry(0.055, 0.055, 0.46, 10).rotateZ(Math.PI / 2).translate(0, 1.13, -0.225)].map(np);
    body[1].translate(0, -0.8, 0.215).rotateX(-0.1).translate(0, 0.8, -0.215);
    const legs = [[-0.2, 0.2], [0.2, 0.2], [-0.2, -0.2], [0.2, -0.2]].map(([x, z]) => np(B(0.045, 0.38, 0.045, x, 0.19, z)));
    // gilt Louis XVI side chair (medallion back) for the ballroom walls
    const gf = [B(0.48, 0.07, 0.46, 0, 0.395, 0), C(0.018, 0.02, 0.52, -0.2, 0.69, -0.21), C(0.018, 0.02, 0.52, 0.2, 0.69, -0.21),
        new THREE.TorusGeometry(0.17, 0.018, 5, 18).scale(1, 1.25, 1).translate(0, 0.71, -0.21),
        ...[[-0.2, 0.19], [0.2, 0.19], [-0.2, -0.19], [0.2, -0.19]].map(([x, z]) => C(0.022, 0.015, 0.36, x, 0.18, z))].map(np);
    const gp = [B(0.44, 0.07, 0.42, 0, 0.435, 0.01), new THREE.CylinderGeometry(0.17, 0.17, 0.035, 16).rotateX(Math.PI / 2).scale(1, 1.25, 1).translate(0, 0.71, -0.21)].map(np);
    K.__evening = {
        giltFrame: mergeGeometries(gf, false), giltPad: mergeGeometries(gp, false),
        chairBody: mergeGeometries(body, false), chairLegs: mergeGeometries(legs, false),
        candle: new THREE.CylinderGeometry(1, 1, 1, 8).translate(0, 0.5, 0),
        flame: new THREE.SphereGeometry(0.5, 6, 5).translate(0, 0.5, 0),
        bobeche: new THREE.CylinderGeometry(1, 0.55, 1, 10).translate(0, 0.5, 0),
        drop: new THREE.OctahedronGeometry(1, 0),
        rose: new THREE.IcosahedronGeometry(1, 0),
        leaf: new THREE.OctahedronGeometry(1, 0),
        tassel: new THREE.ConeGeometry(1, 1, 6).translate(0, -0.5, 0),
        shade: new THREE.CylinderGeometry(0.6, 1, 1, 10, 1, true).translate(0, 0.5, 0),
        bottle: L([[0, 0], [0.035, 0], [0.037, 0.2], [0.014, 0.26], [0.012, 0.33], [0, 0.335]], 6),
    };
    return K.__evening;
}

// per-room collector of repeated small parts; flushed to one InstancedMesh per kind
const bag = () => ({ candle: [], flame: [], bobeche: [], drop: [], rose: [], rosePink: [], roseWhite: [], leaf: [], tassel: [], shade: [], chair: [], gilt: [] });
function inst(geo, mat, mats, P, colors) {
    if (!mats.length) return;
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    mats.forEach((m, i) => im.setMatrixAt(i, m)); colors?.forEach((c, i) => im.setColorAt(i, c));
    im.userData.keep = true; P.add(im); return im;
}
function flush(K, b, P) {
    const S = shared(K), m = K.mat;
    inst(S.candle, m.porcelain, b.candle, P); inst(S.flame, m.flame, b.flame, P); inst(S.bobeche, m.gold, b.bobeche, P);
    inst(S.drop, m.crystal, b.drop, P); inst(S.rose, m.rose, b.rose, P); inst(S.rose, m.rosePink, b.rosePink, P); inst(S.rose, m.roseWhite, b.roseWhite, P);
    inst(S.leaf, m.leaf, b.leaf, P); inst(S.tassel, m.gold, b.tassel, P); inst(S.shade, m.shade, b.shade, P);
    inst(S.giltFrame, m.gold, b.gilt, P); inst(S.giltPad, m.velvetRed, b.gilt, P);
    inst(S.chairBody, m.leather, b.chair, P); inst(S.chairLegs, m.walnut, b.chair, P);
}
function candleAt(b, x, y, z, s = 1) {
    b.bobeche.push(TRS(x, y, z, 0, 0.055 * s, 0.025 * s, 0.055 * s));
    b.candle.push(TRS(x, y + 0.025 * s, z, 0, 0.017 * s, 0.19 * s, 0.017 * s));
    b.flame.push(TRS(x, y + 0.22 * s, z, 0, 0.022 * s, 0.06 * s, 0.022 * s));
}
const pendant = (b, x, y, z, r) => b.drop.push(TRS(x, y, z, 0, r, r * 2.3, r));
// a dome of roses (mostly red, pink and white accents) with a ring of leaves, its base centre at (x, y, z)
function bouquet(K, P, b, x, y, z, R, n = 30, tall = 0.85) {
    add(P, new THREE.SphereGeometry(R * 0.9, 8, 4, 0, TAU, 0, Math.PI / 2).scale(1, tall, 1).translate(x, y, z), K.mat.leaf);
    for (let i = 0; i < n; i++) {
        const t = Math.sqrt((i + 0.5) / n), a = i * 2.39996, r = R * 0.92 * t, h = R * tall * 0.95 * Math.sqrt(Math.max(0, 1 - t * t));
        (i % 5 === 2 ? b.roseWhite : i % 3 === 0 ? b.rosePink : b.rose).push(TRS(x + Math.cos(a) * r, y + h, z + Math.sin(a) * r, a, R * 0.2));
    }
    const nl = Math.round(n * 0.5);
    for (let i = 0; i < nl; i++) { const a = i / nl * TAU; b.leaf.push(TRSe(x + Math.cos(a) * R * 1.08, y + R * 0.04 * (i % 3), z + Math.sin(a) * R * 1.08, 0, -a, -0.4, R * 0.34, R * 0.05, R * 0.14)); }
}

// ------------------------------------------------------------------ shaded brass chandelier (reference: white shades on S-arms, frosted bowl, a few drops)
function chandelier(K, P, b, x, z, ceil, s, chain, n1 = 8, n2 = 0) {
    const m = K.mat, yT = ceil - chain, H = yT - 1.0 * s;
    lathe([[0, -0.12 * s], [0.06 * s, -0.12 * s], [0.2 * s, -0.06 * s], [0.22 * s, 0], [0, 0]], 12, m.gold, P).position.set(x, ceil - 0.002, z);
    cyl(0.015 * s, 0.015 * s, chain, 5, m.gold, x, ceil - chain / 2, z, P);
    lathe([[0, 0], [0.05, 0], [0.09, 0.06], [0.04, 0.16], [0.03, 0.45], [0.07, 0.55], [0.03, 0.66], [0.025, 1.0], [0, 1.0]].map(([r, h]) => [r * s, h * s]), 12, m.gold, P).position.set(x, H - 0.1 * s, z);
    add(P, L([[0, -0.16 * s], [0.12 * s, -0.14 * s], [0.22 * s, -0.05 * s], [0.25 * s, 0], [0, 0]], 16).translate(x, H - 0.1 * s, z), m.shade);
    add(P, new THREE.TorusGeometry(0.25 * s, 0.018 * s, 4, 24).rotateX(Math.PI / 2).translate(x, H - 0.1 * s, z), m.gold);
    const tier = (n, R, y0, off) => {
        for (let k = 0; k < n; k++) {
            const a = (k + off) / n * TAU, c = Math.cos(a), sn = Math.sin(a), tip = V(x + c * R, y0 + 0.12 * s, z + sn * R);
            const pts = [[0.05 * s, y0], [0.45 * R, y0 - 0.13 * s], [0.85 * R, y0 - 0.06 * s], [R, y0 + 0.1 * s]].map(([r, h]) => V(x + c * r, h, z + sn * r));
            add(P, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 6, 0.016 * s, 4, false), m.gold);
            candleAt(b, tip.x, tip.y, tip.z, 0.6 * s);
            b.shade.push(TRS(tip.x, tip.y + 0.1 * s, tip.z, 0, 0.1 * s, 0.14 * s, 0.1 * s));
            pendant(b, tip.x, tip.y - 0.07 * s, tip.z, 0.02 * s);
        }
    };
    tier(n1, 0.55 * s, H, 0);
    if (n2) tier(n2, 0.32 * s, H + 0.42 * s, 0.5);
    for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; pendant(b, x + Math.cos(a) * 0.25 * s, H - 0.16 * s, z + Math.sin(a) * 0.25 * s, 0.018 * s); }
    pendant(b, x, H - 0.3 * s, z, 0.04 * s);
    return H;
}

// ------------------------------------------------------------------ arched wall mirror with gilt frame (restaurant)
function archShape(w, h, y0 = 0, path = new THREE.Shape()) {
    path.moveTo(-w / 2, y0); path.lineTo(w / 2, y0); path.lineTo(w / 2, y0 + h - w / 2); path.absarc(0, y0 + h - w / 2, w / 2, 0, Math.PI, false); path.lineTo(-w / 2, y0); return path;
}
function mirror(K, P, x, z, ry, w, y0, h) {
    const m = K.mat, g = new THREE.Group(); g.position.set(x, y0, z); g.rotation.y = ry; P.add(g);
    add(g, new THREE.ShapeGeometry(archShape(w, h), 12).translate(0, 0, 0.03), m.mirror);
    const fr = archShape(w + 0.2, h + 0.15, -0.05); fr.holes.push(archShape(w, h, 0, new THREE.Path()));
    add(g, new THREE.ExtrudeGeometry(fr, { depth: 0.06, bevelEnabled: false, curveSegments: 12 }), m.gold);
    add(g, B(0.3, 0.18, 0.05, 0, h + 0.17, 0.03), m.gold);
}

// ------------------------------------------------------------------ camelback settee (red velvet, dark carved frame) on a FURNITURE row, seat facing (fx, fz)
function settee(K, P, x, z, len, fx, fz) {
    const m = K.mat, g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yawOf(fx, fz); P.add(g);
    const W = len;
    for (const [lx, lz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) add(g, C(0.03, 0.02, 0.26, lx * (W / 2 - 0.1), 0.13, lz * 0.3), m.walnut);
    add(g, B(W - 0.06, 0.12, 0.74, 0, 0.32, -0.02), m.walnut);                               // carved apron
    add(g, B(W - 0.24, 0.1, 0.62, 0, 0.42, 0.04), m.velvetRed);                              // cushion top 0.47
    // camelback: humped outline, velvet inside a walnut rail
    const back = (w, top, hump) => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0.38); s.lineTo(w / 2, 0.38); s.lineTo(w / 2, top - 0.18);
        s.bezierCurveTo(w / 4, top - 0.12, w / 6, top + hump, 0, top + hump); s.bezierCurveTo(-w / 6, top + hump, -w / 4, top - 0.12, -w / 2, top - 0.18); s.lineTo(-w / 2, 0.38); return s; };
    add(g, new THREE.ExtrudeGeometry(back(W - 0.02, 0.95, 0.14), { depth: 0.05, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -0.4), m.walnut);
    add(g, new THREE.ExtrudeGeometry(back(W - 0.14, 0.9, 0.12), { depth: 0.08, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -0.36), m.velvetRed);
    for (const sx of [-1, 1]) {   // rolled arms
        add(g, B(0.12, 0.22, 0.6, sx * (W / 2 - 0.08), 0.52, 0.0), m.velvetRed);
        add(g, new THREE.CylinderGeometry(0.075, 0.075, 0.64, 10).rotateX(Math.PI / 2).translate(sx * (W / 2 - 0.08), 0.66, 0.0), m.velvetRed);
        add(g, new THREE.CylinderGeometry(0.078, 0.078, 0.03, 10).rotateX(Math.PI / 2).translate(sx * (W / 2 - 0.08), 0.66, 0.33), m.walnut);
    }
}
// small dark side table with cabriole legs and a gilt bud vase of roses (reference: beside every settee)
function sideTable(K, P, b, x, z, ry = 0) {
    const m = K.mat, g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; P.add(g); g.updateMatrix();
    add(g, B(0.62, 0.035, 0.42, 0, 0.6, 0), m.walnut); add(g, B(0.54, 0.08, 0.34, 0, 0.545, 0), m.walnut);
    for (const [lx, lz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(lx * 0.25, 0.53, lz * 0.15), V(lx * 0.22, 0.3, lz * 0.13), V(lx * 0.25, 0.08, lz * 0.16), V(lx * 0.28, 0.01, lz * 0.18)]), 5, 0.02, 4), m.walnut);
    add(g, L([[0, 0], [0.05, 0], [0.05, 0.02], [0.02, 0.05], [0.055, 0.14], [0.03, 0.24], [0.022, 0.3], [0.04, 0.33], [0, 0.32]], 10).translate(0, 0.618, 0), m.gold);
    const p = W2(g, 0, 0.95, 0); for (let i = 0; i < 5; i++) { const a = i * 2.4; (i ? b.rose : b.roseWhite).push(TRS(p.x + Math.cos(a) * 0.04 * (i ? 1 : 0), p.y + (i ? 0 : 0.03), p.z + Math.sin(a) * 0.04 * (i ? 1 : 0), a, 0.035)); }
}

// ------------------------------------------------------------------ grand piano on the FURNITURE piano row, bench under PIANO_01
function piano(K, P, b, row) {
    const [, , x, z, hx, hz] = row, m = K.mat, front = z + hz, hw = hx - 0.02, Lc = 2 * hz - 0.02;   // keyboard faces south (+z), tail north
    const g = new THREE.Group(); g.position.set(x, 0, front); P.add(g);
    const sh = new THREE.Shape(); sh.moveTo(-hw, -0.22); sh.lineTo(hw, -0.22); sh.lineTo(hw, -0.75);
    sh.bezierCurveTo(hw, -1.35, 0.05, -1.45, -0.05, -2.0); sh.bezierCurveTo(-0.15, -Lc + 0.13, -0.35, -Lc, -0.6, -Lc); sh.quadraticCurveTo(-hw, -Lc, -hw, -Lc + 0.18); sh.lineTo(-hw, -0.22);
    const outer = sh.getPoints(12), cx = outer.reduce((a, p) => a + p.x, 0) / outer.length, cz = outer.reduce((a, p) => a + p.y, 0) / outer.length;
    const scaled = k => outer.map(p => new THREE.Vector2(cx + (p.x - cx) * k, cz + (p.y - cz) * k));
    const slab = (shape, y0, y1, mat) => add(g, new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, y1, 0), mat);
    slab(new THREE.Shape(outer), 0.62, 0.86, m.blackLacquer);
    const rim = new THREE.Shape(outer); rim.holes.push(new THREE.Path(scaled(0.93))); slab(rim, 0.86, 0.98, m.blackLacquer);
    const up = (pts, y) => new THREE.ShapeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p.x, -p.y)))).rotateX(-Math.PI / 2).translate(0, y, 0);
    add(g, up(scaled(0.93), 0.865), m.soundboard); add(g, up(scaled(0.78), 0.885), m.gold);
    const lid = new THREE.Group(); lid.position.set(-hw, 0.98, 0); lid.rotation.z = 0.42; g.add(lid);
    add(lid, new THREE.ExtrudeGeometry(new THREE.Shape(outer.map(p => new THREE.Vector2(p.x + hw, Math.min(p.y, -0.6)))), { depth: 0.02, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 0.02, 0), m.blackLacquer);
    add(g, C(0.012, 0.012, 0.56, 0.45, 0.98 + 0.28, -1.2, 6), m.blackLacquer);
    add(g, B(2 * hw, 0.08, 0.22, 0, 0.64, -0.11), m.blackLacquer);
    for (const sx of [-1, 1]) add(g, B(0.07, 0.18, 0.22, sx * (hw - 0.035), 0.69, -0.11), m.blackLacquer);
    add(g, B(2 * hw - 0.16, 0.022, 0.15, 0, 0.691, -0.095), m.porcelain);
    add(g, B(2 * hw - 0.16, 0.12, 0.03, 0, 0.76, -0.205), m.blackLacquer);
    add(g, new THREE.BoxGeometry(0.7, 0.28, 0.02).rotateX(-0.25).translate(0, 1.12, -0.42), m.blackLacquer);
    const keys = [], kw = (2 * hw - 0.16) / 52;
    for (let i = 0; i < 51; i++) if ([0, 1, 3, 4, 5].includes((i + 5) % 7)) keys.push(TRS(x - hw + 0.08 + (i + 1) * kw, 0.708, front - 0.125, 0, 1));
    inst(new THREE.BoxGeometry(kw * 0.55, 0.014, 0.09), m.blackLacquer, keys, P);
    for (const [lx, lz] of [[-0.6, -0.42], [0.6, -0.42], [-0.42, -Lc + 0.4]]) { add(g, C(0.07, 0.05, 0.6, lx, 0.32, lz, 12), m.blackLacquer); add(g, C(0.05, 0.05, 0.03, lx, 0.015, lz, 10), m.brass); }
    add(g, B(0.18, 0.56, 0.04, 0, 0.33, -0.55), m.blackLacquer);
    for (const px of [-0.06, 0, 0.06]) add(g, B(0.025, 0.015, 0.12, px, 0.07, -0.48), m.brass);
    const bz = 0.42;
    add(g, B(0.8, 0.05, 0.34, 0, 0.475, bz), m.velvetRed); add(g, B(0.84, 0.06, 0.36, 0, 0.42, bz), m.blackLacquer);
    for (const [lx, lz] of [[-0.36, -0.14], [0.36, -0.14], [-0.36, 0.14], [0.36, 0.14]]) add(g, C(0.025, 0.02, 0.39, lx, 0.195, bz + lz), m.blackLacquer);
    add(g, C(0.05, 0.07, 0.04, 0.6, 1.0, -0.4, 12), m.gold); add(g, C(0.015, 0.02, 0.22, 0.6, 1.13, -0.4), m.gold);
    candleAt(b, x + 0.6, 1.24, front - 0.4);
}

// ------------------------------------------------------------------ 07 ballroom (reference CAM_B1)
// Focal point: the inlaid dance circle under three chandeliers, the red stage curtain beyond it.
export const BALLROOM_STAGE = { x0: 7.6, z0: -40, x1: 10, z1: -28, h: 0.8 };   // = raw.js RAISED ['07', 7.6, -40, 10, -28, 0.8]
function ballroom(K, P, F) {
    shared(K); const m = K.mat, b = bag(), r = roomById('07'), row = n => F.find(f => f[1] === n);
    for (const z of [-27, -34, -41]) { const y = chandelier(K, P, b, 0, z, r.h, 1.5, 2.2, 10, 6); light(P, 0, y, z, 1.5, 13); }
    // dance-floor medallion inlay at DANCE_Center (0,-34): marble compass in a gilt ring, set in the parquet
    const inlay = (geo, mat, y) => { geo.rotateX(-Math.PI / 2); const p = geo.attributes.position, uv = [];
        for (let i = 0; i < p.count; i++) uv.push(p.getX(i), p.getZ(i)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); add(P, geo.translate(0, y, -34), mat); };
    const star = (n, R, ri, rot) => { const s = new THREE.Shape(); for (let k = 0; k < 2 * n; k++) { const a = rot + k / (2 * n) * TAU, rr = k % 2 ? ri : R; k ? s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } return s; };
    inlay(new THREE.RingGeometry(5.4, 5.55, 96), m.gold, 0.006); inlay(new THREE.RingGeometry(3.6, 3.75, 96), m.gold, 0.006);
    inlay(new THREE.CircleGeometry(3.6, 96), m.marbleIvory, 0.004);
    inlay(new THREE.ShapeGeometry(star(8, 3.4, 0.9, -Math.PI / 2)), m.marbleBlack, 0.008);
    inlay(new THREE.ShapeGeometry(star(8, 2.4, 0.8, -Math.PI / 2 + Math.PI / 8)), m.marbleRose, 0.011);
    inlay(new THREE.CircleGeometry(0.85, 48), m.gold, 0.014); inlay(new THREE.CircleGeometry(0.77, 48), m.marbleIvory, 0.016);
    { const hs = new THREE.Shape(); hs.moveTo(0, -0.5); hs.bezierCurveTo(-0.15, -0.35, -0.55, -0.1, -0.55, 0.18); hs.bezierCurveTo(-0.55, 0.45, -0.2, 0.55, 0, 0.32);
        hs.bezierCurveTo(0.2, 0.55, 0.55, 0.45, 0.55, 0.18); hs.bezierCurveTo(0.55, -0.1, 0.15, -0.35, 0, -0.5); inlay(new THREE.ShapeGeometry(hs, 12).scale(0.9, 0.9, 1), m.marbleRose, 0.019); }
    // stage: polished wood deck with two full-width steps (FURNITURE stage_step_1/2), red velvet curtain and scalloped valance
    const { x0: sx0, z0: sz0, x1: sx1, z1: sz1, h: sh } = BALLROOM_STAGE, scz = (sz0 + sz1) / 2, sL = sz1 - sz0;
    box(sx1 - sx0, sh - 0.01, sL, m.walnut, (sx0 + sx1) / 2, (sh - 0.01) / 2, scz, P);
    P.add(flat(rectPoly(sx0, sz0, sx1, sz1), sh, m.parquetDark));
    box(0.06, 0.05, sL + 0.02, m.gold, sx0 + 0.02, sh - 0.025, scz, P);
    for (const [k, xa, xb] of [[1, sx0 - 0.8, sx0 - 0.4], [2, sx0 - 0.4, sx0]]) {
        const top = sh * k / 3; box(xb - xa, top, sL, m.walnut, (xa + xb) / 2, top / 2, scz, P);
        P.add(flat(rectPoly(xa, sz0, xb, sz1), top + 0.002, m.parquetDark)); box(0.04, 0.03, sL, m.gold, xa + 0.02, top - 0.015, scz, P);
    }
    { const cg = new THREE.PlaneGeometry(sL - 0.3, 7.4, 120, 1), p = cg.attributes.position;
        for (let i = 0; i < p.count; i++) p.setZ(i, 0.07 * Math.sin(p.getX(i) * TAU / 0.4));
        cg.computeVertexNormals(); cg.rotateY(-Math.PI / 2).translate(r.x1 - 0.2, sh + 3.7, scz); add(P, cg, m.velvetRed);
        // scalloped valance across the top (local x along the wall), gold fringe beneath, gold rope tie-back arcs on the curtain
        const W = sL - 0.1, n = 6, span = (W - 0.6) / n, v = new THREE.Shape(); v.moveTo(-W / 2, 0.9); v.lineTo(-W / 2, -0.6); v.lineTo(-W / 2 + 0.3, 0);
        for (let k = 0; k < n; k++) { const xa = -W / 2 + 0.3 + k * span; v.quadraticCurveTo(xa + span / 2, -0.5, xa + span, 0); }
        v.lineTo(W / 2, -0.6); v.lineTo(W / 2, 0.9); v.lineTo(-W / 2, 0.9);
        const val = new THREE.ExtrudeGeometry(v, { depth: 0.05, bevelEnabled: false, curveSegments: 8 }), fr = val.clone();
        add(P, val.rotateY(-Math.PI / 2).translate(r.x1 - 0.08, sh + 7.0, scz), m.velvetRed);
        add(P, fr.scale(1, 1, 0.3).rotateY(-Math.PI / 2).translate(r.x1 - 0.1, sh + 6.94, scz), m.gold);
        box(0.08, 0.08, W + 0.1, m.gold, r.x1 - 0.12, sh + 7.95, scz, P);
        for (let k = 0; k <= n; k++) b.tassel.push(TRS(r.x1 - 0.12, sh + 7.0 - (k === 0 || k === n ? 0.6 : 0), sz1 - 0.05 - 0.3 - k * span, 0, 0.04, 0.2, 0.04));
        for (const s of [-1, 1]) { const zc = scz + s * (sL / 2 - 1.3);   // a swagged rope from the valance to a tie-back on each side
            add(P, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(r.x1 - 0.32, sh + 6.4, zc - s * 1.6), V(r.x1 - 0.34, sh + 4.4, zc - s * 0.8), V(r.x1 - 0.32, sh + 1.4, zc)]), 16, 0.025, 4), m.gold);
            b.tassel.push(TRS(r.x1 - 0.32, sh + 1.38, zc, 0, 0.05, 0.3, 0.05)); }
    }
    // piano by the stage, settees with side tables along the walls (reference), a pair of benches by the restaurant arch
    piano(K, P, b, row('piano'));
    for (const [name, fx] of [['settee_W1', 1], ['settee_W2', 1], ['settee_E', -1], ['settee_W3', 1], ['settee_E2', -1]]) {
        const s = row(name); if (!s) continue; const [, , x, z, hx, hz] = s; settee(K, P, x, z, 2 * Math.max(hx, hz), fx, 0);
    }
    for (const name of ['sidetable_W1', 'sidetable_W2', 'sidetable_W3', 'sidetable_E', 'sidetable_E2']) { const s = row(name); if (s) sideTable(K, P, b, s[2], s[3], Math.PI / 2); }
    light(P, 4.8, 1.4, -42.3, 0.3, 4);
    // gilt arched mirrors in the piers: above the settees on the long walls, above the consoles on the end walls
    for (const z of [-43.33, -29.33, -24.67]) mirror(K, P, r.x0 + 0.002, z, Math.PI / 2, 1.2, 1.35, 4.4);
    for (const z of [-42.2, -25.77]) mirror(K, P, r.x1 - 0.002, z, -Math.PI / 2, 1.2, 1.35, 4.4);
    for (const s of F.filter(f => /^console_/.test(f[1]))) { const north = s[3] < -34;
        consoleTable(K, P, b, s[2], north ? r.z0 : r.z1, 0, north ? 1 : -1, m.marbleRose);
        mirror(K, P, s[2], north ? r.z0 + 0.002 : r.z1 - 0.002, north ? 0 : Math.PI, 1.2, 1.55, 4.2); }
    for (const s of F.filter(f => /^palm_/.test(f[1]))) palm(K, P, s[2], s[3], 1.15);
    for (const s of F.filter(f => /^flowers_/.test(f[1]))) flowerStand(K, P, b, s[2], s[3]);
    for (const s of F.filter(f => /^torchere_/.test(f[1]))) torchere(K, P, b, s[2], s[3]);
    for (const s of F.filter(f => /^chair_/.test(f[1]))) b.gilt.push(TRS(s[2], 0, s[3], s[3] > -21 ? Math.PI : Math.PI / 2));   // backs to the wall
    flush(K, b, P);
}

// ------------------------------------------------------------------ restaurant pieces
// gold curtains on a brass rod with finials, tied back low (reference CAM_D4/D5); face = [x, z, nx, nz] on the inner wall face
function curtains(K, P, b, face, o, outer = 0.3, over = 0.28) {
    const m = K.mat, g = onWall(P, face[0], face[1], face[2], face[3]), head = o.sill + o.h, top = head + 0.35, pw = outer + over, xo = o.w / 2 + outer, tie = 1.35;
    for (const s of [-1, 1]) {
        const geo = new THREE.PlaneGeometry(pw, top - 0.02, 10, 8), p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) {
            const x = p.getX(i), y = p.getY(i) + (top - 0.02) / 2 + 0.02, u = s > 0 ? 0.5 - x / pw : x / pw + 0.5;
            const k = y > tie ? 0.34 + 0.66 * Math.pow((y - tie) / (top - tie), 0.8) : 0.34 + 0.32 * (tie - y) / tie;
            p.setXYZ(i, s * (xo - u * pw * k), y, 0.075 + (0.016 + 0.03 * (1 - k)) * Math.sin(u * 3 * TAU) + 0.02 * (1 - k));
        }
        geo.computeVertexNormals(); add(g, geo, m.velvetGold);
        add(g, new THREE.TorusGeometry(0.5, 0.06, 4, 14).rotateX(Math.PI / 2).scale(pw * 0.38, 0.5, 0.15).translate(s * (xo - pw * 0.17), tie, 0.09), m.brass);
        add(g, new THREE.SphereGeometry(0.035, 8, 6).translate(s * (xo + 0.12), top + 0.06, 0.1), m.brass);
    }
    add(g, new THREE.CylinderGeometry(0.018, 0.018, 2 * xo + 0.24, 8).rotateZ(Math.PI / 2).translate(0, top + 0.06, 0.1), m.brass);
}
// brass two-candle sconce (no shades, candle bulbs) on a wall; returns its light position
function sconce(K, P, b, x, z, nx, nz, y = 2.4) {
    const m = K.mat, g = onWall(P, x, z, nx, nz);
    add(g, B(0.1, 0.3, 0.025, 0, y, 0.012), m.brass);
    for (const s of [-1, 1]) {
        add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, y - 0.08, 0.03), V(s * 0.08, y - 0.12, 0.12), V(s * 0.15, y - 0.02, 0.16)]), 5, 0.012, 4), m.brass);
        const p = W2(g, s * 0.15, y, 0.16); candleAt(b, p.x, p.y - 0.02, p.z, 0.7);
    }
    const c = W2(g, 0, y + 0.1, 0.18); light(P, c.x, c.y, c.z, 0.3, 5);
}
// a framed landscape in a heavy gilt frame
function painting(K, P, x, z, nx, nz, w, h, y, mat) {
    const g = onWall(P, x, z, nx, nz), m = K.mat;
    add(g, new THREE.PlaneGeometry(w, h).translate(0, y, 0.045), mat);
    for (const [bw, bh, bx, by] of [[w + 0.24, 0.12, 0, h / 2 + 0.06], [w + 0.24, 0.12, 0, -h / 2 - 0.06], [0.12, h, -w / 2 - 0.06, 0], [0.12, h, w / 2 + 0.06, 0]]) add(g, B(bw, bh, 0.07, bx, y + by, 0.035), m.gold);
}
// bottle cabinet (reference: walnut case, open shelves of bottles, lit top, dark mirrored back), against a wall
function cabinet(K, P, b, x, z, nx, nz, w = 1.7, hgt = 2.7, d = 0.4) {
    const m = K.mat, g = onWall(P, x, z, nx, nz);
    add(g, B(w, 0.9, d, 0, 0.45, d / 2), m.walnut);
    add(g, B(w - 0.1, 1.7, 0.02, 0, 1.75, 0.02), m.mirror);
    for (const s of [-1, 1]) add(g, B(0.06, hgt, d, s * (w / 2 - 0.03), hgt / 2, d / 2), m.walnut);
    add(g, B(w + 0.12, 0.16, d + 0.08, 0, hgt - 0.02, d / 2 + 0.02), m.walnut); add(g, B(w + 0.14, 0.03, d + 0.1, 0, hgt - 0.11, d / 2 + 0.03), m.gold);
    add(g, B(w - 0.14, 0.03, 0.03, 0, hgt - 0.17, d - 0.05), m.glowCore);
    const cols = ['#1f4a2a', '#5a0f1c', '#cfd8d0', '#7a3d10', '#2b2b22', '#a86a1e'].map(c => new THREE.Color(c)), M = [], cl = []; let n = 0;
    for (const y of [0.9, 1.35, 1.8, 2.25]) {
        if (y > 0.9) add(g, B(w - 0.14, 0.025, d - 0.06, 0, y - 0.0125, d / 2), m.walnut);
        for (let i = 0; i < 9; i++) { const p = W2(g, -w / 2 + 0.16 + i * (w - 0.32) / 8, y, d / 2); M.push(TRS(p.x, p.y, p.z, 0, 1, 0.8 + ((n * 7) % 4) * 0.08, 1)); cl.push(cols[(n * 5 + i) % cols.length]); n++; }
    }
    inst(shared(K).bottle, m.bottle, M, P, cl);
    const c = W2(g, 0, hgt - 0.3, d + 0.1); light(P, c.x, c.y, c.z, 0.3, 4);
}
// a table for two (decor, no anchors) or the guest tables' settings
function placeSetting(T, tx, tz, dx, dz) {
    const a = Math.atan2(dz, dx), px = tx + dx * 0.55, pz = tz + dz * 0.55;
    T.charger.push(TRS(px, 0, pz)); T.plate.push(TRS(px, 0, pz));
    T.glass.push(TRS(tx + Math.cos(a - 0.42) * 0.6, 0, tz + Math.sin(a - 0.42) * 0.6));
}

// ------------------------------------------------------------------ 08 restaurant "Le Cœur" (reference CAM_D1, D4, D5)
// Focal point: the couple's table at (-27,-37) (built by gameplay/couple-table.js) on a Persian rug under the largest chandelier.
function restaurant(K, P, F) {
    const S = shared(K), m = K.mat, b = bag(), r = roomById('08'), row = n => F.find(f => f[1] === n);
    const guest = F.filter(f => /^table_\d/.test(f[1])), decor = F.filter(f => /^table_d/.test(f[1]));
    // floor-length linen with soft folds at the hem (top 0.78 = DINE anchor height)
    const cloth = (() => { const g = L([[0, 0.78], [0.8, 0.78], [0.825, 0.765], [0.835, 0.6], [0.86, 0.15], [0.875, 0.004]].reverse(), 40), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) { const px = p.getX(i), pz = p.getZ(i), y = p.getY(i), rr = Math.hypot(px, pz); if (rr < 0.82) continue;
            const k = 1 + 0.022 * (0.78 - y) / 0.78 * Math.sin(Math.atan2(pz, px) * 14) / rr; p.setX(i, px * k); p.setZ(i, pz * k); }
        g.computeVertexNormals(); return g; })();
    const charger = C(0.16, 0.16, 0.006, 0, 0.783, 0, 20), plate = C(0.135, 0.12, 0.012, 0, 0.792, 0, 20);
    const glass = L([[0, 0], [0.035, 0], [0.035, 0.004], [0.006, 0.012], [0.005, 0.1], [0.03, 0.12], [0.04, 0.17], [0.036, 0.22]], 10).translate(0, 0.78, 0);
    const stick = L([[0, 0], [0.05, 0], [0.045, 0.02], [0.016, 0.05], [0.011, 0.15], [0.022, 0.19], [0.026, 0.22], [0, 0.22]], 10);
    const bowl = L([[0, 0], [0.05, 0], [0.04, 0.02], [0.06, 0.05], [0.09, 0.09], [0.095, 0.1]], 12);
    const T = { cloth: [], charger: [], plate: [], glass: [], stick: [], bowl: [] };
    const table = (tx, tz, dirs) => {
        T.cloth.push(TRS(tx, 0, tz)); T.bowl.push(TRS(tx, 0.78, tz)); bouquet(K, P, b, tx, 0.86, tz, 0.11, 14, 0.8);
        for (const s of [-1, 1]) { T.stick.push(TRS(tx + s * 0.24, 0.78, tz)); candleAt(b, tx + s * 0.24, 1.0, tz); }
        light(P, tx, 1.35, tz, 0.35, 5);
        for (const [dx, dz] of dirs) { placeSetting(T, tx, tz, dx, dz); b.chair.push(TRS(tx + dx * 1.11, 0, tz + dz * 1.11, yawOf(-dx, -dz))); }   // chair under SEAT_Dine_<table>_k, set back 6 cm
    };
    for (const [, , tx, tz] of guest) table(tx, tz, [[1, 0], [-1, 0], [0, 1], [0, -1]]);
    for (const [, , tx, tz] of decor) table(tx, tz, [[0, 1], [0, -1]]);   // tables for two, chairs north and south
    inst(cloth, m.linen, T.cloth, P); inst(charger, m.gold, T.charger, P); inst(plate, m.porcelain, T.plate, P);
    inst(glass, m.glass, T.glass, P); inst(stick, m.gold, T.stick, P); inst(bowl, m.porcelain, T.bowl, P);
    // chandeliers on the long axis; the largest over the couple's table
    for (const [x, s, n1, n2, pw] of [[-35, 0.9, 8, 0, 0.8], [-27, 1.15, 10, 5, 1.2], [-19, 0.9, 8, 0, 0.8]]) { const y = chandelier(K, P, b, x, -37, r.h, s, 0.9, n1, n2); light(P, x, y, -37, pw, 9); }
    // Persian rugs: a long one under the couple's table, two in the aisles between the guest tables
    const rug = (x, z, w, d, ry = 0) => add(P, new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).rotateY(ry).translate(x, 0.005, z), m.persian);
    rug(-27, -37, 3.6, 6.2, Math.PI / 2); rug(-35, -37, 2.2, 3.2); rug(-19, -37, 2.2, 3.2);
    // gold curtains at every window
    for (const o of WINDOWS.filter(w => w.room === '08')) {
        const [x, z] = o.at, face = Math.abs(x - (r.x0 - WALL_T / 2)) < 0.05 ? [r.x0, z, 1, 0] : Math.abs(z - (r.z0 - WALL_T / 2)) < 0.05 ? [x, r.z0, 0, 1] : [x, r.z1, 0, -1];
        curtains(K, P, b, face, o);
    }
    // the bar on the west end wall (FURNITURE 'bar'): two bottle cabinets in the outer piers, a mirror in the middle one,
    // a long counter 1.1 m off the wall (bartender's aisle behind), five stools, three globe pendants over it
    const [, , bx, bz, bhx, bhz] = row('bar'), cx1 = bx + bhx - 0.55, cx0 = cx1 - 0.6, czA = bz - bhz + 1.2, czB = bz + bhz - 1.2;   // counter x range, z range
    for (const z of [-41.5, -32.5]) cabinet(K, P, b, r.x0 + 0.002, z, 1, 0);
    mirror(K, P, r.x0 + 0.002, -37, Math.PI / 2, 0.9, 1.3, 2.6);
    { const cl = czB - czA, cz = (czA + czB) / 2, xm = (cx0 + cx1) / 2;
        box(0.58, 1.0, cl - 0.06, m.walnut, xm + 0.02, 0.55, cz, P);
        box(0.04, 0.9, cl - 0.1, m.barFront, cx1 + 0.02, 0.55, cz, P);
        box(0.06, 0.1, cl, m.marbleBlack, cx1 + 0.02, 0.05, cz, P);
        box(0.7, 0.05, cl + 0.1, m.walnut, xm + 0.04, 1.075, cz, P); box(0.04, 0.05, cl + 0.12, m.gold, cx1 + 0.08, 1.075, cz, P);
        for (let k = 0; k <= 6; k++) box(0.02, 0.86, 0.025, m.gold, cx1 + 0.045, 0.55, czA + 0.03 + k * (cl - 0.06) / 6, P);
        add(P, new THREE.CylinderGeometry(0.02, 0.02, cl - 0.2, 8).rotateX(Math.PI / 2).translate(cx1 + 0.16, 0.2, cz), m.brass);
        const stool = L([[0, 0], [0.19, 0], [0.19, 0.02], [0.04, 0.05], [0.03, 0.68], [0.05, 0.7], [0, 0.7]], 10);
        for (let k = 0; k < 5; k++) { const z = czA + 0.6 + k * (cl - 1.2) / 4, sx = cx1 + 0.3;
            add(P, stool.clone().translate(sx, 0, z), m.walnut); add(P, C(0.19, 0.19, 0.08, sx, 0.74, z, 14), m.leather);
            add(P, new THREE.TorusGeometry(0.14, 0.012, 4, 16).rotateX(Math.PI / 2).translate(sx, 0.3, z), m.brass); }
        for (const z of [cz - 3, cz, cz + 3]) { add(P, C(0.006, 0.006, r.h - 2.85, xm, (r.h + 2.85) / 2, z, 4), m.brass); add(P, new THREE.SphereGeometry(0.13, 12, 8).translate(xm, 2.72, z), m.glowCore); light(P, xm, 2.6, z, 0.5, 5); }
        // on the counter: champagne in a silver bucket, coupes, a little gilt candelabrum
        lathe([[0, 0], [0.09, 0], [0.11, 0.2], [0.115, 0.22], [0, 0.21]], 14, m.silver, P).position.set(xm, 1.1, cz - 1.6);
        inst(S.bottle, m.bottle, [TRS(xm, 1.18, cz - 1.6, 0, 1.05)], P, [new THREE.Color('#1f4a2a')]);
        for (const dz of [-1.15, -1.0, 1.0, 1.15]) add(P, L([[0, 0], [0.04, 0], [0.005, 0.01], [0.005, 0.1], [0.05, 0.11], [0.055, 0.14]], 10).translate(xm, 1.1, cz + dz), m.glass);
        add(P, C(0.05, 0.07, 0.03, xm, 1.115, cz + 1.6, 10), m.gold); add(P, C(0.012, 0.016, 0.24, xm, 1.25, cz + 1.6), m.gold);
        for (const s of [-1, 0, 1]) candleAt(b, xm, 1.37 + (s ? 0 : 0.06), cz + 1.6 + s * 0.12, 0.8);
    }
    // brass candle sconces and landscape paintings in the piers of the long walls, alternating (reference CAM_D5)
    for (const [x, kind] of [[-34.8, 'p'], [-29.9, 's'], [-24.1, 's'], [-19.2, 'p']]) kind === 's' ? sconce(K, P, b, x, r.z0 + 0.002, 0, 1) : painting(K, P, x, r.z0 + 0.002, 0, 1, 1.9, 1.3, 2.75, x < -27 ? m.paintSea : m.paintLake);
    for (const [x, kind] of [[-34.8, 's'], [-29.6, 'p'], [-24.4, 'p'], [-19.2, 's']]) kind === 's' ? sconce(K, P, b, x, r.z1 - 0.002, 0, -1) : painting(K, P, x, r.z1 - 0.002, 0, -1, 1.9, 1.3, 2.75, x < -27 ? m.paintLake : m.paintSea);
    for (const z of [-42.6, -31.4]) sconce(K, P, b, r.x1 - 0.002, z, -1, 0);
    // roses on black marble pedestals flanking the lake door (north)
    for (const x of [-29.15, -24.85]) { const z = row('rose_pedestal_W')?.[3] ?? -45.5;
        lathe([[0, 0], [0.2, 0], [0.2, 0.08], [0.13, 0.14], [0.11, 0.9], [0.17, 0.97], [0.18, 1.02], [0, 1.02]], 14, m.marbleBlack, P).position.set(x, 0, z);
        lathe([[0, 0], [0.06, 0], [0.05, 0.04], [0.1, 0.12], [0.15, 0.2], [0.14, 0.22]], 14, m.gold, P).position.set(x, 1.02, z);
        bouquet(K, P, b, x, 1.22, z, 0.24, 26); }
    for (const s of F.filter(f => /^palm_/.test(f[1]))) palm(K, P, s[2], s[3], 1.05);
    flush(K, b, P);
}

// ------------------------------------------------------------------ 10 lake terrace (balustrade, corner urns and lamps are the shell's)
// Focal point: the middle bench under a rose arbour, framing the moon on the lake; festoon lights overhead.
function terrace(K, P, F) {
    shared(K); const m = K.mat, b = bag(), t = SITE.terrace, row = n => F.find(f => f[1] === n);
    // stone benches on their FURNITURE rows (backless: collider height 0.5), burgundy squab, seats face the lake
    for (const [, , x, z, hx, hz] of F.filter(f => /^bench_/.test(f[1]))) {
        box(2 * hx - 0.04, 0.08, 2 * hz - 0.04, m.stoneSmooth, x, 0.39, z, P);
        box(2 * hx - 0.2, 0.04, 2 * hz - 0.1, m.velvetBurgundy, x, 0.45, z, P);   // top 0.47 under the seat anchors
        for (const s of [-1, 1]) { box(0.34, 0.35, 2 * hz - 0.12, m.stoneSmooth, x + s * (hx - 0.3), 0.175, z, P);
            add(P, new THREE.CylinderGeometry(0.08, 0.08, 2 * hz - 0.1, 12).rotateX(Math.PI / 2).translate(x + s * (hx - 0.13), 0.27, z), m.stoneSmooth); }
    }
    // Versailles planters with clipped topiary on their FURNITURE rows
    const top = new THREE.IcosahedronGeometry(1, 2), balls = [], fin = [];
    for (const [, , x, z] of F.filter(f => /^planter_/.test(f[1]))) {
        box(0.8, 0.7, 0.8, m.stoneSmooth, x, 0.35, z, P); box(0.86, 0.06, 0.86, m.stoneSmooth, x, 0.73, z, P);
        box(0.7, 0.02, 0.7, m.trunk, x, 0.75, z, P); cyl(0.04, 0.05, 0.9, 6, m.trunk, x, 1.2, z, P);
        balls.push(TRS(x, 1.75, z, 0, 0.45), TRS(x, 1.02, z, 0, 0.3));
        for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) fin.push(TRS(x + dx * 0.4, 0.8, z + dz * 0.4, 0, 0.05));
    }
    inst(top, m.hedge, balls, P); inst(new THREE.SphereGeometry(1, 10, 6), m.gold, fin, P);
    // festoon lights: iron posts (FURNITURE festoon_post) with glowing finials, sagging strings round the edge and corner to corner
    const posts = F.filter(f => /^festoon_/.test(f[1])).map(f => [f[2], f[3]]), H = 4.2;
    for (const [x, z] of posts) lathe([[0, 0], [0.16, 0], [0.16, 0.1], [0.07, 0.2], [0.05, 1.2], [0.04, H], [0.07, H + 0.08], [0, H + 0.1]], 10, m.iron, P).position.set(x, 0, z);
    inst(new THREE.SphereGeometry(0.12, 12, 8), m.bulb, posts.map(([x, z]) => TRS(x, H + 0.22, z)), P);
    const ord = [...posts].sort((p, q) => Math.atan2(p[1] + 55, p[0]) - Math.atan2(q[1] + 55, q[0]));   // round the terrace centre
    const spans = ord.length === 4 ? [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]] : [], bulbs = [];
    for (const [i, j] of spans) {
        const [ax, az] = ord[i], [cx, cz] = ord[j], Ls = Math.hypot(cx - ax, cz - az), sag = 0.04 * Ls, n = Math.round(Ls / 0.9);
        const at = u => V(ax + (cx - ax) * u, H - sag * 4 * u * (1 - u), az + (cz - az) * u);
        add(P, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, k) => at(k / 12))), 24, 0.008, 3, false), m.iron);
        for (let k = 1; k < n; k++) { const p = at(k / n); bulbs.push(TRS(p.x, p.y - 0.06, p.z, 0, 0.05)); }
    }
    inst(new THREE.IcosahedronGeometry(1, 1), m.bulb, bulbs, P);
    light(P, 0, H - 0.6, -55, 0.8, 14, '#ffd59a');
    // rose arbour behind the middle bench (thin iron, no collider): two arched hoops tied together, roses climbing them
    { const zA = -60.5, R = 2.0, rise = 0.85, base = 2.3, hoop = dz => {
            const pts = [V(-R, 0, zA + dz), V(-R, base, zA + dz)]; for (let k = 1; k < 12; k++) { const a = Math.PI - k / 12 * Math.PI; pts.push(V(Math.cos(a) * R, base + Math.sin(a) * rise, zA + dz)); } pts.push(V(R, base, zA + dz), V(R, 0, zA + dz));
            add(P, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.1), 48, 0.022, 4), m.iron); return pts; };
        hoop(-0.14); const front = hoop(0.14);
        for (let k = 0; k <= 8; k++) { const a = Math.PI - k / 8 * Math.PI; add(P, new THREE.CylinderGeometry(0.012, 0.012, 0.28, 4).rotateX(Math.PI / 2).translate(Math.cos(a) * R, base + Math.sin(a) * rise, zA), m.iron); }
        const curve = new THREE.CatmullRomCurve3(front, false, 'catmullrom', 0.1);
        for (let i = 0; i < 70; i++) { const u = 0.04 + 0.92 * i / 69, p = curve.getPointAt(u), j = Math.sin(i * 7.1) * 0.12;
            (i % 4 === 1 ? b.rosePink : i % 7 === 3 ? b.roseWhite : b.rose).push(TRS(p.x + j, p.y + Math.cos(i * 3.3) * 0.1, zA + Math.sin(i * 5.7) * 0.18, i, 0.055));
            b.leaf.push(TRSe(p.x - j, p.y + Math.sin(i * 2.1) * 0.12, zA + Math.cos(i * 4.3) * 0.2, 0, i * 1.7, -0.5, 0.09, 0.012, 0.04)); }
        // a lantern hanging from the apex
        const ly = base + rise - 0.5; add(P, C(0.006, 0.006, 0.4, 0, ly + 0.45, zA, 4), m.iron);
        lantern(K, P, b, 0, ly, zA, 0.8); light(P, 0, ly + 0.15, zA, 0.5, 6); }
    // hurricane lanterns on the lake balustrade coping
    for (const x of [-12, -6.5, 6.5, 12]) { lantern(K, P, b, x, 1.12, t.z0); light(P, x, 1.35, t.z0 + 0.3, 0.25, 4); }
    // café tables for two (FURNITURE cafe_W / cafe_E): marble on an iron pedestal, two bistro chairs, a lantern and roses
    for (const c of F.filter(f => /^cafe_/.test(f[1]))) { const [, , x, z] = c;
        lathe([[0, 0], [0.24, 0], [0.24, 0.03], [0.05, 0.07], [0.035, 0.7], [0.07, 0.72], [0, 0.72]], 10, m.iron, P).position.set(x, 0, z);
        add(P, C(0.36, 0.36, 0.03, x, 0.735, z, 24), m.marbleIvory);
        lantern(K, P, b, x - 0.1, 0.75, z, 0.65); bouquet(K, P, b, x + 0.12, 0.8, z, 0.07, 7);
        add(P, L([[0, 0], [0.03, 0], [0.035, 0.05], [0.015, 0.06], [0, 0.06]], 8).translate(x + 0.12, 0.75, z), m.porcelain);
        light(P, x, 1.0, z, 0.3, 4);
        for (const s of [-1, 1]) { const g = new THREE.Group(); g.position.set(x + s * 0.72, 0, z); g.rotation.y = yawOf(-s, 0); P.add(g);
            add(g, C(0.21, 0.21, 0.03, 0, 0.46, 0, 16), m.iron); add(g, C(0.19, 0.19, 0.04, 0, 0.49, 0, 16), m.velvetBurgundy);
            for (const [lx, lz] of [[-0.15, 0.15], [0.15, 0.15], [-0.15, -0.15], [0.15, -0.15]]) add(g, C(0.012, 0.012, 0.46, lx, 0.23, lz, 4), m.iron);
            add(g, new THREE.TorusGeometry(0.2, 0.014, 4, 16, Math.PI).translate(0, 0.62, -0.19), m.iron);
            for (const lx of [-0.2, 0.2]) add(g, C(0.012, 0.012, 0.18, lx, 0.53, -0.19, 4), m.iron); }
    }
    flush(K, b, P);
}
// hurricane lantern: brass base, glass chimney round a candle, brass cap
function lantern(K, P, b, x, y, z, s = 1) {
    const m = K.mat;
    add(P, C(0.07 * s, 0.08 * s, 0.03 * s, x, y + 0.015 * s, z, 10), m.brass);
    add(P, new THREE.CylinderGeometry(0.075 * s, 0.075 * s, 0.3 * s, 10, 1, true).translate(x, y + 0.18 * s, z), m.glass);
    add(P, C(0.04 * s, 0.08 * s, 0.04 * s, x, y + 0.35 * s, z, 10), m.brass);
    add(P, new THREE.TorusGeometry(0.03 * s, 0.006, 4, 10).translate(x, y + 0.39 * s, z), m.brass);
    candleAt(b, x, y + 0.03 * s, z, 0.8 * s);
}

// palm in a porcelain jardinière with a gilt rim: drooping V-folded fronds round a short trunk
function palm(K, P, x, z, s = 1) {
    const m = K.mat;
    lathe([[0, 0], [0.2, 0], [0.2, 0.05], [0.15, 0.1], [0.2, 0.3], [0.29, 0.5], [0.31, 0.56], [0.27, 0.56], [0, 0.5]].map(([r, h]) => [r * s, h * s]), 14, m.porcelain, P).position.set(x, 0, z);
    add(P, new THREE.TorusGeometry(0.3 * s, 0.018, 4, 20).rotateX(Math.PI / 2).translate(x, 0.53 * s, z), m.gold);
    add(P, C(0.04 * s, 0.07 * s, 1.0 * s, x, 1.0 * s, z, 6), m.walnut);
    const frond = (len) => { const pos = [], idx = [], n = 7;
        for (let i = 0; i <= n; i++) { const t = i / n, px = len * t, py = len * (0.6 * t - 0.85 * t * t), w = 0.2 * len * Math.pow(Math.sin(Math.PI * Math.min(t + 0.08, 1)), 0.7) + 0.01;
            pos.push(px, py - 0.03, -w, px, py + 0.02, 0, px, py - 0.03, w); }
        for (let i = 0; i < n; i++) { const a = i * 3; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g.toNonIndexed(); };
    const parts = [];
    for (let k = 0; k < 12; k++) { const a = k * 2.39996, up = k < 4 ? 0.5 : k < 8 ? 0.15 : -0.1;
        parts.push(frond((0.9 + (k % 3) * 0.18) * s).applyMatrix4(TRSe(x, (1.45 + (k % 4) * 0.05) * s, z, 0, -a, up, 1, 1, 1))); }
    const g = mergeGeometries(parts, false); g.computeVertexNormals(); add(P, g, m.leaf);
}
// three-light gilt candelabrum standing at (x, y, z); declares its light
function candelabrum(K, P, b, x, y, z, s = 1, ry = 0) {
    const m = K.mat;
    lathe([[0, 0], [0.07, 0], [0.07, 0.015], [0.03, 0.04], [0.018, 0.12], [0.03, 0.15], [0.014, 0.3], [0.02, 0.33], [0, 0.33]].map(([r, h]) => [r * s, h * s]), 10, m.gold, P).position.set(x, y, z);
    for (const sd of [-1, 1]) { const dx = Math.cos(ry) * sd * 0.13 * s, dz = -Math.sin(ry) * sd * 0.13 * s;
        add(P, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(x, y + 0.24 * s, z), V(x + dx * 0.6, y + 0.2 * s, z + dz * 0.6), V(x + dx, y + 0.27 * s, z + dz)]), 5, 0.009 * s, 4), m.gold);
        candleAt(b, x + dx, y + 0.27 * s, z + dz, 0.9 * s); }
    candleAt(b, x, y + 0.33 * s, z, 0.9 * s); light(P, x, y + 0.6 * s, z, 0.3, 4);
}
// gilt pier table against a wall (local +z into the room), marble top, a bouquet between two candelabra
function consoleTable(K, P, b, x, z, nx, nz, top) {
    const m = K.mat, g = onWall(P, x, z, nx, nz), W = 1.3, D = 0.45, H = 0.88;
    add(g, B(W, 0.04, D, 0, H - 0.02, D / 2), top); add(g, B(W - 0.08, 0.14, 0.04, 0, H - 0.11, D - 0.06), m.gold);
    for (const s of [-1, 1]) { add(g, B(0.04, 0.14, D - 0.08, s * (W / 2 - 0.06), H - 0.11, D / 2), m.gold);
        add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(s * (W / 2 - 0.08), H - 0.18, D - 0.08), V(s * (W / 2 - 0.12), 0.45, D - 0.12), V(s * (W / 2 - 0.08), 0.12, D - 0.06), V(s * (W / 2 - 0.04), 0.01, D - 0.03)]), 6, 0.025, 5), m.gold); }
    add(g, B(W - 0.3, 0.03, 0.03, 0, 0.18, D - 0.12), m.gold);
    const c = W2(g, 0, H, D / 2); lathe([[0, 0], [0.08, 0], [0.08, 0.02], [0.04, 0.05], [0.035, 0.1], [0.1, 0.16], [0.12, 0.24], [0.1, 0.26], [0, 0.26]], 12, m.porcelain, P).position.copy(c);
    bouquet(K, P, b, c.x, c.y + 0.25, c.z, 0.26, 30);
    for (const s of [-1, 1]) { const p = W2(g, s * 0.45, H, D / 2); candelabrum(K, P, b, p.x, p.y, p.z, 1, g.rotation.y); }
}
// standing gilt candelabrum (torchère): tripod-ish lathe base, knopped stem, five candles in shaded cups
function torchere(K, P, b, x, z, H = 2.0) {
    const m = K.mat;
    lathe([[0, 0], [0.24, 0], [0.24, 0.05], [0.14, 0.12], [0.06, 0.3], [0.05, 0.5], [0.08, 0.56], [0.04, 0.62], [0.035, H - 0.3], [0.07, H - 0.25], [0.05, H - 0.2], [0, H - 0.2]], 12, m.gold, P).position.set(x, 0, z);
    for (let k = 0; k < 5; k++) { const a = k / 5 * TAU, tx = x + Math.cos(a) * 0.24, tz = z + Math.sin(a) * 0.24;
        add(P, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(x, H - 0.24, z), V(x + Math.cos(a) * 0.15, H - 0.27, z + Math.sin(a) * 0.15), V(tx, H - 0.12, tz)]), 5, 0.014, 4), m.gold);
        candleAt(b, tx, H - 0.12, tz); pendant(b, tx, H - 0.17, tz, 0.022); }
    candleAt(b, x, H - 0.2, z, 1.1); light(P, x, H + 0.15, z, 0.6, 7);
}
// tall gilt flower stand with a porcelain urn of roses
function flowerStand(K, P, b, x, z) {
    const m = K.mat;
    lathe([[0, 0], [0.2, 0], [0.2, 0.04], [0.1, 0.1], [0.06, 0.3], [0.045, 0.95], [0.11, 1.02], [0.13, 1.07], [0, 1.07]], 12, m.gold, P).position.set(x, 0, z);
    lathe([[0, 0], [0.06, 0], [0.05, 0.04], [0.1, 0.12], [0.15, 0.2], [0.14, 0.22]], 12, m.porcelain, P).position.set(x, 1.07, z);
    bouquet(K, P, b, x, 1.27, z, 0.27, 30);
}

export const ROOMS = { '07': (K, P, F) => ballroom(K, P, rowsOf('07', F)), '08': (K, P, F) => restaurant(K, P, rowsOf('08', F)), '10': (K, P, F) => terrace(K, P, rowsOf('10', F)) };

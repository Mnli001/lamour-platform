// Furniture for the arrival and "our story" rooms: 01 entrance, 02 rotunda, 03/04 galleries, 06 portrait studio,
// dressed after the reference renders (art/…/20/CAM_E1, CAM_R*, CAM_G1, CAM_S*). Pilasters, wall panels and ceilings are the shell's.
// Every piece that blocks walking sits on a FURNITURE row (raw.js, or NEW_ROWS below until raw.js carries them); seats match the anchors.
// Real light fixtures are declared on inside.userData.lights ({ p, color, power, dist }); the fixtures themselves stay emissive.
// Repeats are instanced (kept out of the batcher), the rest is merged per material by kit.batch.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, cyl, lathe, mesh } from '../kit.js';
import { roomById } from '../plan.js';

const TAU = Math.PI * 2, P4 = Math.PI / 4;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const at = (x, y, z, ry = 0, s = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), typeof s === 'number' ? V(s, s, s) : s);
const atE = (x, y, z, rx, ry, s = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')), V(s, s, s));
const row = (F, name) => F.find(f => f[1] === name);
const grp = (parent, x, z, yaw = 0, y = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw; parent.add(g); return g; };
const light = (inside, x, y, z, power, dist = 9, color = '#ffcf9a') => (inside.userData.lights ||= []).push({ p: [x, y, z], color, power, dist });
const lcg = s => (a = 0, b = 1) => { s = (s * 16807) % 2147483647; return a + (b - a) * s / 2147483647; };

// Colliders for the pieces added here: [room, name, x, z, half x, half z, yaw (three rotation.y), height]. To be copied into raw.js
// FURNITURE; the geometry below is built from these very numbers (a row found in F wins, so nothing moves when raw.js takes them over).
export const NEW_ROWS = [
    ['01', 'clock_W', -8.4, 21.3, 0.3, 0.22, 0, 2.3], ['01', 'clock_E', 8.4, 21.3, 0.3, 0.22, 0, 2.3],
    ['01', 'table_W', -6, 27, 0.55, 0.55, 0, 0.78], ['01', 'table_E', 6, 27, 0.55, 0.55, 0, 0.78],
    ['01', 'chair_W1', -6, 25.75, 0.34, 0.34, 0, 0.95], ['01', 'chair_W2', -6, 28.25, 0.34, 0.34, Math.PI, 0.95], ['01', 'chair_E1', 6, 25.75, 0.34, 0.34, 0, 0.95], ['01', 'chair_E2', 6, 28.25, 0.34, 0.34, Math.PI, 0.95],
    ['01', 'plant_SW', -9.2, 32.2, 0.32, 0.32, 0, 1.6], ['01', 'plant_SE', 9.2, 32.2, 0.32, 0.32, 0, 1.6],
    ...[22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5].map((d, i) => { const a = d * Math.PI / 180; return ['02', 'urn_' + (i + 1), +(Math.cos(a) * 14.9).toFixed(3), +(Math.sin(a) * 14.9).toFixed(3), 0.3, 0.3, 0, 2.1]; }),
    ...[[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([sx, sz], i) => ['02', 'plant_' + (i + 1), sx * 10.394, sz * 10.394, 0.34, 0.34, 0, 2.4]),
    ['02', 'armchair_1', 9.38, -6.76, 0.36, 0.36, -2.07, 0.95], ['02', 'armchair_2', 6.76, -9.38, 0.36, 0.36, 0.5, 0.95], ['02', 'side_table', 7.61, -9.8, 0.28, 0.28, -P4, 0.6],
    // four tête-à-tête groups by the east and west doors: a lamp table between two bergères turned to the fountain
    ...[22.5, 157.5, 202.5, 337.5].flatMap((d, i) => { const a = d * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a), tx = 11.6 * c, tz = 11.6 * sn, f = v => +v.toFixed(3);
        return [['02', `tete_${i + 1}_table`, f(tx), f(tz), 0.27, 0.27, 0, 0.75], ...[-1, 1].map(s => { const x = tx - sn * s * 0.78 + c * 0.1, z = tz + c * s * 0.78 + sn * 0.1;
            return ['02', `tete_${i + 1}_chair_${s < 0 ? 'a' : 'b'}`, f(x), f(z), 0.36, 0.36, f(Math.atan2(-x, -z)), 0.95]; })]; }),
    ...[['03', -40], ['04', -64]].flatMap(([id, x0]) => [
        ['pouf_1', x0 + 5, -1.95], ['pouf_2', x0 + 5, 1.95], ['pouf_3', x0 + 15, -1.95], ['pouf_4', x0 + 15, 1.95]].map(([n, x, z]) => [id, n, x, z, 0.3, 0.3, 0, 0.45]).concat(
        [['vase_plinth_1', x0 + 7.5, -2.35], ['vase_plinth_2', x0 + 7.5, 2.35], ['vase_plinth_3', x0 + 12.5, -2.35], ['vase_plinth_4', x0 + 12.5, 2.35]].map(([n, x, z]) => [id, n, x, z, 0.3, 0.3, 0, 1.75]),
        [['bench_N1', x0 + 4, -4.2], ['bench_N2', x0 + 16, -4.2], ['bench_S1', x0 + 4, 4.2], ['bench_S2', x0 + 16, 4.2]].map(([n, x, z]) => [id, n, x, z, 0.9, 0.25, 0, 0.45]),
        [['gueridon_N', x0 + 10, -4.4], ['gueridon_S', x0 + 10, 4.4]].map(([n, x, z]) => [id, n, x, z, 0.5, 0.5, 0, 1.3]),
        [1, 2, 3, 4].flatMap(k => [[id, 'pedestal_N' + k, x0 + 4 * k, -6.4, 0.2, 0.2, 0, 1.6], [id, 'pedestal_S' + k, x0 + 4 * k, 6.4, 0.2, 0.2, 0, 1.6]]))),
    ['06', 'armchair', -72.4, 3.3, 0.34, 0.34, -1.86, 0.95], ['06', 'side_table', -71.3, 4.6, 0.5, 0.25, -1.86, 0.8], ['06', 'plant', -83.6, -3.6, 0.32, 0.32, 0, 1.7], ['06', 'plant_2', -71.6, -5.0, 0.32, 0.32, 0, 1.7],
    ['06', 'sofa', -82.8, 4.8, 1.1, 0.45, 2.356, 0.9], ['06', 'coffee_table', -81.95, 3.95, 0.4, 0.4, 0, 0.5],
];
const NR = (F, id, name) => row(F, name) || NEW_ROWS.find(r => r[0] === id && r[1] === name);

// instanced repeats, collected per room and flushed once: one draw per geometry+material
function instancer() {
    const m = new Map();
    return {
        add(geo, mat, mx) { const k = geo.uuid + mat.uuid; (m.get(k) || m.set(k, { geo, mat, list: [] }).get(k)).list.push(mx); },
        flush(parent) { for (const { geo, mat, list } of m.values()) { const im = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((x, i) => im.setMatrixAt(i, x)); im.userData.keep = true; parent.add(im); } },
    };
}

// shared geometries (built once, reused by every room)
let G = null;
function geos() {
    if (G) return G;
    G = {
        rose: new THREE.DodecahedronGeometry(0.05, 0),
        leaf: new THREE.ConeGeometry(0.045, 0.16, 4).rotateZ(-Math.PI / 2).scale(1, 0.35, 1),
        leafBig: new THREE.CircleGeometry(0.06, 7).scale(1, 1.7, 1).translate(0, 0.1, 0),   // a broad leaf growing along local +y
        drop: new THREE.OctahedronGeometry(0.03, 0).scale(1, 1.9, 1),
        bead: new THREE.OctahedronGeometry(0.016, 0),
        button: new THREE.SphereGeometry(0.018, 6, 4),
        candle: new THREE.CylinderGeometry(0.018, 0.018, 0.16, 8).translate(0, 0.08, 0),
        flame: new THREE.ConeGeometry(0.014, 0.05, 6).translate(0, 0.025, 0),
        shade: new THREE.CylinderGeometry(0.045, 0.08, 0.11, 10, 1, true).translate(0, 0.055, 0),
        cup: new THREE.LatheGeometry([[0, 0], [0.04, 0], [0.075, 0.03], [0.08, 0.04], [0.03, 0.05], [0, 0.05]].map(p => new THREE.Vector2(...p)), 10),
    };
    return G;
}

// a box with rounded edges (upholstery): every vertex pushed onto the rounded hull, normals from the core
function cushion(w, h, d, r) {
    const g = new THREE.BoxGeometry(w, h, d, 6, 3, 6), P = g.attributes.position, N = g.attributes.normal, v = V(0, 0, 0), c = V(0, 0, 0);
    const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r, cl = (a, b) => Math.max(-b, Math.min(b, a));
    for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i); c.set(cl(v.x, hx), cl(v.y, hy), cl(v.z, hz)); v.sub(c).normalize();
        P.setXYZ(i, c.x + v.x * r, c.y + v.y * r, c.z + v.z * r); N.setXYZ(i, v.x, v.y, v.z);
    }
    return g;
}
// a straight member between two points (easel legs, tripod legs)
function beam(a, b, t, mat, parent) {
    const d = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length();
    const m = mesh(new THREE.BoxGeometry(t, L, t), mat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, parent);
    m.quaternion.setFromUnitVectors(UP, d.normalize()); return m;
}
const tube = (pts, r, mat, parent, seg = 10) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p))), seg, r, 5), mat, 0, 0, 0, parent);
function canvasMat(w, h, name, draw, opts = {}) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    if (opts.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...opts.repeat); }
    return new THREE.MeshStandardMaterial({ map: t, roughness: opts.rough ?? 0.9, envMapIntensity: opts.env ?? 0.15, name });
}

function mats(K) {
    const M = K.mat;
    M.velvetBurgundy ||= Object.assign(K.velvet('#6b1624'), { name: 'velvet_burgundy' });
    M.velvetDais ||= Object.assign(K.velvet('#5c0f1b'), { name: 'velvet_dais' });
    M.velvetRose ||= Object.assign(K.velvet('#c45a6a'), { name: 'velvet_rose' });
    M.velvetGreen ||= Object.assign(K.velvet('#24332a'), { name: 'velvet_green' });
    M.leather ||= new THREE.MeshStandardMaterial({ color: '#2a1810', roughness: 0.42, envMapIntensity: 0.5, name: 'leather' });
    M.terracotta ||= new THREE.MeshStandardMaterial({ color: '#a4522c', roughness: 0.75, envMapIntensity: 0.2, name: 'terracotta' });
    M.taupe ||= new THREE.MeshStandardMaterial({ color: '#7c6e62', roughness: 0.95, envMapIntensity: 0.1, side: THREE.DoubleSide, name: 'backdrop_paper' });
    M.mirror ||= new THREE.MeshStandardMaterial({ color: '#cdd3d4', metalness: 1, roughness: 0.05, envMap: K.envGold, envMapIntensity: 0.85, name: 'mirror' });
    M.softbox ||= K.glow('#fff3df', 1.3);
    // blue-and-white porcelain: scrolling cobalt foliage on a warm white glaze (u wraps round a lathe, v runs up it)
    M.delft ||= canvasMat(256, 256, 'porcelain_blue', (g, w, h) => {
        const r = lcg(7); g.fillStyle = '#f5f2ea'; g.fillRect(0, 0, w, h); g.strokeStyle = g.fillStyle = '#2d428f'; g.lineCap = 'round';
        for (let i = 0; i < 40; i++) { const x = r(0, w), y = r(20, h - 20); g.lineWidth = r(1.5, 4); g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + r(-30, 30), y - 28, x + r(10, 50), y + 24, x + r(30, 70), y - r(-10, 10)); g.stroke();
            g.beginPath(); g.ellipse(x + 50, y, r(3, 8), r(5, 11), r(0, 3), 0, TAU); g.fill(); }
        g.fillRect(0, 0, w, 9); g.fillRect(0, h - 9, w, 9); g.fillRect(0, 14, w, 2); g.fillRect(0, h - 16, w, 2);
    }, { repeat: [3, 1], rough: 0.12, env: 0.8 });
    // a dark Aubusson-style carpet strewn with flowers, gold border (studio)
    M.floral ||= canvasMat(512, 512, 'carpet_floral', (g, w, h) => {
        const r = lcg(11), cols = ['#a8833c', '#7a1a22', '#c9b088', '#8e3a3e', '#9a7a3a', '#b89a6a'];   // muted, as the reference's old Persian
        g.fillStyle = '#1e1a10'; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 520; i++) { const x = r(0, w), y = r(0, h);
            g.fillStyle = r() < 0.4 ? '#2e3f22' : '#22301a'; g.beginPath(); g.ellipse(x + r(-8, 8), y + r(-8, 8), r(3, 8), r(1.5, 3), r(0, 3), 0, TAU); g.fill();
            const c = cols[(r() * cols.length) | 0], s = r(2, 5); g.fillStyle = c; for (let p = 0; p < 5; p++) { g.beginPath(); g.arc(x + Math.cos(p * 1.26) * s, y + Math.sin(p * 1.26) * s, s * 0.7, 0, TAU); g.fill(); }
            g.fillStyle = '#5a1a12'; g.beginPath(); g.arc(x, y, s * 0.4, 0, TAU); g.fill(); }
        g.strokeStyle = '#b8892e'; g.lineWidth = 22; g.strokeRect(11, 11, w - 22, h - 22); g.strokeStyle = '#6e1a1a'; g.lineWidth = 3; g.strokeRect(28, 28, w - 56, h - 56);
    }, { rough: 1, env: 0.08 });
    M.rugRose ||= K.carpet('#6e1c2a', '#c9a24a', '#e8c98f');
    // the entrance runner in dusty pink with a thin gold edge; v repeats every 2.4 m
    M.runnerPink ||= canvasMat(128, 512, 'carpet_runner_pink', (g, w, h) => {
        const r = lcg(5); g.fillStyle = '#d48a8c'; g.fillRect(0, 0, w, h); g.globalAlpha = 0.08; for (let i = 0; i < 3000; i++) { g.fillStyle = i % 2 ? '#fff' : '#000'; g.fillRect(r(0, w), r(0, h), 2, 2); } g.globalAlpha = 1;
        g.fillStyle = '#c9a24a'; g.fillRect(3, 0, 4, h); g.fillRect(w - 7, 0, 4, h);
    }, { repeat: [1, 1 / 2.4], rough: 1, env: 0.1 });
    return M;
}

// ------------------------------------------------------------------ small pieces
const URN = [[0, 0], [0.17, 0], [0.17, 0.05], [0.09, 0.1], [0.07, 0.2], [0.12, 0.26], [0.24, 0.4], [0.27, 0.52], [0.22, 0.62], [0.16, 0.67], [0.2, 0.72], [0.21, 0.76], [0, 0.76]];
// a dome of roses (radius R) with a collar of leaves, centred at (x, cy, z); every `alt`-th bloom in the second colour
function bouquet(K, I, x, cy, z, R, n, roseMat, altMat = K.mat.roseWhite, alt = 7, s = 1) {
    const g = geos();
    for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, phi = Math.acos(1 - t) * 0.95, th = i * 2.39996, sx = Math.sin(phi), rs = 0.8 + 0.4 * ((i * 7) % 5) / 4;
        I.add(g.rose, i % alt === alt >> 1 ? altMat : roseMat, at(x + sx * Math.cos(th) * R, cy + Math.cos(phi) * R * 0.75, z + sx * Math.sin(th) * R, th, rs * s));
        if (phi > 1.0 && i % 2) I.add(g.leaf, K.mat.leaf, at(x + Math.cos(th) * R * 1.05, cy + 0.02, z + Math.sin(th) * R * 1.05, -th, s));
    }
}
// an urn (s = 1: 0.76 m) crowned with roses
function urn(K, I, parent, x, y, z, s, mat, roseMat = K.mat.rose, n = 34, alt = 7) {
    lathe(URN.map(([r, h]) => [r * s, h * s]), 20, mat, parent).position.set(x, y, z);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.265 * s, 0.012 * s, 4, 28), K.mat.gold); band.rotation.x = Math.PI / 2; band.position.set(x, y + 0.5 * s, z); parent.add(band);
    bouquet(K, I, x, y + 0.72 * s, z, 0.26 * s, n, roseMat, K.mat.roseWhite, alt, Math.max(0.6, s));
}
// blue-and-white baluster vase (s = 1: 0.63 m), optionally with red and white roses
const VASE = [[0, 0], [0.1, 0], [0.11, 0.02], [0.09, 0.05], [0.15, 0.18], [0.175, 0.32], [0.16, 0.42], [0.11, 0.52], [0.08, 0.57], [0.095, 0.62], [0.09, 0.63], [0, 0.63]];
function vase(K, I, parent, x, y, z, s, roses = 0) {
    lathe(VASE.map(([r, h]) => [r * s, h * s]), 22, mats(K).delft, parent).position.set(x, y, z);
    if (roses) bouquet(K, I, x, y + 0.66 * s, z, 0.2 * s, roses, K.mat.rose, K.mat.roseWhite, 2, s);
}
// a square pedestal exactly w wide and h tall
function plinth(K, parent, x, z, w, h, body = K.mat.marbleIvory, trim = K.mat.marbleBlack) {
    box(w, 0.14, w, trim, x, 0.07, z, parent);
    box(w - 0.12, h - 0.26, w - 0.12, body, x, 0.14 + (h - 0.26) / 2, z, parent);
    box(w - 0.07, 0.03, w - 0.07, K.mat.gold, x, h - 0.135, z, parent);
    box(w, 0.12, w, trim, x, h - 0.06, z, parent);
}
const darkPlinth = (K, parent, x, z, w, h) => plinth(K, parent, x, z, w, h, K.mat.marbleBlack, K.mat.marbleBlack);
// a terracotta pot with a leafy shrub (h about 1.4 s) or, tall, a fig of about 2.3 s
function plant(K, I, parent, x, z, s = 1, tall = false) {
    const r = lcg((Math.abs(Math.round(x * 31 + z * 17)) % 9973) + 3), Gm = geos(), pot = 0.42 * s;
    lathe([[0, 0], [0.16, 0], [0.19, 0.03], [0.17, 0.06], [0.25, 0.36], [0.29, 0.38], [0.29, 0.42], [0.26, 0.42], [0, 0.4]].map(([a, b]) => [a * s, b * s]), 18, mats(K).terracotta, parent).position.set(x, 0, z);
    const H = (tall ? 2.3 : 1.35) * s, spread = (tall ? 0.55 : 0.42) * s;
    cyl(0.018 * s, 0.03 * s, H - pot, 6, K.mat.trunk, x, pot + (H - pot) / 2, z, parent);
    const branches = tall ? 6 : 4;
    for (let b = 0; b < branches; b++) {   // branches leave the stem and carry the leaves
        const a = b * 2.4 + r(0, 0.6), y0 = pot + (H - pot) * (0.3 + 0.6 * b / branches), L = spread * r(0.7, 1.1), ex = x + Math.cos(a) * L, ez = z + Math.sin(a) * L, ey = y0 + L * 0.6;
        beam([x, y0, z], [ex, ey, ez], 0.012 * s, K.mat.trunk, parent);
        for (let k = 0; k < 11; k++) { const t = r(0.15, 1), px = x + (ex - x) * t + r(-0.1, 0.1) * s, py = y0 + (ey - y0) * t + r(-0.1, 0.12) * s, pz = z + (ez - z) * t + r(-0.1, 0.1) * s;
            I.add(Gm.leafBig, K.mat.leaf, atE(px, py, pz, r(0.5, 1.7), a + r(-1.2, 1.2), s * r(0.8, 1.3))); }
    }
    for (let k = 0; k < 12; k++) { const a = r(0, TAU); I.add(Gm.leafBig, K.mat.leaf, atE(x + Math.cos(a) * 0.05 * s, H - r(0, 0.15) * s, z + Math.sin(a) * 0.05 * s, r(0.2, 1.1), a, s * r(0.9, 1.3))); }
}
// a gilt picture frame flat on a wall: local wall face z = 0, +z into the room; centred on the canvas; at most 0.1 m deep
function framed(K, parent, x, y, z, yaw, w, h, art, mount = 0) {
    const g = grp(parent, x, z, yaw, y), t = 0.1, d = 0.06, z0 = mount ? 0.025 : 0;
    if (mount) box(w + 2 * t + 2 * mount, h + 2 * t + 2 * mount, 0.025, K.mat.marbleIvory, 0, 0, 0.0125, g);   // pale mount panel behind the frame
    for (const [bw, bh, bx, by] of [[w + 2 * t, t, 0, (h + t) / 2], [w + 2 * t, t, 0, -(h + t) / 2], [t, h, -(w + t) / 2, 0], [t, h, (w + t) / 2, 0]]) box(bw, bh, d, K.mat.gold, bx, by, z0 + d / 2, g);
    const l = 0.025;
    for (const [bw, bh, bx, by] of [[w, l, 0, (h - l) / 2], [w, l, 0, -(h - l) / 2], [l, h, -(w - l) / 2, 0], [l, h, (w - l) / 2, 0]]) box(bw, bh, 0.02, K.mat.gold, bx, by, z0 + 0.03, g);
    mesh(new THREE.PlaneGeometry(w, h), art, 0, 0, z0 + 0.018, g);
    return g;
}
// two-candle wall sconce (local wall face z = 0)
function sconce(K, parent, x, y, z, yaw) {
    const g = grp(parent, x, z, yaw, y), Gm = geos();
    mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 14).rotateX(Math.PI / 2).scale(1, 2.2, 1), K.mat.gold, 0, 0, 0.01, g);
    for (const s of [-1, 1]) {
        tube([[0, -0.04, 0.02], [s * 0.06, -0.11, 0.09], [s * 0.15, -0.07, 0.14], [s * 0.17, 0.0, 0.14]], 0.01, K.mat.gold, g, 8);
        mesh(Gm.cup, K.mat.gold, s * 0.17, 0, 0.14, g); mesh(Gm.candle, K.mat.porcelain, s * 0.17, 0.03, 0.14, g); mesh(Gm.flame, K.mat.flame, s * 0.17, 0.19, 0.14, g);
    }
    mesh(Gm.drop, K.mat.crystal, 0, -0.15, 0.03, g);
}
// an uplight bowl on a short bracket (rotunda columns)
function bowlSconce(K, parent, x, y, z, yaw) {
    const g = grp(parent, x, z, yaw, y);
    mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 12).rotateX(Math.PI / 2).scale(1, 2, 1), K.mat.gold, 0, -0.05, 0.01, g);
    box(0.03, 0.03, 0.12, K.mat.gold, 0, -0.08, 0.07, g);
    mesh(new THREE.SphereGeometry(0.13, 14, 5, 0, TAU, Math.PI / 2, Math.PI / 2).scale(1, 0.8, 1), K.mat.shade, 0, 0, 0.14, g);
    const rim = mesh(new THREE.TorusGeometry(0.13, 0.008, 4, 20), K.mat.gold, 0, 0, 0.14, g); rim.rotation.x = Math.PI / 2;
}
// crystal chandelier, unit size ~1.6 m across the lower tier and 1.42 m tall; hangs from a rod to the ceiling; shades over the candles if asked
function chandelier(K, parent, x, yBottom, z, s, ceiling, shades = false) {
    const g = new THREE.Group(); g.position.set(x, yBottom, z); g.scale.setScalar(s); parent.add(g);
    const Gm = geos(), I = instancer();
    lathe([[0, 0], [0.04, 0.02], [0.08, 0.1], [0.06, 0.2], [0.18, 0.3], [0.21, 0.37], [0.08, 0.43], [0.05, 0.6], [0.1, 0.68], [0.06, 0.76], [0.04, 0.82], [0.045, 1.1], [0.09, 1.18], [0.04, 1.3], [0, 1.42]], 20, K.mat.gold, g);
    const corona = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.012, 4, 32), K.mat.gold); corona.rotation.x = Math.PI / 2; corona.position.y = 1.18; g.add(corona);
    const tier = (n, R, y0, pts) => {
        const arm = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([r, y]) => V(r, y, 0))), 14, 0.016, 5);
        const tipY = pts.at(-1)[1];
        for (let i = 0; i < n; i++) {
            const a = (i + 0.5) / n * TAU, cx = Math.cos(a) * R, cz = Math.sin(a) * R;
            I.add(arm, K.mat.gold, at(0, 0, 0, -a)); I.add(Gm.cup, K.mat.gold, at(cx, tipY, cz)); I.add(Gm.candle, K.mat.porcelain, at(cx, tipY + 0.04, cz)); I.add(Gm.flame, K.mat.flame, at(cx, tipY + 0.205, cz));
            if (shades) I.add(Gm.shade, K.mat.shade, at(cx, tipY + 0.17, cz, 0, 1.15));
            I.add(Gm.drop, K.mat.crystal, at(cx, tipY - 0.07, cz));
            const b = (i + 1.5) / n * TAU;   // a festoon of beads sagging to the next arm
            for (let k = 1; k < 6; k++) { const t = k / 6, aa = a + (b - a) * t, rr = R * (0.94 + 0.06 * Math.abs(t - 0.5) * 2);
                I.add(Gm.bead, K.mat.crystal, at(Math.cos(aa) * rr, y0 - 0.12 * Math.sin(t * Math.PI), Math.sin(aa) * rr)); }
        }
    };
    tier(8, 0.78, 0.36, [[0.16, 0.36], [0.42, 0.24], [0.68, 0.3], [0.78, 0.44]]);
    tier(6, 0.42, 0.76, [[0.06, 0.76], [0.24, 0.7], [0.38, 0.75], [0.42, 0.86]]);
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; I.add(Gm.drop, K.mat.crystal, at(Math.cos(a) * 0.17, 0.22, Math.sin(a) * 0.17)); I.add(Gm.drop, K.mat.crystal, at(Math.cos(a) * 0.3, 1.1, Math.sin(a) * 0.3)); }
    I.flush(g);
    const top = yBottom + 1.42 * s;
    cyl(0.022, 0.022, ceiling - top, 8, K.mat.gold, x, (ceiling + top) / 2, z, parent);
    lathe([[0, -0.12], [0.08, -0.12], [0.2, -0.07], [0.4, -0.04], [0.45, -0.005], [0, -0.005]], 24, K.mat.gold, parent).position.set(x, ceiling, z);
}
// camel-back sofa: 2.2 x 0.9, seat top 0.45; local +z is the front; carved walnut frame, burgundy velvet
function sofa(K, parent, x, z, ry) {
    const g = grp(parent, x, z, ry), M = mats(K), wood = K.mat.walnut, vel = M.velvetBurgundy;
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) if (sx || sz > 0) { cyl(0.03, 0.02, 0.2, 8, wood, sx * 1.0, 0.1, sz * 0.36, g); mesh(new THREE.SphereGeometry(0.03, 8, 6), wood, sx * 1.0, 0.02, sz * 0.36 + 0.02, g); }
    box(2.16, 0.1, 0.86, wood, 0, 0.25, 0, g);
    mesh(cushion(2.0, 0.16, 0.72, 0.05), vel, 0, 0.375, 0.07, g);
    // the camel back: an arched panel with a carved rail along its crown
    const sh = new THREE.Shape(); sh.moveTo(-1.0, 0); sh.lineTo(-1.0, 0.36); sh.bezierCurveTo(-0.6, 0.38, -0.35, 0.56, 0, 0.56); sh.bezierCurveTo(0.35, 0.56, 0.6, 0.38, 1.0, 0.36); sh.lineTo(1.0, 0); sh.lineTo(-1.0, 0);
    const back = new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2, curveSegments: 10 });
    const bm = mesh(back, vel, 0, 0.3, -0.42, g); bm.rotation.x = -0.1;
    tube([[-1.04, 0.66, -0.4], [-0.6, 0.69, -0.42], [0, 0.88, -0.44], [0.6, 0.69, -0.42], [1.04, 0.66, -0.4]], 0.02, wood, g, 24);
    for (const sx of [-1, 1]) {   // rolled arms
        const a = mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.78, 12).rotateX(Math.PI / 2), vel, sx * 1.02, 0.58, 0.0, g); void a;
        box(0.12, 0.26, 0.76, vel, sx * 1.02, 0.44, 0.0, g);
        box(0.04, 0.3, 0.05, wood, sx * 1.04, 0.42, 0.39, g);
    }
}
// bergère armchair: seat top 0.45, local +z front
function armchair(K, parent, x, z, yaw, vel, frame = K.mat.walnut) {
    const g = grp(parent, x, z, yaw);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = beam([sx * 0.27, 0.32, sz * 0.24], [sx * 0.3, 0, sz * 0.28], 0.035, frame, g); void l; }
    box(0.64, 0.09, 0.6, frame, 0, 0.31, 0, g);
    mesh(cushion(0.56, 0.1, 0.52, 0.04), vel, 0, 0.4, 0.03, g);
    const b = mesh(cushion(0.56, 0.5, 0.1, 0.04), vel, 0, 0.66, -0.26, g); b.rotation.x = -0.12;
    tube([[-0.31, 0.55, -0.28], [-0.24, 0.92, -0.32], [0, 0.98, -0.34], [0.24, 0.92, -0.32], [0.31, 0.55, -0.28]], 0.018, frame, g, 16);
    for (const sx of [-1, 1]) {
        mesh(cushion(0.08, 0.2, 0.46, 0.03), vel, sx * 0.29, 0.5, -0.02, g);
        tube([[sx * 0.31, 0.62, -0.26], [sx * 0.32, 0.64, 0.05], [sx * 0.31, 0.6, 0.2], [sx * 0.3, 0.36, 0.25]], 0.017, frame, g, 10);
    }
}
// square walnut side table with an under-shelf
function sideTable(K, parent, x, z, yaw, w = 0.5, h = 0.55, top = K.mat.walnut) {
    const g = grp(parent, x, z, yaw);
    box(w, 0.04, w, top, 0, h - 0.02, 0, g); box(w - 0.06, 0.025, w - 0.06, K.mat.walnut, 0, 0.13, 0, g);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.04, h - 0.04, 0.04, K.mat.walnut, sx * (w / 2 - 0.04), (h - 0.04) / 2, sz * (w / 2 - 0.04), g);
    return g;
}
// bouillotte table lamp: brass stem, a pleated silk shade that glows
function tableLamp(K, parent, x, y, z) {
    cyl(0.07, 0.08, 0.025, 14, K.mat.gold, x, y + 0.0125, z, parent); cyl(0.012, 0.016, 0.34, 8, K.mat.gold, x, y + 0.19, z, parent);
    mesh(new THREE.CylinderGeometry(0.1, 0.17, 0.18, 16, 1, true), K.mat.shade, x, y + 0.42, z, parent);
    mesh(new THREE.SphereGeometry(0.02, 8, 6), K.mat.gold, x, y + 0.53, z, parent);
}
// guéridon: round black marble top on a gilt baluster and tripod, top at h
function gueridon(K, parent, x, z, r = 0.55, h = 0.76) {
    cyl(r, r, 0.04, 32, K.mat.marbleBlack, x, h - 0.02, z, parent);
    const t = mesh(new THREE.TorusGeometry(r, 0.018, 5, 40), K.mat.gold, x, h - 0.03, z, parent); t.rotation.x = Math.PI / 2;
    cyl(r - 0.04, r - 0.06, 0.08, 32, K.mat.gold, x, h - 0.08, z, parent);
    lathe([[0, 0.12], [0.06, 0.12], [0.08, 0.18], [0.04, 0.3], [0.05, 0.45], [0.035, 0.58], [0.07, h - 0.12], [0, h - 0.12]], 14, K.mat.gold, parent).position.set(x, 0, z);
    for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; tube([[x, 0.16, z], [x + Math.cos(a) * r * 0.35, 0.12, z + Math.sin(a) * r * 0.35], [x + Math.cos(a) * r * 0.6, 0.03, z + Math.sin(a) * r * 0.6]], 0.022, K.mat.gold, parent, 8);
        mesh(new THREE.SphereGeometry(0.03, 8, 6), K.mat.gold, x + Math.cos(a) * r * 0.62, 0.03, z + Math.sin(a) * r * 0.62, parent); }
}
// museum bench: backless, buttoned velvet on a gilt frame; 1.8 x 0.5, seat top 0.45, length along local x
function bench(K, I, parent, x, z, yaw = 0, L = 1.8) {
    const g = grp(parent, x, z, yaw), M = mats(K), Gm = geos();
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { cyl(0.03, 0.02, 0.3, 8, K.mat.gold, sx * (L / 2 - 0.1), 0.15, sz * 0.17, g); }
    box(L - 0.1, 0.03, 0.03, K.mat.gold, 0, 0.08, 0, g);
    box(L, 0.08, 0.5, K.mat.gold, 0, 0.32, 0, g);
    mesh(cushion(L - 0.04, 0.1, 0.46, 0.04), M.velvetBurgundy, 0, 0.4, 0, g);
    g.updateMatrix(); const n = Math.round(L / 0.36);
    for (let i = 0; i < n; i++) I.add(Gm.button, K.mat.gold, at((i - (n - 1) / 2) * 0.36, 0.447, 0).premultiply(g.matrix));
}
// a gallery leather ottoman (pouf): 0.6 square, top at 0.45
function pouf(K, parent, x, z) {
    const M = mats(K);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.05, 0.05, 0.05, K.mat.walnut, x + sx * 0.24, 0.025, z + sz * 0.24, parent);
    mesh(cushion(0.6, 0.27, 0.6, 0.06), M.leather, x, 0.185, z, parent);
    mesh(cushion(0.62, 0.14, 0.62, 0.06), M.leather, x, 0.38, z, parent);
}
// long-case clock in walnut, 2.3 m, local +z front
function clock(K, parent, x, z, yaw) {
    const g = grp(parent, x, z, yaw), w = K.mat.walnut;
    box(0.6, 0.36, 0.44, w, 0, 0.18, 0, g); box(0.64, 0.04, 0.46, w, 0, 0.38, 0, g);
    box(0.44, 1.12, 0.32, w, 0, 0.96, 0, g);
    box(0.24, 0.8, 0.02, K.mat.blackLacquer, 0, 0.98, 0.165, g);
    mesh(new THREE.CircleGeometry(0.07, 18), K.mat.brass, 0, 0.72, 0.177, g); box(0.012, 0.42, 0.006, K.mat.brass, 0, 0.95, 0.176, g);   // pendulum seen through the trunk glass
    box(0.58, 0.04, 0.42, w, 0, 1.54, 0, g); box(0.54, 0.58, 0.38, w, 0, 1.85, 0, g);
    mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.38, 18, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2), w, 0, 2.14, 0, g);   // arched hood top
    mesh(new THREE.CircleGeometry(0.19, 24), K.mat.porcelain, 0, 1.86, 0.195, g);
    const ring = mesh(new THREE.TorusGeometry(0.19, 0.012, 4, 24), K.mat.brass, 0, 1.86, 0.196, g); void ring;
    for (const [l, a] of [[0.13, 0.5], [0.09, 2.2]]) { const hnd = box(0.012, l, 0.004, K.mat.iron, Math.sin(a) * l / 2, 1.86 + Math.cos(a) * l / 2, 0.2, g); hnd.rotation.z = -a; }
    for (const sx of [-1, 0, 1]) mesh(new THREE.SphereGeometry(0.035, 8, 6), K.mat.gold, sx * 0.24, sx ? 2.19 : 2.45, 0.1, g);
}
// curtain panel: pleated, gathered toward its outer edge (+x) at a tie-back; base at y = 0, hangs within 0.12 of the wall
function drapeGeo(w, H) {
    const g = new THREE.PlaneGeometry(w, H, 10, 14).translate(0, H / 2, 0), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), y = P.getY(i), f = y / H, k = 1 - 0.5 * Math.exp(-(((f - 0.42) / 0.16) ** 2));
        P.setXYZ(i, w / 2 - (w / 2 - x) * k, y, 0.045 + 0.028 * Math.sin((x / w + 0.5) * 7 * Math.PI) / k);
    }
    g.computeVertexNormals(); return g;
}
// a pair of curtains on a gilt rod round a window: (x, z) on the wall face at the window's centre, yaw turns local +z into the room
function curtains(K, parent, x, z, yaw, halfOpen, top, w, mat, geo) {
    const g = grp(parent, x, z, yaw);
    for (const s of [-1, 1]) { const m = mesh(geo, mat, s * (halfOpen + w / 2), 0.02, 0, g); m.scale.x = s; box(0.05, 0.05, 0.06, K.mat.gold, s * (halfOpen + w * 0.75), top * 0.42, 0.1, g); }
    const L = 2 * (halfOpen + w) + 0.24, rod = cyl(0.022, 0.022, L, 8, K.mat.gold, 0, top + 0.08, 0.1, g); rod.rotation.z = Math.PI / 2;
    for (const s of [-1, 1]) mesh(new THREE.SphereGeometry(0.045, 10, 8), K.mat.gold, s * L / 2, top + 0.08, 0.1, g);
}

// ------------------------------------------------------------------ paintings (procedural, original)
function paintings(K) {
    if (K.mat.painting5) return [0, 1, 2, 3, 4, 5].map(k => K.mat['painting' + k]);
    const sky = (g, w, h, a, b) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(0, 0, w, h); };
    const draw = [
        (g, w, h) => {   // still life: roses in a vase on umber
            sky(g, w, h, '#3b2418', '#1c100a');
            g.fillStyle = '#c9b48a'; g.beginPath(); g.ellipse(w / 2, h * 0.72, 30, 44, 0, 0, TAU); g.fill(); g.fillRect(w / 2 - 14, h * 0.5, 28, 30);
            for (let i = 0; i < 9; i++) { g.fillStyle = ['#a3122b', '#d9506a', '#f1d9d2'][i % 3]; g.beginPath(); g.arc(w / 2 + Math.cos(i * 2.4) * 34 * (i % 3 + 1) / 3, h * 0.38 + Math.sin(i * 2.4) * 22, 15, 0, TAU); g.fill(); }
        },
        (g, w, h) => {   // the couple: two silhouettes under a heart
            sky(g, w, h, '#e8c9a0', '#9a5a4f');
            g.fillStyle = '#3a1f22'; for (const sx of [-1, 1]) { g.beginPath(); g.arc(w / 2 + sx * 30, h * 0.45, 22, 0, TAU); g.fill(); g.beginPath(); g.ellipse(w / 2 + sx * 36, h * 0.86, 44, 62, 0, Math.PI, TAU); g.fill(); }
            g.fillStyle = '#b3122d'; g.font = '48px Georgia'; g.textAlign = 'center'; g.fillText('♥', w / 2, h * 0.26);
        },
        (g, w, h) => {   // the palace at dusk across the lake
            const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#26305e'); gr.addColorStop(0.5, '#c46a74'); gr.addColorStop(0.62, '#f0a86c'); gr.addColorStop(0.63, '#2a3a52'); gr.addColorStop(1, '#141c2c'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
            g.fillStyle = '#2a1d2c'; g.fillRect(w * 0.2, h * 0.5, w * 0.6, h * 0.13); g.beginPath(); g.arc(w / 2, h * 0.5, 28, Math.PI, TAU); g.fill();
            g.fillStyle = 'rgba(255,214,150,.8)'; for (let i = 0; i < 7; i++) g.fillRect(w * 0.24 + i * w * 0.08, h * 0.55, 5, 9);
        },
        (g, w, h) => {   // a lady in a dark gown, half length, on green
            sky(g, w, h, '#2f4a3c', '#16241c');
            g.fillStyle = '#1b1416'; g.beginPath(); g.ellipse(w / 2, h * 0.95, 70, 95, 0, Math.PI, TAU); g.fill();
            g.fillStyle = '#e6c2a4'; g.beginPath(); g.ellipse(w / 2, h * 0.38, 24, 31, 0, 0, TAU); g.fill(); g.fillRect(w / 2 - 9, h * 0.45, 18, 26); g.beginPath(); g.ellipse(w / 2, h * 0.6, 34, 10, 0, 0, Math.PI); g.fill();
            g.fillStyle = '#4a2a1a'; g.beginPath(); g.ellipse(w / 2, h * 0.31, 28, 20, 0, Math.PI, TAU); g.fill();
            g.fillStyle = '#c23a4a'; g.beginPath(); g.arc(w / 2 + 22, h * 0.62, 6, 0, TAU); g.fill();
        },
        (g, w, h) => {   // a rose garden in summer light, in dabs
            sky(g, w, h, '#a9c4d8', '#f0dcb0'); const r = lcg(23);
            for (let i = 0; i < 700; i++) { const y = r(h * 0.4, h); g.fillStyle = ['#3d6a33', '#5c8a3e', '#2a4a26', '#d9506a', '#f1d9d2', '#e8b04a'][i % 6 < 3 ? i % 3 : 3 + (i % 3) * (y > h * 0.55 ? 1 : 0)]; g.beginPath(); g.arc(r(0, w), y, r(2, 6), 0, TAU); g.fill(); }
        },
        (g, w, h) => {   // a sail on a calm evening sea
            sky(g, w, h, '#f2c48e', '#7a8fb0'); g.fillStyle = '#4f6688'; g.fillRect(0, h * 0.62, w, h * 0.38);
            g.fillStyle = 'rgba(255,230,190,.5)'; for (let i = 0; i < 12; i++) g.fillRect(w * 0.35 + i * 3, h * (0.64 + i * 0.025), w * 0.3 - i * 5, 2);
            g.fillStyle = '#f4efe4'; g.beginPath(); g.moveTo(w * 0.52, h * 0.3); g.lineTo(w * 0.52, h * 0.58); g.lineTo(w * 0.36, h * 0.58); g.fill(); g.fillStyle = '#3a2a20'; g.fillRect(w * 0.34, h * 0.59, w * 0.24, 6);
        },
    ];
    draw.forEach((d, k) => {
        const c = document.createElement('canvas'); c.width = 192; c.height = 240; const g = c.getContext('2d'); d(g, 192, 240);
        const r = lcg(k + 41); g.globalAlpha = 0.06; for (let i = 0; i < 1500; i++) { g.fillStyle = i % 2 ? '#fff' : '#000'; g.fillRect(r(0, 192), r(0, 240), 2, 1); } g.globalAlpha = 1;   // brush grain
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
        K.mat['painting' + k] = new THREE.MeshStandardMaterial({ map: t, roughness: 0.7, envMapIntensity: 0.3, name: 'painting_' + k });
    });
    return [0, 1, 2, 3, 4, 5].map(k => K.mat['painting' + k]);
}

// ------------------------------------------------------------------ 01 entrance hall (CAM_E1)
function entrance(K, inside, F) {
    const M = mats(K), I = instancer(), r = roomById('01');
    // pink runner from the front door to the rotunda passage; u across (gold edges once), v in metres
    { const z0 = 20.4, z1 = r.z1 - 0.1, L = z1 - z0, g = new THREE.PlaneGeometry(2.4, L).rotateX(-Math.PI / 2), uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * L);
        mesh(g, M.runnerPink, 0, 0.006, (z0 + z1) / 2, inside); }
    // a gilt console with a black marble top, a mirror over it and two candlesticks; one on each side wall, between the windows
    for (const side of [-1, 1]) {
        const xw = side * r.x1, n = -side, g = grp(inside, xw, 27, n * Math.PI / 2);   // local z = into the room
        box(1.56, 0.04, 0.5, K.mat.marbleBlack, 0, 0.84, 0.3, g);
        box(1.44, 0.12, 0.42, K.mat.gold, 0, 0.76, 0.29, g);
        for (const lx of [-0.66, 0.66]) for (const lz of [0.12, 0.47]) cyl(0.035, 0.02, 0.7, 8, K.mat.gold, lx, 0.35, lz, g);
        box(1.32, 0.03, 0.03, K.mat.gold, 0, 0.14, 0.29, g); cyl(0.05, 0.05, 0.02, 12, K.mat.gold, 0, 0.165, 0.29, g); mesh(new THREE.SphereGeometry(0.05, 10, 8), K.mat.gold, 0, 0.21, 0.29, g);
        box(1.12, 2.02, 0.01, M.mirror, 0, 2.45, 0.04, g);
        for (const [w, h, x, y] of [[1.3, 0.09, 0, 1.39], [1.3, 0.09, 0, 3.51], [0.09, 2.2, -0.605, 2.45], [0.09, 2.2, 0.605, 2.45]]) box(w, h, 0.06, K.mat.gold, x, y, 0.03, g);
        const crest = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.025, 6, 20, Math.PI), K.mat.gold); crest.position.set(0, 3.56, 0.03); g.add(crest);
        mesh(new THREE.SphereGeometry(0.05, 10, 8), K.mat.gold, 0, 3.76, 0.04, g);
        for (const lx of [-0.55, 0.55]) {
            lathe([[0, 0], [0.07, 0], [0.07, 0.02], [0.03, 0.05], [0.02, 0.2], [0.035, 0.24], [0.015, 0.3], [0.04, 0.33], [0, 0.34]], 12, K.mat.gold, g).position.set(lx, 0.86, 0.3);
            mesh(geos().candle, K.mat.porcelain, lx, 1.2, 0.3, g); mesh(geos().flame, K.mat.flame, lx, 1.365, 0.3, g);
        }
        vase(K, I, inside, xw + n * 0.3, 0.86, 27, 0.55, 14);
        light(inside, xw + n * 0.4, 1.45, 27, 0.3, 6);
    }
    // blue-and-white vases of red and white roses on dark marble pedestals, flanking the rotunda arch and the front door
    for (const x of [-4.2, 4.2]) for (const z of [21.55, 32.45]) { darkPlinth(K, inside, x, z, 0.62, 1.0); vase(K, I, inside, x, 1.0, z, 1.1, 30); }
    // sconces either side of the arch, long-case clocks in the north corners, potted shrubs in the south corners
    for (const sx of [-1, 1]) { sconce(K, inside, sx * 3.45, 3.1, r.z0, 0); light(inside, sx * 3.45, 3.2, r.z0 + 0.3, 0.3, 6); }
    for (const n of ['clock_W', 'clock_E']) { const [, , x, z, , , yaw] = NR(F, '01', n); clock(K, inside, x, z, yaw); }
    for (const n of ['plant_SW', 'plant_SE']) { const [, , x, z] = NR(F, '01', n); plant(K, I, inside, x, z, 1.0); }
    // a little salon in each half of the hall: a guéridon of roses between two burgundy bergères, on a rug
    for (const sd of ['W', 'E']) {
        const [, , x, z] = NR(F, '01', 'table_' + sd);
        mesh(new THREE.BoxGeometry(3.0, 0.012, 3.9), M.rugRose, x, 0.006, z, inside);
        gueridon(K, inside, x, z, 0.55, 0.78); urn(K, I, inside, x, 0.78, z, 0.5, K.mat.porcelain, K.mat.rose, 26, 3);
        for (const n of ['1', '2']) { const [, , cx, cz, , , yaw] = NR(F, '01', `chair_${sd}${n}`); armchair(K, inside, cx, cz, yaw, M.velvetBurgundy, K.mat.gold); }
    }
    // paintings on the north wall between the arch and the clocks; sconces either side of the front door; curtains at every window
    const art = paintings(K);
    for (const sx of [-1, 1]) framed(K, inside, sx * 6.0, 4.1, r.z0, 0, 1.5, 1.9, sx < 0 ? art[3] : art[5]);
    for (const sx of [-1, 1]) { sconce(K, inside, sx * 2.95, 3.1, r.z1, Math.PI); light(inside, sx * 2.95, 3.2, r.z1 - 0.3, 0.3, 6); }
    { const dg = drapeGeo(0.55, 6.0);
        for (const sx of [-1, 1]) curtains(K, inside, sx * 6.5, r.z1, Math.PI, 1.16, 6.0, 0.55, K.mat.linen, dg);
        for (const sx of [-1, 1]) for (const z of [24, 30]) curtains(K, inside, sx * r.x1, z, -sx * Math.PI / 2, 1.16, 6.0, 0.55, K.mat.linen, dg); }
    chandelier(K, inside, 0, 4.9, 27, 1.5, r.h);
    light(inside, 0, 5.4, 27, 1.5, 14);
    I.flush(inside);
}

// ------------------------------------------------------------------ 02 rotunda (CAM_R1, CAM_R_S1, CAM_R_S2)
function sculpture(K, i, parent) {   // abstract marble forms, local +z faces the viewer, base at y = 0
    const g = new THREE.Group(); parent.add(g);
    if (i === 0) {   // two figures entwined, rising to a kiss
        cyl(0.3, 0.33, 0.08, 32, K.mat.marbleBlack, 0, 0.04, 0, g);
        for (const [ph, h] of [[0, 1.28], [Math.PI, 1.2]]) {
            const pts = []; for (let k = 0; k <= 24; k++) { const t = k / 24, r = 0.15 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05)), 0.8) + 0.035, a = ph + t * 1.7 * Math.PI; pts.push(V(Math.cos(a) * r, 0.08 + t * h, Math.sin(a) * r)); }
            mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 0.055, 10), K.mat.marbleIvory, 0, 0, 0, g);
            const e = pts.at(-1); mesh(new THREE.SphereGeometry(0.085, 16, 12), K.mat.marbleIvory, e.x * 1.4, e.y + 0.07, e.z * 1.4, g);
        }
    } else if (i === 1) {   // a heart of rose marble on a slender stem
        cyl(0.26, 0.3, 0.08, 32, K.mat.marbleBlack, 0, 0.04, 0, g); cyl(0.05, 0.08, 0.22, 16, K.mat.gold, 0, 0.19, 0, g);
        const s = new THREE.Shape(); s.moveTo(5, 5); s.bezierCurveTo(5, 5, 4, 0, 0, 0); s.bezierCurveTo(-6, 0, -6, 7, -6, 7); s.bezierCurveTo(-6, 11, -3, 15.4, 5, 19);
        s.bezierCurveTo(12, 15.4, 16, 11, 16, 7); s.bezierCurveTo(16, 7, 16, 0, 10, 0); s.bezierCurveTo(7, 0, 5, 5, 5, 5);
        const h = new THREE.ExtrudeGeometry(s, { depth: 3, bevelEnabled: true, bevelThickness: 1.6, bevelSize: 1.2, bevelSegments: 4, curveSegments: 20 });
        h.center(); h.rotateZ(Math.PI); h.scale(0.034, 0.034, 0.034); h.computeBoundingBox(); h.translate(0, 0.3 - h.boundingBox.min.y, 0);
        const m = mesh(h, K.mat.marbleRose, 0, 0, 0, g); m.rotation.z = 0.12;
    } else {   // a swan in profile on still water
        const base = cyl(0.36, 0.4, 0.07, 32, K.mat.marbleBlack, 0, 0.035, 0, g); base.scale.z = 0.7;
        mesh(new THREE.SphereGeometry(1, 24, 16).scale(0.34, 0.17, 0.2), K.mat.marbleIvory, -0.04, 0.22, 0, g);
        const neck = new THREE.CatmullRomCurve3([V(0.24, 0.26, 0), V(0.32, 0.5, 0), V(0.2, 0.74, 0), V(0.24, 0.92, 0), V(0.34, 0.95, 0)]);
        mesh(new THREE.TubeGeometry(neck, 40, 0.042, 10), K.mat.marbleIvory, 0, 0, 0, g);
        mesh(new THREE.SphereGeometry(0.06, 14, 10).scale(1.25, 0.9, 0.85), K.mat.marbleIvory, 0.35, 0.95, 0, g);
        const beak = mesh(new THREE.ConeGeometry(0.022, 0.1, 8), K.mat.gold, 0.45, 0.93, 0, g); beak.rotation.z = -Math.PI / 2 - 0.35;
        for (const sz of [-1, 1]) { const w = mesh(new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, Math.PI / 2).scale(0.28, 0.17, 0.09), K.mat.marbleIvory, -0.08, 0.27, sz * 0.1, g); w.rotation.set(sz * 0.45, 0, 0.25); }
        const tail = mesh(new THREE.ConeGeometry(0.06, 0.18, 10), K.mat.marbleIvory, -0.4, 0.3, 0, g); tail.rotation.z = Math.PI / 2 + 0.5;
    }
    return g;
}
function rotunda(K, inside, F) {
    const M = mats(K), I = instancer(), art = paintings(K), wallR = 16;
    F.filter(f => /^plinth_/.test(f[1])).forEach(([, name, x, z, hx, , , h]) => {
        darkPlinth(K, inside, x, z, hx * 2, h);
        const g = sculpture(K, +name.slice(-1) - 1, inside), n = Math.hypot(x, z);
        g.position.set(x, h, z); g.rotation.y = Math.atan2(-x / n, -z / n);   // face the fountain, like the SCULPTURE anchors
    });
    // every wall bay that is not a doorway: a painting on a pale mount high between the columns, an uplight bowl either side
    const pics = [art[0], art[3], art[1], art[4], art[5], art[2]];
    for (let k = 0; k < 16; k++) {
        if (k % 4 === 0) continue;   // facets 0, 4, 8, 12 hold the doors
        const a = k / 16 * TAU, cx = Math.cos(a) * wallR, cz = Math.sin(a) * wallR, yaw = Math.atan2(-Math.cos(a), -Math.sin(a)), tx = -Math.sin(a), tz = Math.cos(a);
        framed(K, inside, cx, 6.9, cz, yaw, 2.0, 2.6, pics[k % 6], 0.12);
        for (const s of [-1, 1]) bowlSconce(K, inside, cx + tx * s * 1.95, 4.4, cz + tz * s * 1.95, yaw);
        light(inside, cx * 0.97, 4.6, cz * 0.97, 0.4, 8);
    }
    // ivory urns of pink and white flowers on black pedestals in the bays beside the doors; tall figs in the diagonal bays
    for (let i = 1; i <= 8; i++) { const [, , x, z] = NR(F, '02', 'urn_' + i); darkPlinth(K, inside, x, z, 0.6, 1.1); urn(K, I, inside, x, 1.1, z, 0.95, K.mat.marbleIvory, K.mat.rosePink, 34, 3); }
    for (let i = 1; i <= 4; i++) { const [, , x, z] = NR(F, '02', 'plant_' + i); plant(K, I, inside, x, z, 1.05, true); }
    // the seating group: burgundy camel-back sofa on the settee row (seats SEAT_02_01/02), two bergères turned to it, a side table, a rug
    const s = row(F, 'settee_NE');
    if (s) {
        const [, , x, z, , , yaw] = s, fx = -Math.SQRT1_2, fz = Math.SQRT1_2;   // the sofa faces the fountain
        mesh(new THREE.BoxGeometry(4.8, 0.012, 3.2), M.rugRose, x + fx * 0.55, 0.006, z + fz * 0.55, inside).rotation.y = yaw;
        sofa(K, inside, x, z, yaw);
        for (const n of ['armchair_1', 'armchair_2']) { const [, , cx, cz, , , cy] = NR(F, '02', n); armchair(K, inside, cx, cz, cy, M.velvetBurgundy); }
        const [, , tx, tz, , , ty] = NR(F, '02', 'side_table'); sideTable(K, inside, tx, tz, ty, 0.5, 0.58); vase(K, I, inside, tx, 0.58, tz, 0.55, 12);
        tableLamp(K, inside, tx + 0.14, 0.58, tz - 0.14); light(inside, tx, 1.0, tz, 0.4, 7);
    }
    for (let i = 1; i <= 4; i++) {
        const [, , tx, tz] = NR(F, '02', `tete_${i}_table`);
        gueridon(K, inside, tx, tz, 0.27, 0.62); tableLamp(K, inside, tx, 0.62, tz); light(inside, tx, 1.05, tz, 0.4, 7);
        for (const c of ['a', 'b']) { const [, , cx, cz, , , yaw] = NR(F, '02', `tete_${i}_chair_${c}`); armchair(K, inside, cx, cz, yaw, M.velvetBurgundy); }
    }
    // four gilt chandeliers on long rods over the door axes, between the fountain and the columns
    for (const [x, z] of [[9.5, 0], [-9.5, 0], [0, 9.5], [0, -9.5]]) {
        const domeY = 18 + 9 * Math.sqrt(1 - (9.5 / 16) ** 2) - 0.1;
        chandelier(K, inside, x, 8.0, z, 1.15, domeY); light(inside, x, 8.6, z, 1.2, 14);
    }
    I.flush(inside);
}

// ------------------------------------------------------------------ 03 / 04 galleries (CAM_G1)
function bust(K, parent, x, y, z, yaw) {   // a classical marble bust, 0.55 m
    const g = grp(parent, x, z, yaw, y), m = K.mat.marbleIvory;
    lathe([[0, 0], [0.11, 0], [0.11, 0.04], [0.06, 0.08], [0.05, 0.14], [0, 0.14]], 16, m, g);
    mesh(new THREE.SphereGeometry(1, 18, 10, 0, TAU, 0, Math.PI / 2).scale(0.2, 0.2, 0.12), m, 0, 0.14, 0, g);
    cyl(0.045, 0.05, 0.1, 10, m, 0, 0.36, 0.0, g);
    mesh(new THREE.SphereGeometry(1, 16, 12).scale(0.085, 0.11, 0.095), m, 0, 0.47, 0.01, g);
    mesh(new THREE.SphereGeometry(1, 12, 8).scale(0.09, 0.07, 0.09), m, 0, 0.52, -0.015, g);   // hair
}
function gallery(id, K, inside, F) {
    const M = mats(K), I = instancer(), r = roomById(id), Gm = geos();
    // red runner the length of the room, arch to arch
    { const x0 = r.x0 + 0.15, x1 = r.x1 - 0.15, L = x1 - x0, g = new THREE.PlaneGeometry(2.6, L).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * L);
        mesh(g, K.mat.runnerRed, (x0 + x1) / 2, 0.006, 0, inside); }
    // picture light: brass back plate, arm and hood in one geometry (local: wall face at z = 0, out = +z), a glowing strip below
    const lamp = mergeGeometries([new THREE.BoxGeometry(0.14, 0.09, 0.02).translate(0, 0, 0.01), new THREE.BoxGeometry(0.02, 0.02, 0.26).translate(0, 0, 0.14),
        new THREE.CylinderGeometry(0.035, 0.035, 0.62, 10).rotateZ(Math.PI / 2).translate(0, -0.03, 0.27)]);
    const strip = new THREE.BoxGeometry(0.56, 0.012, 0.03).translate(0, -0.066, 0.27), wash = new THREE.PlaneGeometry(2.7, 2.5).translate(0, -0.95, 0);
    M.wash ||= (() => {   // the pool of light a picture lamp throws on the wall (fake, additive)
        const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), rg = g.createRadialGradient(64, 8, 0, 64, 8, 124);
        rg.addColorStop(0, 'rgba(255,255,255,.55)'); rg.addColorStop(0.45, 'rgba(255,255,255,.18)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
        return new THREE.MeshBasicMaterial({ map: t, color: '#ffd9a6', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, name: 'picture_wash' });
    })();
    for (const k of [0, 1, 2, 3, 4]) {
        const x = r.x0 + 2 + k * 4;
        for (const [z, out] of [[r.z0, 1], [r.z1, -1]]) {   // photo slots at y 2.9, 1.9 x 1.4: lamp above, wash behind, plaque below
            const ry = out > 0 ? 0 : Math.PI;
            I.add(lamp, K.mat.brass, at(x, 3.95, z, ry)); I.add(strip, K.mat.bulb, at(x, 3.95, z, ry));
            I.add(wash, M.wash, at(x, 3.95, z + out * 0.008, ry));
            box(0.32, 0.1, 0.012, K.mat.brass, x, 1.86, z + out * 0.006, inside);
            light(inside, x, 3.85, z + out * 0.45, 0.35, 6);
        }
    }
    // corners: black pedestals; a marble bust at the west end, a blue-and-white vase at the east; a small potted shrub in each corner
    F.filter(f => f[1] === 'plinth_vase').forEach(([, , x, z, hx]) => {
        const west = x < (r.x0 + r.x1) / 2; darkPlinth(K, inside, x, z, hx * 2, 1.05);
        if (west) bust(K, inside, x, 1.05, z, Math.PI / 2); else vase(K, I, inside, x, 1.05, z, 1.1);
    });
    for (const x of [r.x0 + 0.42, r.x1 - 0.42]) for (const z of [-6.5, 6.5]) plant(K, I, inside, x, z, 0.62);
    // the middle of the room: leather poufs in pairs either side of the runner, black pedestals with tall vases
    for (let i = 1; i <= 4; i++) { const [, , x, z] = NR(F, id, 'pouf_' + i); pouf(K, inside, x, z); }
    for (let i = 1; i <= 4; i++) { const [, , x, z] = NR(F, id, 'vase_plinth_' + i); darkPlinth(K, inside, x, z, 0.6, 1.0); vase(K, I, inside, x, 1.0, z, 1.15, i % 2 ? 0 : 22); }
    // along each photo wall: two museum benches facing the pictures, a guéridon of roses in the middle, pedestals between the pictures
    for (const n of ['bench_N1', 'bench_N2', 'bench_S1', 'bench_S2']) { const [, , x, z, , , yaw] = NR(F, id, n); bench(K, I, inside, x, z, yaw); }
    for (const n of ['gueridon_N', 'gueridon_S']) { const [, , x, z] = NR(F, id, n); gueridon(K, inside, x, z, 0.5, 0.78); urn(K, I, inside, x, 0.78, z, 0.55, K.mat.marbleIvory, K.mat.rosePink, 30, 3); }
    for (let k = 1; k <= 4; k++) for (const sd of ['N', 'S']) {
        const [, , x, z] = NR(F, id, `pedestal_${sd}${k}`); darkPlinth(K, inside, x, z, 0.4, 1.05);
        if ((k + (sd === 'N' ? 0 : 1)) % 3 === 0) bust(K, inside, x, 1.05, z, sd === 'N' ? 0 : Math.PI);
        else if (k % 2) vase(K, I, inside, x, 1.05, z, 0.8, 16); else urn(K, I, inside, x, 1.05, z, 0.5, K.mat.porcelain, K.mat.rose, 22, 3);
    }
    // end walls: a painting either side of the arch with a sconce beside it; two chandeliers down the room
    const art = paintings(K);
    for (const [wx, yaw] of [[r.x0, Math.PI / 2], [r.x1, -Math.PI / 2]]) for (const s of [-1, 1]) {
        framed(K, inside, wx, 3.7, s * 4.9, yaw, 1.2, 1.5, art[(s < 0 ? 3 : 5) - (wx === r.x0 ? 0 : 1)]);
        sconce(K, inside, wx, 2.9, s * 3.15, yaw); light(inside, wx + Math.sin(yaw) * 0.3, 3.0, s * 3.15, 0.3, 6);
    }
    for (const x of [r.x0 + 5, r.x1 - 5]) { chandelier(K, inside, x, 4.9, 0, 1.05, r.h); light(inside, x, 5.4, 0, 1.0, 11); }
    // the bench under SEAT_xx anchors (seat top 0.45): walnut case, buttoned leather top
    const o = row(F, 'ottoman');
    if (o) {
        const [, , x, z, hx, hz, yaw, h] = o, g = grp(inside, x, z, yaw);
        box(hx * 2, 0.06, hz * 2, K.mat.walnut, 0, 0.03, 0, g);
        box(hx * 2 - 0.06, h - 0.2, hz * 2 - 0.06, K.mat.walnut, 0, 0.06 + (h - 0.2) / 2, 0, g);
        box(hx * 2 - 0.02, 0.02, hz * 2 - 0.02, K.mat.gold, 0, h - 0.13, 0, g);
        mesh(cushion(hx * 2 - 0.04, 0.12, hz * 2 - 0.04, 0.05), M.leather, 0, h - 0.06, 0, g);
        g.updateMatrix();
        for (let i = 0; i < 6; i++) for (const lz of [-0.18, 0.18]) I.add(Gm.button, K.mat.gold, at((i - 2.5) * 0.36, h - 0.004, lz).premultiply(g.matrix));
    }
    I.flush(inside);
}

// ------------------------------------------------------------------ 06 portrait studio (CAM_S1, CAM_S3)
function studio(K, inside, F) {
    const M = mats(K), I = instancer(), wood = K.mat.walnut, r = roomById('06'), [cx, cz] = r.c, art = paintings(K);
    // the round dais (nav: raised circle r 2, h 0.3 at -77,-2.2): burgundy drum, rose velvet top, gold rims, on a floral carpet
    { const x = -77, z = -2.2;
        mesh(new THREE.BoxGeometry(8.4, 0.012, 7.2), M.floral, x, 0.006, -1.6, inside);
        cyl(2, 2, 0.3, 64, M.velvetBurgundy, x, 0.15, z, inside);
        const top = new THREE.Mesh(new THREE.CircleGeometry(1.95, 64), M.velvetRose); top.rotation.x = -Math.PI / 2; top.position.set(x, 0.302, z); inside.add(top);
        for (const [rr, y] of [[1.97, 0.3], [2.0, 0.03]]) { const t = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.03, 6, 96), K.mat.gold); t.rotation.x = Math.PI / 2; t.position.set(x, y, z); inside.add(t); }
        // on the dais edge: two stools and two little tables with jars of brushes (clear of the sitters' marks)
        for (const [sx, sz] of [[-78.75, -1.45], [-75.25, -1.45]]) {
            cyl(0.17, 0.17, 0.035, 16, wood, sx, 0.3 + 0.5, sz, inside);
            for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.4; beam([sx + Math.cos(a) * 0.2, 0.3, sz + Math.sin(a) * 0.2], [sx + Math.cos(a) * 0.1, 0.79, sz + Math.sin(a) * 0.1], 0.03, wood, inside); }
        }
        for (const [tx, tz] of [[-78.6, -3.4], [-75.4, -3.4]]) {
            const g = sideTable(K, inside, tx, tz, 0, 0.36, 0.72); g.position.y = 0.3;
            for (const [jx, c] of [[-0.1, K.mat.rose], [0, K.mat.leaf], [0.1, K.mat.gold]]) {
                cyl(0.03, 0.03, 0.09, 10, K.mat.porcelain, tx + jx, 1.065, tz, inside);
                for (const d of [-0.012, 0.012]) beam([tx + jx + d, 1.03, tz], [tx + jx + d * 3, 1.25, tz + d], 0.006, c, inside);
            }
        }
    }
    // backdrop: taupe paper on a gilt frame (inside its 3.2 x 0.24 footprint)
    { const b = row(F, 'backdrop'); if (b) { const [, , x, z, hx, , , h] = b;
        for (const s of [-1, 1]) { beam([x + s * (hx - 0.05), 0, z - 0.11], [x + s * (hx - 0.05), h, z], 0.035, K.mat.gold, inside); beam([x + s * (hx - 0.05), 0, z + 0.11], [x + s * (hx - 0.05), h, z], 0.035, K.mat.gold, inside); }
        const rod = cyl(0.022, 0.022, hx * 2, 10, K.mat.gold, x, h - 0.04, z, inside); rod.rotation.z = Math.PI / 2;
        mesh(new THREE.PlaneGeometry(hx * 2 - 0.16, h - 0.1), M.taupe, x, (h - 0.1) / 2, z, inside); } }
    // easels: A-frame in walnut, canvas leaning back on the ledge, painted face toward the painter (+z)
    F.filter(f => /^easel_/.test(f[1])).forEach(([, , x, z, , , yaw], k) => {
        const g = grp(inside, x, z, yaw);
        for (const s of [-1, 1]) beam([s * 0.32, 0, 0.18], [s * 0.05, 1.8, 0], 0.035, wood, g);
        beam([0, 0, -0.32], [0, 1.6, -0.02], 0.035, wood, g);
        box(0.06, 1.1, 0.03, wood, 0, 1.2, 0.04, g).rotation.x = -0.1;
        box(0.8, 0.03, 0.09, wood, 0, 0.74, 0.15, g);
        const c = new THREE.Group(); c.position.set(0, 1.2, 0.1); c.rotation.x = -0.1; g.add(c);
        box(0.72, 0.9, 0.025, K.mat.linen, 0, 0, 0, c);
        mesh(new THREE.PlaneGeometry(0.7, 0.88), art[k % 3], 0, 0, 0.0135, c);
        box(0.08, 0.05, 0.06, wood, 0, 0.48, 0.0, c);
    });
    // a large-format camera on a walnut tripod, aimed at the dais
    { const c = row(F, 'camera'); if (c) { const [, , x, z, , , , h] = c, g = grp(inside, x, z, Math.atan2(-77 - x, -2.2 - z));
        for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; beam([Math.cos(a) * 0.31, 0, Math.sin(a) * 0.31], [Math.cos(a) * 0.05, h - 0.33, Math.sin(a) * 0.05], 0.03, wood, g);
            cyl(0.018, 0.012, 0.04, 6, K.mat.brass, Math.cos(a) * 0.31, 0.02, Math.sin(a) * 0.31, g); }
        cyl(0.07, 0.08, 0.06, 12, K.mat.brass, 0, h - 0.3, 0, g);
        box(0.24, 0.24, 0.2, wood, 0, h - 0.15, -0.06, g);
        mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.18, 4, 1, true).rotateY(Math.PI / 4).rotateX(Math.PI / 2), K.mat.blackLacquer, 0, h - 0.15, 0.13, g);   // bellows
        box(0.17, 0.17, 0.02, wood, 0, h - 0.15, 0.23, g);
        const lens = cyl(0.045, 0.05, 0.08, 16, K.mat.brass, 0, h - 0.15, 0.28, g); lens.rotation.x = Math.PI / 2;
        const glass = new THREE.Mesh(new THREE.CircleGeometry(0.036, 16), K.mat.blackLacquer); glass.position.set(0, h - 0.15, 0.321); g.add(glass);
        const cloth = mesh(new THREE.PlaneGeometry(0.42, 0.5, 4, 4), K.mat.blackLacquer, 0, h - 0.12, -0.2, g); cloth.rotation.x = 0.5; cloth.material = M.taupe; } }   // focusing cloth
    // two studio lamps on gilt tripods either side of the backdrop: a gold can with a glowing face, turned to the sitters
    const can = new THREE.CylinderGeometry(0.24, 0.24, 0.42, 20, 1, true).rotateX(Math.PI / 2), cap = new THREE.CircleGeometry(0.24, 20).rotateY(Math.PI);
    for (const n of ['softbox_W', 'softbox_E']) {
        const [, , x, z] = row(F, n) || [0, 0, n.endsWith('W') ? -80.6 : -73.4, -4.4];
        for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.3; beam([x + Math.cos(a) * 0.36, 0, z + Math.sin(a) * 0.36], [x, 0.85, z], 0.025, K.mat.gold, inside); }
        cyl(0.016, 0.016, 1.25, 8, K.mat.gold, x, 1.45, z, inside);
        const head = new THREE.Group(); head.position.set(x, 2.15, z); inside.add(head); head.lookAt(-77, 1.1, -2.2);
        mesh(can, K.mat.gold, 0, 0, 0, head); mesh(cap, K.mat.gold, 0, 0, -0.21, head);
        mesh(new THREE.CircleGeometry(0.23, 20), M.softbox, 0, 0, 0.2, head);
        box(0.52, 0.03, 0.03, K.mat.gold, 0, -0.05, 0, head);
        light(inside, x, 2.15, z, 0.8, 8, '#fff3df');
    }
    // cream curtains on gilt rods at every window
    const dg = drapeGeo(0.5, 5.55);
    for (let k = 0; k < 12; k++) {
        if (k === 0 || k === 6) continue;   // the doors
        const a = k / 12 * TAU, x = cx + Math.cos(a) * r.a, z = cz + Math.sin(a) * r.a;
        curtains(K, inside, x, z, Math.atan2(-Math.cos(a), -Math.sin(a)), 1.04, 5.55, 0.5, K.mat.linen, dg);
    }
    // beside the curtains: two candle sconces and two small paintings
    const onFacet = (k, lat) => { const a = k / 12 * TAU, tx = -Math.sin(a), tz = Math.cos(a); return [cx + Math.cos(a) * r.a + tx * lat, cz + Math.sin(a) * r.a + tz * lat, Math.atan2(-Math.cos(a), -Math.sin(a))]; };
    for (const k of [4, 8]) { const [x, z, yaw] = onFacet(k, k === 4 ? 2.0 : -2.0); sconce(K, inside, x, 3.2, z, yaw); light(inside, x - Math.cos(k / 12 * TAU) * 0.3, 3.3, z - Math.sin(k / 12 * TAU) * 0.3, 0.3, 6); }
    for (const [k, lat, p] of [[2, 2.0, art[1]], [10, -2.0, art[2]]]) { const [x, z, yaw] = onFacet(k, lat); framed(K, inside, x, 3.0, z, yaw, 0.46, 0.58, p); }
    // two canvases leaning under a window, back to the room
    for (const [lat, p] of [[-1.3, art[1]], [-1.85, art[0]]]) { const [x, z, yaw] = onFacet(9, lat), g = grp(inside, x, z, yaw);
        const c = box(0.55, 0.68, 0.03, K.mat.linen, 0, 0.34, 0.15, g); c.rotation.x = -0.18; c.position.y = 0.335;
        const f = mesh(new THREE.PlaneGeometry(0.53, 0.66), p, 0, 0.335, 0.168, g); f.rotation.x = -0.18; }
    // the sitters' corner: a green bergère and a black side table with a little bust and a vase
    { const [, , x, z, , , yaw] = NR(F, '06', 'armchair'); armchair(K, inside, x, z, yaw, M.velvetGreen, K.mat.blackLacquer); }
    { const [, , x, z, hx, hz, yaw, h] = NR(F, '06', 'side_table'), g = grp(inside, x, z, yaw);
        box(hx * 2, 0.04, hz * 2, K.mat.blackLacquer, 0, h - 0.02, 0, g); box(hx * 2 - 0.06, 0.1, hz * 2 - 0.06, K.mat.blackLacquer, 0, h - 0.09, 0, g);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) tube([[sx * (hx - 0.06), h - 0.12, sz * (hz - 0.05)], [sx * (hx - 0.02), 0.45, sz * (hz - 0.02)], [sx * (hx - 0.08), 0.12, sz * (hz - 0.06)], [sx * (hx - 0.04), 0, sz * (hz - 0.03)]], 0.022, K.mat.blackLacquer, g, 10);
        g.updateMatrixWorld(true);
        const p = V(-0.22, h, 0).applyMatrix4(g.matrixWorld), q = V(0.22, h, 0).applyMatrix4(g.matrixWorld);
        urn(K, I, inside, p.x, h, p.z, 0.32, K.mat.porcelain, K.mat.rose, 14, 3); cyl(0.05, 0.06, 0.03, 10, K.mat.gold, q.x, h + 0.015, q.z, inside);
        mesh(geos().candle, K.mat.porcelain, q.x, h + 0.03, q.z, inside); mesh(geos().flame, K.mat.flame, q.x, h + 0.19, q.z, inside); }
    for (const n of ['plant', 'plant_2']) { const [, , x, z] = NR(F, '06', n); plant(K, I, inside, x, z, 1.0, true); }
    // the waiting corner by the garden door: a camel-back sofa turned to the dais, a round tea table of roses, on a floral rug
    { const [, , x, z, , , yaw] = NR(F, '06', 'sofa'), fx = Math.sin(yaw), fz = Math.cos(yaw);
        mesh(new THREE.BoxGeometry(3.4, 0.012, 2.8), M.floral, x + fx * 0.6, 0.006, z + fz * 0.6, inside).rotation.y = yaw;
        sofa(K, inside, x, z, yaw);
        const [, , tx, tz] = NR(F, '06', 'coffee_table'); gueridon(K, inside, tx, tz, 0.4, 0.5); urn(K, I, inside, tx, 0.5, tz, 0.4, K.mat.porcelain, K.mat.rose, 20, 3);
        tableLamp(K, inside, tx - 0.22, 0.5, tz + 0.1); light(inside, tx, 1.0, tz, 0.4, 7); }
    // chandelier with little shades, hung from the dome over the middle of the room
    chandelier(K, inside, cx, 4.6, cz, 1.0, r.h + r.a * 0.55 - 0.05, true);
    light(inside, cx, 5.0, cz, 1.0, 11);
    I.flush(inside);
}

export const ROOMS = {
    '01': (K, inside, F) => entrance(K, inside, F),
    '02': (K, inside, F) => rotunda(K, inside, F),
    '03': (K, inside, F) => gallery('03', K, inside, F),
    '04': (K, inside, F) => gallery('04', K, inside, F),
    '06': (K, inside, F) => studio(K, inside, F),
};

// The intimate wing furnished in code: 09 gift room, 11 secret garden, 12 private cinema, 13 star observatory.
// Collider-backed pieces sit on their FURNITURE rows (raw.js); everything someone sits at, reads or looks through is
// placed from the anchors raw.js itself generates (buildRaw), so the props and the gameplay positions cannot drift.
// Plain meshes are merged by kit.batch (one draw per material); repeats are InstancedMesh (userData.keep).
// No lights here: flames, shades and footlights are emissive (K.glow / K.mat.flame); every fixture is declared on
// inside.userData.lights ({ p, color, power, dist }) and the app puts a few real lights at the ones nearest the player.
// Looks follow the reference renders (folder 20: CAM_F1/F4 gift room, CAM_C1-3 cinema, CAM_O2/O3 observatory).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mesh, box, cyl, lathe, rand } from '../kit.js';
import { roomById, OPENINGS, DOOR } from '../plan.js';
import { buildRaw } from '../raw.js';

const TAU = Math.PI * 2, D2R = Math.PI / 180;
const _q = new THREE.Quaternion(), _e = new THREE.Euler();
// transform: position, yaw, scale (number or [x,y,z]), then pitch/roll (applied before the yaw)
const M = (x, y, z, ry = 0, s = 1, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s));
const yawOf = (fx, fz) => Math.atan2(fx, fz);   // rotation.y that turns local +z to (fx, fz)
const np = g => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; };

function inst(geo, mat, ms, parent) {
    const im = new THREE.InstancedMesh(geo, mat, ms.length); ms.forEach((m, i) => im.setMatrixAt(i, m)); im.instanceMatrix.needsUpdate = true;
    im.userData.keep = true; parent.add(im); return im;
}
// a compound prop authored once in a local frame (parts per material), instanced on many frames: one draw per material
function prop() {
    const parts = new Map();
    const P = {
        add(geo, mat, m) { if (m) geo.applyMatrix4(m); (parts.get(mat) || parts.set(mat, []).get(mat)).push(np(geo)); return P; },
        place(frames, parent) { for (const [mat, list] of parts) inst(mergeGeometries(list, false), mat, frames, parent); return P; },
    };
    return P;
}
function group(parent, x, z, yaw = 0, y = 0) { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw; parent.add(g); return g; }
function torus(r, t, mat, x, y, z, parent, rx = Math.PI / 2, seg = 40) { const m = mesh(new THREE.TorusGeometry(r, t, 6, seg), mat, x, y, z, parent); m.rotation.x = rx; return m; }
// rounded cushion w x h x d centred on the origin (top/bottom edges bevelled, corners rounded)
function cushion(w, h, d, r = 0.05) {
    const b = Math.min(r, h / 2 - 0.005), hw = w / 2 - b, hd = d / 2 - b, c = Math.min(r, hw, hd) * 0.9, s = new THREE.Shape();
    s.moveTo(-hw + c, -hd); s.lineTo(hw - c, -hd); s.quadraticCurveTo(hw, -hd, hw, -hd + c); s.lineTo(hw, hd - c); s.quadraticCurveTo(hw, hd, hw - c, hd);
    s.lineTo(-hw + c, hd); s.quadraticCurveTo(-hw, hd, -hw, hd - c); s.lineTo(-hw, -hd + c); s.quadraticCurveTo(-hw, -hd, -hw + c, -hd);
    const g = new THREE.ExtrudeGeometry(s, { depth: h - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 3 });
    g.translate(0, 0, -(h - 2 * b) / 2); g.rotateX(-Math.PI / 2); return g;
}
// pleated fabric: local x across (w), y up from 0 to h, pleats bulge toward +z. outer = ±1 gathers it to that edge at tieY
// (tie-back), sag > 0 scallops the bottom edge into `swags`. UVs in metres. edge(x) gives the bottom edge point (for fringe).
function fabric(w, h, { dp = 0.07, pitch = 0.17, outer = 0, tieY = 0, tieK = 1, sag = 0, swags = 1 } = {}) {
    const nx = Math.max(8, Math.ceil(w / pitch) * 4), ny = outer ? 16 : 1, sw = w / swags;
    const g = new THREE.PlaneGeometry(w, h, nx, ny); g.translate(0, h / 2, 0);
    const P = g.attributes.position, UV = g.attributes.uv, zOf = u => dp * (0.5 + 0.5 * Math.sin(u / pitch * TAU)), yOf = u => sag * (1 - Math.sin(Math.PI * (((u + w / 2) % sw) / sw)));
    for (let i = 0; i < P.count; i++) {
        const u = P.getX(i); let x = u, y = P.getY(i), z = zOf(u);
        if (sag && y < 1e-4) y = yOf(u);
        if (outer) { const k = 1 - (1 - tieK) * Math.exp(-(((y - tieY) / (h * 0.3)) ** 2)), e = outer * w / 2; x = e + (x - e) * k; z *= 1 + (1 - k) * 1.4; }
        P.setXYZ(i, x, y, z); UV.setXY(i, u, y);
    }
    g.computeVertexNormals();
    g.userData.edge = u => new THREE.Vector3(u, sag ? yOf(u) : 0, zOf(u));
    return g;
}
function fringe(geo, w, mat, parent, r = 0.02) {
    const pts = []; for (let u = -w / 2; u <= w / 2 + 1e-6; u += 0.08) pts.push(geo.userData.edge(Math.min(u, w / 2 - 1e-4)).add(new THREE.Vector3(0, -r * 0.5, 0.01)));
    return mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, r, 4), mat, 0, 0, 0, parent);
}
// candles [x, y, z, height, radius]: wax and flame, instanced
function candles(K, list, parent) {
    if (!list.length) return;
    inst(new THREE.CylinderGeometry(1, 1, 1, 10).translate(0, 0.5, 0), K.mat.wax, list.map(([x, y, z, h, r = 0.025]) => M(x, y, z, 0, [r, h, r])), parent);
    inst(new THREE.SphereGeometry(1, 6, 5).translate(0, 1, 0), K.mat.flame, list.map(([x, y, z, h, r = 0.025]) => M(x, y + h + 0.006, z, 0, [r * 0.5, r * 1.3, r * 0.5])), parent);
}

// ------------------------------------------------------------------ anchors (raw.js builds them; read, never retyped)
let ANCH = null;
const anchor = id => (ANCH ||= buildRaw().anchors).find(a => a.id === id);
const anchorsLike = re => (ANCH ||= buildRaw().anchors).filter(a => re.test(a.id));
const hipsOf = a => a.contact?.hips_three || a.position_three;

// ------------------------------------------------------------------ canvases and materials (cached on K.mat)
function cv(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
function ctex(c, flipY = true) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = flipY; t.anisotropy = 4; return t; }
function lcg(s) { return (a = 0, b = 1) => { s = (s * 16807) % 2147483647; return a + (b - a) * s / 2147483647; }; }
function starChart(g, w, h, seed, title, sub) {
    const r = lcg(seed);
    g.fillStyle = '#e8d9b5'; g.fillRect(0, 0, w, h); g.globalAlpha = 0.18; for (let i = 0; i < 2500; i++) { g.fillStyle = i % 2 ? '#8a6a3a' : '#fff'; g.fillRect(r(0, w), r(0, h), 2, 2); } g.globalAlpha = 1;
    g.strokeStyle = '#6b4c22'; g.lineWidth = 3; g.strokeRect(14, 14, w - 28, h - 28); g.lineWidth = 1; g.strokeRect(22, 22, w - 44, h - 44);
    g.fillStyle = '#4a3216'; g.textAlign = 'center'; g.font = 'italic 34px Georgia,serif'; g.fillText(title, w / 2, 66); g.font = '18px Georgia,serif'; g.fillText(sub, w / 2, h - 36);
    const cx = w / 2, cy = h / 2 + 10, R = w * 0.4;
    g.fillStyle = '#16204a'; g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fill();
    g.strokeStyle = '#c9a24a'; g.lineWidth = 5; g.stroke(); g.lineWidth = 1.2; g.globalAlpha = 0.5;
    for (let k = 1; k < 4; k++) { g.beginPath(); g.arc(cx, cy, R * k / 4, 0, TAU); g.stroke(); }
    for (let k = 0; k < 24; k++) { const a = k / 24 * TAU; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke(); }
    g.globalAlpha = 1; g.fillStyle = '#fff6dc';
    const stars = []; for (let i = 0; i < 260; i++) { const a = r(0, TAU), d = Math.sqrt(r(0, 1)) * R * 0.97, s = r(0.6, 2.6) ** 1.6 * 0.6; stars.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d]); g.beginPath(); g.arc(stars[i][0], stars[i][1], s, 0, TAU); g.fill(); }
    g.strokeStyle = '#e2c27a'; g.lineWidth = 1.4; g.globalAlpha = 0.85;
    for (let c = 0; c < 9; c++) { let i = (r(0, stars.length) | 0); g.beginPath(); g.moveTo(...stars[i]);
        for (let k = 0; k < 4; k++) { let best = -1, bd = 1e9; for (let j = 0; j < stars.length; j++) { const d = Math.hypot(stars[j][0] - stars[i][0], stars[j][1] - stars[i][1]); if (d > 14 && d < bd && d < 70) { bd = d; best = j; } } if (best < 0) break; i = best; g.lineTo(...stars[i]); }
        g.stroke(); }
    g.globalAlpha = 1;
}
function mats(K) {
    if (K.__intimate) return;
    K.__intimate = true;
    const m = K.mat;
    m.drape ||= Object.assign(K.velvet('#5c0d1b'), { side: THREE.DoubleSide, name: 'velvet_drape' });
    m.velvetRed ||= K.velvet('#7a1022');
    m.curtainRed ||= Object.assign(K.velvet('#7e0f20'), { side: THREE.DoubleSide, name: 'velvet_curtain' });
    m.velvetNavy ||= K.velvet('#1d2552');
    m.velvetRose ||= K.velvet('#a52a40');
    m.wax ||= new THREE.MeshStandardMaterial({ color: '#f4ead6', roughness: 0.55, emissive: '#3a2a10', emissiveIntensity: 0.25, name: 'candle_wax' });
    m.wrapWine ||= new THREE.MeshStandardMaterial({ color: '#6e1024', roughness: 0.35, metalness: 0.1, name: 'gift_wine' });
    m.wrapIvory ||= new THREE.MeshStandardMaterial({ color: '#f1e8d8', roughness: 0.4, name: 'gift_ivory' });
    m.wrapGold ||= new THREE.MeshStandardMaterial({ color: '#c99a4a', roughness: 0.3, metalness: 0.7, envMap: K.envGold, envMapIntensity: 0.8, name: 'gift_gold' });
    m.ribbonRed ||= new THREE.MeshStandardMaterial({ color: '#a3122a', roughness: 0.3, metalness: 0.15, name: 'ribbon_red' });
    m.parchment ||= new THREE.MeshStandardMaterial({ color: '#eadcbd', roughness: 0.9, name: 'parchment' });
    m.leatherA ||= new THREE.MeshStandardMaterial({ color: '#5a1a14', roughness: 0.6, name: 'leather_red' });
    m.leatherB ||= new THREE.MeshStandardMaterial({ color: '#1d3a2a', roughness: 0.6, name: 'leather_green' });
    m.leatherC ||= new THREE.MeshStandardMaterial({ color: '#2a2150', roughness: 0.6, name: 'leather_blue' });
    m.lens ||= new THREE.MeshStandardMaterial({ color: '#0a1220', roughness: 0.05, metalness: 0.4, envMap: K.envGold, envMapIntensity: 1.2, name: 'lens' });
    // the open love letter: two pages, original words
    m.letter ||= new THREE.MeshStandardMaterial({ roughness: 0.85, name: 'love_letter', side: THREE.DoubleSide, map: ctex(cv(1024, 704, (g, w, h) => {
        const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#efe3c8'); gr.addColorStop(0.48, '#f8f0de'); gr.addColorStop(0.5, '#e3d4b4'); gr.addColorStop(0.52, '#f8f0de'); gr.addColorStop(1, '#efe3c8');
        g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = '#3a1d12'; g.textAlign = 'left';
        const L = ['Mon amour,', '', 'Ce soir, chaque salle', 'de ce palais raconte', 'un peu de nous.', 'Merci pour chaque rire', 'et chaque silence.'];
        const R = ['Tu es ma plus belle', 'histoire, et je veux', "l'écrire encore,", 'toute ma vie, avec toi.', '', 'Je t’aime.', '— pour toujours'];
        L.forEach((t, i) => { g.font = i ? 'italic 38px Georgia,serif' : 'italic bold 46px Georgia,serif'; g.fillText(t, 48, 92 + i * 74); });
        R.forEach((t, i) => { g.font = 'italic 38px Georgia,serif'; g.fillText(t, w / 2 + 40, 92 + i * 74); });
        g.fillStyle = '#9e1230'; g.beginPath(); g.arc(w - 110, h - 90, 46, 0, TAU); g.fill(); g.fillStyle = '#e7a6b2'; g.font = '50px Georgia,serif'; g.textAlign = 'center'; g.fillText('♥', w - 110, h - 72);
    })) });
    m.lightPool ||= new THREE.MeshBasicMaterial({ name: 'light_pool', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, map: ctex(cv(128, 128, (g, w, h) => {
        const rg = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); rg.addColorStop(0, 'rgba(255,205,140,.5)'); rg.addColorStop(0.6, 'rgba(255,190,120,.16)'); rg.addColorStop(1, 'rgba(255,190,120,0)'); g.fillStyle = rg; g.fillRect(0, 0, w, h); })) });
    // the cinema screen: cinema-view.js finds it by material name ("screen") and puts the films on it (flipY false, so its UVs are flipped)
    m.cinemaScreen ||= new THREE.MeshBasicMaterial({ name: 'cinema_screen', toneMapped: false, color: new THREE.Color(0.85, 0.85, 0.85), map: ctex(cv(512, 288, (g, w, h) => {
        const bg = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.7); bg.addColorStop(0, '#3a1522'); bg.addColorStop(1, '#0d0508'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
        g.fillStyle = '#f1e2c4'; g.textAlign = 'center'; g.font = 'italic 62px Georgia,serif'; g.fillText('L’Amour', w / 2, h / 2 + 4);
        g.fillStyle = '#b8935a'; g.fillRect(w / 2 - 70, h / 2 + 24, 140, 1.5); g.fillStyle = '#e8c98a'; g.font = '15px Georgia,serif'; g.fillText('O U R   S T O R Y', w / 2, h / 2 + 50); }), false) });
    // an ornate round rug (Persian-like: rust field, navy medallion and border, gold and cream motifs, four-fold symmetric)
    m.rug ||= new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.1, name: 'rug_round', map: ctex(cv(1024, 1024, (g, w) => {
        const r = lcg(5), c = w / 2, ring = (rr, col, lw) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.arc(c, c, rr, 0, TAU); g.stroke(); };
        g.fillStyle = '#3a120c'; g.fillRect(0, 0, w, w);
        const fg = g.createRadialGradient(c, c, 0, c, c, c); fg.addColorStop(0, '#c0652c'); fg.addColorStop(0.7, '#a2461f'); fg.addColorStop(1, '#7a2c14'); g.fillStyle = fg; g.beginPath(); g.arc(c, c, c * 0.995, 0, TAU); g.fill();
        const cols = ['#1f2b52', '#d9a441', '#efe0c0', '#6e1a12', '#2f5a4a', '#1f2b52'];
        // the field: rings of evenly spaced motifs (a real rug repeats; random confetti read as noise)
        [[0.42, 24, 13, '#d9a441'], [0.5, 32, 8, '#efe0c0'], [0.58, 28, 15, '#1f2b52'], [0.67, 40, 9, '#d9a441']].forEach(([rr, n, s, col]) => {
            g.fillStyle = col; for (let k = 0; k < n; k++) { const a = (k + 0.5) / n * TAU, x = c + Math.cos(a) * c * rr, y = c + Math.sin(a) * c * rr;
                g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, -s); g.lineTo(s * 0.6, 0); g.lineTo(0, s); g.lineTo(-s * 0.6, 0); g.fill(); g.restore(); } });
        ring(c * 0.38, '#d9a441', 3); ring(c * 0.72, '#d9a441', 3);
        g.fillStyle = '#1c2547'; g.beginPath(); for (let k = 0; k < 32; k++) { const a = k / 32 * TAU, rr = c * (k % 2 ? 0.2 : 0.33); g.lineTo(c + Math.cos(a) * rr, c + Math.sin(a) * rr); } g.closePath(); g.fill();
        g.strokeStyle = '#d9a441'; g.lineWidth = 4; g.stroke(); g.fillStyle = '#8e2414'; g.beginPath(); g.arc(c, c, c * 0.12, 0, TAU); g.fill(); ring(c * 0.12, '#d9a441', 4);
        for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; g.fillStyle = '#efe0c0'; g.beginPath(); g.ellipse(c + Math.cos(a) * c * 0.07, c + Math.sin(a) * c * 0.07, 12, 5, a, 0, TAU); g.fill(); }
        g.fillStyle = '#1c2547'; g.beginPath(); g.arc(c, c, c * 0.995, 0, TAU); g.arc(c, c, c * 0.8, 0, TAU, true); g.fill();
        ring(c * 0.8, '#d9a441', 6); ring(c * 0.97, '#d9a441', 5); ring(c * 0.83, '#efe0c0', 2);
        for (let k = 0; k < 56; k++) { const a = k / 56 * TAU, x = c + Math.cos(a) * c * 0.885, y = c + Math.sin(a) * c * 0.885; g.fillStyle = k % 2 ? '#d9a441' : '#b5402a'; g.beginPath(); g.arc(x, y, 16, 0, TAU); g.fill(); g.fillStyle = '#efe0c0'; g.beginPath(); g.arc(x, y, 5, 0, TAU); g.fill(); }
        g.globalAlpha = 0.12; for (let i = 0; i < 20000; i++) { g.fillStyle = i % 2 ? '#000' : '#fff'; g.fillRect(r(0, w), r(0, w), 2, 2); } g.globalAlpha = 1;
    })) });
    m.ceilingDark ||= new THREE.MeshStandardMaterial({ color: '#1a0c12', roughness: 0.95, envMapIntensity: 0.1, name: 'ceiling_dark' });
    m.boothGlow ||= K.glow('#d9e6ff', 1.2);
    m.beam ||= new THREE.MeshBasicMaterial({ name: 'projector_beam', transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide, map: ctex(cv(8, 128, (g, w, h) => {
        const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(220,232,255,1)'); gr.addColorStop(0.45, 'rgba(220,232,255,.35)'); gr.addColorStop(0.75, 'rgba(220,232,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); })) });
    // three original art-deco film posters side by side (each panel picks a third by UV)
    m.posters ||= new THREE.MeshStandardMaterial({ roughness: 0.6, name: 'film_posters', emissive: '#ffffff', emissiveIntensity: 0.08, map: ctex(cv(768, 384, (g, w, h) => {
        [['#5a0f1c', '#e8c98a', 'Premier Regard', '♥'], ['#14204a', '#f1e2c4', 'Nuit à Paris', '☾'], ['#3a2a10', '#f3d9a0', 'Toujours', '✦']].forEach(([bg, fg, t, sym], i) => {
            const x0 = i * 256, gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, bg); gr.addColorStop(1, '#0a0507'); g.fillStyle = gr; g.fillRect(x0, 0, 256, h);
            g.strokeStyle = fg; g.globalAlpha = 0.35; g.lineWidth = 1.5; for (let k = 0; k < 18; k++) { const a = Math.PI * (k / 17); g.beginPath(); g.moveTo(x0 + 128, 170); g.lineTo(x0 + 128 + Math.cos(a) * 200, 170 - Math.sin(a) * 200); g.stroke(); } g.globalAlpha = 1;
            g.lineWidth = 3; g.strokeRect(x0 + 10, 10, 236, h - 20); g.fillStyle = fg; g.textAlign = 'center'; g.font = '84px Georgia,serif'; g.fillText(sym, x0 + 128, 200);
            g.font = 'italic 30px Georgia,serif'; g.fillText(t, x0 + 128, 290); g.font = '13px Georgia,serif'; g.fillText('L’ A M O U R   F I L M S', x0 + 128, 330); }); })) });
    m.soil ||= new THREE.MeshStandardMaterial({ color: '#2a1c12', roughness: 1, name: 'soil' });
    m.flowerLav ||= new THREE.MeshStandardMaterial({ color: '#9a7fd1', roughness: 0.7, name: 'flower_lavender' });
    m.flowerGold ||= new THREE.MeshStandardMaterial({ color: '#efc14e', roughness: 0.7, name: 'flower_gold' });
    m.fountainWater ||= new THREE.MeshStandardMaterial({ color: '#123a4c', emissive: '#2a8aa6', emissiveIntensity: 0.45, roughness: 0.05, metalness: 0.2, envMap: K.envGold, envMapIntensity: 0.6, name: 'fountain_water' });
    m.jet ||= new THREE.MeshBasicMaterial({ color: '#cfefff', transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, name: 'fountain_jet' });
    m.lanternGlow ||= K.glow('#ffd79a', 1.6);
    m.bulbGlow ||= K.glow('#ffe2b0', 2);
    m.bottleGlass ||= new THREE.MeshStandardMaterial({ color: '#0d2a16', roughness: 0.1, metalness: 0.3, envMap: K.envGold, envMapIntensity: 0.9, name: 'bottle_glass' });
    m.chartN ||= new THREE.MeshStandardMaterial({ roughness: 0.85, name: 'star_chart_n', map: ctex(cv(512, 640, (g, w, h) => starChart(g, w, h, 11, 'Carte du Ciel', 'Hémisphère boréal'))) });
    m.chartS ||= new THREE.MeshStandardMaterial({ roughness: 0.85, name: 'star_chart_s', map: ctex(cv(512, 640, (g, w, h) => starChart(g, w, h, 29, 'Carte du Ciel', 'Hémisphère austral'))) });
    m.celestial ||= new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.1, name: 'celestial_globe', map: ctex(cv(512, 256, (g, w, h) => {
        const r = lcg(7); g.fillStyle = '#1b2a5c'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(214,176,96,.55)'; g.lineWidth = 1;
        for (let k = 0; k <= 12; k++) { g.beginPath(); g.moveTo(k * w / 12, 0); g.lineTo(k * w / 12, h); g.stroke(); } for (let k = 1; k < 6; k++) { g.beginPath(); g.moveTo(0, k * h / 6); g.lineTo(w, k * h / 6); g.stroke(); }
        g.strokeStyle = '#d9ab55'; g.lineWidth = 3; g.beginPath(); for (let x = 0; x <= w; x += 4) g.lineTo(x, h / 2 - Math.sin(x / w * TAU) * h * 0.13); g.stroke();
        g.fillStyle = '#fff3d0'; for (let i = 0; i < 400; i++) { const s = r(0.5, 2.2); g.fillRect(r(0, w), r(0, h), s, s); } })) });
    m.sundialFace ||= new THREE.MeshStandardMaterial({ name: 'sundial_face', metalness: 0.8, roughness: 0.35, envMap: K.envGold, envMapIntensity: 1, map: ctex(cv(512, 512, (g, w, h) => {
        const c = w / 2; g.fillStyle = '#c08a3e'; g.fillRect(0, 0, w, h); g.strokeStyle = '#4a3216'; g.fillStyle = '#4a3216';
        for (const [rr, lw] of [[0.48, 6], [0.4, 2], [0.18, 2]]) { g.lineWidth = lw; g.beginPath(); g.arc(c, c, w * rr, 0, TAU); g.stroke(); }
        const N = ['VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'I', 'II', 'III', 'IV', 'V', 'VI'];
        g.font = 'bold 30px Georgia,serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        N.forEach((t, i) => { const a = Math.PI + i / 12 * Math.PI; g.lineWidth = 2; g.beginPath(); g.moveTo(c + Math.cos(a) * w * 0.18, c + Math.sin(a) * w * 0.18); g.lineTo(c + Math.cos(a) * w * 0.4, c + Math.sin(a) * w * 0.4); g.stroke();
            g.save(); g.translate(c + Math.cos(a) * w * 0.44, c + Math.sin(a) * w * 0.44); g.rotate(a + Math.PI / 2); g.fillText(t, 0, 0); g.restore(); });
        g.font = 'italic 24px Georgia,serif'; g.fillText('AMOR VINCIT OMNIA', c, c + w * 0.29); })) });
}

// ------------------------------------------------------------------ shared fixtures
// declare a light fixture (the app lights the few nearest the player for real; the fixture itself stays emissive)
const light = (inside, p, power = 0.6, dist = 9, color = '#ffcf9a') => (inside.userData.lights ||= []).push({ p: [p.x ?? p[0], p.y ?? p[1], p.z ?? p[2]].map(v => +v.toFixed(3)), color, power, dist });
const at = (m, x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(m);
// poly rooms: a frame on wall facet k (u along it, `off` in from the inner face) or on the corner after facet k; local +z into the room
function facetM(room, k, u, off, y = 0) { const a = k / room.n * TAU, nx = Math.cos(a), nz = Math.sin(a), r = room.a - off; return M(room.c[0] + nx * r - nz * u, y, room.c[1] + nz * r + nx * u, yawOf(-nx, -nz)); }
function cornerM(room, k, off, y = 0) { const a = (k + 0.5) / room.n * TAU, nx = Math.cos(a), nz = Math.sin(a), r = room.a / Math.cos(Math.PI / room.n) - off; return M(room.c[0] + nx * r, y, room.c[1] + nz * r, yawOf(-nx, -nz)); }
// a two-light gilt wall sconce: back plate flat on the wall (local z = 0), candles listed in SCONCE_CANDLES
const SCONCE_CANDLES = [[-0.17, 0.018, 0.15, 0.13, 0.014], [0.17, 0.018, 0.15, 0.13, 0.014]];
function sconces(K, inside, frames, cand, power = 0.5) {
    const P = prop().add(new THREE.BoxGeometry(0.11, 0.3, 0.025), K.mat.gold, M(0, 0, 0.0125)).add(new THREE.SphereGeometry(0.028, 10, 8), K.mat.gold, M(0, -0.17, 0.03));
    for (const s of [-1, 1]) {
        const dx = s * 0.17, dz = 0.12;
        P.add(new THREE.CylinderGeometry(0.01, 0.01, Math.hypot(dx, dz), 6), K.mat.gold, M(dx / 2, -0.05, 0.03 + dz / 2, Math.atan2(dx, dz), 1, Math.PI / 2));
        P.add(new THREE.CylinderGeometry(0.009, 0.009, 0.05, 6), K.mat.gold, M(dx, -0.025, 0.15)).add(new THREE.CylinderGeometry(0.034, 0.02, 0.035, 12), K.mat.gold, M(dx, 0, 0.15));
    }
    P.place(frames, inside);
    for (const m of frames) { for (const [x, y, z, h, r] of SCONCE_CANDLES) { const p = at(m, x, y, z); cand.push([p.x, p.y, p.z, h, r]); } light(inside, at(m, 0, 0.15, 0.25), power, 8); }
}
// a small iron lantern with a glowing glass box, base at y = 0 (0.36 high)
function lanternProp(K) {
    const P = prop().add(new THREE.BoxGeometry(0.17, 0.025, 0.17), K.mat.iron, M(0, 0.0125, 0)).add(new THREE.BoxGeometry(0.12, 0.2, 0.12), K.mat.lanternGlow, M(0, 0.125, 0))
        .add(new THREE.ConeGeometry(0.13, 0.1, 4), K.mat.iron, M(0, 0.28, 0, Math.PI / 4)).add(new THREE.TorusGeometry(0.025, 0.006, 4, 10), K.mat.iron, M(0, 0.345, 0));
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P.add(new THREE.BoxGeometry(0.014, 0.22, 0.014), K.mat.iron, M(x * 0.068, 0.135, z * 0.068));
    return P;
}
// a side table with a gilt lamp and a white glowing shade (cinema, reference CAM_C1/C2), optionally champagne
function lampTableProp(K, champagne) {
    const P = prop().add(new THREE.BoxGeometry(0.44, 0.56, 0.44), K.mat.walnut, M(0, 0.28, 0)).add(new THREE.BoxGeometry(0.46, 0.02, 0.46), K.mat.gold, M(0, 0.565, 0))
        .add(new THREE.LatheGeometry([[0, 0], [0.07, 0], [0.07, 0.015], [0.03, 0.035], [0.055, 0.11], [0.022, 0.18], [0.045, 0.22], [0.012, 0.27], [0.012, 0.32], [0, 0.32]].map(p => new THREE.Vector2(...p)), 16), K.mat.gold, M(0, 0.575, -0.06))
        .add(new THREE.CylinderGeometry(0.085, 0.14, 0.17, 20, 1, true), K.mat.shade, M(0, 0.575 + 0.36, -0.06)).add(new THREE.SphereGeometry(0.03, 8, 6), K.mat.bulbGlow, M(0, 0.575 + 0.33, -0.06));
    if (champagne) P.add(new THREE.LatheGeometry([[0, 0], [0.036, 0], [0.036, 0.2], [0.028, 0.24], [0.013, 0.27], [0.013, 0.33], [0, 0.33]].map(p => new THREE.Vector2(...p)), 12), K.mat.bottleGlass, M(0.13, 0.575, 0.12))
        .add(new THREE.CylinderGeometry(0.016, 0.016, 0.07, 8), K.mat.gold, M(0.13, 0.575 + 0.3, 0.12))
        .add(new THREE.LatheGeometry([[0, 0], [0.03, 0], [0.004, 0.012], [0.004, 0.1], [0.02, 0.12], [0.024, 0.2], [0, 0.2]].map(p => new THREE.Vector2(...p)), 10), K.mat.glass, M(-0.12, 0.575, 0.13));
    return P;
}
const LAMP_AT = [0, 0.575 + 0.34, -0.06];
// a camel-back sofa, 2.0 x 0.84, on frame m (local +z = its front); walnut feet, apron and crest rail, rolled arms
function camelSofa(K, parent, m, mat) {
    const g = new THREE.Group(); g.applyMatrix4(m); parent.add(g);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cyl(0.03, 0.022, 0.12, 8, K.mat.walnut, a * 0.92, 0.06, b * 0.34, g);
    box(2.0, 0.05, 0.84, K.mat.walnut, 0, 0.145, 0, g); box(1.96, 0.2, 0.8, mat, 0, 0.27, 0, g);
    mesh(cushion(1.68, 0.14, 0.64, 0.05), mat, 0, 0.43, 0.06, g);
    const bs = new THREE.Shape(); bs.moveTo(-0.98, 0.3); bs.lineTo(0.98, 0.3); bs.lineTo(0.98, 0.72); bs.bezierCurveTo(0.6, 0.74, 0.35, 0.98, 0, 0.98); bs.bezierCurveTo(-0.35, 0.98, -0.6, 0.74, -0.98, 0.72); bs.closePath();
    mesh(new THREE.ExtrudeGeometry(bs, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2, curveSegments: 10 }), mat, 0, 0, -0.4, g);
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bs.getPoints(10).filter(p => p.y > 0.71).map(p => new THREE.Vector3(p.x, p.y + 0.025, -0.33))), 24, 0.022, 5), K.mat.walnut, 0, 0, 0, g);
    for (const s of [-1, 1]) { box(0.16, 0.3, 0.72, mat, s * 0.9, 0.5, 0.02, g); mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.76, 16), mat, s * 0.9, 0.64, 0.02, g).rotation.x = Math.PI / 2;
        torus(0.1, 0.018, K.mat.walnut, s * 0.9, 0.64, 0.4, g, 0, 20); }
    for (const s of [-1, 1]) mesh(cushion(0.42, 0.34, 0.12, 0.05), mat, s * 0.5, 0.66, -0.2, g).rotation.x = -0.25;   // scatter cushions
    return g;
}
// a potted palm in a brass jardinière (0.3 m pot, fronds to ~1.5 m)
function plantProp(K) {
    const P = prop().add(new THREE.LatheGeometry([[0, 0], [0.18, 0], [0.2, 0.04], [0.25, 0.36], [0.29, 0.4], [0.29, 0.46], [0.26, 0.46], [0, 0.44]].map(p => new THREE.Vector2(...p)), 18), K.mat.brass)
        .add(new THREE.CircleGeometry(0.26, 14).rotateX(-Math.PI / 2), K.mat.soil, M(0, 0.44, 0));
    for (let i = 0; i < 12; i++) { const a = i * 2.4, tilt = 0.25 + (i % 3) * 0.3, len = 0.8 + (i % 4) * 0.18;
        for (let k = 1; k <= 7; k++) { const t = k / 7, r = Math.sin(tilt) * len * t + 0.1 * t * t * len, y = 0.46 + Math.cos(tilt) * len * t - 0.35 * t * t * len * tilt;
            P.add(new THREE.SphereGeometry(1, 5, 3), K.mat.leaf, M(Math.cos(a) * r, y, Math.sin(a) * r, -a, [0.17 * (1 - t * 0.45), 0.012, 0.065], 0, -0.3 - tilt * t)); } }
    return P;
}
// a marble urn on a short plinth, heaped with roses (the roses are instanced per frame on the urn's mouth, top at 0.95)
function roseUrns(K, inside, frames, n = 30) {
    prop().add(new THREE.LatheGeometry([[0, 0], [0.24, 0], [0.24, 0.1], [0.14, 0.16], [0.11, 0.42], [0.15, 0.48], [0.13, 0.54], [0.22, 0.62], [0.3, 0.8], [0.31, 0.86], [0.27, 0.89], [0, 0.89]].map(p => new THREE.Vector2(...p)), 24), K.mat.marbleIvory)
        .add(new THREE.TorusGeometry(0.305, 0.012, 5, 32).rotateX(Math.PI / 2), K.mat.gold, M(0, 0.86, 0)).add(new THREE.TorusGeometry(0.24, 0.01, 5, 32).rotateX(Math.PI / 2), K.mat.gold, M(0, 0.1, 0)).place(frames, inside);
    const RM = [K.mat.rose, K.mat.rosePink, K.mat.roseWhite, K.mat.rose], L = RM.map(() => []), lv = [];
    frames.forEach((f, j) => { for (let i = 0; i < n; i++) { const t = i * 2.4, q = Math.sqrt((i + 0.5) / n), rr = 0.3 * q, p = at(f, Math.cos(t) * rr, 0.9 + 0.16 * (1 - q * q), Math.sin(t) * rr); L[(i + j) % 4].push(M(p.x, p.y, p.z, t, 0.06));
        if (i % 3 === 0) { const e = at(f, Math.cos(t + 1) * 0.33, 0.86, Math.sin(t + 1) * 0.33); lv.push(M(e.x, e.y, e.z, -t - 1, [0.12, 0.02, 0.06], 0, 0.5)); } } });
    RM.forEach((m, k) => L[k].length && inst(new THREE.IcosahedronGeometry(1, 1), m, L[k], inside));
    inst(new THREE.SphereGeometry(1, 5, 3), K.mat.leaf, lv, inside);
}
// a velvet wing armchair (0.76 wide, 0.8 deep, local +z = front)
function armchairProp(K, mat) {
    const P = prop().add(new THREE.BoxGeometry(0.72, 0.22, 0.7), mat, M(0, 0.3, 0)).add(cushion(0.56, 0.12, 0.6, 0.05), mat, M(0, 0.47, 0.05))
        .add(cushion(0.72, 0.78, 0.16, 0.06), mat, M(0, 0.82, -0.3, 0, 1, -0.1));
    for (const s of [-1, 1]) { P.add(cushion(0.12, 0.26, 0.66, 0.05), mat, M(s * 0.32, 0.53, 0.02)).add(cushion(0.1, 0.46, 0.32, 0.05), mat, M(s * 0.33, 0.92, -0.18));
        for (const z of [-0.3, 0.3]) P.add(new THREE.CylinderGeometry(0.025, 0.018, 0.19, 8), K.mat.walnut, M(s * 0.31, 0.095, z)); }
    return P.add(new THREE.BoxGeometry(0.74, 0.03, 0.72), K.mat.walnut, M(0, 0.2, 0));
}

// ================================================================== 09 secret gift room
// Reference CAM_F1/F4: red velvet on every wall under a gilt rail, a big round ornate rug, the rose under a glass dome on
// a white marble pedestal in the middle, gilt candelabra, clusters of pillar candles on the floor, the lectern with the
// letter, the gifts in a corner, a ceiling medallion with a crystal chandelier.
function drapery(K, inside, r) {
    // velvet hung on every solid run of wall; doorways and their gilt surrounds stay clear. 0.26 m off the wall so it hangs
    // in front of anything the shell puts on the wall (pilaster abacus 0.22)
    const H = 5.3, off = 0.26, ops = OPENINGS.filter(o => o.room === r.id).map(o => ({ at: o.at, hw: (o.kind === 'french' ? 3.2 : DOOR.w) / 2 + 0.6 }));
    const walls = [
        { n: [0, 1], p: u => [u, r.z0], span: [r.x0, r.x1], on: o => Math.abs(o.at[1] - r.z0) < 0.6, c: o => o.at[0] },
        { n: [0, -1], p: u => [u, r.z1], span: [r.x0, r.x1], on: o => Math.abs(o.at[1] - r.z1) < 0.6, c: o => o.at[0] },
        { n: [1, 0], p: u => [r.x0, u], span: [r.z0, r.z1], on: o => Math.abs(o.at[0] - r.x0) < 0.6, c: o => o.at[1] },
        { n: [-1, 0], p: u => [r.x1, u], span: [r.z0, r.z1], on: o => Math.abs(o.at[0] - r.x1) < 0.6, c: o => o.at[1] },
    ];
    for (const w of walls) {
        let runs = [[w.span[0] + 0.35, w.span[1] - 0.35]];
        for (const o of ops.filter(w.on)) { const c = w.c(o); runs = runs.flatMap(([a, b]) => [[a, Math.min(b, c - o.hw)], [Math.max(a, c + o.hw), b]]).filter(([a, b]) => b - a > 0.6); }
        for (const [a, b] of runs) {
            const len = b - a, [x, z] = w.p((a + b) / 2), g = group(inside, x + w.n[0] * off, z + w.n[1] * off, yawOf(w.n[0], w.n[1]));
            mesh(fabric(len, H), K.mat.drape, 0, 0, 0, g);
            const val = fabric(len, 0.6, { dp: 0.08, sag: 0.22, swags: Math.max(1, Math.round(len / 1.5)) }); mesh(val, K.mat.drape, 0, H - 0.5, 0.1, g);
            fringe(val, len, K.mat.gold, g).position.set(0, H - 0.5, 0.1);
            const rod = cyl(0.022, 0.022, len + 0.12, 10, K.mat.gold, 0, H + 0.14, 0.06, g); rod.rotation.z = Math.PI / 2;
            for (const s of [-1, 1]) { mesh(new THREE.SphereGeometry(0.045, 10, 8), K.mat.gold, s * (len / 2 + 0.08), H + 0.14, 0.06, g); box(0.03, 0.03, off + 0.06, K.mat.gold, s * (len / 2 - 0.05), H + 0.14, 0.06 - (off + 0.06) / 2, g); }
        }
    }
}
// a tall gilt floor candelabra with five lights: centre, two arms across, two arms front-back
function candelabraProp(K) {
    const P = prop().add(new THREE.LatheGeometry([[0, 0], [0.19, 0], [0.19, 0.02], [0.13, 0.05], [0.07, 0.1], [0.045, 0.2], [0.03, 0.5], [0.05, 0.56], [0.028, 0.62], [0.024, 1.1], [0.05, 1.14], [0.03, 1.19], [0.022, 1.35], [0.04, 1.37], [0.03, 1.39], [0, 1.39]].map(p => new THREE.Vector2(...p)), 16), K.mat.gold)
        .add(new THREE.CylinderGeometry(0.036, 0.022, 0.04, 12), K.mat.gold, M(0, 1.41, 0));
    for (let k = 0; k < 3; k++) { const t = k / 3 * TAU; P.add(new THREE.SphereGeometry(0.035, 8, 6), K.mat.gold, M(Math.cos(t) * 0.17, 0.02, Math.sin(t) * 0.17)); }
    for (const [x, z, yc] of [[0.15, 0, 1.3], [-0.15, 0, 1.3], [0, 0.3, 1.22], [0, -0.3, 1.22]]) {
        const rr = Math.hypot(x, z) / 2;   // a half ring dipping under the arm, from the stem out to the cup
        P.add(new THREE.TorusGeometry(rr, 0.012, 5, 14, Math.PI), K.mat.gold, M(x / 2, yc, z / 2, Math.atan2(-z, x), 1, 0, Math.PI));
        P.add(new THREE.CylinderGeometry(0.035, 0.022, 0.04, 12), K.mat.gold, M(x, yc + 0.02, z));
    }
    return P;
}
const CANDELABRA_CANDLES = [[0, 1.43, 0, 0.26], [0.15, 1.34, 0, 0.2], [-0.15, 1.34, 0, 0.2], [0, 1.26, 0.3, 0.2], [0, 1.26, -0.3, 0.2]];
// five gilt candelabra: two framing the walk from the garden door to the rose, two at the rug's north edge, one by the west wall
export const GIFT_CANDELABRA = [[30.5, 27.4], [34.3, 27.4], [28.4, 22.6], [36.4, 22.4], [25.3, 29.5]];
const PILLAR_CLUSTERS = [[25.6, 27.4], [28.4, 29.9], [36.4, 29.9], [37.4, 28.2], [37.0, 21.7], [25.6, 21.8], [34.6, 21.0], [30.2, 20.9], [25.4, 19.4], [39.7, 26.9]];
// the loveseat on the west wall facing the rose, rose urns beside it and either side of the garden door, a second gift pile
export const GIFT = { loveseat: [25.2, 24.4], urns: [[25.1, 22.85], [25.1, 25.95], [29.9, 29.7], [34.9, 29.7]], gifts2: [38.9, 29.1, 0.8, 0.7] };

function giftRoom(K, inside, F) {
    mats(K);
    const r = roomById('09'), row = n => F.find(f => f[1] === n), cand = [];
    drapery(K, inside, r);
    const [, , px, pz, phx, , , ph] = row('pedestal');
    mesh(new THREE.CircleGeometry(3.2, 72), K.mat.rug, px, 0.008, pz, inside).rotation.x = -Math.PI / 2;
    mesh(new THREE.CircleGeometry(1.7, 32), K.mat.lightPool, px, 0.014, pz, inside).rotation.x = -Math.PI / 2;
    // the pedestal (reference CAM_F4): ivory marble trumpet on a broad foot, gilt rings, a round top under the dome
    { const g = group(inside, px, pz), R = phx;
        lathe([[0, 0], [R, 0], [R, 0.07], [R - 0.03, 0.1], [R - 0.08, 0.13], [0.31, 0.24], [0.26, 0.45], [0.24, 0.7], [0.26, 0.86], [0.33, 0.95], [R - 0.03, 1.0], [R - 0.03, 1.05], [R - 0.07, 1.08], [R - 0.05, ph - 0.03], [R - 0.05, ph], [0, ph]], 40, K.mat.marbleIvory, g);
        torus(R - 0.005, 0.016, K.mat.gold, 0, 0.07, 0, g, Math.PI / 2, 56); torus(R - 0.02, 0.016, K.mat.gold, 0, 1.025, 0, g, Math.PI / 2, 56); torus(R - 0.045, 0.014, K.mat.gold, 0, ph - 0.015, 0, g, Math.PI / 2, 56);
        const a = anchor('GIFT_Rose'), [ax, ay, az] = a?.position_three || [px, ph + 0.05, pz], top = group(inside, ax, az, 0, ay - 0.05);   // anchor is 5 cm over the slab
        cyl(0.38, 0.39, 0.035, 40, K.mat.walnut, 0, 0.0175, 0, top); torus(0.385, 0.01, K.mat.gold, 0, 0.035, 0, top, Math.PI / 2, 48);
        lathe([[0, 0.035], [0.36, 0.035], [0.36, 0.42], [0.345, 0.52], [0.3, 0.61], [0.22, 0.68], [0.12, 0.715], [0, 0.725]], 40, K.mat.glass, top);
        mesh(new THREE.SphereGeometry(0.03, 12, 10), K.mat.gold, 0, 0.755, 0, top);
        // the rose: stem, two leaves, a bloom of cupped petals round a bud (authored small, shown 1.6x)
        const rs = group(top, -0.07, 0.05, 0, 0.0); rs.scale.setScalar(1.6);
        cyl(0.005, 0.006, 0.21, 6, K.mat.leaf, 0, 0.145, 0, rs);
        for (const [y, a2] of [[0.12, 0.4], [0.17, 2.6]]) { const l = mesh(new THREE.SphereGeometry(1, 8, 6), K.mat.leaf, Math.cos(a2) * 0.02, y, Math.sin(a2) * 0.02, rs); l.scale.set(0.032, 0.005, 0.014); l.rotation.y = -a2; l.rotation.z = 0.35; }
        mesh(new THREE.SphereGeometry(0.024, 12, 10), K.mat.rose, 0, 0.27, 0, rs).scale.set(1, 1.15, 1);
        for (let k = 0; k < 7; k++) { const t = k / 7 * TAU, p = mesh(new THREE.SphereGeometry(0.03, 10, 8, 0, TAU, 0, Math.PI / 2), K.mat.rose, Math.cos(t) * 0.022, 0.25, Math.sin(t) * 0.022, rs);
            p.scale.set(0.9, 1.1, 0.5); p.rotation.set(0, -t + Math.PI / 2, 0); p.rotateX(-0.5); }
        // behind it a small marble urn heaped with roses (reference)
        lathe([[0, 0], [0.05, 0], [0.05, 0.015], [0.025, 0.04], [0.03, 0.1], [0.08, 0.16], [0.085, 0.18], [0, 0.18]], 16, K.mat.marbleIvory, top).position.set(0.13, 0.035, -0.1);
        const RM = [K.mat.rose, K.mat.rosePink, K.mat.roseWhite], heap = [[], [], []];
        for (let i = 0; i < 21; i++) { const t = i * 2.4, rr = 0.025 + (i % 4) * 0.02; heap[i % 3].push(M(ax + 0.13 + Math.cos(t) * rr, ay - 0.05 + 0.235 + (i % 3) * 0.022 - rr * 0.3, az - 0.1 + Math.sin(t) * rr, t, 0.03)); }
        heap.forEach((L, k) => inst(new THREE.IcosahedronGeometry(1, 1), RM[k], L, inside));
        // eight tea lights round the foot, in silver cups
        for (let k = 0; k < 8; k++) { const t = (k + 0.5) / 8 * TAU, x = px + Math.cos(t) * 0.62, z = pz + Math.sin(t) * 0.62; cyl(0.034, 0.03, 0.032, 12, K.mat.silver, x, 0.016, z, inside); cand.push([x, 0.006, z, 0.03, 0.026]); }
        light(inside, [px, 0.5, pz], 0.5, 6);
    }
    // the lectern with the open love letter (LETTER_Lectern; the reader stands at LETTER_Reader, facing it)
    { const [, , x, z] = row('lectern'), a = anchor('LETTER_Lectern'), f = a?.facing_three || [0, 0, 1], g = group(inside, x, z, yawOf(f[0], f[2]));
        box(0.7, 0.06, 0.5, K.mat.walnut, 0, 0.03, 0, g); box(0.5, 0.025, 0.34, K.mat.gold, 0, 0.0725, 0, g);
        lathe([[0, 0.085], [0.12, 0.085], [0.12, 0.12], [0.07, 0.17], [0.055, 0.32], [0.07, 0.5], [0.05, 0.7], [0.05, 0.86], [0.09, 0.9], [0, 0.9]], 16, K.mat.walnut, g);
        torus(0.062, 0.012, K.mat.gold, 0, 0.5, 0, g); box(0.38, 0.12, 0.28, K.mat.walnut, 0, 0.95, 0, g);
        const top = group(g, 0, 0, 0, (a?.position_three?.[1] ?? 1.1) - 0.07); top.rotation.x = 0.38;   // 22° desk falling toward the reader
        box(0.62, 0.04, 0.48, K.mat.walnut, 0, 0, 0, top); box(0.64, 0.012, 0.5, K.mat.gold, 0, -0.026, 0, top); box(0.62, 0.035, 0.02, K.mat.gold, 0, 0.035, 0.235, top);
        for (const s of [-1, 1]) {   // the folded sheet: two pages, a slight valley at the fold
            const pg = new THREE.PlaneGeometry(0.22, 0.3).translate(s * 0.11, 0, 0).rotateX(-Math.PI / 2), uv = pg.attributes.uv;
            for (let i = 0; i < uv.count; i++) uv.setX(i, (s < 0 ? 0 : 0.5) + uv.getX(i) * 0.5);
            mesh(pg, K.mat.letter, 0, 0.022, -0.01, top).rotation.z = s * 0.07;
        }
    }
    // the gift piles: wrapped boxes with crossed ribbons and bows (the main pile on its footprint, a second in the south-east corner)
    const pile = (x, z, hx, hz, list) => { const W = [K.mat.wrapWine, K.mat.wrapIvory, K.mat.wrapGold];
        for (const [w, h, d, dx, dz, y0, yaw, paper, rib] of list) {
            const gx = x + Math.max(-hx + w / 2, Math.min(hx - w / 2, dx)), gz = z + Math.max(-hz + d / 2, Math.min(hz - d / 2, dz)), g = group(inside, gx, gz, yaw, y0), rm = rib ? K.mat.gold : K.mat.ribbonRed;
            box(w, h, d, W[paper], 0, h / 2, 0, g); box(w + 0.012, h + 0.006, 0.07, rm, 0, h / 2 + 0.003, 0, g); box(0.07, h + 0.008, d + 0.012, rm, 0, h / 2 + 0.004, 0, g);
            for (const s of [-1, 1]) { const b = torus(0.07, 0.014, rm, s * 0.06, h + 0.04, 0, g, 0, 16); b.scale.set(1, 0.6, 1); b.rotation.y = Math.PI / 2 + s * 0.4; }
            mesh(new THREE.SphereGeometry(0.025, 8, 6), rm, 0, h + 0.015, 0, g);
        } };
    { const [x2, z2, hx2, hz2] = GIFT.gifts2;
        pile(x2, z2, hx2, hz2, [[0.6, 0.45, 0.5, -0.3, -0.2, 0, -0.2, 1, 1], [0.45, 0.4, 0.45, 0.35, 0.25, 0, 0.3, 0, 0], [0.35, 0.28, 0.35, -0.3, -0.2, 0.45, 0.4, 2, 0], [0.3, 0.2, 0.3, 0.4, -0.35, 0, -0.6, 0, 1], [0.26, 0.5, 0.26, -0.45, 0.4, 0, 0, 2, 0]]); }
    { const [, , x, z, hx, hz] = row('gifts');
        pile(x, z, hx, hz, [[0.7, 0.5, 0.6, -0.35, -0.25, 0, 0.1, 0, 1], [0.55, 0.45, 0.55, 0.5, 0.3, 0, -0.2, 1, 0], [0.5, 0.35, 0.45, -0.55, 0.42, 0, 0.3, 2, 0], [0.4, 0.3, 0.4, -0.35, -0.25, 0.5, 0.5, 1, 0], [0.3, 0.22, 0.3, 0.62, -0.42, 0, 0.6, 0, 1], [0.32, 0.25, 0.32, 0.5, 0.3, 0.45, -0.5, 2, 0], [0.28, 0.2, 0.28, 0.1, 0.45, 0, 0.9, 1, 1]]);
        // pillar candles on a brass tray beside the pile
        const tx = x - hx - 0.75, tz = z - hz + 0.15; cyl(0.3, 0.3, 0.02, 24, K.mat.brass, tx, 0.01, tz, inside);
        for (const [dx, dz, h] of [[-0.12, -0.05, 0.32], [0.1, -0.1, 0.24], [0, 0.1, 0.18], [0.16, 0.12, 0.12], [-0.14, 0.14, 0.1]]) cand.push([tx + dx, 0.02, tz + dz, h, 0.045]);
        light(inside, [tx, 0.4, tz], 0.35, 5);
    }
    // the loveseat on the west wall, facing the rose, a rose urn either side; two more urns flank the garden door
    camelSofa(K, inside, M(GIFT.loveseat[0], 0, GIFT.loveseat[1], yawOf(1, 0)), K.mat.velvetRose);
    roseUrns(K, inside, GIFT.urns.map(([x, z]) => M(x, 0, z)));
    // rose petals laid as a heart on the rug between the garden door and the rose, a few strays
    { const rnd = lcg(77), pet = [], hx = t => 16 * Math.sin(t) ** 3, hy = t => 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t), s = 0.085, c = [px, pz + 2.0];
        for (let i = 0; i < 170; i++) { const t = i / 170 * TAU; pet.push([c[0] + hx(t) * s + rnd(-0.05, 0.05), c[1] - hy(t) * s + rnd(-0.05, 0.05)]); }
        for (let i = 0; i < 110; i++) { const a = rnd(0, TAU), rr = rnd(0.7, 3.0); pet.push([px + Math.cos(a) * rr, pz + Math.sin(a) * rr]); }
        const RM = [K.mat.rose, K.mat.rose, K.mat.rosePink], L = [[], [], []];
        pet.forEach(([x, z], i) => L[i % 3].push(M(x, 0.013 + (i % 4) * 0.001, z, rnd(0, TAU), [0.03, 1, 0.022], rnd(-0.2, 0.2))));
        L.forEach((list, k) => inst(new THREE.CircleGeometry(1, 6).rotateX(-Math.PI / 2), RM[k], list, inside)); }
    // gilt candelabra round the rug, pillar candles in clusters on the floor along the drapes
    candelabraProp(K).place(GIFT_CANDELABRA.map(([x, z]) => M(x, 0, z)), inside);
    for (const [x, z] of GIFT_CANDELABRA) { for (const [dx, y, dz, h] of CANDELABRA_CANDLES) cand.push([x + dx, y, z + dz, h, 0.02]); light(inside, [x, 1.55, z], 0.6, 7); }
    { const rnd = lcg(91), C = [[0, 0, 0.34, 0.06], [0.13, 0.05, 0.24, 0.05], [-0.08, 0.11, 0.18, 0.05], [0.06, -0.12, 0.13, 0.045], [-0.12, -0.06, 0.28, 0.055]];
        for (const [x, z] of PILLAR_CLUSTERS) { const t = rnd(0, TAU), c = Math.cos(t), s = Math.sin(t), n = 3 + (rnd(0, 3) | 0);
            C.slice(0, n).forEach(([dx, dz, h, rr]) => cand.push([x + dx * c - dz * s, 0, z + dx * s + dz * c, h * rnd(0.8, 1.2), rr])); light(inside, [x, 0.4, z], 0.3, 5); } }
    // the ceiling medallion (gilt rings) and a crystal chandelier over the room's centre
    { const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, top = r.h, y0 = 4.4, g = group(inside, cx, cz), drops = [];
        for (const [rr, t] of [[2.4, 0.035], [1.75, 0.03], [0.95, 0.025]]) torus(rr, t, K.mat.gold, 0, top - 0.035, 0, g, Math.PI / 2, 96);
        lathe([[0, top], [0.34, top], [0.3, top - 0.05], [0.18, top - 0.12], [0.06, top - 0.16], [0, top - 0.17]], 24, K.mat.gold, g);
        cyl(0.012, 0.012, top - 0.17 - (y0 + 1.0), 6, K.mat.gold, 0, (top - 0.17 + y0 + 1.0) / 2, 0, g);
        lathe([[0, y0 - 0.14], [0.05, y0 - 0.09], [0.09, y0], [0.06, y0 + 0.12], [0.04, y0 + 0.3], [0.1, y0 + 0.38], [0.04, y0 + 0.46], [0.03, y0 + 0.8], [0.07, y0 + 0.9], [0.02, y0 + 1.0], [0, y0 + 1.0]], 20, K.mat.gold, g);
        torus(0.62, 0.016, K.mat.gold, 0, y0 + 0.36, 0, g, Math.PI / 2, 48); torus(0.36, 0.012, K.mat.gold, 0, y0 + 0.74, 0, g, Math.PI / 2, 32);
        for (let k = 0; k < 8; k++) { const t = (k + 0.5) / 8 * TAU, x = Math.cos(t) * 0.62, z = Math.sin(t) * 0.62;
            mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.62, 6), K.mat.gold, x / 2, y0 + 0.36, z / 2, g).rotation.set(0, -t, Math.PI / 2);
            cyl(0.034, 0.02, 0.035, 12, K.mat.gold, x, y0 + 0.39, z, g); cand.push([cx + x, y0 + 0.405, cz + z, 0.12, 0.014]);
            drops.push(M(cx + Math.cos(t + 0.39) * 0.62, y0 + 0.29, cz + Math.sin(t + 0.39) * 0.62, 0, [0.025, 0.055, 0.025]), M(cx + x, y0 + 0.31, cz + z, 0, [0.02, 0.045, 0.02])); }
        for (let k = 0; k < 10; k++) { const t = k / 10 * TAU; drops.push(M(cx + Math.cos(t) * 0.36, y0 + 0.68, cz + Math.sin(t) * 0.36, 0, [0.02, 0.045, 0.02]), M(cx + Math.cos(t) * 0.2, y0 + 0.02, cz + Math.sin(t) * 0.2, 0, [0.022, 0.05, 0.022])); }
        drops.push(M(cx, y0 - 0.2, cz, 0, [0.035, 0.08, 0.035]));
        inst(new THREE.OctahedronGeometry(1, 0), K.mat.crystal, drops, inside);
        light(inside, [cx, y0 + 0.4, cz], 1.4, 12);
    }
    candles(K, cand, inside);
}

// ================================================================== 11 secret garden
// No reference render: a magical evening garden. A fountain round the sundial, four flower beds, the benches with
// lanterns, a ring pergola with climbing roses, festoon lights and a lantern hanging under each gate arch.
export const GARDEN = { basin: 1.75, beds: { r0: 2.8, r1: 4.4, span: 20 }, standards: [20, 70, 110, 160, 200, 250, 290, 340] };
function garden(K, inside, F) {
    mats(K);
    const g = roomById('11'), [cx, cz] = g.c, rnd = lcg(31), lanterns = [];
    // the fountain: a stone basin of glowing water round the sundial's baluster, four jets arcing in from the column
    { const [, , x, z] = F.find(f => f[1] === 'sundial'), B = GARDEN.basin;
        lathe([[0.62, 0], [B, 0], [B + 0.05, 0.06], [B, 0.1], [B - 0.02, 0.42], [B + 0.07, 0.46], [B + 0.07, 0.54], [B - 0.27, 0.54], [B - 0.27, 0.1], [0.62, 0.1]], 64, K.mat.stoneSmooth, inside).position.set(x, 0, z);
        mesh(new THREE.RingGeometry(0.25, B - 0.26, 48), K.mat.fountainWater, x, 0.42, z, inside).rotation.x = -Math.PI / 2;
        const jets = [];
        for (let k = 0; k < 4; k++) { const t = (k + 0.5) / 4 * TAU, c = Math.cos(t), s = Math.sin(t);
            jets.push(np(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(x + c * 0.2, 0.74, z + s * 0.2), new THREE.Vector3(x + c * 0.75, 1.15, z + s * 0.75), new THREE.Vector3(x + c * 1.2, 0.42, z + s * 1.2)), 14, 0.014, 5)));
            mesh(new THREE.SphereGeometry(0.035, 8, 6), K.mat.brass, x + c * 0.19, 0.74, z + s * 0.19, inside); }
        mesh(mergeGeometries(jets), K.mat.jet, 0, 0, 0, inside);
        light(inside, [x, 1.1, z], 0.7, 9, '#d6ecff');
    }
    // the sundial on the fountain's centre: stone baluster, brass dial with hour lines, gnomon rising to the north (-z)
    { const [, , x, z, , , , h] = F.find(f => f[1] === 'sundial'), top = h - 0.06;
        lathe([[0, 0], [0.6, 0], [0.6, 0.12], [0.5, 0.12], [0.5, 0.2], [0.32, 0.2], [0.3, 0.26], [0.16, 0.34], [0.13, 0.5], [0.16, 0.7], [0.13, 0.8], [0.22, 0.86], [0.3, top - 0.04], [0.3, top], [0, top]], 32, K.mat.stoneSmooth, inside).position.set(x, 0, z);
        cyl(0.29, 0.29, 0.03, 40, K.mat.brass, x, top + 0.015, z, inside);
        mesh(new THREE.CircleGeometry(0.27, 40), K.mat.sundialFace, x, top + 0.031, z, inside).rotation.x = -Math.PI / 2;
        const t = new THREE.Shape([new THREE.Vector2(-0.15, 0), new THREE.Vector2(0.15, 0), new THREE.Vector2(0.15, 0.3 * Math.tan(47 * D2R))]);
        const gn = mesh(new THREE.ExtrudeGeometry(t, { depth: 0.012, bevelEnabled: false }).translate(0, 0, -0.006), K.mat.brass, x, top + 0.03, z, inside); gn.rotation.y = Math.PI / 2;
    }
    // four flower beds on the diagonals between the gate axes: dark soil, a clipped box edging, foliage and drifts of bloom
    { const { r0, r1 } = GARDEN.beds, sp = GARDEN.beds.span * D2R, edge = [], leafs = [], BM = [K.mat.rose, K.mat.rosePink, K.mat.roseWhite, K.mat.flowerLav, K.mat.flowerGold], bloom = BM.map(() => []);
        for (const d of [45, 135, 225, 315]) { const a = d * D2R;
            mesh(new THREE.RingGeometry(r0, r1, 18, 1, -(a + sp), 2 * sp).rotateX(-Math.PI / 2), K.mat.soil, cx, 0.02, cz, inside);
            for (const rr of [r0, r1]) { const n = Math.ceil(rr * 2 * sp / 0.3); for (let k = 0; k <= n; k++) { const f = a - sp + 2 * sp * k / n; edge.push(M(cx + Math.cos(f) * rr, 0.11, cz + Math.sin(f) * rr, Math.atan2(-Math.cos(f), -Math.sin(f)))); } }
            for (const f of [a - sp, a + sp]) for (let rr = r0 + 0.15; rr < r1 - 0.1; rr += 0.3) edge.push(M(cx + Math.cos(f) * rr, 0.11, cz + Math.sin(f) * rr, -f));
            for (let i = 0; i < 60; i++) { const f = a + rnd(-0.88, 0.88) * sp, rr = rnd(r0 + 0.25, r1 - 0.25), s = rnd(0.2, 0.3); leafs.push(M(cx + Math.cos(f) * rr, 0.14, cz + Math.sin(f) * rr, rnd(0, TAU), [s, s * 0.75, s])); }
            for (let i = 0; i < 230; i++) { const u = rnd(-0.9, 0.9), f = a + u * sp, rr = rnd(r0 + 0.2, r1 - 0.2), s = rnd(0.045, 0.075), k = Math.min(4, Math.floor((u + 0.9) / 1.8 * 3 + rnd(0, 2)));   // drifts across the bed
                bloom[i % 4 === 0 ? (i >> 2) % 5 : k].push(M(cx + Math.cos(f) * rr, rnd(0.3, 0.46), cz + Math.sin(f) * rr, rnd(0, TAU), s)); }
        }
        inst(new THREE.BoxGeometry(0.32, 0.22, 0.16), K.mat.hedge, edge, inside);
        inst(new THREE.IcosahedronGeometry(1, 0), K.mat.leaf, leafs, inside);
        bloom.forEach((L, k) => L.length && inst(new THREE.IcosahedronGeometry(1, 0), BM[k], L, inside));
    }
    // four benches, each under its two seat anchors (stone scroll ends, walnut slats), facing the fountain; a lantern on one end
    { const seats = anchorsLike(/^SEAT_11_/).sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })), frames = [];
        for (let i = 0; i + 1 < seats.length; i += 2) { const [a, b] = [hipsOf(seats[i]), hipsOf(seats[i + 1])], f = seats[i].facing_three; frames.push(M((a[0] + b[0]) / 2, 0, (a[2] + b[2]) / 2, yawOf(f[0], f[2]))); }
        const P = prop();
        for (const s of [-1, 1]) { P.add(new THREE.BoxGeometry(0.1, 0.6, 0.62), K.mat.stoneSmooth, M(s * 1.02, 0.3, 0.03)); P.add(new THREE.CylinderGeometry(0.055, 0.055, 0.66, 10), K.mat.stoneSmooth, M(s * 1.02, 0.62, 0.03, 0, 1, Math.PI / 2));
            P.add(new THREE.BoxGeometry(0.06, 0.5, 0.05), K.mat.walnut, M(s * 0.95, 0.7, -0.28, 0, 1, -0.1)); }
        for (const z of [-0.2, 0.28]) P.add(new THREE.BoxGeometry(1.94, 0.06, 0.06), K.mat.walnut, M(0, 0.38, z));
        for (let k = 0; k < 5; k++) P.add(new THREE.BoxGeometry(1.94, 0.04, 0.1), K.mat.walnut, M(0, 0.43, -0.2 + k * 0.12));
        for (const y of [0.6, 0.72, 0.84]) P.add(new THREE.BoxGeometry(1.9, 0.07, 0.03), K.mat.walnut, M(0, y, -0.28 - (y - 0.45) * 0.1, 0, 1, -0.1));
        P.place(frames, inside);
        for (const f of frames) { const m = f.clone().multiply(M(1.02, 0.672, 0.03, 0, 0.8)); lanterns.push(m); light(inside, at(m, 0, 0.12, 0), 0.4, 6); }
    }
    // standard roses in stone urns round the lawn's edge, between the benches and clear of the gate axes
    { const fr = GARDEN.standards.map(d => M(cx + Math.cos(d * D2R) * 6.4, 0, cz + Math.sin(d * D2R) * 6.4));
        prop().add(new THREE.LatheGeometry([[0, 0], [0.22, 0], [0.22, 0.08], [0.14, 0.14], [0.17, 0.3], [0.3, 0.5], [0.31, 0.56], [0, 0.56]].map(p => new THREE.Vector2(...p)), 16), K.mat.stoneSmooth)
            .add(new THREE.CylinderGeometry(0.025, 0.035, 1.0, 6), K.mat.trunk, M(0, 1.0, 0)).add(new THREE.IcosahedronGeometry(0.42, 1), K.mat.leaf, M(0, 1.6, 0, 0, [1, 0.9, 1])).place(fr, inside);
        const RM = [K.mat.rose, K.mat.rosePink, K.mat.roseWhite], L = [[], [], []];
        fr.forEach((f, j) => { for (let i = 0; i < 26; i++) { const y = 1 - (i + 0.5) / 26 * 1.6, rr = Math.sqrt(1 - y * y), t = i * 2.4, p = at(f, Math.cos(t) * rr * 0.43, 1.6 + y * 0.39, Math.sin(t) * rr * 0.43); if (y < -0.5) continue; L[j % 3].push(M(p.x, p.y, p.z, t, 0.06)); } });
        RM.forEach((m, k) => L[k].length && inst(new THREE.IcosahedronGeometry(1, 1), m, L[k], inside)); }
    // a ring pergola over the gravel walk: ivory columns, walnut beams; open at each gate under a raised arch, so nothing
    // stands in a gateway. Climbing roses along it, festoon lights swagged between the columns and along the arches.
    { const R = 8.7, beam = 2.8, gates = (g.gates || [180, 90, 0]), nearGate = d => gates.some(q => Math.abs(((d - q + 540) % 360) - 180) < 16);
        const cols = []; for (let d = 7.5; d < 360; d += 15) if (!nearGate(d)) cols.push(d);
        const C = prop().add(new THREE.BoxGeometry(0.32, 0.12, 0.32), K.mat.stoneSmooth, M(0, 0.06, 0))
            .add(new THREE.LatheGeometry([[0, 0.12], [0.13, 0.12], [0.11, 0.2], [0.09, 2.5], [0.12, 2.56], [0.12, 2.62], [0, 2.62]].map(p => new THREE.Vector2(...p)), 14), K.mat.stoneSmooth)
            .add(new THREE.BoxGeometry(0.3, 0.1, 0.3), K.mat.stoneSmooth, M(0, 2.67, 0));
        C.place(cols.map(d => M(cx + Math.cos(d * D2R) * R, 0, cz + Math.sin(d * D2R) * R)), inside);
        const leafAt = [], roseAt = [], gr = (x, y, z) => { leafAt.push([x + rand(-0.08, 0.08), y + rand(-0.06, 0.1), z + rand(-0.08, 0.08), rand(0.14, 0.24)]); if (rand() < 0.35) roseAt.push([x + rand(-0.12, 0.12), y + rand(0, 0.14), z + rand(-0.12, 0.12)]); };
        const bulbs = [], wires = [], strand = pts => { wires.push(np(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, 0.005, 3))); };
        // runs of neighbouring columns get a curved beam; the gaps over the gates get a segmental arch
        const runs = []; let cur = [cols[0]];
        for (let i = 1; i < cols.length; i++) { if (cols[i] - cols[i - 1] <= 15.01) cur.push(cols[i]); else { runs.push(cur); cur = [cols[i]]; } }
        if (cols.at(-1) + 15 - 360 >= cols[0] - 0.01 && runs.length) runs[0] = [...cur.map(d => d - 360), ...runs[0]]; else runs.push(cur);
        const rafters = [];
        for (const run of runs) {
            const a0 = run[0] * D2R, a1 = run.at(-1) * D2R, ring = new THREE.TorusGeometry(R, 0.07, 5, Math.max(8, Math.round((a1 - a0) / 0.05)), a1 - a0).rotateX(Math.PI / 2).rotateY(-a0);
            mesh(ring, K.mat.walnut, cx, beam + 0.02, cz, inside);
            for (let a = a0; a <= a1 + 1e-6; a += 7.5 * D2R) rafters.push(M(cx + Math.cos(a) * R, beam + 0.12, cz + Math.sin(a) * R, -a));
            for (let a = a0; a <= a1; a += 0.04) gr(cx + Math.cos(a) * R, beam + 0.1, cz + Math.sin(a) * R);
            for (let i = 0; i + 1 < run.length; i++) for (const [rr, sag] of [[R - 0.16, 0.42], [R + 0.16, 0.26]]) {   // two swagged strands per bay
                const b0 = run[i] * D2R, b1 = run[i + 1] * D2R, y = beam - 0.03, P = t => { const a = b0 + (b1 - b0) * t; return new THREE.Vector3(cx + Math.cos(a) * rr, y - sag * 4 * t * (1 - t), cz + Math.sin(a) * rr); };
                strand(Array.from({ length: 9 }, (_, k) => P(k / 8)));
                for (let k = 0; k < 6; k++) { const p = P((k + 0.5) / 6); bulbs.push(M(p.x, p.y - 0.035, p.z, 0, 0.03)); }
            }
            const am = run[run.length >> 1] * D2R; light(inside, [cx + Math.cos(am) * R, beam - 0.3, cz + Math.sin(am) * R], 0.4, 8);
        }
        for (let i = 0; i < runs.length; i++) {   // the arch from the end of one run to the start of the next (over a gate)
            const d1 = runs[i].at(-1) * D2R, d2 = runs[(i + 1) % runs.length][0] * D2R, x1 = cx + Math.cos(d1) * R, z1 = cz + Math.sin(d1) * R, x2 = cx + Math.cos(d2) * R, z2 = cz + Math.sin(d2) * R;
            const half = Math.hypot(x2 - x1, z2 - z1) / 2, rise = 0.9, Ra = (half * half + rise * rise) / (2 * rise), arc = 2 * Math.asin(half / Ra), apex = beam + 0.02 + rise;
            const ag = new THREE.TorusGeometry(Ra, 0.07, 5, 24, arc).rotateZ(Math.PI / 2 - arc / 2).translate(0, apex - Ra, 0);
            mesh(ag, K.mat.walnut, (x1 + x2) / 2, 0, (z1 + z2) / 2, inside).rotation.y = Math.atan2(-(z2 - z1), x2 - x1);
            const pts = [];
            for (let t = -0.95; t <= 0.95; t += 0.06) { const u = t * half, y = apex - Ra + Math.sqrt(Ra * Ra - u * u), k = (t + 1) / 2; gr(x1 + (x2 - x1) * k, y + 0.08, z1 + (z2 - z1) * k);
                pts.push(new THREE.Vector3(x1 + (x2 - x1) * k, y - 0.09, z1 + (z2 - z1) * k)); }
            strand(pts); pts.forEach((p, k) => k % 2 && bulbs.push(M(p.x, p.y - 0.03, p.z, 0, 0.03)));
            // a lantern hanging on a chain under the arch's crown
            const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2; cyl(0.006, 0.006, 0.5, 4, K.mat.iron, mx, apex - 0.33, mz, inside);
            const lm = M(mx, apex - 0.08 - 0.5 - 0.47, mz, 0, 1.3); lanterns.push(lm); light(inside, at(lm, 0, 0.12, 0), 0.6, 9);
        }
        inst(new THREE.BoxGeometry(0.08, 0.1, 1.1), K.mat.walnut, rafters, inside);
        for (const d of cols) for (let k = 0; k < 6; k++) { const a = d * D2R + Math.sin(k * 1.3) * 0.012, y = 0.4 + k * 0.4; gr(cx + Math.cos(a) * (R + 0.12 * Math.cos(k * 2)), y, cz + Math.sin(a) * (R + 0.12 * Math.sin(k * 2))); }
        inst(new THREE.IcosahedronGeometry(1, 0), K.mat.leaf, leafAt.map(([x, y, z, s]) => M(x, y, z, rand(0, TAU), [s, s * 0.7, s])), inside);
        const RM = [K.mat.rose, K.mat.rosePink, K.mat.roseWhite];
        RM.forEach((m, k) => { const L = roseAt.filter((_, i) => i % 3 === k); if (L.length) inst(new THREE.IcosahedronGeometry(0.07, 0), m, L.map(([x, y, z]) => M(x, y, z, rand(0, TAU))), inside); });
        inst(new THREE.IcosahedronGeometry(1, 0), K.mat.bulbGlow, bulbs, inside);
        mesh(mergeGeometries(wires), K.mat.iron, 0, 0, 0, inside);
    }
    lanternProp(K).place(lanterns, inside);
}

// ================================================================== 12 private cinema
// Reference CAM_C1-C3: the stage with red velvet and the L'Amour screen, plush red armchairs in rows with little tables
// and white-shaded lamps, dark walnut pilasters, gilt candle sconces, red runners, and at the back a lounge corner with a
// red sofa, a tea table and an ornate rug.
export const CINEMA = { armW: 0.16, tableW: 0.44, pilasterCorners: [0, 1, 4, 7, 10, 11], sconceFacets: [0, 1, 5, 7, 8, 10, 11], lounge: { facet: 11, sofaOff: 0.6, teaOff: 1.75 },
    posters: [[0, -1.45], [0, 1.45], [1, -1.45], [1, 1.45], [5, -1.45], [5, 1.45], [7, -1.45], [7, 1.45]], booth: [10, 0, 4.7], bar: [7, 0, 0.35], stanchions: [50.6, 56.2, 30.4] };
function cinema(K, inside, F) {
    mats(K);
    const room = roomById('12'), cand = [];
    const [, , sx, sz, hx, hz, , sh] = F.find(f => f[1] === 'screen_stage'), front = sz - hz;   // seats are north of the stage, facing +z
    // the stage on its footprint: walnut, velvet apron, gilt nosing, footlights
    box(hx * 2, sh, hz * 2, K.mat.walnut, sx, sh / 2, sz, inside);
    box(hx * 2 - 0.1, sh - 0.14, 0.02, K.mat.velvetRed, sx, sh / 2, front - 0.011, inside);
    box(hx * 2 + 0.04, 0.05, 0.06, K.mat.gold, sx, sh - 0.025, front, inside); box(hx * 2 + 0.04, 0.04, 0.05, K.mat.gold, sx, 0.02, front, inside);
    box(hx * 2 - 0.6, 0.04, 0.07, K.mat.brass, sx, sh + 0.02, front + 0.08, inside); box(hx * 2 - 0.7, 0.022, 0.03, K.mat.bulbGlow, sx, sh + 0.05, front + 0.07, inside);
    light(inside, [sx, sh + 0.3, front + 0.2], 0.6, 8);
    // the screen (16:9) with a black masking border, set just in front of the stage's back edge
    const W = 6, Hs = W * 9 / 16, zs = sz + hz - 0.1, ys = sh + 0.35 + Hs / 2;
    box(W + 0.5, Hs + 0.45, 0.04, K.mat.blackLacquer, sx, ys, zs + 0.035, inside);
    { const sg = new THREE.PlaneGeometry(W, Hs), uv = sg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
        mesh(sg, K.mat.cinemaScreen, sx, ys, zs, inside).rotation.y = Math.PI; }
    // gilt proscenium: pilasters with bases and capitals, an entablature with a medallion
    const px = 3.73, pz = sz + 0.1, top = 5.4;
    for (const s of [-1, 1]) { box(0.36, top - sh, 0.42, K.mat.gold, sx + s * px, (top + sh) / 2, pz, inside); box(0.46, 0.18, 0.5, K.mat.gold, sx + s * px, sh + 0.09, pz, inside); box(0.46, 0.14, 0.5, K.mat.gold, sx + s * px, top - 0.07, pz, inside); }
    box(px * 2 + 0.46, 0.62, 0.46, K.mat.gold, sx, top + 0.31, pz, inside); box(px * 2 + 0.56, 0.08, 0.52, K.mat.gold, sx, top + 0.62, pz, inside);
    { const md = cyl(0.3, 0.3, 0.06, 32, K.mat.gold, sx, top + 0.31, pz - 0.25, inside); md.rotation.x = Math.PI / 2; const mv = cyl(0.22, 0.22, 0.02, 32, K.mat.velvetRed, sx, top + 0.31, pz - 0.285, inside); mv.rotation.x = Math.PI / 2; }
    // red velvet: two side curtains gathered by gold tie-backs, a swagged valance with fringe; all hang behind the pilasters' face
    const inner = px - 0.18, cw = 0.72, ch = top - sh - 0.1, cz2 = pz - 0.05;
    for (const s of [-1, 1]) {   // rotated to face the seats: local +x is world -x, so the outer edge (s) is local -s
        const g = group(inside, sx + s * (inner - cw / 2), cz2, Math.PI, sh);
        mesh(fabric(cw, ch, { dp: 0.09, pitch: 0.12, outer: -s, tieY: 1.4, tieK: 0.4 }), K.mat.curtainRed, 0, 0, 0, g);
        torus(0.06, 0.018, K.mat.gold, -s * (cw / 2 - 0.06), 1.4, 0.14, g, 0, 16); mesh(new THREE.ConeGeometry(0.035, 0.16, 8), K.mat.gold, -s * (cw / 2 - 0.06), 1.26, 0.16, g);
    }
    { const g = group(inside, sx, cz2 - 0.06, Math.PI, top - 0.8), vw = inner * 2, val = fabric(vw, 0.8, { dp: 0.08, pitch: 0.15, sag: 0.28, swags: 5 });
        mesh(val, K.mat.curtainRed, 0, 0, 0, g); fringe(val, vw, K.mat.gold, g, 0.022); }
    // two rows of plush armchairs on the SEAT_Cinema anchors (hips over the cushion's back third), velvet arms shared
    // between neighbours, and at each row's ends a little table with a lamp (reference CAM_C1/C2)
    const seats = anchorsLike(/^SEAT_Cinema_/), rows = new Map();
    for (const a of seats) { const h = hipsOf(a), k = h[2].toFixed(2); (rows.get(k) || rows.set(k, []).get(k)).push(a); }
    for (const list of rows.values()) list.sort((a, b) => hipsOf(a)[0] - hipsOf(b)[0]);
    const AW = CINEMA.armW, first = [...rows.values()][0], pitch = first.length > 1 ? hipsOf(first[1])[0] - hipsOf(first[0])[0] : 0.85, w = pitch - AW;
    { const S = prop().add(new THREE.BoxGeometry(w, 0.07, 0.66), K.mat.walnut, M(0, 0.035, 0.06)).add(cushion(w, 0.26, 0.68, 0.05), K.mat.velvetRed, M(0, 0.2, 0.06))
            .add(cushion(w - 0.02, 0.15, 0.6, 0.06), K.mat.velvetRed, M(0, 0.4, 0.1)).add(cushion(w, 0.82, 0.24, 0.1), K.mat.velvetRed, M(0, 0.71, -0.29, 0, 1, -0.1))
            .add(cushion(w - 0.14, 0.44, 0.07, 0.03), K.mat.velvetRed, M(0, 0.74, -0.155, 0, 1, -0.1)).add(new THREE.BoxGeometry(w, 0.025, 0.02), K.mat.gold, M(0, 0.075, 0.395));
        const Arm = prop().add(new THREE.BoxGeometry(AW, 0.07, 0.76), K.mat.walnut, M(0, 0.035, 0.03)).add(cushion(AW, 0.6, 0.76, 0.07), K.mat.velvetRed, M(0, 0.37, 0.03))
            .add(new THREE.BoxGeometry(AW + 0.01, 0.025, 0.02), K.mat.gold, M(0, 0.075, 0.415));
        const seatF = [], armF = [], glowF = [], tableF = [];
        for (const list of rows.values()) {
            const f = list[0].facing_three, yaw = yawOf(f[0], f[2]), xs = list.map(a => hipsOf(a)[0]), z = hipsOf(list[0])[2];
            const fw = 0.1;   // the sit pose puts the back ~0.1 m ahead of the hips anchor: bring the backrest to it
            list.forEach(a => { const h = hipsOf(a); seatF.push(M(h[0] + f[0] * fw, 0, h[2] + f[2] * fw, yaw)); });
            const ax = [xs[0] - pitch / 2, ...xs.slice(1).map((x, i) => (x + xs[i]) / 2), xs.at(-1) + pitch / 2];
            ax.forEach(x => armF.push(M(x + f[0] * fw, 0, z + f[2] * fw, yaw)));
            for (const s of [-1, 1]) { const xe = ax[s < 0 ? 0 : ax.length - 1], xt = xe + s * (AW / 2 + 0.03 + CINEMA.tableW / 2);
                glowF.push(M(xe + s * (AW / 2 + 0.002), 0.2, z + fw + 0.25, yaw)); tableF.push(M(xt, 0, z + fw + 0.04, yaw)); }
        }
        S.place(seatF, inside); Arm.place(armF, inside);
        inst(new THREE.BoxGeometry(0.008, 0.05, 0.14), K.mat.lanternGlow, glowF, inside);
        lampTableProp(K, false).place(tableF.filter((_, i) => i % 2 === 0), inside); lampTableProp(K, true).place(tableF.filter((_, i) => i % 2 === 1), inside);
        for (const m of tableF) light(inside, at(m, ...LAMP_AT), 0.3, 5);
        // floor lights along both side aisles, from the back row to the stage, on red runners
        const xs = seats.map(a => hipsOf(a)[0]), zs2 = seats.map(a => hipsOf(a)[2]), xa = Math.min(...xs) - 1.5, xb = Math.max(...xs) + 1.5, zb = Math.min(...zs2) - 1.6, pucks = [];
        for (let z = zb; z < front - 0.4; z += 1.1) pucks.push(M(xa, 0, z), M(xb, 0, z));
        inst(new THREE.CylinderGeometry(0.07, 0.075, 0.025, 14).translate(0, 0.0125, 0), K.mat.brass, pucks, inside);
        inst(new THREE.CylinderGeometry(0.045, 0.045, 0.006, 14).translate(0, 0.027, 0), K.mat.bulbGlow, pucks, inside);
        const runner = (x0, z0, x1, z1, wd) => { const L = Math.hypot(x1 - x0, z1 - z0), g = new THREE.PlaneGeometry(wd, L), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * L);
            mesh(g.rotateX(-Math.PI / 2), K.mat.runnerRed, (x0 + x1) / 2, 0.006, (z0 + z1) / 2, inside).rotation.y = Math.atan2(x1 - x0, z1 - z0); };
        runner(xa, zb - 0.6, xa, front - 0.05, 1.1); runner(xb, zb - 0.6, xb, front - 0.05, 1.1);
        runner(xa - 0.55, zb - 1.15, xb + 0.55, zb - 1.15, 1.1);                                   // across the back of the rows
        runner(room.c[0], room.c[1] - room.a + 0.05, room.c[0], zb - 1.7, 1.3);                   // in from the north door
    }
    // dark walnut pilasters on the wall corners clear of the doors and the screen (reference CAM_C2/C3)
    { const P = prop().add(new THREE.BoxGeometry(0.56, 0.32, 0.18), K.mat.walnut, M(0, 0.16, 0)).add(new THREE.BoxGeometry(0.46, 4.9, 0.12), K.mat.walnut, M(0, 0.32 + 2.45, 0))
            .add(new THREE.BoxGeometry(0.58, 0.24, 0.2), K.mat.walnut, M(0, 5.34, 0)).add(new THREE.BoxGeometry(0.6, 0.035, 0.21), K.mat.gold, M(0, 5.2, 0));
        for (const s of [-1, 1]) P.add(new THREE.BoxGeometry(0.02, 4.5, 0.01), K.mat.gold, M(s * 0.15, 2.77, 0.065));
        P.place(CINEMA.pilasterCorners.map(k => cornerM(room, k, 0.06)), inside); }
    // gilt candle sconces centred on the blind walls
    sconces(K, inside, CINEMA.sconceFacets.map(k => facetM(room, k, 0, 0, 2.6)), cand, 0.35);
    // a dark, moody ceiling: a matt aubergine lid under the dome with a gilt ring (no open star sky over a cinema)
    { const v = []; for (let k = 0; k < room.n; k++) { const a = (k + 0.5) / room.n * TAU, rr = room.a / Math.cos(Math.PI / room.n) + 0.1; v.push(new THREE.Vector2(Math.cos(a) * rr, -Math.sin(a) * rr)); }
        const lid = new THREE.ShapeGeometry(new THREE.Shape(v)).rotateX(Math.PI / 2); mesh(lid, K.mat.ceilingDark, room.c[0], room.h - 0.02, room.c[1], inside);
        torus(room.a - 0.9, 0.04, K.mat.gold, room.c[0], room.h - 0.06, room.c[1], inside, Math.PI / 2, 96); torus(2.2, 0.03, K.mat.gold, room.c[0], room.h - 0.06, room.c[1], inside, Math.PI / 2, 64); }
    // framed film posters either side of the sconces
    { const P = CINEMA.posters.map(([k, u]) => facetM(room, k, u, 0, 2.35));
        P.forEach((m, i) => { const pg = new THREE.PlaneGeometry(0.68, 1.0), uv = pg.attributes.uv; for (let j = 0; j < uv.count; j++) uv.setX(j, (i % 3 + uv.getX(j)) / 3);
            pg.applyMatrix4(M(0, 0, 0.045)); pg.applyMatrix4(m); mesh(pg, K.mat.posters, 0, 0, 0, inside); });
        prop().add(new THREE.BoxGeometry(0.8, 1.12, 0.03), K.mat.blackLacquer, M(0, 0, 0.015)).add(new THREE.BoxGeometry(0.8, 0.05, 0.06), K.mat.gold, M(0, 0.54, 0.03)).add(new THREE.BoxGeometry(0.8, 0.05, 0.06), K.mat.gold, M(0, -0.54, 0.03))
            .add(new THREE.BoxGeometry(0.05, 1.12, 0.06), K.mat.gold, M(0.375, 0, 0.03)).add(new THREE.BoxGeometry(0.05, 1.12, 0.06), K.mat.gold, M(-0.375, 0, 0.03)).place(P, inside); }
    // the projection booth window high on the back wall, its beam reaching (and fading) toward the screen
    { const [k, u, y] = CINEMA.booth, m = facetM(room, k, u, 0, y), w = at(m, 0, 0, 0.06), tgt = new THREE.Vector3(sx, ys, zs), L = w.distanceTo(tgt);
        prop().add(new THREE.BoxGeometry(0.9, 0.6, 0.06), K.mat.walnut, M(0, 0, 0.03)).add(new THREE.BoxGeometry(0.95, 0.05, 0.12), K.mat.gold, M(0, -0.32, 0.06)).add(new THREE.PlaneGeometry(0.7, 0.42), K.mat.boothGlow, M(0, 0, 0.065)).place([m], inside);
        const beam = mesh(new THREE.CylinderGeometry(0.12, 1.3, L, 20, 1, true).translate(0, -L / 2, 0), K.mat.beam, w.x, w.y, w.z, inside);
        beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), tgt.clone().sub(w).normalize()); beam.userData.keep = true; beam.renderOrder = 3;
        light(inside, at(m, 0, 0, 0.3), 0.25, 5, '#cfe0ff'); }
    // rope stanchions along the stage front: brass posts, red velvet rope
    { const [x0, x1, z] = CINEMA.stanchions, n = 5, posts = [], ropes = [];
        for (let i = 0; i < n; i++) posts.push(M(x0 + (x1 - x0) * i / (n - 1), 0, z));
        prop().add(new THREE.CylinderGeometry(0.16, 0.18, 0.04, 20), K.mat.brass, M(0, 0.02, 0)).add(new THREE.CylinderGeometry(0.022, 0.03, 0.9, 10), K.mat.brass, M(0, 0.47, 0)).add(new THREE.SphereGeometry(0.045, 12, 8), K.mat.brass, M(0, 0.95, 0)).place(posts, inside);
        for (let i = 0; i + 1 < n; i++) { const a = x0 + (x1 - x0) * i / (n - 1), b = x0 + (x1 - x0) * (i + 1) / (n - 1), pts = [];
            for (let t = 0; t <= 1.001; t += 0.1) pts.push(new THREE.Vector3(a + (b - a) * t, 0.86 - 0.28 * 4 * t * (1 - t), z)); ropes.push(np(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.022, 6))); }
        mesh(mergeGeometries(ropes), K.mat.velvetRed, 0, 0, 0, inside); }
    // the popcorn and champagne table on the west wall: walnut console, striped popcorn boxes, an ice bucket, flutes
    { const [k, u, off] = CINEMA.bar, m = facetM(room, k, u, off + 0.23), g = new THREE.Group(); g.applyMatrix4(m); inside.add(g);
        box(1.2, 0.05, 0.46, K.mat.walnut, 0, 0.88, 0, g); box(1.22, 0.02, 0.48, K.mat.gold, 0, 0.855, 0, g); box(1.1, 0.12, 0.4, K.mat.walnut, 0, 0.78, 0, g);
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) lathe([[0, 0], [0.03, 0], [0.035, 0.1], [0.025, 0.4], [0.035, 0.7], [0.03, 0.72], [0, 0.72]], 10, K.mat.walnut, g).position.set(a * 0.52, 0, b * 0.16);
        box(1.1, 0.03, 0.36, K.mat.walnut, 0, 0.22, 0, g);
        const kern = [];
        for (const [x, z] of [[-0.42, 0.05], [-0.22, -0.06], [-0.3, 0.12]]) { const bx = group(g, x, z, 0.3, 0.905);
            for (let i = 0; i < 6; i++) box(0.04, 0.2, 0.025, i % 2 ? K.mat.wrapIvory : K.mat.ribbonRed, -0.05 + (i % 3) * 0.05, 0.1, i < 3 ? 0.065 : -0.065, bx);
            for (const s of [-1, 1]) box(0.025, 0.2, 0.13, K.mat.ribbonRed, s * 0.075, 0.1, 0, bx);
            for (let i = 0; i < 16; i++) { const p = at(m.clone().multiply(M(x, 0.905, z, 0.3)), ((i * 37) % 13) / 13 * 0.14 - 0.07, 0.2 + (i % 3) * 0.02, ((i * 23) % 11) / 11 * 0.12 - 0.06); kern.push(M(p.x, p.y, p.z, i, 0.022)); } }
        inst(new THREE.IcosahedronGeometry(1, 0), K.mat.wrapIvory, kern, inside);
        lathe([[0, 0], [0.1, 0], [0.11, 0.02], [0.13, 0.22], [0.12, 0.23], [0, 0.23]], 20, K.mat.silver, g).position.set(0.15, 0.905, 0);
        lathe([[0, 0], [0.036, 0], [0.036, 0.2], [0.028, 0.24], [0.013, 0.27], [0.013, 0.33], [0, 0.33]], 12, K.mat.bottleGlass, g).position.set(0.15, 1.0, 0); cyl(0.016, 0.016, 0.07, 8, K.mat.gold, 0.15, 1.3, 0, g);
        for (const [x, z] of [[0.38, -0.08], [0.45, 0.06], [0.33, 0.1]]) lathe([[0, 0], [0.03, 0], [0.004, 0.012], [0.004, 0.1], [0.02, 0.12], [0.024, 0.2], [0, 0.2]], 10, K.mat.glass, g).position.set(x, 0.905, z);
        light(inside, at(m, 0, 1.3, 0.2), 0.25, 4); }
    // the lounge corner at the back (reference CAM_C3): ornate rug, a red camel-back sofa, a tea table with a tea set, a lamp
    { const k = CINEMA.lounge.facet, sofa = facetM(room, k, 0, CINEMA.lounge.sofaOff + 0.42), tea = facetM(room, k, 0, CINEMA.lounge.teaOff), rug = facetM(room, k, 0, 1.55);
        { const p = at(rug, 0, 0, 0); mesh(new THREE.CircleGeometry(1.45, 56), K.mat.rug, p.x, 0.008, p.z, inside).rotation.x = -Math.PI / 2; }
        camelSofa(K, inside, sofa, K.mat.velvetRed);
        plantProp(K).place([facetM(room, 10, 0, 0.55), facetM(room, 8, 0, 0.55), M(room.c[0] - 4.8, 0, 30.5), M(room.c[0] + 4.8, 0, 30.5)], inside);   // palms: back corners, flanking the stage
        const t = new THREE.Group(); t.applyMatrix4(tea); inside.add(t);
        cyl(0.4, 0.4, 0.035, 32, K.mat.walnut, 0, 0.5, 0, t); torus(0.4, 0.012, K.mat.gold, 0, 0.5, 0, t, Math.PI / 2, 48);
        lathe([[0, 0.08], [0.07, 0.08], [0.05, 0.15], [0.035, 0.3], [0.06, 0.4], [0.04, 0.48], [0, 0.48]], 12, K.mat.walnut, t);
        for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; box(0.32, 0.04, 0.05, K.mat.walnut, Math.cos(a) * 0.15, 0.06, Math.sin(a) * 0.15, t, -a); }
        lathe([[0, 0], [0.07, 0], [0.09, 0.05], [0.085, 0.1], [0.05, 0.13], [0.02, 0.14], [0.025, 0.16], [0, 0.17]], 16, K.mat.porcelain, t).position.set(0.12, 0.518, 0.05);
        { const sp = mesh(new THREE.ConeGeometry(0.018, 0.12, 8), K.mat.porcelain, 0.23, 0.6, 0.05, t); sp.rotation.z = -1.0; }
        for (const [x, z] of [[-0.2, 0.12], [-0.08, -0.22], [0.15, -0.2]]) { cyl(0.06, 0.06, 0.008, 16, K.mat.porcelain, x, 0.522, z, t); lathe([[0, 0], [0.025, 0], [0.04, 0.05], [0.042, 0.055], [0, 0.055]], 12, K.mat.porcelain, t).position.set(x, 0.526, z); }
        const side = facetM(room, k, 1.4, 0.85); lampTableProp(K, false).place([side], inside); light(inside, at(side, ...LAMP_AT), 0.45, 6);
    }
    candles(K, cand, inside);
}

// ================================================================== 13 star observatory
// Reference CAM_O2/O3: the brass telescope on a dark round dais with a brass rim, black marble floor with gilt rings,
// bookcases, gilt candle sconces, star charts, the armillary sphere, a floor globe, the astronomer's desk under a window.
const DAIS = { r: 2.3, h: 0.25 };   // = RAISED '13' in raw.js (walkable)
export const OBSERVATORY = { bookcases: [[1, -1.57], [1, 1.57], [3, -1.57], [3, 1.57], [5, -1.57], [5, 1.57]], bookOff: 0.24, sconces: [[4, -1.6], [4, 1.6], [7, -1.6], [7, 1.6], [9, -1.6], [9, 1.6], [11, -1.6], [11, 1.6]], globe: [2, 0, 1.4], chairs: [[3, -0.78, 1.55, 0.35], [3, 0.78, 1.55, -0.35]], chairTable: [3, 0, 1.25], plants: [[8, 0, 0.6], [10, 0, 0.6]] };
function bookcaseProp(K) {   // 1.0 wide, 2.5 high, 0.38 deep, back on local z = -0.19, five shelves of books
    const P = prop(), wd = K.mat.walnut, rnd = lcg(57), BK = [K.mat.leatherA, K.mat.leatherB, K.mat.leatherC, K.mat.leatherA, K.mat.velvetNavy];
    for (const s of [-1, 1]) P.add(new THREE.BoxGeometry(0.04, 2.5, 0.38), wd, M(s * 0.48, 1.25, 0));
    P.add(new THREE.BoxGeometry(1.08, 0.08, 0.42), wd, M(0, 2.54, 0.01)).add(new THREE.BoxGeometry(1.12, 0.05, 0.45), wd, M(0, 2.6, 0.015)).add(new THREE.BoxGeometry(1.0, 0.1, 0.38), wd, M(0, 0.05, 0))
        .add(new THREE.BoxGeometry(0.96, 2.4, 0.02), wd, M(0, 1.25, -0.18)).add(new THREE.BoxGeometry(1.1, 0.02, 0.01), K.mat.gold, M(0, 2.5, 0.23));
    for (let k = 0; k < 5; k++) { const y = 0.1 + k * 0.47; if (k) P.add(new THREE.BoxGeometry(0.96, 0.025, 0.36), wd, M(0, y, 0));
        for (let x = -0.45; x < 0.43;) { const bw = rnd(0.025, 0.05), bh = rnd(0.22, 0.36), lean = rnd() < 0.08 ? 0.12 : 0; if (x + bw > 0.45) break;
            P.add(new THREE.BoxGeometry(bw, bh, rnd(0.22, 0.28)), BK[(rnd(0, 5)) | 0], M(x + bw / 2, y + 0.0125 + bh / 2, 0.0, 0, 1, 0, lean)); x += bw + 0.003; if (rnd() < 0.05) x += 0.08; } }
    return P;
}
function observatory(K, inside, F) {
    mats(K);
    const room = roomById('13'), [ox, oz] = room.c, cand = [];
    // the dais: dark walnut drum with brass rims, black marble top with an ivory compass star
    { cyl(DAIS.r, DAIS.r, DAIS.h, 64, K.mat.walnut, ox, DAIS.h / 2, oz, inside);
        mesh(new THREE.CircleGeometry(DAIS.r - 0.12, 64), K.mat.marbleBlack, ox, DAIS.h + 0.001, oz, inside).rotation.x = -Math.PI / 2;
        const st = new THREE.Shape(); for (let k = 0; k < 16; k++) { const a = k / 16 * TAU, rr = k % 2 ? 0.45 : k % 4 ? 1.2 : 1.9; st[k ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr); }
        mesh(new THREE.ShapeGeometry(st), K.mat.marbleIvory, ox, DAIS.h + 0.002, oz, inside).rotation.x = -Math.PI / 2;
        torus(DAIS.r - 0.06, 0.05, K.mat.brass, ox, DAIS.h, oz, inside, Math.PI / 2, 96); torus(DAIS.r, 0.025, K.mat.gold, ox, 0.03, oz, inside, Math.PI / 2, 96);
        // gilt rings inlaid in the black marble floor round the dais
        for (const rr of [3.3, 5.9]) mesh(new THREE.RingGeometry(rr - 0.035, rr + 0.035, 128), K.mat.gold, ox, 0.004, oz, inside).rotation.x = -Math.PI / 2; }
    // the brass refractor on a walnut tripod, on the TELESCOPE_01 footprint, its tube raised 50° toward the anchor's facing
    { const [, , tx, tz, , , , th] = F.find(f => f[1] === 'telescope'), a = anchor('TELESCOPE_01'), f = a?.facing_three || [0, 0, -1], yaw = yawOf(f[0], f[2]);
        const base = DAIS.h, head = base + th - 0.4, pivot = base + th - 0.1, g = group(inside, tx, tz, yaw);
        for (let k = 0; k < 3; k++) { const t = k / 3 * TAU + Math.PI / 6, foot = new THREE.Vector3(Math.cos(t) * 0.52, base, Math.sin(t) * 0.52), top = new THREE.Vector3(Math.cos(t) * 0.07, head, Math.sin(t) * 0.07);
            const L = foot.distanceTo(top), leg = mesh(new THREE.CylinderGeometry(0.022, 0.03, L, 8), K.mat.walnut, (foot.x + top.x) / 2, (foot.y + top.y) / 2, (foot.z + top.z) / 2, g);
            leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(foot).normalize()); cyl(0.035, 0.04, 0.04, 10, K.mat.brass, foot.x, base + 0.02, foot.z, g); }
        { const k = (head - (base + 0.55)) / (head - base); torus(0.07 + (0.52 - 0.07) * k, 0.012, K.mat.brass, 0, base + 0.55, 0, g, Math.PI / 2, 48); }
        cyl(0.14, 0.12, 0.06, 24, K.mat.brass, 0, head + 0.03, 0, g); cyl(0.08, 0.1, pivot - head - 0.1, 16, K.mat.brass, 0, (head + pivot - 0.1) / 2 + 0.03, 0, g);
        box(0.3, 0.04, 0.1, K.mat.brass, 0, pivot - 0.12, 0, g); for (const s of [-1, 1]) box(0.025, 0.16, 0.1, K.mat.brass, s * 0.135, pivot - 0.05, 0, g);
        cyl(0.025, 0.025, 0.32, 10, K.mat.gold, 0, pivot, 0, g).rotation.z = Math.PI / 2;
        const elev = 50 * D2R, tube = group(g, 0, 0, 0, pivot); tube.rotation.x = -elev;   // local +z is the optical axis
        const prof = [[0, -0.45], [0.06, -0.45], [0.065, -0.36], [0.075, -0.3], [0.075, 0.6], [0.085, 0.65], [0.09, 1.2], [0.11, 1.25], [0.115, 1.55], [0.105, 1.55], [0.105, 1.5], [0, 1.5]];
        mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 24).rotateX(Math.PI / 2), K.mat.brass, 0, 0, 0, tube);
        mesh(new THREE.CircleGeometry(0.1, 24), K.mat.lens, 0, 0, 1.5, tube);
        for (const z of [0.0, 0.62, 1.22]) torus(0.083, 0.012, K.mat.gold, 0, 0, z, tube, 0, 32);
        cyl(0.022, 0.022, 0.42, 10, K.mat.brass, 0, 0.13, 0.62, tube).rotation.x = Math.PI / 2; box(0.03, 0.06, 0.03, K.mat.brass, 0, 0.1, 0.5, tube); box(0.03, 0.06, 0.03, K.mat.brass, 0, 0.1, 0.75, tube);
        box(0.06, 0.06, 0.07, K.mat.brass, 0, 0, -0.48, tube); cyl(0.02, 0.024, 0.1, 12, K.mat.blackLacquer, 0, 0.07, -0.48, tube); torus(0.024, 0.006, K.mat.gold, 0, 0.12, -0.48, tube, Math.PI / 2, 16);
    }
    // the astronomer's desk on its footprint (long side along the wall, collider yaw), a chair, globe, books, sextant, open book, ink, candle
    { const [, , x, z, hx, hz, yaw, h] = F.find(f => f[1] === 'desk'), g = group(inside, x, z, yaw);
        box(hx * 2, 0.05, hz * 2, K.mat.walnut, 0, h - 0.025, 0, g); box(hx * 2 + 0.02, 0.015, hz * 2 + 0.02, K.mat.gold, 0, h - 0.055, 0, g);
        box(hx * 2 - 0.12, 0.14, hz * 2 - 0.12, K.mat.walnut, 0, h - 0.13, 0, g);
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { lathe([[0, 0], [0.03, 0], [0.04, 0.06], [0.03, 0.2], [0.045, 0.4], [0.035, 0.6], [0.045, h - 0.2], [0.045, h - 0.06], [0, h - 0.06]], 10, K.mat.walnut, g).position.set(sx * (hx - 0.07), 0, sz * (hz - 0.07)); }
        for (const s of [-1, 1]) cyl(0.018, 0.018, 0.02, 10, K.mat.gold, s * 0.25, h - 0.13, hz - 0.055, g).rotation.x = Math.PI / 2;
        const T = h;   // items on the top
        { const gx = -hx + 0.25, gz = -0.12;   // celestial globe on a brass stand
            lathe([[0, 0], [0.09, 0], [0.09, 0.015], [0.04, 0.03], [0.02, 0.06], [0.018, 0.13], [0.03, 0.14], [0, 0.14]], 16, K.mat.brass, g).position.set(gx, T, gz);
            mesh(new THREE.SphereGeometry(0.13, 24, 16), K.mat.celestial, gx, T + 0.27, gz, g).rotation.z = 0.4;
            torus(0.145, 0.007, K.mat.brass, gx, T + 0.27, gz, g, 0, 40).rotation.y = Math.PI / 2; }
        [[0.3, 0.06, 0.22, K.mat.leatherA], [0.27, 0.05, 0.2, K.mat.leatherB], [0.24, 0.045, 0.18, K.mat.leatherC]].reduce((y, [w, t, d, m], i) => { box(w, t, d, m, hx - 0.26, y + t / 2, -0.14, g, i * 0.2 - 0.15); box(w - 0.02, t - 0.012, d + 0.004, K.mat.parchment, hx - 0.26 + 0.008, y + t / 2, -0.14, g, i * 0.2 - 0.15); return y + t; }, T);
        { const bk = group(g, 0.02, 0.1, 0.1, T); box(0.46, 0.012, 0.32, K.mat.leatherA, 0, 0.006, 0, bk);
            for (const s of [-1, 1]) { const p = box(0.21, 0.02, 0.29, K.mat.parchment, s * 0.11, 0.022, 0, bk); p.rotation.z = s * 0.06; } }
        { const sx = hx - 0.24, sz = 0.24, arc = mesh(new THREE.TorusGeometry(0.14, 0.008, 4, 20, Math.PI / 3), K.mat.brass, sx, T + 0.008, sz, g); arc.rotation.x = -Math.PI / 2;
            box(0.15, 0.01, 0.012, K.mat.brass, sx + 0.06, T + 0.008, sz - 0.03, g, -0.5); box(0.15, 0.01, 0.012, K.mat.brass, sx + 0.05, T + 0.008, sz - 0.05, g, -0.9); }
        cyl(0.035, 0.04, 0.05, 12, K.mat.blackLacquer, -0.2, T + 0.025, 0.28, g); { const q = mesh(new THREE.ConeGeometry(0.012, 0.3, 6), K.mat.porcelain, -0.17, T + 0.16, 0.28, g); q.rotation.z = -0.45; }
        { const rl = cyl(0.03, 0.03, 0.5, 12, K.mat.parchment, -0.05, T + 0.03, -0.3, g); rl.rotation.z = Math.PI / 2; }
        { const cx2 = -hx + 0.12, cz2 = 0.3; cyl(0.06, 0.05, 0.015, 16, K.mat.brass, cx2, T + 0.0075, cz2, g); const wp = new THREE.Vector3(cx2, T + 0.015, cz2); g.updateMatrixWorld(true); wp.applyMatrix4(g.matrixWorld); cand.push([wp.x, wp.y, wp.z, 0.12, 0.022]); light(inside, wp.clone().setY(wp.y + 0.3), 0.4, 6); }
        // the chair, pulled up to the desk's long side (room side, local +z)
        const ch = group(g, 0, hz + 0.32, Math.PI);
        box(0.46, 0.06, 0.44, K.mat.walnut, 0, 0.41, 0, ch); box(0.44, 0.06, 0.42, K.mat.velvetNavy, 0, 0.46, 0, ch);
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cyl(0.02, 0.017, 0.38, 8, K.mat.walnut, a * 0.2, 0.19, b * 0.19, ch);
        for (const s of [-1, 1]) cyl(0.02, 0.02, 0.5, 8, K.mat.walnut, s * 0.2, 0.68, -0.2, ch);
        box(0.44, 0.34, 0.05, K.mat.velvetNavy, 0, 0.72, -0.21, ch); box(0.46, 0.04, 0.06, K.mat.walnut, 0, 0.92, -0.21, ch);
    }
    // the armillary sphere on a walnut baluster, near the wall west of the desk-side (clear of both doors)
    { const ax = ox - 5.4, az = oz - 4.3, g = group(inside, ax, az, 0);
        lathe([[0, 0], [0.26, 0], [0.26, 0.05], [0.18, 0.09], [0.08, 0.14], [0.06, 0.3], [0.09, 0.5], [0.05, 0.7], [0.045, 0.9], [0.09, 0.96], [0.1, 1.0], [0, 1.0]], 20, K.mat.walnut, g);
        const c = 1.0 + 0.34, ringG = r => new THREE.TorusGeometry(r, 0.011, 4, 56), ring = (r, n, m = K.mat.brass) => { const o = mesh(ringG(r), m, 0, c, 0, g); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); return o; };
        box(0.76, 0.03, 0.05, K.mat.brass, 0, 1.0 + 0.015, 0, g); for (const s of [-1, 1]) box(0.025, c - 1.0, 0.025, K.mat.brass, s * 0.37, (1.0 + c) / 2, 0, g);
        ring(0.37, new THREE.Vector3(0, 1, 0), K.mat.gold);   // horizon
        ring(0.34, new THREE.Vector3(1, 0, 0));               // meridian (rests on the cradle)
        const lat = 47 * D2R, axis = new THREE.Vector3(0, Math.sin(lat), -Math.cos(lat)), ecl = axis.clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), 23.4 * D2R);
        ring(0.3, axis); ring(0.3, ecl, K.mat.gold); ring(0.3, new THREE.Vector3().crossVectors(axis, new THREE.Vector3(1, 0, 0)).normalize());
        const rod = cyl(0.007, 0.007, 0.74, 6, K.mat.brass, 0, c, 0, g); rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
        mesh(new THREE.SphereGeometry(0.06, 16, 12), K.mat.celestial, 0, c, 0, g);
    }
    // a large celestial floor globe on a walnut tripod, in front of a window
    { const [k, u, off] = OBSERVATORY.globe, g = new THREE.Group(); g.applyMatrix4(facetM(room, k, u, off)); inside.add(g);
        for (let i = 0; i < 3; i++) { const t = i / 3 * TAU, foot = new THREE.Vector3(Math.cos(t) * 0.36, 0, Math.sin(t) * 0.36), top = new THREE.Vector3(Math.cos(t) * 0.3, 0.72, Math.sin(t) * 0.3);
            const leg = mesh(new THREE.CylinderGeometry(0.022, 0.028, foot.distanceTo(top), 8), K.mat.walnut, (foot.x + top.x) / 2, 0.36, (foot.z + top.z) / 2, g); leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(foot).normalize()); }
        torus(0.36, 0.03, K.mat.walnut, 0, 0.74, 0, g, Math.PI / 2, 40); torus(0.37, 0.008, K.mat.brass, 0, 0.765, 0, g, Math.PI / 2, 40);
        mesh(new THREE.SphereGeometry(0.3, 32, 20), K.mat.celestial, 0, 0.98, 0, g).rotation.z = 0.41;
        { const mr = torus(0.32, 0.012, K.mat.brass, 0, 0.98, 0, g, 0, 48); mr.rotation.z = 0.41; }
        cyl(0.03, 0.04, 0.2, 10, K.mat.walnut, 0, 0.1, 0, g); }
    // framed star charts on the wall piers beside the windows (three facets, both sides of each window)
    { const n = room.n, half = room.a * Math.tan(Math.PI / n);
        for (const [k, mt] of [[2, K.mat.chartN], [8, K.mat.chartS], [10, K.mat.chartN]]) {
            const ang = k / n * TAU, nx = Math.cos(ang), nz = Math.sin(ang), tx = -nz, tz = nx;
            for (const s of [-1, 1]) {
                const u = s * (half + 0.84) / 2, x = ox + nx * (room.a - 0.04) + tx * u, z = oz + nz * (room.a - 0.04) + tz * u, g = group(inside, x, z, yawOf(-nx, -nz), 1.95);
                box(0.84, 1.06, 0.04, K.mat.walnut, 0, 0, 0, g); mesh(new THREE.PlaneGeometry(0.72, 0.9), s < 0 ? mt : mt === K.mat.chartN ? K.mat.chartS : K.mat.chartN, 0, 0, 0.022, g);
                for (const [w, h, px, py] of [[0.84, 0.05, 0, 0.505], [0.84, 0.05, 0, -0.505], [0.05, 1.06, 0.395, 0], [0.05, 1.06, -0.395, 0]]) box(w, h, 0.06, K.mat.gold, px, py, 0.01, g);
            }
        }
    }
    // a pair of navy wing armchairs before the south window, turned a little toward each other, a candle table between;
    // potted palms before two more windows
    { const fr = OBSERVATORY.chairs.map(([k, u, off, turn]) => facetM(room, k, u, off).multiply(M(0, 0, 0, turn)));
        armchairProp(K, K.mat.velvetNavy).place(fr, inside);
        const [k, u, off] = OBSERVATORY.chairTable, t = new THREE.Group(); t.applyMatrix4(facetM(room, k, u, off)); inside.add(t);
        lathe([[0, 0], [0.16, 0], [0.16, 0.03], [0.05, 0.08], [0.035, 0.3], [0.05, 0.5], [0.03, 0.56], [0, 0.56]], 14, K.mat.walnut, t); cyl(0.26, 0.26, 0.03, 28, K.mat.walnut, 0, 0.575, 0, t); torus(0.26, 0.008, K.mat.brass, 0, 0.575, 0, t, Math.PI / 2, 32);
        cyl(0.05, 0.06, 0.02, 14, K.mat.brass, 0.05, 0.6, 0, t); box(0.16, 0.035, 0.12, K.mat.leatherC, -0.1, 0.608, 0.05, t, 0.3);
        const cp = at(facetM(room, k, u, off), 0.05, 0.61, 0); cand.push([cp.x, cp.y, cp.z, 0.16, 0.02]); light(inside, cp.clone().setY(cp.y + 0.3), 0.4, 6);
        plantProp(K).place(OBSERVATORY.plants.map(([k2, u2, o2]) => facetM(room, k2, u2, o2)), inside); }
    // bookcases on the piers either side of three windows (south-east, south, south-west), sconces on four more facets
    bookcaseProp(K).place(OBSERVATORY.bookcases.map(([k, u]) => facetM(room, k, u, OBSERVATORY.bookOff)), inside);
    sconces(K, inside, OBSERVATORY.sconces.map(([k, u]) => facetM(room, k, u, 0, 2.5)), cand, 0.5);
    // the velvet loveseat on its footprint, front toward SEAT_13_01/02's facing (the telescope); seat top 0.45 under the hips
    { const row = F.find(f => f[1] === 'loveseat'), a = anchor('SEAT_13_01');
        if (row) { const [, , x, z, hx, hz, , h] = row, f = a?.facing_three || [Math.SQRT1_2, 0, -Math.SQRT1_2], g = group(inside, x, z, yawOf(f[0], f[2]));   // = row yaw + π (same footprint)
            const len = hx * 2, arm = 0.16, d = hz * 2, ci = len - 2 * arm;
            for (const s of [-1, 1]) for (const zz of [-hz + 0.08, hz - 0.08]) cyl(0.028, 0.02, 0.12, 8, K.mat.gold, s * (hx - 0.08), 0.06, zz, g);
            box(len, 0.13, d, K.mat.walnut, 0, 0.185, 0, g); box(len + 0.02, 0.02, 0.02, K.mat.gold, 0, 0.25, hz, g);
            mesh(cushion(ci, 0.2, d - 0.2, 0.06), K.mat.velvetNavy, 0, 0.35, 0.1, g);
            mesh(cushion(len, h - 0.3, 0.2, 0.07), K.mat.velvetNavy, 0, 0.3 + (h - 0.3) / 2, -hz + 0.1, g).rotation.x = -0.12;
            for (const s of [-1, 1]) mesh(cushion(arm, 0.42, d - 0.04, 0.05), K.mat.velvetNavy, s * (hx - arm / 2), 0.46, 0.0, g);
        }
    }
    candles(K, cand, inside);
}

export const ROOMS = { '09': giftRoom, '11': garden, '12': cinema, '13': observatory };

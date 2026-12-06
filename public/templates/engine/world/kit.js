// Shared building kit for the code-built palace: procedural textures and materials (no downloads), the wall builder that
// turns a plan segment into a solid wall with true arched openings, profile runs (skirting, dado, cornice) that stop at
// every opening, arch surrounds, and a batcher that merges a room into one draw per material.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { T } from './plan.js';

const TAU = Math.PI * 2;
let seed = 1234567;
export const rand = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * (seed / 2147483647); };
export const resetRand = (s = 1234567) => { seed = s; };

// ------------------------------------------------------------------ textures
function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
// metres per texture tile: the geometry carries UVs in metres, the texture repeats every `tile` metres
function tex(c, tile = 1, srgb = true) {
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / tile, 1 / tile);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function noise(g, w, h, n, a, cols) { for (let i = 0; i < n; i++) { g.fillStyle = cols[i % cols.length]; g.globalAlpha = a * rand(0.3, 1); const r = rand(0.5, 2.5); g.fillRect(rand(0, w), rand(0, h), r, r); } g.globalAlpha = 1; }
function veins(g, w, h, n, col, alpha, width) {
    g.strokeStyle = col;
    for (let i = 0; i < n; i++) {
        g.globalAlpha = alpha * rand(0.4, 1); g.lineWidth = width * rand(0.4, 1.4); g.beginPath();
        let x = rand(0, w), y = rand(0, h), a = rand(0, TAU); g.moveTo(x, y);
        for (let k = 0; k < 40; k++) { a += rand(-0.5, 0.5); x += Math.cos(a) * w / 30; y += Math.sin(a) * h / 30; g.lineTo(x, y); }
        g.stroke();
    }
    g.globalAlpha = 1;
}
function marble(base, vein, n = 14) {
    return canvas(512, 512, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); noise(g, w, h, 5000, 0.08, ['#fff', '#000']); veins(g, w, h, n, vein, 0.35, 1.6); veins(g, w, h, n * 2, vein, 0.12, 0.7); });
}

export function makeKit(renderer) {
    resetRand();
    const K = { mat: {}, tex: {} };
    const aniso = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() ?? 8);
    const std = (o) => { const m = new THREE.MeshStandardMaterial(o); if (m.map) m.map.anisotropy = aniso; return m; };

    // marble
    const ivoryC = marble('#efe6d6', '#b8a98f'), blackC = marble('#16120f', '#6b5a48', 10), roseC = marble('#7a2a33', '#d79aa0', 10), greenC = marble('#5f6d5c', '#c9cfbe', 10);
    K.tex.ivory = ivoryC;
    K.mat.marbleIvory = std({ map: tex(ivoryC, 2.2), roughness: 0.22, metalness: 0, envMapIntensity: 0.55, name: 'marble_ivory' });
    K.mat.marbleBlack = std({ map: tex(blackC, 1.6), roughness: 0.18, envMapIntensity: 0.6, name: 'marble_black' });
    K.mat.marbleRose = std({ map: tex(roseC, 1.6), roughness: 0.2, envMapIntensity: 0.55, name: 'marble_rose' });
    K.mat.marbleSand = std({ map: tex(marble('#d8c7a6', '#a48d66', 10), 1.6), roughness: 0.2, envMapIntensity: 0.55, name: 'marble_sand' });   // rotunda inlay (reference R1: cream on cream)
    K.mat.marbleGreen = std({ map: tex(greenC, 1.6), roughness: 0.2, envMapIntensity: 0.55, name: 'marble_green' });
    // checker floors: one texture holds 2x2 tiles of `s` metres, with thin grout
    const checker = (a, b, s) => tex(canvas(512, 512, (g, w, h) => {
        const A = marble(a, a === '#f1ebe0' ? '#b9ad99' : '#5d5148', 8), B = marble(b, b === '#15110f' ? '#5d5148' : '#b9ad99', 8);
        g.drawImage(A, 0, 0, w / 2, h / 2); g.drawImage(A, w / 2, h / 2, w / 2, h / 2); g.drawImage(B, w / 2, 0, w / 2, h / 2); g.drawImage(B, 0, h / 2, w / 2, h / 2);
        g.strokeStyle = 'rgba(60,50,40,.35)'; g.lineWidth = 2; g.strokeRect(0, 0, w / 2, h / 2); g.strokeRect(w / 2, h / 2, w / 2, h / 2); g.strokeRect(w / 2, 0, w / 2, h / 2); g.strokeRect(0, h / 2, w / 2, h / 2);
    }), 2 * s);
    K.mat.checkerBW = std({ map: checker('#f4eee3', '#b9aa92', 0.6), roughness: 0.16, envMapIntensity: 0.6, name: 'floor_checker_bw' });
    K.mat.checkerCream = std({ map: checker('#f1ebe0', '#cdbfa5', 0.6), roughness: 0.18, envMapIntensity: 0.55, name: 'floor_checker_cream' });
    // parquet: herringbone in honey or dark walnut
    const herring = (c1, c2) => tex(canvas(512, 512, (g, w, h) => {
        g.fillStyle = c1; g.fillRect(0, 0, w, h); const L = 128, W = 32;
        for (let y = -L; y < h + L; y += W * 2) for (let x = -L; x < w + L; x += L) {
            for (const [dx, rot] of [[0, 1], [W, -1]]) {
                g.save(); g.translate(x + dx + (rot > 0 ? 0 : W), y); g.rotate(rot * Math.PI / 4);
                const sh = rand(-14, 14); g.fillStyle = `rgb(${parseInt(c1.slice(1, 3), 16) + sh},${parseInt(c1.slice(3, 5), 16) + sh * 0.8},${parseInt(c1.slice(5, 7), 16) + sh * 0.5})`;
                g.fillRect(0, 0, L, W); g.strokeStyle = c2; g.lineWidth = 1.5; g.strokeRect(0, 0, L, W);
                g.globalAlpha = 0.15; g.strokeStyle = c2; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(0, rand(3, W - 3)); g.lineTo(L, rand(3, W - 3)); g.stroke(); } g.globalAlpha = 1;
                g.restore();
            }
        }
    }), 1.6);
    K.mat.parquetHoney = std({ map: herring('#b77a3e', '#5e3a18'), roughness: 0.32, envMapIntensity: 0.45, name: 'floor_parquet_honey' });
    K.mat.parquetDark = std({ map: herring('#4a2716', '#1e0f07'), roughness: 0.28, envMapIntensity: 0.5, name: 'floor_parquet_dark' });
    // plaster: a quiet trowelled colour, tinted per room
    const plasterC = canvas(256, 256, (g, w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); noise(g, w, h, 4000, 0.035, ['#000', '#fff']); });
    K.plaster = (color, rough = 0.85) => std({ color, map: tex(plasterC, 1.5), roughness: rough, envMapIntensity: 0.25, name: 'plaster' });
    // exterior limestone with ashlar joints
    K.mat.stone = std({ map: tex(canvas(512, 512, (g, w, h) => { g.fillStyle = '#e9dfcc'; g.fillRect(0, 0, w, h); noise(g, w, h, 9000, 0.05, ['#000', '#fff', '#a08f70']);
        g.strokeStyle = 'rgba(120,100,80,.28)'; g.lineWidth = 2; for (let y = 0; y < h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); for (let x = (y / 64) % 2 ? 0 : 64; x < w; x += 128) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 64); g.stroke(); } } }), 4),
        roughness: 0.9, envMapIntensity: 0.3, name: 'stone_facade' });
    K.mat.stoneSmooth = std({ map: tex(ivoryC, 3), color: '#f3eadb', roughness: 0.7, envMapIntensity: 0.35, name: 'stone_trim' });
    K.mat.paving = std({ map: tex(canvas(512, 512, (g, w, h) => { g.fillStyle = '#d8ccb6'; g.fillRect(0, 0, w, h); noise(g, w, h, 12000, 0.06, ['#000', '#fff']);
        g.strokeStyle = 'rgba(90,75,60,.35)'; g.lineWidth = 2; for (let k = 0; k <= 4; k++) { g.beginPath(); g.moveTo(k * 128, 0); g.lineTo(k * 128, h); g.stroke(); g.beginPath(); g.moveTo(0, k * 128); g.lineTo(w, k * 128); g.stroke(); } }), 3.2),
        roughness: 0.85, envMapIntensity: 0.25, name: 'paving' });
    K.mat.gravel = std({ map: tex(canvas(256, 256, (g, w, h) => { g.fillStyle = '#cbbd9f'; g.fillRect(0, 0, w, h); noise(g, w, h, 9000, 0.25, ['#8d7d63', '#efe5cf', '#6f6250']); }), 1.2), roughness: 1, name: 'gravel' });
    K.mat.lawn = std({ map: tex(canvas(512, 512, (g, w, h) => { g.fillStyle = '#2f4a22'; g.fillRect(0, 0, w, h); noise(g, w, h, 30000, 0.25, ['#476b2f', '#22381a', '#5b7d3a']); }), 3), roughness: 1, envMapIntensity: 0.1, name: 'lawn' });
    K.mat.hedge = std({ map: tex(canvas(256, 256, (g, w, h) => { g.fillStyle = '#1f3a1c'; g.fillRect(0, 0, w, h); noise(g, w, h, 12000, 0.5, ['#2e5428', '#132810', '#3d6a31']); }), 1), roughness: 1, envMapIntensity: 0.1, name: 'hedge' });
    // walnut, velvet, carpets
    K.mat.walnut = std({ map: tex(canvas(256, 512, (g, w, h) => { g.fillStyle = '#4a2a17'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(20,8,2,.35)'; for (let i = 0; i < 70; i++) { g.lineWidth = rand(0.5, 2); g.beginPath(); const x = rand(0, w); g.moveTo(x, 0); g.bezierCurveTo(x + rand(-12, 12), h / 3, x + rand(-12, 12), 2 * h / 3, x + rand(-6, 6), h); g.stroke(); } }), 1.2),
        roughness: 0.4, envMapIntensity: 0.45, name: 'walnut' });
    const velvetC = canvas(256, 256, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); noise(g, w, h, 6000, 0.08, ['#000']); });
    K.velvet = color => std({ color, map: tex(velvetC, 0.6), roughness: 0.95, envMapIntensity: 0.15, name: 'velvet' });
    K.carpet = (field, border, accent) => std({ map: (() => { const t = tex(canvas(512, 512, (g, w, h) => {
        g.fillStyle = field; g.fillRect(0, 0, w, h); noise(g, w, h, 8000, 0.08, ['#000', '#fff']);
        g.strokeStyle = border; g.lineWidth = 26; g.strokeRect(13, 13, w - 26, h - 26); g.strokeStyle = accent; g.lineWidth = 4; g.strokeRect(34, 34, w - 68, h - 68);
        g.globalAlpha = 0.35; g.strokeStyle = accent; g.lineWidth = 3; for (let k = 0; k < 5; k++) { g.beginPath(); g.ellipse(w / 2, h / 2, 60 + k * 34, 40 + k * 26, 0, 0, TAU); g.stroke(); } g.globalAlpha = 1;
    }), 1); t.repeat.set(1, 1); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; })(), roughness: 1, envMapIntensity: 0.1, name: 'carpet' });
    K.mat.runnerRed = std({ map: (() => { const t = tex(canvas(128, 512, (g, w, h) => { g.fillStyle = '#8c1f2b'; g.fillRect(0, 0, w, h); noise(g, w, h, 3000, 0.1, ['#000', '#fff']);
        g.fillStyle = '#c9a24a'; g.fillRect(8, 0, 5, h); g.fillRect(w - 13, 0, 5, h); g.fillStyle = '#5c111a'; g.fillRect(16, 0, 4, h); g.fillRect(w - 20, 0, 4, h); }), 1); t.repeat.set(1, 1 / 2.4); return t; })(),
        roughness: 1, envMapIntensity: 0.1, name: 'carpet_runner' });
    // metals: gold and brass reflect a warm gradient (no lights needed to read as metal)
    const goldEnv = (() => { const c = canvas(256, 128, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#fff6dc'); gr.addColorStop(0.42, '#f2d08e'); gr.addColorStop(0.58, '#7d5622'); gr.addColorStop(1, '#2e1d09'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,248,226,.5)'; for (let i = 0; i < 7; i++) g.fillRect(i * 37 + 9, 0, 6, h); });
        const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; return t; })();
    K.envGold = goldEnv;
    K.mat.gold = std({ color: '#d9ab55', metalness: 1, roughness: 0.28, envMap: goldEnv, envMapIntensity: 1.15, name: 'gold' });
    K.mat.brass = std({ color: '#c08a3e', metalness: 1, roughness: 0.35, envMap: goldEnv, envMapIntensity: 1, name: 'brass' });
    K.mat.iron = std({ color: '#141414', metalness: 0.6, roughness: 0.5, name: 'iron' });
    K.mat.silver = std({ color: '#d7d7d7', metalness: 1, roughness: 0.2, envMap: goldEnv, envMapIntensity: 0.8, name: 'silver' });
    K.mat.blackLacquer = std({ color: '#060606', roughness: 0.12, metalness: 0.1, envMapIntensity: 1.2, name: 'lacquer' });
    K.mat.linen = std({ color: '#f6f1e7', roughness: 0.9, envMapIntensity: 0.2, name: 'linen', side: THREE.DoubleSide });
    K.mat.porcelain = std({ color: '#f7f4ee', roughness: 0.15, envMapIntensity: 0.7, name: 'porcelain' });
    K.mat.leaf = std({ color: '#2f5a26', roughness: 0.7, side: THREE.DoubleSide, name: 'leaf' });
    K.mat.trunk = std({ color: '#4a3524', roughness: 1, name: 'trunk' });
    K.mat.rose = std({ color: '#b3122d', roughness: 0.55, name: 'rose' }); K.mat.rosePink = std({ color: '#e58aa0', roughness: 0.55, name: 'rose_pink' }); K.mat.roseWhite = std({ color: '#f5ece6', roughness: 0.55, name: 'rose_white' });
    K.mat.blossom = std({ color: '#f2b7c9', roughness: 0.8, name: 'blossom' });
    // light-emitting surfaces: never tone-mapped down, so they read as light
    K.glow = (color, i = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(i), toneMapped: false, name: 'glow' });
    K.mat.flame = K.glow('#ffc46b', 2.2); K.mat.bulb = K.glow('#ffe7c2', 1.8); K.mat.shade = new THREE.MeshStandardMaterial({ color: '#f6e3c0', emissive: '#ffcf8a', emissiveIntensity: 0.9, roughness: 0.9, side: THREE.DoubleSide, name: 'lampshade' });
    K.mat.crystal = new THREE.MeshStandardMaterial({ color: '#fff6e8', emissive: '#ffe2b0', emissiveIntensity: 0.6, metalness: 0.2, roughness: 0.05, transparent: true, opacity: 0.85, name: 'crystal' });
    K.mat.glass = new THREE.MeshStandardMaterial({ color: '#d8ecf0', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.18, depthWrite: false, envMapIntensity: 1, name: 'glass', side: THREE.DoubleSide });
    // window glazing: the dusk outside, painted (a pane shows sky, a star or two; the moon only where asked)
    const sky = (moon) => canvas(256, 512, (g, w, h) => {
        const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1b2350'); gr.addColorStop(0.45, '#4b3f78'); gr.addColorStop(0.75, '#c46a74'); gr.addColorStop(1, '#f3a76a');
        g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; for (let i = 0; i < 60; i++) { g.globalAlpha = rand(0.2, 0.9); const r = rand(0.4, 1.3); g.fillRect(rand(0, w), rand(0, h * 0.45), r, r); } g.globalAlpha = 1;
        g.fillStyle = 'rgba(30,20,40,.85)'; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 16) g.lineTo(x, h * 0.86 - Math.sin(x * 0.05) * 18 - rand(0, 10)); g.lineTo(w, h); g.fill();
        if (moon) { const rg = g.createRadialGradient(w * 0.6, h * 0.22, 0, w * 0.6, h * 0.22, 60); rg.addColorStop(0, 'rgba(255,248,230,1)'); rg.addColorStop(0.28, 'rgba(255,246,225,1)'); rg.addColorStop(0.32, 'rgba(255,240,210,.35)'); rg.addColorStop(1, 'rgba(255,240,210,0)'); g.fillStyle = rg; g.fillRect(0, 0, w, h); }
    });
    const skyT = new THREE.CanvasTexture(sky(false)); skyT.colorSpace = THREE.SRGBColorSpace;
    const moonT = new THREE.CanvasTexture(sky(true)); moonT.colorSpace = THREE.SRGBColorSpace;
    K.mat.skyPane = new THREE.MeshBasicMaterial({ map: skyT, toneMapped: false, name: 'window_sky', color: new THREE.Color(0.9, 0.9, 0.95) });
    K.mat.moonPane = new THREE.MeshBasicMaterial({ map: moonT, toneMapped: false, name: 'window_moon', color: new THREE.Color(0.9, 0.9, 0.95) });
    // a lit window seen from outside: warm interior glow
    K.mat.warmPane = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffdbab').multiplyScalar(1.15), toneMapped: false, name: 'window_warm' });
    // star dome / star ceiling
    K.tex.stars = canvas(1024, 512, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0b1030'); gr.addColorStop(1, '#253368'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 9; i++) { const rg = g.createRadialGradient(rand(0, w), rand(0, h), 0, rand(0, w), rand(0, h), rand(60, 180)); rg.addColorStop(0, 'rgba(160,110,200,.18)'); rg.addColorStop(1, 'rgba(160,110,200,0)'); g.fillStyle = rg; g.fillRect(0, 0, w, h); }
        for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(255,${240 + rand(0, 15) | 0},${210 + rand(0, 45) | 0},${rand(0.3, 1)})`; const r = rand(0.5, 1.8); g.fillRect(rand(0, w), rand(0, h), r, r); } });
    K.mat.starDome = new THREE.MeshBasicMaterial({ map: (() => { const t = new THREE.CanvasTexture(K.tex.stars); t.colorSpace = THREE.SRGBColorSpace; return t; })(), side: THREE.BackSide, name: 'star_dome', toneMapped: false });
    return K;
}

// ------------------------------------------------------------------ geometry helpers
export function mesh(geo, mat, x = 0, y = 0, z = 0, parent) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (parent) parent.add(m); return m; }
export function box(w, h, d, mat, x, y, z, parent, ry = 0) { const m = mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z, parent); m.rotation.y = ry; return m; }
export function cyl(rt, rb, h, seg, mat, x, y, z, parent) { return mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z, parent); }
export function lathe(pts, seg, mat, parent) { const m = new THREE.Mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg), mat); if (parent) parent.add(m); return m; }

// floors and flat ceilings with UVs in metres (polygon in world XZ)
export function flat(poly, y, mat, down = false, parent) {
    const s = new THREE.Shape(poly.map(p => new THREE.Vector2(p[0], -p[1])));
    const g = new THREE.ShapeGeometry(s); g.rotateX(-Math.PI / 2);   // shape y -> -z, so world z = p[1]
    const P = g.attributes.position, uv = [];
    for (let i = 0; i < P.count; i++) uv.push(P.getX(i), -P.getZ(i));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (down) { g.rotateX(Math.PI); g.scale(1, -1, -1); const idx = g.index.array; for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 2]; idx[i + 2] = t; } g.computeVertexNormals(); }
    g.translate(0, y, 0);
    return mesh(g, mat, 0, 0, 0, parent);
}
export const rectPoly = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
export function ngon(c, a, n, pad = 0) { const v = [], R = (a + pad) / Math.cos(Math.PI / n); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n * TAU; v.push([c[0] + Math.cos(t) * R, c[1] + Math.sin(t) * R]); } return v; }

// ------------------------------------------------------------------ walls from plan segments
// Local frame of a segment: u along it (0..L), y up, w across it (w = 0 centre line, w > 0 outward, w < 0 into the room).
// Poly facets are mitred: u is scaled about the facet middle by (R + w) / R, so neighbouring facets meet exactly.
export function segFrame(s) {
    const L = Math.hypot(s.x1 - s.x0, s.z1 - s.z0), tx = (s.x1 - s.x0) / L, tz = (s.z1 - s.z0) / L, ox = -s.nx, oz = -s.nz;
    const at = (u, y, w, out = new THREE.Vector3()) => {
        let uu = u; if (s.miter) uu = (u - L / 2) * (s.miter.R + w) / s.miter.R + L / 2;
        return out.set(s.x0 + tx * uu + ox * w, y, s.z0 + tz * uu + oz * w);
    };
    return { L, tx, tz, ox, oz, at, yaw: Math.atan2(tx, tz) };
}
// reverse every triangle (after a mirroring vertex map, so faces keep pointing out of the solid)
export function flipWinding(geo) {
    if (geo.index) { const I = geo.index.array; for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } geo.index.needsUpdate = true; }
    else for (const A of Object.values(geo.attributes)) { for (let i = 0; i < A.count; i += 3) for (let c = 0; c < A.itemSize; c++) { const t = A.getComponent(i + 1, c); A.setComponent(i + 1, c, A.getComponent(i + 2, c)); A.setComponent(i + 2, c, t); } A.needsUpdate = true; }
    return geo;
}
// map a geometry authored in segment-local (x = u, y, z = w) onto the segment, vertex by vertex (keeps mitres exact)
export function onSeg(geo, s) {
    const F = segFrame(s), P = geo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) { F.at(P.getX(i), P.getY(i), P.getZ(i), v); P.setXYZ(i, v.x, v.y, v.z); }
    // (u, y, w) -> world is a mirror when tangent . (up x outward) < 0: flip every triangle or the solid turns inside-out
    if (F.tx * F.oz - F.tz * F.ox < 0) flipWinding(geo);
    P.needsUpdate = true; geo.computeVertexNormals(); return geo;
}
// opening outline (in u,y): rectangle with a semicircular head when tall enough
export function openingPath(o, inset = 0, target) {
    const hw = o.w / 2 - inset, x0 = o.u - hw, x1 = o.u + hw, y0 = o.sill + (o.sill > 0 ? inset : 0), spring = o.sill + o.h - o.w / 2;
    const p = target || new THREE.Path();
    p.moveTo(x0, y0); p.lineTo(x1, y0); p.lineTo(x1, spring);
    p.absarc(o.u, spring, hw, 0, Math.PI, false); p.lineTo(x0, y0);
    return p;
}
// the solid wall with its openings cut, extruded T deep. Triangles are split into inner face, outer face and reveals.
export function wallGeometry(s, inset = 0) {
    const F = segFrame(s), sh = new THREE.Shape();
    sh.moveTo(0, 0); sh.lineTo(F.L, 0); sh.lineTo(F.L, s.h); sh.lineTo(0, s.h); sh.lineTo(0, 0);
    // a door reaches the floor: notch the outline instead of a hole touching the edge
    for (const o of s.openings) if (o.sill > 0) sh.holes.push(openingPath(o, inset));
    let shape = sh;
    const doors = s.openings.filter(o => o.sill === 0);
    if (doors.length) {
        shape = new THREE.Shape(); shape.moveTo(0, 0);
        for (const o of doors) { const hw = o.w / 2, spring = o.h - o.w / 2; shape.lineTo(o.u - hw, 0); shape.lineTo(o.u - hw, spring); shape.absarc(o.u, spring, hw, Math.PI, 0, true); shape.lineTo(o.u + hw, 0); }
        shape.lineTo(F.L, 0); shape.lineTo(F.L, s.h); shape.lineTo(0, s.h); shape.lineTo(0, 0);
        shape.holes = sh.holes;
    }
    const g = new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false, curveSegments: 18 });
    g.translate(0, 0, -T / 2);   // centre line at w = 0
    // UVs in metres for every face: caps use (u, y); reveals use (along-the-edge, depth)
    const P = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < P.count; i++) uv.setXY(i, P.getX(i) + P.getZ(i), P.getY(i) + P.getZ(i));
    onSeg(g, s);
    return splitFaces(g, s);
}
// sort triangles into [inner, outer, reveal] groups by their normal against the wall's inward normal
function splitFaces(g, s) {
    const ng = g.index ? g.toNonIndexed() : g; const P = ng.attributes.position, N = ng.attributes.normal, UV = ng.attributes.uv;
    const buckets = [[], [], []], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < P.count; i += 3) {
        a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1); c.fromBufferAttribute(P, i + 2);
        n.subVectors(c, b).cross(a.clone().sub(b)).normalize();
        const d = n.x * s.nx + n.z * s.nz, k = d > 0.85 ? 0 : d < -0.85 ? 1 : 2;
        buckets[k].push(i);
    }
    const out = new THREE.BufferGeometry(), pos = [], nor = [], uvs = [];
    let start = 0;
    buckets.forEach((list, k) => {
        for (const i of list) for (let j = 0; j < 3; j++) { pos.push(P.getX(i + j), P.getY(i + j), P.getZ(i + j)); nor.push(N.getX(i + j), N.getY(i + j), N.getZ(i + j)); uvs.push(UV.getX(i + j), UV.getY(i + j)); }
        out.addGroup(start, list.length * 3, k); start += list.length * 3;
    });
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    return out;
}
// where along a segment the wall is solid at height y (between openings that cut through that height)
export function solidRuns(s, y, pad = 0) {
    const F = segFrame(s), cuts = s.openings.filter(o => y >= o.sill - 0.001 && y <= o.sill + o.h).map(o => [o.u - o.w / 2 - pad, o.u + o.w / 2 + pad]).sort((a, b) => a[0] - b[0]);
    const runs = []; let u = 0;
    for (const [a, b] of cuts) { if (a > u + 0.02) runs.push([u, a]); u = Math.max(u, b); }
    if (F.L > u + 0.02) runs.push([u, F.L]); return runs;
}
// a moulding profile (list of [depth, y] pairs, depth measured into the room from the inner face) run along a wall
export function profileRun(s, u0, u1, prof, side = -1) {
    // build as a box-ish prism from the profile polygon extruded along u, then mitre onto the segment
    const sh = new THREE.Shape(prof.map(([d, y]) => new THREE.Vector2(d, y)));
    const g = new THREE.ExtrudeGeometry(sh, { depth: u1 - u0, bevelEnabled: false, curveSegments: 4 });
    // ExtrudeGeometry: shape x = depth, y = y, z = along. Rebuild as (u, y, w)
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { const d = P.getX(i), y = P.getY(i), z = P.getZ(i); P.setXYZ(i, u0 + z, y, side * (T / 2 + d)); }
    const uv = g.attributes.uv; for (let i = 0; i < P.count; i++) uv.setXY(i, P.getX(i), P.getY(i) - P.getZ(i));
    if (side > 0) flipWinding(g);   // the axis swap above mirrors when the profile faces outward
    return onSeg(g, s);
}
// standard profiles (depth into room, height): skirting, dado rail, cornice, crown
export const PROFILES = {
    skirting: [[0, 0], [0.035, 0], [0.035, 0.16], [0.02, 0.2], [0, 0.2]],
    dado: [[0, 1.0], [0.025, 1.0], [0.04, 1.03], [0.025, 1.06], [0, 1.06]],
    cornice: h => [[0, h - 0.7], [0.06, h - 0.7], [0.06, h - 0.55], [0.12, h - 0.5], [0.12, h - 0.42], [0.26, h - 0.3], [0.32, h - 0.12], [0.32, h], [0, h]],
    frieze: h => [[0, h - 1.1], [0.015, h - 1.1], [0.015, h - 0.72], [0, h - 0.72]],
};
// a moulded surround hugging an opening on one face: an arch-shaped ring, `width` wide, `proud` off the wall
export function surround(s, o, width, proud, side = -1) {
    const outer = new THREE.Shape(); openingPath({ ...o, w: o.w + width * 2, h: o.h + width, sill: Math.max(0, o.sill - (o.sill > 0 ? width : 0)) }, 0, outer);
    outer.holes.push(openingPath(o, 0));
    const g = new THREE.ExtrudeGeometry(outer, { depth: proud, bevelEnabled: false, curveSegments: 18 });
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) P.setZ(i, side * (T / 2 + P.getZ(i)));
    if (side < 0) flipWinding(g);   // negating depth mirrors
    return onSeg(g, s);
}

// ------------------------------------------------------------------ batching: one draw per material per room
export function batch(group) {
    group.updateMatrixWorld(true);
    const byMat = new Map(), drop = [];
    group.traverse(o => {
        if (!o.isMesh || o.isInstancedMesh || o.userData.dynamic || o.userData.keep) return;
        const mats = [].concat(o.material);
        let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        g.applyMatrix4(o.matrixWorld);
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        if (!g.attributes.normal) g.computeVertexNormals();
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        g.morphAttributes = {};
        const parts = g.groups.length && Array.isArray(o.material) ? g.groups.map(gr => [gr, mats[gr.materialIndex]]) : [[null, mats[0]]];
        for (const [gr, m] of parts) {
            let piece = g;
            if (gr) {   // copy this group's triangles out
                piece = new THREE.BufferGeometry();
                for (const k of ['position', 'normal', 'uv']) { const A = g.attributes[k]; piece.setAttribute(k, new THREE.BufferAttribute(A.array.slice(gr.start * A.itemSize, (gr.start + gr.count) * A.itemSize), A.itemSize)); }
            } else piece.clearGroups();
            if (!piece.attributes.position.count) continue;
            (byMat.get(m) || byMat.set(m, []).get(m)).push(piece);
        }
        drop.push(o);
    });
    for (const o of drop) o.removeFromParent();
    const parent = new THREE.Group(); parent.name = 'static';
    for (const [m, list] of byMat) { const merged = mergeGeometries(list, false); if (!merged) continue; const me = new THREE.Mesh(merged, m); me.name = m.name || 'static'; me.matrixAutoUpdate = false; parent.add(me); }
    // the world matrices were baked in: the batch sits at the group origin
    parent.applyMatrix4(group.matrixWorld.clone().invert()); group.add(parent);
    return parent;
}

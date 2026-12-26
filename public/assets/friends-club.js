/*
 * The friends' club: a round hall of cream stone and gold beside the palace, its floor of light, its music and its twelve games.
 * Only the friends' room (?room=) asks for this file, so a gift for two never carries it. templates/3d.html hands over what it
 * needs of the palace in `K` and calls the few functions returned at the end. The rules live in lib/club-games.ts: the room says
 * who is out and who has how much, this file only shows it. The numbers of the floor and the song have to be the same as there.
 */
window.LamourClub = K => {
'use strict';
const { THREE, scene, MAT, TAU, Party, PartyGame, Audio, GlowField, clamp, lerp, smooth, damp, dampA, wrapA, Cam, Input, dyn, renderer, mgSnd, setExpr } = K;
const AT = { x: 27, z: 20, a: Math.atan2(-1, .72), R: 10.5, F: .52 }, RINGS = [[0, .575, 1], [.575, 1.425, 8], [1.425, 2.425, 14], [2.425, 3.475, 20], [3.475, 4.7, 26]], TURN = .2, BPM = 116, SIX = 60000 / BPM / 4;
const sinA = Math.sin(AT.a), cosA = Math.cos(AT.a), LOW = K.QUALITY === 'low', V3 = THREE.Vector3;
const COLS = [0xef4561, 0x3f8dff, 0x33c26b, 0xffb62e, 0xa960f2], css = c => '#' + c.toString(16).padStart(6, '0'), seat = n => COLS[(n - 1) % 5];
const NAMED = [['Улаан', 0xf03a4c], ['Шар', 0xffd02e], ['Ногоон', 0x2fc463], ['Цэнхэр', 0x3a93ff], ['Ягаан', 0xf56bc4]];
const inn = (x, z) => { const dx = x - AT.x, dz = z - AT.z; return [dx * cosA - dz * sinA, dx * sinA + dz * cosA]; };
const out = (x, z) => [AT.x + x * cosA + z * sinA, AT.z - x * sinA + z * cosA];
const el = (...a) => Party.el(...a), now = () => performance.now(), say = (t, ms) => Party.tell(t, ms), nm = n => PartyGame.name(n);
const all = () => Party.everyone(), body = n => all().find(o => o.n === n)?.A;

/* =====================================================================
   the building. It is put together from many small shapes and then baked: one mesh for each kind of matter
   ===================================================================== */
const shade = {};
function paint(rough, metal, glow) { // colour lies on the shapes, and what glows glows in its own colour
    const key = [rough, metal, glow].join(); if (shade[key]) return shade[key];
    const m = shade[key] = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal, emissive: 0xffffff, emissiveIntensity: glow, side: THREE.DoubleSide });
    m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor;'); };
    m.customProgramCacheKey = () => 'lamour-club'; return m;
}
const light = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide });
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = LOW ? 1 : 4; return t; };
const soft = canvas(128, 128, g => { const d = g.createRadialGradient(64, 64, 0, 64, 64, 64); d.addColorStop(0, '#fff'); d.addColorStop(.25, 'rgba(255,255,255,.42)'); d.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = d; g.fillRect(0, 0, 128, 128); });
const shine = new THREE.MeshBasicMaterial({ map: soft, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
const fade = (w, h, ...stops) => canvas(8, 128, (g, a, b) => { const d = g.createLinearGradient(0, 0, 0, b); stops.forEach(([at, c]) => d.addColorStop(at, c)); g.fillStyle = d; g.fillRect(0, 0, a, b); });
const paned = map => new THREE.MeshBasicMaterial({ toneMapped: false, map });
const [CREAM, GOLD, WINE, MARBLE, WALL, DARK, STONE, SNOW] = [[0xf0e2cf, .5, 0, .14], [0xe0ad50, .27, .82, .32], [0x8a1a38, .82, 0, .3], [0xf5eadf, .18, .1, .16], [0xb98f86, .8, 0, .16], [0x2c1826, .2, .3, .12], [0xe9dccb, .72, 0, .1], [0xf4f7ff, .9, 0, .2]].map(([c, r, m, g]) => ({ c, m: paint(r, m, g) }));
const lit = c => ({ c, m: light }), dyed = (c, r = .6, g = .3) => ({ c, m: paint(r, 0, g) });
/** many shapes in, a few meshes out */
class Pile {
    constructor() { this.root = new THREE.Group(); this.glows = []; }
    add(g, k, x = 0, y = 0, z = 0, p = this.root, turn) { const o = new THREE.Mesh(g, light); o.userData.k = k; o.position.set(x, y, z); if (turn) o.rotation.set(...turn); p.add(o); return o; }
    group(x, y, z, ry = 0, p = this.root) { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; p.add(g); return g; }
    glow(c, s, x, y, z, o = .6, p = this.root) { this.glows.push({ c, s, o, p, v: new V3(x, y, z) }); }
    pool(c, w, x, y, z, o, p = this.root) { return this.add(new THREE.PlaneGeometry(w, w), { c: new THREE.Color(c).multiplyScalar(o), m: shine }, x, y, z, p, [-Math.PI / 2, 0, 0]); }
    bake(into) {
        this.root.updateMatrixWorld(true); const kinds = new Map(), col = new THREE.Color(), v = new V3(), n3 = new THREE.Matrix3();
        this.root.traverse(o => { if (o.isMesh) { const m = o.userData.k.m; if (!kinds.has(m)) kinds.set(m, []); kinds.get(m).push(o); } });
        for (const [m, list] of kinds) {
            let vc = 0, ic = 0; for (const { geometry: g } of list) { vc += g.attributes.position.count; ic += g.index ? g.index.count : g.attributes.position.count; }
            const pos = new Float32Array(vc * 3), nor = new Float32Array(vc * 3), uv = new Float32Array(vc * 2), tint = m.vertexColors ? new Float32Array(vc * 3) : null, idx = vc > 65535 ? new Uint32Array(ic) : new Uint16Array(ic); let a = 0, b = 0;
            for (const o of list) {
                const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, own = g.attributes.color; n3.getNormalMatrix(o.matrixWorld); col.set(o.userData.k.c ?? 0xffffff);
                for (let i = 0; i < P.count; i++) {
                    v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).toArray(pos, (a + i) * 3); v.fromBufferAttribute(N, i).applyNormalMatrix(n3).toArray(nor, (a + i) * 3); if (U) { uv[(a + i) * 2] = U.getX(i); uv[(a + i) * 2 + 1] = U.getY(i); }
                    if (tint) { tint[(a + i) * 3] = own ? own.getX(i) : col.r; tint[(a + i) * 3 + 1] = own ? own.getY(i) : col.g; tint[(a + i) * 3 + 2] = own ? own.getZ(i) : col.b; }
                }
                if (g.index) for (let i = 0; i < g.index.count; i++) idx[b++] = g.index.getX(i) + a; else for (let i = 0; i < P.count; i++) idx[b++] = i + a;
                a += P.count; g.dispose();
            }
            const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); G.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); if (tint) G.setAttribute('color', new THREE.BufferAttribute(tint, 3)); G.setIndex(new THREE.BufferAttribute(idx, 1)); G.computeBoundingSphere();
            const mesh = new THREE.Mesh(G, m); mesh.matrixAutoUpdate = false; if (m === shine) mesh.renderOrder = 2; into.add(mesh);
        }
        if (this.glows.length) {
            const f = new GlowField(this.glows.length); for (const { c, s, o, p, v: q } of this.glows) { p.localToWorld(q); f.setColor(f.add(q.x, q.y, q.z, s, c, .3), c, o); } into.add(f.points); return f;
        }
    }
}
const ring = (R, r, a = 8, b = 64) => new THREE.TorusGeometry(R, r, a, LOW ? Math.ceil(b * .6) : b), can = (a, b, h, n, open) => new THREE.CylinderGeometry(a, b, h, n, 1, open), box = (...a) => new THREE.BoxGeometry(...a), FLAT = [Math.PI / 2, 0, 0];
const round = (ang, r) => [Math.sin(ang) * r, Math.cos(ang) * r];
const arch = (w, h) => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h - w / 2); s.absarc(0, h - w / 2, w / 2, 0, Math.PI); s.lineTo(-w / 2, 0); return s; };
const pane = (w, h) => { const g = new THREE.ShapeGeometry(arch(w, h), 14), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / w + .5, p.getY(i) / h); return g; };
const rim = (w, h, t, d) => { const s = arch(w + t * 2, h + t); s.holes.push(arch(w, h)); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: LOW ? 8 : 14 }); };
const N = 16, H = 6.5, DY = H + .7, DR = 8.3, SQ = .56, MANY = LOW ? 48 : 96;
/** the crown of the building, of the winner and of the game «take the crown» */
function crownOn(P, s, x, y, z, p) {
    const g = P.group(x, y, z, 0, p); g.scale.setScalar(s); P.add(can(1.12, 1, .5, 32, true), GOLD, 0, .25, 0, g); P.add(ring(1.02, .08, 6, 32), GOLD, 0, 0, 0, g, FLAT);
    for (let i = 0; i < 8; i++) { const [u, v] = round(i / 8 * TAU, 1.14); P.add(new THREE.ConeGeometry(.3, 1, 4), GOLD, u, .9, v, g, [0, i / 8 * TAU, 0]); P.add(new THREE.SphereGeometry(.12, 8, 6), lit(i % 2 ? 0xff5fae : 0xffe9b0), u * 1.02, 1.45, v * 1.02, g); P.add(new THREE.SphereGeometry(.09, 8, 6), lit(i % 2 ? 0x7fb4ff : 0xff5fae), u, .25, v, g); }
}
const root = new THREE.Group(), shell = new THREE.Group(), hall = new THREE.Group(); root.position.set(AT.x, 0, AT.z); root.add(shell, hall); hall.visible = false; hall.rotation.y = AT.a; hall.position.y = AT.F;
let shellGlow, hallGlow, built = false;

/** What stood on this ground before: small trees, a bush and a gift box. Only this page loses them, and only in a room of friends. */
function clearing() {
    const gone = (x, y, z) => { const [u, v] = inn(x, z); return y > .13 && y < 14 && (Math.hypot(u, v) < 12.3 || (Math.abs(u) < 2.6 && v > 9 && v < 26 && y < 3)); }, stands = (x, z) => { const [u, v] = inn(x, z); return Math.hypot(u, v) < 15.5 || (Math.abs(u) < 3.4 && v > 9 && v < 25); };
    for (let i = K.obstacles.length - 1; i >= 0; i--) if (stands(K.obstacles[i].x, K.obstacles[i].z) && K.obstacles[i].z > 9 && K.obstacles[i].x > 9.3) K.obstacles.splice(i, 1);
    scene.updateMatrixWorld(true); const used = new Map(), box = new THREE.Box3(), v = new V3(), w = new THREE.Matrix4(), m = new THREE.Matrix4(), away = [], folk = new Set(); for (const A of [K.him, K.her, ...[...Party.people.values()].map(o => o.A), ...Object.values(Party.spare).flat()]) for (const o of [A?.root, A?.bodyMesh, A?.head, ...(A?.extra || [])]) o?.traverse(c => folk.add(c)); // friends may be dancing here already
    scene.traverse(o => { if (o.isMesh) used.set(o.geometry, (used.get(o.geometry) || 0) + 1); });
    scene.traverse(o => {
        if (!o.isMesh || o.isSkinnedMesh || folk.has(o) || !o.geometry.attributes.position) return;
        if (o.isInstancedMesh) { let ch = false; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); v.setFromMatrixPosition(m).applyMatrix4(o.matrixWorld); if ((v.x > 9.3 && v.z > 9 && stands(v.x, v.z)) || (v.x > 33 && v.x < 66 && v.z > -1 && v.z < 38) || (v.x > 9 && v.x < 24 && v.z > 27.5 && v.z < 40 && v.y > .3)) { m.makeScale(0, 0, 0); o.setMatrixAt(i, m); ch = true; } } if (ch) o.instanceMatrix.needsUpdate = true; return; }
        let g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); box.copy(g.boundingBox).applyMatrix4(o.matrixWorld); if (box.max.x < 9 || box.min.x > 40 || box.max.z < 8 || box.min.z > 36 || box.max.y < .13 || g.attributes.position.count < 4) return;
        const size = box.getSize(v).length(), [cu, cv] = (box.getCenter(v), inn(v.x, v.z)); if (size < 5 && v.x > 7 && v.z > 9 && (Math.hypot(cu, cv) < 12.5 || (Math.abs(cu) < 3 && cv > 9 && cv < 25))) { away.push(o); return; }
        let q = g.attributes.position; const hit = []; for (let i = 0; i < q.count; i++) { v.fromBufferAttribute(q, i).applyMatrix4(o.matrixWorld); if (gone(v.x, v.y, v.z) && v.x > 9.3 && v.z > 7) hit.push(i); } if (!hit.length) return;
        if (used.get(g) > 1) { g = o.geometry = g.clone(); q = g.attributes.position; } w.copy(o.matrixWorld).invert(); v.set(AT.x, -6, AT.z).applyMatrix4(w); for (const i of hit) q.setXYZ(i, v.x, v.y, v.z); q.needsUpdate = true;
    });
    for (const o of away) o.removeFromParent();
}
function outside() {
    const P = new Pile(), R = AT.R, warm = { m: paned(fade(8, 128, [0, '#c9743c'], [.45, '#f0ad62'], [.85, '#ffdd9e'], [1, '#ffc9a0'])) }, blush = { m: paned(fade(8, 128, [0, '#a8586a'], [.5, '#e5968e'], [1, '#ffcfa8'])) };
    P.add(can(R + 1.5, R + 1.7, .22, MANY), STONE, 0, .11); P.add(can(R + .9, R + 1, .24, MANY), STONE, 0, .3); P.add(can(R, R, H, MANY, true), STONE, 0, H / 2 + .3);
    for (let i = 1; i < N; i++) {
        const b = AT.a + i / N * TAU, [x, z] = round(b, R + .04), g = P.group(x, .42, z, b), rosy = i % 4 === 2;
        P.add(pane(2.7, 5.5), rosy ? blush : warm, 0, 0, .1, g); P.add(rim(2.7, 5.5, .1, .24), GOLD, 0, 0, .08, g); P.add(rim(2.94, 5.62, .3, .5), STONE, 0, 0, 0, g);
        for (const d of [-.45, .45]) P.add(box(.035, 5, .05), GOLD, d, 2.5, .14, g); P.add(box(2.7, .035, .05), GOLD, 0, 4.12, .14, g);
        if (i % 2 && !LOW) for (const s of [-1, 1]) for (let k = 0; k < 4; k++) P.add(can(.09, .13, 4.4, 6), WINE, s * (1.27 - k * .12), 2.2, .115, g);
        const [gx, gz] = round(b, R + 2.4); P.pool(rosy ? 0xff9a8c : 0xffb765, 5.6, gx, .06, gz, .4); const [u, v] = round(b, R + .9); P.glow(0xffb870, 4.6, u, 3, v, .14);
    }
    P.add(can(R + 1.05, R + .75, .34, MANY), STONE, 0, H + .42); P.add(ring(R + 1.06, .06, 6, 110), GOLD, 0, H + .3, 0, P.root, FLAT); P.add(can(R + 1, R + 1.08, .16, MANY), SNOW, 0, H + .66);
    for (let i = 0; i < 48; i++) { const [x, z] = round(i / 48 * TAU, R + .98); P.glow(0xffcf8a, .6, x, H + .2, z, .85); }
    { const g = new THREE.SphereGeometry(DR, LOW ? 32 : 56, LOW ? 14 : 24, 0, TAU, 0, Math.PI / 2), c = new THREE.Color(), [lo, mid, hi] = [0xffb377, 0xb8687a, 0x2b2b66].map(q => new THREE.Color(q)), col = []; for (let i = 0; i < g.attributes.position.count; i++) { const y = g.attributes.position.getY(i) / DR; y < .45 ? c.copy(lo).lerp(mid, y / .45) : c.copy(mid).lerp(hi, (y - .45) / .55); col.push(c.r * .8, c.g * .8, c.b * .8); } g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); P.add(g, lit(0), 0, DY).scale.y = SQ; }
    const ribs = P.group(0, DY, 0); ribs.scale.y = SQ; for (let i = 0; i < 24; i++) P.add(new THREE.TorusGeometry(DR + .02, .05, 6, LOW ? 12 : 24, Math.PI / 2), GOLD, 0, 0, 0, ribs, [0, i / 24 * TAU, 0]); for (const e of [.02, .5, .95]) P.add(ring(Math.cos(e) * DR + .02, e < .1 ? .14 : .05, 6, 80), GOLD, 0, Math.sin(e) * DR, 0, ribs, FLAT);
    const top = DY + DR * SQ; P.add(can(1.2, 1.7, .32, 32), GOLD, 0, top + .02); crownOn(P, 1.15, 0, top + .25, 0); P.glow(0xffd58a, 6, 0, top + 1.1, 0, .4);
    const [dx, dz] = round(AT.a, R - .5), D = P.group(dx, 0, dz, AT.a); // the way in: arch within arch, each a step further out
    for (let i = 0; i < 4; i++) { const w = 3.1 + i * .62, h = 4.75 + i * .5; P.add(rim(w, h, .5, .62), STONE, 0, .42, .5 + i * .6, D); P.add(rim(w - .03, h - .015, .07, .1), GOLD, 0, .42, 1.1 + i * .6, D); }
    P.add(pane(3.2, 4.8), blush, 0, .42, .56, D); for (const s of [-1, 0, 1]) P.add(box(s ? .04 : .07, s ? 4 : 4.7, .07), GOLD, s * .8, .42 + (s ? 2 : 2.35), .62, D); for (const s of [-.2, .2]) P.add(can(.03, .03, 1.1, 8), GOLD, s, 2.1, .72, D); P.glow(0xffb08a, 5, 0, 2.6, 1.6, .36, D);
    P.add(new THREE.CylinderGeometry(2.6, 2.6, .12, 40, 1, false, -Math.PI / 2, Math.PI), STONE, 0, .06, 3.2, D); P.add(box(6.4, .2, 1.2), STONE, 0, .3, 2.7, D); P.add(box(6, .12, 1.4), STONE, 0, .14, 3.4, D);
    { const pl = (w, h, r) => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h - r); s.absarc(w / 2 - r, h - r, r, 0, Math.PI / 2); s.lineTo(-w / 2 + r, h); s.absarc(-w / 2 + r, h - r, r, Math.PI / 2, Math.PI); return s; }; P.add(new THREE.ExtrudeGeometry(pl(5.7, 2.3, 1), { depth: .2, bevelEnabled: false, curveSegments: 14 }), GOLD, 0, 6.92, 2.7, D); P.add(new THREE.ShapeGeometry(pl(5.5, 2.12, .93), 14), dyed(0x5c0f28, .6, .5), 0, 7.01, 2.93, D); }
    const L = 13; P.add(new THREE.PlaneGeometry(2.7, L), dyed(0x861a2c, .95, .3), 0, .07, 3.9 + L / 2, D, [-Math.PI / 2, 0, 0]); for (const s of [-1.38, 1.38]) P.add(box(.07, .03, L), GOLD, s, .07, 3.9 + L / 2, D);
    for (let i = 0; i < 5; i++) for (const s of [-2, 2]) { const z = 5 + i * 2.7; P.add(can(.03, .05, 1.35, 8), GOLD, s, .7, z, D); P.add(can(.17, .2, .07, 14), GOLD, s, .06, z, D); P.add(new THREE.SphereGeometry(.15, 12, 8), lit(0xffdca6), s, 1.48, z, D); P.glow(0xffc070, 2, s, 1.48, z, .5, D); P.pool(0xffb765, 3.4, s, .08, z, .42, D); }
    for (const s of [-3.7, 3.7]) { P.add(can(.42, .32, .7, 20), GOLD, s, .75, 3, D); for (let k = 0; k < 26; k++) { const a = k * 2.4, r = .5 * Math.sqrt(k / 26); P.add(new THREE.SphereGeometry(.15, 8, 6), dyed(k % 3 ? 0xe9a92c : 0xfff0cf, .6, .35), s + Math.cos(a) * r, 1.42 - r * r * .9, 3 + Math.sin(a) * r, D); } }
    for (const [b, d, k] of [[1.1, 16, 1.25], [1.75, 18.5, 1.6], [2.3, 15.4, 1.05], [2.9, 18, 1.5], [3.6, 16.4, 1.2], [.55, 18.8, 1.45], [-.5, 17.2, 1.3]]) { // their sides are from the door
        const [x, z] = round(AT.a + b, d), g = P.group(x, 0, z, b * 7); g.scale.setScalar(k); P.add(can(.13, .19, .8, 7), { c: 0x4a2f26, m: paint(.9, 0, .1) }, 0, .4, 0, g);
        for (let i = 0; i < 5; i++) { const r = 1.35 - i * .24, y = .95 + i * .72, t = [0, i * .5, 0]; P.add(new THREE.ConeGeometry(r, 1.25, 11), { c: 0x2c6a50, m: paint(.85, 0, .2) }, 0, y + .3, 0, g, t); P.add(new THREE.ConeGeometry(r * .66, .8, 11), SNOW, 0, y + .57, 0, g, t); for (let j = 0; j < 5; j++) { const [u, v] = round(j * 1.257 + i, r * .8); P.glow([0xffd27a, 0xff9a7a, 0xfff0cf][(i + j) % 3], .34 * k, u, y - .08, v, .95, g); } }
        P.glow(0xffe2a0, 1.1 * k, 0, 5, 0, .8, g);
    }
    shellGlow = P.bake(shell);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 2.06), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, depthWrite: false, map: canvas(1024, 384, (g, w) => {
        g.textAlign = 'center'; g.textBaseline = 'middle'; const T = (t, f, y, b) => { g.font = f; g.shadowColor = '#ff9a4a'; for (const s of [40, 18]) { g.shadowBlur = s * b; g.fillStyle = '#ffdc9c'; g.fillText(t, w / 2, y); } g.shadowBlur = 0; g.fillStyle = '#fff3d6'; g.fillText(t, w / 2, y); };
        T('Найзуудын', 'italic 700 176px "Cormorant Garamond", Georgia, serif', 138, 1); if ('letterSpacing' in g) g.letterSpacing = '40px'; T('КЛУБ', '600 84px "Golos Text", sans-serif', 296, .7);
    }) })); const [sx, sz] = round(AT.a, R - .5 + 3); sign.position.set(sx, 8.02, sz); sign.rotation.y = AT.a; shell.add(sign);
    for (const [d, y] of [[8, 4.5], [14, 4]]) { const [x, z] = round(AT.a, R + d - 4); dyn.lightPool.add(AT.x + x, y, AT.z + z, 0xffc690, 2.6, 18, 1.5); }
    root.traverse(o => { if (o.isMesh) o.updateMatrix(); }); shell.updateMatrixWorld(true);
}

/* ---------- inside ---------- */
let board, lamps = [], beams = [], ball, stools, podium, dj, crownBig, crownTop, giftBox, starMark;
function inside() {
    if (built) return; built = true; const P = new Pile(), R = AT.R, warm = { m: paned(fade(8, 128, [0, '#c9743c'], [.45, '#f0ad62'], [.85, '#ffdd9e'], [1, '#ffc9a0'])) };
    P.add(can(R, R, .1, MANY), { c: 0x4a2a3c, m: paint(.2, .25, .1) }, 0, -.05); for (const r of [9.4, 6.1]) P.add(ring(r, .035, 5, 110), GOLD, 0, .01, 0, P.root, FLAT);
    P.add(can(R - .1, R - .1, H, MANY, true), WALL, 0, H / 2);
    const night = { m: paned(canvas(256, 512, (g, w, h) => {
        const d = g.createLinearGradient(0, 0, 0, h); [[0, '#141a48'], [.6, '#3d2f6c'], [.8, '#8a4f7c'], [.84, '#aebbe0'], [1, '#8896c8']].forEach(q => d.addColorStop(...q)); g.fillStyle = d; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 9; i++) { const x = i * 31 + 8, y = h * .84, s = 26 + (i * 37 % 30); g.fillStyle = '#232a56'; g.beginPath(); g.moveTo(x, y - s * 2.3); g.lineTo(x + s * .55, y); g.lineTo(x - s * .55, y); g.fill(); } g.fillStyle = '#fff'; for (let i = 0; i < 90; i++) { g.globalAlpha = .3 + (i % 5) * .13; g.beginPath(); g.arc(i * 97 % w, i * 151 % h, 1 + i % 3 * .7, 0, 7); g.fill(); }
    })) };
    for (let i = 1; i < N; i++) {
        if (i === 8) continue; const b = i / N * TAU, [x, z] = round(b, R - .14), g = P.group(x, 0, z, b + Math.PI), atBar = i >= 3 && i <= 5;
        P.add(pane(2.5, 5.3), atBar ? warm : night, 0, .05, .06, g); P.add(rim(2.5, 5.3, .1, .2), GOLD, 0, .05, .04, g); P.add(rim(2.72, 5.42, .05, .06), lit(0xffd293), 0, .05, .1, g); P.glow(i % 2 ? 0xff8f7e : 0xffb870, 4.6, 0, 4.4, .5, .15, g); if (atBar) continue;
        for (const d of [-.42, .42]) P.add(box(.03, 4.9, .04), GOLD, d, 2.5, .1, g);
        for (const s of [-1, 1]) { for (let k = 0; k < (LOW ? 3 : 6); k++) P.add(can(.1, .15 - k * .008, 4.7, LOW ? 6 : 9), WINE, s * (1.52 - k * (LOW ? .22 : .13)), 2.4, .24 + (k % 2) * .05, g); P.add(ring(.37, .04, 6, 18), GOLD, s * 1.2, 1.7, .27, g, FLAT); }
    }
    { const g = P.group(...(([x, z]) => [x, 0, z])(round(0, R - .14)), Math.PI); P.add(pane(3, 4.6), { m: paned(fade(8, 128, [0, '#5b3a63'], [.6, '#c9837e'], [1, '#ffd9ae'])) }, 0, .02, .06, g); P.add(rim(3, 4.6, .16, .3), GOLD, 0, .02, .04, g); P.add(rim(3.34, 4.76, .05, .06), lit(0xffd293), 0, .02, .12, g); P.add(box(.05, 4.4, .06), GOLD, 0, 2.2, .1, g); for (const s of [-.2, .2]) P.add(can(.03, .03, 1, 8), GOLD, s, 1.5, .16, g); P.pool(0xffd9ae, 4, 0, .03, 1.4, .3, g); } // the way out
    for (let i = 0; i < N; i++) { const [x, z] = round((i + .5) / N * TAU, R - .28); P.add(can(.17, .2, H - .3, LOW ? 10 : 18), MARBLE, x, H / 2, z); for (const y of [.2, H - .5]) P.add(can(.27, .27, .22, LOW ? 10 : 18), GOLD, x, y, z); }
    P.add(ring(R - .5, .2, 10, 110), CREAM, 0, H - .1, 0, P.root, FLAT); P.add(ring(R - .76, .045, 6, 110), lit(0xffd293), 0, H - .16, 0, P.root, FLAT); P.add(new THREE.RingGeometry(DR - .35, R, MANY), WALL, 0, H + .1, 0, P.root, FLAT);
    P.add(new THREE.SphereGeometry(DR - .1, LOW ? 28 : 48, LOW ? 12 : 20, 0, TAU, 0, Math.PI / 2), { m: Object.assign(paned(fade(8, 128, [0, '#0c0f30'], [.65, '#1f1c52'], [1, '#5a2f5c'])), { side: THREE.BackSide }) }, 0, DY - AT.F).scale.y = SQ;
    for (let i = 0; i < (LOW ? 60 : 130); i++) { const a = i * 2.399, e = .1 + (i * 37 % 100) / 100 * 1.35, r = DR - .5; P.glow([0xffffff, 0xffe0c0, 0xcfd8ff][i % 3], .13 + (i * 13 % 10) * .025, Math.sin(a) * Math.cos(e) * r, DY - AT.F + Math.sin(e) * r * SQ, Math.cos(a) * Math.cos(e) * r, .85); }
    P.add(can(4.78, 4.84, .05, MANY), GOLD); P.add(ring(4.76, .07, 6, 110), GOLD, 0, .04, 0, P.root, FLAT); P.add(new THREE.CircleGeometry(4.72, 64), { m: paned(canvas(256, 256, (g, w) => { const d = g.createRadialGradient(128, 128, 0, 128, 128, 128); d.addColorStop(0, '#0b0820'); d.addColorStop(1, '#1b0f33'); g.fillStyle = d; g.fillRect(0, 0, w, w); g.fillStyle = '#cfc8ff'; for (let i = 0; i < 110; i++) { g.globalAlpha = .2 + (i % 6) * .1; g.fillRect(i * 89 % w, i * 149 % w, 1.4, 1.4); } })) }, 0, .028, 0, P.root, [-Math.PI / 2, 0, 0]); // under the floor of light there is only the night
    const X = P.group(0, 0, -.6); // the chandelier: rings of gold with drops of crystal
    for (const [r, y, n] of [[2.7, 6.7, 44], [1.95, 6.15, 32], [1.2, 5.65, 20]]) { P.add(ring(r, .075, 8, 72), GOLD, 0, y, 0, X, FLAT); P.add(ring(r - .06, .035, 6, 72), lit(0xffe2ae), 0, y - .07, 0, X, FLAT); for (let i = 0; i < n; i += LOW ? 2 : 1) { const [x, z] = round(i / n * TAU, r), l = .22 + .16 * (i % 3); P.add(new THREE.OctahedronGeometry(.05), lit([0xfff2da, 0xffd9c8, 0xf3e6ff][i % 3]), x, y - .12 - l, z, X).scale.y = 2.1; } }
    for (let i = 0; i < 4; i++) { const [x, z] = round(i / 4 * TAU + .4, 1.3); P.add(can(.015, .015, 5, 5), GOLD, x, 9.1, z, X); } P.glow(0xffc88a, 7, 0, 6.1, 0, .32, X); P.add(can(.02, .02, 5, 5), GOLD, 0, 7.6, 0, X);
    const D = P.group(0, 0, -8.6); // the DJ under a golden arch with the board of champions
    board = canvas(LOW ? 512 : 1024, LOW ? 563 : 1126, () => { }); drawBoard(); P.add(pane(5.4, 5.94), { m: paned(board) }, 0, .4, 0, D); P.add(rim(5.4, 5.94, .16, .3), GOLD, 0, .4, -.05, D); P.add(rim(5.74, 6.1, .05, .1), lit(0xffd293), 0, .4, .1, D); P.glow(0xff9a78, 7, 0, 3, .6, .12, D);
    { const w = .47, s = new THREE.Shape(); s.absarc(0, 0, 9.4, Math.PI / 2 - w, Math.PI / 2 + w); s.absarc(0, 0, 4.98, Math.PI / 2 + w, Math.PI / 2 - w, true); P.add(new THREE.ExtrudeGeometry(s, { depth: .42, bevelEnabled: false, curveSegments: 28 }), CREAM, 0, 0, 0, P.root, [-Math.PI / 2, 0, 0]); // the stage follows the round floor: no tile lies under it
        for (const [t, y, m] of [[.05, .42, GOLD], [.035, .06, lit(0xffd293)]]) { const g = new THREE.TorusGeometry(4.96, t, 6, 36, w * 2); g.rotateZ(-Math.PI / 2 - w); P.add(g, m, 0, y, 0, P.root, FLAT); for (const q of [-w, w]) { const [x, z] = round(Math.PI + q, 7.18); P.add(can(t, t, 4.44, 6), m, x, y, z, P.root, [Math.PI / 2, 0, -q]); } } }
    const J = P.group(0, .42, 2.3, 0, D); for (let i = 0; i < 27; i++) { const a = (i / 26 - .5) * 1.9; P.add(can(.075, .075, 1.02, 8), i % 2 ? WINE : GOLD, Math.sin(a) * 1.9, .52, Math.cos(a) * 1.9 - 1, J); }
    for (const [y, m] of [[1.08, MARBLE], [.03, GOLD]]) { const s = new THREE.Shape(); s.absarc(0, 0, 2.06, Math.PI / 2 - .98, Math.PI / 2 + .98); s.absarc(0, 0, 1.2, Math.PI / 2 + .98, Math.PI / 2 - .98, true); P.add(new THREE.ExtrudeGeometry(s, { depth: .08, bevelEnabled: false, curveSegments: 24 }), m, 0, y, -1, J, FLAT); }
    for (const s of [-.8, .8]) { P.add(can(.3, .3, .05, 24), DARK, s, 1.12, .42, J); P.add(ring(.3, .02, 6, 28), GOLD, s, 1.15, .42, J, FLAT); }
    for (const s of [-1, 1]) { const q = P.group(s * 3.95, 0, 1.4, -s * .3, D); P.add(box(.95, 2.5, .8), CREAM, 0, 1.25, 0, q); for (const [y, r] of [[.65, .32], [1.45, .32], [2.08, .16]]) { P.add(new THREE.CircleGeometry(r, 20), DARK, 0, y, .405, q); P.add(ring(r, .035, 6, 24), GOLD, 0, y, .41, q); } }
    { // the bar: fluted cream stone, marble, and bottles in warm niches
        const r0 = 7.1, a0 = Math.PI / 2 - .56, a1 = Math.PI / 2 + .56; for (let i = 0; i <= 52; i++) { const [x, z] = round(a0 + (a1 - a0) * i / 52, r0); P.add(can(.085, .085, 1.05, 7), CREAM, x, .54, z); }
        const band = (ri, ro, y, h, m) => { const s = new THREE.Shape(); s.absarc(0, 0, ro, -.58, .58); s.absarc(0, 0, ri, .58, -.58, true); P.add(new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 28 }), m, 0, y, 0, P.root, [-Math.PI / 2, 0, 0]); }; band(r0 - .2, r0 + .6, 1.07, .08, MARBLE); band(r0 - .22, r0 - .19, 1, .06, GOLD); band(r0 - .13, r0 - .09, .03, .05, lit(0xffc98a));
        for (const i of [3, 4, 5]) { const b = i / N * TAU, [x, z] = round(b, R - .4), q = P.group(x, 0, z, b + Math.PI); for (let k = 0; k < 4; k++) { const y = 1.2 + k * .82; P.add(box(2.4, .045, .36), GOLD, 0, y, .1, q); for (let j = 0; j < 9; j++) { const h = [.36, .46, .3, .42][(j * 3 + k) % 4], c = [0xd98a4a, 0xf2c98a, 0xb8565a, 0xe8d9c0, 0x7a8f5a][(j * 2 + k) % 5]; P.add(can(.07, .075, h, LOW ? 6 : 9), { c, m: paint(.14, 0, .4) }, -1.04 + j * .26, y + .02 + h / 2, .12, q); P.add(can(.023, .03, .15, 6), GOLD, -1.04 + j * .26, y + h + .09, .12, q); } } }
        for (let k = 0; k < 5; k++) { const a = a0 + .12 + k * .22, [x, z] = round(a, r0 - .75), [u, v] = round(a + .08, r0 + .1), c = [0xff8f8a, 0xffc36a, 0x8ad0c0, 0xf6d9a0, 0xc98ad0][k]; P.add(can(.25, .22, .13, 18), WINE, x, .8, z); P.add(ring(.24, .025, 6, 22), GOLD, x, .73, z, P.root, FLAT); P.add(can(.03, .03, .72, 6), GOLD, x, .37, z); P.add(can(.2, .22, .035, 18), GOLD, x, .02, z); P.add(can(.1, .035, .16, 12), lit(c), u, 1.37, v); P.add(can(.012, .012, .13, 5), MARBLE, u, 1.22, v); P.glow(c, .7, u, 1.38, v, .3); }
    }
    for (const i of [11, 12, 13]) { // velvet sofas in a curve, tables of marble with candles and golden flowers
        const b = i / N * TAU, [x, z] = round(b, 8.2), g = P.group(x, 0, z, b + Math.PI), sofa = (r0, r1, y, h) => { const s = new THREE.Shape(); s.absarc(0, 0, r1, Math.PI / 2 - .95, Math.PI / 2 + .95); s.absarc(0, 0, r0, Math.PI / 2 + .95, Math.PI / 2 - .95, true); P.add(new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: .05, bevelThickness: .05, bevelSegments: LOW ? 1 : 3, curveSegments: 18 }), WINE, 0, y, .95, g, [-Math.PI / 2, 0, 0]); };
        sofa(.95, 1.65, .2, .22); sofa(1.5, 1.72, .22, .85); P.add(can(.42, .42, .05, 24), MARBLE, 0, .55, .95, g); P.add(can(.04, .16, .53, 8), GOLD, 0, .27, .95, g); P.add(can(.045, .045, .16, 8), lit(0xffe6bc), .16, .66, .95, g); P.glow(0xffb45a, 1.3, .16, .8, .95, .6, g); for (let k = 0; k < 7; k++) P.add(new THREE.SphereGeometry(.07, 7, 5), dyed(k % 2 ? 0xe9a92c : 0xfff0cf), -.14 + Math.cos(k) * .09 * (k > 0), .72 + (k ? 0 : .05), .95 + Math.sin(k) * .09, g);
    }
    for (let i = 0; i < 30; i++) { const a = i * 2.4, r = 5.2 + (i * 17 % 38) / 10; P.pool([0xffe6c0, 0xffb0b8, 0xe6c0ff][i % 3], .5, Math.sin(a) * r, .04, Math.cos(a) * r, .7); }
    hallGlow = P.bake(hall);
    { const g = new THREE.SphereGeometry(.55, 20, 12).toNonIndexed(), col = [], c = new THREE.Color(); for (let i = 0; i < g.attributes.position.count / 6; i++) { c.set([0xfff0d6, 0xe8b7a0, 0xb9879a, 0xffd9b0, 0x8f7aa8, 0xffffff][(i * 7 + (i >> 3)) % 6]).multiplyScalar(.6 + (i * 31 % 10) * .05); for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b); } g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); ball = new THREE.Mesh(g, light); ball.position.set(0, 5, -.6); hall.add(ball); }
    if (!LOW) for (const [x, z, c, tx, tz] of [[-4.6, -4.2, 0xff9a86, -1.2, 1.6], [4.6, -4.2, 0xffc27a, 1.5, 1.2], [-5.2, 1, 0xd77ac0, .4, -1.2], [5.2, 1, 0xff8a9a, -.4, .4]]) { // soft colour from above, no lasers
        const g = new THREE.ConeGeometry(1.25, 7, 20, 1, true); g.translate(0, -3.5, 0); const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(c) }, o: { value: .3 } }, vertexShader: 'varying float v;void main(){v=-position.y/7.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float v;uniform vec3 c;uniform float o;void main(){gl_FragColor=vec4(c,o*pow(1.-v,1.5));}' }));
        m.position.set(x, 6.3, z); m.userData = { tx, tz, c: new THREE.Color(c), i: beams.length }; m.renderOrder = 3; beams.push(m); hall.add(m);
    }
    for (const [x, y, z, c, i] of [[0, 3.6, 5.2, 0xffd9c0, 2.6], [0, 4.6, -.6, 0xffbe98, 2.6], [-5.6, 2.6, 0, 0xff9a80, 2], [5.6, 2.6, 0, 0xffb870, 2.2], [0, 3.2, -4.6, 0xff9a9a, 2]]) { const [u, v] = out(x, z); lamps.push(dyn.lightPool.add(u, y + AT.F, v, c, i, 13, 1.4)); }
    Floor.build(); props(); root.traverse(o => { if (o.isMesh && !o.matrixAutoUpdate) o.updateMatrix(); });
}
const bake = f => { const P = new Pile(), g = new THREE.Group(); f(P); P.bake(g); return g; };
function props() {
    const one = bake(P => { P.add(can(.27, .25, .12, 20), WINE, 0, .44); P.add(ring(.26, .025, 6, 22), GOLD, 0, .39, 0, P.root, FLAT); P.add(can(.035, .035, .4, 8), GOLD, 0, .2); P.add(can(.2, .23, .04, 18), GOLD, 0, .02); });
    stools = Array.from({ length: 4 }, () => { const g = one.clone(); g.visible = false; hall.add(g); return g; });
    podium = bake(P => { for (const [x, h] of [[0, .6], [-1.15, .4], [1.15, .24]]) { P.add(can(.56, .6, h, 32), CREAM, x, h / 2, -1.1); P.add(ring(.56, .035, 6, 40), GOLD, x, h, -1.1, P.root, FLAT); } }); podium.visible = false; hall.add(podium);
    crownBig = bake(P => crownOn(P, .15, 0, 0, 0)); crownBig.visible = false; scene.add(crownBig);
    giftBox = bake(P => { P.add(box(.34, .3, .34), dyed(0xe03a52, .4, .35), 0, .15); P.add(box(.37, .08, .37), dyed(0xf0566c, .4, .35), 0, .32); for (const r of [0, 1]) P.add(box(r ? .38 : .07, .372, r ? .07 : .38), GOLD, 0, .185); for (const s of [-1, 1]) P.add(ring(.08, .025, 6, 16), GOLD, s * .08, .43, 0, P.root, [0, 0, s * .5]); }); giftBox.visible = false; scene.add(giftBox);
    starMark = bake(P => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, r = i % 2 ? .13 : .3; i ? s.lineTo(Math.sin(a) * r, Math.cos(a) * r) : s.moveTo(0, r); } P.add(new THREE.ExtrudeGeometry(s, { depth: .07, bevelEnabled: false }), GOLD, 0, 0, -.035); }); starMark.visible = false; hall.add(starMark);
}

/* ---------- «Өнөө оройн аварга»: drawn again whenever somebody wins something ---------- */
function ranks() { return all().map(o => ({ n: o.n, name: o.who.name, p: Party.points[o.n] || 0 })).sort((a, b) => b.p - a.p || a.n - b.n); }
let boardKey = '';
function drawBoard() {
    if (!board) return; const list = ranks(), key = JSON.stringify(list); if (key === boardKey) return; boardKey = key;
    const c = board.image, g = c.getContext('2d'), k = c.width / 1200; g.save(); g.setTransform(k, 0, 0, k, 0, 0); const w = 1200, h = 1320, d = g.createLinearGradient(0, 0, 0, h); [[0, '#2a1440'], [.5, '#6d2347'], [1, '#c9646a']].forEach(q => d.addColorStop(...q)); g.fillStyle = d; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) { const x = i * 211 % w, y = i * 137 % h, s = 4 + i % 5 * 5, q = g.createRadialGradient(x, y, 0, x, y, s * 2); q.addColorStop(0, 'rgba(255,220,160,.5)'); q.addColorStop(1, 'rgba(255,220,160,0)'); g.fillStyle = q; g.fillRect(x - 60, y - 60, 120, 120); }
    g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillStyle = '#ffe6b4'; g.font = '700 96px "Cormorant Garamond", Georgia, serif'; g.fillText('Өнөө оройн', w / 2, 230); g.font = 'italic 700 132px "Cormorant Garamond", Georgia, serif'; g.fillText('аварга', w / 2, 340);
    list.slice(0, 5).forEach((o, i) => {
        const y = 490 + i * 104, top = !i && o.p > 0; if (top) { const q = g.createLinearGradient(190, 0, w - 190, 0); q.addColorStop(0, '#f6d58c'); q.addColorStop(1, '#d99a4a'); g.fillStyle = q; g.beginPath(); g.arc(218, y, 48, Math.PI / 2, -Math.PI / 2); g.arc(w - 218, y, 48, -Math.PI / 2, Math.PI / 2); g.fill(); }
        g.fillStyle = top ? '#4a1428' : '#ffeedd'; g.font = '600 62px "Golos Text", sans-serif'; g.textAlign = 'left'; g.fillText(i + 1, 215, y + 3); let name = o.name; while (g.measureText(name).width > 540) name = name.slice(0, -2) + '…'; g.fillText(name, 310, y + 3); g.textAlign = 'right'; g.fillText(o.p, w - 220, y + 3);
    });
    if (!list.some(o => o.p)) { g.textAlign = 'center'; g.font = '500 46px "Golos Text", sans-serif'; g.fillStyle = '#ffe6b4'; g.fillText('Тоглоод оноо цуглуулаарай', w / 2, 1080); }
    g.restore(); board.needsUpdate = true;
}
/** the one who leads wears a small crown wherever they walk */
let crowned = null;
function crownLeader() {
    const r = ranks(), n = r[0]?.p > 0 && r[0].p !== r[1]?.p && PartyGame.now?.id !== 'crown' ? r[0].n : 0, A = n ? body(n) : null;
    if (A === crowned?.A) return; crowned?.o.removeFromParent(); crowned = null; if (!A?.head) return;
    crownTop ??= bake(P => crownOn(P, .088, 0, 0, 0)); crowned = { A, o: crownTop }; wear(crownTop, A);
}
const _b = new THREE.Box3(), _v = new V3(), _w = new V3();
function wear(o, A) { A.root.updateMatrixWorld(true); A.head.updateWorldMatrix(true, true); _b.setFromObject(A.head); _v.set((_b.min.x + _b.max.x) / 2, _b.max.y, (_b.min.z + _b.max.z) / 2); A.head.worldToLocal(_v); A.head.add(o); A.head.getWorldScale(_w); o.position.copy(_v); o.position.y -= .045 / _w.y; o.scale.setScalar(1 / _w.y); o.rotation.set(-.08, 0, 0); o.visible = true; }

/* =====================================================================
   the floor of light: 69 petals of glass, one mesh. Each has a colour and may fall
   ===================================================================== */
const Floor = {
    mesh: null, tiles: [], mode: 'dance', marks: null, map: '', own: {}, star: -1, call: -1, wash: null, T: 0,
    build() {
        const pos = [], idx = []; let v = 0;
        RINGS.forEach(([a, b, n], k) => { for (let i = 0; i < n; i++) {
            const w = TAU / n, t0 = i * w + k * TURN, gap = n === 1 ? 0 : .026, steps = n === 1 ? 24 : 6, from = v, r0 = n === 1 ? 0 : a + .022, r1 = b - .022;
            for (let s = 0; s <= steps; s++) { for (const r of [r0, r1]) { const t = t0 + (r ? gap / r : 0) + (w - (r ? 2 * gap / r : 0)) * s / steps; pos.push(Math.sin(t) * r, .06, Math.cos(t) * r); v++; } if (s < steps) { const q = from + s * 2; idx.push(q, q + 1, q + 2, q + 2, q + 1, q + 3); } }
            const m = t0 + w / 2, r = n === 1 ? 0 : (a + b) / 2; this.tiles.push({ from, to: v, k, i, x: Math.sin(m) * r, z: Math.cos(m) * r, c: new THREE.Color(0x553344), gone: 0, y: 0 });
        } });
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
        this.mesh = new THREE.Mesh(g, light); this.mesh.frustumCulled = false; hall.add(this.mesh);
    },
    at(x, z) { const r = Math.hypot(x, z); let from = 0; for (const [k, [a, b, n]] of RINGS.entries()) { if (r >= a && r < b) return from + Math.floor(((((Math.atan2(x, z) - k * TURN) % TAU) + TAU) % TAU) / (TAU / n)) % n; from += n; } return -1; },
    set(mode, o = {}) { if (!this.mesh) return; this.mode = mode; Object.assign(this, { map: '', own: {}, star: -1, call: -1, wash: null }, o); if (!o.keep) for (const t of this.tiles) t.gone = 0; },
    drop(i, ms) { const t = this.tiles[i]; if (t && !t.gone) t.gone = now() + ms; },
    tick(dt) {
        if (!this.mesh || (LOW && (this.odd = !this.odd))) return; const P = this.mesh.geometry.attributes.position, C = this.mesh.geometry.attributes.color, b = beatAt(), hit = Math.pow(1 - b % 1, 2.2), T = now(), c = this._c ??= new THREE.Color(), pal = [0xffe0a0, 0xff9f6a, 0xf0566e, 0xc0408a, 0x7a3fa4], calm = K.calm(); let y = 0;
        for (const [n, t] of this.tiles.entries()) {
            y = 0;
            if (this.mode === 'map') { c.set(NAMED[+this.map[n]]?.[1] ?? 0x553344).multiplyScalar(this.call < 0 ? .8 + .2 * hit : +this.map[n] === this.call ? 1 : .3); }
            else if (this.mode === 'paint') { const o = this.own[n]; if (o) c.set(seat(o)).multiplyScalar(.82 + .18 * hit); else c.set(0x5a4a66).multiplyScalar(.6); if (this.star === n) c.set(0xfff0b0).multiplyScalar(.75 + .25 * Math.sin(T / 110)); }
            else if (this.wash !== null) c.set(this.wash).multiplyScalar(.42 + .3 * hit + .16 * Math.cos(t.i * 2.1 + t.k));
            else { const on = calm ? .5 : .5 + .5 * Math.cos(t.i * 2.1 + t.k * 1.7 + Math.floor(b) * 1.3), out = calm ? 0 : Math.max(0, 1 - Math.abs((b % 2) * 3 - t.k)) * .35; c.set(pal[(t.k + Math.floor(b / 8)) % 5]).lerp(_g, on * .2).multiplyScalar(.3 + .5 * on + out); }
            if (t.gone) { const left = t.gone - T; if (left > 0) c.lerp(Math.floor(T / 90) % 2 ? _hot : _white, .75); else { const q = -left / 1000; y = -q * q * 5; c.multiplyScalar(Math.max(0, 1 - q * 2.6)); } }
            t.c.lerp(c, 1 - Math.exp(-dt * (t.gone ? 40 : 13))); if (t.gone && y < -.5) y = -9;
            if (y !== t.y) { t.y = y; for (let i = t.from; i < t.to; i++) P.setY(i, .06 + y); P.needsUpdate = true; }
            for (let i = t.from; i < t.to; i++) C.setXYZ(i, t.c.r, t.c.g, t.c.b);
        }
        C.needsUpdate = true;
    }
};
const _g = new THREE.Color(0xffb870), _hot = new THREE.Color(0xff3b2f), _white = new THREE.Color(0xffffff);

/* =====================================================================
   the music, made here: drums, a bass and warm chords. The same moment of the bar on every phone
   ===================================================================== */
const Song = {
    on: false, hush: false, next: 0, from: 0, gain: null, timer: 0, hot: 1,
    start() { if (this.on) return; this.on = true; this.from = 0; K.songAway(true, 'club'); this.timer = setInterval(() => this.fill(), 60); },
    stop() { if (!this.on) return; this.on = false; clearInterval(this.timer); this.cut(); K.songAway(false, 'club'); },
    cut() { if (this.gain) { const g = this.gain; try { g.gain.setTargetAtTime(0, Audio.ctx.currentTime, .03); } catch { } setTimeout(() => g.disconnect(), 400); this.gain = null; } this.next = 0; },
    /** the music stops for everybody at once */
    quiet(on) { if (this.hush === on) return; this.hush = on; if (on) this.cut(); },
    /** @param t the moment (performance.now) at which the first bar begins, or 0 for the clock of the evening */
    anchor(t) { if (this.from !== t) { this.cut(); this.from = t; } },
    step(t) { return this.from ? (t - this.from) / SIX : ((Date.now() - now() + t) % 6e7) / SIX; },
    fill() {
        const x = Audio.ctx; if (!this.on || this.hush || !x || !Audio.enabled || x.state !== 'running' || document.hidden) { if (this.gain && (this.hush || !Audio.enabled || document.hidden)) this.cut(); return; }
        if (!this.gain) { this.gain = x.createGain(); this.gain.gain.value = .5; this.gain.connect(Audio.master); this.next = 0; }
        const T = now(), s = this.step(T); if (this.next < s) this.next = Math.ceil(s); // a page that slept does not play all it missed
        while (this.next < s + 2.4) { this.note(this.next, x.currentTime + Math.max(.005, (this.next - s) * SIX / 1000)); this.next++; }
    },
    osc(type, f, t, d, v, to, cut) { const x = Audio.ctx, o = x.createOscillator(), g = x.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d * .6); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + .006); g.gain.exponentialRampToValueAtTime(.0008, t + d); let e = o; if (cut) { const q = x.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = cut; o.connect(q); e = q; } e.connect(g); g.connect(this.gain); o.start(t); o.stop(t + d + .02); },
    noise(t, d, v, f) { const x = Audio.ctx; if (!this.hiss) { this.hiss = x.createBuffer(1, x.sampleRate * .3, x.sampleRate); const q = this.hiss.getChannelData(0); for (let i = 0; i < q.length; i++) q[i] = Math.random() * 2 - 1; } const s = x.createBufferSource(), q = x.createBiquadFilter(), g = x.createGain(); s.buffer = this.hiss; q.type = 'highpass'; q.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + d); s.connect(q); q.connect(g); g.connect(this.gain); s.start(t); s.stop(t + d + .02); },
    note(n, t) {
        if (n < 0) return; const s = n % 16, bar = Math.floor(n / 16), hz = m => 440 * 2 ** ((m - 69) / 12), root = [45, 41, 48, 43][bar % 4], third = [3, 4, 4, 4][bar % 4], part = Math.floor(bar / 8) % 4, full = part > 0;
        if (s % 4 === 0) this.osc('sine', 150, t, .26, .85, 44); if (s % 8 === 4 && full) this.noise(t, .16, .22, 1500);
        if (s % 4 === 2) this.noise(t, .05, .16, 7000); else if (full && !LOW) this.noise(t, .025, .05, 8500);
        if ([2, 3, 6, 10, 11, 14].includes(s)) this.osc('sawtooth', hz(root - 12 + (s === 11 ? 12 : 0)), t, .17, .34, 0, 420);
        if ([0, 3, 6, 10].includes(s) && part !== 2) for (const k of [0, third, 7]) this.osc('triangle', hz(root + 12 + k), t, .24, .13, 0, 2600);
        if (part > 1) { const m = [12, null, 7, 12, null, 15, null, 7, 12, null, 19, null, 15, 12, null, 7][(s + bar * 2) % 16]; if (m !== null) this.osc('square', hz(root + 12 + (m === 15 ? 12 + third : m)), t, .15, .045, 0, 2200); }
    }
};
const beatAt = () => Song.step(now()) / 4;
/** two short notes, or a chord: what a game says without words */
const cue = { good: () => { mgSnd(76, .3, .2); setTimeout(() => mgSnd(83, .3, .3), 80); }, bad: () => { mgSnd(50, .4, .3); setTimeout(() => mgSnd(45, .4, .4), 90); }, tick: () => mgSnd(79, .25, .12), win: () => { [72, 76, 79, 84].forEach((n, i) => setTimeout(() => mgSnd(n, .35, .5), i * 90)); } };

/* =====================================================================
   confetti, the DJ, how people move here
   ===================================================================== */
const Bits = {
    mesh: null, list: [], m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), s: new V3(1, 1, 1), p: new V3(),
    burst(x, y, z, n = 60, up = 4) {
        if (!this.mesh) { this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(.07, .11), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), 220); this.mesh.frustumCulled = false; const c = new THREE.Color(); for (let i = 0; i < 220; i++) this.mesh.setColorAt(i, c.set([0xffd36a, 0xff7a8a, 0x8fd0ff, 0xfff0cf, 0xc08af0, 0x7fe0a8][i % 6])); hall.add(this.mesh); }
        for (let i = 0; i < (LOW || K.calm() ? n / 2 : n) && this.list.length < 220; i++) { const a = Math.random() * TAU, v = .6 + Math.random() * 2.2; this.list.push({ x, y, z, vx: Math.sin(a) * v, vy: up * (.6 + Math.random() * .7), vz: Math.cos(a) * v, r: Math.random() * TAU, w: 3 + Math.random() * 6, t: 0 }); }
    },
    rain(n) { for (let i = 0; i < n; i++) if (this.list.length < 200) { const [x, z] = round(Math.random() * TAU, Math.random() * 4); this.burst(x, 5.6, z, 1, 0); } },
    tick(dt) {
        if (!this.mesh) return; let k = 0;
        this.list = this.list.filter(b => { b.t += dt; b.vy = Math.max(-1.1, b.vy - 7 * dt); const f = Math.exp(-dt * 1.4); b.vx *= f; b.vz *= f; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.r += b.w * dt; if (b.y < .05 || b.t > 9) return false; this.m.compose(this.p.set(b.x, b.y, b.z), this.q.setFromEuler(this.e.set(b.r, b.r * .7, b.r * .3)), this.s); this.mesh.setMatrixAt(k++, this.m); return true; });
        this.mesh.count = k; this.mesh.visible = k > 0; this.mesh.instanceMatrix.needsUpdate = true;
    }
};
/** Somebody has to play the records. In «do not move» everything depends on where this one looks. */
const DJ = {
    A: null, back: 0, turn: 0,
    come() {
        if (this.A || (LOW && !this.must)) return; const A = this.A = Party.body('m'); Party.dress(A, { sex: 'm', look: { skin: 1, hair: 0, style: 1, wear: 1 } }); const [x, z] = out(0, -7.35); A.root.position.set(x, AT.F + .42, z); A.heading = A.prevHeading = AT.a; A.speed = A.mb = 0; A.vel.set(0, 0, 0); A.pact = { id: 'mix', t: 1, end: Infinity }; A.club = 1; setExpr(A, 'happy');
        const ear = bake(P => { P.add(new THREE.TorusGeometry(.125, .014, 6, 20, Math.PI), DARK, 0, 0, 0); for (const s of [-1, 1]) { P.add(can(.045, .045, .035, 14), GOLD, s * .128, -.01, 0, P.root, [0, 0, Math.PI / 2]); } }); wear(ear, A); ear.position.y -= .13; ear.rotation.set(0, 0, 0);
    },
    show(on) { if (this.A) Party.show(this.A, on); },
    tick(dt, t) {
        const A = this.A; if (!A) return; this.turn = damp(this.turn, this.back, 11, dt); A.heading = AT.a + this.turn * Math.PI; A.pact.t += dt; K.poseReset(A); K.poseLoco(A, t, dt); Party.pose(A, t); A.root.rotation.y = A.heading; A.root.updateMatrixWorld(true);
        if (this.back) A.lookW = 0; else { A.lookT.copy(K.camera.position); A.lookW = .5; } K.headLook(A, dt); K.legIK(A); Party.arms(A); K.armIK(A); K.secondary(A, dt, t);
    }
};
/** Four moves that everybody can remember: up, down, left, right. Sitting, holding, and more than one way to dance. */
function pose(A, id, w, T, t) {
    const s1 = Math.sin(Party.beat()), c2 = Math.cos(Party.beat() * 2), calm = K.calm();
    if (A.onChair) { A.sitB = 1; K.poseSit(A, t); return true; }
    if (id === 'mix') { const b = calm ? 0 : s1; A.pelvis.position.y -= (.02 + .018 * c2) * w; A.head.rotation.x += (.12 + .09 * c2) * w; A.spine.rotation.x += .1 * w; A.chest.rotation.y += .1 * b * w; return true; }
    if (id?.[0] === 'm' && id.length === 2) {
        const k = Math.sin(Math.min(1, T / .42) * Math.PI) ** .6 * w, m = +id[1];
        if (m === 0) { A.pelvis.position.y += .06 * k; for (const sd of ['L', 'R']) A.ft[sd].p.y += .06 * k; A.head.rotation.x -= .16 * k; } else if (m === 1) { A.pelvis.position.y -= .2 * k; A.spine.rotation.x += .22 * k; }
        else { const s = m === 2 ? -1 : 1; A.pelvis.position.x += .1 * s * k; A.spine.rotation.z -= .2 * s * k; A.chest.rotation.y -= .3 * s * k; A.head.rotation.z -= .1 * s * k; } return true;
    }
    if (id !== 'dance' || !Club.inside || calm) return false; const kind = (A.kind ?? 0) % 4; if (!kind) return false;
    if (kind === 1) { const h = Math.max(0, c2); A.pelvis.position.y += (h * .05 - .03) * w; for (const sd of ['L', 'R']) A.ft[sd].p.y += h * .045 * w; A.pelvis.rotation.y += .3 * s1 * w; A.chest.rotation.y -= .2 * s1 * w; A.head.rotation.x -= .06 * c2 * w; } // jumps
    else if (kind === 2) { A.pelvis.position.x += .1 * s1 * w; A.pelvis.position.y -= (.05 + .02 * c2) * w; A.spine.rotation.z += .15 * s1 * w; A.head.rotation.z -= .12 * s1 * w; A.ft.L.p.x += .05 * Math.max(0, s1) * w; A.ft.L.p.y += .05 * Math.max(0, s1) * w; A.ft.R.p.y += .05 * Math.max(0, -s1) * w; } // sways
    else { A.pelvis.rotation.y += .42 * s1 * w; A.pelvis.position.y -= (.07 + .02 * c2) * w; A.chest.rotation.y -= .55 * s1 * w; A.spine.rotation.x += .06 * w; A.ft.L.pitch = .3 * Math.max(0, s1) * w; A.ft.R.pitch = .3 * Math.max(0, -s1) * w; } // twists
    return true;
}
function arms(A, id, w, T) {
    const hand = (sd, x, y, z, px = .8, py = -.35, pz = -.1, k = w) => { const s = sd === 'L' ? 1 : -1, q = A.ik[sd]; q.w = k; A.chest.localToWorld(q.t.set(s * x, y, z)); A.chest.localToWorld(q.pole.set(s * px, py, pz)); }, s = K.calm() ? 0 : Math.sin(Party.beat()), c2 = K.calm() ? 0 : Math.cos(Party.beat() * 2);
    if (A.holding) { for (const sd of ['L', 'R']) hand(sd, .15, .02, .4, .7, -.5, 0, 1); return true; }
    if (A.onChair) return true;
    if (id === 'mix') { hand('L', .3, -.12 + .03 * c2, .42, .8, -.5, 0); hand('R', .24 + .06 * s, -.12, .42, .8, -.5, 0); return true; }
    if (id?.[0] === 'm' && id.length === 2) { const m = +id[1], k = w * smooth(0, .12, T); if (m === 0) for (const sd of ['L', 'R']) hand(sd, .26, .56, .06, .9, .1, -.1, k); else if (m === 1) for (const sd of ['L', 'R']) hand(sd, .2, -.22, .34, .8, -.3, 0, k); else { const l = m === 2 ? 'R' : 'L'; hand(l, .62, .2, .08, .6, -.4, -.2, k); hand(l === 'L' ? 'R' : 'L', .08, .06, .3, .8, -.3, 0, k); } return true; } // the camera looks at them: their right is our left
    if (id !== 'dance' || !Club.inside) return false; const kind = (A.kind ?? 0) % 4; if (!kind) return false;
    if (kind === 1) for (const sd of ['L', 'R']) hand(sd, .28, .46 + .07 * c2, .12, .9, .05, -.1); else if (kind === 2) { hand('L', .36 + .1 * s, .3, .16); hand('R', .36 - .1 * s, .3, .16); } else { hand('L', .22 + .1 * s, .02, .32, .8, -.4, 0); hand('R', .22 - .1 * s, .02, .32, .8, -.4, 0); }
    return true;
}

/* =====================================================================
   being there: the door, the walls, what is drawn
   ===================================================================== */
const DOOR = 12.6; // on the carpet, before the steps
const Club = {
    inside: false, busy: false, low: new Map(), hidden: null,
    /** only one of the two is drawn: the building in the snow, or its hall and nothing of the palace */
    sync() {
        const p = K.me.root.position, on = Math.hypot(p.x - AT.x, p.z - AT.z) < AT.R - .1; if (on === this.inside) return; this.inside = on;
        if (on) {
            inside(); DJ.come(); this.hidden = new Set(); this.alone(); Song.start(); this.kinds();
        } else { for (const o of this.hidden) o.visible = true; this.hidden = null; Song.stop(); Bits.list = []; for (const o of all()) { o.A.onChair = o.A.holding = false; } }
        shell.visible = !on; hall.visible = on; DJ.show(on); const L = dyn.lightPool.sources; if (on) L.push(...lamps.filter(q => !L.includes(q))); else dyn.lightPool.sources = L.filter(q => !lamps.includes(q)); dyn.lightPool.update(p, true); K.RoomLight.snap?.(); Party.clubBtn?.classList.toggle('on', on); const s = Party.clubBtn?.querySelector('span'); if (s) s.textContent = on ? 'Гарах' : 'Клуб'; if (on && !this.seen && !PartyGame.now && !Cup.on) { this.seen = true; say('Клубт тавтай морил! «Тоглоом» товчоор 12 тоглоом бий', 5200); } drawBoard();
    },
    alone() {
        const mine = new Set([root, crownBig, giftBox, crownTop]); for (const A of [K.me, ...[...Party.people.values()].map(o => o.A), DJ.A]) if (A) for (const o of [A.root, A.bodyMesh, A.head, ...(A.extra || [])]) mine.add(o);
        for (const o of scene.children) if (o.visible && !o.isLight && !o.isCamera && !mine.has(o)) { o.visible = false; this.hidden.add(o); }
        for (const o of mine) if (o && this.hidden.delete(o)) o.visible = true;
    },
    /** from the rooms of the palace nobody can see it */
    hide(on) { if (!this.inside) shell.visible = !on; },
    crowned() { drawBoard(); crownLeader(); },
    forget(A) { this.low.delete(A); A.onChair = A.holding = false; if (crowned?.A === A) { crowned.o.removeFromParent(); crowned = null; } if (Game.crownOf === A) { crownBig.removeFromParent(); scene.add(crownBig); crownBig.visible = false; Game.crownOf = null; } },
    beat: () => beatAt() * Math.PI,
    /** everybody dances in their own way */
    kinds() { for (const o of all()) o.A.kind = o.n; },
    enter() { if (this.busy || Party.shot) return; this.busy = true; K.fadeThen(() => { this.busy = false; const [x, z] = out(((Party.n || 1) - 3) * .7, 7.4); PartyGame.place(x, z, AT.a + Math.PI); this.sync(); }); },
    leave() { if (this.busy || Party.shot) return; this.busy = true; K.fadeThen(() => { this.busy = false; const [x, z] = out(((Party.n || 1) - 3) * .45, DOOR + 1.6); PartyGame.place(x, z, AT.a); this.sync(); }); },
    door() {
        if (this.busy || Party.shot || PartyGame.still()) return; const [x, z] = inn(K.me.root.position.x, K.me.root.position.z), h = Math.cos(K.me.heading - AT.a);
        if (!this.inside && z > 9 && z < DOOR && Math.abs(x) < 2.4 && h < -.2) this.enter(); else if (this.inside && !PartyGame.now?.club && z > 8.9 && Math.abs(x) < 1.6 && h > .2) this.leave();
    },
    /** @returns true or false where the club decides, undefined where the palace does */
    walk(x, z) {
        const dx = x - AT.x, dz = z - AT.z; if (dx * dx + dz * dz > 900) return; const [u, v] = inn(x, z), r = Math.hypot(u, v);
        if (r > AT.R - .1) return v > 11.6 && v < 25 && Math.abs(u) < 1.75 ? true : undefined;
        if (r > 9.15) return v > 8 && Math.abs(u) < 1.35 && r < 9.7;
        if ((r > 4.78 && Math.abs(Math.atan2(u, -v)) < .53) || Math.hypot(Math.abs(u) - 3.95, v + 7.2) < .9) return false;
        if (r > 5.95 && Math.abs(wrapA(Math.atan2(u, v) - Math.PI / 2)) < .68) return false;
        for (const i of [11, 12, 13]) { const [a, b] = round(i / N * TAU, 7.25); if (Math.hypot(u - a, v - b) < 1.95) return false; }
        return Game.may(u, v, r);
    },
    ground(x, z) { const [u, v] = inn(x, z), r = Math.hypot(u, v); if (r > AT.R) return v > 9 && Math.abs(u) < 3 ? .42 * clamp((14.2 - v) / 1.6, 0, 1) : 0; if (podium?.visible) for (const [a, h] of [[0, .6], [-1.15, .4], [1.15, .24]]) if (Math.hypot(u - a, v + 1.1) < .5) return AT.F + h; return AT.F + (r < 4.7 ? .06 : 0); },
    has: (x, z) => { const dx = x - AT.x, dz = z - AT.z; return dx * dx + dz * dz < 110; },
    near: (x, z) => { const dx = x - AT.x, dz = z - AT.z; return dx * dx + dz * dz < 215; },
    /** outside the camera stays in front of the building */
    beside(from, d, dist) { const x = from.x - AT.x, z = from.z - AT.z, R = AT.R + .5, a = d.x * d.x + d.z * d.z, b = 2 * (x * d.x + z * d.z), c = x * x + z * z - R * R, q = b * b - 4 * a * c; if (c <= 0 || a < 1e-6 || q <= 0) return dist; const t = (-b - Math.sqrt(q)) / (2 * a); return t > 0 && t < dist && from.y + d.y * t < H + 6 ? Math.max(.7, t - .2) : dist; },
    /** how far the camera may stand back before it meets the wall */
    eye(from, d, dist) {
        const x = from.x - AT.x, z = from.z - AT.z, a = d.x * d.x + d.z * d.z, b = 2 * (x * d.x + z * d.z), c = x * x + z * z - 9.5 ** 2, q = b * b - 4 * a * c; let far = dist; if (a > 1e-6 && q > 0) far = Math.min(far, (-b + Math.sqrt(q)) / (2 * a) - .1); if (d.y > .01) far = Math.min(far, (AT.F + 6 - from.y) / d.y); return Math.max(.7, far);
    },
    /** somebody who fell through the floor is lower than the floor for a moment */
    sink(A) { const t = this.low.get(A); if (t === undefined) return 0; const q = (now() - t) / 1000; if (q > .75) { this.low.delete(A); return 0; } return -q * q * 5; },
    pace() { return this.inside ? Game.pace() : 0; },
    tick(dt, t) {
        this.sync(); this.door(); if (shell.visible && shellGlow) shellGlow.mat.uniforms.uTime.value = t; if (!this.inside) return;
        hallGlow.mat.uniforms.uTime.value = t; for (const f of [hallGlow, shellGlow]) f.mat.uniforms.uScale.value = K.glow.mat.uniforms.uScale.value;
this.alone();
        const b = beatAt(), calm = K.calm(); if (ball && !calm) ball.rotation.y = t * .5;
        for (const m of beams) { const u = m.userData; _v.set(u.tx + (calm ? 0 : Math.sin(t * .45 + u.i * 2) * 1.7), 0, u.tz + (calm ? 0 : Math.cos(t * .37 + u.i * 1.6) * 1.5)).sub(m.position).normalize(); m.quaternion.setFromUnitVectors(_w.set(0, -1, 0), _v); m.material.uniforms.o.value = .2 + .14 * (calm ? .5 : (1 - b % 1)) * (Song.hush ? .2 : 1); m.visible = K.Lite.level < 2; }
        Floor.tick(dt); Bits.tick(dt); DJ.tick(dt, t); crownLeader();
    }
};
/* =====================================================================
   the twelve games: what the room decided, shown
   ===================================================================== */
const RULE = {
    fall: ['Хөлийн доорх хавтан хэдхэн агшинд нурна. Зогсолтгүй гүйж, хамгийн удаан үлдээрэй.', 3.5], color: ['Хөгжим зогсоход нэрлэсэн өнгөн дээр гүйж очоорой. Амжаагүй нь унана.', 3.7], paint: ['Гүйсэн хавтан чинь таны өнгөтэй болно. Од барьвал эргэн тойрноо будна.', 4], still: ['DJ хөгжмөө тоглож байхад урагшилж, эргэж харахад нь хөдөлгөөнгүй зогсоорой.', 1.3],
    beat: ['Сум зураас дээр ирэх агшинд доорх товчийг нь дараарай.'], repeat: ['Хөдөлгөөнийг хараад, яг тэр дарааллаар нь давтаарай.'], chairs: ['Хөгжим зогсоход сандалд гүйж суугаарай. Нэг сандал үргэлж дутна.', 3.3], crown: ['Титэмтэй хүнд хүрээд булааж аваарай. Хамгийн удаан өмссөн нь ялна.', 3.6],
    gift: ['Бэлэг гарт чинь байвал найздаа хүрээд дамжуул. Дэлбэрэхэд барьж байсан нь хасагдана.', 3.6], bar: ['Захиалгын дарааллаар хийж ундаа найруулна. Буруу хийвэл дахиад эхэлнэ.'], draw: ['Нэг нь үг зурна, бусад нь дөрвөн үгнээс таана. Хурдан таасан нь илүү оноотой.'], lie: ['Өөрийнхөө тухай хоёр үнэн, нэг худал зүйл бичээрэй. Найзууд чинь худлыг нь олно.']
};
const ROW = ['beat', 'repeat', 'draw', 'lie'], POUR = [['Сүү', 0xf7f1e6], ['Жүрж', 0xff9b2f], ['Нэрс', 0x5a62d8], ['Гүзээлзгэнэ', 0xf0435c], ['Гаа', 0x3cc489], ['Мөс', 0xaee3ff]], DRINK = ['Цасан шуурга', 'Наран мандалт', 'Хөх тэнгэр', 'Хулан хурд', 'Өвлийн одод', 'Алтан намар', 'Сэрүүн салхи', 'Гал голомт', 'Шөнийн хот', 'Аварга'], INK = [0x2a1a22, 0xe8364a, 0xf59a23, 0x2fa85a, 0x2f7fe8, 0x9a52d8, 0xfffaf0];
const WAY = ['M12 20V5M5 12l7-7 7 7', 'M12 4v15M5 12l7 7 7-7', 'M20 12H5M12 5l-7 7 7 7', 'M4 12h15M12 5l7 7-7 7'], WAYS = ['Дээш', 'Доош', 'Зүүн', 'Баруун'], WAYCOL = [0xffc74a, 0x4aa8ff, 0xff6f8a, 0x5fd08a], KEY = { ArrowUp: 0, KeyW: 0, ArrowDown: 1, KeyS: 1, ArrowLeft: 2, KeyA: 2, ArrowRight: 3, KeyD: 3 };
const arrow = i => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${WAY[i]}"/></svg>`, places = l => l.map(nm).join(', ');
const CSS = `
.cl-ui{position:absolute;pointer-events:none}.cl-ui button{pointer-events:auto}
.cl-top{left:0;right:0;top:max(168px,calc(env(safe-area-inset-top) + 158px));display:grid;justify-items:center}
.cl-call{padding:9px 24px 11px;border-radius:18px;background:var(--c,rgba(20,9,16,.8));color:#fff;font-weight:700;font-size:clamp(25px,7vw,40px);line-height:1.1;text-align:center;text-shadow:0 1px 8px rgba(0,0,0,.45);box-shadow:0 6px 26px rgba(0,0,0,.35)}
.cl-call.go{background:#1f8a4c}.cl-call.wait{background:#b06a10}.cl-call.stop{background:#c32338}.cl-call.color{font-size:clamp(34px,10vw,58px);padding:10px 34px 14px}
.cl-low{left:50%;transform:translateX(-50%);bottom:max(16px,calc(env(safe-area-inset-bottom) + 10px));width:min(440px,calc(100vw - 24px));display:grid;gap:10px;justify-items:center}
.cl-intro{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(400px,calc(100vw - 32px));box-sizing:border-box;padding:22px 24px 16px;border-radius:26px;background:rgba(24,8,16,.88);border:1px solid var(--line);text-align:center;display:grid;gap:8px;justify-items:center}
.cl-intro h2{margin:0;font:700 clamp(34px,9vw,46px)/1.05 "Cormorant Garamond",Georgia,serif;color:var(--gold2)}.cl-intro p{margin:0;font-size:17px;line-height:1.45;text-wrap:pretty}.cl-intro b{font:600 60px/1 "Cormorant Garamond",Georgia,serif;color:var(--gold2);min-height:60px}
.cl-lanes{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;width:100%}
#party .cl-pad{height:74px;border-radius:20px;border:2px solid var(--c);background:rgba(20,9,16,.78);color:var(--c);display:grid;place-items:center;touch-action:none;user-select:none;-webkit-user-select:none}#party .cl-pad svg{width:36px;height:36px;stroke-width:2.6}#party .cl-pad.on{background:var(--c);color:#1c0d14}
.watch .cl-pad:not(.on){opacity:.45}
.cl-track{width:100%;height:min(38vh,320px);border-radius:20px;background:rgba(20,9,16,.62)}
.cl-judge{position:absolute;left:0;right:0;top:40px;text-align:center;font-weight:700;font-size:27px;color:#fff;opacity:0;text-shadow:0 2px 12px #000}.cl-judge[data-q="3"]{color:#ffe29a}.cl-judge[data-q="0"]{color:#ffb0b0}
.cl-tape{min-height:46px;padding:7px 14px;border-radius:16px;background:rgba(20,9,16,.78);display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:center;font-weight:600;font-size:20px}.cl-tape i{width:30px;height:30px;border-radius:9px;border:2px solid rgba(255,255,255,.35);display:grid;place-items:center;box-sizing:border-box}.cl-tape i.on{background:var(--c);border-color:var(--c);color:#1c0d14}#party .cl-tape svg{width:20px;height:20px;stroke-width:3}.cl-tape b{color:#8df0b4;margin-left:6px}
.cl-order{width:100%;box-sizing:border-box;display:grid;grid-template-columns:64px 1fr;gap:14px;align-items:center;padding:12px 16px;border-radius:20px;background:rgba(20,9,16,.84);border:1px solid var(--line)}
.cl-glass{width:58px;height:84px;border:3px solid rgba(255,255,255,.85);border-top:0;border-radius:4px 4px 16px 16px;overflow:hidden;display:flex;flex-direction:column-reverse;box-sizing:border-box}.cl-glass i{display:block;flex:none}
.cl-order b{font-size:19px;color:var(--gold2);font-weight:600}.cl-order .seq{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.cl-order .seq span{padding:4px 10px 5px;border-radius:10px;font-size:15px;background:rgba(255,255,255,.1);border-bottom:3px solid var(--c)}.cl-order .seq .next{background:#fff;color:#23101a;font-weight:700}.cl-order .seq .done{opacity:.4}
.cl-pours{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;width:100%}#party .cl-pours button{height:62px;border-radius:18px;border:0;background:var(--c);color:#23101a;font-weight:700;font-size:16px;touch-action:none;box-shadow:inset 0 -5px 0 rgba(0,0,0,.16)}#party .cl-pours button:nth-child(3){color:#fff}#party .cl-pours button:active{transform:translateY(2px)}
.cl-card{left:50%;transform:translateX(-50%);bottom:max(12px,env(safe-area-inset-bottom));width:min(440px,calc(100vw - 20px));box-sizing:border-box;padding:12px;border-radius:24px;background:rgba(22,8,15,.88);border:1px solid var(--line);display:grid;gap:10px;justify-items:center;pointer-events:auto}
.cl-head{margin:2px 4px;font-size:19px;font-weight:600;line-height:1.3;text-align:center;text-wrap:balance;color:var(--gold2)}
.cl-paper{width:min(100%,43dvh);aspect-ratio:1;border-radius:16px;touch-action:none;display:block}
.cl-picks{display:grid;grid-template-columns:1fr 1fr;gap:8px;width:100%}#party :is(.cl-picks,.cl-facts) button{min-height:50px;padding:8px 14px;border-radius:15px;border:1px solid var(--line);background:rgba(255,255,255,.09);font-size:17px;font-weight:600;overflow-wrap:anywhere}#party .cl-picks .right{background:#1f8a4c;opacity:1}#party .cl-picks .wrong{background:#7c2030}#party .cl-picks button:disabled:not(.right,.wrong){opacity:.5}
.cl-tools{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;align-items:center}#party .cl-tools button{width:40px;height:40px;border-radius:50%;border:3px solid rgba(255,255,255,.28)}#party .cl-tools .on{border-color:var(--gold2);box-shadow:0 0 0 2px var(--gold2)}#party .cl-tools .wipe{width:auto;padding:0 16px;border-radius:14px;background:rgba(255,255,255,.09);border-width:1px;font-size:15px}
.cl-form{display:grid;gap:9px;width:100%}.cl-form div{display:grid;grid-template-columns:1fr auto;gap:8px}#party .cl-form input{height:48px;min-width:0;padding:0 14px;border-radius:14px;border:1px solid var(--line);background:rgba(255,255,255,.08);font-size:16px;box-sizing:border-box}.cl-form input::placeholder{color:#bda9ae}#party .cl-form div button{padding:0 14px;border-radius:14px;border:1px solid var(--line);background:rgba(255,255,255,.06);font-size:15px}#party .cl-form div .on{background:#c32338;border-color:#c32338;color:#fff;font-weight:600}
.cl-facts{display:grid;gap:8px;width:100%}#party .cl-facts button{text-align:left;font-weight:500}#party .cl-facts .on{border-color:var(--gold2);box-shadow:inset 0 0 0 1px var(--gold2)}#party .cl-facts .lie{background:#c32338}#party .cl-facts .true{opacity:.6}.cl-facts small{display:block;margin-top:3px;font-size:14px;opacity:.9}
.cl-wheel{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:14px;background:rgba(14,4,10,.72);pointer-events:auto}.cl-wheel h2{margin:0;font:700 clamp(30px,8vw,44px)/1.1 "Cormorant Garamond",Georgia,serif;color:var(--gold2)}.cl-wheel p{margin:0;min-height:42px;font-weight:700;font-size:30px;text-align:center}
.cl-wheel .spin{position:relative;width:min(84vw,56dvh,460px);aspect-ratio:1}.cl-wheel canvas{width:100%;height:100%;display:block}.cl-wheel .spin i{position:absolute;left:50%;top:-9px;margin-left:-15px;border:15px solid transparent;border-top:28px solid #fff;filter:drop-shadow(0 2px 4px rgba(0,0,0,.5))}
.cl-cup{position:absolute;left:0;right:0;top:max(20px,env(safe-area-inset-top));text-align:center;padding:0 16px}.cl-cup h2{margin:0 0 10px;font:700 clamp(32px,8.6vw,54px)/1.08 "Cormorant Garamond",Georgia,serif;color:#ffe6b0;text-shadow:0 3px 22px #000;text-wrap:balance}.cl-cup div{display:flex;flex-wrap:wrap;gap:6px 8px;justify-content:center}.cl-cup span{padding:4px 13px 6px;border-radius:12px;background:rgba(20,8,14,.78);font-size:16px}
body:is(.cl-fixed,.cl-podium) #joy{display:none!important}body.cl-fixed #toast{bottom:auto!important;top:max(150px,calc(env(safe-area-inset-top) + 142px))!important}body:is(.cl-draw,.cl-lie) .pt-tags{display:none}
.pt-chips span i{display:inline-block;width:11px;height:11px;border-radius:50%;margin-right:6px}
@media (max-height:480px){body.cl-fixed #toast{top:58px!important}.cl-top{top:64px}.cl-low{width:min(620px,calc(100vw - 24px));gap:6px;bottom:8px}#party .cl-pad{height:54px}.cl-track{height:40vh}.cl-intro{padding:12px 20px}.cl-intro b{font-size:40px;min-height:40px}.cl-pours{grid-template-columns:repeat(6,1fr)}#party .cl-pours button{height:50px;font-size:14px}.cl-order{padding:8px 14px}.cl-glass{height:62px}
.cl-card{left:auto;right:max(10px,env(safe-area-inset-right));transform:none;bottom:8px;width:min(400px,56vw);padding:8px;gap:6px}.cl-paper{width:min(100%,60dvh)}.cl-head{font-size:16px}#party :is(.cl-picks,.cl-facts) button{min-height:40px;font-size:15px;padding:5px 10px}#party .cl-tools button{width:32px;height:32px}
.cl-wheel{grid-template-columns:auto auto;gap:8px 28px}.cl-wheel .spin{width:80dvh;grid-row:1/3}.cl-cup h2{font-size:30px}}
`;
const Game = {
    id: '', s: null, no: 0, ends: 0, ui: null, big: null, mine: null, queue: [], sending: false, out: new Set(), cam: null, seated: 0,
    get G() { return PartyGame.now?.club ? PartyGame.now : null; },
    me() { return Party.n; }, playing() { const G = this.G; return Boolean(G?.here && G.phase === 'play' && this.s?.live.includes(Party.n)); },
    left() { return Math.max(0, (this.ends - now()) / 1000); },
    /* ---------- from the room ---------- */
    hear(G, old) {
        const d = G.club, before = this.no === G.no ? this.s : null, fresh = this.no !== G.no; this.no = G.no; this.id = G.id; this.s = d; this.ends = G.phase === 'play' ? now() + d.left : G.ends; if (fresh) { this.out.clear(); this.seated = 0; this.mine = null; this.lines = []; this.queue = []; }
        if (Party.stage !== 'in') return;
        if (!G.in.includes(Party.n)) return; // came in the middle of a game that cannot be joined: they watch
        if (!G.here) this.arrive(G);
        if (G.phase !== 'play') { this.intro(G); return; }
        if (!before || before.phase === 'ready') { this.big?.remove(); this.big = null; this.stage(); }
        const turned = !before || before.phase !== d.phase || before.round !== d.round; if (turned) this.turn(before, d);
        this.each(d, before); PartyGame.draw();
    },
    arrive(G) {
        G.here = true; Party.closeSheet(); Wheel.close(); Party.chat.hidden = true; document.activeElement?.blur?.(); if (K.me.pact) Party.play(K.me, 'stop'); document.body.classList.add('pt-gaming', 'cl-' + G.id); podium && (podium.visible = false);
        this.cam ??= { d: Cam.distT, p: Cam.pitch }; if (ROW.includes(G.id) || G.id === 'bar') document.body.classList.add('cl-fixed'); else { Cam.distT = G.id === 'still' ? 4.2 : 5.6; Cam.pitch = G.id === 'still' ? .3 : .56; }
        this.home(G); Club.sync(); PartyGame.panel();
    },
    /** where everybody stands when it begins */
    home(G) {
        const i = Math.max(0, G.in.indexOf(Party.n)), k = G.in.length; let x, z, h;
        if (ROW.includes(G.id)) [x, z, h] = [(i - (k - 1) / 2) * .92, .9, 0]; else if (G.id === 'still') [x, z, h] = [(i - (k - 1) / 2) * 1.1, 6.6, Math.PI];
        else if (G.id === 'bar') { const a = Math.PI / 2 + (i - (k - 1) / 2) * -.17; [[x, z], h] = [round(a, 5.7), a]; }
        else { const a = i / k * TAU + .3, r = G.id === 'chairs' ? 3.6 : 2.95; [[x, z], h] = [round(a, r), a + Math.PI]; }
        this.go(x, z, h);
    },
    go(x, z, h) { const [u, v] = out(x, z); PartyGame.place(u, v, AT.a + h); },
    intro(G) {
        if (this.big?.dataset.no === String(G.no)) return; this.big?.remove(); const b = this.big = el('div', 'cl-intro'); b.dataset.no = G.no; b.append(el('h2', '', PartyGame.list[G.id][0]), el('p', '', RULE[G.id][0]), el('b')); Party.root.append(b); Floor.set('dance'); cue.good();
    },
    /** the buttons, the paper, the glass: what this game needs on the screen */
    stage() {
        this.ui?.remove(); this.ui = null; const id = this.id, box = (...c) => { this.ui = el('div', 'cl-ui ' + c.join(' ')); Party.root.append(this.ui); return this.ui; };
        this.call = null; if (['color', 'still', 'chairs', 'gift', 'crown', 'fall', 'paint'].includes(id)) { this.call = el('div', 'cl-call'); this.call.setAttribute('role', 'status'); this.call.hidden = true; box('cl-top').append(this.call); }
        if (id === 'beat') this.beatStage(box('cl-low')); if (id === 'repeat') this.moveStage(box('cl-low')); if (id === 'bar') this.barStage(box('cl-low', 'cl-barui')); if (id === 'draw' || id === 'lie') box('cl-card');
        if (id === 'fall') say('Зогсолтгүй гүйгээрэй!', 2600);
    },
    shout(text, kind = '', col) { const c = this.call; if (!c) return; c.hidden = !text; c.textContent = text; c.className = 'cl-call ' + kind; c.style.setProperty('--c', col === undefined ? '' : css(col)); if (text && c.animate && !K.calm()) c.animate([{ transform: 'scale(.7)' }, { transform: 'scale(1.06)', offset: .6 }, { transform: 'scale(1)' }], { duration: 260 }); },
    /** a new half of the round */
    turn(old, d) {
        const id = this.id, live = d.live.includes(Party.n), set = (m, o) => Floor.set(m, o);
        if (id === 'fall') { if (d.phase === 'play') { set('dance'); for (const n of d.gone) Floor.drop(n, 0); if (old?.phase === 'rest') { this.back(); say('Хоёр дахь тойрог!', 2200); } } }
        else if (id === 'color') {
            Song.quiet(d.phase !== 'run'); if (d.phase === 'run') { set('map', { map: d.map, call: -1 }); this.shout('Бүжиглэ!'); }
            else { if (Floor.map !== d.map) set('map', { map: d.map }); Floor.call = d.call; const [name, c] = NAMED[d.call]; if (d.phase === 'call') { this.shout(name + '!', 'color', c); mgSnd(81, .45, .4); } else { Floor.map.split('').forEach((v, i) => { if (+v !== d.call) Floor.drop(i, 0); }); this.shout(''); } }
        } else if (id === 'paint') { set('paint', { own: { ...d.own }, star: d.star }); this.tally(); }
        else if (id === 'still') {
            const look = d.phase === 'look'; Song.quiet(d.phase !== 'go'); DJ.back = d.phase === 'go' ? 1 : 0; Floor.set('dance', { wash: look ? 0xff2f3f : d.phase === 'turn' ? 0xffb52e : 0x2fc46a }); this.shout(look ? 'Бүү хөдөл!' : d.phase === 'turn' ? 'Зогс!' : 'Урагш!', look ? 'stop' : d.phase === 'turn' ? 'wait' : 'go'); if (d.phase === 'turn') cue.bad();
        } else if (id === 'beat') this.beatBegin(d); else if (id === 'repeat') this.moveTurn(d);
        else if (id === 'chairs') {
            Song.quiet(d.phase !== 'music'); if (d.phase === 'music') { this.stand(); set('dance'); { const p = K.me.root.position, [x, z] = inn(p.x, p.z), h = Math.atan2(x, z), [u, v] = round(h, 3); if (live && Math.hypot(x, z) < 2.45) this.go(u, v, h + Math.PI); } /* up from the chair and out of the ring */ stools.forEach((g, i) => { const c = d.chairs[i]; g.visible = Boolean(c); if (c) g.position.set(c.x, .06, c.z); }); this.shout(live ? 'Тойрч бүжиглээрэй' : ''); }
            else if (d.phase === 'sit') { this.shout('Суу!', 'stop'); mgSnd(84, .5, .4); } else this.shout('');
        } else if (id === 'gift') { if (d.phase === 'pass') { set('dance', { wash: 0xff8a4a }); this.hold(d.by); } }
        else if (id === 'draw') this.drawTurn(d); else if (id === 'lie') this.lieTurn(d);
    },
    /** every word of the room about the game */
    each(d, old) {
        const id = this.id; if (id === 'gift') this.hold(d.phase === 'pass' ? d.by : 0); if (id === 'crown') { this.crownTo(d.by, d.at); if (!old) { Floor.set('dance', { wash: 0xffb52e }); this.shout('Титмийг ав!', 'go'); } }
        if (id === 'chairs' && d.phase !== 'music') for (const [i, n] of Object.entries(d.by)) this.sit(n, +i);
        if (id === 'draw') this.drawEach(d); if (id === 'lie') this.lieEach(d); if (id === 'bar' && !old) this.barDraw();
    },
    news(no, list) {
        if (this.G?.no !== no || !this.G.here) return; const mine = n => n === Party.n;
        for (const [k, d] of list) {
            if (k === 'tile') Floor.drop(...d);
            else if (k === 'fell') { this.out.add(d); const A = body(d); if (A) { Club.low.set(A, now()); Party.play(A, 'cheer'); } cue.bad(); if (mine(d)) { say('Унлаа! Одоо найзуудаа дэмжээрэй', 3000); navigator.vibrate?.(90); setTimeout(() => { Club.low.delete(K.me); this.aside(); }, 700); } else say(`${nm(d)} уналаа`, 1800); }
            else if (k === 'out') { this.out.add(d); if (mine(d)) { say(this.id === 'chairs' ? 'Сандал үлдсэнгүй! Дараагийн удаа амжаарай' : 'Энэ удаа ийм л байна. Дэмжээрэй!', 3000); if (!ROW.includes(this.id)) setTimeout(() => this.aside(), 1500); } else say(`${nm(d)} хасагдлаа`, 1800); }
            else if (k === 'paint') { for (const [t, n] of d) Floor.own[t] = n; this.tally(); }
            else if (k === 'star') { Floor.star = d.t; if (d.t >= 0) say('Од гарлаа!', 1500); else if (d.n) { say(mine(d.n) ? 'Од таных!' : `${nm(d.n)} од авлаа`, 1500); cue.good(); } }
            else if (k === 'back') { const A = body(d); if (A) Party.play(A, 'laugh'); if (mine(d)) { cue.bad(); say('Хөдөлчихлөө! Эхнээсээ', 1800); this.home(this.G); } else say(`${nm(d)} хөдөлчихлөө`, 1500); }
            else if (k === 'lap') { const A = body(d); if (A) Party.play(A, 'cheer'); cue.win(); Bits.burst(0, 1.6, -3, 50); if (mine(d)) { say('Хүрлээ! Дахиад нэг оноо аваарай', 2200); this.home(this.G); } else say(`${nm(d)} DJ-д хүрлээ!`, 1800); this.s.score[d] = (this.s.score[d] || 0) + 1; PartyGame.draw(); }
            else if (k === 'score') { const { run, ...score } = d; this.runs = {}; for (const n in score) if (score[n] > (this.s.score[n] || 0)) this.runs[n] = 1; Object.assign(this.s.score, score); PartyGame.draw(); }
            else if (k === 'move') { const A = body(d.n); if (A && !mine(d.n)) this.dance(A, d.i); if (d.all && !mine(d.n)) say(`${nm(d.n)} дууслаа`, 1200); }
            else if (k === 'sat') { this.sit(d.n, d.i); mgSnd(72, .3, .15); }
            else if (k === 'crown') { this.crownTo(d, this.s.at); if (d) { cue.good(); say(mine(d) ? 'Титэм таных! Зугтаарай!' : `Титэм ${nm(d)}-д байна`, 1500); this.shout(mine(d) ? 'Зугт!' : 'Бариад ав!', mine(d) ? 'go' : 'wait'); } }
            else if (k === 'give') { this.hold(d); mgSnd(74, .4, .15); if (mine(d)) { navigator.vibrate?.(60); } }
            else if (k === 'heat') this.heat = d;
            else if (k === 'boom') { this.out.add(d); const A = body(d), p = A?.root.position; this.hold(0); if (p) { const [x, z] = inn(p.x, p.z); Bits.burst(x, 1.3, z, 110, 5); Party.play(A, 'hit'); } mgSnd(36, .8, .9); mgSnd(43, .6, .7); this.shout('БҮМ!', 'stop'); if (mine(d)) { navigator.vibrate?.([80, 40, 120]); setTimeout(() => this.aside(), 1500); } say(mine(d) ? 'Таны гарт дэлбэрлээ!' : `${nm(d)}-ийн гарт дэлбэрлээ!`, 2400); }
            else if (k === 'pour') this.barNews(d); else if (k === 'ink') { this.lines.push(d); this.stroke(d); } else if (k === 'wipe') { this.lines = []; this.wipe(); }
            else if (k === 'guess') { if (d.right) { cue.good(); if (!mine(d.n)) say(`${nm(d.n)} таалаа!`, 1500); } else if (mine(d.n)) cue.bad(); }
        }
    },
    secret(d) { if (d.no !== this.no) return; this.own = d; if (this.id === 'draw') this.drawEach(this.s); if (this.id === 'lie' && d.vote !== undefined) { this.mine = d.vote; this.lieEach(this.s); } },
    /* ---------- walking in a game ---------- */
    pace() { const G = this.G; if (!G?.here) return 0; const v = RULE[G.id]?.[1] || 0; if (G.id === 'crown' && this.s?.by === Party.n) return v * .88; if (G.id === 'gift' && this.s?.by === Party.n) return v * 1.1; return v; },
    still() { const G = this.G; if (!G?.here) return Boolean(podium?.visible); return ROW.includes(G.id) || G.id === 'bar' || Boolean(this.seated) || Club.low.has(K.me) || (G.phase === 'ready' && G.id === 'still'); },
    /** out of the round, or before the music stops: the floor is for the others */
    may(u, v, r) { const G = this.G; if (podium?.visible && Math.abs(u) < 1.9 && Math.abs(v + 1.1) < .75) return false; if (!G?.here || G.phase !== 'play') return true; if (this.out.has(Party.n) && !ROW.includes(G.id) && G.id !== 'bar') return r > 4.95; if (G.id === 'chairs' && this.s.phase === 'music') return r > 2.35 && r < 4.7; return true; },
    aside() { if (!this.G?.here || !this.out.has(Party.n)) return; this.stand(); const p = K.me.root.position, [x, z] = inn(p.x, p.z), a = Math.atan2(x, z), q = Math.abs(wrapA(a - Math.PI)) < .7 ? a + 1.2 : a, [u, v] = round(Math.abs(wrapA(q - Math.PI / 2)) < .1 ? q - .3 : q, 5.3); this.go(u, v, Math.atan2(-u, -v)); },
    back() { this.out.clear(); this.home(this.G); },
    hold(n) { if (!giftBox) return; for (const o of all()) o.A.holding = o.n === n && this.id === 'gift'; this.holder = n; this.s.by = n; if (n) { const me = n === Party.n; this.shout(me ? 'Дамжуул!' : 'Зугт!', me ? 'stop' : 'go'); } giftBox.visible = Boolean(n); },
    crownTo(n, at) { this.s.by = n; const A = n ? body(n) : null; if (this.crownOf === (A || 0) && crownBig.visible) return; this.crownOf = A || 0; crownBig.removeFromParent(); if (A) { wear(crownBig, A); } else { scene.add(crownBig); crownBig.scale.setScalar(2.4); crownBig.rotation.set(0, 0, 0); const [x, z] = out(at.x, at.z); crownBig.position.set(x, AT.F + .9, z); } crownBig.visible = true; },
    sit(n, i) { const A = body(n), c = this.s.chairs?.[i]; if (!A || !c || A.onChair) return; A.onChair = true; const h = AT.a + Math.atan2(c.x, c.z || .001), [x, z] = out(c.x, c.z); if (A === K.me) { this.seated = 1; PartyGame.place(x, z, h); cue.good(); } else { const o = Party.people.get(n); if (o) o.chair = { x, z, h, s: 0 }; } },
    stand() { this.seated = 0; for (const o of all()) { o.A.onChair = false; o.chair = null; } },
    tally() { const c = {}; for (const n of Object.values(Floor.own)) c[n] = (c[n] || 0) + 1; for (const n of this.G.in) this.s.score[n] = c[n] || 0; PartyGame.draw(); },
    dance(A, i) { A.pact = { id: 'm' + i, t: 0, end: .5 }; },
    /* ---------- to the room, in order, several together on a slow line ---------- */
    send(m) { this.queue.push(m); if (!this.sending) this.flush(); },
    async flush() { this.sending = true; const no = this.no; while (this.queue.length && this.no === no) await Party.send({ t: 'c', list: this.queue.splice(0, 12) }); this.sending = false; if (this.queue.length) this.flush(); },
    /* ---------- «Бүжгийн тулаан» ---------- */
    lanes(box, press) { const row = el('div', 'cl-lanes'); this.pads = [2, 1, 0, 3].map(i => { const b = el('button', 'cl-pad'); b.innerHTML = arrow(i); b.style.setProperty('--c', css(WAYCOL[i])); b.setAttribute('aria-label', WAYS[i]); b.onpointerdown = e => { e.preventDefault(); press(i); }; b.onclick = e => { if (!e.detail) press(i); }; b.oncontextmenu = e => e.preventDefault(); b.dataset.i = i; row.append(b); return b; }); box.append(row); return row; },
    pad(i) { const b = this.pads?.find(q => +q.dataset.i === i); if (!b) return; b.classList.add('on'); clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove('on'), 130); },
    beatStage(box) { const c = this.track = el('canvas', 'cl-track'); c.setAttribute('aria-hidden', 'true'); this.judge = el('div', 'cl-judge'); box.append(c, this.judge); this.lanes(box, i => this.beatHit(i)); },
    beatBegin(d) { const total = (d.notes[d.notes.length - 1][0] + 12) * SIX + 1500; this.t0 = this.ends - total; Song.quiet(false); Song.anchor(this.t0); this.notes = d.notes.map(([s, l], i) => ({ i, at: this.t0 + s * SIX, l, done: now() - this.t0 > s * SIX })); this.combo = 0; Floor.set('dance'); },
    beatHit(l) {
        this.pad(l); if (this.id !== 'beat' || !this.notes || !this.playing()) return; const T = now(); this.dance(K.me, l); let best = null; for (const n of this.notes) if (!n.done && n.l === l && Math.abs(n.at - T) < 210 && (!best || n.at < best.at)) best = n; if (!best) return;
        best.done = true; const off = Math.abs(best.at - T), q = off < 75 ? 3 : off < 135 ? 2 : 1; best.q = q; this.combo++; this.word(['', 'Болж байна', 'Сайн!', 'Гоё!'][q] + (this.combo > 4 ? ` ×${this.combo}` : ''), q); this.send({ hit: best.i, q }); if (this.combo % 10 === 0) { const [x, z] = inn(K.me.root.position.x, K.me.root.position.z); Bits.burst(x, 1.8, z, 24, 2.5); }
    },
    word(t, q) { const j = this.judge; if (!j) return; j.textContent = t; j.dataset.q = q; if (j.animate) j.animate([{ opacity: 1, transform: 'scale(1.15)' }, { opacity: 1, transform: 'scale(1)', offset: .3 }, { opacity: 0 }], { duration: 620, fill: 'forwards' }); },
    beatFrame() {
        const c = this.track, g = c?.getContext('2d'); if (!g || !this.notes) return; const w = c.clientWidth, h = c.clientHeight, k = Math.min(2, devicePixelRatio || 1); if (c.width !== Math.round(w * k)) { c.width = Math.round(w * k); c.height = Math.round(h * k); } g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h);
        const T = now(), lane = w / 4, y0 = h - 24, span = 1500, order = [2, 1, 0, 3], beat = 1 - beatAt() % 1; for (let i = 0; i < 4; i++) { g.fillStyle = `rgba(255,255,255,${i % 2 ? .05 : .09})`; g.fillRect(i * lane, 0, lane, h); } g.fillStyle = `rgba(255,226,170,${.55 + .4 * beat})`; g.fillRect(0, y0 - 2, w, 4);
        for (const n of this.notes) {
            const d = n.at - T; if (d <= 0 && !n.danced) { n.danced = 1; if (d > -300) for (const o of all()) if (o.A !== K.me && this.runs?.[o.n]) this.dance(o.A, n.l); } if (!n.done && d < -210) { n.done = true; n.q = 0; if (this.combo > 4) this.word('Алдлаа', 0); this.combo = 0; } if (n.done || d > span || d < -250) continue; const x = (order.indexOf(n.l) + .5) * lane, y = y0 * (1 - d / span), r = Math.min(20, lane * .32);
            g.fillStyle = css(WAYCOL[n.l]); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.save(); g.translate(x, y); g.rotate([0, Math.PI, -Math.PI / 2, Math.PI / 2][n.l]); g.strokeStyle = '#1c0d14'; g.lineWidth = 3; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(0, r * .5); g.lineTo(0, -r * .5); g.moveTo(-r * .42, -r * .08); g.lineTo(0, -r * .5); g.lineTo(r * .42, -r * .08); g.stroke(); g.restore();
        }
    },
    /* ---------- «Давтаад бүжиглэ» ---------- */
    moveStage(box) { this.tape = el('div', 'cl-tape'); this.tape.setAttribute('role', 'status'); box.append(this.tape); this.lanes(box, i => this.movePress(i)); },
    moveTurn(d) { const box = this.ui; if (!box) return; if (d.phase === 'show') { this.seq = d.seq; this.pace0 = (Math.max(1, this.ends - now()) - 900) / d.seq.length; this.t0 = this.ends - 900 - this.pace0 * d.seq.length; this.shown = -1; this.mine = []; this.tape.textContent = 'Хараарай…'; } else if (d.phase === 'do') { this.mine = []; this.dots(d.of); cue.tick(); } box.classList.toggle('watch', d.phase !== 'do' || !d.live.includes(Party.n)); },
    dots(n) { this.tape.replaceChildren(...Array.from({ length: n }, (_, i) => { const s = el('i', this.mine[i] === undefined ? '' : 'on'); if (this.mine[i] !== undefined) { s.innerHTML = arrow(this.mine[i]); s.style.setProperty('--c', css(WAYCOL[this.mine[i]])); } return s; })); },
    movePress(i) { const d = this.s; if (this.id !== 'repeat' || d.phase !== 'do' || !this.playing() || this.wrong || this.mine.length >= d.of) return; this.pad(i); this.dance(K.me, i); this.mine.push(i); this.send({ move: i }); mgSnd([84, 72, 76, 79][i], .4, .25); this.dots(d.of); if (this.seq && this.seq[this.mine.length - 1] !== i) { this.wrong = true; cue.bad(); this.tape.textContent = 'Өөр хөдөлгөөн байлаа'; } else if (this.mine.length === d.of) { cue.good(); this.tape.append(el('b', '', 'Зөв!')); } },
    moveFrame() { const d = this.s; if (d.phase !== 'show') return; this.wrong = false; const i = Math.floor((now() - this.t0) / this.pace0); if (i < 0 || i === this.shown || i >= this.seq.length) return; this.shown = i; const m = this.seq[i]; this.pad(m); mgSnd([84, 72, 76, 79][m], .4, .25); for (const o of all()) if (d.live.includes(o.n)) this.dance(o.A, m); this.tape.textContent = WAYS[m]; },
    /* ---------- «Бармен» ---------- */
    barStage(box) { this.order = el('div', 'cl-order'); this.glass = el('div', 'cl-glass'); const row = el('div', 'cl-pours'); POUR.forEach(([name, c], i) => { const b = el('button', '', name); b.style.setProperty('--c', css(c)); b.onpointerdown = e => { e.preventDefault(); this.pour(i); }; b.onclick = e => { if (!e.detail) this.pour(i); }; row.append(b); }); box.append(this.order, row); this.at = this.s.at[Party.n] || [0, 0]; this.barDraw(); },
    pour(i) { const o = this.s?.orders?.[this.at[0]]; if (!o || !this.playing()) return; const right = o.seq[this.at[1]] === i; this.send({ pour: i }); if (!right) { this.at = [this.at[0], 0]; cue.bad(); navigator.vibrate?.(60); this.order.animate?.([{ transform: 'translateX(-7px)' }, { transform: 'translateX(7px)' }, { transform: 'none' }], { duration: 180 }); } else if (this.at[1] + 1 === o.seq.length) { this.at = [this.at[0] + 1, 0]; cue.win(); Party.play(K.me, 'cheer'); } else { this.at = [this.at[0], this.at[1] + 1]; mgSnd(70 + this.at[1] * 3, .35, .2); } this.barDraw(); },
    barDraw() { const o = this.s?.orders?.[this.at?.[0]]; if (!this.order || !o) return; const g = el('div', 'cl-glass'); o.seq.slice(0, this.at[1]).forEach(v => { const l = el('i'); l.style.background = css(POUR[v][1]); l.style.height = 100 / o.seq.length + '%'; g.append(l); }); const list = el('div', 'seq'); o.seq.forEach((v, i) => { const s = el('span', i < this.at[1] ? 'done' : i === this.at[1] ? 'next' : '', POUR[v][0]); s.style.setProperty('--c', css(POUR[v][1])); list.append(s); }); const t = el('div', 'txt'); t.append(el('b', '', DRINK[o.name]), list); this.order.replaceChildren(g, t); },
    barNews(d) { this.s.score[d.n] = d.score; this.s.at[d.n] = d.at; if (d.full && d.n !== Party.n) { const A = body(d.n); if (A) Party.play(A, 'cheer'); } if (d.n === Party.n && !this.queue.length && !this.sending) { this.at = d.at; this.barDraw(); } if (d.full) PartyGame.draw(); },
    /* ---------- «Зураад таалга» ---------- */
    drawTurn(d) {
        const box = this.ui; if (!box) return; if (d.phase === 'told') { this.drawEach(d); return; } this.own = this.own?.word && d.by === Party.n && d.list.includes(this.own.word) ? this.own : null; this.lines = d.ink.slice(); this.col = 0; const mine = d.by === Party.n;
        const c = this.paper = el('canvas', 'cl-paper'); c.width = c.height = 600; this.head = el('p', 'cl-head'); this.head.setAttribute('role', 'status'); this.picks = el('div', 'cl-picks'); box.replaceChildren(this.head, c, this.picks); this.wipe(); for (const l of this.lines) this.stroke(l);
        if (mine) {
            const tools = el('div', 'cl-tools'); INK.forEach((v, i) => { const b = el('button', i ? '' : 'on'); b.style.background = css(v); b.setAttribute('aria-label', i === 6 ? 'Баллуур' : `Өнгө ${i + 1}`); b.onclick = () => { this.col = i; for (const q of tools.children) q.classList.toggle('on', q === b); }; tools.append(b); }); const x = el('button', 'wipe', 'Арилгах'); x.onclick = () => { this.lines = []; this.wipe(); this.send({ wipe: 1 }); }; tools.append(x); this.picks.replaceWith(tools);
            let pen = null, pts = [], sent = 0; const at = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top].map((v, i) => clamp(Math.round(v / (i ? r.height : r.width) * 1000), 0, 1000)); }, flush = () => { if (pts.length < 4) return; this.send({ ink: pts, c: this.col }); pts = pts.slice(-2); sent = now(); };
            c.onpointerdown = e => { e.preventDefault(); try { c.setPointerCapture(e.pointerId); } catch { } pen = e.pointerId; const p = at(e); pts = [...p, ...p]; this.stroke({ c: this.col, p: pts }); }; c.onpointermove = e => { if (e.pointerId !== pen) return; const p = at(e), q = pts.slice(-2); if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 6) return; pts.push(...p); this.stroke({ c: this.col, p: [...q, ...p] }); if (now() - sent > 180 || pts.length > 180) flush(); }; c.onpointerup = c.onpointercancel = e => { if (e.pointerId === pen) { flush(); pen = null; } };
        } else if (d.live.includes(Party.n)) for (const w of d.list) { const b = el('button', '', w); b.onclick = () => { b.disabled = true; this.send({ guess: w }); }; this.picks.append(b); }
        this.drawEach(d);
    },
    drawEach(d) { if (!this.head || d.phase === 'write') return; const mine = d.by === Party.n, tries = this.own?.tries || [], right = d.right.includes(Party.n); this.head.textContent = d.phase === 'told' ? `Үг нь «${d.word}»` : mine ? (this.own?.word ? `Үүнийг зураарай: ${this.own.word}` : 'Бэлдээрэй…') : right ? 'Таалаа! Бусдыгаа хүлээе' : `${nm(d.by)} зурж байна. Юу вэ?`; if (!mine) for (const b of this.picks.children) { const t = b.textContent; b.disabled = d.phase === 'told' || right || tries.length >= 2 || tries.includes(t); b.className = d.phase === 'told' ? (t === d.word ? 'right' : '') : right && tries[tries.length - 1] === t ? 'right' : tries.includes(t) ? 'wrong' : ''; } },
    wipe() { const c = this.paper; if (!c) return; const g = c.getContext('2d'); g.fillStyle = css(INK[6]); g.fillRect(0, 0, c.width, c.height); },
    stroke({ c, p }) { const k = this.paper; if (!k) return; const g = k.getContext('2d'), q = k.width / 1000; g.strokeStyle = css(INK[c] ?? INK[0]); g.lineWidth = c === 6 ? 44 : 9; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(p[0] * q, p[1] * q); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i] * q + .01, p[i + 1] * q); g.stroke(); },
    /* ---------- «Хоёр үнэн, нэг худал» ---------- */
    lieTurn(d) {
        const box = this.ui; if (!box) return; this.head = el('p', 'cl-head'); this.head.setAttribute('role', 'status');
        if (d.phase === 'write') {
            if (d.wrote.includes(Party.n)) { this.lieEach(d); return; } const f = el('form', 'cl-form'), hint = ['Жишээ: Би тэмээ унаж үзсэн', 'Жишээ: Би гурван хэлээр ярьдаг', 'Жишээ: Би амьд луутай тааралдсан'], go = el('button', 'pt-go', 'Бэлэн'); let wrong = -1; const rows = hint.map((t, i) => { const r = el('div'), q = el('input'), b = el('button', '', 'Худал'); q.maxLength = 70; q.placeholder = t; q.setAttribute('aria-label', `${i + 1}-р зүйл`); q.autocomplete = 'off'; q.oninput = ready; b.setAttribute('aria-pressed', 'false'); b.onclick = () => { wrong = i; rows.forEach((o, k) => { o.b.classList.toggle('on', k === i); o.b.setAttribute('aria-pressed', String(k === i)); }); ready(); }; r.append(q, b); f.append(r); return { q, b }; });
            function ready() { go.disabled = wrong < 0 || rows.some(o => !o.q.value.trim()); } go.type = 'submit'; go.disabled = true; f.append(go); this.head.textContent = 'Гурван зүйл бичээд, аль нь худал болохыг тэмдэглэ'; f.onsubmit = e => { e.preventDefault(); if (go.disabled) return; go.disabled = true; this.send({ facts: rows.map(o => o.q.value.trim()), lie: wrong }); document.activeElement?.blur?.(); box.replaceChildren(this.head); this.head.textContent = 'Бичлээ. Найзуудаа хүлээе'; }; box.replaceChildren(this.head, f); return;
        }
        if (d.phase === 'vote') { this.mine = null; this.picks = el('div', 'cl-facts'); d.facts.forEach((t, i) => { const b = el('button', '', t); b.onclick = () => { if (this.s.phase !== 'vote' || this.s.by === Party.n) return; this.mine = i; this.send({ vote: i }); mgSnd(72, .3, .2); this.lieEach(this.s); }; this.picks.append(b); }); box.replaceChildren(this.head, this.picks); const A = body(d.by); if (A) Party.play(A, 'wave'); cue.tick(); }
        this.lieEach(d); if (d.phase === 'told') { const got = d.votes[Party.n]; if (d.by === Party.n) say(Object.values(d.votes).some(v => v !== d.lie) ? 'Та найзаа хуурлаа!' : 'Бүгд таачихлаа!', 3000); else if (got !== undefined) { if (got === d.lie) { cue.win(); say('Зөв олсон!', 2400); } else { cue.bad(); say('Хуурагдлаа!', 2400); } } }
    },
    lieEach(d) {
        if (!this.head) return; if (d.phase === 'write') { if (d.wrote.includes(Party.n)) { this.head.textContent = `Бичлээ. Найзуудаа хүлээе (${d.wrote.length}/${d.live.length})`; if (!this.head.isConnected) this.ui.replaceChildren(this.head); } return; }
        const told = d.phase === 'told', mine = d.by === Party.n; this.head.textContent = told ? (mine ? 'Таны худал энэ байлаа' : `${nm(d.by)}-ийн худал энэ байлаа`) : mine ? 'Таны тухай таамаглаж байна…' : `${nm(d.by)}: аль нь худал вэ?`; if (!this.picks) return;
        [...this.picks.children].forEach((b, i) => { b.disabled = told || mine; b.className = told ? (i === d.lie ? 'lie' : 'true') : this.mine === i ? 'on' : ''; let s = b.querySelector('small'); const who = told ? Object.entries(d.votes).filter(([, v]) => v === i).map(([n]) => nm(+n)).join(', ') : ''; if (who) { if (!s) { s = el('small'); b.append(s); } s.textContent = who; } else s?.remove(); });
    },
    /* ---------- the screen ---------- */
    key(e) { const G = this.G; if (!G?.here || !(e.code in KEY) || e.repeat) return false; if (G.id === 'beat') this.beatHit(KEY[e.code]); else if (G.id === 'repeat') this.movePress(KEY[e.code]); else return false; return true; },
    unit: { fall: v => `${v}`, color: v => `${v} тойрог`, paint: v => `${v} хавтан`, still: v => `${v} удаа`, beat: v => `${v}`, repeat: v => `${v} тойрог`, chairs: v => `${v} тойрог`, crown: v => `${Math.round(v)} сек`, gift: v => `${v} тойрог`, bar: v => `${v} ундаа`, draw: v => `${v} оноо`, lie: v => `${v} оноо` },
    chips() {
        const G = this.G, d = this.s; if (!G || !PartyGame.chips) return; const id = G.id, cut = ['fall', 'color', 'repeat', 'chairs', 'gift'].includes(id), list = [...G.in]; if (!cut) list.sort((a, b) => (d.score[b] || 0) - (d.score[a] || 0) || a - b);
        PartyGame.chips.replaceChildren(...list.map(n => { const c = el('span', (n === Party.n ? 'me' : '') + (d.live.includes(n) || G.phase === 'ready' ? '' : ' off'), nm(n)); if (id === 'paint') { const i = el('i'); i.style.background = css(seat(n)); c.prepend(i); } if (G.phase === 'play' && !cut) c.append(el('b', '', String(id === 'crown' ? Math.round(d.score[n] || 0) : d.score[n] || 0))); if (id === 'draw' && d.by === n) c.append(el('b', '', '✎')); if (id === 'lie' && d.by === n && d.phase !== 'write') c.append(el('b', '', '?')); return c; }));
    },
    tick(dt) {
        const G = this.G; if (!G?.here || Party.stage !== 'in') return; const d = this.s, ready = G.phase === 'ready', s = Math.ceil(this.left()), text = ready || !['color', 'still', 'chairs', 'gift', 'fall'].includes(G.id) ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '';
        if (PartyGame.clock.textContent !== text) { PartyGame.clock.textContent = text; PartyGame.clock.classList.toggle('late', !ready && s <= 10); if (ready && this.big) this.big.lastChild.textContent = s || ''; if (s > 0 && s <= 3) cue.tick(); }
        if (ready) { PartyGame.say(''); return; }
        PartyGame.say({ color: `${d.round}-р тойрог`, repeat: `${d.round}-р тойрог`, chairs: `${d.round}-р тойрог`, gift: `${d.round}-р тойрог`, fall: `${d.round}/${G.in.length > 1 ? 2 : 1}-р тойрог`, draw: `Зураг ${d.round}/${d.of}`, lie: d.phase === 'write' ? '' : `${d.round}/${d.of}`, crown: s <= 15 ? 'Одоо секунд бүр хоёр дахин!' : '' }[G.id] || '');
        if (G.id === 'beat') this.beatFrame(); else if (G.id === 'repeat') this.moveFrame();
        else if (G.id === 'gift' && giftBox.visible) { const A = body(this.holder); if (A) { const p = A.root.position, h = A.heading, q = 3 + (this.heat || 0) * 5, T = now() / 1000; giftBox.position.set(p.x + Math.sin(h) * .42, p.y + 1.02, p.z + Math.cos(h) * .42); giftBox.rotation.set(0, h, Math.sin(T * q * 3) * .05 * (1 + (this.heat || 0))); giftBox.scale.setScalar(1 + Math.max(0, Math.sin(T * q * 2)) * .06 * (1 + (this.heat || 0))); if (T - (this.tock || 0) > [.8, .5, .28, .15][this.heat || 0]) { this.tock = T; mgSnd(90, .16, .06); } } }
        else if (G.id === 'crown') { if (!this.s.by && crownBig.parent === scene) { crownBig.rotation.y += dt * 1.5; crownBig.position.y = AT.F + .9 + Math.sin(now() / 400) * .08; } }
        if (starMark) { const t = G.id === 'paint' ? Floor.tiles[Floor.star] : null; starMark.visible = Boolean(t); if (t) { starMark.position.set(t.x, .8 + Math.sin(now() / 300) * .07, t.z); starMark.rotation.y += dt * 2.4; } }
        if (this.call) this.call.classList.toggle('low', this.id === 'color' && d.phase === 'call' && s <= 1);
    },
    /** the games where nobody walks are seen from one place */
    view(pos, look) {
        const G = this.G, half = Math.tan(K.lens() * Math.PI / 360), wide = half * K.camera.aspect, set = (x, y, z, u, v, w) => { const [a, b] = out(x, z), [c, d] = out(u, w); pos.set(a, y + AT.F, b); look.set(c, v + AT.F, d); K.setLens(Math.min(74, Math.max(K.lens(), need))); return true; }; let need = 0; const fit = (w, far) => { need = 2 * Math.atan(w / 2 / far / K.camera.aspect) * 180 / Math.PI; };
        if (podium?.visible && !G) { const far = clamp(3.6 / 2 / wide, 3.4, 8); return set(0, 1.9, -1 + far, 0, 1.25 - (K.camera.aspect < .8 ? .2 : 0), -1.1); }
        if (!G?.here) return false; const k = G.in.length;
        if (ROW.includes(G.id)) { const far = clamp(Math.max(((k - 1) * .92 + .9) / 2 / wide, 1.6 / half), 2.6, 7.4), down = G.id === 'draw' || G.id === 'lie' ? .5 : .42, tall = K.camera.aspect < 1; fit((k - 1) * .92 + .95, far); return set(0, 1.7, .9 + far, 0, 1.15 - (tall ? far * half * down : .25), .9); }
        if (G.id === 'bar') { const far = clamp(Math.max(((k - 1) * .95 + 1) / 2 / wide, 1.5 / half), 2.8, 7.2), tall = K.camera.aspect < 1; fit((k - 1) * .95 + 1, far); return set(5.7 - far, 2.1, 0, 6.2, 1.35 - (tall ? far * half * .36 : .2), 0); }
        return false;
    },
    clear() {
        this.ui?.remove(); this.big?.remove(); this.ui = this.big = this.call = this.paper = this.head = this.picks = this.order = this.track = this.tape = this.judge = this.pads = null; this.id && document.body.classList.remove('cl-' + this.id); document.body.classList.remove('cl-fixed'); this.stand(); this.id = ''; this.s = null; this.queue = []; this.own = null; this.notes = null; this.out.clear(); Song.quiet(false); Song.anchor(0); DJ.back = 0; Floor.set('dance');
        for (const o of all()) o.A.holding = false; if (giftBox) giftBox.visible = false; if (starMark) starMark.visible = false; if (crownBig) { crownBig.removeFromParent(); scene.add(crownBig); crownBig.visible = false; } this.crownOf = null; for (const g of stools || []) g.visible = false; if (this.cam) { Cam.distT = this.cam.d; Cam.pitch = this.cam.p; this.cam = null; }
    },
    /** who won, and what it brought */
    over(d) {
        const won = d.places[0] || [], alone = d.in.length < 2, unit = this.unit[d.id], card = Party.sheet(alone ? 'Дууслаа!' : won.length > 1 ? (won.length === d.in.length ? 'Тэнцлээ!' : `${places(won)} яллаа!`) : `${nm(won[0])} яллаа!`); let i = 1;
        for (const l of alone ? [d.in] : d.places) { for (const n of l) { const r = el('div', 'pt-rank' + (l === d.places[0] ? ' top' : '')); r.append(el('i', '', String(i)), el('span', '', nm(n)), el('small', '', unit(d.score[n] || 0)), el('b', '', d.got[n] ? `+${d.got[n]}` : '')); card.append(r); } i += l.length; }
        if (!alone) { for (const o of all()) if (won.includes(o.n)) Party.play(o.A, 'cheer'); cue.win(); if (Club.inside) Bits.burst(0, 2.4, 0, 90, 4.5); } this.after(card, d.id);
    },
    after(card, id) {
        if (Cup.on) { card.append(el('p', 'say', Cup.last ? 'Одоо цомын эзнээ тодруулъя!' : `Үдшийн цом: ${Cup.s.at}/5 тоглолоо. Дараагийнх нь хүрдээр гарна.`)); const x = el('button', 'pt-plain', 'Цомыг зогсоох'); x.onclick = () => { Party.closeSheet(); Party.send({ t: 'cup-x' }); }; card.append(x); return; }
        const again = el('button', 'pt-go', 'Дахин тоглох'), spin = el('button', 'pt-plain', 'Азын хүрд эргүүлэх'), other = el('button', 'pt-plain', 'Өөр тоглоом'); again.onclick = () => { again.disabled = true; PartyGame.start(id); }; spin.onclick = () => Wheel.ask(); other.onclick = () => PartyGame.menu(); card.append(again, spin, other); Party.closer(card);
    }
};

/* ---------- the wheel of luck: the room has chosen, every phone turns to it ---------- */
const HUES = ['#c9384f', '#e8a83a', '#7a4fb0', '#2f8f7a', '#d9683a', '#3a6fc0'];
const Wheel = {
    box: null,
    async ask() { Party.closeSheet(); const r = await Party.send({ t: 'wheel' }); if (r !== 'ok') PartyGame.sorry(r); },
    turn({ id, ms }) {
        if (Party.stage !== 'in') return; this.close(); Party.closeSheet(); const ids = [...Object.keys(RULE), 'snow', 'sled'], n = ids.length, at = Math.max(0, ids.indexOf(id)), box = this.box = el('div', 'cl-wheel'), c = el('canvas'), name = el('p', '', ''), S = 640; box.setAttribute('role', 'status'); c.width = c.height = S; const g = c.getContext('2d'), a = TAU / n; g.translate(S / 2, S / 2);
        for (let i = 0; i < n; i++) { g.save(); g.rotate(i * a); g.fillStyle = HUES[i % 6]; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, S / 2 - 14, -a / 2, a / 2); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'right'; g.textBaseline = 'middle'; g.font = '600 25px "Golos Text", sans-serif'; g.fillText(PartyGame.list[ids[i]][0], S / 2 - 34, 0, S / 2 - 100); g.restore(); }
        g.lineWidth = 14; g.strokeStyle = '#e9bd62'; g.beginPath(); g.arc(0, 0, S / 2 - 9, 0, 7); g.stroke(); g.fillStyle = '#e9bd62'; g.beginPath(); g.arc(0, 0, 44, 0, 7); g.fill();
        const hold = el('div', 'spin'); hold.append(c, el('i')); box.append(el('h2', '', Cup.on ? `Үдшийн цом · ${Cup.s.at + 1}/5${Cup.s.at === 4 ? ' · оноо 2 дахин' : ''}` : 'Азын хүрд'), hold, name); Party.root.append(box);
        const end = -90 - at * 360 / n + (Math.random() - .5) * 200 / n, turn = K.calm() ? 0 : 360 * 5, time = Math.max(600, ms - 1500); c.style.transform = `rotate(${end}deg)`; c.animate?.([{ transform: `rotate(${end - turn}deg)` }, { transform: `rotate(${end}deg)` }], { duration: time, easing: 'cubic-bezier(.12,.62,.16,1)' });
        const t0 = now(); let was = -1; const tick = () => { if (this.box !== box || now() - t0 > time) return; const u = 1 - (1 - (now() - t0) / time) ** 3, k = Math.floor(u * turn / (360 / n)); if (k !== was) { was = k; mgSnd(88, .12, .05); } requestAnimationFrame(tick); }; tick();
        setTimeout(() => { if (this.box !== box) return; name.textContent = PartyGame.list[id][0]; cue.win(); }, time); setTimeout(() => { if (this.box === box) this.close(); }, ms + 2500);
    },
    close() { this.box?.remove(); this.box = null; }
};
/* ---------- the evening's cup ---------- */
const Cup = {
    s: null, get on() { return Boolean(this.s); }, get last() { return this.s?.phase === 'podium'; },
    async ask() { Party.closeSheet(); const r = await Party.send({ t: 'cup' }); if (r !== 'ok') PartyGame.sorry(r); },
    hear(d) {
        const old = this.s; this.s = d; if (Party.stage !== 'in') return;
        if (!d) { if (old && old.phase !== 'podium') { say('Үдшийн цом зогслоо'); Wheel.close(); } this.down(); return; }
        if (!old) { Party.closeSheet(); say('Үдшийн цом эхэллээ! 5 тоглоом, сүүлийнх нь хоёр дахин оноотой', 4200); cue.win(); }
        const card = Party._sheet; if (card && d.phase !== 'wheel' && old && old.at !== d.at) for (const p of card.querySelectorAll('.say')) if (/Үдшийн цом|цомын/.test(p.textContent)) p.remove();
        if (d.phase === 'podium') { clearTimeout(this.wait); this.wait = setTimeout(() => this.up(), Math.min(4200, Math.max(0, d.left - 7500))); }
    },
    order() { return Object.entries(this.s.points).map(([n, p]) => [+n, p]).filter(([n]) => body(n)).sort((a, b) => b[1] - a[1]); },
    up() {
        if (!this.s || this.s.phase !== 'podium') return; Party.closeSheet(); if (K.me.pact) Party.play(K.me, 'stop'); inside(); const l = this.order(), i = l.findIndex(([n]) => n === Party.n), spot = [[0, -1.1], [-1.15, -1.1], [1.15, -1.1], [-2.1, -.8], [2.1, -.8]]; podium.visible = false; const k = i < 0 ? 3 + (Party.n % 2) : Math.min(4, i); Game.go(...spot[k], 0); Club.sync(); podium.visible = true; const p = K.me.root.position; p.y = Club.ground(p.x, p.z); K.me.pact = { id: k < 3 ? 'cheer' : 'wave', t: 0, end: Infinity };
        for (const o of Party.people.values()) { const j = l.findIndex(([n]) => n === o.n), [x, z] = spot[j < 0 ? 4 : Math.min(4, j)], [u, v] = out(x, z); o.chair = { x: u, z: v, h: AT.a, s: 0 }; o.A.pact = { id: j === 0 || j === 1 ? 'cheer' : 'laugh', t: 0, end: Infinity }; }
        document.body.classList.add('pt-gaming', 'cl-podium'); const b = this.box = el('div', 'cl-cup'); b.append(el('h2', '', l.length ? `${nm(l[0][0])} үдшийн аварга!` : 'Үдшийн цом дууслаа')); const row = el('div'); l.forEach(([n, q], j) => row.append(el('span', '', `${j + 1}. ${nm(n)} · ${q}`))); b.append(row); Party.root.append(b); cue.win(); Bits.burst(0, 2.6, -1.1, 120, 5); this.rain = setInterval(() => { Bits.rain(5); if (Math.random() < .3) { const [x, z] = round(Math.random() * TAU, 3.4); Bits.burst(x, 3.4 + Math.random(), z, 36, 2.4); mgSnd(60 + Math.floor(Math.random() * 12), .25, .5); } }, 260);
    },
    down() { clearTimeout(this.wait); clearInterval(this.rain); this.box?.remove(); this.box = null; if (!podium?.visible) return; podium.visible = false; document.body.classList.remove('pt-gaming', 'cl-podium'); for (const o of all()) { o.chair = null; o.A.pact = null; setExpr(o.A, null); } const p = K.me.root.position; p.y = Club.ground(p.x, p.z); Cam.snap = true; }
};

{ const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); }
clearing(); outside(); scene.add(root);
return Object.assign(Club, { Game, Wheel, Cup, pose, arms, out, inn, AT, RINGS, BPM, TURN, Song, DJ, Floor, Bits, podium: () => podium, root });
};

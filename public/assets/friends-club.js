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
/** how one jumps, pushes and throws: the same numbers as MOVE in lib/club-games.ts */
const MOVE = { air: 640, jump: 1250, push: 1500, snow: 1900, fly: 640, safe: 1700, reach: 1.45, near: .75 };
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
let shellGlow, hallGlow, lampGlow, chandelier, built = false;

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
    P.add(new THREE.RingGeometry(4.72, R, MANY), { c: 0x4a2a3c, m: paint(.2, .25, .1) }, 0, 0, 0, P.root, [-Math.PI / 2, 0, 0]); for (const r of [9.4, 6.1]) P.add(ring(r, .035, 5, 110), GOLD, 0, .01, 0, P.root, FLAT);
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
    P.add(ring(4.76, .07, 6, 110), GOLD, 0, .04, 0, P.root, FLAT); pit(P);
    const Q = new Pile(), X = Q.group(0, 0, -.6); // the chandelier, apart: from above nothing may hang in the way: rings of gold with drops of crystal
    for (const [r, y, n] of [[2.7, 6.7, 44], [1.95, 6.15, 32], [1.2, 5.65, 20]]) { Q.add(ring(r, .075, 8, 72), GOLD, 0, y, 0, X, FLAT); Q.add(ring(r - .06, .035, 6, 72), lit(0xffe2ae), 0, y - .07, 0, X, FLAT); for (let i = 0; i < n; i += LOW ? 2 : 1) { const [x, z] = round(i / n * TAU, r), l = .22 + .16 * (i % 3); Q.add(new THREE.OctahedronGeometry(.05), lit([0xfff2da, 0xffd9c8, 0xf3e6ff][i % 3]), x, y - .12 - l, z, X).scale.y = 2.1; } }
    for (let i = 0; i < 4; i++) { const [x, z] = round(i / 4 * TAU + .4, 1.3); Q.add(can(.015, .015, 5, 5), GOLD, x, 9.1, z, X); } Q.glow(0xffc88a, 7, 0, 6.1, 0, .32, X); Q.add(can(.02, .02, 5, 5), GOLD, 0, 7.6, 0, X);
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
    hallGlow = P.bake(hall); chandelier = new THREE.Group(); lampGlow = Q.bake(chandelier); hall.add(chandelier);
    { const g = new THREE.SphereGeometry(.55, 20, 12).toNonIndexed(), col = [], c = new THREE.Color(); for (let i = 0; i < g.attributes.position.count / 6; i++) { c.set([0xfff0d6, 0xe8b7a0, 0xb9879a, 0xffd9b0, 0x8f7aa8, 0xffffff][(i * 7 + (i >> 3)) % 6]).multiplyScalar(.6 + (i * 31 % 10) * .05); for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b); } g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); ball = new THREE.Mesh(g, light); ball.position.set(0, 5, -.6); hall.add(ball); }
    if (!LOW) for (const [x, z, c, tx, tz] of [[-4.6, -4.2, 0xff9a86, -1.2, 1.6], [4.6, -4.2, 0xffc27a, 1.5, 1.2], [-5.2, 1, 0xd77ac0, .4, -1.2], [5.2, 1, 0xff8a9a, -.4, .4]]) { // soft colour from above, no lasers
        const g = new THREE.ConeGeometry(1.25, 7, 20, 1, true); g.translate(0, -3.5, 0); const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(c) }, o: { value: .3 } }, vertexShader: 'varying float v;void main(){v=-position.y/7.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float v;uniform vec3 c;uniform float o;void main(){gl_FragColor=vec4(c,o*pow(1.-v,1.5));}' }));
        m.position.set(x, 6.3, z); m.userData = { tx, tz, c: new THREE.Color(c), i: beams.length }; m.renderOrder = 3; beams.push(m); hall.add(m);
    }
    for (const [x, y, z, c, i] of [[0, 3.6, 5.2, 0xffd9c0, 2.6], [0, 4.6, -.6, 0xffbe98, 2.6], [-5.6, 2.6, 0, 0xff9a80, 2], [5.6, 2.6, 0, 0xffb870, 2.2], [0, 3.2, -4.6, 0xff9a9a, 2]]) { const [u, v] = out(x, z); lamps.push(dyn.lightPool.add(u, y + AT.F, v, c, i, 13, 1.4)); }
    Floor.build(); Fx.build(); Marks.build(); props(); root.traverse(o => { if (o.isMesh && !o.matrixAutoUpdate) o.updateMatrix(); });
}
/** under the floor of light the hall goes down: warm stone, rings of lamps that get smaller, and at the bottom the night with its stars */
function pit(P) {
    const g = new THREE.CylinderGeometry(4.72, 3.5, PIT, LOW ? 40 : 72, LOW ? 6 : 12, true), p = g.attributes.position, col = [], c = new THREE.Color(), [hi, mid, lo] = [0x7c3346, 0x3a1838, 0x0d0a26].map(q => new THREE.Color(q));
    for (let i = 0; i < p.count; i++) { const q = .5 - p.getY(i) / PIT; if (q < .35) c.copy(hi).lerp(mid, q / .35); else c.copy(mid).lerp(lo, (q - .35) / .65); col.push(c.r, c.g, c.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); P.add(g, { m: light }, 0, -PIT / 2);
    [.9, 2, 3.3, 4.8, 6.4].forEach((y, i) => { P.add(ring(4.7 - 1.22 * y / PIT, .035, 5, 90), lit(c.set(0xffcf8a).multiplyScalar(1 - i * .17).getHex()), 0, -y, 0, P.root, FLAT); });
    P.add(new THREE.CircleGeometry(3.52, 48), { m: paned(canvas(256, 256, (g, w) => { const d = g.createRadialGradient(128, 128, 0, 128, 128, 128); d.addColorStop(0, '#5a2a4c'); d.addColorStop(.5, '#1c1238'); d.addColorStop(1, '#0b0820'); g.fillStyle = d; g.fillRect(0, 0, w, w); g.fillStyle = '#e8dcff'; for (let i = 0; i < 90; i++) { g.globalAlpha = .25 + (i % 6) * .12; g.fillRect(i * 89 % w, i * 149 % w, 1.7, 1.7); } })) }, 0, -PIT + .02, 0, P.root, [-Math.PI / 2, 0, 0]); P.pool(0xff9a5a, 5.4, 0, -PIT + .06, 0, .5);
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
   the floor of light: 69 petals of thick glass over a deep night, one mesh. Each has a colour, and each may shake, tip over and fall.
   The petals do not change their shape: where one is and how it glows is told to the graphics chip in two short lists
   ===================================================================== */
const TOP = .06, THICK = .17, PIT = 7.4;
const Floor = {
    mesh: null, tiles: [], mode: 'dance', map: '', own: {}, star: -1, call: -1, wash: null, hurry: 0,
    build() {
        const pos = [], id = [], tone = [], mid = [], idx = []; let v = 0; const cols = LOW ? 3 : 6;
        RINGS.forEach(([a, b, n], k) => { for (let i = 0; i < n; i++) {
            const w = TAU / n, t0 = i * w + k * TURN, m = t0 + w / 2, rm = n === 1 ? 0 : (a + b) / 2, cx = Math.sin(m) * rm, cz = Math.cos(m) * rm, tile = this.tiles.length, r1 = b - .022, r0 = a + .022, edge = .055;
            const put = (t, r, y, s) => { pos.push(Math.sin(t) * r, y, Math.cos(t) * r); id.push(tile); tone.push(s); mid.push(cx, cz); return v++; }, quad = (p, q, r, s) => idx.push(p, q, r, r, q, s); let rim;
            if (n === 1) { // the round one in the middle
                const N1 = LOW ? 20 : 32, c = put(0, 0, TOP, 1.25), at = [r1 - edge, r1].map((r, j) => Array.from({ length: N1 }, (_, s) => put(s / N1 * TAU, r, TOP, j ? .5 : 1)));
                for (let s = 0; s < N1; s++) { const e = (s + 1) % N1; idx.push(c, at[0][s], at[0][e]); quad(at[0][s], at[1][s], at[0][e], at[1][e]); } rim = Array.from({ length: N1 + 1 }, (_, s) => [s / N1 * TAU, r1]);
            } else {
                const side = (r, d) => t0 + d / r, us = [0, 1]; for (let s = 1; s < cols; s++) us.splice(us.length - 1, 0, s / cols); // across: the edge, its slope, and the face
                const rows = [r0, r0 + edge, rm, r1 - edge, r1], grid = rows.map((r, j) => { const out = side(r, .024), inn = side(r, .024 + edge), W = w - 2 * .024 / r, V = w - 2 * (.024 + edge) / r, y = j === 0 || j === 4; return [put(out, r, TOP, .5), ...us.map(u => put(inn + V * u, r, TOP, y ? .5 : j === 2 ? 1 + .25 * Math.sin(u * Math.PI) : 1)), put(out + W, r, TOP, .5)]; });
                for (let j = 0; j < 4; j++) for (let s = 0; s < grid[0].length - 1; s++) quad(grid[j][s], grid[j + 1][s], grid[j][s + 1], grid[j + 1][s + 1]);
                const line = (r, f) => Array.from({ length: cols + 1 }, (_, s) => [side(r, .024) + (w - 2 * .024 / r) * (f ? s : cols - s) / cols, r]); rim = [...line(r1, true), ...line(r0, false)]; rim.push(rim[0]);
            }
            let was = null; for (const [t, r] of rim) { const e = [put(t, r, TOP, -.62), put(t, r, TOP - THICK, -.12)]; if (was) quad(was[0], was[1], e[0], e[1]); was = e; } // how thick the glass is
            this.tiles.push({ k, i, x: cx, z: cz, c: new THREE.Color(0x553344), gone: 0, born: 0, pop: 0, y: 0, a: (tile * 2.4) % TAU });
        } });
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('tile', new THREE.Float32BufferAttribute(id, 1)); g.setAttribute('tone', new THREE.Float32BufferAttribute(tone, 1)); g.setAttribute('mid', new THREE.Float32BufferAttribute(mid, 2)); g.setIndex(idx);
        const n = this.tiles.length; this.col = new Float32Array(n * 4); this.mov = new Float32Array(n * 4);
        this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
            side: THREE.DoubleSide, toneMapped: false, uniforms: { uC: { value: this.col }, uM: { value: this.mov }, uT: { value: 0 }, uS: { value: LOW ? 0 : 1 } },
            vertexShader: `attribute float tile;attribute float tone;attribute vec2 mid;uniform vec4 uC[${n}];uniform vec4 uM[${n}];varying vec3 vC;varying float vE;varying vec3 vP;
                void main(){int i=int(tile+.5);vec4 m=uM[i],c=uC[i];vec3 p=vec3(position.x-mid.x,position.y,position.z-mid.y)*m.w;float a=m.y,b=m.z;
                p.yz=vec2(p.y*cos(a)-p.z*sin(a),p.y*sin(a)+p.z*cos(a));p.xy=vec2(p.x*cos(b)-p.y*sin(b),p.x*sin(b)+p.y*cos(b));p+=vec3(mid.x,m.x,mid.y);
                vC=c.rgb*(abs(tone)+(tone>1.?c.a*(tone-1.)*3.:0.));vE=tone<0.?-1.:tone;vP=p;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
            fragmentShader: `varying vec3 vC;varying float vE;varying vec3 vP;uniform float uT;uniform float uS;
                void main(){vec3 c=vC;if(vE>0.){float e=smoothstep(.5,.62,vE)*(1.-smoothstep(.7,.95,vE));c+=c*e*.7+vec3(.05,.035,.02)*e;
                if(uS>.5){float s=sin(uT*.13),k=cos(uT*.13);vec2 q=vec2(vP.x*k-vP.z*s,vP.x*s+vP.z*k)*1.25;vec2 h=fract(q+vec2(0.,floor(q.x)*.37))-.5;c+=vec3(1.,.86,.66)*(1.-smoothstep(.05,.13,length(h)))*.13*(.35+dot(c,vec3(.33)));}}
                gl_FragColor=vec4(c,1.);
                #include <colorspace_fragment>
                }` }));
        this.mesh.frustumCulled = false; hall.add(this.mesh);
    },
    at(x, z) { const r = Math.hypot(x, z); let from = 0; for (const [k, [a, b, n]] of RINGS.entries()) { if (r >= a && r < b) return from + Math.floor(((((Math.atan2(x, z) - k * TURN) % TAU) + TAU) % TAU) / (TAU / n)) % n; from += n; } return -1; },
    /** a new pattern; the petals that were gone come up again, from the middle outwards */
    set(mode, o = {}) { if (!this.mesh) return; this.mode = mode; Object.assign(this, { map: '', own: {}, star: -1, call: -1, wash: null, hurry: 0 }, o); if (!o.keep) this.heal(this.tiles.flatMap((t, i) => t.gone ? [i] : []), t => t.k * 70 + t.i * 9); },
    drop(i, ms) { const t = this.tiles[i]; if (t && !t.gone) { t.gone = now() + ms; t.born = 0; } },
    heal(list, late = () => 0) { const T = now(); for (const i of list) { const t = this.tiles[i]; if (!t?.gone) continue; if (T > t.gone) t.born = T + late(t); t.gone = 0; } },
    /** somebody painted it, or came down on it */
    pop(i) { const t = this.tiles[i]; if (t) t.pop = now(); },
    solid(x, z) { const t = this.tiles[this.at(x, z)]; return Boolean(t && !(t.gone && now() > t.gone) && !(t.born > now())); },
    tick(dt) {
        if (!this.mesh) return; const b = beatAt(), hit = Math.pow(1 - b % 1, 2.2), T = now(), c = this._c ??= new THREE.Color(), pal = PAL, calm = K.calm(); this.mesh.material.uniforms.uT.value = calm ? 0 : T / 1000;
        for (const [n, t] of this.tiles.entries()) {
            let y = 0, a = 0, z = 0, s = 1, core = .2 + .5 * hit;
            if (this.mode === 'map') { const mine = +this.map[n] === this.call; c.set(NAMED[+this.map[n]]?.[1] ?? 0x553344).multiplyScalar(this.call < 0 ? .78 + .2 * hit : mine ? 1.05 : .2); if (this.call >= 0) { if (mine) core = .9; else if (this.hurry && !t.gone && !calm) { const q = clamp(1 - (this.hurry - T) / 1500, 0, 1); a = Math.sin(T / 34 + n) * .05 * q; z = Math.cos(T / 29 + n * 2) * .05 * q; y = -.02 * q; } } }
            else if (this.mode === 'paint') { const o = this.own[n]; if (o) c.set(seat(o)).multiplyScalar(.86 + .16 * hit); else c.set(0x6a5a78).multiplyScalar(.5); if (this.star === n) { c.set(0xffe9a0).multiplyScalar(.8 + .25 * Math.sin(T / 110)); core = 1; } }
            else if (this.wash !== null) c.set(this.wash).multiplyScalar(.36 + .3 * hit + .2 * Math.cos(t.i * 2.1 + t.k));
            else { const on = calm ? .5 : .5 + .5 * Math.cos(t.i * 2.1 + t.k * 1.7 + Math.floor(b) * 1.3), out = calm ? 0 : Math.max(0, 1 - Math.abs((b % 2) * 3 - t.k)) * .35; c.set(pal[(t.k + Math.floor(b / 8)) % 5]).lerp(_g, on * .2).multiplyScalar(.3 + .5 * on + out); }
            if (t.pop) { const q = (T - t.pop) / 320; if (q > 1) t.pop = 0; else { y -= .06 * Math.sin(q * Math.PI) * (1 - q * .4); c.lerp(_white, .55 * (1 - q)); core = 1; } }
            if (t.gone) {
                const left = t.gone - T; if (left > 0) { const q = 1 - Math.min(1, left / 900); c.lerp(Math.floor(T / 90) % 2 ? _hot : _white, .55 + .3 * q); if (!calm) { a = Math.sin(T / 27 + n) * .035 * (1 + q); z = Math.cos(T / 23 + n * 3) * .035 * (1 + q); } y = -.05 * q; core = 1; }
                else { const q = -left / 1000; if (!t.cut) { t.cut = 1; Fx.crumble(t); } y = -.05 - q * q * 5; if (!calm) { a = Math.sin(t.a) * q * 2.1; z = Math.cos(t.a) * q * 2.1; } s = y < -PIT ? 0 : 1; c.multiplyScalar(clamp(1.15 + y / 5, .06, 1)); core = .3; }
            } else t.cut = 0;
            if (t.born) { const q = (T - t.born) / 480; if (q >= 1) t.born = 0; else if (q < 0) s = 0; else { const e = 1 + 2.2 * (q - 1) ** 3 + 1.2 * (q - 1) ** 2; s = Math.max(0, e); y = -1.1 * (1 - q) ** 2; c.lerp(_white, .7 * (1 - q)); core = 1; } }
            const w = 1 - Math.exp(-dt * (t.gone || t.pop || t.born ? 40 : 13)), i = n * 4; t.c.lerp(c, w); t.y = y;
            this.col[i] = t.c.r; this.col[i + 1] = t.c.g; this.col[i + 2] = t.c.b; this.col[i + 3] = core; this.mov[i] = y; this.mov[i + 1] = a; this.mov[i + 2] = z; this.mov[i + 3] = s;
        }
    }
};
const _g = new THREE.Color(0xffb870), _hot = new THREE.Color(0xff3b2f), _white = new THREE.Color(0xffffff), PAL = [0xffb765, 0xff8a5c, 0xf0506c, 0xc23c86, 0x7c3fa6];
/* =====================================================================
   snow, dust and splinters, the wave of a burst, and the rings that show who is who. Places are those of the hall
   ===================================================================== */
const spot = A => inn(A.root.position.x, A.root.position.z);
const Fx = {
    mesh: null, list: [], balls: [], waves: [], shake: 0, m: new THREE.Matrix4(), c: new THREE.Color(),
    build() {
        const m = this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, LOW ? 0 : 1), new THREE.MeshBasicMaterial({ toneMapped: false }), 190); m.frustumCulled = false; for (let i = 0; i < 190; i++) m.setColorAt(i, this.c.set(0xffffff)); m.count = 0; hall.add(m);
        for (let i = 0; i < 3; i++) { const g = new THREE.RingGeometry(.78, 1, LOW ? 40 : 72); g.rotateX(-Math.PI / 2); const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })); o.visible = false; o.renderOrder = 3; hall.add(o); this.waves.push({ o, t0: 0, ms: 1, R: 1 }); }
    },
    add(x, y, z, vx, vy, vz, r, end, c, g = 6, drag = 1.2) { if (this.mesh && this.list.length < (LOW || K.Lite.level > 1 ? 70 : 170)) this.list.push({ x, y, z, vx, vy, vz, r, end, c, g, drag, t: 0 }); },
    snow(x, y, z, n = 18, v = 2.3) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, q = Math.random() * v; this.add(x, y, z, Math.sin(a) * q, .4 + Math.random() * v, Math.cos(a) * q, .035 + Math.random() * .055, .45 + Math.random() * .4, i % 4 ? 0xffffff : 0xcfe2ff); } },
    /** a ring of dust where somebody came down */
    dust(x, z, n = 9, c = 0xfff0d8, v = 1.7) { for (let i = 0; i < n; i++) { const a = (i + Math.random() * .6) / n * TAU; this.add(x + Math.sin(a) * .22, .12, z + Math.cos(a) * .22, Math.sin(a) * v, .5 + Math.random() * .5, Math.cos(a) * v, .028 + Math.random() * .032, .32 + Math.random() * .22, c, 3, 4); } },
    spark(x, y, z, n, c, v = 3.2) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, q = (.3 + Math.random() * .7) * v; this.add(x, y, z, Math.sin(a) * q, Math.random() * v * .9, Math.cos(a) * q, .03 + Math.random() * .05, .5 + Math.random() * .5, Array.isArray(c) ? c[i % c.length] : c, 5, 2.2); } },
    /** a petal of the floor breaks loose */
    crumble(t) { Sfx.crack(); if (K.calm()) return; for (let i = 0; i < (LOW ? 2 : 5); i++) this.add(t.x + (Math.random() - .5) * .8, -.02, t.z + (Math.random() - .5) * .8, (Math.random() - .5) * .9, Math.random() * .9, (Math.random() - .5) * .9, .03 + Math.random() * .045, .85, t.c.getHex(), 9, .3); },
    wave(x, z, c, R = 6, ms = 650) { if (!this.mesh) return; const w = this.waves.reduce((m, q) => q.t0 < m.t0 ? q : m); Object.assign(w, { t0: now(), ms, R }); w.o.position.set(x, .1, z); w.o.material.color.set(c); w.o.visible = true; },
    jolt(k) { if (!K.calm()) this.shake = Math.max(this.shake, k); },
    throw(d) { const A = body(d.n); if (!A) return; const [x, z] = spot(A); this.balls.push({ ...d, t0: now(), fx: x, fz: z }); Sfx.throw(); },
    /** the ball that hit somebody ends on them */
    struck(n, A) { const i = this.balls.findIndex(b => b.n === n); if (i >= 0) this.balls.splice(i, 1); const [x, z] = spot(A); this.snow(x, 1.25, z, 26, 2.6); Sfx.snow(); },
    clear() { this.list = []; this.balls = []; this.shake = 0; for (const w of this.waves) w.o.visible = false; },
    tick(dt) {
        this.shake = Math.max(0, this.shake - dt * 1.6); const T = now(), M = this.mesh; if (!M) return; let k = 0; const put = (x, y, z, r, c) => { if (k > 189) return; M.setMatrixAt(k, this.m.makeScale(r, r, r).setPosition(x, y, z)); M.setColorAt(k++, this.c.set(c)); };
        const fly = MOVE.fly - 110, way = (b, e) => [lerp(b.fx, b.x, e), lerp(b.fz, b.z, e)], high = q => lerp(1.55, .95, q) + 1.15 * 4 * q * (1 - q);
        this.balls = this.balls.filter(b => {
            const q = (T - b.t0 - 110) / fly; if (q < 0) return true; const e = Math.min(q, 1.25), [x, z] = way(b, e), y = q < 1 ? high(q) : .95 - (q - 1) * 6.5; if (y < .12) { this.snow(x, .12, z, 14, 1.7); Sfx.snow(); return false; }
            put(x, y, z, .12, 0xffffff); if (!LOW && q < 1) for (let i = 1; i < 4; i++) { const u = Math.max(0, q - i * .045), [a, c] = way(b, u); put(a, high(u), c, .085 - i * .018, 0xdfeaff); } return true;
        });
        this.list = this.list.filter(b => { b.t += dt; if (b.t > b.end) return false; const f = Math.exp(-dt * b.drag); b.vx *= f; b.vz *= f; b.vy -= b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; put(b.x, b.y, b.z, b.r * (1 - (b.t / b.end) ** 2), b.c); return true; });
        M.count = k; M.visible = k > 0; M.instanceMatrix.needsUpdate = true; M.instanceColor.needsUpdate = true;
        for (const w of this.waves) if (w.o.visible) { const q = (T - w.t0) / w.ms; if (q >= 1) { w.o.visible = false; continue; } const e = 1 - (1 - q) ** 3, r = .2 + w.R * e; w.o.scale.set(r, 1, r); w.o.material.opacity = (1 - q) ** 1.4; }
    }
};
/** a ring in the colour of each one's badge, a shadow under their feet, an arrow over the visitor's own head, a pillar of light where the crown or the gift is */
const Marks = {
    m: new THREE.Matrix4(), c: new THREE.Color(), beam: null, gaze: null,
    build() {
        const g = new THREE.RingGeometry(.33, .43, LOW ? 20 : 36), s = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); s.rotateX(-Math.PI / 2);
        this.rings = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: .95, depthWrite: false }), 24); this.shades = new THREE.InstancedMesh(s, new THREE.MeshBasicMaterial({ map: soft, color: 0x12050b, transparent: true, opacity: .85, depthWrite: false }), 8);
        for (let i = 0; i < 24; i++) this.rings.setColorAt(i, this.c.set(0xffffff)); this.rings.renderOrder = 2; this.shades.renderOrder = 1; for (const o of [this.rings, this.shades]) { o.frustumCulled = false; o.count = 0; hall.add(o); }
        this.arrow = new THREE.Mesh(new THREE.ConeGeometry(.13, .24, 4), new THREE.MeshBasicMaterial({ color: 0xffe29a, toneMapped: false })); this.arrow.rotation.x = Math.PI; this.arrow.visible = false; hall.add(this.arrow);
        const veil = map => new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
        this.beam = new THREE.Mesh(can(.5, .4, 2.9, LOW ? 16 : 28, true), veil(fade(8, 128, [0, 'rgba(255,255,255,0)'], [.45, 'rgba(255,255,255,.16)'], [1, 'rgba(255,255,255,.75)']))); this.beam.visible = false; this.beam.renderOrder = 3; hall.add(this.beam);
        { const g = new THREE.RingGeometry(1, 14, 30, 6, Math.PI / 2 - .5, 1), p = g.attributes.position, col = []; for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getY(i)), a = Math.abs(Math.atan2(p.getX(i), p.getY(i))), v = (1 - r / 15) * (1 - (a / .5) ** 2) * .85; col.push(v, v, v); } g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.rotateX(Math.PI / 2); this.gaze = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })); this.gaze.position.set(0, .085, -7.3); this.gaze.visible = false; this.gaze.renderOrder = 2; hall.add(this.gaze); }
        this.lines = bake(P => { const strip = (z, w, c) => { for (let i = 0; i < 12; i++) P.add(box(w / 12 - .02, .02, .16), lit(i % 2 ? c : 0xfff6e2), (i - 5.5) * w / 12, .075, z); }; strip(-2.75, 7.2, 0xffb62e); P.add(box(5.6, .02, .07), lit(0xfff6e2), 0, .02, 5.32); }); this.lines.visible = false; hall.add(this.lines);
    },
    tick() {
        if (!this.rings) return; const G = Game.G, on = Boolean(G?.here && Club.arena), T = now(), calm = K.calm(), id = Game.id, by = on && G.phase === 'play' && (id === 'crown' || id === 'gift') ? Game.s?.by || 0 : 0; let k = 0, s = 0; const ring = (x, y, z, r, c) => { if (k > 23) return; this.rings.setMatrixAt(k, this.m.makeScale(r, 1, r).setPosition(x, y + .014, z)); this.rings.setColorAt(k++, this.c.set(c)); };
        for (const o of [...all(), ...(DJ.A ? [{ n: 0, A: DJ.A }] : [])]) {
            const A = o.A, [x, z] = spot(A), r = Math.hypot(x, z), y = Club.ground(A.root.position.x, A.root.position.z) - AT.F, up = A.root.position.y - AT.F - y; if (Club.low.has(A) || A.root.visible === false || (r < 4.7 && !Floor.solid(x, z))) continue;
            if (r < 10 && s < 8) { const q = (A.fem ? 1.15 : .95) * clamp(1 - up * .6, .3, 1); this.shades.setMatrixAt(s++, this.m.makeScale(q, 1, q).setPosition(x, (o.n ? y : .42) + .01, z)); }
            if (on && o.n && G.in.includes(o.n) && !A.onChair) { const mine = o.n === Party.n, out = Game.out.has(o.n), b = calm ? 0 : Math.sin(T / 260) * .05; ring(x, y, z, (out ? .8 : 1) + (mine ? b : 0), out ? 0x8a7f86 : seat(o.n)); if (mine && !out) ring(x, y + .002, z, 1.32 + b * 1.6, 0xffe29a); if (Game.aim === o.n) ring(x, y + .004, z, 1.7 - (T % 700) / 700 * .5, 0xffffff); }
        }
        for (const b of Fx.balls) { const q = clamp((T - b.t0) / MOVE.fly, 0, 1); ring(b.x, .062, b.z, 2.3 - 1.3 * q, 0xe6f2ff); }
        if (on && id === 'chairs' && Game.s?.chairs) Game.s.chairs.forEach((c, i) => { if (Game.s.by?.[i] === undefined) ring(c.x, .062, c.z, 1.25 + (Game.s.phase === 'sit' ? (T % 420) / 420 * .55 : 0), Game.s.phase === 'sit' ? 0xffffff : 0xffb870); });
        this.rings.count = k; this.shades.count = s; this.rings.instanceMatrix.needsUpdate = this.shades.instanceMatrix.needsUpdate = this.rings.instanceColor.needsUpdate = true;
        const A = K.me, a = this.arrow; a.visible = on && !Club.low.has(A) && !Game.out.has(Party.n) && !A.onChair; if (a.visible) { const [x, z] = spot(A); a.position.set(x, A.root.position.y - AT.F + (by === Party.n && id === 'crown' ? 2.55 : 2.28) + (calm ? 0 : Math.sin(T / 240) * .07), z); a.rotation.y = calm ? 0 : T / 500; }
        const H = by ? body(by) : null; this.beam.visible = Boolean(H); if (H) { const [x, z] = spot(H), hot = id === 'gift' ? Game.heat || 0 : 0; this.beam.position.set(x, 1.5, z); this.beam.material.color.set(id === 'crown' ? 0xffc64a : [0xffa04a, 0xff7a3a, 0xff4a30, 0xff2a2a][hot]); this.beam.material.opacity = calm ? .7 : .62 + .3 * Math.sin(T / [230, 150, 90, 50][hot]); }
        const look = on && id === 'still' && G.phase === 'play' ? Game.s?.phase : ''; this.lines.visible = on && id === 'still'; this.gaze.visible = look === 'look' || look === 'turn'; if (this.gaze.visible) { this.gaze.material.color.set(look === 'look' ? 0xff2a3a : 0xffa02a); this.gaze.material.opacity = look === 'look' ? .75 + (calm ? 0 : .2 * Math.sin(T / 70)) : .35; this.gaze.rotation.y = calm || look !== 'look' ? 0 : Math.sin(T / 520) * .1; }
    }
};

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
/** what is heard when something happens: a jump, a push, snow, a petal that breaks. Everything is made here, there is no file to wait for */
const Sfx = {
    out: null, hissy: null, last: {},
    /** @param gap the same sound again only after so many ms: five friends are loud enough */
    play(name, gap, f) { const x = Audio.ctx, T = now(); if (!x || !Audio.enabled || x.state !== 'running' || document.hidden || T - (this.last[name] || -1e4) < gap) return; this.last[name] = T; if (!this.out) { this.out = x.createGain(); this.out.gain.value = .6; this.out.connect(Audio.master); } f(x.currentTime + .004); },
    tone(t, type, from, to, d, v, late = 0) { const x = Audio.ctx, o = x.createOscillator(), g = x.createGain(), a = t + late; o.type = type; o.frequency.setValueAtTime(from, a); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), a + d); g.gain.setValueAtTime(.0001, a); g.gain.linearRampToValueAtTime(v, a + .008); g.gain.exponentialRampToValueAtTime(.0006, a + d); o.connect(g); g.connect(this.out); o.start(a); o.stop(a + d + .03); },
    air(t, d, v, from, to, kind = 'bandpass', late = 0, Q = .8) { const x = Audio.ctx, a = t + late; if (!this.hissy) { this.hissy = x.createBuffer(1, x.sampleRate, x.sampleRate); const q = this.hissy.getChannelData(0); for (let i = 0; i < q.length; i++) q[i] = Math.random() * 2 - 1; } const s = x.createBufferSource(), f = x.createBiquadFilter(), g = x.createGain(); s.buffer = this.hissy; s.loop = true; f.type = kind; f.Q.value = Q; f.frequency.setValueAtTime(from, a); f.frequency.exponentialRampToValueAtTime(Math.max(30, to), a + d); g.gain.setValueAtTime(.0001, a); g.gain.linearRampToValueAtTime(v, a + Math.min(.02, d / 4)); g.gain.exponentialRampToValueAtTime(.0006, a + d); s.connect(f); f.connect(g); g.connect(this.out); s.start(a, Math.random() * .5); s.stop(a + d + .03); },
    jump(k = 1) { this.play('jump', 70, t => { this.tone(t, 'sine', 210, 520, .19, .26 * k); this.tone(t, 'triangle', 420, 1040, .15, .06 * k); }); },
    land(k = 1) { this.play('land', 90, t => { this.tone(t, 'sine', 130, 55, .13, .34 * k); this.air(t, .09, .1 * k, 700, 250); }); },
    push() { this.play('push', 80, t => this.air(t, .2, .26, 420, 1700)); },
    bump() { this.play('bump', 80, t => { this.tone(t, 'sine', 190, 48, .2, .6); this.air(t, .1, .26, 1300, 300); this.tone(t, 'square', 330, 120, .09, .05); }); },
    throw() { this.play('throw', 80, t => this.air(t, .28, .2, 900, 2600)); },
    snow() { this.play('snow', 80, t => { this.air(t, .2, .42, 2600, 500, 'lowpass'); this.tone(t, 'sine', 150, 60, .12, .3); }); },
    crack() { this.play('crack', 110, t => { this.air(t, .13, .2, 3200, 900, 'highpass'); this.tone(t, 'triangle', 980, 240, .14, .07); }); },
    fall(k = 1) { this.play('fall', 250, t => { this.tone(t, 'sine', 760, 90, .85, .2 * k); this.air(t, .8, .1 * k, 1600, 200); }); },
    grow() { this.play('grow', 160, t => { this.tone(t, 'sine', 520, 880, .12, .06); }); },
    pop(step = 0) { this.play('pop', 45, t => this.tone(t, 'sine', 392 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16][step % 8] / 12), 420 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16][step % 8] / 12), .11, .1)); },
    boom() { this.play('boom', 400, t => { this.tone(t, 'sine', 120, 28, .9, .95); this.air(t, .75, .75, 1500, 70, 'lowpass'); this.air(t, .3, .3, 5000, 1200, 'highpass'); }); },
    crown() { this.play('crown', 150, t => [784, 988, 1175, 1568].forEach((f, i) => this.tone(t, 'triangle', f, f, .32, .13, i * .055))); },
    beep(go) { this.play('beep', 100, t => { this.tone(t, 'triangle', go ? 1046 : 523, go ? 1046 : 523, go ? .5 : .2, .3); this.tone(t, 'sine', go ? 1568 : 784, go ? 1568 : 784, go ? .5 : .16, .12); }); },
    pour(i) { this.play('pour', 60, t => { this.air(t, .26, .22, 700 + i * 120, 1500 + i * 160, 'bandpass', 0, 3); this.tone(t, 'sine', 300 + i * 40, 560 + i * 60, .22, .12); }); },
    clink() { this.play('clink', 120, t => { this.tone(t, 'sine', 2093, 2093, .7, .15); this.tone(t, 'sine', 3136, 3136, .5, .08, .03); }); },
    flip() { this.play('flip', 90, t => this.air(t, .12, .2, 1800, 700)); },
    /** friends cheer: many voices are only air that swells */
    crowd(k = 1) { this.play('crowd', 900, t => { this.air(t, 2.4, .2 * k, 900, 1300, 'bandpass', 0, .5); this.air(t, 1.9, .12 * k, 2100, 1700, 'bandpass', .12, .7); for (let i = 0; i < 9; i++) this.air(t, .05, .2 * k, 1500 + i * 90, 1300, 'bandpass', .25 + i * .13 + Math.random() * .05, 1.4); }); },
    alarm() { this.play('alarm', 500, t => { for (const l of [0, .16]) this.tone(t, 'sawtooth', 392, 330, .15, .13, l); }); }
};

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
/** Four moves that everybody can remember: up, down, left, right. Sitting, holding, jumping, pushing, falling, and more than one way to dance. */
function pose(A, id, w, T, t) {
    const s1 = Math.sin(Party.beat()), c2 = Math.cos(Party.beat() * 2), calm = K.calm(), fell = Club.low.get(A);
    if (A.onChair) { A.sitB = 1; K.poseSit(A, t); return true; }
    if (fell) { // head over heels, down into the night
        const q = (now() - fell.t) / 1000; if (!calm) { A.root.rotation.x = Math.sin(fell.r) * q * 2.3; A.root.rotation.z = Math.cos(fell.r) * q * 2.3; } A.spine.rotation.x += .3 * Math.sin(q * 9); A.head.rotation.x -= .3; return true;
    }
    const lift = Club.lift(A), since = now() - (A.landed || -1e4);
    if (lift || Club.air.has(A)) { const k = Math.sin(clamp((now() - Club.air.get(A)) / MOVE.air, 0, 1) * Math.PI); A.ft.L.p.y += lift + .2 * k; A.ft.R.p.y += lift + .12 * k; A.ft.L.pitch = .55 * k; A.ft.R.pitch = .7 * k; A.spine.rotation.x += .12 * k; A.head.rotation.x -= .12 * k; return true; }
    if (since < 230) A.pelvis.position.y -= .15 * Math.sin(since / 230 * Math.PI); // the knees take the landing
    if (A.hang && !calm) { const q = now() / 1000; A.pelvis.position.y += .02; for (const [sd, k] of [['L', 0], ['R', Math.PI]]) { A.ft[sd].p.y += .02 + .2 * Math.max(0, Math.sin(q * 26 + k)); A.ft[sd].pitch = .5 * Math.sin(q * 26 + k); } A.spine.rotation.x -= .12; return true; } // nothing under the shoes: they run on air for a moment
    if (id === 'push') { const k = smooth(0, .11, T) * (1 - smooth(.2, .46, T)); A.pelvis.position.z += .2 * k; A.pelvis.position.y -= .07 * k; A.spine.rotation.x += .36 * k; A.head.rotation.x -= .22 * k; A.ft.R.p.y += .1 * Math.sin(k * Math.PI); return true; }
    if (id === 'trip') { const k = smooth(0, .08, T) * (1 - smooth(.3, .8, T)); A.spine.rotation.x -= .42 * k; A.head.rotation.x += .3 * k; A.pelvis.position.y -= .1 * k; A.pelvis.rotation.y += .3 * Math.sin(T * 16) * k; A.ft.L.p.y += .24 * k; A.ft.L.pitch = -.4 * k; return true; }
    if (id === 'clap') { const b = calm ? 0 : Math.abs(Math.sin(T * 8)); A.pelvis.position.y -= .02 * b * w; A.head.rotation.x -= .05 * w; A.spine.rotation.z += .04 * Math.sin(T * 4) * w * (calm ? 0 : 1); return true; }
    if (id === 'mix') { const b = calm ? 0 : s1; A.pelvis.position.y -= (.02 + .018 * c2) * w; A.head.rotation.x += (.12 + .09 * c2) * w; A.spine.rotation.x += .1 * w; A.chest.rotation.y += .1 * b * w; return true; }
    if (id?.[0] === 'm' && id.length === 2) {
        const k = Math.sin(Math.min(1, T / .42) * Math.PI) ** .6 * w, m = +id[1];
        if (m === 0) { A.pelvis.position.y += .1 * k; for (const sd of ['L', 'R']) A.ft[sd].p.y += .1 * k; A.head.rotation.x -= .16 * k; } else if (m === 1) { A.pelvis.position.y -= .24 * k; A.spine.rotation.x += .24 * k; }
        else { const s = m === 2 ? -1 : 1; A.pelvis.position.x += .13 * s * k; A.spine.rotation.z -= .24 * s * k; A.chest.rotation.y -= .34 * s * k; A.head.rotation.z -= .12 * s * k; } return true;
    }
    if (id !== 'dance' || !Club.inside || calm) return false; const kind = (A.kind ?? 0) % 4; if (!kind) return false;
    if (kind === 1) { const h = Math.max(0, c2); A.pelvis.position.y += (h * .05 - .03) * w; for (const sd of ['L', 'R']) A.ft[sd].p.y += h * .045 * w; A.pelvis.rotation.y += .3 * s1 * w; A.chest.rotation.y -= .2 * s1 * w; A.head.rotation.x -= .06 * c2 * w; } // jumps
    else if (kind === 2) { A.pelvis.position.x += .1 * s1 * w; A.pelvis.position.y -= (.05 + .02 * c2) * w; A.spine.rotation.z += .15 * s1 * w; A.head.rotation.z -= .12 * s1 * w; A.ft.L.p.x += .05 * Math.max(0, s1) * w; A.ft.L.p.y += .05 * Math.max(0, s1) * w; A.ft.R.p.y += .05 * Math.max(0, -s1) * w; } // sways
    else { A.pelvis.rotation.y += .42 * s1 * w; A.pelvis.position.y -= (.07 + .02 * c2) * w; A.chest.rotation.y -= .55 * s1 * w; A.spine.rotation.x += .06 * w; A.ft.L.pitch = .3 * Math.max(0, s1) * w; A.ft.R.pitch = .3 * Math.max(0, -s1) * w; } // twists
    return true;
}
function arms(A, id, w, T) {
    const hand = (sd, x, y, z, px = .8, py = -.35, pz = -.1, k = w) => { const s = sd === 'L' ? 1 : -1, q = A.ik[sd]; q.w = k; A.chest.localToWorld(q.t.set(s * x, y, z)); A.chest.localToWorld(q.pole.set(s * px, py, pz)); }, calm = K.calm(), s = calm ? 0 : Math.sin(Party.beat()), c2 = calm ? 0 : Math.cos(Party.beat() * 2), Q = calm ? 0 : now() / 1000;
    if (Club.low.has(A)) { hand('L', .4 + .12 * Math.sin(Q * 17), .5, .1 + .2 * Math.cos(Q * 17), .9, .1, -.1, 1); hand('R', .4 + .12 * Math.cos(Q * 15), .5, .1 + .2 * Math.sin(Q * 15), .9, .1, -.1, 1); return true; }
    if (A.holding) { for (const sd of ['L', 'R']) hand(sd, .15, .02, .4, .7, -.5, 0, 1); return true; }
    if (A.onChair) return true;
    if (Club.air.has(A)) { const k = Math.sin(clamp((now() - Club.air.get(A)) / MOVE.air, 0, 1) * Math.PI) ** .5; for (const sd of ['L', 'R']) hand(sd, .46, .36, .1, .9, 0, -.2, k); return true; }
    if (A.hang) { hand('L', .48, .22 + .3 * Math.sin(Q * 21), .1 + .28 * Math.cos(Q * 21), .9, .1, -.2, 1); hand('R', .48, .22 + .3 * Math.cos(Q * 21), .1 + .28 * Math.sin(Q * 21), .9, .1, -.2, 1); return true; }
    if (id === 'push') { const k = smooth(.03, .12, T) * (1 - smooth(.22, .46, T)), u = smooth(0, .05, T) * (1 - smooth(.3, .48, T)); for (const sd of ['L', 'R']) hand(sd, .13, .16, lerp(.2, .56, k), .8, -.4, -.1, u); return true; }
    if (id === 'trip') { const k = smooth(0, .07, T) * (1 - smooth(.4, .8, T)); hand('L', .5, .34 + .14 * Math.sin(Q * 19), .22, .9, 0, -.2, k); hand('R', .5, .3 + .14 * Math.cos(Q * 19), .22, .9, 0, -.2, k); return true; }
    if (id === 'clap') { const o = calm ? .05 : .035 + .15 * Math.abs(Math.sin(T * 8)); for (const sd of ['L', 'R']) hand(sd, o, .16, .36, .85, -.35, 0); return true; }
    if (id === 'mix') { hand('L', .3, -.12 + .03 * c2, .42, .8, -.5, 0); hand('R', .24 + .06 * s, -.12, .42, .8, -.5, 0); return true; }
    if (id?.[0] === 'm' && id.length === 2) { const m = +id[1], k = w * smooth(0, .12, T); if (m === 0) for (const sd of ['L', 'R']) hand(sd, .26, .56, .06, .9, .1, -.1, k); else if (m === 1) for (const sd of ['L', 'R']) hand(sd, .2, -.22, .34, .8, -.3, 0, k); else { const l = m === 2 ? 'R' : 'L'; hand(l, .62, .2, .08, .6, -.4, -.2, k); hand(l === 'L' ? 'R' : 'L', .08, .06, .3, .8, -.3, 0, k); } return true; } // the camera looks at them: their right is our left
    if (id !== 'dance' || !Club.inside) return false; const kind = (A.kind ?? 0) % 4; if (!kind) return false;
    if (kind === 1) for (const sd of ['L', 'R']) hand(sd, .28, .46 + .07 * c2, .12, .9, .05, -.1); else if (kind === 2) { hand('L', .36 + .1 * s, .3, .16); hand('R', .36 - .1 * s, .3, .16); } else { hand('L', .22 + .1 * s, .02, .32, .8, -.4, 0); hand('R', .22 - .1 * s, .02, .32, .8, -.4, 0); }
    return true;
}
const act = (A, id, end) => { if (A && !Club.low.has(A)) A.pact = { id, t: 0, end }; };

/* =====================================================================
   being there: the door, the walls, what is drawn
   ===================================================================== */
const DOOR = 12.6, FALL = 1250; // on the carpet, before the steps; how long a fall is seen, ms
const Club = {
    inside: false, busy: false, low: new Map(), air: new Map(), hidden: null, slide: null, slow: 0, arena: false, led: false,
    /** only one of the two is drawn: the building in the snow, or its hall and nothing of the palace */
    sync() {
        const p = K.me.root.position, on = Math.hypot(p.x - AT.x, p.z - AT.z) < AT.R - .1; if (on === this.inside) return; this.inside = on;
        if (on) {
            inside(); DJ.come(); this.hidden = new Set(); this.alone(); Song.start(); this.kinds();
        } else { for (const o of this.hidden) o.visible = true; this.hidden = null; Song.stop(); Bits.list = []; Fx.clear(); Game.unfin(); this.slide = null; this.air.clear(); for (const A of [...this.low.keys()]) this.up(A, false); for (const o of all()) { o.A.onChair = o.A.holding = false; } }
        shell.visible = !on; hall.visible = on; DJ.show(on); const L = dyn.lightPool.sources; if (on) L.push(...lamps.filter(q => !L.includes(q))); else dyn.lightPool.sources = L.filter(q => !lamps.includes(q)); dyn.lightPool.update(p, true); K.RoomLight.snap?.(); Party.clubBtn?.classList.toggle('on', on && !PartyGame.locked('wheel')); const s = Party.clubBtn?.querySelector('span'); if (s) s.textContent = on ? 'Гарах' : 'Клуб'; if (on && !this.seen && !PartyGame.now && !Cup.on && !PartyGame.locked('wheel')) { this.seen = true; say('Клубт тавтай морил! «Тоглоом» товчоор 12 тоглоом бий', 5200); } drawBoard();
    },
    alone() {
        const mine = new Set([root, crownBig, giftBox, crownTop]); for (const A of [K.me, ...[...Party.people.values()].map(o => o.A), DJ.A]) if (A) for (const o of [A.root, A.bodyMesh, A.head, ...(A.extra || [])]) mine.add(o);
        for (const o of scene.children) if (o.visible && !o.isLight && !o.isCamera && !mine.has(o)) { o.visible = false; this.hidden.add(o); }
        for (const o of mine) if (o && this.hidden.delete(o)) o.visible = true;
    },
    /** from the rooms of the palace nobody can see it */
    hide(on) { if (!this.inside) shell.visible = !on; },
    crowned() { drawBoard(); crownLeader(); },
    forget(A) { this.up(A, false); this.air.delete(A); A.onChair = A.holding = A.hang = false; if (crowned?.A === A) { crowned.o.removeFromParent(); crowned = null; } if (Game.fly?.A === A) Game.fly = null; if (Game.crownOf === A) { crownBig.removeFromParent(); scene.add(crownBig); crownBig.visible = false; Game.crownOf = null; } },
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
    ground(x, z) { const [u, v] = inn(x, z), r = Math.hypot(u, v); if (r > AT.R) return v > 9 && Math.abs(u) < 3 ? .42 * clamp((14.2 - v) / 1.6, 0, 1) : 0; if (podium?.visible) for (const [a, h] of [[0, .6], [-1.15, .4], [1.15, .24]]) if (Math.hypot(u - a, v + 1.1) < .5) return AT.F + h; return AT.F + (r < 4.7 ? TOP : 0); },
    has: (x, z) => { const dx = x - AT.x, dz = z - AT.z; return dx * dx + dz * dz < 110; },
    near: (x, z) => { const dx = x - AT.x, dz = z - AT.z; return dx * dx + dz * dz < 215; },
    /** outside the camera stays in front of the building */
    beside(from, d, dist) { const x = from.x - AT.x, z = from.z - AT.z, R = AT.R + .5, a = d.x * d.x + d.z * d.z, b = 2 * (x * d.x + z * d.z), c = x * x + z * z - R * R, q = b * b - 4 * a * c; if (c <= 0 || a < 1e-6 || q <= 0) return dist; const t = (-b - Math.sqrt(q)) / (2 * a); return t > 0 && t < dist && from.y + d.y * t < H + 6 ? Math.max(.7, t - .2) : dist; },
    /** how far the camera may stand back before it meets the wall */
    eye(from, d, dist) {
        const x = from.x - AT.x, z = from.z - AT.z, a = d.x * d.x + d.z * d.z, b = 2 * (x * d.x + z * d.z), c = x * x + z * z - 9.5 ** 2, q = b * b - 4 * a * c; let far = dist; if (a > 1e-6 && q > 0) far = Math.min(far, (-b + Math.sqrt(q)) / (2 * a) - .1); if (d.y > .01) far = Math.min(far, (AT.F + 6 - from.y) / d.y); return Math.max(.7, far);
    },
    /* ---------- in the air, pushed, under the floor ---------- */
    leap(A) { if (!A || this.low.has(A) || A.onChair) return; this.air.set(A, now()); A.hang = 0; Sfx.jump(A === K.me ? 1 : .5); },
    /** how high above the ground somebody who jumps is just now */
    lift(A) { const t = this.air.get(A); if (t === undefined) return 0; const q = (now() - t) / MOVE.air; return q >= 1 ? 0 : 2.6 * q * (1 - q); },
    land(A) { const t = this.air.get(A); if (t === undefined || now() - t < MOVE.air) return; this.air.delete(A); A.landed = now(); const [x, z] = spot(A), i = Floor.at(x, z); if (Floor.solid(x, z)) { Floor.pop(i); Fx.dust(x, z); Sfx.land(A === K.me ? 1 : .4); } },
    /** somebody goes through the floor */
    drop(A) { if (!A || this.low.has(A)) return; const p = A.root.position; this.air.delete(A); A.hang = 0; A.pact = null; this.low.set(A, { t: now(), x: p.x, z: p.z, r: Math.random() * TAU }); Sfx.fall(A === K.me ? 1 : .6); },
    /** and stands on their feet again */
    up(A, puff = true) { if (!this.low.delete(A)) return; A.root.rotation.x = A.root.rotation.z = 0; Party.show(A, true); const p = A.root.position; p.y = this.ground(p.x, p.z); if (puff) { const [x, z] = spot(A); Fx.snow(x, .7, z, 18, 1.8); Sfx.grow(); } },
    /** how deep they are by now. An older page asks for this alone */
    sink(A) { const f = this.low.get(A); if (!f) return 0; const q = (now() - f.t) / 1000; if (q > 2.8) { this.up(A, false); return 0; } return -q * q * 5; },
    /** the legs of one who falls hang in the air */
    limp(A) { const q = K.calm() ? 0 : now() / 1000; for (const [sd, k] of [['L', 0], ['R', 2.4]]) { const l = A.legs[sd]; l.hip.rotation.set(-.5 + Math.sin(q * 13 + k) * .8, 0, (sd === 'L' ? 1 : -1) * .2); l.knee.rotation.set(.8 + Math.sin(q * 13 + k + 1) * .5, 0, 0); l.foot.rotation.set(.35, 0, 0); } },
    /** pushed, hit or blown away. @param x,z the way, in the hall; v metres a second at first */
    shove(x, z, v) { this.slide = { x: (x * cosA + z * sinA) * v, z: (z * cosA - x * sinA) * v }; },
    /** no floor under the shoes */
    hangs(A) { const on = this.arena && (Game.id === 'fall' || Game.id === 'color') && !this.air.has(A) && !this.low.has(A) && PartyGame.now?.phase === 'play', [x, z] = on ? spot(A) : [9, 9]; A.hang = on && Math.hypot(x, z) < 4.66 && !Floor.solid(x, z); },
    /** the visitor's own body, before it is posed */
    lead(dt) {
        this.led = true; if (!this.inside) return; const A = K.me, p = A.root.position;
        if (this.low.has(A)) { p.y = this.ground(p.x, p.z) + this.sink(A); return; } if (A.onChair) return;
        const s = this.slide; if (s) { K.moveCollide?.(p, s.x * dt, s.z * dt); const f = Math.exp(-dt * 5.6); s.x *= f; s.z *= f; if (Math.hypot(s.x, s.z) < .3) this.slide = null; }
        Game.keep(p); if (this.air.has(A)) { p.y = this.ground(p.x, p.z) + this.lift(A); this.land(A); } this.hangs(A);
    },
    /** a friend, after their place is known */
    rise(A, at) {
        const p = A.root.position, f = this.low.get(A);
        if (f) {
            const ms = now() - f.t; if (ms > FALL) { const [x, z] = at ? inn(at.x, at.z) : [0, 0]; if (at && (Math.hypot(x, z) > 4.9 || ms > 2600)) { p.set(at.x, 0, at.z); this.up(A); return; } if (A.root.visible) Party.show(A, false); }
            p.set(f.x, this.ground(f.x, f.z) + this.sink(A), f.z); return;
        }
        if (this.air.has(A)) { p.y = this.ground(p.x, p.z) + this.lift(A); this.land(A); } if (this.inside) this.hangs(A);
    },
    eyes: () => Game.eyes(),
    pace() { return this.inside ? Game.pace() * (now() < this.slow ? .5 : 1) : 0; },
    tick(dt, t) {
        this.sync(); this.door(); if (shell.visible && shellGlow) shellGlow.mat.uniforms.uTime.value = t; if (!this.inside) return;
        if (!this.led) { this.lead(dt); for (const o of Party.people.values()) this.rise(o.A, o.at); } this.led = false; // a page from before this file knows less
        for (const f of [hallGlow, lampGlow]) f.mat.uniforms.uTime.value = t; for (const f of [hallGlow, lampGlow, shellGlow]) f.mat.uniforms.uScale.value = K.glow.mat.uniforms.uScale.value;
        this.alone(); this.arena = Game.above(); chandelier.visible = ball.visible = !this.arena;
        const b = beatAt(), calm = K.calm(); if (ball && !calm) ball.rotation.y = t * .5;
        for (const m of beams) { const u = m.userData; _v.set(u.tx + (calm ? 0 : Math.sin(t * .45 + u.i * 2) * 1.7), 0, u.tz + (calm ? 0 : Math.cos(t * .37 + u.i * 1.6) * 1.5)).sub(m.position).normalize(); m.quaternion.setFromUnitVectors(_w.set(0, -1, 0), _v); m.material.uniforms.o.value = .2 + .14 * (calm ? .5 : (1 - b % 1)) * (Song.hush ? .2 : 1); m.visible = K.Lite.level < 2 && !this.arena; }
        Floor.tick(dt); Bits.tick(dt); Fx.tick(dt); DJ.tick(dt, t); Marks.tick(); crownLeader();
    }
};

/* =====================================================================
   the twelve games: what the room decided, shown
   ===================================================================== */
/** what to do, in one sentence; how fast one walks; a few words at the start */
const RULE = {
    fall: ['Гүйсэн хавтан чинь нурна. Нүхэн дээгүүр үсэрч, хамгийн удаан үлдээрэй.', 3.5, 'Зогсолтгүй гүй!'], color: ['Хөгжим зогсоход нэрлэсэн өнгөн дээр очоорой. Амжаагүй нь унана.', 3.7, 'Өнгөө ол!'], paint: ['Гүйсэн хавтан чинь таны өнгөтэй болно. Од барьвал эргэн тойрноо будна.', 4, 'Аль болох ихийг буд!'], still: ['DJ нуруугаа харуулж байхад урагшлаарай. Эргэж харахад нь хөдөлгөөнгүй зогс.', 1.3, 'Урагшил!'],
    beat: ['Сум дугуйн дээр ирэх агшинд доорх товчийг нь дараарай.', 0, 'Хэмнэлээ барь!'], repeat: ['Хөдөлгөөнийг хараад, яг тэр дарааллаар нь давтаарай.', 0, 'Сайн хараарай!'], chairs: ['Хөгжим зогсоход сандалд гүйж суугаарай. Нэг сандал үргэлж дутна.', 3.3, 'Тойрч бүжиглэ!'], crown: ['Титэмтэй хүнийг хүрээд эсвэл түлхээд булаа. Хамгийн удаан өмссөн нь ялна.', 3.6, 'Титмийг ав!'],
    gift: ['Бэлэг гарт чинь байвал найздаа хүрээд өг. Дэлбэрэхэд барьж байсан нь хасагдана.', 3.6, 'Бариулахгүй шүү!'], bar: ['Захиалгын дарааллаар хийж ундаа найруулна. Буруу хийвэл дахиад эхэлнэ.', 0, 'Захиалга ирлээ!'], draw: ['Нэг нь үг зурна, бусад нь дөрвөн үгнээс таана. Хурдан таасан нь илүү оноотой.', 0, 'Бэлдээрэй!'], lie: ['Өөрийнхөө тухай хоёр үнэн, нэг худал зүйл бичээрэй. Найзууд чинь худлыг нь олно.', 0, 'Бодоорой!']
};
const ROW = ['beat', 'repeat', 'draw', 'lie'], ABOVE = ['fall', 'color', 'paint', 'chairs', 'crown', 'gift'], RUNNING = { fall: ['play'], color: ['run', 'call'], paint: ['play'], chairs: ['music', 'sit'], crown: ['play'], gift: ['pass'] };
const POUR = [['Сүү', 0xf7f1e6], ['Жүрж', 0xff9b2f], ['Нэрс', 0x5a62d8], ['Гүзээлзгэнэ', 0xf0435c], ['Гаа', 0x3cc489], ['Мөс', 0xaee3ff]], DRINK = ['Цасан шуурга', 'Наран мандалт', 'Хөх тэнгэр', 'Хулан хурд', 'Өвлийн одод', 'Алтан намар', 'Сэрүүн салхи', 'Гал голомт', 'Шөнийн хот', 'Аварга'], INK = [0x2a1a22, 0xe8364a, 0xf59a23, 0x2fa85a, 0x2f7fe8, 0x9a52d8, 0xfffaf0];
const WAY = ['M12 20V5M5 12l7-7 7 7', 'M12 4v15M5 12l7 7 7-7', 'M20 12H5M12 5l-7 7 7 7', 'M4 12h15M12 5l7 7-7 7'], WAYS = ['Дээш', 'Доош', 'Зүүн', 'Баруун'], WAYCOL = [0xffc74a, 0x4aa8ff, 0xff6f8a, 0x5fd08a], KEY = { ArrowUp: 0, KeyW: 0, ArrowDown: 1, KeyS: 1, ArrowLeft: 2, KeyA: 2, ArrowRight: 3, KeyD: 3 };
const svg = (d, box = 24) => `<svg viewBox="0 0 ${box} ${box}" aria-hidden="true">${d}</svg>`, arrow = i => svg(`<path d="${WAY[i]}"/>`), places = l => l.map(nm).join(', '), TOUCH = K.IS_TOUCH ?? 'ontouchstart' in window;
const HAND = { run: ['Гүйх', '<circle cx="12" cy="12" r="9"/><path d="M12 6.5l2 2.3h-4zM12 17.5l2-2.3h-4zM6.500 12l2.300-2v4zM17.500 12l-2.3-2v4z"/>'], jump: ['Үсрэх', '<path d="M12 15V4M6.500 9.5L12 4l5.500 5.5M5 20h14"/>'], push: ['Түлхэх', '<path d="M3.500 12h9M8.500 7l5 5-5 5M17.500 4.5v15M20.500 8v8"/>'], snow: ['Цас шидэх', '<circle cx="15" cy="9" r="5.2"/><path d="M3.500 20l4.500-4.5M8.500 20.5l2.500-2.5M3.500 15l2-2"/>'], tap: ['Товч дарах', '<path d="M9 11V5.500a1.800 1.8 0 0 1 3.6 0V11l4.200 1.1a2.500 2.5 0 0 1 1.9 2.7l-.6 5.7H10l-4-5.3a1.700 1.7 0 0 1 2.6-2.2z"/>'], look: ['Хөшиж зогсох', '<path d="M3 12s3.500-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.8"/>'], pen: ['Зурах, таах', '<path d="M4 20l1-4.5L16 4.5l3.500 3.5L8.500 19z"/><path d="M14 6.5l3.500 3.5"/>'], word: ['Бичих, таах', '<path d="M4 5h16v11H10l-5 4v-4H4zM8 9h8M8 12h5"/>'] };
/** where a winner stands for the picture, and which way they look */
const SHOT = { x: 0, z: .5, a: Math.PI };
const HOW = { fall: ['run', 'jump', 'push'], color: ['run', 'jump', 'push'], paint: ['run', 'jump', 'push'], still: ['run', 'look'], beat: ['tap'], repeat: ['look', 'tap'], chairs: ['run', 'push'], crown: ['run', 'jump', 'push'], gift: ['run', 'jump', 'push'], bar: ['tap'], draw: ['pen'], lie: ['word'] };
/** what goes into a glass, drawn small */
const FRUIT = ['<path d="M15 5h10v5l3.200 5v19a3 3 0 0 1-3 3H14.800a3 3 0 0 1-3-3V15l3.200-5z" fill="#fff"/><path d="M11.800 21h16.400v13a3 3 0 0 1-3 3H14.800a3 3 0 0 1-3-3z" fill="#dbe8ff"/><rect x="14" y="3" width="12" height="4.5" rx="1.6" fill="#4f86dd"/><circle cx="20" cy="28" r="3.6" fill="#4f86dd"/>',
    '<circle cx="20" cy="20" r="16" fill="#ff8f1f"/><circle cx="20" cy="20" r="13.2" fill="#fff0cf"/>' + [0, 1, 2, 3, 4, 5, 6, 7].map(i => `<path d="M20 18.2L15.900 8.9a11.300 11.3 0 0 1 8.2 0z" fill="#ffa53a" transform="rotate(${i * 45} 20 20)"/>`).join(''),
    '<path d="M20 11c2-5 8-7 12-6-1 5-6 8-12 6z" fill="#3fae6c"/>' + [[13, 24, 9], [27, 25, 8.5], [20, 16, 8]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#4c55cf"/><circle cx="${x - 2.5}" cy="${y - 3}" r="${r * .32}" fill="#8f98ff"/><path d="M${x - 2.5} ${y + 1.5}l2.500-1.5 2.5 1.5-1 2.8h-3z" fill="#2f3796"/>`).join(''),
    '<path d="M20 37C9 30 5 21 8 14.5 11 9 17 10 20 12c3-2 9-3 12 2.5C35 21 31 30 20 37z" fill="#ef3550"/><path d="M20 13c-5 2-9 1-11-2 4-1 6-2 8-5 1 2 2 3 3 3s2-1 3-3c2 3 4 4 8 5-2 3-6 4-11 2z" fill="#3fae5c"/>' + [[14, 19], [20, 18], [26, 19], [17, 24], [23, 24], [20, 30]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="1" ry="1.6" fill="#ffd98a"/>`).join(''),
    '<path d="M19 36C5 33 3 18 8 8c10 2 16 14 11 28z" fill="#2fae72"/><path d="M21 36c-3-12 3-22 13-25 4 10 0 22-13 25z" fill="#4fd596"/><path d="M10 12c5 7 8 14 9 23M32 15c-5 6-9 13-11 20" stroke="#1d7a4d" stroke-width="1.4" fill="none"/>',
    '<path d="M20 4l14 7.5v17L20 36 6 28.5v-17z" fill="#bfe8ff"/><path d="M20 19.5L34 11.5v17L20 36z" fill="#8fd0f7"/><path d="M20 4l14 7.5-14 8-14-8z" fill="#ecf9ff"/><path d="M10 16v7M10 26v1.500" stroke="#fff" stroke-width="2"/>'].map(d => svg(`<g stroke="none">${d}</g>`, 40));
const CSS = `
.cl-ui,.cl-acts{position:absolute;pointer-events:none}.cl-ui button{pointer-events:auto}
/* who plays: a round badge for each in their own colour, the points under it; the time; the way out */
.pt-game.cl-hud{left:max(12px,env(safe-area-inset-left));right:max(12px,env(safe-area-inset-right));top:max(12px,env(safe-area-inset-top));transform:none;width:auto;max-width:none;padding:0;border:0;background:none;display:flex;flex-direction:column;align-items:flex-start;pointer-events:none}
.cl-hud .hd{position:absolute;right:0;top:0;display:flex;gap:6px;align-items:center}.cl-hud .hd b{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.cl-hud .hd time{min-width:0;height:38px;padding:0 13px;box-sizing:border-box;border-radius:19px;background:rgba(28,9,18,.78);display:grid;place-items:center;font-size:18px;color:#fff}.cl-hud .hd time:empty{display:none}.cl-hud .hd time.late{background:#c32338;color:#fff}
#party .cl-hud .hd button{order:0;pointer-events:auto;margin:0;height:38px;min-width:38px;padding:0 12px;border:0;border-radius:19px;background:rgba(28,9,18,.78);font-size:16px}
.cl-hud .pt-chips{order:1;flex-wrap:nowrap;gap:8px;max-width:none;padding:3px 0 0 3px}
.cl-hud .pt-chips span{position:relative;flex:none;width:42px;height:42px;padding:0;box-sizing:border-box;border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 34% 26%,color-mix(in srgb,var(--k) 62%,#fff),var(--k) 62%);background-color:var(--k);border:2px solid rgba(255,255,255,.5);box-shadow:0 4px 12px rgba(0,0,0,.35);font-weight:700;font-size:18px;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.4);transition:transform .2s}
.cl-hud .pt-chips span.me{color:#fff;border-color:#ffe6a8;box-shadow:0 0 0 3px rgba(255,220,140,.55),0 4px 12px rgba(0,0,0,.35)}
.cl-hud .pt-chips span b{position:absolute;left:50%;bottom:-11px;transform:translateX(-50%);margin:0;min-width:16px;padding:1px 7px 2px;border-radius:9px;background:#240c18;color:#ffe9c4;font-size:12.5px;line-height:1.25;text-align:center;text-shadow:none;font-variant-numeric:tabular-nums}
.cl-hud .pt-chips span.off{filter:grayscale(1) brightness(.7);opacity:.75;transform:scale(.88)}.cl-hud .pt-chips span.pick{border-color:#fff;box-shadow:0 0 0 3px #fff}
#party .cl-hud .pt-chips svg{position:absolute;left:50%;top:-13px;margin-left:-11px;width:22px;height:16px;fill:#ffd15c;stroke:#8a5210;stroke-width:1.3}
.cl-hud p{order:2;margin:19px 0 0 3px;padding:3px 11px 4px;border-radius:12px;background:rgba(28,9,18,.66);font-size:13.5px;color:#fff}.cl-hud .pt-heat{display:none}
.cl-top{left:0;right:0;top:max(114px,calc(env(safe-area-inset-top) + 104px));display:grid;justify-items:center}
.cl-call{position:relative;overflow:hidden;padding:7px 24px 10px;border-radius:20px;background:var(--c,rgba(28,9,18,.82));color:#fff;font-weight:700;font-size:clamp(24px,6.6vw,38px);line-height:1.1;text-align:center;text-shadow:0 1px 8px rgba(0,0,0,.45);box-shadow:0 8px 26px rgba(0,0,0,.35),inset 0 0 0 2px rgba(255,255,255,.22)}
.cl-call.go{background:#1f8a4c}.cl-call.wait{background:#b06a10}.cl-call.stop{background:#c32338}.cl-call.color{font-size:clamp(36px,10.5vw,62px);padding:9px 38px 17px;border-radius:26px}
.cl-call i{position:absolute;left:0;bottom:0;height:6px;width:100%;background:rgba(255,255,255,.85);transform-origin:0 50%;animation:cl-run linear forwards}@keyframes cl-run{to{transform:scaleX(0)}}
/* a jump, a push, a snowball */
.cl-acts{right:max(16px,env(safe-area-inset-right));bottom:max(24px,calc(env(safe-area-inset-bottom) + 16px));width:206px;height:120px}
#party .cl-act{position:absolute;pointer-events:auto;display:grid;place-content:center;justify-items:center;gap:0;padding:0;border:0;border-radius:50%;font-weight:700;touch-action:none;user-select:none;-webkit-user-select:none;transition:transform .09s,filter .2s}
#party .cl-act svg{width:34px;height:34px;stroke-width:2.3}.cl-act span{font-size:15.5px;line-height:1.1}
#party .cl-act.j{right:0;bottom:0;width:106px;height:106px;color:#4a2208;background:radial-gradient(circle at 36% 24%,#fff6dc,#ffd472 48%,#e39a35);box-shadow:0 9px 24px rgba(0,0,0,.42),inset 0 -7px 12px rgba(150,74,10,.38)}
#party .cl-act.p{right:118px;bottom:2px;width:82px;height:82px;color:#fff;background:radial-gradient(circle at 36% 24%,#ff9aa8,#d8344f 52%,#96182f);box-shadow:0 8px 20px rgba(0,0,0,.42),inset 0 -6px 10px rgba(70,4,18,.4)}#party .cl-act.p svg{width:28px;height:28px}.cl-act.p span{font-size:13.5px}
#party .cl-act.s{color:#17324d;background:radial-gradient(circle at 36% 24%,#fff,#dcecfb 52%,#9cc0e4);box-shadow:0 9px 24px rgba(0,0,0,.42),inset 0 -7px 12px rgba(40,80,130,.3)}.cl-act.s span{max-width:70px;font-size:14px}
.cl-act i{position:absolute;inset:-6px;border-radius:50%;background:conic-gradient(#fff calc(var(--q,1)*1turn),rgba(255,255,255,.2) 0);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 5px),#000 calc(100% - 4px));mask:radial-gradient(farthest-side,transparent calc(100% - 5px),#000 calc(100% - 4px));opacity:0;pointer-events:none}.cl-act.wait i{opacity:1}
#party .cl-act.wait{filter:saturate(.6) brightness(.78)}#party .cl-act:active,#party .cl-act.hit{transform:scale(.9)}#party .cl-act[hidden]{display:none}
.cl-act:has(kbd){padding-bottom:9px!important}.cl-act kbd{position:absolute;left:50%;bottom:-11px;transform:translateX(-50%);padding:1px 8px 2px;border-radius:7px;background:#240c18;color:#ffe9c4;font:600 11.5px/1.3 var(--font-ui)}
body.cl-look #party::before{content:"";position:fixed;inset:0;pointer-events:none;box-shadow:inset 0 0 110px 26px rgba(255,24,46,.5);animation:cl-red .7s ease-in-out infinite alternate}@keyframes cl-red{from{opacity:.55}}
body.cl-arena #toast{bottom:calc(max(18px,env(safe-area-inset-bottom) + 12px) + 138px)!important}body.cl-arena .pt-tag b{font-size:13px;padding:2px 8px 3px;border-radius:9px}
.cl-snowed{position:absolute;inset:0;opacity:0;pointer-events:none;background:radial-gradient(circle at 22% 26%,#fff 0 7%,transparent 12%),radial-gradient(circle at 74% 20%,#fff 0 5%,transparent 9%),radial-gradient(circle at 64% 70%,#fff 0 9%,transparent 15%),radial-gradient(circle at 14% 80%,#fff 0 4%,transparent 8%)}
.cl-low{left:50%;transform:translateX(-50%);bottom:max(16px,calc(env(safe-area-inset-bottom) + 10px));width:min(440px,calc(100vw - 24px));display:grid;gap:10px;justify-items:center}
/* before it begins, and three, two, one */
.cl-intro{position:absolute;inset:0;pointer-events:none}
.cl-intro>.c{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(380px,calc(100vw - 32px));box-sizing:border-box;padding:24px 24px 20px;border-radius:30px;background:linear-gradient(180deg,rgba(74,20,40,.94),rgba(30,9,20,.95));box-shadow:0 22px 70px rgba(0,0,0,.5),inset 0 0 0 1.5px rgba(242,214,150,.5);text-align:center;display:grid;gap:10px;justify-items:center;transition:opacity .28s,transform .28s;animation:cl-in .5s cubic-bezier(.2,1.3,.4,1)}@keyframes cl-in{from{opacity:0;transform:translate(-50%,-38%) scale(.86)}}
#party .cl-intro em svg{width:34px;height:34px;stroke-width:1.6;color:#3a1622}.cl-intro em{width:66px;height:66px;margin-top:-58px;border-radius:50%;display:grid;place-items:center;background:linear-gradient(160deg,#fff0c4,#dca64a);box-shadow:0 8px 24px rgba(0,0,0,.4)}
.cl-intro h2{margin:0;font:700 clamp(36px,10vw,50px)/1 "Cormorant Garamond",Georgia,serif;color:var(--gold2)}.cl-intro p{margin:0;font-size:17px;line-height:1.42;text-wrap:balance}
.cl-how{display:flex;gap:8px;margin-top:4px}.cl-how span{display:grid;justify-items:center;gap:3px;min-width:74px;padding:8px 8px 7px;border-radius:15px;background:rgba(255,236,200,.1);font-size:13px;color:#ffe9c4}#party .cl-how svg{width:24px;height:24px}
.cl-intro.go>.c{opacity:0;transform:translate(-50%,-64%) scale(.8)}
.cl-count{position:absolute;left:0;right:0;top:50%;transform:translateY(-58%);text-align:center;font:700 clamp(150px,46vw,260px)/1 "Cormorant Garamond",Georgia,serif;color:#fff3cf;text-shadow:0 6px 40px rgba(60,8,24,.85),0 0 90px rgba(255,190,90,.6)}.cl-count small{display:block;font:700 clamp(26px,7.4vw,40px)/1.2 var(--font-ui);text-shadow:0 3px 16px rgba(40,6,18,.95)}.cl-count.word{font:700 clamp(46px,14vw,92px)/1.05 var(--font-ui)}
/* the winner */
.cl-light{position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at 50% 44%,#fffaf0,#ffe0a0 55%,#e8a860);animation:cl-light .5s ease-out forwards}@keyframes cl-light{to{opacity:0}}
.cl-win{position:absolute;left:0;right:0;top:max(9dvh,calc(env(safe-area-inset-top) + 18px));display:grid;justify-items:center;gap:10px;padding:0 14px;text-align:center;pointer-events:none}
.cl-win h2{margin:0;font:700 clamp(50px,14.5vw,104px)/.95 "Cormorant Garamond",Georgia,serif;color:#fff0c8;text-shadow:0 4px 30px rgba(60,8,24,.95),0 0 70px rgba(255,180,80,.55);text-wrap:balance;animation:cl-pop .7s cubic-bezier(.2,1.5,.4,1)}@keyframes cl-pop{from{opacity:0;transform:scale(.5)}}
.cl-win p{margin:0;padding:6px 18px 8px;border-radius:18px;background:linear-gradient(180deg,#ffe9ae,#dfa445);color:#46200a;font-weight:700;font-size:19px;animation:cl-pop .7s .25s cubic-bezier(.2,1.5,.4,1) backwards}
.cl-rank{display:grid;grid-template-columns:34px 38px 1fr auto auto;align-items:center;gap:10px;min-height:52px;padding:4px 12px 4px 10px;border-radius:16px;background:rgba(255,255,255,.055);flex:none;animation:cl-row .45s cubic-bezier(.2,1.1,.4,1) backwards}@keyframes cl-row{from{opacity:0;transform:translateX(26px)}}
.cl-rank>i{width:32px;height:32px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-weight:700;font-size:16px;color:var(--text);background:rgba(255,255,255,.1)}.cl-rank.m1>i{background:linear-gradient(160deg,#fff0b8,#d99a2b);color:#4a2208}.cl-rank.m2>i{background:linear-gradient(160deg,#fff,#a9b4c4);color:#27313f}.cl-rank.m3>i{background:linear-gradient(160deg,#ffd0a6,#b56a34);color:#3f1c08}
.cl-rank em{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-weight:700;font-size:17px;color:#fff;background:var(--k);box-shadow:inset 0 0 0 2px rgba(255,255,255,.4)}.cl-rank span{font-size:17px;font-weight:600;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cl-rank small{font-size:14px;color:#dcc6c0}.cl-rank b{min-width:34px;text-align:right;font-size:18px;color:var(--gold2);font-variant-numeric:tabular-nums}
.cl-rank.m1{background:linear-gradient(90deg,rgba(255,214,130,.3),rgba(255,214,130,.09));box-shadow:inset 0 0 0 1px rgba(255,220,150,.4)}
/* arrows */
.cl-lanes{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;width:100%}
#party .cl-pad{position:relative;height:78px;border-radius:24px;border:0;background:linear-gradient(180deg,color-mix(in srgb,var(--c) 70%,#fff),var(--c) 45%,color-mix(in srgb,var(--c) 70%,#30101c));background-color:var(--c);color:#260d18;display:grid;place-items:center;touch-action:none;user-select:none;-webkit-user-select:none;box-shadow:0 6px 0 color-mix(in srgb,var(--c) 45%,#1c0610),0 12px 24px rgba(0,0,0,.4);transition:transform .06s,box-shadow .06s}#party .cl-pad svg{width:38px;height:38px;stroke-width:3.2}#party .cl-pad.on{transform:translateY(5px);box-shadow:0 1px 0 color-mix(in srgb,var(--c) 45%,#1c0610),0 0 34px var(--c);filter:brightness(1.18)}
.watch .cl-pad:not(.on){filter:saturate(.35) brightness(.62)}
.cl-track{width:100%;height:min(40vh,350px);display:block;margin-bottom:-4px}
.cl-judge{position:absolute;left:0;right:0;top:14px;text-align:center;font-weight:700;font-size:34px;color:#fff;opacity:0;text-shadow:0 3px 14px #2a0818,0 0 26px rgba(0,0,0,.6)}.cl-judge[data-q="3"]{color:#ffe08a}.cl-judge[data-q="0"]{color:#ffb0b0}
.cl-combo{position:absolute;right:4px;top:66px;text-align:center;font:700 42px/.9 var(--font-ui);color:#ffe08a;text-shadow:0 3px 14px #2a0818}.cl-combo small{display:block;font-size:13px;color:#fff}.cl-combo:empty{display:none}
.cl-sign{width:min(46vw,24vh,190px);aspect-ratio:1;border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 36% 26%,color-mix(in srgb,var(--c) 45%,#fff),var(--c) 60%);background-color:var(--c);color:#260d18;box-shadow:0 14px 44px rgba(0,0,0,.45),0 0 0 8px rgba(255,255,255,.16)}#party .cl-sign svg{width:58%;height:58%;stroke-width:3.2}.cl-sign.off{visibility:hidden}
.cl-tape{min-height:52px;padding:8px 16px;box-sizing:border-box;border-radius:26px;background:rgba(28,9,18,.82);display:flex;flex-wrap:wrap;gap:7px;align-items:center;justify-content:center;font-weight:600;font-size:20px}.cl-tape i{width:34px;height:34px;border-radius:50%;border:2.5px solid rgba(255,255,255,.35);display:grid;place-items:center;box-sizing:border-box}.cl-tape i.on{background:var(--c);border-color:#fff;color:#1c0d14;animation:cl-pop .25s cubic-bezier(.2,1.5,.4,1)}#party .cl-tape svg{width:21px;height:21px;stroke-width:3.4}.cl-tape b{color:#8df0b4;margin-left:6px}
/* the bar */
.cl-barui{gap:12px}.cl-counter{position:relative;width:100%;display:grid;grid-template-columns:1fr 116px;gap:14px;align-items:end}
.cl-ticket{position:relative;box-sizing:border-box;padding:13px 14px 16px 16px;background:linear-gradient(180deg,#fffaf0,#f3e6cf);color:#4a2430;border-radius:5px 5px 0 0;box-shadow:0 12px 30px rgba(0,0,0,.4);transform:rotate(-1.4deg);-webkit-mask:linear-gradient(#000 0 0) 0 0/100% calc(100% - 7px) no-repeat,radial-gradient(circle at 7px 0,#000 6.5px,transparent 7px) 0 100%/14px 7px repeat-x;mask:linear-gradient(#000 0 0) 0 0/100% calc(100% - 7px) no-repeat,radial-gradient(circle at 7px 0,#000 6.5px,transparent 7px) 0 100%/14px 7px repeat-x;animation:cl-in2 .3s ease-out}@keyframes cl-in2{from{opacity:0;transform:translateY(-22px) rotate(3deg)}}
.cl-ticket b{display:block;font:700 27px/1 "Cormorant Garamond",Georgia,serif;color:#7c1c34}.cl-ticket .seq{display:flex;flex-wrap:wrap;gap:5px;margin-top:9px}.cl-ticket .seq span{position:relative;width:38px;height:38px;border-radius:12px;display:grid;place-items:center;background:rgba(124,28,52,.08);box-sizing:border-box}#party .cl-ticket svg{width:29px;height:29px}.cl-ticket .seq .next{background:#fff;box-shadow:0 0 0 2.5px #c32338,0 4px 12px rgba(195,35,56,.35);transform:scale(1.1)}.cl-ticket .seq .done{opacity:.35}.cl-ticket .seq .done::after{content:"✓";position:absolute;right:-1px;bottom:-4px;font-weight:700;font-size:17px;color:#1f8a4c}
.cl-glass{position:relative;height:150px}#party .cl-glass svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}.cl-glass .new{animation:cl-fill .3s ease-out;transform-origin:50% 100%;transform-box:fill-box}@keyframes cl-fill{from{transform:scaleY(0)}}.cl-glass.cl-fresh{animation:cl-slide .32s cubic-bezier(.2,1.2,.4,1)}@keyframes cl-slide{from{opacity:0;transform:translateX(-60px)}}.cl-served{position:absolute;right:0;bottom:0;width:116px;height:150px;animation:cl-serve .75s ease-in forwards;pointer-events:none}@keyframes cl-serve{25%{transform:scale(1.12)}100%{opacity:0;transform:translate(34px,-150px) scale(.8)}}.cl-served::after{content:"+1";position:absolute;left:0;right:0;top:-34px;text-align:center;font-weight:700;font-size:34px;color:#ffe08a;text-shadow:0 2px 12px #2a0818}
.cl-pours{display:grid;grid-template-columns:repeat(3,1fr);gap:9px;width:100%}#party .cl-pours button{position:relative;height:74px;padding:0;border-radius:20px;border:0;background:linear-gradient(180deg,#fffaf0,#efdfc6);color:#4a2430;font-weight:700;font-size:14px;display:grid;place-content:center;justify-items:center;gap:1px;touch-action:none;user-select:none;-webkit-user-select:none;box-shadow:0 5px 0 color-mix(in srgb,var(--c) 72%,#5a3a30),0 10px 22px rgba(0,0,0,.35);transition:transform .06s}#party .cl-pours svg{width:40px;height:40px}#party .cl-pours button:active,#party .cl-pours button.hit{transform:translateY(4px);box-shadow:0 1px 0 color-mix(in srgb,var(--c) 72%,#5a3a30)}
/* paper and pen */
.cl-card{left:50%;transform:translateX(-50%);bottom:max(12px,env(safe-area-inset-bottom));width:min(440px,calc(100vw - 20px));box-sizing:border-box;padding:12px;border-radius:28px;background:linear-gradient(180deg,rgba(74,20,40,.95),rgba(30,9,20,.96));box-shadow:0 18px 60px rgba(0,0,0,.45),inset 0 0 0 1.5px rgba(242,214,150,.42);display:grid;gap:10px;justify-items:center;pointer-events:auto}
.cl-head{margin:3px 4px;font-size:20px;font-weight:700;line-height:1.25;text-align:center;text-wrap:balance;color:var(--gold2)}
.cl-time{position:relative;width:calc(100% - 12px);height:7px;border-radius:4px;background:rgba(255,255,255,.14);overflow:hidden}.cl-time i{position:absolute;inset:0;border-radius:4px;background:linear-gradient(90deg,#ff7a5a,#ffd27a 40%,#8fe0a8);transform-origin:0 50%;animation:cl-run linear forwards}
.cl-paper{width:min(100%,42dvh);aspect-ratio:1;border-radius:14px;touch-action:none;display:block;box-shadow:0 0 0 7px #c9964a,0 0 0 9px #7d5220,0 12px 28px rgba(0,0,0,.4);margin:9px 0}
.cl-picks{display:grid;grid-template-columns:1fr 1fr;gap:8px;width:100%}#party .cl-picks button{min-height:54px;padding:8px 14px;border-radius:17px;border:0;background:linear-gradient(180deg,#fffaf0,#efdfc6);color:#4a2430;font-size:18px;font-weight:700;overflow-wrap:anywhere;box-shadow:0 4px 0 #b08d62}#party .cl-picks button:active:not(:disabled){transform:translateY(3px);box-shadow:0 1px 0 #b08d62}#party .cl-picks .right{background:#1f9a54;color:#fff;box-shadow:0 4px 0 #12603a;opacity:1}#party .cl-picks .wrong{background:#8d2538;color:#fff;box-shadow:0 4px 0 #561320}#party .cl-picks button:disabled:not(.right,.wrong){opacity:.5}
.cl-tools{display:flex;flex-wrap:wrap;gap:9px;justify-content:center;align-items:center}#party .cl-tools button{width:42px;height:42px;padding:0;border-radius:50%;border:3px solid rgba(255,255,255,.35);transition:transform .12s}#party .cl-tools .on{border-color:#fff;transform:scale(1.16);box-shadow:0 0 0 3px var(--gold2)}#party .cl-tools .wipe{width:auto;padding:0 16px;border-radius:21px;background:rgba(255,255,255,.12);border-width:1px;font-size:15px;font-weight:600}
/* two truths and a lie */
.cl-form{display:grid;gap:9px;width:100%}.cl-form div{display:grid;grid-template-columns:1fr auto;gap:8px}#party .cl-form input{height:50px;min-width:0;padding:0 14px;border-radius:15px;border:0;background:#fffaf0;color:#3a1a24;font-size:16px;box-sizing:border-box}.cl-form input::placeholder{color:#9b7f78}#party .cl-form div button{min-width:78px;padding:0 12px;border-radius:15px;border:1.5px solid rgba(255,255,255,.3);background:rgba(255,255,255,.08);font-size:15px;font-weight:600}#party .cl-form div .on{background:#c32338;border-color:#ff9aa8;color:#fff;font-weight:700}
.cl-facts{display:grid;gap:9px;width:100%;perspective:900px}#party .cl-facts button{position:relative;min-height:58px;padding:9px 14px 9px 56px;border:0;border-radius:18px;text-align:left;font-weight:600;font-size:17px;line-height:1.3;overflow-wrap:anywhere;background:linear-gradient(180deg,#fffaf0,#efdfc6);color:#4a2430;box-shadow:0 4px 0 #b08d62;transition:transform .15s}#party .cl-facts button::before{content:attr(data-i);position:absolute;left:12px;top:50%;width:32px;height:32px;margin-top:-16px;border-radius:50%;display:grid;place-items:center;background:#7c1c34;color:#fff;font-weight:700;font-size:16px}
#party .cl-facts .on{box-shadow:0 0 0 3px #ffd36a,0 4px 0 3px #b08d62}#party .cl-facts .lie{background:linear-gradient(180deg,#e34a5e,#b01c34);color:#fff;box-shadow:0 4px 0 #6a0d1e;animation:cl-flip .6s ease-out}#party .cl-facts .lie::before{content:"✗";background:#fff;color:#b01c34}#party .cl-facts .true{background:linear-gradient(180deg,#e9f8ea,#c3e4c8);color:#1c4a2c;box-shadow:0 4px 0 #6fa67c;animation:cl-flip .6s ease-out}#party .cl-facts .true::before{content:"✓";background:#1f8a4c}@keyframes cl-flip{from{transform:rotateX(88deg)}}.cl-facts small{display:block;margin-top:3px;font-size:14px;font-weight:600;opacity:.95}
/* the wheel and the cup */
.cl-wheel{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:14px;background:radial-gradient(circle at 50% 46%,rgba(90,22,48,.72),rgba(14,4,10,.86));pointer-events:auto}.cl-wheel h2{margin:0;font:700 clamp(30px,8vw,44px)/1.1 "Cormorant Garamond",Georgia,serif;color:var(--gold2)}.cl-wheel p{margin:0;min-height:42px;font-weight:700;font-size:30px;text-align:center}
.cl-wheel .spin{position:relative;width:min(84vw,56dvh,460px);aspect-ratio:1}.cl-wheel canvas{width:100%;height:100%;display:block}.cl-wheel .spin i{position:absolute;left:50%;top:-9px;margin-left:-15px;border:15px solid transparent;border-top:28px solid #fff;filter:drop-shadow(0 2px 4px rgba(0,0,0,.5))}
.cl-cup{position:absolute;left:0;right:0;top:max(20px,env(safe-area-inset-top));text-align:center;padding:0 16px}.cl-cup h2{margin:0 0 10px;font:700 clamp(32px,8.6vw,54px)/1.08 "Cormorant Garamond",Georgia,serif;color:#ffe6b0;text-shadow:0 3px 22px #000;text-wrap:balance}.cl-cup div{display:flex;flex-wrap:wrap;gap:6px 8px;justify-content:center}.cl-cup span{padding:4px 13px 6px;border-radius:12px;background:rgba(20,8,14,.78);font-size:16px}
body:is(.cl-fixed,.cl-podium,.cl-end) #joy{display:none!important}body.cl-fixed #toast{bottom:auto!important;top:max(106px,calc(env(safe-area-inset-top) + 96px))!important}body:is(.cl-draw,.cl-lie,.cl-end) .pt-tags{display:none}body.cl-end #toast{display:none!important}
@media (prefers-reduced-motion:reduce){.cl-intro>.c,.cl-win *,.cl-rank,.cl-ticket,.cl-glass,.cl-glass .new,.cl-tape i,.cl-facts button{animation:none!important}}
@media (max-width:379px){.cl-rank{grid-template-columns:27px 32px 1fr auto auto;gap:7px;padding:4px 9px 4px 7px}.cl-rank>i{width:26px;height:26px;font-size:14px}.cl-rank em{width:31px;height:31px;font-size:15px}.cl-rank span{font-size:16px}.cl-rank small{font-size:13px}.cl-rank b{min-width:28px;font-size:17px}}
@media (min-aspect-ratio:1/1){.cl-top{top:max(14px,env(safe-area-inset-top))}}
@media (max-height:480px){body.cl-fixed #toast{top:58px!important}.cl-hud p{margin-top:16px}.cl-low{width:min(620px,calc(100vw - 24px));gap:6px;bottom:8px}#party .cl-pad{height:54px;border-radius:18px}.cl-track{height:44dvh}.cl-sign{width:26dvh}.cl-tape{min-height:40px;padding:4px 14px}
.cl-intro>.c{top:54%;width:min(560px,calc(100vw - 40px));padding:14px 22px;gap:7px}.cl-intro em{display:none}.cl-intro h2{font-size:32px}.cl-intro p{font-size:15.5px}.cl-how span{grid-auto-flow:column;align-items:center;padding:5px 12px}.cl-count{font-size:62dvh}.cl-count.word{font-size:22dvh}
body.cl-arena #toast{bottom:max(14px,env(safe-area-inset-bottom))!important}.cl-acts{bottom:14px}#party .cl-act.j{width:92px;height:92px}#party .cl-act.p{right:102px;width:74px;height:74px}
.cl-barui{grid-template-columns:auto 1fr;align-items:end;width:min(760px,calc(100vw - 24px))}.cl-counter{width:330px;grid-template-columns:1fr 84px}.cl-glass,.cl-served{height:112px;width:84px}#party .cl-pours button{height:62px;font-size:13px}#party .cl-pours svg{width:32px;height:32px}.cl-ticket b{font-size:22px}
.cl-card{left:auto;right:max(10px,env(safe-area-inset-right));transform:none;bottom:8px;width:min(400px,56vw);padding:8px;gap:6px}.cl-paper{width:min(100%,56dvh);margin:7px 0}.cl-head{font-size:16px}#party .cl-picks button{min-height:42px;font-size:15px;padding:5px 10px}#party .cl-facts button{min-height:46px;font-size:15px}#party .cl-tools button{width:32px;height:32px}
.cl-wheel{grid-template-columns:auto auto;gap:8px 28px}.cl-wheel .spin{width:80dvh;grid-row:1/3}.cl-cup h2{font-size:30px}.cl-win{top:10px}.cl-win h2{font-size:52px}}
`;
const Game = {
    id: '', s: null, no: 0, ends: 0, ui: null, big: null, mine: null, queue: [], sending: false, out: new Set(), cam: null, seated: 0, aim: 0, pick: 0, wait: {}, helped: {}, eye: null, fin: null, fly: null, heat: 0, tools: null,
    get G() { return PartyGame.now?.club ? PartyGame.now : null; },
    me() { return Party.n; }, playing() { const G = this.G; return Boolean(G?.here && G.phase === 'play' && this.s?.live.includes(Party.n)); },
    left() { return Math.max(0, (this.ends - now()) / 1000); },
    /** a game on the floor of light is seen from above */
    above() { const G = this.G; return Boolean(this.fin?.held || (G?.here && (ABOVE.includes(G.id) || G.id === 'still'))); },
    /* ---------- from the room ---------- */
    hear(G, old) {
        const d = G.club, before = this.no === G.no ? this.s : null, fresh = this.no !== G.no; this.no = G.no; this.id = G.id; this.s = d; this.heard = now(); this.ends = G.phase === 'play' ? now() + d.left : G.ends;
        if (fresh) { this.out.clear(); this.seated = this.aim = this.pick = this.heat = 0; this.mine = null; this.lines = []; this.queue = []; this.wait = {}; this.helped = {}; this.homing = this.lookAt = 0; if (G.phase === 'play') for (const n of G.in) if (!d.live.includes(n)) this.out.add(n); }
        if (Party.stage !== 'in') return;
        if (!G.in.includes(Party.n)) return; // came in the middle of a game that cannot be joined: they watch
        if (!G.here) this.arrive(G);
        if (G.phase !== 'play') { this.intro(G); return; }
        if (!before || before.phase === 'ready') { this.big?.remove(); this.big = null; this.stage(); }
        const turned = !before || before.phase !== d.phase || before.round !== d.round; if (turned) this.turn(before, d);
        this.each(d, before); this.offer(); PartyGame.draw();
    },
    arrive(G) {
        this.unfin(); this.tidy(); G.here = true; Party.closeSheet(); document.getElementById('toast')?.replaceChildren(); Wheel.close(); Party.chat.hidden = true; document.activeElement?.blur?.(); if (K.me.pact) Party.play(K.me, 'stop'); document.body.classList.add('pt-gaming', 'cl-' + G.id); podium && (podium.visible = false);
        this.cam ??= { d: Cam.distT, p: Cam.pitch, fp: Cam.fp }; Cam.fp = false; this.eye = null; if (ROW.includes(G.id) || G.id === 'bar') document.body.classList.add('cl-fixed'); else if (ABOVE.includes(G.id)) document.body.classList.add('cl-arena');
        this.home(G); Club.sync(); PartyGame.panel(); const box = PartyGame.box; box.classList.add('cl-hud'); PartyGame.chips.onpointerdown = e => { const n = +e.target.closest?.('[data-n]')?.dataset.n; if (n && this.out.has(Party.n) && this.s.live.includes(n)) { this.pick = this.aim = n; this.chips(); } };
    },
    /** where everybody stands when it begins */
    home(G) {
        const i = Math.max(0, G.in.indexOf(Party.n)), k = G.in.length; let x, z, h;
        if (ROW.includes(G.id)) [x, z, h] = [(i - (k - 1) / 2) * .92, .9, 0]; else if (G.id === 'still') [x, z, h] = [(i - (k - 1) / 2) * .84, 5.9, Math.PI];
        else if (G.id === 'bar') { const a = Math.PI / 2 + (i - (k - 1) / 2) * -.17; [[x, z], h] = [round(a, 5.7), a]; }
        else { const a = i / k * TAU + .3, r = G.id === 'chairs' ? 3.6 : 2.95; [[x, z], h] = [round(a, r), a + Math.PI]; }
        this.go(x, z, h);
    },
    go(x, z, h) { const [u, v] = out(x, z); Club.air.delete(K.me); Club.slide = null; PartyGame.place(u, v, AT.a + h); },
    /** what it is and how it is played; then three, two, one */
    intro(G) {
        if (this.big?.dataset.no === String(G.no)) return; this.big?.remove(); const b = this.big = el('div', 'cl-intro'), c = el('div'), e = el('em'), how = el('div', 'cl-how'); c.className = 'c'; b.dataset.no = G.no; e.innerHTML = svg(K.icons?.[G.id] || HAND.run[1]);
        for (const k of HOW[G.id]) { const q = el('span'); q.innerHTML = svg(HAND[k][1]); q.append(HAND[k][0]); how.append(q); }
        c.append(e, el('h2', '', PartyGame.list[G.id][0]), el('p', '', RULE[G.id][0]), how); b.append(c); Party.root.append(b); Floor.set('dance'); cue.good(); this.told = 0;
        if (G.id === 'still') { for (const o of all()) if (G.in.includes(o.n) && o.A !== K.me) o.A.landed = 0; }
    },
    /** @param s seconds that are left before it begins */
    count(s) {
        const b = this.big; if (!b || this.told === s || s > 3) return; this.told = s; b.classList.add('go'); b.querySelector('.cl-count')?.remove(); if (s < 1) return; const c = el('div', 'cl-count', String(s)); c.append(el('small', '', RULE[this.id][2])); b.append(c); Sfx.beep(false);
        if (!K.calm()) c.animate?.([{ opacity: 0, transform: 'translateY(-58%) scale(1.9)' }, { opacity: 1, transform: 'translateY(-58%) scale(1)', offset: .22 }, { opacity: 1, transform: 'translateY(-58%) scale(.96)', offset: .75 }, { opacity: 0, transform: 'translateY(-58%) scale(.7)' }], { duration: 980, fill: 'forwards' });
    },
    /** one big word over everything for a moment */
    flash(text, ms = 900) { this.word1?.remove(); const w = this.word1 = el('div', 'cl-count word', text); Party.root.append(w); const f = () => { w.remove(); if (this.word1 === w) this.word1 = null; }; if (w.animate && !K.calm()) w.animate([{ opacity: 0, transform: 'translateY(-58%) scale(.4)' }, { opacity: 1, transform: 'translateY(-58%) scale(1.12)', offset: .2 }, { opacity: 1, transform: 'translateY(-58%) scale(1)', offset: .7 }, { opacity: 0, transform: 'translateY(-58%) scale(1.25)' }], { duration: ms, easing: 'ease-out', fill: 'forwards' }); setTimeout(f, ms); },
    /** the buttons, the paper, the glass: what this game needs on the screen */
    stage() {
        this.ui?.remove(); this.ui = null; this.tools?.remove(); this.tools = null; const id = this.id, box = (...c) => { this.ui = el('div', 'cl-ui ' + c.join(' ')); Party.root.append(this.ui); return this.ui; };
        this.call = null; if (['color', 'still', 'chairs', 'gift', 'crown', 'fall', 'paint'].includes(id)) { this.call = el('div', 'cl-call'); this.call.setAttribute('role', 'status'); this.call.hidden = true; box('cl-top').append(this.call); }
        if (id === 'beat') this.beatStage(box('cl-low')); if (id === 'repeat') this.moveStage(box('cl-low')); if (id === 'bar') this.barStage(box('cl-low', 'cl-barui')); if (id === 'draw' || id === 'lie') box('cl-card');
        if (ABOVE.includes(id)) this.buttons(); if (this.left() * 1000 > 2500) { this.flash('Эхэл!', 800); Sfx.beep(true); }
    },
    /* ---------- jumping, pushing, throwing snow ---------- */
    buttons() {
        const box = this.tools = el('div', 'cl-acts'), make = (k, cls, icon, key) => { const b = el('button', 'cl-act ' + cls); b.innerHTML = '<i></i>' + svg(HAND[icon][1]); b.append(el('span', '', HAND[icon][0])); if (!TOUCH) b.append(el('kbd', '', key)); b.onpointerdown = e => { e.preventDefault(); this.act(k); }; b.onclick = e => { if (!e.detail) this.act(k); }; b.oncontextmenu = e => e.preventDefault(); box.append(b); return b; };
        this.btn = { jump: make('jump', 'j', 'jump', 'Space'), push: make('push', 'p', 'push', 'F'), snow: make('snow', 'j s', 'snow', 'Space') }; this.snowed = el('div', 'cl-snowed'); box.before?.(this.snowed); Party.root.append(this.snowed, box); this.offer();
    },
    /** may this visitor jump and push now, or only throw snow from the side? */
    offer() {
        if (!this.tools || !this.s) return; const out = this.out.has(Party.n), on = Boolean(RUNNING[this.id]?.includes(this.s.phase)) && !this.seated, live = this.s.live.includes(Party.n);
        this.btn.jump.hidden = this.btn.push.hidden = out || !live || !on; this.btn.snow.hidden = !out || !on || !this.s.live.length;
    },
    act(k) {
        const G = this.G, T = now(), A = K.me, b = this.btn?.[k]; if (!G?.here || G.phase !== 'play' || !b || b.hidden || T < (this.wait[k] || 0) || Club.low.has(A)) return; const p = A.root.position, face = o => { const q = o.root.position; A.heading = Math.atan2(q.x - p.x, q.z - p.z); };
        if (k === 'jump') { if (Club.air.has(A)) return; Club.leap(A); this.send({ jump: 1 }); }
        else if (k === 'push') { const o = this.nearest(MOVE.reach + .15); if (o) face(o.A); act(A, 'push', .5); Sfx.push(); this.send({ push: 1 }); }
        else { const o = this.s.live.includes(this.aim) && body(this.aim); if (!o) return; face(o); Party.play(A, 'throw'); this.send({ snow: this.aim }); }
        this.wait[k] = T + MOVE[k]; b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 110); navigator.vibrate?.(12);
    },
    nearest(far) { const p = K.me.root.position; let best = null; for (const o of Party.people.values()) if (this.s.live.includes(o.n) && !Club.low.has(o.A)) { const q = o.A.root.position, d = Math.hypot(q.x - p.x, q.z - p.z); if (d < far) { far = d; best = o; } } return best; },
    /** the rings round the buttons fill again; from the side one aims at the nearest, or at whom one touched */
    ready() {
        if (!this.tools) return; const T = now(); for (const k of ['jump', 'push', 'snow']) { const b = this.btn[k]; if (b.hidden) continue; const left = Math.max(0, (this.wait[k] || 0) - T), q = left ? Math.round((1 - left / MOVE[k]) * 50) / 50 : 1; if (b._q === q) continue; b._q = q; b.style.setProperty('--q', q); b.classList.toggle('wait', left > 0); }
        const was = this.aim; if (!this.out.has(Party.n)) this.aim = 0; else if (this.s.live.includes(this.pick) && body(this.pick)) this.aim = this.pick; else { const o = this.nearest(99); this.pick = 0; if (!o || !this.s.live.includes(this.aim)) this.aim = o?.n || 0; else { const p = K.me.root.position, d = A => A ? Math.hypot(A.root.position.x - p.x, A.root.position.z - p.z) : 99; if (d(o.A) < d(body(this.aim)) - .8) this.aim = o.n; } } if (was !== this.aim) this.chips();
    },
    shout(text, kind = '', col, ms) { const c = this.call; if (!c) return; c.hidden = !text; c.textContent = text; c.className = 'cl-call ' + kind; c.style.setProperty('--c', col === undefined ? '' : css(col)); if (ms > 0) { const i = el('i'); i.style.animationDuration = ms + 'ms'; c.append(i); } if (text && c.animate && !K.calm()) c.animate([{ transform: 'scale(.6)' }, { transform: 'scale(1.1)', offset: .55 }, { transform: 'scale(1)' }], { duration: 280 }); },
    /** a new half of the round */
    turn(old, d) {
        const id = this.id, live = d.live.includes(Party.n), set = (m, o) => Floor.set(m, o);
        if (id === 'fall') { if (d.phase === 'play') { set('dance'); for (const n of d.gone) Floor.drop(n, 0); if (old?.phase === 'rest') { this.back(); this.flash('Хоёр дахь тойрог!', 1300); Sfx.beep(true); } } }
        else if (id === 'color') {
            Song.quiet(d.phase !== 'run'); if (d.phase === 'run') { set('map', { map: d.map, call: -1 }); this.shout('Бүжиглэ!'); }
            else { if (Floor.map !== d.map) set('map', { map: d.map }); Floor.call = d.call; const [name, c] = NAMED[d.call]; if (d.phase === 'call') { Floor.hurry = this.ends; this.shout(name + '!', 'color', c, d.left); mgSnd(81, .45, .4); Sfx.alarm(); } else { Floor.map.split('').forEach((v, i) => { if (+v !== d.call) Floor.drop(i, 0); }); Fx.jolt(.35); this.shout(''); } }
        } else if (id === 'paint') { set('paint', { own: { ...d.own }, star: d.star }); this.tally(); }
        else if (id === 'still') {
            const look = d.phase === 'look'; if (look) this.lookAt = now(); Song.quiet(d.phase !== 'go'); DJ.back = d.phase === 'go' ? 1 : 0; Floor.set('dance', { wash: look ? 0xff2f3f : d.phase === 'turn' ? 0xffb52e : 0x2fc46a }); document.body.classList.toggle('cl-look', look); this.shout(look ? 'Бүү хөдөл!' : d.phase === 'turn' ? 'Зогс!' : 'Урагш!', look ? 'stop' : d.phase === 'turn' ? 'wait' : 'go'); if (d.phase === 'turn') { cue.bad(); Sfx.alarm(); }
        } else if (id === 'beat') this.beatBegin(d); else if (id === 'repeat') this.moveTurn(d);
        else if (id === 'chairs') {
            Song.quiet(d.phase !== 'music'); if (d.phase === 'music') { this.stand(); set('dance'); { const p = K.me.root.position, [x, z] = inn(p.x, p.z), h = Math.atan2(x, z), [u, v] = round(h, 3); if (live && Math.hypot(x, z) < 2.45) this.go(u, v, h + Math.PI); } /* up from the chair and out of the ring */ stools.forEach((g, i) => { const c = d.chairs[i]; g.visible = Boolean(c); if (c) { g.position.set(c.x, TOP, c.z); g.born = now() + i * 90; } }); this.shout(live ? 'Тойрч бүжиглээрэй' : ''); }
            else if (d.phase === 'sit') { Floor.set('dance', { wash: 0xff5a4a, keep: true }); this.shout('Суу!', 'stop', undefined, d.left); mgSnd(84, .5, .4); Sfx.alarm(); } else this.shout('');
        } else if (id === 'gift') { if (d.phase === 'pass') { set('dance', { wash: 0xff8a4a }); this.heat = 0; this.hold(d.by); } }
        else if (id === 'draw') this.drawTurn(d); else if (id === 'lie') this.lieTurn(d);
    },
    /** every word of the room about the game */
    each(d, old) {
        const id = this.id; if (id === 'gift') this.hold(d.phase === 'pass' ? d.by : 0); if (id === 'crown') { this.crownTo(d.by, d.at); if (!old || old.phase === 'ready') { Floor.set('dance', { wash: 0xffb52e }); this.shout('Титмийг ав!', 'go'); } }
        if (id === 'chairs' && d.phase !== 'music') for (const [i, n] of Object.entries(d.by)) this.sit(n, +i);
        if (id === 'draw') this.drawEach(d); if (id === 'lie') this.lieEach(d); if (id === 'bar' && !old) this.barDraw();
    },
    news(no, list) {
        if (this.G?.no !== no || !this.G.here) return; const mine = n => n === Party.n, at = A => spot(A);
        for (const [k, d] of list) {
            if (k === 'tile') Floor.drop(...d); else if (k === 'heal') { Floor.heal(d, t => Math.random() * 160); Sfx.grow(); }
            else if (k === 'jump') { if (!mine(d)) Club.leap(body(d)); }
            else if (k === 'push') {
                const A = body(d.n), B = d.to ? body(d.to) : null; if (!mine(d.n)) { act(A, 'push', .5); Sfx.push(); } if (!B) continue; const [x, z] = at(B); act(B, 'trip', .8); Sfx.bump(); Fx.dust(x, z, 12, 0xffe3b0, 2.6); Fx.spark(x, 1.15, z, 9, [0xffe29a, 0xffffff], 2.6);
                if (mine(d.to)) { Club.shove(d.x, d.z, 7.8); Fx.jolt(.3); navigator.vibrate?.(60); say(`${nm(d.n)} таныг түлхлээ!`, 1300); } else if (mine(d.n)) navigator.vibrate?.(25);
            } else if (k === 'snow') { const A = body(d.n); if (A && !mine(d.n)) Party.play(A, 'throw'); Fx.throw(d); }
            else if (k === 'hit') {
                const B = body(d.to); if (!B) continue; Fx.struck(d.n, B); act(B, 'hit', .9);
                if (mine(d.to)) { Club.shove(d.x, d.z, 3.6); Club.slow = now() + 900; navigator.vibrate?.(70); say(`${nm(d.n)} цасаар оносон!`, 1400); if (!K.calm()) this.snowed?.animate?.([{ opacity: .92 }, { opacity: .8, offset: .3 }, { opacity: 0 }], { duration: 900, easing: 'ease-in' }); } else if (mine(d.n)) { say(`Оносон! ${nm(d.to)} удааширлаа`, 1400); cue.good(); }
            } else if (k === 'by') this.helped[d.n] = d.by;
            else if (k === 'fell') {
                this.out.add(d); const by = this.helped[d]; Club.drop(body(d)); Fx.jolt(mine(d) ? .5 : .16);
                if (mine(d)) { say(by ? `${nm(by)} таныг унагалаа! Одоо цасаар шидээрэй` : 'Унлаа! Одоо найзууд руугаа цас шидээрэй', 3200); navigator.vibrate?.([60, 40, 90]); setTimeout(() => this.aside(), FALL); } else { say(mine(by) ? `Таны түлхэлтээр ${nm(d)} уналаа!` : by ? `${nm(by)} түлхээд, ${nm(d)} уналаа!` : `${nm(d)} уналаа`, 1900); if (mine(by)) { cue.win(); act(K.me, 'cheer', 1.6); } } this.offer();
            } else if (k === 'out') { this.out.add(d); if (mine(d)) { say(this.id === 'chairs' ? 'Сандал үлдсэнгүй! Дараагийн удаа амжаарай' : 'Энэ удаа ийм л байна. Дэмжээрэй!', 3000); if (!ROW.includes(this.id)) setTimeout(() => this.aside(), 1500); } else say(`${nm(d)} хасагдлаа`, 1800); act(body(d), 'hit', .9); this.offer(); }
            else if (k === 'paint') { let own = 0; for (const [t, n] of d) { Floor.own[t] = n; Floor.pop(t); if (mine(n)) own++; } if (own) Sfx.pop(this.step = (this.step || 0) + 1); this.tally(); }
            else if (k === 'star') { const t = Floor.tiles[Floor.star]; Floor.star = d.t; if (d.t >= 0) { say('Од гарлаа!', 1500); mgSnd(88, .3, .3); } else if (d.n) { say(mine(d.n) ? 'Од таных!' : `${nm(d.n)} од авлаа`, 1500); cue.good(); if (t) { Fx.wave(t.x, t.z, seat(d.n), 2.6, 520); Fx.spark(t.x, .6, t.z, 22, [0xffe29a, seat(d.n)], 3.4); } } }
            else if (k === 'back') { const A = body(d); if (A) { act(A, 'hit', .9); const [x, z] = at(A); Fx.wave(x, z, 0xff3040, 1.6, 420); } if (mine(d)) { cue.bad(); navigator.vibrate?.(90); say('Хөдөлчихлөө! Эхнээсээ', 1800); this.lineUp(420); } else say(`${nm(d)} хөдөлчихлөө`, 1500); }
            else if (k === 'lap') { const A = body(d); if (A) { Party.play(A, 'cheer'); const [x, z] = at(A); Bits.burst(x, 1.7, z, 60, 4); } cue.win(); if (mine(d)) { say('Хүрлээ! Дахиад нэг оноо аваарай', 2200); this.lineUp(900); } else say(`${nm(d)} DJ-д хүрлээ!`, 1800); this.s.score[d] = (this.s.score[d] || 0) + 1; PartyGame.draw(); }
            else if (k === 'line') { if (mine(d)) { this.lined(); const [x, z] = at(K.me); Fx.wave(x, z, seat(d), 1.5, 420); } }
            else if (k === 'score') { const { run, ...score } = d; this.runs = {}; for (const n in score) if (score[n] > (this.s.score[n] || 0)) this.runs[n] = 1; Object.assign(this.s.score, score); PartyGame.draw(); }
            else if (k === 'move') { const A = body(d.n); if (A && !mine(d.n)) this.dance(A, d.i); if (d.all && !mine(d.n)) say(`${nm(d.n)} дууслаа`, 1200); }
            else if (k === 'sat') { this.sit(d.n, d.i); mgSnd(72, .3, .15); Sfx.land(.6); }
            else if (k === 'crown') { const was = this.s.by; this.crownTo(d, this.s.at); if (d) { Sfx.crown(); const A = body(d); if (A) { const [x, z] = at(A); Fx.wave(x, z, 0xffd36a, 2, 480); Fx.spark(x, 1.9, z, 16, [0xffe29a, 0xffffff], 2.8); } if (mine(d)) navigator.vibrate?.(60); say(mine(d) ? 'Титэм таных! Зугтаарай!' : was ? `${nm(d)} титмийг булаалаа!` : `${nm(d)} титэм өмслөө!`, 1500); this.shout(mine(d) ? 'Зугт!' : 'Бариад ав!', mine(d) ? 'go' : 'wait'); } }
            else if (k === 'give') { this.hold(d); Sfx.push(); mgSnd(74, .4, .15); if (mine(d)) navigator.vibrate?.(60); }
            else if (k === 'heat') { this.heat = d; const A = body(this.holder); if (A && d > 1) { const [x, z] = at(A); Fx.wave(x, z, 0xff5a30, 1.5, 380); } }
            else if (k === 'boom') this.boom(d); else if (k === 'pour') this.barNews(d); else if (k === 'ink') { this.lines.push(d); this.stroke(d); } else if (k === 'wipe') { this.lines = []; this.wipe(); }
            else if (k === 'guess') { if (d.right) { cue.good(); if (!mine(d.n)) say(`${nm(d.n)} таалаа!`, 1500); else { const A = K.me; act(A, 'cheer', 1.6); } } else if (mine(d.n)) cue.bad(); }
        }
    },
    /** the gift bursts: light, thunder, and everybody near is blown away from it */
    boom(n) {
        this.out.add(n); const A = body(n), mine = n === Party.n; this.hold(0); this.shout('БҮМ!', 'stop'); Sfx.boom(); mgSnd(36, .8, .9);
        if (A) { const [x, z] = spot(A); Fx.wave(x, z, 0xffb14a, 8, 760); Fx.wave(x, z, 0xffffff, 4, 420); Fx.spark(x, 1.1, z, LOW ? 24 : 60, [0xffd36a, 0xff7a3a, 0xff3a4a, 0xffffff], 6); Bits.burst(x, 1.3, z, 110, 5); Fx.jolt(mine ? 1 : .7); Club.leap(A); setTimeout(() => act(A, 'trip', 1), MOVE.air);
            for (const o of all()) if (o.n !== n && this.s.live.includes(o.n)) { const [u, v] = spot(o.A), d = Math.hypot(u - x, v - z) || 1; if (d > 5) continue; act(o.A, 'trip', .9); if (o.A === K.me) Club.shove((u - x) / d, (v - z) / d, 8 - d * 1.1); } }
        if (mine) { navigator.vibrate?.([80, 40, 160]); setTimeout(() => this.aside(), 1700); } say(mine ? 'Таны гарт дэлбэрлээ!' : `Бэлэг дэлбэрлээ! ${nm(n)} хасагдлаа`, 2400); this.offer();
    },
    secret(d) { if (d.no !== this.no) return; this.own = d; if (this.id === 'draw') this.drawEach(this.s); if (this.id === 'lie' && d.vote !== undefined) { this.mine = d.vote; this.lieEach(this.s); } },
    /* ---------- walking in a game ---------- */
    pace() { const G = this.G; if (!G?.here) return 0; const v = RULE[G.id]?.[1] || 0; if (G.id === 'crown' && this.s?.by === Party.n) return v * .88; if (G.id === 'gift' && this.s?.by === Party.n) return v * 1.1; return v; },
    still() { const G = this.G; if (this.fin) return true; if (!G?.here) return Boolean(podium?.visible); return ROW.includes(G.id) || G.id === 'bar' || Boolean(this.seated) || Club.low.has(K.me) || (G.id === 'still' && (G.phase === 'ready' || now() < this.homing)); },
    /** the floor is for those who play: they stay on it, whoever is out walks round it */
    may(u, v, r) {
        const G = this.G; if (podium?.visible && Math.abs(u) < 1.9 && Math.abs(v + 1.1) < .75) return false; if (!G?.here || !ABOVE.includes(G.id)) return true;
        if (this.out.has(Party.n)) return r > 4.95 && r < 6.4 && v < 5.9; if (G.id === 'chairs' && G.phase === 'play' && this.s.phase === 'music') return r > 2.35 && r < 4.62; return r < 4.62;
    },
    /** nobody is left standing where they could not walk from */
    keep(p) { const G = this.G; if (!G?.here || !ABOVE.includes(G.id) || this.out.has(Party.n) || G.phase !== 'play' || !this.s?.live.includes(Party.n)) return; const [x, z] = inn(p.x, p.z), r = Math.hypot(x, z); if (r < 4.63) return; [p.x, p.z] = out(x / r * 4.55, z / r * 4.55); },
    /** «Бүү хөдөл»: which look of the DJ this page knows of. The room does not count steps from before that, so a slow line is no reason to go back */
    eyes() { const G = this.G; if (!G?.here || G.id !== 'still' || G.phase !== 'play' || !this.s) return undefined; return this.s.phase === 'look' && now() > this.lookAt + 380 ? this.s.look : 0; },
    /** back to the line, and nobody walks on before the room has seen them there */
    lineUp(ms) { const no = this.no; this.homing = now() + ms + 2600; setTimeout(() => { if (this.G?.no === no) this.home(this.G); }, ms); },
    lined() { this.homing = 0; if (this.s?.back) this.s.back = this.s.back.filter(n => n !== Party.n); },
    aside() { if (!this.G?.here || !this.out.has(Party.n)) return; this.stand(); const f = Club.low.get(K.me), p = f || K.me.root.position, [x, z] = inn(p.x, p.z), a = Math.atan2(x, z), q = Math.abs(wrapA(a - Math.PI)) < .75 ? Math.PI + (wrapA(a - Math.PI) < 0 ? -.75 : .75) : a, [u, v] = round(q, 5.35); this.go(u, v, Math.atan2(-u, -v)); if (f) Club.up(K.me); this.offer(); },
    back() { this.out.clear(); this.helped = {}; for (const A of [...Club.low.keys()]) Club.up(A, false); this.home(this.G); },
    hold(n) { if (!giftBox) return; for (const o of all()) o.A.holding = o.n === n && this.id === 'gift'; if (n && this.holder && this.holder !== n && giftBox.visible) this.tossed = { t: now(), p: giftBox.position.clone() }; const same = this.holder === n && giftBox.visible === Boolean(n); this.holder = n; this.s.by = n; if (n && !same) { const me = n === Party.n; this.shout(me ? 'Дамжуул!' : 'Зугт!', me ? 'stop' : 'go'); } giftBox.visible = Boolean(n); },
    crownTo(n, at) {
        this.s.by = n; const A = n ? body(n) : null; if (this.crownOf === (A || 0) && crownBig.visible) return; const from = crownBig.visible ? crownBig.getWorldPosition(new V3()) : null; this.crownOf = A || 0; crownBig.removeFromParent(); scene.add(crownBig); crownBig.rotation.set(0, 0, 0); crownBig.scale.setScalar(2.4); crownBig.visible = true; this.fly = null;
        if (A) { if (from && !K.calm()) { this.fly = { A, t: now(), p: from }; crownBig.position.copy(from); crownBig.scale.setScalar(1.7); } else this.crownOn(A); } else { const [x, z] = out(at.x, at.z); crownBig.position.set(x, AT.F + .9, z); }
    },
    crownOn(A) { wear(crownBig, A); crownBig.scale.multiplyScalar(1.45); },
    sit(n, i) { const A = body(n), c = this.s.chairs?.[i]; if (!A || !c || A.onChair) return; A.onChair = true; A.hang = 0; const h = AT.a + Math.atan2(c.x, c.z || .001), [x, z] = out(c.x, c.z); Fx.dust(c.x, c.z, 10, 0xffe3b0, 1.5); if (A === K.me) { this.seated = 1; Club.air.delete(A); Club.slide = null; PartyGame.place(x, z, h); cue.good(); this.offer(); } else { const o = Party.people.get(n); if (o) o.chair = { x, z, h, s: 0 }; } },
    stand() { this.seated = 0; for (const o of all()) { o.A.onChair = false; o.chair = null; } },
    tally() { const c = {}; for (const n of Object.values(Floor.own)) c[n] = (c[n] || 0) + 1; for (const n of this.G.in) this.s.score[n] = c[n] || 0; PartyGame.draw(); },
    dance(A, i) { A.pact = { id: 'm' + i, t: 0, end: .5 }; },
    /* ---------- to the room, in order, several together on a slow line ---------- */
    send(m) { this.queue.push(m); if (!this.sending) this.flush(); },
    async flush() { this.sending = true; const no = this.no; while (this.queue.length && this.no === no) await Party.send({ t: 'c', list: this.queue.splice(0, 12) }); this.sending = false; if (this.queue.length) this.flush(); },
    /* ---------- «Бүжгийн тулаан»: the arrows come down a road of light ---------- */
    lanes(box, press) { const row = el('div', 'cl-lanes'); this.pads = [2, 1, 0, 3].map(i => { const b = el('button', 'cl-pad'); b.innerHTML = arrow(i); b.style.setProperty('--c', css(WAYCOL[i])); b.setAttribute('aria-label', WAYS[i]); b.onpointerdown = e => { e.preventDefault(); press(i); }; b.onclick = e => { if (!e.detail) press(i); }; b.oncontextmenu = e => e.preventDefault(); b.dataset.i = i; row.append(b); return b; }); box.append(row); return row; },
    pad(i) { const b = this.pads?.find(q => +q.dataset.i === i); if (!b) return; b.classList.add('on'); clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove('on'), 130); },
    beatStage(box) { const c = this.track = el('canvas', 'cl-track'); c.setAttribute('aria-hidden', 'true'); this.judge = el('div', 'cl-judge'); this.many = el('div', 'cl-combo'); this.hits = []; box.append(c, this.judge, this.many); this.lanes(box, i => this.beatHit(i)); },
    beatBegin(d) { const total = (d.notes[d.notes.length - 1][0] + 12) * SIX + 1500; this.t0 = this.ends - total; Song.quiet(false); Song.anchor(this.t0); this.notes = d.notes.map(([s, l], i) => ({ i, at: this.t0 + s * SIX, l, done: now() - this.t0 > s * SIX })); this.chain(0); Floor.set('dance'); },
    chain(k) { this.combo = k; if (!this.many) return; this.many.textContent = k > 3 ? `×${k}` : ''; if (k > 3) this.many.append(el('small', '', 'дараалан')); },
    beatHit(l) {
        this.pad(l); if (this.id !== 'beat' || !this.notes || !this.playing()) return; const T = now(); this.dance(K.me, l); let best = null; for (const n of this.notes) if (!n.done && n.l === l && Math.abs(n.at - T) < 210 && (!best || n.at < best.at)) best = n; if (!best) return;
        best.done = true; const off = Math.abs(best.at - T), q = off < 75 ? 3 : off < 135 ? 2 : 1; best.q = q; this.chain(this.combo + 1); this.hits.push({ l, q, t: T }); this.word(['', 'Болж байна', 'Сайн!', 'Гоё!'][q], q); this.send({ hit: best.i, q }); if (this.combo % 10 === 0) { const [x, z] = spot(K.me); Bits.burst(x, 1.8, z, 40, 3); Fx.wave(x, z, 0xffd36a, 2.2, 520); cue.good(); }
    },
    word(t, q) { const j = this.judge; if (!j) return; j.textContent = t; j.dataset.q = q; if (j.animate) j.animate([{ opacity: 1, transform: 'scale(1.35)' }, { opacity: 1, transform: 'scale(1)', offset: .3 }, { opacity: 0, transform: 'translateY(-12px)' }], { duration: 640, fill: 'forwards' }); },
    beatFrame() {
        const c = this.track, g = c?.getContext('2d'); if (!g || !this.notes) return; const w = c.clientWidth, h = c.clientHeight, k = Math.min(LOW ? 1.25 : 2, devicePixelRatio || 1); if (c.width !== Math.round(w * k) || c.height !== Math.round(h * k)) { c.width = Math.round(w * k); c.height = Math.round(h * k); this.road = null; } g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h);
        const T = now(), span = 1750, order = [2, 1, 0, 3], far = 2.5, s0 = 1 / (1 + far), y1 = h - 36, y0 = 8, beat = 1 - beatAt() % 1, at = u => { const s = 1 / (1 + far * u); return [s, y0 + (y1 - y0) * (s - s0) / (1 - s0)]; }, X = (f, s) => w / 2 + (f - .5) * w * .97 * s, sb = s0 + (h - y0) / (y1 - y0) * (1 - s0);
        if (!this.road) { const r = g.createLinearGradient(0, y0, 0, h); [[0, 'rgba(58,14,44,0)'], [.3, 'rgba(52,13,42,.6)'], [1, 'rgba(30,8,26,.92)']].forEach(q => r.addColorStop(...q)); this.road = { r, l: order.map(i => { const q = g.createLinearGradient(0, y0, 0, y1), v = new THREE.Color(WAYCOL[i]).getStyle().replace('rgb(', '').replace(')', ''); q.addColorStop(0, `rgba(${v},0)`); q.addColorStop(1, `rgba(${v},.5)`); return q; }) }; }
        const strip = (a, b, top, bot, yt, yb) => { g.beginPath(); g.moveTo(X(a, top), yt); g.lineTo(X(b, top), yt); g.lineTo(X(b, bot), yb); g.lineTo(X(a, bot), yb); g.fill(); }; g.fillStyle = this.road.r; strip(0, 1, s0, sb, y0, h);
        this.pads.forEach((b, i) => { if (b.classList.contains('on')) { g.fillStyle = this.road.l[i]; strip(i / 4, (i + 1) / 4, s0, sb, y0, h); } });
        g.lineWidth = 1.5; for (let i = 0; i < 5; i++) { g.strokeStyle = i % 4 ? 'rgba(255,226,170,.28)' : 'rgba(255,214,140,.85)'; g.lineWidth = i % 4 ? 1.5 : 3; g.beginPath(); g.moveTo(X(i / 4, s0), y0); g.lineTo(X(i / 4, sb), h); g.stroke(); }
        const four = SIX * 4; for (let m = Math.ceil((T - this.t0) / four) * four + this.t0; m < T + span; m += four) { const [s, y] = at((m - T) / span); g.strokeStyle = `rgba(255,226,170,${.42 * s})`; g.lineWidth = 2 * s; g.beginPath(); g.moveTo(X(0, s), y); g.lineTo(X(1, s), y); g.stroke(); }
        const R = Math.min(30, w / 4 * .37); order.forEach((l, i) => { const x = X((i + .5) / 4, 1); g.lineWidth = 4; g.strokeStyle = css(WAYCOL[l]); g.fillStyle = 'rgba(24,6,20,.7)'; g.beginPath(); g.ellipse(x, y1, R + 3 * beat, (R + 3 * beat) * .8, 0, 0, 7); g.fill(); g.stroke(); });
        for (let i = this.notes.length - 1; i >= 0; i--) {
            const n = this.notes[i], d = n.at - T; if (d <= 0 && !n.danced) { n.danced = 1; if (d > -300) for (const o of all()) if (o.A !== K.me && this.runs?.[o.n]) this.dance(o.A, n.l); } if (!n.done && d < -210) { n.done = true; n.q = 0; if (this.combo > 4) this.word('Алдлаа', 0); this.chain(0); } if (n.done || d > span || d < -210) continue;
            const [s, y] = at(Math.max(-.12, d / span)), x = X((order.indexOf(n.l) + .5) / 4, s), r = R * .94 * s; g.globalAlpha = clamp((span - d) / 260, 0, 1) * (d < 0 ? 1 + d / 210 : 1); g.fillStyle = css(WAYCOL[n.l]); g.beginPath(); g.ellipse(x, y + r * .16, r, r * .82, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.34)'; g.beginPath(); g.ellipse(x, y - r * .1, r * .94, r * .7, 0, 0, 7); g.fill(); g.fillStyle = css(WAYCOL[n.l]); g.beginPath(); g.ellipse(x, y - r * .02, r * .86, r * .64, 0, 0, 7); g.fill();
            g.save(); g.translate(x, y - r * .02); g.scale(1, .82); g.rotate([0, Math.PI, -Math.PI / 2, Math.PI / 2][n.l]); g.strokeStyle = '#2a0c1a'; g.lineWidth = Math.max(1.6, r * .19); g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(0, r * .46); g.lineTo(0, -r * .46); g.moveTo(-r * .38, -r * .08); g.lineTo(0, -r * .46); g.lineTo(r * .38, -r * .08); g.stroke(); g.restore(); g.globalAlpha = 1;
        }
        this.hits = this.hits.filter(b => { const q = (T - b.t) / 380; if (q >= 1) return false; const x = X((order.indexOf(b.l) + .5) / 4, 1), e = 1 - (1 - q) ** 2; g.globalAlpha = 1 - q; g.strokeStyle = b.q > 2 ? '#fff3c4' : css(WAYCOL[b.l]); g.lineWidth = 7 * (1 - q) + 1; g.beginPath(); g.ellipse(x, y1, R * (1 + e * 1.1), R * .8 * (1 + e * 1.1), 0, 0, 7); g.stroke(); g.lineWidth = 3.5; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + .3, r0 = R * (1 + e * .9), r1 = R * (1.25 + e * 1.5); g.beginPath(); g.moveTo(x + Math.cos(a) * r0, y1 + Math.sin(a) * r0 * .8); g.lineTo(x + Math.cos(a) * r1, y1 + Math.sin(a) * r1 * .8); g.stroke(); } g.globalAlpha = 1; return true; });
    },
    /* ---------- «Давтаад бүжиглэ» ---------- */
    moveStage(box) { this.sign = el('div', 'cl-sign off'); this.sign.setAttribute('aria-hidden', 'true'); this.tape = el('div', 'cl-tape'); this.tape.setAttribute('role', 'status'); box.append(this.sign, this.tape); this.lanes(box, i => this.movePress(i)); },
    show(i) { const s = this.sign; if (!s) return; s.classList.toggle('off', i < 0); if (i < 0) return; s.innerHTML = arrow(i); s.style.setProperty('--c', css(WAYCOL[i])); if (!K.calm()) s.animate?.([{ transform: 'scale(.5)' }, { transform: 'scale(1.12)', offset: .4 }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' }); },
    moveTurn(d) {
        const box = this.ui; if (!box) return; const mine = d.live.includes(Party.n); this.show(-1);
        if (d.phase === 'show') { this.seq = d.seq; this.pace0 = (Math.max(1, this.ends - now()) - 900) / d.seq.length; this.t0 = this.ends - 900 - this.pace0 * d.seq.length; this.shown = -1; this.mine = []; this.tape.textContent = `Хараарай: ${d.seq.length} хөдөлгөөн`; } else if (d.phase === 'do') { this.mine = []; this.dots(d.of); cue.tick(); if (mine) { this.flash('Одоо та!', 720); Sfx.beep(true); } }
        box.classList.toggle('watch', d.phase !== 'do' || !mine);
    },
    dots(n) { this.tape.replaceChildren(...Array.from({ length: n }, (_, i) => { const s = el('i', this.mine[i] === undefined ? '' : 'on'); if (this.mine[i] !== undefined) { s.innerHTML = arrow(this.mine[i]); s.style.setProperty('--c', css(WAYCOL[this.mine[i]])); } return s; })); },
    movePress(i) {
        const d = this.s; if (this.id !== 'repeat' || d.phase !== 'do' || !this.playing() || this.wrong || this.mine.length >= d.of) return; this.pad(i); this.show(i); this.dance(K.me, i); this.mine.push(i); this.send({ move: i }); mgSnd([84, 72, 76, 79][i], .4, .25); this.dots(d.of);
        if (this.seq && this.seq[this.mine.length - 1] !== i) { this.wrong = true; cue.bad(); this.tape.textContent = 'Өөр хөдөлгөөн байлаа'; act(K.me, 'hit', .9); } else if (this.mine.length === d.of) { cue.good(); this.tape.append(el('b', '', 'Зөв!')); const [x, z] = spot(K.me); Bits.burst(x, 1.7, z, 36, 3); act(K.me, 'cheer', 1.4); }
    },
    moveFrame() {
        const d = this.s; if (d.phase !== 'show') return; this.wrong = false; const q = (now() - this.t0) / this.pace0, i = Math.floor(q); if (i >= this.seq.length) { this.show(-1); return; } if (i < 0 || i === this.shown) return;
        this.shown = i; const m = this.seq[i]; this.pad(m); this.show(m); mgSnd([84, 72, 76, 79][m], .4, .25); for (const o of all()) if (d.live.includes(o.n)) this.dance(o.A, m); this.tape.textContent = `${i + 1}. ${WAYS[m]}`;
    },
    /* ---------- «Бармен» ---------- */
    barStage(box) {
        const row = el('div', 'cl-pours'), bar = el('div', 'cl-counter'); this.order = el('div', 'cl-ticket'); this.glass = el('div', 'cl-glass'); this.counter = bar; bar.append(this.order, this.glass);
        POUR.forEach(([name, c], i) => { const b = el('button'); b.innerHTML = FRUIT[i]; b.append(el('span', '', name)); b.style.setProperty('--c', css(c)); b.onpointerdown = e => { e.preventDefault(); this.pour(i); b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 110); }; b.onclick = e => { if (!e.detail) this.pour(i); }; row.append(b); }); box.append(bar, row); this.at = this.s.at[Party.n] || [0, 0]; this.served = -1; this.barDraw();
    },
    /** a tall glass with what is in it so far; a full one gets a straw and a slice of orange */
    tumbler(o, k, full) {
        const n = o.seq.length, H0 = 120, y0 = 136, h = H0 / n; let s = '<defs><clipPath id="cl-in"><path d="M17 18L25 132q1 6 8 6h40q7 0 8-6L89 18z"/></clipPath></defs><g stroke="none" clip-path="url(#cl-in)"><rect x="10" y="10" width="90" height="132" fill="rgba(255,255,255,.16)"/>';
        o.seq.slice(0, k).forEach((v, i) => { const y = y0 - h * (i + 1), c = css(POUR[v][1]); s += `<g class="${i === k - 1 && !full ? 'new' : ''}"><rect x="10" y="${y}" width="90" height="${h + 3}" fill="${c}"/><path d="M10 ${y + 2}q11-6 22 0t22 0 22 0 22 0v5H10z" fill="#fff" opacity=".35"/>${v === 5 ? [[26, 0], [50, 3], [72, -1]].map(([x, d]) => `<rect x="${x}" y="${y + h / 2 - 7 + d}" width="14" height="14" rx="3" fill="#fff" opacity=".7" transform="rotate(${x} ${x + 7} ${y + h / 2})"/>`).join('') : [[30, .5], [48, .3], [62, .7], [76, .4]].map(([x, q]) => `<circle cx="${x}" cy="${y + h * q + 3}" r="${2 + q * 2}" fill="#fff" opacity=".4"/>`).join('')}</g>`; });
        s += '</g><path d="M15 14L24 132q1 8 10 8h38q9 0 10-8L91 14" fill="none" stroke="#fff" stroke-width="4" opacity=".92"/><path d="M27 30l6 92" stroke="#fff" stroke-width="4" opacity=".45" fill="none"/>'; if (full) s += '<path d="M58 60L74-14l16-4" fill="none" stroke="#ef4561" stroke-width="5"/><g stroke="none" transform="translate(2 -4) scale(.95)">' + FRUIT[1].replace(/<\/?svg[^>]*>/g, '') + '</g>';
        return `<svg viewBox="0 0 106 146" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${s}</svg>`;
    },
    pour(i) {
        const o = this.s?.orders?.[this.at[0]]; if (!o || !this.playing()) return; const right = o.seq[this.at[1]] === i; this.send({ pour: i });
        if (!right) { this.at = [this.at[0], 0]; cue.bad(); navigator.vibrate?.(60); this.order.animate?.([{ transform: 'rotate(-1.4deg) translateX(-9px)' }, { transform: 'rotate(-1.4deg) translateX(9px)' }, { transform: 'rotate(-1.4deg) translateX(-5px)' }, { transform: 'rotate(-1.4deg)' }], { duration: 240 }); this.word1 || this.flash('Буруу! Эхнээс нь', 800); }
        else if (this.at[1] + 1 === o.seq.length) { const g = el('div', 'cl-served'); g.innerHTML = this.tumbler(o, o.seq.length, true); g.firstChild.style.cssText = 'width:100%;height:100%;overflow:visible'; this.counter.append(g); setTimeout(() => g.remove(), 800); this.at = [this.at[0] + 1, 0]; cue.win(); Sfx.clink(); act(K.me, 'cheer', 1.4); } else { this.at = [this.at[0], this.at[1] + 1]; Sfx.pour(this.at[1]); mgSnd(70 + this.at[1] * 3, .3, .2); } this.barDraw();
    },
    barDraw() {
        const o = this.s?.orders?.[this.at?.[0]]; if (!this.order || !o) return; const list = el('div', 'seq'); o.seq.forEach((v, i) => { const s = el('span', i < this.at[1] ? 'done' : i === this.at[1] ? 'next' : ''); s.innerHTML = FRUIT[v]; s.setAttribute('aria-label', POUR[v][0]); list.append(s); }); this.order.replaceChildren(el('b', '', DRINK[o.name]), list); this.glass.innerHTML = this.tumbler(o, this.at[1]);
        if (this.served !== this.at[0]) { this.served = this.at[0]; { const e = this.glass; e.classList.remove('cl-fresh'); void e.offsetWidth; e.classList.add('cl-fresh'); } this.order.style.animation = 'none'; void this.order.offsetWidth; this.order.style.animation = ''; }
    },
    barNews(d) { this.s.score[d.n] = d.score; this.s.at[d.n] = d.at; if (d.full && d.n !== Party.n) { const A = body(d.n); if (A) act(A, 'cheer', 1.4); } if (d.n === Party.n && !this.queue.length && !this.sending) { this.at = d.at; this.barDraw(); } if (d.full) PartyGame.draw(); },
    /* ---------- «Зураад таалга»: a sheet in a golden frame ---------- */
    clockbar(ms) { const t = el('div', 'cl-time'), i = el('i'); i.style.animationDuration = Math.max(1, ms) + 'ms'; t.append(i); return t; },
    drawTurn(d) {
        const box = this.ui; if (!box) return; if (d.phase === 'told') { this.drawEach(d); return; } this.own = this.own?.word && d.by === Party.n && d.list.includes(this.own.word) ? this.own : null; this.lines = d.ink.slice(); this.col = 0; const mine = d.by === Party.n;
        const c = this.paper = el('canvas', 'cl-paper'); c.width = c.height = 600; this.head = el('p', 'cl-head'); this.head.setAttribute('role', 'status'); this.picks = el('div', 'cl-picks'); box.replaceChildren(this.head, this.clockbar(d.left), c, this.picks); this.wipe(); for (const l of this.lines) this.stroke(l); Sfx.flip(); act(body(d.by), 'wave', 1.4);
        if (mine) {
            const tools = el('div', 'cl-tools'); INK.forEach((v, i) => { const b = el('button', i ? '' : 'on'); b.style.background = css(v); b.setAttribute('aria-label', i === 6 ? 'Баллуур' : `Өнгө ${i + 1}`); b.onclick = () => { this.col = i; for (const q of tools.children) q.classList.toggle('on', q === b); }; tools.append(b); }); const x = el('button', 'wipe', 'Арилгах'); x.onclick = () => { this.lines = []; this.wipe(); this.send({ wipe: 1 }); }; tools.append(x); this.picks.replaceWith(tools);
            let pen = null, pts = [], sent = 0; const at = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top].map((v, i) => clamp(Math.round(v / (i ? r.height : r.width) * 1000), 0, 1000)); }, flush = () => { if (pts.length < 4) return; this.send({ ink: pts, c: this.col }); pts = pts.slice(-2); sent = now(); };
            c.onpointerdown = e => { e.preventDefault(); try { c.setPointerCapture(e.pointerId); } catch { } pen = e.pointerId; const p = at(e); pts = [...p, ...p]; this.stroke({ c: this.col, p: pts }); }; c.onpointermove = e => { if (e.pointerId !== pen) return; const p = at(e), q = pts.slice(-2); if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 6) return; pts.push(...p); this.stroke({ c: this.col, p: [...q, ...p] }); if (now() - sent > 180 || pts.length > 180) flush(); }; c.onpointerup = c.onpointercancel = e => { if (e.pointerId === pen) { flush(); pen = null; } };
        } else if (d.live.includes(Party.n)) for (const w of d.list) { const b = el('button', '', w); b.onclick = () => { b.disabled = true; this.send({ guess: w }); }; this.picks.append(b); }
        this.drawEach(d);
    },
    drawEach(d) {
        if (!this.head || d.phase === 'write') return; const mine = d.by === Party.n, tries = this.own?.tries || [], right = d.right.includes(Party.n), told = d.phase === 'told'; this.head.textContent = told ? `Үг нь «${d.word}»` : mine ? (this.own?.word ? `Үүнийг зураарай: ${this.own.word}` : 'Бэлдээрэй…') : right ? 'Таалаа! Бусдыгаа хүлээе' : `${nm(d.by)} зурж байна. Юу вэ?`; if (told) this.ui.querySelector('.cl-time')?.remove();
        if (!mine) for (const b of this.picks.children) { const t = b.textContent; b.disabled = told || right || tries.length >= 2 || tries.includes(t); b.className = told ? (t === d.word ? 'right' : '') : right && tries[tries.length - 1] === t ? 'right' : tries.includes(t) ? 'wrong' : ''; }
    },
    wipe() { const c = this.paper; if (!c) return; const g = c.getContext('2d'); g.fillStyle = css(INK[6]); g.fillRect(0, 0, c.width, c.height); },
    stroke({ c, p }) { const k = this.paper; if (!k) return; const g = k.getContext('2d'), q = k.width / 1000; g.strokeStyle = css(INK[c] ?? INK[0]); g.lineWidth = c === 6 ? 44 : 9; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(p[0] * q, p[1] * q); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i] * q + .01, p[i + 1] * q); g.stroke(); },
    /* ---------- «Хоёр үнэн, нэг худал»: three cards, and they turn over ---------- */
    lieTurn(d) {
        const box = this.ui; if (!box) return; this.head = el('p', 'cl-head'); this.head.setAttribute('role', 'status');
        if (d.phase === 'write') {
            if (d.wrote.includes(Party.n)) { this.lieEach(d); return; } const f = el('form', 'cl-form'), hint = ['Жишээ: Би тэмээ унаж үзсэн', 'Жишээ: Би гурван хэлээр ярьдаг', 'Жишээ: Би амьд луутай тааралдсан'], go = el('button', 'pt-go', 'Бэлэн'); let wrong = -1; const rows = hint.map((t, i) => { const r = el('div'), q = el('input'), b = el('button', '', 'Худал'); q.maxLength = 70; q.placeholder = t; q.setAttribute('aria-label', `${i + 1}-р зүйл`); q.autocomplete = 'off'; q.oninput = ready; b.type = 'button'; b.setAttribute('aria-pressed', 'false'); b.onclick = () => { wrong = i; rows.forEach((o, k) => { o.b.classList.toggle('on', k === i); o.b.setAttribute('aria-pressed', String(k === i)); }); ready(); }; r.append(q, b); f.append(r); return { q, b }; });
            function ready() { go.disabled = wrong < 0 || rows.some(o => !o.q.value.trim()); } go.type = 'submit'; go.disabled = true; f.append(go); this.head.textContent = 'Гурван зүйл бичээд, аль нь худал болохыг тэмдэглэ'; f.onsubmit = e => { e.preventDefault(); if (go.disabled) return; go.disabled = true; this.send({ facts: rows.map(o => o.q.value.trim()), lie: wrong }); document.activeElement?.blur?.(); box.replaceChildren(this.head); this.head.textContent = 'Бичлээ. Найзуудаа хүлээе'; }; box.replaceChildren(this.head, this.clockbar(d.left), f); return;
        }
        if (d.phase === 'vote') {
            this.mine = null; this.picks = el('div', 'cl-facts'); d.facts.forEach((t, i) => { const b = el('button', '', t); b.dataset.i = i + 1; b.onclick = () => { if (this.s.phase !== 'vote' || this.s.by === Party.n) return; this.mine = i; this.send({ vote: i }); mgSnd(72, .3, .2); this.lieEach(this.s); }; if (!K.calm()) b.animate?.([{ opacity: 0, transform: 'rotateX(80deg)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: i * 130, easing: 'cubic-bezier(.2,1.2,.4,1)', fill: 'backwards' }); this.picks.append(b); });
            box.replaceChildren(this.head, this.clockbar(d.left), this.picks); act(body(d.by), 'wave', 1.8); Sfx.flip();
        }
        this.lieEach(d); if (d.phase === 'told') { this.ui.querySelector('.cl-time')?.remove(); Sfx.flip(); const got = d.votes[Party.n], fooled = Object.values(d.votes).some(v => v !== d.lie); if (d.by === Party.n) { say(fooled ? 'Та найзаа хуурлаа!' : 'Бүгд таачихлаа!', 3000); if (fooled) cue.win(); } else if (got !== undefined) { if (got === d.lie) { cue.win(); say('Зөв олсон!', 2400); } else { cue.bad(); say('Хуурагдлаа!', 2400); } } act(body(d.by), fooled ? 'cheer' : 'laugh', 2); for (const [n, v] of Object.entries(d.votes)) if (+n !== d.by) act(body(+n), v === d.lie ? 'cheer' : 'laugh', 1.8); }
    },
    lieEach(d) {
        if (!this.head) return; if (d.phase === 'write') { if (d.wrote.includes(Party.n)) { this.head.textContent = `Бичлээ. Найзуудаа хүлээе (${d.wrote.length}/${d.live.length})`; if (!this.head.isConnected) this.ui.replaceChildren(this.head); } return; }
        const told = d.phase === 'told', mine = d.by === Party.n; this.head.textContent = told ? (mine ? 'Таны худал энэ байлаа' : `${nm(d.by)}: худал нь энэ байлаа`) : mine ? 'Таны тухай таамаглаж байна…' : `${nm(d.by)}: аль нь худал вэ?`; if (!this.picks) return;
        [...this.picks.children].forEach((b, i) => { b.disabled = told || mine; const c = told ? (i === d.lie ? 'lie' : 'true') : this.mine === i ? 'on' : ''; if (b.className !== c) b.className = c; let s = b.querySelector('small'); const who = told ? Object.entries(d.votes).filter(([, v]) => v === i).map(([n]) => nm(+n)).join(', ') : ''; if (who) { if (!s) { s = el('small'); b.append(s); } s.textContent = who; } else s?.remove(); });
    },
    /* ---------- the screen ---------- */
    key(e) {
        const G = this.G; if (!G?.here) return false; const k = this.tools ? { Space: this.out.has(Party.n) ? 'snow' : 'jump', KeyF: 'push', KeyE: 'push' }[e.code] : null; if (k) { if (!e.repeat) this.act(k); return true; }
        if (!(e.code in KEY) || e.repeat) return false; if (G.id === 'beat') this.beatHit(KEY[e.code]); else if (G.id === 'repeat') this.movePress(KEY[e.code]); else return false; return true;
    },
    unit: { fall: v => `${v} оноо`, color: v => `${v} тойрог`, paint: v => `${v} хавтан`, still: v => `${v} удаа`, beat: v => `${v} оноо`, repeat: v => `${v} тойрог`, chairs: v => `${v} тойрог`, crown: v => `${Math.round(v)} сек`, gift: v => `${v} тойрог`, bar: v => `${v} ундаа`, draw: v => `${v} оноо`, lie: v => `${v} оноо` },
    /** a letter in their colour stands for each; the points under it, a crown over whoever leads */
    chips() {
        const G = this.G, d = this.s; if (!G || !PartyGame.chips) return; const id = G.id, cut = ['fall', 'color', 'repeat', 'chairs', 'gift'].includes(id), val = n => id === 'crown' ? Math.round(d.score[n] || 0) : d.score[n] || 0, top = Math.max(1, ...G.in.map(val));
        PartyGame.chips.replaceChildren(...G.in.map(n => {
            const live = d.live.includes(n) || G.phase === 'ready', c = el('span', (n === Party.n ? 'me' : '') + (live ? '' : ' off') + (this.aim === n && this.out.has(Party.n) ? ' pick' : ''), (nm(n).trim()[0] || '?').toUpperCase()); c.dataset.n = n; c.style.setProperty('--k', css(seat(n))); c.setAttribute('aria-label', `${nm(n)}${cut ? live ? '' : ', хасагдсан' : `, ${val(n)}`}`);
            if (G.phase === 'play') { if (!cut) c.append(el('b', '', String(val(n)))); if (id === 'draw' && d.by === n) c.lastChild.textContent = '✎ ' + val(n); if (id === 'crown' ? d.by === n : !cut && val(n) === top) c.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 22 16" aria-hidden="true"><path d="M2 14L1 4l5.500 4L11 1l4.500 7L21 4l-1 10z"/></svg>'); if (id === 'gift' && d.by === n) c.append(el('b', '', 'Бэлэг')); } return c;
        }));
    },
    tick(dt) {
        const G = this.G; if (!G?.here || Party.stage !== 'in') return; const d = this.s, ready = G.phase === 'ready', s = Math.ceil(this.left()), text = !ready && !['color', 'still', 'chairs', 'gift', 'fall'].includes(G.id) && d.phase !== 'told' && (G.id !== 'repeat' || d.phase === 'do') ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '';
        if (ready) this.count(s); if (PartyGame.clock.textContent !== text) { PartyGame.clock.textContent = text; PartyGame.clock.classList.toggle('late', Boolean(text) && s <= (G.id === 'repeat' ? 3 : 10)); if (text && s > 0 && s <= 3) cue.tick(); }
        if (ready) { PartyGame.say(''); return; }
        PartyGame.say({ color: `${d.round}-р тойрог`, repeat: `${d.round}-р тойрог`, chairs: `${d.round}-р тойрог`, gift: `${d.round}-р тойрог`, fall: G.in.length > 1 ? `${d.round}/2-р тойрог` : '', draw: `Зураг ${d.round}/${d.of}`, lie: d.phase === 'write' ? '' : `${d.round}/${d.of}`, crown: s <= 15 ? 'Одоо секунд бүр хоёр дахин!' : '' }[G.id] || '');
        if (this.homing && now() > this.homing) this.lined(); if (G.id === 'still' && !this.homing && d.back?.includes(Party.n) && now() - this.heard > 1500) this.lineUp(0); // the news of it was lost on the way
        this.ready(); if (G.id === 'beat') this.beatFrame(); else if (G.id === 'repeat') this.moveFrame();
        else if (G.id === 'gift' && giftBox.visible) {
            const A = body(this.holder); if (A) { const p = A.root.position, h = A.heading, hot = this.heat || 0, q = 3 + hot * 5, T = now() / 1000, f = this.tossed, u = f ? (now() - f.t) / 300 : 1; _v.set(p.x + Math.sin(h) * .44, p.y + 1.04, p.z + Math.cos(h) * .44); if (u < 1) { giftBox.position.lerpVectors(f.p, _v, u); giftBox.position.y += 1.1 * 4 * u * (1 - u) * .8; } else { this.tossed = null; giftBox.position.copy(_v); }
                giftBox.rotation.set(u < 1 ? u * 6 : 0, h, Math.sin(T * q * 3) * .06 * (1 + hot)); giftBox.scale.setScalar(1.3 + Math.max(0, Math.sin(T * q * 2)) * .1 * (1 + hot)); if (T - (this.tock || 0) > [.8, .5, .28, .15][hot]) { this.tock = T; mgSnd(90, .16, .06); if (hot) { const [x, z] = spot(A); Fx.spark(x + Math.sin(h - AT.a) * .44, 1.5, z + Math.cos(h - AT.a) * .44, 1 + hot, [0xffd36a, 0xff6a3a], 1.4); } } }
        } else if (G.id === 'crown') {
            const f = this.fly; if (f) { const u = (now() - f.t) / 330; f.A.head.getWorldPosition(_v); _v.y += .2; if (u >= 1) { this.fly = null; this.crownOn(f.A); } else { crownBig.position.lerpVectors(f.p, _v, u); crownBig.position.y += 3.6 * u * (1 - u); crownBig.rotation.y = u * TAU; } }
            else if (!d.by && crownBig.parent === scene) { crownBig.rotation.y += dt * 1.5; crownBig.position.y = AT.F + .9 + Math.sin(now() / 400) * .08; }
        } else if (G.id === 'chairs') for (const g of stools) if (g.visible) { const q = clamp((now() - (g.born || 0)) / 380, 0, 1), e = K.calm() ? 1 : 1 + 2.2 * (q - 1) ** 3 + 1.2 * (q - 1) ** 2; g.scale.setScalar(Math.max(.001, e)); }
        if (starMark) { const t = G.id === 'paint' ? Floor.tiles[Floor.star] : null; starMark.visible = Boolean(t); if (t) { starMark.position.set(t.x, .95 + Math.sin(now() / 300) * .09, t.z); starMark.scale.setScalar(1.5); starMark.rotation.y += dt * 2.4; } }
    },
    /** over the floor of light one looks down on everybody; elsewhere they stand in a row and are seen from one place */
    view(pos, look) {
        const G = this.G, half = Math.tan(K.lens() * Math.PI / 360), wide = half * K.camera.aspect, set = (x, y, z, u, v, w) => { const [a, b] = out(x, z), [c, d] = out(u, w); pos.set(a, y + AT.F, b); look.set(c, v + AT.F, d); K.setLens(Math.min(74, Math.max(K.lens(), need))); return true; }; let need = 0; const fit = (w, far) => { need = 2 * Math.atan(w / 2 / far / K.camera.aspect) * 180 / Math.PI; };
        if (this.fin?.held) return this.high(pos, look); if (this.fin?.box) return this.near(set, wide);
        if (podium?.visible && !G) { const far = clamp(3.6 / 2 / wide, 3.4, 8); return set(0, 1.9, -1 + far, 0, 1.25 - (K.camera.aspect < .8 ? .2 : 0), -1.1); }
        if (!G?.here) return false; if (ABOVE.includes(G.id) || G.id === 'still') return this.high(pos, look); const k = G.in.length, tall = K.camera.aspect < 1;
        if (ROW.includes(G.id)) { const far = clamp(Math.max(((k - 1) * .92 + 1.25) / 2 / wide, 1.6 / half), 2.6, 7.6), down = G.id === 'draw' || G.id === 'lie' ? .5 : G.id === 'beat' ? .52 : .56; fit((k - 1) * .92 + 1.25, far); return set(0, 1.7, .9 + far, 0, 1.15 - (tall ? far * half * down : .25), .9); }
        if (G.id === 'bar') { const far = clamp(Math.max(((k - 1) * .95 + 1.35) / 2 / wide, 1.5 / half), 2.8, 7.6); fit((k - 1) * .95 + 1.35, far); return set(5.7 - far, 2.1, 0, 6.2, 1.35 - (tall ? far * half * .42 : .2), 0); }
        return false;
    },
    /** from above. The view follows a little, never so far that the others are lost; before the start it flies in */
    high(pos, look) {
        const G = this.G, id = G ? G.id : this.id || this.fin?.d.id, cam = K.camera, T = now(), calm = K.calm(), me = K.me, f = Club.low.get(me), p = f || me.root.position; let [x, z] = inn(p.x, p.z); if (this.out.has(Party.n)) { x *= .5; z *= .5; }
        const e = this.eye ??= { x, z, T, on: T }, k = 1 - Math.exp(-Math.min(.1, (T - e.T) / 1000) * 4.5); e.T = T; e.x += (x - e.x) * k; e.z += (z - e.z) * k; Cam.yaw = AT.a; Cam.pitch = .5;
        const tall = cam.aspect < 1, q = clamp((1.7 - cam.aspect) / 1.2, 0, 1), still = id === 'still'; let a, b, w;
        if (still) { a = [e.x * .2, lerp(5.1, 5.6, q), lerp(clamp(8 + e.z * .23, 7, 9.4), clamp(e.z + 4.8, 4.4, 9.4), q)]; b = [e.x * .28, .7, lerp(e.z * .3 - .7, e.z * .9 - 3.1, q)]; w = tall ? 2.9 : 4.6 * cam.aspect; }
        else { a = [e.x * .5, lerp(5.7, 6.35, q), lerp(7.6, 8.8, q)]; b = [e.x * .72, .15, e.z * .34 + lerp(.35, -.35, q)]; w = tall ? 3.25 : 5.6; }
        if (G?.phase === 'ready' && !calm && !still) { const u = clamp((T - e.on) / 3400, 0, 1), s = 1 - (1 - u) ** 3; a = [lerp(-3.6, a[0], s), lerp(2.7, a[1], s), lerp(6.9, a[2], s)]; b = [lerp(.8, b[0], s), lerp(1.7, b[1], s), lerp(-5.8, b[2], s)]; }
        const far = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), s = Fx.shake ** 2 * .2, [u, v] = out(a[0] + Math.sin(T / 17) * s, a[2] + Math.sin(T / 21 + 1) * s), [m, n] = out(b[0] + Math.sin(T / 19 + 2) * s, b[2]);
        pos.set(u, a[1] + AT.F + Math.sin(T / 15) * s, v); look.set(m, b[1] + AT.F, n); K.setLens(clamp(2 * Math.atan(w / far / cam.aspect) * 180 / Math.PI, 38, 70)); return true;
    },
    /** whoever won, close */
    near(set, wide) {
        const f = this.fin, u = K.calm() ? 1 : clamp((now() - f.t) / 1700, 0, 1), q = 1 - (1 - u) ** 3, far = clamp((f.w + .8) / 2 / wide, 3.1, 7) * lerp(1.5, 1, q), a = SHOT.a + lerp(.6, .12, q) + (K.calm() ? 0 : Math.sin((now() - f.t) / 1500) * .05), tall = K.camera.aspect < 1;
        return set(SHOT.x + Math.sin(a) * far, lerp(2.7, 1.45, q), SHOT.z + Math.cos(a) * far, SHOT.x, tall ? 1.32 : 1.3, SHOT.z);
    },
    clear() {
        clearTimeout(this.tid); this.unfin(); this.held = Boolean(this.eye) && ABOVE.includes(this.id);
        this.ui?.remove(); this.big?.remove(); this.tools?.remove(); this.snowed?.remove(); this.word1?.remove(); this.ui = this.big = this.call = this.paper = this.head = this.picks = this.order = this.track = this.tape = this.judge = this.pads = this.many = this.sign = this.tools = this.btn = this.snowed = this.word1 = this.road = this.glass = this.counter = null; this.id && document.body.classList.remove('cl-' + this.id); document.body.classList.remove('cl-fixed', 'cl-arena', 'cl-look'); this.stand(); this.id = ''; this.s = null; this.queue = []; this.own = null; this.notes = null; this.out.clear(); this.aim = this.pick = 0; this.helped = {}; Song.quiet(false); Song.anchor(0); DJ.back = 0;
        if (this.cam) { Cam.distT = this.cam.d; Cam.pitch = this.cam.p; Cam.fp = this.cam.fp; this.cam = null; } this.tid = setTimeout(() => this.tidy(), 0);
    },
    /** the hall as it was before the game. After a game that came to its end this waits until the last one has fallen */
    tidy() {
        clearTimeout(this.tid); this.tid = 0; if (!built) return; Floor.set('dance'); for (const A of [...Club.low.keys()]) Club.up(A, false); Club.slide = null; for (const o of all()) o.A.holding = o.A.hang = false; if (giftBox) giftBox.visible = false; if (starMark) starMark.visible = false; if (crownBig) { crownBig.removeFromParent(); scene.add(crownBig); crownBig.visible = false; } this.crownOf = this.fly = this.tossed = null; this.holder = 0; for (const g of stools || []) g.visible = false;
    },
    /** everybody for the picture: whoever won in the middle, the others behind them in the gaps. It is the same on every page, so nobody jumps when it is over */
    pose(d, list) {
        const k = list.length, half = (k - 1) / 2 * 1.02, rest = [...d.places.flat(), ...d.in, ...all().filter(o => Math.hypot(...inn(o.A.root.position.x, o.A.root.position.z)) < AT.R).map(o => o.n)].filter((n, i, l) => l.indexOf(n) === i && !list.includes(n)), h = SHOT.a;
        const put = (n, u, v) => { const o = all().find(q => q.n === n); if (!o) return; const [x, z] = out(SHOT.x + u * Math.cos(h) + v * Math.sin(h), SHOT.z - u * Math.sin(h) + v * Math.cos(h)); if (o.A === K.me) { PartyGame.place(x, z, AT.a + h); return; } o.chair = { x, z, h: AT.a + h, s: 0 }; o.A.root.position.set(x, Club.ground(x, z), z); o.A.heading = AT.a + h; };
        list.forEach((n, i) => put(n, i * 1.02 - half, 0)); rest.forEach((n, j) => { const r = j >> 1; put(n, (j % 2 ? 1 : -1) * (half + .84 + r * .5), -.95 * (r + 1)); });
    },
    /** who won: first the one who did, close and in confetti, then what it brought */
    over(d) {
        const won = d.places[0] || [], alone = d.in.length < 2, tie = !alone && won.length === d.in.length, list = (alone ? [Party.n] : won).filter(n => body(n)); clearTimeout(this.tid);
        if (!Club.inside || !list.length) { this.tidy(); this.card(d); return; }
        const late = ['fall', 'color', 'gift', 'chairs'].includes(d.id) ? 1000 : 250; this.fin = { d, list, t: now() + late, held: this.held }; document.body.classList.add('pt-gaming', 'cl-end');
        this.finT = setTimeout(() => {
            this.tidy(); const f = this.fin; if (!f) return; this.pose(d, list); f.held = false; f.w = (list.length - 1) * 1.02 + .9; f.t = now(); if (!K.calm()) { const l = el('div', 'cl-light'); Party.root.append(l); setTimeout(() => l.remove(), 520); }
            const b = f.box = el('div', 'cl-win'), points = d.got[list[0]]; b.append(el('h2', '', alone ? 'Дууслаа!' : tie ? 'Тэнцлээ!' : won.length > 1 ? `${places(won)}` : nm(won[0])), el('p', '', alone ? this.unit[d.id](d.score[Party.n] || 0) : `${tie ? '' : 'яллаа! '}${points ? `+${points} оноо` : this.unit[d.id](d.score[list[0]] || 0)}`.trim())); b.setAttribute('role', 'status'); Party.root.append(b);
            for (const o of all()) act(o.A, list.includes(o.n) ? 'cheer' : 'clap', 4.2); cue.win(); Sfx.crowd(); const pop = (u, y, k, v) => Bits.burst(SHOT.x + u * Math.cos(SHOT.a), y, SHOT.z - u * Math.sin(SHOT.a), k, v); pop(0, 1.2, 90, 5); Bits.rain(26); setTimeout(() => { if (this.fin === f) { pop(-.9, .8, 40, 5.5); pop(.9, .8, 40, 5.5); } }, 420);
            this.finT = setTimeout(() => { this.unfin(); this.card(d); }, 2900);
        }, late);
    },
    unfin() { clearTimeout(this.finT); if (!this.fin) return; this.fin.box?.remove(); this.fin = null; for (const o of Party.people.values()) o.chair = null; document.body.classList.remove('cl-end'); if (!PartyGame.now) document.body.classList.remove('pt-gaming'); Cam.snap = true; },
    card(d) {
        const won = d.places[0] || [], alone = d.in.length < 2, unit = this.unit[d.id], card = Party.sheet(alone ? 'Дууслаа!' : won.length > 1 ? (won.length === d.in.length ? 'Тэнцлээ!' : `${places(won)} яллаа!`) : `${nm(won[0])} яллаа!`); let i = 1, k = 0;
        for (const l of alone ? [d.in] : d.places) { for (const n of l) { const r = el('div', 'cl-rank' + (i < 4 ? ' m' + i : '')), e = el('em', '', (nm(n).trim()[0] || '?').toUpperCase()); e.style.setProperty('--k', css(seat(n))); r.style.animationDelay = k++ * 90 + 'ms'; r.append(el('i', '', String(i)), e, el('span', '', nm(n)), el('small', '', unit(d.score[n] || 0)), el('b', '', d.got[n] ? `+${d.got[n]}` : '')); card.append(r); } i += l.length; }
        this.after(card, d.id);
    },
    after(card, id) {
        if (Cup.on) { card.append(el('p', 'say', Cup.last ? 'Одоо цомын эзнээ тодруулъя!' : `Үдшийн цом: ${Cup.s.at}/5 тоглолоо. Дараагийнх нь хүрдээр гарна.`)); const x = el('button', 'pt-plain', 'Цомыг зогсоох'); x.onclick = () => { Party.closeSheet(); Party.send({ t: 'cup-x' }); }; card.append(x); return; }
        const again = el('button', 'pt-go', 'Дахин тоглох'), shut = PartyGame.locked('wheel'), spin = el('button', 'pt-plain', shut ? '🔓 Бүх тоглоомыг нээх' : 'Азын хүрд эргүүлэх'), other = el('button', 'pt-plain', 'Өөр тоглоом'); again.onclick = () => { again.disabled = true; PartyGame.start(id); }; spin.onclick = () => shut ? Party.buy() : Wheel.ask(); other.onclick = () => PartyGame.menu(); card.append(again, spin, other); Party.closer(card);
    }
};


/* ---------- the wheel of luck: the room has chosen, every phone turns to it ---------- */
const HUES = ['#c9384f', '#e8a83a', '#7a4fb0', '#2f8f7a', '#d9683a', '#3a6fc0'];
const Wheel = {
    box: null,
    async ask() { Party.closeSheet(); const r = await Party.send({ t: 'wheel' }); if (r !== 'ok') PartyGame.sorry(r); },
    turn({ id, ms }) {
        if (Party.stage !== 'in') return; Game.unfin(); Game.tidy(); this.close(); Party.closeSheet(); const ids = [...Object.keys(RULE), 'snow', 'sled'], n = ids.length, at = Math.max(0, ids.indexOf(id)), box = this.box = el('div', 'cl-wheel'), c = el('canvas'), name = el('p', '', ''), S = 640; box.setAttribute('role', 'status'); c.width = c.height = S; const g = c.getContext('2d'), a = TAU / n; g.translate(S / 2, S / 2);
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
        if (d.phase === 'podium') { clearTimeout(this.wait); this.wait = setTimeout(() => this.up(), Math.min(5600, Math.max(0, d.left - 7500))); }
    },
    order() { return Object.entries(this.s.points).map(([n, p]) => [+n, p]).filter(([n]) => body(n)).sort((a, b) => b[1] - a[1]); },
    up() {
        if (!this.s || this.s.phase !== 'podium') return; Game.unfin(); Game.tidy(); Party.closeSheet(); if (K.me.pact) Party.play(K.me, 'stop'); inside(); const l = this.order(), i = l.findIndex(([n]) => n === Party.n), spot = [[0, -1.1], [-1.15, -1.1], [1.15, -1.1], [-2.1, -.8], [2.1, -.8]]; podium.visible = false; const k = i < 0 ? 3 + (Party.n % 2) : Math.min(4, i); Game.go(...spot[k], 0); Club.sync(); podium.visible = true; const p = K.me.root.position; p.y = Club.ground(p.x, p.z); K.me.pact = { id: k < 3 ? 'cheer' : 'wave', t: 0, end: Infinity };
        for (const o of Party.people.values()) { const j = l.findIndex(([n]) => n === o.n), [x, z] = spot[j < 0 ? 4 : Math.min(4, j)], [u, v] = out(x, z); o.chair = { x: u, z: v, h: AT.a, s: 0 }; o.A.pact = { id: j === 0 || j === 1 ? 'cheer' : 'laugh', t: 0, end: Infinity }; }
        document.body.classList.add('pt-gaming', 'cl-podium'); const b = this.box = el('div', 'cl-cup'); b.append(el('h2', '', l.length ? `${nm(l[0][0])} үдшийн аварга!` : 'Үдшийн цом дууслаа')); const row = el('div'); l.forEach(([n, q], j) => row.append(el('span', '', `${j + 1}. ${nm(n)} · ${q}`))); b.append(row); Party.root.append(b); cue.win(); Bits.burst(0, 2.6, -1.1, 120, 5); this.rain = setInterval(() => { Bits.rain(5); if (Math.random() < .3) { const [x, z] = round(Math.random() * TAU, 3.4); Bits.burst(x, 3.4 + Math.random(), z, 36, 2.4); mgSnd(60 + Math.floor(Math.random() * 12), .25, .5); } }, 260);
    },
    down() { clearTimeout(this.wait); clearInterval(this.rain); this.box?.remove(); this.box = null; if (!podium?.visible) return; podium.visible = false; document.body.classList.remove('pt-gaming', 'cl-podium'); for (const o of all()) { o.chair = null; o.A.pact = null; setExpr(o.A, null); } const p = K.me.root.position; p.y = Club.ground(p.x, p.z); Cam.snap = true; }
};

{ const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); }
clearing(); outside(); scene.add(root);
return Object.assign(Club, { Game, Wheel, Cup, pose, arms, out, inn, AT, RINGS, BPM, TURN, Song, DJ, Floor, Bits, Fx, Sfx, Marks, MOVE, podium: () => podium, root });
};

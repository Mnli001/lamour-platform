/* New Year dressing, light on the frame. Every door gets a full pine garland round its arch with warm fairy lights,
   red velvet bows and hanging baubles, and a big wreath on its leaves; the grounds get two lit trees per door and every
   indoor room one decorated tree with gifts, placed where the collision world says the floor is clear.
   All of it is instanced by kind (one draw per kind per room) and unlit with colour baked by the normal. */
import { buildNewYear } from './newyear.js';

export function buildFestive({ THREE, merge, doors, groups, outside, world, scene }) {
    let seed = 20270101; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const pick = a => a[Math.floor(rnd() * a.length)];
    // unlit, shaded once by the normal so it still reads as a solid form; spec adds a sheen on up/front facing parts
    const shade = (g, hex, lo = 0.5, spec = 0) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.normal, c = new THREE.Color(hex), a = new Float32Array(n.count * 3);
        for (let i = 0; i < n.count; i++) { const k = lo + (1 - lo) * Math.min(1, Math.max(0, 0.5 + 0.45 * n.getY(i) + 0.3 * n.getZ(i)));
            const h = spec * Math.max(0, 0.6 * n.getY(i) + 0.6 * n.getZ(i) - 0.5) * 2.5;
            a[i * 3] = Math.min(1, c.r * k + h); a[i * 3 + 1] = Math.min(1, c.g * k + h); a[i * 3 + 2] = Math.min(1, c.b * k + h); }
        g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
    const solid = new THREE.MeshBasicMaterial({ vertexColors: true }), glow = new THREE.MeshBasicMaterial({ name: 'fairy_bulb', toneMapped: false });
    const GREENS = [0x1d5a2e, 0x24703a, 0x2f8045, 0x18482a, 0x2a6b36, 0x3b8a4c].map(c => new THREE.Color(c));
    const WARM = [0xfff1c4, 0xffe0a0, 0xffd27a, 0xfff1c4, 0xffb46a].map(c => new THREE.Color(c));
    const BAUBLE = [0xc0182c, 0xd9a441, 0xe9dcc0, 0xa3122a, 0xc9963c, 0x8a1424].map(c => new THREE.Color(c));
    const GIFT = [0xb3162c, 0xe8dcc4, 0x1f5a33, 0x7a1626, 0xd6a84a, 0xf3efe6].map(c => new THREE.Color(c));

    // ---- the kinds: geometry, material, and whether each instance carries its own colour
    // a pine sprig: a fan of three needle tufts pointing along +x (the tree turns them outward and lets them droop)
    const twig = merge([-0.55, 0, 0.55].map((a, i) => shade(new THREE.OctahedronGeometry(1, 0).scale(0.62, 0.16, 0.3).translate(0.55, i === 1 ? 0.06 : 0, 0).rotateY(a), 0xffffff, 0.4)));
    const bow = (() => { const L = [], red = 0x9a0d20;
        for (const s of [1, -1]) { L.push(shade(new THREE.TorusGeometry(0.12, 0.042, 6, 12).scale(1, 0.62, 0.7).rotateZ(s * 0.25).translate(s * 0.13, 0.02, 0), red, 0.45, 0.08));
            L.push(shade(new THREE.BoxGeometry(0.07, 0.32, 0.025).translate(0, -0.16, 0).rotateZ(s * 0.32).translate(s * 0.02, -0.03, -0.01), red, 0.45, 0.05)); }
        L.push(shade(new THREE.SphereGeometry(0.055, 8, 6).scale(1, 1, 0.8), 0xa8101f, 0.45, 0.4)); return merge(L); })();
    const ball = shade(new THREE.SphereGeometry(1, 9, 6), 0xffffff, 0.35, 0.55);
    const cap = merge([shade(new THREE.CylinderGeometry(0.22, 0.22, 0.2, 8).translate(0, 1.02, 0), 0xd4a64e, 0.5, 0.5), shade(new THREE.TorusGeometry(0.12, 0.04, 4, 8).rotateY(Math.PI / 2).translate(0, 1.18, 0), 0xd4a64e, 0.5, 0.3)]);
    const thread = shade(new THREE.BoxGeometry(0.006, 1, 0.006).translate(0, -0.5, 0), 0xd9b066, 0.8);
    const bulb = new THREE.SphereGeometry(0.03, 6, 4);
    const star = (() => { const s = new THREE.Shape(); for (let i = 0; i <= 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.1 : 0.24; (i ? s.lineTo : s.moveTo).call(s, Math.cos(a) * r, Math.sin(a) * r); }
        return shade(new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.015, bevelSegments: 1 }).translate(0, 0, -0.02), 0xf2c25a, 0.55, 0.6); })();
    const core = merge([shade(new THREE.CylinderGeometry(0.1, 0.13, 0.45, 8).translate(0, 0.22, 0), 0x5a3a22, 0.5),
        shade(new THREE.CylinderGeometry(1.25, 1.3, 0.03, 32).translate(0, 0.015, 0), 0xe9dcc4, 0.6),
        shade(new THREE.TorusGeometry(1.27, 0.03, 4, 40).rotateX(Math.PI / 2).translate(0, 0.03, 0), 0xc9963c, 0.6, 0.4),
        shade(new THREE.ConeGeometry(1, 2.75, 14, 1, true).translate(0, 0.45 + 1.375, 0), 0x163f22, 0.6)]);   // dark inner cone fills gaps between twigs
    const box = shade(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), 0xffffff, 0.55);
    const ribbon = merge([shade(new THREE.BoxGeometry(1.02, 1.02, 0.16).translate(0, 0.5, 0), 0xd8ac52, 0.5, 0.4), shade(new THREE.BoxGeometry(0.16, 1.02, 1.02).translate(0, 0.5, 0), 0xd8ac52, 0.5, 0.4)]);
    const KINDS = { twig: [twig, solid, true], bow: [bow, solid, false], ball: [ball, solid, true], cap: [cap, solid, false], thread: [thread, solid, false],
        bulb: [bulb, glow, true], star: [star, solid, false], core: [core, solid, false], box: [box, solid, true], ribbon: [ribbon, solid, false] };

    const per = new Map(), slot = gid => per.get(gid) || per.set(gid, {}).get(gid), trees = [];   // trees: where each stands (the wish at the tree)
    const Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), L = new THREE.Matrix4(), M = new THREE.Matrix4();
    // put(kind, frame, local position, scale (number or [x,y,z]), colour, rotation [x,y,z])
    const put = (P, kind, F, x, y, z, s = 1, col = null, rot = null) => {
        Q.setFromEuler(rot ? E.set(rot[0], rot[1], rot[2]) : E.set(0, 0, 0)); typeof s === 'number' ? S.set(s, s, s) : S.set(s[0], s[1], s[2]);
        L.compose(V.set(x, y, z), Q, S); (P[kind] || (P[kind] = [])).push({ m: M.multiplyMatrices(F, L).clone(), c: col }); };
    const sprig = (P, F, x, y, z, s, rot) => put(P, 'twig', F, x, y, z, s * (0.8 + rnd() * 0.45), pick(GREENS), rot || [rnd() * 6, rnd() * 6, rnd() * 6]);
    const bauble = (P, F, x, y, z, r, hang) => {
        const col = pick(BAUBLE); put(P, 'ball', F, x, y, z, r, col); put(P, 'cap', F, x, y, z, r);
        if (hang) put(P, 'thread', F, x, y + r * 1.2, z, [1, hang, 1]); };

    // ---- a decorated tree at (x, z) of frame F, h = scale
    function tree(P, F, x, z, h = 1) {
        put(P, 'core', F, x, 0, z, [h, h, h]);
        for (let y = 0.5; y < 3.15; y += 0.15) {   // phone budget: fewer, larger sprigs read just as full
            const r = 1.18 * (1 - (y - 0.45) / 2.8) * (0.86 + 0.14 * ((y * 4.3) % 1)), n = Math.max(5, Math.round(2 * Math.PI * r / 0.19));
            for (let i = 0; i < n; i++) { const a = (i + rnd() * 0.6) / n * Math.PI * 2, rr = r * (0.82 + rnd() * 0.22);
                sprig(P, F, x + Math.cos(a) * rr * h * 0.8, y * h, z + Math.sin(a) * rr * h * 0.8, 0.34 * h, [0, -a, -0.25 - rnd() * 0.3]); }
        }
        for (let i = 0; i < 70; i++) { const u = i / 69, y = 0.6 + u * 2.4, r = 1.16 * (1 - (y - 0.45) / 2.8) + 0.05, a = i * 2.39996;   // fairy lights in a spiral
            put(P, 'bulb', F, x + Math.cos(a) * r * h, y * h, z + Math.sin(a) * r * h, i % 4 ? 0.9 : 1.3, pick(WARM)); }
        for (let i = 0; i < 34; i++) { const y = 0.65 + rnd() * 2.2, r = 1.16 * (1 - (y - 0.45) / 2.8) + 0.04, a = rnd() * Math.PI * 2;
            bauble(P, F, x + Math.cos(a) * r * h, y * h, z + Math.sin(a) * r * h, (0.055 + rnd() * 0.035) * h, 0); }
        put(P, 'star', F, x, 3.32 * h, z, 1.25 * h);   // faces into the room put(P, 'bulb', F, x, 3.32 * h, z, 3.2, WARM[0]);
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.5, d = 0.85 + rnd() * 0.35, w = 0.26 + rnd() * 0.18, hh = 0.18 + rnd() * 0.2, rot = [0, rnd() * 3, 0];   // gifts
            const gx = x + Math.cos(a) * d * h, gz = z + Math.sin(a) * d * h;
            put(P, 'box', F, gx, 0.03, gz, [w, hh, w * (0.8 + rnd() * 0.4)], pick(GIFT), rot); put(P, 'ribbon', F, gx, 0.03, gz, [w, hh, w * (0.8 + rnd() * 0.4)], null, rot);
            put(P, 'bow', F, gx, 0.03 + hh + 0.03, gz, 0.55, null, [-Math.PI / 2 + 0.3, 0, rot[1]]); }
        V.set(x, 1, z).applyMatrix4(F); world?.addObb?.(V.clone(), new THREE.Vector3(0.9 * h, 1, 0.9 * h), 0);
    }

    function dress(k, gid, yaw, sgn) {   // local frame at the door: x along the wall, y up, z out of the wall on this side
        const P = slot(gid), F = new THREE.Matrix4().makeRotationY(yaw).setPosition(k.base[0], k.base[1], k.base[2]);
        const hw = k.w / 2 - 0.1, z = 0.2, top = 3.4;
        // the garland: up one side, round the arch, down the other
        const path = [];
        for (let y = 0.3; y < top; y += 0.06) path.push([-hw, y, -1, 0]);
        const arc = Math.round(Math.PI * hw / 0.06);
        for (let i = 0; i <= arc; i++) { const a = Math.PI - Math.PI * i / arc; path.push([Math.cos(a) * hw, top + Math.sin(a) * hw, Math.cos(a), Math.sin(a)]); }
        for (let y = top; y > 0.3; y -= 0.06) path.push([hw, y, 1, 0]);
        path.forEach(([x, y, nx, ny], i) => {
            { const o = (rnd() - 0.5) * 0.2; sprig(P, F, x + nx * o, y + ny * o, z + (rnd() - 0.3) * 0.1, 0.2); }
            if (i % 4 === 0) { const o = (rnd() - 0.5) * 0.16; put(P, 'bulb', F, x + nx * o, y + ny * o, z + 0.1, 1, pick(WARM)); }
        });
        put(P, 'bow', F, 0, top + hw + 0.02, z + 0.12, 1.5);
        for (const s of [-1, 1]) { put(P, 'bow', F, s * hw, top, z + 0.12, 1.1); put(P, 'bow', F, s * hw, 0.55, z + 0.1, 0.9); }
        for (let i = 1; i < 8; i++) { const a = Math.PI * i / 8, hang = 0.18 + ((i * 7) % 5) * 0.07;   // baubles hanging inside the arch
            bauble(P, F, Math.cos(a) * (hw - 0.12), top + Math.sin(a) * (hw - 0.12) - hang, z + 0.05, 0.1, hang); }
        if (!k.open) {   // the wreath across the closed leaves (an open arch has none)
        const wy = 2.3, wr = 0.5;
        for (let i = 0; i < 90; i++) { const a = i / 90 * Math.PI * 2;
            for (let j = 0; j < 3; j++) { const rr = wr + (rnd() - 0.5) * 0.2; sprig(P, F, Math.cos(a) * rr, wy + Math.sin(a) * rr, z + (rnd() - 0.4) * 0.1, 0.15); } }
        for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2 + 0.2; put(P, 'bulb', F, Math.cos(a) * (wr + 0.05), wy + Math.sin(a) * (wr + 0.05), z + 0.1, 1, pick(WARM)); }
        for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2 + 0.5; bauble(P, F, Math.cos(a) * wr, wy + Math.sin(a) * wr, z + 0.09, 0.05, 0);
            for (let b = 0; b < 3; b++) put(P, 'ball', F, Math.cos(a + 0.33) * wr + (b - 1) * 0.025, wy + Math.sin(a + 0.33) * wr + (b % 2) * 0.02, z + 0.1, 0.022, new THREE.Color(0xb3101f)); }
        put(P, 'bow', F, 0, wy - wr - 0.02, z + 0.14, 1.55);
        }
        if (sgn > 0) for (const x of [-hw - 1.9, hw + 1.9]) { tree(P, F, x, 1.5); trees.push({ p: new THREE.Vector3(x, 0, 1.5).applyMatrix4(F), door: k.base }); }   // on the grounds: a tree either side of the door
    }
    const ang = k => Math.atan2(-k.out[0], -k.out[1]);
    for (const k of doors) { dress(k, k.from, ang(k), -1); if (outside(k.to)) dress(k, k.to, ang(k) + Math.PI, 1); }

    // ---- one tree in every indoor room: beside one of its doors, where the floor is flat and nothing stands within reach
    // clear: nothing solid (box or wall triangle) between 0.15 m and 3.3 m over the footprint, flat floor under it, no door nearby
    const clear = (p, y0, r) => {
        const q = world.query(p.x - r, p.z - r, p.x + r, p.z + r), lo = y0 + 0.15, hi = y0 + 3.3;
        if (q.boxes.some(b => b.min.y < hi && b.max.y > lo && b.min.x < p.x + r && b.max.x > p.x - r && b.min.z < p.z + r && b.max.z > p.z - r)) return false;
        if (q.tris.some(t => Math.abs(t.n.y) < 0.7 && Math.min(t.a.y, t.b.y, t.c.y) < hi && Math.max(t.a.y, t.b.y, t.c.y) > lo
            && t.minX < p.x + r && t.maxX > p.x - r && t.minZ < p.z + r && t.maxZ > p.z - r)) return false;
        for (const [ox, oz] of [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]]) { const g = world.groundAt(p.x + ox, p.z + oz, y0 + 0.4, y0 - 0.4); if (g === null || Math.abs(g - y0) > 0.06) return false; }
        return doors.every(o => Math.hypot(o.base[0] - p.x, o.base[2] - p.z) > 2.2 + o.w / 2);
    };
    const SPOTS = w => { const L = []; for (const zz of [1.75, 2.6, 3.6]) for (const dx of [1.7, 2.6, 3.6, 4.6]) L.push([w / 2 + dx, zz], [-(w / 2 + dx), zz]); return L; };   // nearest the door first
    const done = new Set();
    if (world?.query) for (const k of doors) {
        if (done.has(k.from) || outside(k.from) || !groups.get(k.from)) continue;
        const F = new THREE.Matrix4().makeRotationY(ang(k)).setPosition(k.base[0], k.base[1], k.base[2]);
        for (const [x, zz] of SPOTS(k.w)) {
            const p = new THREE.Vector3(x, 0, zz).applyMatrix4(F);
            if (!clear(p, k.base[1], 1.2)) continue;
            tree(slot(k.from), F, x, zz, 1); trees.push({ p, door: k.base }); done.add(k.from); break;
        }
    }

    // the rooms' own dressing (render/newyear.js): grand tree, cornice swags, chandeliers, tables, windows, banner
    const newyear = world?.query ? buildNewYear({ THREE, merge, shade, solid, KINDS, put, sprig, tree, slot, groups, trees, rnd, pick, GREENS, WARM, BAUBLE, GIFT, world, clear }) : null;
    for (const [gid, P] of per) {
        const g = groups.get(gid); if (!g) continue;
        for (const [kind, list] of Object.entries(P)) { if (!list.length) continue;
            const [geo, mat, tinted] = KINDS[kind], im = new THREE.InstancedMesh(geo, mat, list.length);
            list.forEach((o, i) => { im.setMatrixAt(i, o.m); if (tinted) im.setColorAt(i, o.c || new THREE.Color(1, 1, 1)); });
            im.computeBoundingSphere(); im.name = 'festive'; im.userData.dynamic = true; g.add(im); }
    }
    // snow on the grounds: one Points draw that follows you
    const N = 800, R = 20, H = 14, pos = new Float32Array(N * 3), sp = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() * 2 - 1) * R; pos[i * 3 + 1] = Math.random() * H; pos[i * 3 + 2] = (Math.random() * 2 - 1) * R; sp[i] = 0.55 + Math.random() * 0.6; }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    const fc = document.createElement('canvas'); fc.width = fc.height = 32; { const g = fc.getContext('2d'), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); }
    const snow = new THREE.Points(sg, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(fc), color: 0xffffff, size: 0.09, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }));
    // a flake right at the lens would fill the screen: the shader drops points nearer than 1.5 m
    snow.material.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex> if (-mvPosition.z < 1.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);'); };
    snow.frustumCulled = false; snow.visible = false; snow.name = 'festive_snow'; scene.add(snow);
    let t = 0;
    return { out: false, trees, newyear, snowScale: 1,   // snowScale: 0 none, 1 light, 2 heavy (the evening mood, render/wonders.js)
        update(dt, p) {
            snow.visible = this.out && this.snowScale > 0; if (!snow.visible) return; t += dt;
            snow.material.size = this.snowScale > 1 ? 0.14 : 0.09;
            for (let i = 0; i < N; i++) { const j = i * 3;
                pos[j] += Math.sin(t * 0.7 + i) * 0.15 * dt; pos[j + 1] -= sp[i] * dt;
                if (pos[j] - p.x > R) pos[j] -= 2 * R; else if (pos[j] - p.x < -R) pos[j] += 2 * R;
                if (pos[j + 2] - p.z > R) pos[j + 2] -= 2 * R; else if (pos[j + 2] - p.z < -R) pos[j + 2] += 2 * R;
                if (pos[j + 1] < p.y - 1.5) pos[j + 1] += H; else if (pos[j + 1] > p.y - 1.5 + H) pos[j + 1] -= H; }
            sg.attributes.position.needsUpdate = true;
        } };
}

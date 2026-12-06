// The palace built in code from plan.js: every room's walls with true arched openings, glazing, skirting/dado/cornice,
// arch surrounds, floors, ceilings and domes, roofs with parapets; the open-air rooms (terrace, secret garden) and the
// grounds (lawn, lake, forecourt, fountain, parterres, park walks, pond, trees, lamps, portico).
// buildRoom(id) returns { inside, shell }: `shell` is what can be seen from outside (walls, roofs, domes, glazing),
// `inside` is the rest. Each is batched to one draw per material.
import * as THREE from 'three';
import { ROOMS, PASSAGES, SITE, PARK, FENCE, T, wallSegments, roomById, parkBenches, FORECOURT_URNS } from './plan.js';
import { mesh, box, cyl, lathe, flat, rectPoly, ngon, wallGeometry, openingPath, onSeg, segFrame, solidRuns, profileRun, PROFILES, surround, batch, rand, resetRand } from './kit.js';
import { buildRaw } from './raw.js';
import { makeWinter, pathEdges, wallDrifts, snowCapCone } from './winter.js';

const TAU = Math.PI * 2;
let SEGS = null;
const segsOf = id => (SEGS ||= wallSegments()).filter(s => s.room === id || s.passage && s.room.slice(1, 3) === id);

// per-room finishes: inner wall colour, floor, trim, ceiling
const FIN = {
    '01': { wall: '#efe3cf', floor: 'checkerBW', dado: true },
    '02': { wall: '#efe6d8', floor: 'marbleIvory' },
    '03': { wall: '#b05a5e', floor: 'checkerCream', dado: true }, '04': { wall: '#b05a5e', floor: 'checkerCream', dado: true },
    '06': { wall: '#f1e6d2', floor: 'parquetHoney' },
    '07': { wall: '#f3e9d6', floor: 'parquetHoney' },
    '08': { wall: '#6e1f2a', floor: 'parquetDark', dado: true },
    '09': { wall: '#5a1420', floor: 'carpetWine' },
    '12': { wall: '#6b2936', floor: 'carpetWine', dado: true },
    '13': { wall: '#1f2a55', floor: 'marbleBlack', dado: true },
    P: { wall: '#efe6d8', floor: 'checkerBW' },
};

export function createBuilder(K) {
    const cache = new Map();
    const plaster = c => cache.get(c) || cache.set(c, K.plaster(c)).get(c);
    K.mat.carpetWine ||= new THREE.MeshStandardMaterial({ color: '#531c29', roughness: 1, name: 'carpet_wine' });
    K.mat.ceiling ||= K.plaster('#f6efe2', 0.9);
    K.mat.domeBlue ||= new THREE.MeshStandardMaterial({ color: '#334680', roughness: 0.35, metalness: 0.3, envMapIntensity: 0.9, name: 'dome_blue' });
    // the rotunda dome inside: coffers (cream frames, gold rosettes, sky-blue recesses) diminishing towards the oculus
    K.mat.domeInner ||= (() => {
        const c = document.createElement('canvas'); c.width = 2048; c.height = 512; const g = c.getContext('2d'), cols = 32, rows = 6, cw = c.width / cols, rh = c.height / rows;
        g.fillStyle = '#efe4cf'; g.fillRect(0, 0, c.width, c.height);
        for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
            const x = i * cw, y = j * rh, m = cw * 0.14, gr = g.createLinearGradient(x, y, x, y + rh);
            gr.addColorStop(0, '#c9b89a'); gr.addColorStop(1, '#f3ead8'); g.fillStyle = gr; g.fillRect(x + m * 0.5, y + m * 0.5, cw - m, rh - m);
            g.fillStyle = '#5d74a8'; g.fillRect(x + m, y + m, cw - 2 * m, rh - 2 * m);
            g.fillStyle = '#d9ab55'; g.beginPath(); g.arc(x + cw / 2, y + rh / 2, Math.min(cw, rh) * 0.16, 0, Math.PI * 2); g.fill();
            g.fillStyle = '#fff1c9'; g.beginPath(); g.arc(x + cw / 2, y + rh / 2, Math.min(cw, rh) * 0.06, 0, Math.PI * 2); g.fill();
        }
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
        return new THREE.MeshStandardMaterial({ map: t, roughness: 0.7, side: THREE.BackSide, envMapIntensity: 0.3, name: 'dome_coffers' }); })();
    K.mat.water ||= new THREE.MeshBasicMaterial({ color: '#0a1826', name: 'water' });   // night water: lit only by the moon path below (the scene map is a sunset and mirrored pink at grazing angles)
    K.mat.pool ||= new THREE.MeshStandardMaterial({ color: '#2e6b80', roughness: 0.1, metalness: 0.1, envMapIntensity: 1, name: 'pool_water' });
    K.mat.glowWater ||= K.glow('#7fd0e6', 0.9);
    K.mat.lantern ||= K.glow('#ffd79a', 1.6);
    K.mat.photo ||= null;
    // winter: evergreen and berry clumps (instance colours) where the summer roses were; one draw per bed
    K.mat.winterBorder ||= new THREE.MeshStandardMaterial({ roughness: 0.8, flatShading: true, envMapIntensity: 0.1, name: 'winter_border' });
    const WINTER = makeWinter();
    const EVERGREEN = ['#2c5634', '#3a6a3a', '#22482a'].map(c => new THREE.Color(c)), BERRY = new THREE.Color('#c3122c');
    // clumps: [x, y, z, scale, berry?] -> one InstancedMesh with instance colours
    function winterClumps(list, parent) {
        const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), K.mat.winterBorder, list.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3();
        list.forEach(([x, y, z, sc, berry], i) => { const sq = berry ? 1 : 0.62;
            im.setMatrixAt(i, M.compose(new THREE.Vector3(x, y, z), Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 2.3), S.set(sc, sc * sq, sc)));
            im.setColorAt(i, berry ? BERRY : EVERGREEN[i % 3]); });
        im.userData.keep = true; parent.add(im); return im;
    }


    // ---------------------------------------------------------- architecture of a wall: moulded panel frames, facade
    let SLOTS = null;
    const slotsOf = id => (SLOTS ||= buildRaw().photo_slots).filter(p => p.room === id);
    const onWall = (geo, s, parent, mat) => parent.add(new THREE.Mesh(onSeg(geo, s), mat));
    // a box standing on one face of the wall: side -1 into the room, +1 outside; `off` = gap between wall face and box back
    const faceBox = (s, w, h, d, u, y, side, mat, parent, off = 0) => onWall(new THREE.BoxGeometry(w, h, d).translate(u, y, side * (T / 2 + off + d / 2)), s, parent, mat);
    // free stretches of a wall [u0,u1] between obstacles (openings with their surrounds, photo frames)
    function freeRuns(L, obst) {
        const runs = []; let u = 0;
        for (const [a, b] of obst.sort((p, q) => p[0] - q[0])) { if (a > u + 0.02) runs.push([u, Math.min(a, L)]); u = Math.max(u, b); }
        if (L > u + 0.02) runs.push([u, L]); return runs;
    }
    // pilaster centres along one free run (facade): both ends, then an odd number of bays so a centred window bay stays open
    function pilasterStations(u0, u1, pw, bay) {
        const len = u1 - u0; if (len < pw + 0.1) return [];
        if (len < 2 * pw + 0.8) return [(u0 + u1) / 2];
        const a = u0 + pw / 2 + 0.02, b = u1 - pw / 2 - 0.02; let n = 1; while ((b - a) / n > bay) n += 2;
        return Array.from({ length: n + 1 }, (_, k) => a + (b - a) * k / n);
    }
    function interiorBays(s, id, f, inside) {
        const F = segFrame(s), L = F.L;
        const poly = !!s.miter, wp = poly ? 0.16 : 0.3;   // round rooms: narrow facets, frames sit closer to the windows
        const obst = s.openings.map(o => [o.u - o.w / 2 - (o.sill > 0 ? wp : 0.48), o.u + o.w / 2 + (o.sill > 0 ? wp : 0.48)]);
        for (const p of slotsOf(id)) { const dx = p.position_three[0] - s.x0, dz = p.position_three[2] - s.z0, u = dx * F.tx + dz * F.tz, w = dx * F.ox + dz * F.oz;
            if (Math.abs(w + T / 2) < 0.4 && u > 0 && u < L) obst.push([u - 1.95, u + 1.95]); }   // photos grow to 3.4 m + frame
        // moulded panel frames (gilt) between the opening surrounds, about 3 m wide each (the reference rooms: frames, no pilasters)
        const e = poly ? 0.12 : 0.3, edges = [...obst, [-1, e], [L - e, L + 1]];
        const yBot = f.dado ? 1.3 : 0.55, yHi = s.h - 1.7, H = yHi - yBot; if (H < 1.2) return;
        const bays = []; for (const [a, b] of freeRuns(L, edges)) { const n = Math.max(1, Math.round((b - a - 0.3) / 3.2)), step = (b - a) / n; for (let k = 0; k < n; k++) bays.push([a + k * step, a + (k + 1) * step]); }
        for (const [a, b] of bays) {
            const w = b - a - (poly ? 0.3 : 0.5); if (w < 0.6) continue; const uc = (a + b) / 2;
            const rows = H > 4.6 ? [[yBot, yBot + H * 0.64], [yBot + H * 0.64 + 0.3, yHi]] : [[yBot, yHi]];
            for (const [ya, yb] of rows) {
                const h = yb - ya;
                for (const [ww, hh, du, dy] of [[w + 0.06, 0.06, 0, h / 2], [w + 0.06, 0.06, 0, -h / 2], [0.06, h, -w / 2, 0], [0.06, h, w / 2, 0]])
                    faceBox(s, ww, hh, 0.03, uc + du, (ya + yb) / 2 + dy, -1, K.mat.gold, inside);
            }
        }
    }
    function facade(s, shell) {
        const F = segFrame(s), L = F.L, PW = 0.78, poly = !!s.miter;
        const obst = s.openings.map(o => [o.u - o.w / 2 - (o.sill > 0 ? 0.45 : 1.35), o.u + o.w / 2 + (o.sill > 0 ? 0.45 : 1.35)]);
        const yTop = s.h - 0.38, pil = [];
        if (poly) { if (!obst.some(([a]) => a < PW / 2)) pil.push(0); }
        else for (const [a, b] of freeRuns(L, obst)) pil.push(...pilasterStations(a, b, PW, 5.2));
        for (const u of pil) {
            faceBox(s, PW, yTop - 0.5, 0.16, u, 0.5 + (yTop - 0.5) / 2, 1, K.mat.stoneSmooth, shell, 0.12);
            faceBox(s, PW + 0.26, 0.34, 0.3, u, yTop - 0.17, 1, K.mat.stoneSmooth, shell, 0.12);
        }
        // a frieze band under the top cornice, and a hood moulding with a keystone over every window
        for (const [a, b] of solidRuns(s, s.h - 1.05, 0)) faceBox(s, b - a, 0.22, 0.08, (a + b) / 2, s.h - 1.05, 1, K.mat.stoneSmooth, shell, 0.12);
        for (const o of s.openings) if (o.sill > 0 && !o.clerestory) {
            shell.add(new THREE.Mesh(surround(s, o, 0.2, 0.09, 1), K.mat.stoneSmooth));
            faceBox(s, o.w + 0.8, 0.16, 0.32, o.u, o.sill + o.h + 0.42, 1, K.mat.stoneSmooth, shell, 0.12);
            faceBox(s, o.w + 0.6, 0.1, 0.24, o.u, o.sill + o.h + 0.3, 1, K.mat.stoneSmooth, shell, 0.12);
            faceBox(s, 0.3, 0.42, 0.2, o.u, o.sill + o.h + 0.08, 1, K.mat.stoneSmooth, shell, 0.1);
        }
    }
    // coffered ceiling for a rectangular room: an ivory beam grid with gilt fillets and a gold rosette in every coffer;
    // (restaurant: walnut beams; galleries: a lit strip down the middle; gift room: a round medallion)
    function coffers(r, inside) {
        const m = 0.62, x0 = r.x0 + m, x1 = r.x1 - m, z0 = r.z0 + m, z1 = r.z1 - m, y = r.h, B = 0.3, D = 0.26;
        const nx = Math.max(2, Math.round((x1 - x0) / 3)), nz = Math.max(2, Math.round((z1 - z0) / 3));
        if (r.id === '09') {   // the gift room: a round ceiling medallion in tiers instead of coffers (drapery on every wall)
            const [cx, cz] = [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];
            lathe([[3.4, 0], [3.4, -0.12], [3.1, -0.2], [2.4, -0.2], [2.3, -0.08], [1.4, -0.08], [1.3, -0.22], [0.5, -0.26], [0.3, -0.18], [0, -0.18]], 48, K.mat.stoneSmooth, inside).position.set(cx, r.h, cz);
            for (const [rr, y] of [[3.25, -0.2], [2.35, -0.2], [1.35, -0.22], [0.45, -0.27]]) { const t = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.035, 6, 72), K.mat.gold); t.rotation.x = Math.PI / 2; t.position.set(cx, r.h + y, cz); inside.add(t); }
            return;
        }
        const beam = r.id === '08' ? K.mat.walnut : K.mat.stoneSmooth;
        const X = k => x0 + (x1 - x0) * k / nx, Z = k => z0 + (z1 - z0) * k / nz;
        for (let j = 0; j <= nz; j++) for (let i = 0; i < nx; i++) { const xa = X(i), xb = X(i + 1), z = Z(j);
            box(xb - xa + B, D, B, beam, (xa + xb) / 2, y - D / 2, z, inside); box(xb - xa - B, 0.012, 0.07, K.mat.gold, (xa + xb) / 2, y - D - 0.006, z, inside); }
        for (let i = 0; i <= nx; i++) for (let j = 0; j < nz; j++) { const za = Z(j), zb = Z(j + 1), x = X(i);
            box(B, D, zb - za + B, beam, x, y - D / 2, (za + zb) / 2, inside); box(0.07, 0.012, zb - za - B, K.mat.gold, x, y - D - 0.006, (za + zb) / 2, inside); }
        const ros = [[0, 0], [0.24, 0], [0.2, -0.05], [0.12, -0.07], [0.05, -0.12], [0, -0.13]];
        const lit = r.id === '03' || r.id === '04', glowP = K.mat.ceilGlow ||= K.glow('#fff1d8', 1.05);
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x = (X(i) + X(i + 1)) / 2, z = (Z(j) + Z(j + 1)) / 2;
            if (lit && j === Math.floor(nz / 2)) { const p = new THREE.Mesh(new THREE.PlaneGeometry(X(i + 1) - X(i) - 0.7, Z(j + 1) - Z(j) - 0.7).rotateX(Math.PI / 2), glowP); p.position.set(x, y - 0.02, z); inside.add(p); }   // the gallery's skylight strip
            else lathe(ros, 12, K.mat.gold, inside).position.set(x, y, z); }
        // the cornice-to-coffers margin: a gilt bead round the grid
        for (const [a, b, c, d] of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]]) box(Math.hypot(c - a, d - b) + B, 0.05, 0.05, K.mat.gold, (a + c) / 2, y - D - 0.02, (b + d) / 2, inside, Math.atan2(-(d - b), c - a));
    }

    // ---------------------------------------------------------- walls of one room (and its passages)
    function walls(id, inside, shell) {
        const isPass = s => s.passage;
        for (const s of segsOf(id)) {
            const f = FIN[isPass(s) ? 'P' : id] || FIN.P, inner = plaster(f.wall);
            const w = new THREE.Mesh(wallGeometry(s), [inner, K.mat.stone, K.mat.stoneSmooth]); shell.add(w);
            for (const o of s.openings) {
                if (o.kind === 'window') {   // glazing in the wall middle: dusk sky inside, warm light outside
                    const sh = new THREE.Shape(); openingPath(o, 0, sh);
                    for (const [d, m] of [[-0.02, o.clerestory || id === '07' && Math.abs(o.u - 2.3) < 0.1 ? K.mat.moonPane : K.mat.skyPane], [0.02, K.mat.warmPane]]) {
                        const g = new THREE.ShapeGeometry(sh, 16), P = g.attributes.position; for (let i = 0; i < P.count; i++) P.setZ(i, d);
                        const pane = new THREE.Mesh(onSeg(g, s), m); pane.material.side = THREE.DoubleSide; shell.add(pane);
                    }
                    // mullion cross in gold-bronze, sill outside
                    const bar = new THREE.BoxGeometry(0.05, o.h, 0.06).translate(o.u, o.sill + o.h / 2, 0); shell.add(new THREE.Mesh(onSeg(bar, s), K.mat.brass));
                    const bar2 = new THREE.BoxGeometry(o.w, 0.05, 0.06).translate(o.u, o.sill + (o.h - o.w / 2), 0); shell.add(new THREE.Mesh(onSeg(bar2, s), K.mat.brass));
                    const sill = new THREE.BoxGeometry(o.w + 0.3, 0.12, 0.25).translate(o.u, o.sill - 0.06, T / 2 + 0.1); shell.add(new THREE.Mesh(onSeg(sill, s), K.mat.stoneSmooth));
                    inside.add(new THREE.Mesh(surround(s, o, 0.14, 0.05, -1), K.mat.gold));
                } else {
                    inside.add(new THREE.Mesh(surround(s, o, 0.32, 0.08, -1), id === '13' || id === '08' || id === '12' ? K.mat.gold : K.mat.marbleIvory));
                    inside.add(new THREE.Mesh(surround(s, o, 0.08, 0.1, -1), K.mat.gold));
                    shell.add(new THREE.Mesh(surround(s, o, 0.4, 0.1, 1), K.mat.stoneSmooth));
                    // keystone, inside and out
                    for (const side of [-1, 1]) { const kg = new THREE.BoxGeometry(0.42, 0.62, 0.16).translate(o.u, o.sill + o.h + 0.12, side * (T / 2 + 0.08)); (side < 0 ? inside : shell).add(new THREE.Mesh(onSeg(kg, s), side < 0 ? K.mat.gold : K.mat.stoneSmooth)); }
                }
            }
            // mouldings that stop at every opening
            const ped = isPass(s) ? null : f;
            for (const [u0, u1] of solidRuns(s, 0.1, 0.32)) inside.add(new THREE.Mesh(profileRun(s, u0, u1, PROFILES.skirting), ped?.dado ? K.mat.marbleBlack : K.mat.walnut));
            if (ped?.dado) { for (const [u0, u1] of solidRuns(s, 1.03, 0.32)) inside.add(new THREE.Mesh(profileRun(s, u0, u1, PROFILES.dado), K.mat.gold));
                for (const [u0, u1] of solidRuns(s, 0.5, 0.32)) { const g = new THREE.BoxGeometry(u1 - u0, 1.0, 0.012).translate((u0 + u1) / 2, 0.5, -(T / 2 + 0.006)); inside.add(new THREE.Mesh(onSeg(g, s), K.mat.walnut)); } }
            for (const [u0, u1] of solidRuns(s, s.h - 0.4, 0)) inside.add(new THREE.Mesh(profileRun(s, u0, u1, PROFILES.cornice(s.h)), isPass(s) ? K.mat.stoneSmooth : K.mat.gold));
            // a gold frieze line below the cornice and outside a plinth course and a top cornice band
            for (const [u0, u1] of solidRuns(s, s.h - 0.9, 0)) inside.add(new THREE.Mesh(profileRun(s, u0, u1, PROFILES.frieze(s.h)), K.mat.gold));
            for (const [u0, u1] of solidRuns(s, 0.2, 0.42)) { const g = new THREE.BoxGeometry(u1 - u0, 0.5, 0.12).translate((u0 + u1) / 2, 0.25, T / 2 + 0.06); shell.add(new THREE.Mesh(onSeg(g, s), K.mat.stoneSmooth)); }
            const L = Math.hypot(s.x1 - s.x0, s.z1 - s.z0), top = new THREE.BoxGeometry(L, 0.35, 0.3).translate(L / 2, s.h - 0.2, T / 2 + 0.15); shell.add(new THREE.Mesh(onSeg(top, s), K.mat.stoneSmooth));
            if (!isPass(s)) { if (id !== '02' && id !== '09') interiorBays(s, id, f, inside); facade(s, shell); }
        }
    }

    // ---------------------------------------------------------- floors, ceilings, roofs, domes
    function ringGeo(outerPoly, r, y, up, cx, cz) {   // flat polygon with a round hole (dome springing)
        const sh = new THREE.Shape(outerPoly.map(p => new THREE.Vector2(p[0] - cx, -(p[1] - cz))));
        const h = new THREE.Path(); h.absarc(0, 0, r, 0, TAU, true); sh.holes.push(h);
        const g = new THREE.ShapeGeometry(sh, 48); g.rotateX(up ? -Math.PI / 2 : Math.PI / 2); if (!up) g.scale(1, 1, -1);
        g.translate(cx, y, cz); return g;
    }
    function dome(r, y, rise, mat, hole = 0, segs = 48) {
        const g = new THREE.SphereGeometry(r, segs, 16, 0, TAU, hole, Math.PI / 2 - hole); g.scale(1, rise / r, 1); g.translate(0, y, 0); return new THREE.Mesh(g, mat);
    }
    function roomBody(r, inside, shell) {
        const f = FIN[r.id] || FIN.P;
        const poly = r.shape === 'rect' ? rectPoly(r.x0, r.z0, r.x1, r.z1) : ngon(r.c, r.a, r.n, 0.02);
        inside.add(flat(poly, 0.001, K.mat[f.floor] || K.mat.marbleIvory));
        if (r.shape === 'rect') {
            inside.add(flat(poly, r.h, K.mat.ceiling, true));
            coffers(r, inside);
            // roof slab and a parapet with a balustrade course
            const P = rectPoly(r.x0 - T, r.z0 - T, r.x1 + T, r.z1 + T); shell.add(flat(P, r.h + 0.36, K.mat.stoneSmooth));
            const [x0, z0, x1, z1] = [r.x0 - T, r.z0 - T, r.x1 + T, r.z1 + T];
            for (const [a, b, c, d] of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]]) {
                const L = Math.hypot(c - a, d - b), yaw = Math.atan2(-(d - b), c - a);
                const rail = box(L + 0.3, 0.16, 0.42, K.mat.stoneSmooth, (a + c) / 2, r.h + 1.3, (b + d) / 2, shell, yaw); void rail;
                box(L + 0.3, 0.2, 0.46, K.mat.stoneSmooth, (a + c) / 2, r.h + 0.46, (b + d) / 2, shell, yaw);
                const n = Math.floor(L / 0.42); const bal = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.1, 0.72, 6), K.mat.stoneSmooth, n);
                for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; bal.setMatrixAt(k, new THREE.Matrix4().makeTranslation(a + (c - a) * t, r.h + 0.92, b + (d - b) * t)); }
                bal.userData.keep = true; shell.add(bal);
            }
        } else {
            const R = r.a, rise = r.id === '02' ? 9 : r.id === '13' ? R : R * 0.55;
            inside.add(new THREE.Mesh(ringGeo(poly, R * 0.985, r.h, false, ...r.c), K.mat.ceiling));
            const inner = r.id === '13' ? K.mat.starDome : r.id === '12' ? K.mat.starDome : r.id === '02' ? K.mat.domeInner : K.mat.ceiling;
            const di = dome(R, r.h, rise, inner, r.id === '02' ? 0.19 : 0); di.position.set(r.c[0], 0, r.c[1]); if (inner === K.mat.ceiling) di.material = cache.get('ceilBack') || cache.set('ceilBack', Object.assign(K.mat.ceiling.clone(), { side: THREE.BackSide })).get('ceilBack'); inside.add(di);
            if (r.id === '13') for (let k = 0; k < 12; k++) {   // gilt ribs up the star dome to a gold boss (the observatory reference)
                const a = (k + 0.5) / 12 * TAU, pts = []; for (let i = 0; i <= 14; i++) { const t = i / 14 * Math.PI / 2 * 0.96, rr = R * 0.975 * Math.cos(t); pts.push(new THREE.Vector3(r.c[0] + Math.cos(a) * rr, r.h + rise * 0.975 * Math.sin(t), r.c[1] + Math.sin(a) * rr)); }
                inside.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.045, 5), K.mat.gold));
                if (!k) { const boss = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 8), K.mat.gold); boss.position.set(r.c[0], r.h + rise * 0.97, r.c[1]); inside.add(boss); }
            }
            // gold rings on the dome springing
            const ring = new THREE.Mesh(new THREE.TorusGeometry(R * 0.985, 0.09, 6, 64), K.mat.gold); ring.rotation.x = Math.PI / 2; ring.position.set(r.c[0], r.h - 0.05, r.c[1]); inside.add(ring);
            // outside: the drum top and a blue dome with gold ribs and a lantern
            const Ro = R + T + 0.3, outP = ngon(r.c, R + T, r.n, 0.25);
            shell.add(new THREE.Mesh(ringGeo(outP, Ro * 0.97, r.h + 0.35, true, ...r.c), K.mat.stoneSmooth));
            const drum = r.id === '02' ? 2.4 : 0.6;
            const dr = new THREE.Mesh(new THREE.CylinderGeometry(Ro * 0.97, Ro * 0.97, drum, 48, 1, true), K.mat.stone); dr.position.set(r.c[0], r.h + 0.35 + drum / 2, r.c[1]); shell.add(dr);
            const de = dome(Ro * 0.97, r.h + 0.35 + drum, rise + 1.2, K.mat.domeBlue); de.position.set(r.c[0], 0, r.c[1]); shell.add(de);
            const ribs = r.id === '02' ? 16 : 12;
            for (let k = 0; k < ribs; k++) {   // gold ribs as thin curved tubes on the dome
                const a = k / ribs * TAU, pts = [];
                for (let i = 0; i <= 12; i++) { const t = i / 12 * Math.PI / 2, rr = Ro * 0.97 * Math.cos(t) + 0.05; pts.push(new THREE.Vector3(r.c[0] + Math.cos(a) * rr, r.h + 0.35 + drum + (rise + 1.2) * Math.sin(t), r.c[1] + Math.sin(a) * rr)); }
                shell.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.07, 4), K.mat.gold));
            }
            const top = r.h + 0.35 + drum + rise + 1.2;
            const lant = cyl(r.id === '02' ? 2.2 : 0.7, r.id === '02' ? 2.2 : 0.7, r.id === '02' ? 2.2 : 0.9, 16, K.mat.lantern, r.c[0], top + (r.id === '02' ? 1 : 0.4), r.c[1], shell);
            const cap = dome(r.id === '02' ? 2.5 : 0.8, top + (r.id === '02' ? 2.1 : 0.85), r.id === '02' ? 1.3 : 0.5, K.mat.gold, 0, 24); cap.position.set(r.c[0], 0, r.c[1]); shell.add(cap); void lant;
            cyl(0.06, 0.12, 1.4, 8, K.mat.gold, r.c[0], top + (r.id === '02' ? 3.9 : 1.9), r.c[1], shell);
            if (r.id === '02') {   // the oculus: a glazed disc of night sky
                const ok = new THREE.Mesh(new THREE.CircleGeometry(2.86, 32), K.mat.skyPane); ok.rotation.x = Math.PI / 2; ok.position.set(0, r.h + rise - 0.25, 0); inside.add(ok);
            }
        }
    }
    function passageBody(p, inside, shell) {
        inside.add(flat(rectPoly(p.x0, p.z0, p.x1, p.z1), 0.0015, K.mat.checkerBW));
        // a flat coffered soffit with a gold rib at each end
        for (const e of p.ax === 'x' ? [p.x0, p.x1] : [p.z0, p.z1]) box(p.ax === 'x' ? 0.3 : p.x1 - p.x0, 0.25, p.ax === 'x' ? p.z1 - p.z0 : 0.3, K.mat.gold, p.ax === 'x' ? e : (p.x0 + p.x1) / 2, p.h - 0.13, p.ax === 'x' ? (p.z0 + p.z1) / 2 : e, inside);
        const P = rectPoly(p.x0 - T, p.z0 - T, p.x1 + T, p.z1 + T); shell.add(flat(P, p.h + 0.3, K.mat.stoneSmooth));
        inside.add(flat(rectPoly(p.x0, p.z0, p.x1, p.z1), p.h, K.mat.ceiling, true));
    }

    // ---------------------------------------------------------- the rotunda's own architecture
    function rotunda(inside) {
        const R = 14.1;
        const shaft = new THREE.CylinderGeometry(0.95, 1.05, 11, 20), base = new THREE.CylinderGeometry(1.35, 1.35, 0.5, 20), cap = new THREE.CylinderGeometry(1.4, 0.95, 0.8, 20);
        const shafts = new THREE.InstancedMesh(shaft, K.mat.marbleIvory, 16), bases = new THREE.InstancedMesh(base, K.mat.marbleIvory, 16), caps = new THREE.InstancedMesh(cap, K.mat.gold, 16);
        for (let k = 0; k < 16; k++) { const a = (k + 0.5) / 16 * TAU, x = Math.cos(a) * R, z = Math.sin(a) * R;
            shafts.setMatrixAt(k, new THREE.Matrix4().makeTranslation(x, 6, z)); bases.setMatrixAt(k, new THREE.Matrix4().makeTranslation(x, 0.25, z)); caps.setMatrixAt(k, new THREE.Matrix4().makeTranslation(x, 11.9, z)); }
        for (const m of [shafts, bases, caps]) { m.userData.keep = true; inside.add(m); }
        // entablature ring and the gallery balcony
        const ent = new THREE.Mesh(new THREE.CylinderGeometry(R + 1.5, R + 1.5, 1.2, 64, 1, true), K.mat.stoneSmooth); ent.position.y = 12.9; ent.material = cache.get('entB') || cache.set('entB', Object.assign(K.mat.stoneSmooth.clone(), { side: THREE.DoubleSide })).get('entB'); inside.add(ent);
        const gal = new THREE.Mesh(new THREE.RingGeometry(R - 1.2, 16, 64), cache.get('entB')); gal.rotation.x = -Math.PI / 2; gal.position.y = 12.3; inside.add(gal);
        const gal2 = gal.clone(); gal2.position.y = 13.5; gal2.rotation.x = Math.PI / 2; inside.add(gal2);
        const rail = new THREE.Mesh(new THREE.TorusGeometry(R - 1.2, 0.08, 6, 96), K.mat.gold); rail.rotation.x = Math.PI / 2; rail.position.y = 14.5; inside.add(rail);
        const nb = 120, bal = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.09, 1, 6), K.mat.stoneSmooth, nb);
        for (let k = 0; k < nb; k++) { const a = k / nb * TAU; bal.setMatrixAt(k, new THREE.Matrix4().makeTranslation(Math.cos(a) * (R - 1.2), 14, Math.sin(a) * (R - 1.2))); } bal.userData.keep = true; inside.add(bal);
        // floor: a sand-marble ring and wedges on the ivory (reference R1 is cream on cream), star at the centre
        const ring = new THREE.Mesh(new THREE.RingGeometry(10.4, 11.0, 64), K.mat.marbleSand); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.004; inside.add(ring);
        for (let k = 0; k < 16; k++) { const a = k / 16 * TAU, w = new THREE.Mesh(new THREE.RingGeometry(5.2, 9.4, 3, 1, a - 0.05, 0.1), K.mat.marbleSand); w.rotation.x = -Math.PI / 2; w.position.y = 0.004; inside.add(w); }
        const star = new THREE.Shape(); for (let k = 0; k < 16; k++) { const a = k / 16 * TAU, rr = k % 2 ? 2.2 : 5; star[k ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr); }
        const st = new THREE.Mesh(new THREE.ShapeGeometry(star), K.mat.marbleBlack); st.rotation.x = -Math.PI / 2; st.position.y = 0.003; inside.add(st);
        // three-tier fountain
        lathe([[0, 0], [4.3, 0], [4.3, 0.75], [4.0, 0.75], [3.9, 0.35], [0, 0.35]], 48, K.mat.marbleIvory, inside);
        const w1 = new THREE.Mesh(new THREE.CircleGeometry(3.9, 48), K.mat.pool); w1.rotation.x = -Math.PI / 2; w1.position.y = 0.6; inside.add(w1);
        lathe([[0, 0.35], [0.55, 0.35], [0.4, 1.6], [0.5, 2.2], [2.1, 2.3], [2.2, 2.6], [1.9, 2.6], [0.35, 2.5], [0.3, 3.5], [1.1, 3.6], [1.15, 3.85], [0.9, 3.85], [0.25, 3.8], [0.2, 4.6], [0.45, 4.8], [0, 5.1]], 32, K.mat.marbleIvory, inside);
        for (const [r, y] of [[2.1, 2.62], [1.12, 3.87]]) { const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.05, 6, 48), K.mat.gold); t.rotation.x = Math.PI / 2; t.position.y = y; inside.add(t);
            const wd = new THREE.Mesh(new THREE.CircleGeometry(r - 0.15, 32), K.mat.glowWater); wd.rotation.x = -Math.PI / 2; wd.position.y = y - 0.08; inside.add(wd); }
        const rim = new THREE.Mesh(new THREE.TorusGeometry(4.3, 0.06, 6, 64), K.mat.gold); rim.rotation.x = Math.PI / 2; rim.position.y = 0.76; inside.add(rim);
    }

    // ---------------------------------------------------------- open-air rooms and grounds
    const lampGeo = { post: new THREE.CylinderGeometry(0.06, 0.1, 3.2, 8).translate(0, 1.6, 0), head: new THREE.CylinderGeometry(0.2, 0.14, 0.45, 6).translate(0, 3.4, 0), cap: new THREE.ConeGeometry(0.28, 0.3, 6).translate(0, 3.78, 0) };
    function lamps(points, parent) {
        const n = points.length, post = new THREE.InstancedMesh(lampGeo.post, K.mat.iron, n), head = new THREE.InstancedMesh(lampGeo.head, K.mat.lantern, n), cap = new THREE.InstancedMesh(lampGeo.cap, K.mat.iron, n);
        points.forEach(([x, z], i) => { const m = new THREE.Matrix4().makeTranslation(x, 0, z); post.setMatrixAt(i, m); head.setMatrixAt(i, m); cap.setMatrixAt(i, m); });
        for (const m of [post, head, cap]) { m.userData.keep = true; parent.add(m); }
    }
    function balustrade(a, b, c, d, parent, h = 1.05) {
        const L = Math.hypot(c - a, d - b), yaw = Math.atan2(-(d - b), c - a);
        box(L, 0.14, 0.34, K.mat.stoneSmooth, (a + c) / 2, h, (b + d) / 2, parent, yaw); box(L, 0.16, 0.38, K.mat.stoneSmooth, (a + c) / 2, 0.08, (b + d) / 2, parent, yaw);
        const n = Math.max(1, Math.floor(L / 0.34)), bal = new THREE.InstancedMesh(new THREE.LatheGeometry([[0.06, 0], [0.1, 0.1], [0.06, 0.3], [0.11, 0.55], [0.07, 0.8], [0.09, 0.87]].map(p => new THREE.Vector2(...p)), 8), K.mat.stoneSmooth, n);
        for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; bal.setMatrixAt(k, new THREE.Matrix4().makeTranslation(a + (c - a) * t, 0.16, b + (d - b) * t)); } bal.userData.keep = true; parent.add(bal);
    }
    function urn(x, z, y, parent) {
        lathe([[0, 0], [0.32, 0], [0.32, 0.12], [0.16, 0.2], [0.14, 0.32], [0.36, 0.55], [0.4, 0.75], [0.3, 0.82], [0, 0.82]], 16, K.mat.stoneSmooth, parent).position.set(x, y, z);
        const cl = []; for (let i = 0; i < 14; i++) { const a = i * 2.4, r = 0.08 + (i % 4) * 0.07, berry = i % 4 === 3; cl.push([x + Math.cos(a) * r, y + 0.84 + (i % 3) * 0.05 + (berry ? 0.08 : 0), z + Math.sin(a) * r, berry ? 0.045 : 0.15, berry]); }
        winterClumps(cl, parent);   // a little winter arrangement: evergreen sprigs and red berries
    }
    function terrace(inside) {
        const t = SITE.terrace, sz = t.steps[0][1];
        inside.add(flat(rectPoly(t.x0, t.z0, t.x1, t.z1), 0.012, K.mat.paving));
        for (const l of [[t.x0, t.z0, t.x1, t.z0], [t.x0, t.z0, t.x0, sz - 1.7], [t.x0, sz + 1.7, t.x0, t.z1], [t.x1, t.z0, t.x1, sz - 1.7], [t.x1, sz + 1.7, t.x1, t.z1]]) balustrade(...l, inside);
        for (const [x, z] of [[t.x0, t.z0], [t.x1, t.z0], [t.x0, t.z1], [t.x1, t.z1]]) { box(0.6, 1.2, 0.6, K.mat.stoneSmooth, x, 0.6, z, inside); urn(x, z, 1.2, inside); }
        lamps([[t.x0 + 0.8, -55 - 3.2], [t.x1 - 0.8, -55 - 3.2], [-4.5, t.z0 + 0.8], [4.5, t.z0 + 0.8]], inside);
    }
    function garden(inside) {
        const g = SITE.garden, [cx, cz] = g.c;
        const disc = (r, y, m, r0 = 0) => { const d = new THREE.Mesh(r0 ? new THREE.RingGeometry(r0, r, 64) : new THREE.CircleGeometry(r, 64), m); d.rotation.x = -Math.PI / 2; d.position.set(cx, y, cz); inside.add(d); };
        disc(g.r, 0.01, K.mat.gravel); disc(g.pathR - 1.2, 0.014, K.mat.lawn);
        // rose beds between the gates, hedge ring with gates
        const gate = a => g.gates.some(d => Math.abs(Math.atan2(Math.sin(a - d * Math.PI / 180), Math.cos(a - d * Math.PI / 180))) < 0.32);
        const roses = [];
        for (let i = 0; i < 360; i++) { const a = i / 360 * TAU; if (gate(a)) continue; for (const rr of [g.pathR + 1.4, g.pathR + 2.2]) roses.push([cx + Math.cos(a) * rr, cz + Math.sin(a) * rr, i % 3]); }
        disc(g.r - 1.0, 0.015, K.mat.hedge, g.pathR + 0.8);
        winterClumps(roses.filter((r, i) => i % 2 === 0).map(([x, z, k], i) => k === 1 && i % 2 ? [x, 0.52, z, 0.07, true] : [x, 0.3, z, 0.3 + ((i * 7) % 5) * 0.02, false]), inside);   // the rose beds wintered: evergreens and winterberries
        const n = 72; for (let k = 0; k < n; k++) { const a = (k + 0.5) / n * TAU; if (gate(a)) continue; const x = cx + Math.cos(a) * g.r, z = cz + Math.sin(a) * g.r;
            box(g.r * TAU / n + 0.05, 1.3, 0.8, K.mat.hedge, x, 0.65, z, inside, -a + Math.PI / 2); }
        for (const d of g.gates) { const a = d * Math.PI / 180; for (const s of [-1, 1]) { const b = a + s * 0.36, x = cx + Math.cos(b) * g.r, z = cz + Math.sin(b) * g.r; box(0.6, 1.9, 0.6, K.mat.stoneSmooth, x, 0.95, z, inside); urn(x, z, 1.9, inside); } }
        lamps([45, 135, 225, 315].map(d => [cx + Math.cos((d + 22) * Math.PI / 180) * (g.pathR - 0.4), cz + Math.sin((d + 22) * Math.PI / 180) * (g.pathR - 0.4)]), inside);
    }
    function ribbon(pts, w, y, mat, parent) {   // a smooth walk along a polyline
        const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z))), N = Math.max(8, Math.floor(curve.getLength() / 1.5)), pos = [], uv = [], idx = [];
        let acc = 0, prev = null;
        for (let i = 0; i <= N; i++) { const p = curve.getPoint(i / N), t = curve.getTangent(i / N); if (prev) acc += p.distanceTo(prev); prev = p;
            const nx = -t.z, nz = t.x; pos.push(p.x + nx * w / 2, y, p.z + nz * w / 2, p.x - nx * w / 2, y, p.z - nz * w / 2); uv.push(0, acc, w, acc);
            if (i) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
        if (g.attributes.normal.getY(0) < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 2]; idx[i + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
        parent.add(new THREE.Mesh(g, mat));
    }
    function grounds(inside, shell, trees) {
        // lawn up to the shore, the lake beyond, a dark far shore
        const shore = PARK.shore.slice(0, -2), lawn = [...shore, [FENCE.x1 + 60, shore.at(-1)[1]], [FENCE.x1 + 60, FENCE.z1 + 60], [FENCE.x0 - 60, FENCE.z1 + 60], [FENCE.x0 - 60, shore[0][1]]];
        inside.add(flat(lawn, -0.02, K.mat.lawn));
        inside.add(flat([...shore.map(([x, z]) => [x, z - 0.8])].concat([[FENCE.x1 + 60, -70], [FENCE.x1 + 60, -500], [FENCE.x0 - 60, -500], [FENCE.x0 - 60, -70]]).reverse(), -0.35, K.mat.water));   // same winding as the lawn: faces up
        ribbon(shore, 2.4, -0.01, K.mat.lawn, inside);   // a snowy shore
        {   // the moon's path on the lake: a soft additive streak from the terrace towards the moon (app.js moonDir azimuth)
            const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d');
            for (let y = 0; y < 256; y++) { const fade = Math.pow(1 - y / 256, 0.6) * Math.min(1, y / 20); for (let x = 0; x < 64; x++) { const d = (x - 31.5) / 32, a = Math.exp(-d * d * 5) * fade * (0.55 + 0.45 * Math.sin(y * 1.7 + x * 0.9) ** 2);
                g.fillStyle = `rgba(255,240,210,${a.toFixed(3)})`; g.fillRect(x, y, 1, 1); } }
            const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
            const m = new THREE.Mesh(new THREE.PlaneGeometry(18, 260).rotateX(-Math.PI / 2).translate(0, 0, -130), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0.55, name: 'moon_path' }));
            m.position.set(0, -0.33, -66); m.rotation.y = Math.atan2(-0.45, 0.79); m.userData.keep = true; m.renderOrder = 2; inside.add(m);
        }
        // forecourt, parterres, fountain, pools, pond, meadow, walks
        const fc = SITE.forecourt; inside.add(flat(rectPoly(fc.x0, fc.z0, fc.x1, fc.z1), 0.01, K.mat.paving));
        inside.add(flat(rectPoly(-9, 33.6, 9, 40), 0.01, K.mat.paving));
        for (const [x0, z0, x1, z1] of SITE.parterres) { inside.add(flat(rectPoly(x0, z0, x1, z1), 0.016, K.mat.lawn));
            for (const [a, b, c, d] of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]]) box(Math.hypot(c - a, d - b) + 0.4, 0.5, 0.4, K.mat.hedge, (a + c) / 2, 0.25, (b + d) / 2, inside, Math.atan2(-(d - b), c - a));
            box(Math.hypot(x1 - x0, z1 - z0), 0.4, 0.3, K.mat.hedge, (x0 + x1) / 2, 0.2, (z0 + z1) / 2, inside, Math.atan2(-(z1 - z0), x1 - x0));
            box(Math.hypot(x1 - x0, z1 - z0), 0.4, 0.3, K.mat.hedge, (x0 + x1) / 2, 0.2, (z0 + z1) / 2, inside, Math.atan2(-(z0 - z1), x1 - x0));
            urn((x0 + x1) / 2, (z0 + z1) / 2, 0, inside); }
        { const f = SITE.fountain, g = new THREE.Group(); g.position.set(f.c[0], 0, f.c[1]); inside.add(g);
            lathe([[0, 0], [f.r + 0.4, 0], [f.r + 0.4, 0.7], [f.r, 0.7], [f.r - 0.1, 0.3], [0, 0.3]], 48, K.mat.stoneSmooth, g);
            const w = new THREE.Mesh(new THREE.CircleGeometry(f.r, 48), K.mat.pool); w.rotation.x = -Math.PI / 2; w.position.y = 0.55; g.add(w);
            lathe([[0, 0.3], [0.5, 0.3], [0.35, 1.5], [1.9, 1.7], [1.9, 1.95], [0.3, 1.9], [0.25, 2.9], [1, 3], [1, 3.2], [0.22, 3.15], [0.18, 4], [0.4, 4.2], [0, 4.5]], 32, K.mat.stoneSmooth, g);
            for (const [r, y] of [[1.75, 1.93], [0.88, 3.18]]) { const d = new THREE.Mesh(new THREE.CircleGeometry(r, 32), K.mat.glowWater); d.rotation.x = -Math.PI / 2; d.position.y = y; g.add(d); } }
        for (const p of SITE.pools) { inside.add(flat(rectPoly(p.x0 - 1.2, p.z0 - 1.2, p.x1 + 1.2, p.z1 + 1.2), 0.012, K.mat.paving));
            box(p.x1 - p.x0 + 0.5, 0.35, p.z1 - p.z0 + 0.5, K.mat.stoneSmooth, (p.x0 + p.x1) / 2, 0.17, (p.z0 + p.z1) / 2, inside); inside.add(flat(rectPoly(p.x0, p.z0, p.x1, p.z1), 0.3, K.mat.pool)); }
        inside.add(flat(PARK.pond.pts, -0.15, K.mat.pool)); ribbon([...PARK.pond.pts, PARK.pond.pts[0], PARK.pond.pts[1]], 1.6, -0.005, K.mat.lawn, inside);
        { const [x, z, r] = PARK.pond.island, d = new THREE.Mesh(new THREE.CircleGeometry(r, 24), K.mat.lawn); d.rotation.x = -Math.PI / 2; d.position.set(x, 0.05, z); inside.add(d); }
        { const m = PARK.meadow, d = new THREE.Mesh(new THREE.CircleGeometry(m.r, 48), cache.get('meadow') || cache.set('meadow', new THREE.MeshStandardMaterial({ color: '#5d7a3a', roughness: 1, name: 'meadow' })).get('meadow')); d.rotation.x = -Math.PI / 2; d.position.set(m.c[0], -0.01, m.c[1]); inside.add(d);
            // winter: the wildflowers are gone; dry grass and seed heads stand out of the snow
            const n = 260, im = new THREE.InstancedMesh(new THREE.ConeGeometry(0.035, 0.6, 3).translate(0, 0.3, 0), new THREE.MeshStandardMaterial({ color: '#a98d5c', emissive: '#2a2216', roughness: 1, name: 'dry_grass' }), n), Q = new THREE.Quaternion(), E = new THREE.Euler();
            for (let i = 0; i < n; i++) { const a = rand(0, TAU), r = Math.sqrt(rand(0, 1)) * m.r * 0.95, h = rand(0.5, 1.4);
                im.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(m.c[0] + Math.cos(a) * r, -0.02, m.c[1] + Math.sin(a) * r), Q.setFromEuler(E.set(rand(-0.25, 0.25), 0, rand(-0.25, 0.25))), new THREE.Vector3(1, h, 1))); }
            im.userData.keep = true; inside.add(im); }
        for (const w of [...PARK.walks, ...PARK.spurs]) ribbon(w.pts, w.w, 0.008, K.mat.gravel, inside);
        // the forecourt lamps, and lamps along the park walks
        const walkLamps = []; for (const w of PARK.walks) for (let i = 1; i < w.pts.length - 1; i += 2) { const [x, z] = w.pts[i], [x2, z2] = w.pts[i + 1], dx = x2 - x, dz = z2 - z, n = Math.hypot(dx, dz); walkLamps.push([x - dz / n * 2.6, z + dx / n * 2.6]); }
        lamps([...SITE.lamps, ...walkLamps], inside);
        // portico: steps, floor, six columns, entablature, pediment, roof
        { const p = SITE.portico, g = shell;
            for (let k = 0; k < 4; k++) box(p.x1 - p.x0 + 2 - k * 0.3, 0.16, 1.6 - k * 0.32, K.mat.stoneSmooth, 0, 0.08 + k * 0.16 - 0.32, p.z1 + 0.6 - k * 0.32, g);
            for (let k = 0; k < p.cols; k++) { const x = p.x0 + 0.6 + k * (p.x1 - p.x0 - 1.2) / (p.cols - 1);
                cyl(0.4, 0.45, p.h - 1.2, 20, K.mat.stoneSmooth, x, (p.h - 1.2) / 2 + 0.3, p.z1 - 0.7, g); box(1.05, 0.3, 1.05, K.mat.stoneSmooth, x, 0.15, p.z1 - 0.7, g);
                cyl(0.62, 0.42, 0.45, 20, K.mat.gold, x, p.h - 0.7, p.z1 - 0.7, g); }
            box(p.x1 - p.x0 + 0.6, 1.1, p.z1 - p.z0 + 0.6, K.mat.stoneSmooth, 0, p.h - 0.0, (p.z0 + p.z1) / 2, g);
            const tri = new THREE.Shape([new THREE.Vector2(-(p.x1 - p.x0) / 2 - 0.4, 0), new THREE.Vector2((p.x1 - p.x0) / 2 + 0.4, 0), new THREE.Vector2(0, 2.6)]);
            const pd = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: p.z1 - p.z0 + 0.6, bevelEnabled: false }), K.mat.stone); pd.position.set(0, p.h + 0.55, p.z0 - 0.3); g.add(pd);
            const tym = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-1.6, 0.4), new THREE.Vector2(1.6, 0.4), new THREE.Vector2(0, 1.6)])), K.mat.gold); tym.position.set(0, p.h + 0.55, p.z1 + 0.31); g.add(tym);
            inside.add(flat(rectPoly(p.x0, p.z0, p.x1, p.z1), p.h - 0.56, K.mat.ceiling, true)); }
        // flower borders along both edges of the forecourt and every park walk (instanced: three draws)
        {   const fl = [[], [], []], put = (x, z) => { const k = (Math.abs(Math.round(x * 7 + z * 13))) % 3; fl[k].push([x + rand(-0.12, 0.12), z + rand(-0.12, 0.12)]); };
            const fc = SITE.forecourt;
            for (let z = fc.z0 + 1; z < fc.z1; z += 0.32) for (const x of [fc.x0 + 0.5, fc.x0 + 0.9, fc.x1 - 0.5, fc.x1 - 0.9]) put(x, z);
            for (const w of [...PARK.walks, ...PARK.spurs]) {
                const c = new THREE.CatmullRomCurve3(w.pts.map(([x, z]) => new THREE.Vector3(x, 0, z))), n = Math.floor(c.getLength() / 0.45);
                for (let i = 0; i <= n; i++) { const p = c.getPoint(i / n), t = c.getTangent(i / n); for (const side of [-1, 1]) for (const d of [0.45, 0.85]) put(p.x - t.z * side * (w.w / 2 + d), p.z + t.x * side * (w.w / 2 + d)); }
            }
            // winter: the rose borders become low evergreen mounds under snow with winterberries showing through (one draw)
            const cl = []; fl.forEach((L, k) => L.forEach(([x, z], i) => { if (i % 2 === 0) cl.push([x, 0.14, z, 0.28 + ((i * 7) % 5) * 0.02, false]); else if (k !== 2) cl.push([x, 0.28, z, 0.07, true]); }));
            winterClumps(cl, inside);
            // a low clipped box hedge behind the forecourt borders
            for (const x of [fc.x0 + 0.1, fc.x1 - 0.1]) box(0.35, 0.45, fc.z1 - fc.z0 - 2, K.mat.hedge, x, 0.22, (fc.z0 + fc.z1) / 2, inside);
            // rose urns on pedestals down the forecourt, between the lamps
            for (const [x, z] of FORECOURT_URNS) { box(0.7, 1.0, 0.7, K.mat.stoneSmooth, x, 0.5, z, inside); urn(x, z, 1.0, inside); }
            // stone benches along the walks, facing the path (seat along local x, back on the far side)
            for (const b of parkBenches()) { const g = new THREE.Group(); g.position.set(b.x, 0, b.z); g.rotation.y = b.yaw; inside.add(g);
                for (const dx of [-0.75, 0.75]) box(0.25, 0.42, 0.5, K.mat.stoneSmooth, dx, 0.21, 0, g);
                box(1.9, 0.08, 0.5, K.mat.walnut, 0, 0.46, 0, g); box(1.9, 0.45, 0.06, K.mat.walnut, 0, 0.75, b.side * 0.24, g); }
        }
        // mountains beyond the lake: layered silhouettes under the night sky
        {   const far = cache.get('mtnFar') || cache.set('mtnFar', new THREE.MeshBasicMaterial({ vertexColors: true, name: 'mountains_far', fog: false })).get('mtnFar');
            const near = cache.get('mtnNear') || cache.set('mtnNear', new THREE.MeshBasicMaterial({ vertexColors: true, name: 'mountains_near', fog: false })).get('mtnNear');
            for (let k = 0; k < 14; k++) { const x = -520 + k * 80 + rand(-25, 25), hgt = rand(70, 150), r = rand(90, 150), m = new THREE.Mesh(snowCapCone(r, hgt, 7, '#1a1f36', '#7f8db0'), far); m.position.set(x, hgt / 2 - 6, rand(-620, -560)); m.rotation.y = rand(0, 3); m.userData.keep = true; inside.add(m); }
            for (let k = 0; k < 10; k++) { const x = -420 + k * 90 + rand(-30, 30), hgt = rand(40, 85), r = rand(70, 120), m = new THREE.Mesh(snowCapCone(r, hgt, 6, '#10142a', '#5f6c90'), near); m.position.set(x, hgt / 2 - 6, rand(-470, -420)); m.rotation.y = rand(0, 3); m.userData.keep = true; inside.add(m); }
        }
        // trees: oaks, blossoms, cypresses, instanced
        const T0 = { oak: [], blossom: [], cypress: [] }; for (const t of trees) T0[t.kind].push(t);
        const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.3, 3, 6).translate(0, 1.5, 0), K.mat.trunk, trees.length);
        trees.forEach((t, i) => trunk.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(t.x, 0, t.z), new THREE.Quaternion(), new THREE.Vector3(1, t.kind === 'cypress' ? 0.5 : 1, 1))));
        trunk.userData.keep = true; inside.add(trunk);
        const oakM = cache.get('oak') || cache.set('oak', new THREE.MeshStandardMaterial({ color: '#3c6a2c', roughness: 0.9, flatShading: true, name: 'oak' })).get('oak');
        const cypM = cache.get('cyp') || cache.set('cyp', new THREE.MeshStandardMaterial({ color: '#1f4022', roughness: 0.9, flatShading: true, name: 'cypress' })).get('cyp');
        for (const [kind, geo, mat] of [['oak', new THREE.IcosahedronGeometry(1, 1), oakM], ['blossom', new THREE.IcosahedronGeometry(1, 1), K.mat.blossom], ['cypress', new THREE.ConeGeometry(1, 1, 8).translate(0, 0.5, 0), cypM]]) {
            const L = T0[kind]; if (!L.length) continue; const lobes = kind === 'cypress' ? 1 : 3, im = new THREE.InstancedMesh(geo, mat, L.length * lobes); let i = 0;
            for (const t of L) for (let k = 0; k < lobes; k++) {
                if (kind === 'cypress') im.setMatrixAt(i++, new THREE.Matrix4().compose(new THREE.Vector3(t.x, 1.2, t.z), new THREE.Quaternion(), new THREE.Vector3(t.r, 9, t.r)));
                else { const a = k * 2.1 + t.x, r = t.r * (k ? 0.72 : 1); im.setMatrixAt(i++, new THREE.Matrix4().compose(new THREE.Vector3(t.x + (k ? Math.cos(a) * t.r * 0.5 : 0), 3.4 + t.r * 0.6 + (k ? 0.6 : 0), t.z + (k ? Math.sin(a) * t.r * 0.5 : 0)), new THREE.Quaternion(), new THREE.Vector3(r, r * 0.85, r))); } }
            im.userData.keep = true; inside.add(im);
        }
        // snow banks on the walk edges and drifts against the walls (merge into the snow-covered lawn's draw)
        pathEdges(inside, K.mat.lawn); wallDrifts(inside, K.mat.lawn);
    }

    // ---------------------------------------------------------- one room
    function buildRoom(id, trees = []) {
        resetRand(+id * 97 + 7);
        const inside = new THREE.Group(), shell = new THREE.Group(); inside.name = 'inside_' + id; shell.name = 'shell_' + id;
        const r = roomById(id);
        if (id === '00') grounds(inside, shell, trees);
        else if (id === '10') terrace(inside);
        else if (id === '11') garden(inside);
        else {
            roomBody(r, inside, shell); walls(id, inside, shell);
            for (const p of PASSAGES.filter(p => p.from === id)) passageBody(p, inside, shell);
            if (id === '02') rotunda(inside);
        }
        // New Year's night in deep winter: snow on everything outside (rooms' interiors stay as they are)
        if (r.open) WINTER.winterize(inside);
        WINTER.winterize(shell);
        return { inside, shell };
    }
    return { buildRoom, batch };
}

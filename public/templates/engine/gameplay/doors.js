// Palace doors: every opening out of a room holds a closed cream-and-gold double door with a name plaque beside it.
// Doors never open by themselves and cannot be walked through (a collider fills the opening). Near one, the prompt reads
// "E — Орох — <room>" (on phones the action button); pressing it shows the travel veil with the room name and a load bar
// and puts you both just inside that room's door (travel.go in app.js). Only the room you are in is drawn, so the door
// is what you see in every doorway. Doors are instanced: 4 draws per room plus one per plaque.
import { PS } from './state.js';

export const ROOM_NAMES_MN = { '00': 'Ордны гадна талбай', '01': 'Их үүдний танхим', '02': 'Их бөмбөгөр танхим', '03': 'Анхны дурсамжууд',
    '04': 'Бидний аялал', '06': 'Хөрөг зургийн студи', '07': 'Их бүжгийн танхим', '08': 'Ресторан', '09': 'Нууц бэлгийн өрөө',
    '10': 'Нуурын дэнж', '11': 'Нууц цэцэрлэг', '12': 'Хувийн кино танхим', '13': 'Оддын ажиглалтын танхим' };

// build_blockout.py cutter(): openings are 4.4 m wide (wider ones are stretched), straight to 3.4 m, a round arch to 5.6 m.
const HW = 2.2, RECT = 3.4;
const MID = 0.3;         // walls are 0.6 m thick inward from the doorway point: the leaves hang mid-wall

// colour baked into the vertices, shaded once by the normal (light from above and in front) and darkened toward the floor,
// so raised panels, mouldings and the fanlight read as carved solids with unlit (cheap) materials
function bake(THREE, g, hex, o = {}) {
    g = g.index ? g.toNonIndexed() : g;
    const n = g.attributes.normal, p = g.attributes.position, c = new THREE.Color(hex), a = new Float32Array(n.count * 3);
    const lo = o.lo ?? 0.55, spec = o.spec ?? 0;
    for (let i = 0; i < n.count; i++) {
        const ny = n.getY(i), nz = Math.abs(n.getZ(i)), nx = Math.abs(n.getX(i));
        let k = lo + (1 - lo) * Math.min(1, Math.max(0, 0.42 + 0.48 * ny + 0.34 * nz - 0.12 * nx));
        if (o.floor !== false) k *= 0.8 + 0.2 * Math.min(1, p.getY(i) / 1.2);
        const h = spec * Math.max(0, ny * 0.7 + nz * 0.5 - 0.55) * 2.2;               // a soft sheen on the up-facing bevels (gold)
        a[i * 3] = Math.min(1, c.r * k + h); a[i * 3 + 1] = Math.min(1, c.g * k + h * 0.9); a[i * 3 + 2] = Math.min(1, c.b * k + h * 0.65);
    }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g;
}
const CREAM = 0xf3e6cb, PANEL = 0xf7ecd6, GOLD = 0xc8963f, GOLD_HI = 0xe3b860;

function roundRect(THREE, w, h, r) {
    const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
    s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
}

// one double door's parts at the origin, facing +Z: two leaves (cream slab, raised panels; gold mouldings, rosettes, lever,
// kick plate) and the fixed fanlight in the arch (warm glass, gold sunburst, transom and keystone)
function doorParts(THREE) {
    const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const LW = HW - 0.01, LH = RECT - 0.02, T = 0.09, PW = LW - 0.5;
    const cream = [bake(THREE, box(LW, LH, T, LW / 2, 0.01 + LH / 2, 0), CREAM)], gold = [];
    const G = (geo, hi) => gold.push(bake(THREE, geo, hi ? GOLD_HI : GOLD, { lo: 0.42, spec: 0.55 }));
    const face = (geo, f) => (f < 0 ? geo.rotateY(Math.PI) : geo);                       // the back face: the same piece turned round
    for (const f of [1, -1]) {
        for (const [ph, py] of [[1.62, 2.35], [0.9, 0.82]]) {
            // raised, pillowed panel
            const pan = new THREE.ExtrudeGeometry(roundRect(THREE, PW, ph, 0.04), { depth: 0.006, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.045, bevelSegments: 2, curveSegments: 3 });
            cream.push(bake(THREE, face(pan.translate(0, 0, 0.02), f).translate(LW / 2, py, f * T / 2), PANEL));
            // gold moulding round it: a bevelled frame
            const fr = roundRect(THREE, PW + 0.2, ph + 0.2, 0.06); fr.holes.push(roundRect(THREE, PW + 0.08, ph + 0.08, 0.04));
            const mould = new THREE.ExtrudeGeometry(fr, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.012, bevelSegments: 2, curveSegments: 3 });
            G(face(mould.translate(0, 0, 0.014), f).translate(LW / 2, py, f * T / 2));
            // a carved rosette at the panel's heart
            const ros = [new THREE.CylinderGeometry(0.075, 0.09, 0.018, 16).rotateX(Math.PI / 2).translate(0, 0, 0.04),
                new THREE.TorusGeometry(0.085, 0.014, 6, 20).translate(0, 0, 0.045), new THREE.SphereGeometry(0.035, 10, 6).scale(1, 1, 0.6).translate(0, 0, 0.05)];
            for (let i = 0; i < 8; i++) ros.push(new THREE.SphereGeometry(0.026, 6, 4).scale(1.5, 0.75, 0.5).translate(0.06, 0, 0.048).rotateZ(i * Math.PI / 4));
            if (ph > 1) ros.forEach(r => G(face(r, f).translate(LW / 2, py, f * T / 2), true));
        }
        // lever handle on an oval rose by the meeting edge, and a gold kick plate
        G(face(new THREE.CylinderGeometry(0.06, 0.06, 0.016, 18).scale(1, 1, 2.6).rotateX(Math.PI / 2).translate(0, 0, 0.012), f).translate(LW - 0.15, 1.12, f * T / 2), true);
        G(face(new THREE.CylinderGeometry(0.017, 0.017, 0.42, 10).translate(0, 0, 0.065), f).translate(LW - 0.15, 1.12, f * T / 2), true);
        for (const y of [-0.21, 0.21]) G(face(new THREE.SphereGeometry(0.026, 10, 6).translate(0, y, 0.065), f).translate(LW - 0.15, 1.12, f * T / 2), true);
        for (const y of [-0.13, 0.13]) G(face(box(0.02, 0.02, 0.05, 0, y, 0.04), f).translate(LW - 0.15, 1.12, f * T / 2));
        G(face(box(LW - 0.12, 0.2, 0.012, 0, 0, 0.006), f).translate(LW / 2, 0.14, f * T / 2));
    }
    G(new THREE.CylinderGeometry(0.018, 0.018, LH - 0.04, 8).translate(LW - 0.004, 0.01 + LH / 2, 0));   // astragal bead on the meeting edge
    // ---- fanlight: glass glowing warm at the hub, gold rim, inner ring, sixteen sunburst bars, transom and keystone
    const glassGeo = new THREE.CircleGeometry(HW - 0.02, 48, 0, Math.PI).translate(0, RECT, 0).toNonIndexed(), gp = glassGeo.attributes.position, gc = new Float32Array(gp.count * 3);
    const hub = new THREE.Color(0xfff6dc), rim = new THREE.Color(0xe7c27e), tc = new THREE.Color();
    for (let i = 0; i < gp.count; i++) { const d = Math.min(1, Math.hypot(gp.getX(i), gp.getY(i) - RECT) / HW); tc.copy(hub).lerp(rim, d * d); gc.set([tc.r, tc.g, tc.b], i * 3); }
    glassGeo.setAttribute('color', new THREE.BufferAttribute(gc, 3)); glassGeo.deleteAttribute('uv');
    const fan = [], F = (geo, hi) => fan.push(bake(THREE, geo, hi ? GOLD_HI : GOLD, { lo: 0.42, spec: 0.55, floor: false }));
    F(box(2 * HW + 0.1, 0.16, 0.18, 0, RECT, 0)); F(box(2 * HW + 0.16, 0.04, 0.2, 0, RECT + 0.1, 0), true); F(box(2 * HW + 0.16, 0.04, 0.2, 0, RECT - 0.1, 0), true);
    F(new THREE.TorusGeometry(HW - 0.05, 0.055, 8, 48, Math.PI).translate(0, RECT, 0), true);
    F(new THREE.TorusGeometry(0.9, 0.03, 6, 32, Math.PI).translate(0, RECT, 0));
    F(new THREE.TorusGeometry(0.34, 0.05, 8, 20, Math.PI).translate(0, RECT, 0), true);
    for (let k = 1; k < 16; k++) F(new THREE.BoxGeometry(HW - 0.42, k % 2 ? 0.022 : 0.034, 0.03).translate(0.34 + (HW - 0.42) / 2, 0, 0).rotateZ(k * Math.PI / 16).translate(0, RECT, 0), !(k % 2));
    F(new THREE.ExtrudeGeometry((() => { const s = new THREE.Shape(); s.moveTo(-0.17, 0); s.lineTo(0.17, 0); s.lineTo(0.12, 0.34); s.lineTo(-0.12, 0.34); s.lineTo(-0.17, 0); return s; })(),
        { depth: 0.12, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 }).translate(0, RECT + HW - 0.2, -0.06), true);   // keystone
    return { cream, gold, glass: [glassGeo], fan };
}

// the room's name over the door: a cream cartouche with scrolled ends and a double gold rim, the name in deep wine serif
function plaque(THREE, text) {
    const W = 1024, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const shape = (inset) => { const x0 = 70 + inset, x1 = W - 70 - inset, y0 = 34 + inset, y1 = H - 34 - inset, r = (y1 - y0) / 2;
        g.beginPath(); g.moveTo(x0 + 40, y0); g.lineTo(x1 - 40, y0); g.bezierCurveTo(x1 + 10, y0, x1 + 30, y0 + r, x1 + 30, y0 + r); g.bezierCurveTo(x1 + 30, y0 + r, x1 + 10, y1, x1 - 40, y1);
        g.lineTo(x0 + 40, y1); g.bezierCurveTo(x0 - 10, y1, x0 - 30, y0 + r, x0 - 30, y0 + r); g.bezierCurveTo(x0 - 30, y0 + r, x0 - 10, y0, x0 + 40, y0); g.closePath(); };
    const gold = g.createLinearGradient(0, 0, 0, H); gold.addColorStop(0, '#f6dc97'); gold.addColorStop(0.45, '#d0a04c'); gold.addColorStop(0.55, '#a9772c'); gold.addColorStop(1, '#e8c470');
    shape(-10); g.fillStyle = gold; g.fill();
    const cr = g.createLinearGradient(0, 40, 0, H - 40); cr.addColorStop(0, '#fffaf0'); cr.addColorStop(1, '#efdcb6');
    shape(8); g.fillStyle = cr; g.fill();
    shape(18); g.strokeStyle = '#c9974a'; g.lineWidth = 3; g.stroke();
    for (const sx of [1, -1]) {   // small scrolls at both ends
        g.save(); g.translate(W / 2 + sx * (W / 2 - 92), H / 2); g.scale(sx, 1); g.strokeStyle = '#b8863b'; g.lineWidth = 5;
        g.beginPath(); g.arc(0, 0, 16, Math.PI * 0.5, Math.PI * 2.2); g.stroke(); g.beginPath(); g.arc(-6, 0, 6, 0, Math.PI * 2); g.fillStyle = '#b8863b'; g.fill(); g.restore();
    }
    g.fillStyle = '#5b1a22'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = 76; do { g.font = `italic 600 ${size}px Georgia, 'Times New Roman', serif`; } while (g.measureText(text).width > W - 300 && --size > 30);
    g.shadowColor = 'rgba(255,255,255,0.8)'; g.shadowOffsetY = 2; g.fillText(text, W / 2, H / 2 + 4);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.575), new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.05, toneMapped: false }));
}

// the backing wall round the leaves: a 10 x 8 m panel with a door-shaped hole, so from a corridor it frames the closed door
// (a solid panel hid the door there and only the bows poked through) and still hides any gap round a wider opening
function wallGeo(THREE) {
    const s = new THREE.Shape(); s.moveTo(-5, -0.5); s.lineTo(5, -0.5); s.lineTo(5, 8); s.lineTo(-5, 8); s.lineTo(-5, -0.5);
    const h = new THREE.Path(); h.moveTo(-HW, 0); h.lineTo(HW, 0); h.lineTo(HW, RECT); h.absarc(0, RECT, HW, 0, Math.PI, false); h.lineTo(-HW, 0);
    s.holes.push(h); return new THREE.ShapeGeometry(s, 24);
}

/**
 * @param {{ THREE:any, merge:(g:any[])=>any, manifest:any, groups:Map<string,any>, world:any,
 *   go:(room:any, o:{label:string, spawn:string})=>Promise<void>, open?:Set<string> }} o
 *   open: open-air rooms (garden, terrace); '00' is always outside. go: travel.go.
 * @returns {{ anchors:any[], activities:any[], update:()=>void, doors:any[] }}
 */
export function createDoors({ THREE, merge, manifest, groups, world, go, near, open = new Set() }) {
    const byId = new Map(manifest.rooms.map(r => [r.id, r])), outside = id => id === '00' || open.has(id);
    const P = doorParts(THREE);
    const geo = { cream: merge(P.cream), gold: merge(P.gold), arch: merge([...P.glass, ...P.fan]), wall: wallGeo(THREE).translate(0, 0, -0.33) };
    const vc = name => new THREE.MeshBasicMaterial({ name, vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
    const mat = { cream: vc('door_cream'), gold: vc('door_gold'), arch: vc('door_arch'), wall: new THREE.MeshBasicMaterial({ name: 'door_wall', color: '#e8dbc4', side: THREE.DoubleSide, toneMapped: false }) };

    // ---- one door per opening of every indoor room, in that room's wall, facing into the room
    const doors = [];
    for (const r of manifest.rooms) {
        if (!r.bounds || outside(r.id)) continue;
        const b = r.bounds, cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
        const seen = [];
        // a curved wall (the rotunda: some doorways sit on none of the box's sides): its gold door mouldings reach 0.6 m out into the corridor
        const round = (r.doorways ?? []).some(d => ![b.min[0], b.max[0]].some(v => Math.abs(d.position[0] - v) < 0.5) && ![b.min[2], b.max[2]].some(v => Math.abs(d.position[2] - v) < 0.5));
        for (const d of [...(r.doorways ?? [])].sort((a, z) => (a.width ?? 4.4) - (z.width ?? 4.4))) {   // narrowest first: the ballroom's 8 m terrace arch frames a 4.4 m marble portal, and the door belongs in the portal (stretched to 8 m it doubled the arch)
            const x = byId.get(d.to); if (!x) continue;
            const [px, py, pz] = d.position;
            const same = seen.find(q => Math.hypot(q[0] - px, q[1] - pz) < 1);
            if (same) { same[2].cw = Math.max(same[2].cw, d.width ?? 2 * HW); continue; }   // the wider opening round it: the collider still fills all of it
            // out of the room: the wall the opening sits on (rectangular rooms), else away from the centre (the round rotunda)
            let ox = px - cx, oz = pz - cz;
            if (Math.abs(px - b.min[0]) < 0.5) [ox, oz] = [-1, 0]; else if (Math.abs(px - b.max[0]) < 0.5) [ox, oz] = [1, 0];
            else if (Math.abs(pz - b.min[2]) < 0.5) [ox, oz] = [0, -1]; else if (Math.abs(pz - b.max[2]) < 0.5) [ox, oz] = [0, 1];
            const n = Math.hypot(ox, oz) || 1; ox /= n; oz /= n;
            doors.push({ from: r.id, to: x.id, name: ROOM_NAMES_MN[x.id] || x.name || x.id, back: ROOM_NAMES_MN[r.id] || r.name || r.id,
                w: d.width ?? 2 * HW, cw: d.width ?? 2 * HW, round, out: [ox, oz], base: [px - ox * MID, py ?? 0, pz - oz * MID] });
            seen.push([px, pz, doors.at(-1)]);
        }
    }

    // ---- draws: per room group, the doors in its walls; a door onto the grounds also shows in the outside group
    const D = new THREE.Matrix4(), L = new THREE.Matrix4(), S = new THREE.Matrix4(), M = new THREE.Matrix4(), FLIP = new THREE.Matrix4().makeRotationY(Math.PI);
    const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), perGroup = new Map(), add = (gid, k) => { if (groups.get(gid)) (perGroup.get(gid) || perGroup.set(gid, []).get(gid)).push(k); };
    for (const k of doors) { add(k.from, k); if (outside(k.to)) add(k.to, k); }
    for (const [gid, list] of perGroup) {
        const im = { cream: 2, gold: 2, arch: 1, wall: 1 };
        for (const key in im) im[key] = new THREE.InstancedMesh(geo[key], mat[key], im[key] * list.length);
        list.forEach((k, i) => {
            D.makeRotationY(Math.atan2(-k.out[0], -k.out[1])).setPosition(...k.base).multiply(S.makeScale(k.w / (2 * HW), 1, 1));   // local +Z: into the room
            im.arch.setMatrixAt(i, D); im.wall.setMatrixAt(i, gid !== k.from ? ZERO : k.round ? M.multiplyMatrices(D, L.makeTranslation(0, 0, -0.4)) : D);   // the backing wall only behind the room side: outside it would stand proud of the facade
            M.multiplyMatrices(D, L.makeTranslation(-HW, 0, 0)); im.cream.setMatrixAt(2 * i, M); im.gold.setMatrixAt(2 * i, M);
            M.multiplyMatrices(D, L.makeTranslation(HW, 0, 0)).multiply(FLIP); im.cream.setMatrixAt(2 * i + 1, M); im.gold.setMatrixAt(2 * i + 1, M);
        });
        for (const m of Object.values(im)) { m.name = 'palace_door'; m.frustumCulled = false; groups.get(gid).add(m); }
    }
    // the name cartouche sits on the gold transom, centred under the fanlight; doors onto the grounds get one outside too
    const ang = k => Math.atan2(-k.out[0], -k.out[1]);
    for (const k of doors) {
        const inP = plaque(THREE, k.name); inP.position.set(k.base[0] - k.out[0] * 0.125, k.base[1] + RECT + 0.02, k.base[2] - k.out[1] * 0.125);
        inP.rotation.y = ang(k); groups.get(k.from)?.add(inP);
        if (outside(k.to) && groups.get(k.to)) {
            const outP = plaque(THREE, k.back); outP.position.set(k.base[0] + k.out[0] * 0.125, k.base[1] + RECT + 0.02, k.base[2] + k.out[1] * 0.125);
            outP.rotation.y = ang(k) + Math.PI; groups.get(k.to).add(outP);
        }
        // a closed door is a wall: fill the opening (two rooms' doors on one corridor are both solid)
        world?.addObb?.(new THREE.Vector3(k.base[0], k.base[1] + 1.7, k.base[2]), new THREE.Vector3(k.cw / 2, 1.7, 0.12), ang(k));
    }

    // ---- going through: press E at the door; the veil shows the room name and a load bar, then you are inside it
    let busy = false;
    async function enter(room, spawn, label, player, done) {
        if (busy) return; busy = true; player.lock('door');
        try { await go(room, { label, spawn }); }
        catch (e) { console.warn('door', room?.id, e); }
        finally { player.unlock('door'); busy = false; done?.(); }
    }
    const anchors = [], activities = [];
    const facing = (k, s) => Math.atan2(s * k.out[0], s * k.out[1]);
    for (const k of doors) {
        // s = -1: the room side (you look out through the door); s = +1: the grounds side of a door onto the grounds
        for (const s of outside(k.to) ? [-1, 1] : [-1]) {
            const target = byId.get(s < 0 ? k.to : k.from), from = s < 0 ? k.from : k.to, label = s < 0 ? k.name : k.back;
            if (!target?.spawns?.length) continue;
            const id = `DOOR_${k.from}_to_${k.to}_${s < 0 ? 'in' : 'out'}`, sx = k.out[0] * s, sz = k.out[1] * s;
            // indoor rooms: their own door_to_ spawn. Through a door onto the grounds: just past the door on the other side,
            // facing away from it (the grounds' door_to_01 spawn stands inside the entrance hall)
            const spawn = !outside(k.to) ? `door_to_${from}` : { id: `${id}_arrive`, position: [k.base[0] - sx * 1.8, k.base[1], k.base[2] - sz * 1.8],
                yaw: (Math.atan2(-sx, -sz) - Math.PI) * 180 / Math.PI };
            const a = { id, type: 'palace_door', to: target.id, radius: 2.6,
                position: { x: k.base[0] + sx * 0.6, y: k.base[1], z: k.base[2] + sz * 0.6 }, target: { x: k.base[0], y: k.base[1] + 1.6, z: k.base[2] },
                approach: { x: k.base[0] + sx * 1.2, z: k.base[2] + sz * 1.2 }, facing: facing(k, -s) };
            anchors.push(a);
            activities.push({ id: `door_${id}`, label: `Орох — ${label}`, types: ['palace_door'], state: PS.INTERACTING, approach: false,
                // only from this side of the wall
                available: (an, c) => an.id === id && !busy && ((c.player.pos.x - k.base[0]) * sx + (c.player.pos.z - k.base[2]) * sz) > 0,
                enter: (an, c) => enter(target, spawn, label, c.player, () => c.finish('done')) });
        }
    }
    // within 7 m of a door on your side of it: get its room ready (checked 4 times a second)
    let tick = 0;
    function update(dt, s) {
        if ((tick += dt) < 0.25 || busy) return; tick = 0;
        const p = s.player.pos;
        for (const a of anchors) if (Math.hypot(a.position.x - p.x, a.position.z - p.z) < 7 && Math.abs(a.position.y - p.y) < 2) near?.(a.to);
    }
    return { anchors, activities, update, doors };
}

// the code palace (plan.js openings, ?code=1): the same double doors and fanlight in every 'door' opening, the leaves standing
// open into the room so the way stays walkable (there is no door travel in the code palace), and the room's name over it.
// k: { base (room-side wall face), out (into the next room), from, to, kind } from app.js codeDoors(); T: wall thickness.
export function codeDoorLeaves({ THREE, merge, doors, groups, world, T }) {
    const P = doorParts(THREE), geo = { cream: merge(P.cream), gold: merge(P.gold), arch: merge([...P.glass, ...P.fan]) };
    const vc = name => new THREE.MeshBasicMaterial({ name, vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
    const mat = { cream: vc('door_cream'), gold: vc('door_gold'), arch: vc('door_arch') }, by = new Map();
    for (const k of doors) if (k.kind === 'door' && groups.get(k.from)) (by.get(k.from) || by.set(k.from, []).get(k.from)).push(k);
    const D = new THREE.Matrix4(), M = new THREE.Matrix4(), L = new THREE.Matrix4(), R = new THREE.Matrix4(), FLIP = new THREE.Matrix4().makeRotationY(Math.PI);
    const TH = 1.45, LW = HW - 0.01, v = new THREE.Vector3();   // leaves swung 83° into the room
    for (const [gid, ks] of by) {
        const im = { cream: new THREE.InstancedMesh(geo.cream, mat.cream, 2 * ks.length), gold: new THREE.InstancedMesh(geo.gold, mat.gold, 2 * ks.length), arch: new THREE.InstancedMesh(geo.arch, mat.arch, ks.length) };
        ks.forEach((k, i) => {
            const yaw = Math.atan2(-k.out[0], -k.out[1]);   // local +Z: into the room
            D.makeRotationY(yaw).setPosition(k.base[0], k.base[1], k.base[2]);
            im.arch.setMatrixAt(i, M.multiplyMatrices(D, L.makeTranslation(0, 0, -T / 2)));
            for (const s of [-1, 1]) {
                M.multiplyMatrices(D, L.makeTranslation(s * (HW - 0.05), 0, 0.06)).multiply(R.makeRotationY(s * TH));
                if (s > 0) M.multiply(FLIP);
                const j = 2 * i + (s > 0 ? 1 : 0); im.cream.setMatrixAt(j, M); im.gold.setMatrixAt(j, M);
                // a thin collider along the open leaf
                v.set(s * (HW - 0.05 - Math.cos(TH) * LW / 2), 1.7, 0.06 + Math.sin(TH) * LW / 2).applyMatrix4(D);
                world?.addObb?.(v.clone(), new THREE.Vector3(LW / 2, 1.7, 0.07), yaw + s * TH);
            }
            const pl = plaque(THREE, ROOM_NAMES_MN[k.to] || k.to); pl.position.set(0, RECT + 0.02, -T / 2 + 0.125).applyMatrix4(D); pl.rotation.y = yaw; groups.get(gid).add(pl);
        });
        for (const m of Object.values(im)) { m.name = 'palace_door'; m.computeBoundingSphere(); groups.get(gid).add(m); }
    }
}

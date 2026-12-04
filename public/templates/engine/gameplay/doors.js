// Rotunda doors: a cream-and-gold palace double door in every rotunda archway. Near one, the prompt reads
// "E — Орох — <room>" (on phones the action button carries it). Pressing it, or walking into the closed door, swings
// the leaves open, fades to the travel veil with the room name and a load bar, and puts you both just inside that
// room's door (travel.go in app.js). All doors together are 4 instanced draws, and they never collide: the archway
// stays walkable, coming back from a wing the leaves simply open in front of you.
import { PS } from './state.js';

export const ROOM_NAMES_MN = { '00': 'Ордны гадна талбай', '01': 'Их үүдний танхим', '02': 'Их бөмбөгөр танхим', '03': 'Анхны дурсамжууд',
    '04': 'Бидний аялал', '06': 'Хөрөг зургийн студи', '07': 'Их бүжгийн танхим', '08': 'Ресторан', '09': 'Нууц бэлгийн өрөө',
    '10': 'Нуурын дэнж', '11': 'Нууц цэцэрлэг', '12': 'Хувийн кино танхим', '13': 'Оддын ажиглалтын танхим' };

// build_blockout.py cutter(): every rotunda opening is 4.4 m wide, straight to 3.4 m, a round arch to 5.6 m.
// shortcut: one size for all leaves (instancing); if an opening ever changes size, scale its instance matrix by width / 4.4
const HW = 2.2, RECT = 3.4;
const MID = -0.3;        // walls are 0.6 m thick inside the doorway point (solidify offset -1): leaves hang mid-wall
const SWING = 1.5;       // radians; the leaves open into the corridor, away from whoever opens them
const TURN = 0.45;       // seconds for a full swing
const ease = t => t * t * (3 - 2 * t);

/**
 * @param {{ THREE:any, merge:(g:any[])=>any, manifest:any, group:any,
 *   go:(room:any, o:{label:string, spawn:string})=>Promise<void>, hub?:string }} o
 *   group: the rotunda's room group, so room culling hides the doors with it. go: travel.go.
 * @returns {{ anchors:any[], activities:any[], update:(dt:number, s:any)=>void, doors:any[] }}
 */
export function createDoors({ THREE, merge, manifest, group, go, hub = '02' }) {
    const room = manifest.rooms.find(r => r.id === hub);
    const c = room?.bounds ? [(room.bounds.min[0] + room.bounds.max[0]) / 2, (room.bounds.min[2] + room.bounds.max[2]) / 2] : [0, 0];
    const doors = (room?.doorways ?? []).filter(d => manifest.rooms.some(r => r.id === d.to && r.spawns?.length)).map(d => {
        let ox = d.position[0] - c[0], oz = d.position[2] - c[1]; const L = Math.hypot(ox, oz) || 1; ox /= L; oz /= L;
        return { to: d.to, name: ROOM_NAMES_MN[d.to] || manifest.rooms.find(r => r.id === d.to).name, out: [ox, oz],
            base: [d.position[0] + ox * MID, d.position[1] ?? 0, d.position[2] + oz * MID], open: 0, want: 0, prev: null };
    });
    const n = doors.length;
    if (!n) return { anchors: [], activities: [], update() {}, doors };

    // ---- one leaf, hinge at x = 0 reaching +x. Both faces alike, so the right leaf is the same mesh turned half a turn.
    const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const LW = HW - 0.01, LH = RECT - 0.02, T = 0.09, PW = LW - 0.56;
    const cream = [box(LW, LH, T, LW / 2, 0.01 + LH / 2, 0)], gold = [];
    for (const f of [1, -1]) {
        for (const [ph, py] of [[1.75, 2.3], [0.95, 0.8]]) {                 // a tall upper panel and a low one, raised, gold-framed
            const zf = f * (T / 2 + 0.02);
            cream.push(box(PW, ph, 0.024, LW / 2, py, f * (T / 2 + 0.012)));
            gold.push(box(PW + 0.1, 0.05, 0.04, LW / 2, py + ph / 2 + 0.025, zf), box(PW + 0.1, 0.05, 0.04, LW / 2, py - ph / 2 - 0.025, zf),
                box(0.05, ph, 0.04, LW / 2 - PW / 2 - 0.025, py, zf), box(0.05, ph, 0.04, LW / 2 + PW / 2 + 0.025, py, zf));
        }
        gold.push(box(0.05, 0.5, 0.06, LW - 0.16, 1.15, f * (T / 2 + 0.05)),   // pull handle by the meeting edge
            box(0.12, 0.2, 0.02, LW - 0.16, 1.15, f * (T / 2 + 0.01)));      // and its back-plate
    }
    // ---- the fixed fanlight in the arch: gold transom bar, rim, hub and seven sunburst bars over warm glass
    const fan = [box(2 * HW, 0.12, 0.16, 0, RECT, 0),
        new THREE.TorusGeometry(HW - 0.04, 0.05, 6, 40, Math.PI).translate(0, RECT, 0),
        new THREE.TorusGeometry(0.32, 0.04, 6, 16, Math.PI).translate(0, RECT, 0)];
    for (let k = 1; k < 8; k++) fan.push(new THREE.BoxGeometry(HW - 0.4, 0.035, 0.035).translate(0.32 + (HW - 0.4) / 2, 0, 0).rotateZ(k * Math.PI / 8).translate(0, RECT, 0));
    const glass = [new THREE.CircleGeometry(HW - 0.02, 40, 0, Math.PI).translate(0, RECT, 0)];

    // part-metal gold with a warm glow: reads as gold under the sky reflection and in dim rooms alike
    const mCream = new THREE.MeshStandardMaterial({ name: 'door_cream', color: '#efe3cc', roughness: 0.55, emissive: '#3a3024' });
    const mGold = new THREE.MeshStandardMaterial({ name: 'door_gold', color: '#d9b26b', roughness: 0.3, metalness: 0.35, emissive: '#5c4219', emissiveIntensity: 0.6 });
    const mGlass = new THREE.MeshBasicMaterial({ name: 'door_fanlight', color: '#ffd9a0', transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
    const mk = (parts, mat, count, name) => {
        const g = merge(parts); parts.forEach(p => p.dispose());
        const m = new THREE.InstancedMesh(g, mat, count); m.name = name; m.frustumCulled = false; group.add(m); return m;   // the room cull hides them
    };
    const leafC = mk(cream, mCream, 2 * n, 'door_leaf'), leafG = mk(gold, mGold, 2 * n, 'door_leaf_gold'),
        fanG = mk(fan, mGold, n, 'door_fan_gold'), fanL = mk(glass, mGlass, n, 'door_fan_glass');

    const D = new THREE.Matrix4(), H = new THREE.Matrix4(), R = new THREE.Matrix4(), M = new THREE.Matrix4(), FLIP = new THREE.Matrix4().makeRotationY(Math.PI);
    function place(i) {
        const k = doors[i], a = SWING * ease(k.open);
        D.makeRotationY(Math.atan2(k.out[0], k.out[1])).setPosition(k.base[0], k.base[1], k.base[2]);   // local +Z = out of the rotunda
        M.multiplyMatrices(D, H.makeTranslation(-HW, 0, 0)).multiply(R.makeRotationY(-a));
        leafC.setMatrixAt(2 * i, M); leafG.setMatrixAt(2 * i, M);
        M.multiplyMatrices(D, H.makeTranslation(HW, 0, 0)).multiply(R.makeRotationY(a)).multiply(FLIP);
        leafC.setMatrixAt(2 * i + 1, M); leafG.setMatrixAt(2 * i + 1, M);
        fanG.setMatrixAt(i, D); fanL.setMatrixAt(i, D);
        for (const m of [leafC, leafG, fanG, fanL]) m.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < n; i++) place(i);

    // ---- going through: swing open, then travel.go (veil, load + warm the room, arrive at its door), always unlock
    let busy = null;
    async function enter(k, player, done) {
        if (busy) return; busy = k; k.want = 1; player.lock('door');
        try {
            await new Promise(r => setTimeout(r, TURN * 1000));
            await go(manifest.rooms.find(r => r.id === k.to), { label: k.name, spawn: `door_to_${hub}` });
        } catch (e) { console.warn('door', k.to, e); }
        finally { player.unlock('door'); busy = null; k.want = 0; done?.(); }
    }
    // own anchor type: the manifest's doorway anchors are already type 'door'
    const anchors = doors.map(k => ({ id: `DOOR_${hub}_to_${k.to}`, type: 'palace_door', to: k.to,
        position: { x: k.base[0], y: k.base[1], z: k.base[2] }, target: { x: k.base[0], y: k.base[1] + 1.6, z: k.base[2] },
        approach: { x: k.base[0] - k.out[0] * 1.1, z: k.base[2] - k.out[1] * 1.1 }, facing: Math.atan2(k.out[0], k.out[1]), radius: 3 }));
    const activities = doors.map((k, i) => ({ id: `door_${k.to}`, label: `Орох — ${k.name}`, types: ['palace_door'], state: PS.INTERACTING,
        available: a => a.id === anchors[i].id && !busy,
        enter: (a, c) => enter(k, c.player, () => c.finish('done')) }));

    function update(dt, s) {
        const p = s.player.pos, free = !busy && !s.runner.active && !s.player.locked && !s.player.auto;
        for (let i = 0; i < n; i++) {
            const k = doors[i], rx = p.x - k.base[0], rz = p.z - k.base[2];
            const f = rx * k.out[0] + rz * k.out[1];                              // < 0: rotunda side of the leaves
            const inFrame = Math.abs(rx * k.out[1] - rz * k.out[0]) < HW - 0.3 && Math.abs(p.y - k.base[1]) < 1.5;
            if (busy !== k) k.want = inFrame && f > -0.1 && f < 4 ? 1 : 0;       // from the corridor side they open as you come back
            // walking into the closed door from the rotunda = pressing E (f < 1.5: a teleport is never a crossing)
            if (free && inFrame && k.prev != null && k.prev <= -0.6 && f > -0.6 && f < 1.5) enter(k, s.player);
            k.prev = f;
            const o = Math.min(1, Math.max(0, k.open + Math.sign(k.want - k.open) * dt / TURN));
            if (o !== k.open) { k.open = o; place(i); }
        }
    }
    return { anchors, activities, update, doors };
}

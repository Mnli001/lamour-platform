// The couple's own table in the middle of the restaurant. The palace scene only has the shared tables; the classic
// 3d.html had this one (buildRestaurant: own rug, candelabra, roses, reserved card). Primitives plus canvas textures:
// ~12 draws, no lights, no shadows, nothing to download.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const COUPLE_TABLE = Object.freeze({ room: '08', x: -36, z: 30, top: 0.755, seat: 0.95 });   // three coords: the old SPAWN_08 spot; seats spaced like the S6_08_Table2 pairs

export function buildCoupleTable(THREE, { names = '', x = COUPLE_TABLE.x, z = COUPLE_TABLE.z } = {}) {
    const { top: T } = COUPLE_TABLE, C = T + 0.002;
    const g = new THREE.Group(); g.name = 'COUPLE_TABLE_08'; g.position.set(x, 0, z);
    const V2 = pts => pts.map(([r, y]) => new THREE.Vector2(r, y));
    const M4 = (px, py, pz, rx = 0, ry = 0, rz = 0, s = [1, 1, 1]) => new THREE.Matrix4().compose(new THREE.Vector3(px, py, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(...s));
    const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });
    const add = (geo, mat, py = 0) => { const m = new THREE.Mesh(geo, mat); m.position.y = py; g.add(m); return m; };
    const merged = (parts, mat) => add(mergeGeometries(parts.map(([geo, m]) => geo.applyMatrix4(m))), mat);
    const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const radial = stops => canvasTex(128, 128, (k, w) => { const gr = k.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); stops.forEach(([t, c]) => gr.addColorStop(t, c)); k.fillStyle = gr; k.fillRect(0, 0, w, w); });
    const gold = std('#c9973f', { metalness: 0.3, roughness: 0.35, emissive: '#2a1704' });

    // floor-length cloth with soft folds below the edge
    const cloth = new THREE.LatheGeometry(V2([[0.665, 0], [0.64, 0.08], [0.61, 0.4], [0.6, T - 0.05], [0.585, T - 0.01], [0.56, T], [0, T]]), 72), p = cloth.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > T - 0.06) continue; const k = 1 + 0.018 * Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 22) * (1 - y / T); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
    cloth.computeVertexNormals();
    add(cloth, std('#f3ece0', { roughness: 0.92 }));
    add(new THREE.TorusGeometry(0.6, 0.006, 6, 96), gold, T - 0.05).rotation.x = Math.PI / 2;

    // gold: three-flame candelabra and two chargers (the dinner's plates land on them: restaurant-view LAYOUT.plate 0.30)
    const cups = [-0.12, 0, 0.12].map(dz => ({ dz, y: C + 0.226 + (dz ? 0 : 0.04) }));
    merged([
        [new THREE.LatheGeometry(V2([[0.08, 0], [0.075, 0.012], [0.03, 0.03], [0.016, 0.06], [0.012, 0.2], [0.022, 0.215], [0.012, 0.23], [0, 0.235]]), 24), M4(0, C, 0)],
        [new THREE.CylinderGeometry(0.006, 0.006, 0.26, 8), M4(0, C + 0.215, 0, Math.PI / 2)],
        [new THREE.CylinderGeometry(0.006, 0.006, 0.04, 8), M4(0, C + 0.235, 0)],
        ...cups.map(c => [new THREE.CylinderGeometry(0.022, 0.012, 0.022, 14), M4(0, c.y, c.dz)]),
        ...[-1, 1].map(s => [new THREE.CylinderGeometry(0.15, 0.15, 0.004, 40), M4(s * 0.3, T + 0.005, 0)]),
    ], gold);
    merged(cups.map(c => [new THREE.CylinderGeometry(0.011, 0.011, 0.13, 12), M4(0, c.y + 0.076, c.dz)]), std('#f7efe0', { roughness: 0.55, emissive: '#3b2412' }));
    merged(cups.map(c => [new THREE.SphereGeometry(0.009, 10, 8), M4(0, c.y + 0.153, c.dz, 0, 0, 0, [1, 2.4, 1])]),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.72, 0.38).multiplyScalar(4) }));   // above 1: AgX turns it the white-gold of a flame
    const halo = new THREE.SpriteMaterial({ map: radial([[0, 'rgba(255,214,150,1)'], [0.25, 'rgba(255,170,90,0.45)'], [1, 'rgba(255,140,60,0)']]), blending: THREE.AdditiveBlending, depthWrite: false });
    for (const c of cups) { const s = new THREE.Sprite(halo); s.position.set(0, c.y + 0.153, c.dz); s.scale.setScalar(0.2); g.add(s); }

    // a wreath of roses round the candelabra foot
    const ids = [...Array(10).keys()], ang = i => i * 0.6283;
    const rose = i => [new THREE.IcosahedronGeometry(0.024, 1), M4(Math.cos(ang(i)) * (0.1 + (i % 2) * 0.012), C + 0.022, Math.sin(ang(i)) * (0.1 + (i % 2) * 0.012), 0, i, 0, [1, 0.72, 1])];
    merged(ids.filter(i => i % 3).map(rose), std('#9e1230', { roughness: 0.55 }));
    merged(ids.filter(i => !(i % 3)).map(rose), std('#e7a6b2', { roughness: 0.55 }));
    merged(ids.map(i => [new THREE.SphereGeometry(0.02, 8, 6), M4(Math.cos(ang(i) + 0.3) * 0.118, C + 0.006, Math.sin(ang(i) + 0.3) * 0.118, 0, -(ang(i) + 0.3), 0, [0.9, 0.3, 1.8])]), std('#21401c', { roughness: 0.7 }));

    // its own round rug, a warm pool of light on rug and cloth (baked look, no runtime light), scattered petals
    const rug = canvasTex(512, 512, (k, N) => { const m = N / 2, ring = (r, w, c) => { k.strokeStyle = c; k.lineWidth = w; k.beginPath(); k.arc(m, m, r, 0, 7); k.stroke(); };
        k.fillStyle = '#4a0c18'; k.beginPath(); k.arc(m, m, m - 2, 0, 7); k.fill(); ring(m - 14, 10, '#b88a3e'); ring(m - 30, 3, '#d8b26a'); ring(m * 0.42, 4, '#b88a3e');
        k.fillStyle = '#8a1a2c'; for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; k.beginPath(); k.ellipse(m + Math.cos(a) * m * 0.66, m + Math.sin(a) * m * 0.66, 18, 7, a, 0, 7); k.fill(); } });
    rug.anisotropy = 4;
    add(new THREE.CircleGeometry(1.9, 64), std('#ffffff', { map: rug, roughness: 0.95 }), 0.017)   // the room's runner rug lies at 0.012: same height flickered.rotation.x = -Math.PI / 2;
    const pool = new THREE.MeshBasicMaterial({ map: radial([[0, 'rgba(255,190,120,0.55)'], [0.55, 'rgba(255,170,100,0.18)'], [1, 'rgba(255,160,90,0)']]),
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 });
    add(new THREE.PlaneGeometry(3.6, 3.6), pool, 0.021).rotation.x = -Math.PI / 2;
    add(new THREE.CircleGeometry(0.56, 48), pool, T + 0.001).rotation.x = -Math.PI / 2;
    const petals = new THREE.InstancedMesh(new THREE.SphereGeometry(0.018, 6, 4), std('#a3142f', { roughness: 0.7 }), 28);
    for (let i = 0; i < 28; i++) { const a = i * 2.39996, r = 1.3 + ((i * 0.618) % 1) * 0.5; petals.setMatrixAt(i, M4(Math.cos(a) * r, 0.021, Math.sin(a) * r, 0, a, 0, [1.4, 0.25, 0.9])); }
    g.add(petals);

    if (names) {   // the reserved card faces the restaurant door
        const card = canvasTex(256, 128, (k, w, h) => { k.fillStyle = '#fbf6ee'; k.fillRect(0, 0, w, h); k.strokeStyle = '#b58a3c'; k.lineWidth = 4; k.strokeRect(6, 6, w - 12, h - 12);
            k.textAlign = 'center'; k.fillStyle = '#6b1524'; k.font = 'italic 600 30px Georgia, serif'; k.fillText('Захиалгатай', w / 2, 52);
            k.fillStyle = '#3a1a20'; k.font = '600 22px Georgia, serif'; k.fillText(names, w / 2, 92, w - 30); });
        const tent = add(new THREE.PlaneGeometry(0.13, 0.065), std('#ffffff', { map: card, roughness: 0.6, side: THREE.DoubleSide }), T + 0.035);
        tent.position.z = -0.33; tent.rotation.y = Math.PI / 2;
    }
    return g;
}

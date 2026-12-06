// Soft glow around candle flames, bulbs and lamp shades without a bloom pass: one additive Points draw per room.
// Lights are found by material name; merged meshes are split into lights by clustering their vertices on a 0.4 m grid.
const GLOW = [
    [/flame|S6_warm_glow/i, 0.55, 0xffc27a],
    [/Chandelier_02_bulb|lamps_classic_chandelier|^bulb$/i, 0.45, 0xffd6a0],
    [/lamp_shade/i, 1.1, 0xffdeb3],
    [/street_lamp_02_bulb/i, 2.2, 0xffd08a],
    [/fairy_bulb/, 0.17, 0xffd9a0],                       // festive.js fairy lights
];

function haloTexture(THREE) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function centres(THREE, o) {   // world-space light positions of one mesh
    const out = [], v = new THREE.Vector3(), m = new THREE.Matrix4();
    const pos = o.geometry.attributes.position, cells = new Map();
    for (let i = 0; i < pos.count; i += Math.max(1, pos.count >> 12)) {   // shortcut: samples at most ~4k vertices, enough to find each lamp
        v.fromBufferAttribute(pos, i);
        const k = `${Math.round(v.x / 0.4)},${Math.round(v.y / 0.4)},${Math.round(v.z / 0.4)}`;
        const c = cells.get(k) || cells.set(k, [0, 0, 0, 0]).get(k); c[0] += v.x; c[1] += v.y; c[2] += v.z; c[3]++;
    }
    const local = [...cells.values()].map(c => new THREE.Vector3(c[0] / c[3], c[1] / c[3], c[2] / c[3]));
    const n = o.isInstancedMesh ? o.count : 1;
    for (let i = 0; i < n; i++) {
        if (o.isInstancedMesh) o.getMatrixAt(i, m); else m.identity();
        m.premultiply(o.matrixWorld);
        for (const p of local) out.push(p.clone().applyMatrix4(m));
    }
    return out;
}

export function buildHalos(THREE, group) {
    group.updateMatrixWorld(true);
    const old = group.getObjectByName('__halos'); if (old) { group.remove(old); old.geometry.dispose(); }
    const pos = [], col = [], size = [], c = new THREE.Color();
    group.traverse(o => {
        if (!o.isMesh || o.name === '__halos') return;
        const names = [].concat(o.material).map(m => m.name).join(' ');
        const hit = GLOW.find(([re]) => re.test(names)); if (!hit) return;
        c.setHex(hit[2]);
        for (const p of centres(THREE, o)) { pos.push(p.x, p.y, p.z); col.push(c.r, c.g, c.b); size.push(hit[1]); }
    });
    if (!pos.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('size', new THREE.Float32BufferAttribute(size, 1));
    const mat = new THREE.ShaderMaterial({
        uniforms: { map: { value: haloTexture(THREE) }, scale: { value: 600 } },
        vertexShader: `attribute float size; attribute vec3 color; varying vec3 vC; uniform float scale;
            void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = min(96.0, size * scale / -mv.z); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform sampler2D map; varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0) * texture2D(map, gl_PointCoord).a * 0.45; }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    const pts = new THREE.Points(geo, mat); pts.name = '__halos'; pts.frustumCulled = false; pts.renderOrder = 10;
    group.add(pts);
    return pts;
}

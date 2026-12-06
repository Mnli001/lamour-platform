// New Year's night in deep winter for the code palace's outside: every outdoor material gets a snowy twin (snow lies on
// whatever faces up: lawns, roofs, cornices, hedge tops, lamp caps, benches, the foot of each dome), the lake and pools
// freeze, and a little geometry is added in the existing draws (drifts against the walls, ragged snow edges on the walks).
// All procedural: no textures, no extra lights. Snow is visual only; on walkable paths it stays under 3 cm.
import * as THREE from 'three';
import { wallSegments, PARK, SITE, distToWalk } from './plan.js';

const NOISE = `varying vec3 vSnowP; varying vec3 vSnowN;
float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y); }
float wFbm(vec2 p) { return 0.55 * wNoise(p) + 0.3 * wNoise(p * 2.3 + 7.1) + 0.15 * wNoise(p * 5.1 + 3.7); }
`;
// how much snow a fragment carries, per kind of surface (up: world normal y, n: small-scale noise, P: world position)
const MODE = {
    ground: `snowK = smoothstep(0.2, 0.6, up);`,
    cap: `diffuseColor.rgb = mix(diffuseColor.rgb, SNOW, 0.12 * n);   // hoar frost on the sides
        snowK = smoothstep(0.45, 0.8, up + (n - 0.5) * 0.45);`,
    tree: `diffuseColor.rgb = mix(diffuseColor.rgb, SNOW, 0.1 * n);
        snowK = smoothstep(0.15, 0.55, up + (n - 0.5) * 0.7);`,
    swept: `snowK = 0.9 * smoothstep(0.62, 0.8, wFbm(P.xz * 0.55)) + 0.2 * smoothstep(0.55, 0.95, wNoise(P.xz * 5.0)); snowK *= step(0.5, up);`,
    rim: `snowK = (1.0 - smoothstep(0.1, 0.2, up + (wNoise(vec2(atan(P.z, P.x) * 9.0, 0.0)) - 0.5) * 0.12)) * smoothstep(-0.05, 0.02, up);`,   // a ragged band round the foot of the dome
    ice: `float cr = abs(wNoise(P.xz * 0.32) - 0.5) * abs(wNoise(P.xz * 0.11 + 4.0) - 0.5);
        diffuseColor.rgb += vec3(0.32, 0.4, 0.5) * (1.0 - smoothstep(0.0, 0.0015, cr)) * 0.35;   // pale cracks in the ice
        diffuseColor.rgb *= 0.85 + 0.3 * wFbm(P.xz * 0.05);
        snowK = smoothstep(0.55, 0.72, wFbm(P.xz * 0.07 + vec2(0.0, P.x * 0.02)));
        if (P.z < -60.0) snowK = max(snowK, smoothstep(-76.0, -65.5, P.z + (n - 0.5) * 3.0));   // snow blown onto the ice along the shore
        snowK *= 0.92;`,
};

export function makeWinter() {
    const twins = new Map();
    // material name -> [mode, base colour override]
    const KIND = {
        lawn: ['ground'], meadow: ['ground'], gravel: ['swept'], paving: ['swept'],
        hedge: ['cap'], stone_facade: ['cap'], stone_trim: ['cap'], walnut: ['cap'], iron: ['cap'], trunk: ['cap'],
        oak: ['tree', '#1f3a26'], cypress: ['tree', '#173322'], blossom: ['tree', '#8d9cb4'],   // summer canopies become dark spruce green and hoar-frosted silver
        winter_border: ['cap'], dome_blue: ['rim'], water: ['ice'], pool_water: ['ice'],
    };
    function twin(m) {
        if (!m || twins.has(m)) return twins.get(m) || m;
        const k = KIND[m.name]; if (!k) { twins.set(m, m); return m; }
        const [mode, base] = k;
        let c;
        if (mode === 'ice') c = new THREE.MeshStandardMaterial({ color: '#22384f', roughness: 0.55, metalness: 0, envMapIntensity: 0.04 });   // matte-ish: the sunset scene map and the warm ballroom lamps turned glossy ice pink at grazing angles; the moon path is its reflection
        else { c = m.clone(); c.envMapIntensity = Math.min(m.envMapIntensity ?? 1, 0.3); c.metalness = Math.min(c.metalness, 0.4); }   // app.js re-skins metalness > 0.5 outdoors and would drop the snow
        if (base) c.color.set(base);
        c.name = m.name + '_snow';
        c.onBeforeCompile = sh => {
            sh.vertexShader = 'varying vec3 vSnowP; varying vec3 vSnowN;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
                vec4 snowWP = vec4(transformed, 1.0); vec3 snowWN = objectNormal;
                #ifdef USE_INSTANCING
                    snowWP = instanceMatrix * snowWP; mat3 snowIM = mat3(instanceMatrix);
                    snowWN /= vec3(dot(snowIM[0], snowIM[0]), dot(snowIM[1], snowIM[1]), dot(snowIM[2], snowIM[2])); snowWN = snowIM * snowWN;
                #endif
                vSnowP = (modelMatrix * snowWP).xyz; vSnowN = normalize(mat3(modelMatrix) * snowWN);`);
            sh.fragmentShader = NOISE + sh.fragmentShader
                .replace('#include <color_fragment>', `#include <color_fragment>
                    const vec3 SNOW = vec3(0.84, 0.89, 0.97);
                    vec3 P = vSnowP; float up = normalize(vSnowN).y, n = wFbm(P.xz * 1.7 + P.y * 0.9), snowK = 0.0;
                    ${MODE[mode]}
                    #ifdef USE_INSTANCING_COLOR
                        snowK *= 1.0 - 0.85 * step(vColor.g * 2.2 + 0.04, vColor.r);   // red berries stay red
                    #endif
                    float dune = wFbm(P.xz * 0.13);
                    diffuseColor.rgb = mix(diffuseColor.rgb, SNOW * (0.88 + 0.14 * dune), snowK);`)
                .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
                    roughnessFactor = mix(roughnessFactor, 0.78, snowK); metalnessFactor *= 1.0 - snowK;`)
                .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
                    float glint = step(0.9965, wHash(floor(P.xz * 34.0) + floor(P.y * 34.0))) * smoothstep(0.6, 0.9, up);
                    ${mode === 'cap' || mode === 'tree' ? 'totalEmissiveRadiance += diffuseColor.rgb * 0.22 * (1.0 - snowK);   // leaves and stone sides never go black' : ''}
                    totalEmissiveRadiance += vec3(0.12, 0.14, 0.21) * snowK * (0.85 + 0.25 * dune) + vec3(0.75, 0.85, 1.0) * glint * snowK;   // moonlit snow never goes black, and it glitters
                    ${mode === 'ice' ? 'totalEmissiveRadiance += vec3(0.012, 0.02, 0.035) * (1.0 - snowK);' : ''}`);
        };
        c.customProgramCacheKey = () => 'winter_' + mode;
        twins.set(m, c); return c;
    }
    // swap every outdoor surface to its snowy twin (before batching: the twins merge exactly like the originals)
    function winterize(group) {
        group.traverse(o => { if (!o.isMesh) return; o.material = Array.isArray(o.material) ? o.material.map(twin) : twin(o.material); });
    }
    return { winterize };
}

// a strip of geometry along a polyline: cross-section offsets d (metres, + = left) and heights y, both may vary per sample
function strip(curvePts, step, section, closed = false) {
    const curve = new THREE.CatmullRomCurve3(curvePts.map(([x, z]) => new THREE.Vector3(x, 0, z)), closed), N = Math.max(4, Math.floor(curve.getLength() / step));
    const pos = [], idx = [], K = section(0, 0).length;
    for (let i = 0; i <= N; i++) {
        const p = curve.getPoint(i / N), t = curve.getTangent(i / N), nx = -t.z, nz = t.x;
        section(i, p).forEach(([d, y]) => pos.push(p.x + nx * d, y, p.z + nz * d));
        if (i) for (let k = 0; k < K - 1; k++) { const a = (i - 1) * K + k, b = i * K + k; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    if (g.attributes.normal.getY(1) < 0) { idx.reverse(); g.setIndex(idx); g.computeVertexNormals(); }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
    return g;
}
const hash = (a, b = 0) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
const smooth = (i, f) => { const a = Math.floor(i * f), t = i * f - a, u = t * t * (3 - 2 * t); return hash(a) * (1 - u) + hash(a + 1) * u; };

// ragged snow banks on both edges of every walk and down the forecourt borders: under 3 cm on the stone, a soft rise on the lawn
export function pathEdges(parent, mat) {
    const lines = [...PARK.walks, ...PARK.spurs].map(w => [w.pts, w.w / 2]);
    const fc = SITE.forecourt; for (const x of [fc.x0 + 1.25, fc.x1 - 1.25]) lines.push([[[x, fc.z0 + 0.5], [x, (fc.z0 + fc.z1) / 2], [x, fc.z1 - 0.5]], 0]);
    for (const [pts, half] of lines) for (const side of [-1, 1]) {
        const g = strip(pts, 0.7, (i) => {
            const bite = 0.12 + 0.35 * smooth(i, 0.45) + 0.1 * hash(i, side);   // how far the snow reaches onto the stone
            return [[side * (half - bite), 0.011], [side * (half + 0.05), 0.026], [side * (half + 0.45), 0.05 + 0.04 * smooth(i, 0.3)], [side * (half + 1.1), -0.015]];
        });
        parent.add(new THREE.Mesh(g, mat));
    }
}

// soft drifts heaped against the outer walls, gone at every doorway and wherever the ground is paved
const paved = (x, z) => (Math.abs(x) < 13.8 && z > 33) || (Math.abs(x) < 16.6 && z > -61.6 && z < -48)
    || SITE.pools.some(q => x > q.x0 - 1.5 && x < q.x1 + 1.5 && z > q.z0 - 1.5 && z < q.z1 + 1.5)
    || Math.hypot(x - SITE.garden.c[0], z - SITE.garden.c[1]) < SITE.garden.r + 0.6
    || [...PARK.walks, ...PARK.spurs].some(w => distToWalk(x, z, w.pts) < w.w / 2 + 0.5);
export function wallDrifts(parent, mat) {
    for (const s of wallSegments()) {
        if (s.passage) continue;
        const L = Math.hypot(s.x1 - s.x0, s.z1 - s.z0), tx = (s.x1 - s.x0) / L, tz = (s.z1 - s.z0) / L, ox = -s.nx, oz = -s.nz;
        const doors = (s.openings || []).filter(o => !o.sill).map(o => [o.u - o.w / 2 - 1.2, o.u + o.w / 2 + 1.2]);
        const N = Math.max(2, Math.round(L / 0.6)), pos = [], idx = [], K = 4; let run = 0;
        const flush = () => { if (idx.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx.slice()); g.computeVertexNormals();
            g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); parent.add(new THREE.Mesh(g, mat)); } pos.length = 0; idx.length = 0; run = 0; };
        for (let i = 0; i <= N; i++) {
            const u = L * i / N, bx = s.x0 + tx * u + ox * 0.42, bz = s.z0 + tz * u + oz * 0.42;   // just outside the plinth course
            const env = Math.min(1, u / 1.5, (L - u) / 1.5);
            if (doors.some(([a, b]) => u > a && u < b) || paved(bx + ox * 0.6, bz + oz * 0.6) || env <= 0) { flush(); continue; }
            const h = (0.16 + 0.16 * smooth(u + s.x0 * 3.1, 0.35)) * Math.min(1, env * 2), w = 0.9 + 0.6 * smooth(u + s.z0, 0.25);
            for (const [d, y] of [[0, h], [w * 0.3, h * 0.82], [w * 0.65, h * 0.38], [w, -0.015]]) pos.push(bx + ox * d, y, bz + oz * d);
            if (run++) { const a = pos.length / 3 - 2 * K; for (let k = 0; k < K - 1; k++) idx.push(a + k, a + k + 1, a + K + k, a + k + 1, a + K + k + 1, a + K + k); }
        }
        flush();
    }
}

// mountains: a ragged moonlit snow cap on each cone, as vertex colours (no extra draws)
export function snowCapCone(r, h, seg, base, snow) {
    const g = new THREE.ConeGeometry(r, h, seg * 2, 10, true), P = g.attributes.position, col = [], b = new THREE.Color(base), s = new THREE.Color(snow), c = new THREE.Color();
    for (let i = 0; i < P.count; i++) {
        const f = (P.getY(i) + h / 2) / h, ang = Math.atan2(P.getZ(i), P.getX(i));
        const line = 0.52 + 0.14 * Math.sin(ang * 3 + r) + 0.08 * Math.sin(ang * 7 + h);   // the snow line dips into gullies
        c.copy(b).lerp(s, THREE.MathUtils.smoothstep(f, line - 0.04, line + 0.06)); col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}

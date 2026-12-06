// Palace slice: the Blender world manifest + room GLBs + shared props, played with the same session as the fixture.
// Asset versions are swapped by URL, never by code: ?world=<world_manifest.json>&base=<folder with room_XX_lodN.glb>.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CollisionWorld, trianglesFromArrays } from './core/collision.js';
import { fromBlenderWorld } from './contracts/blender-world.js';
import { neighbours } from './contracts/environment.js';
import { manifestCollisionToWorld } from './assets/collision-adapter.js';
import { roomId } from './core/net.js';
import { createSession, figure, sessionAnchor } from './gameplay/session.js';
import { attachCouple } from './gameplay/couple.js';
import { createLoading } from './ui/loading.js';
import { createDoors, codeDoorLeaves, ROOM_NAMES_MN } from './gameplay/doors.js';
import { COUPLE_TABLE, buildCoupleTable } from './gameplay/couple-table.js';
import { buildHalos } from './render/halos.js';
import { buildFestive } from './render/festive.js';
import { buildSky } from './render/sky.js';
import { buildWonders } from './render/wonders.js';
import { buildRaw, FURNITURE } from './world/raw.js';
import { makeKit, batch as kitBatch } from './world/kit.js';
import { createBuilder } from './world/shell.js';
import { parkTrees, wallSegments, T as WALL_T } from './world/plan.js';

// Missing HUD elements (3d.html provides its own) become detached stand-ins, so the engine never throws on them.
const stubs = new Map();
function stub(id) { if (!stubs.has(id)) { const e = document.createElement(id === 'debug' ? 'pre' : 'div'); e.hidden = id === 'debug'; stubs.set(id, e); } return stubs.get(id); }

/**
 * Production entry: the palace with the couple's own gift data.
 * @param {{ world?:string, base?:string, gift?:any, media?:(i:number)=>({type:'image'|'video', url:string}|null) }} [opts]
 *   gift: 3d.html `data` (names, frames, sculpt, letter). media(i): the i-th memory's object URL.
 * @returns {Promise<any>} the running palace (session, manifest, stats)
 */
export async function startPalace(opts = {}) {
    const q = new URLSearchParams(location.search);
    // ?code=1: the palace built in code (world/plan.js -> raw.js colliders, shell.js geometry) instead of the Blender export
    const CODE = opts.code ?? q.get('code') === '1';
    const CT = CODE ? { ...COUPLE_TABLE, x: -27, z: -37 } : COUPLE_TABLE;   // code palace: the restaurant's centre
    const WORLD = opts.world || q.get('world') || '/art/blender/out/world_manifest.json';
    // web_lite (art/blender/build_web_lite.sh) is the phone-sized build every device gets; ?base=…/web/ loads the full export
    const BASE = opts.base || q.get('base') || WORLD.replace(/[^/]*$/, 'web_lite/');
    const LOD = q.get('lod') ?? (/web_lite\/$/.test(BASE) || matchMedia('(pointer: coarse)').matches || (opts.quality || q.get('quality')) === 'low' ? '1' : '0');
    const $ = id => opts.ui?.[id] || document.getElementById(id) || stub(id);   // 3d.html passes its own elements
    // the page's own loading element when it has one (3d.html), otherwise the engine's loading screen
    const loading = createLoading({ title: opts.gift?.him && opts.gift?.her ? `${opts.gift.him} ♥ ${opts.gift.her}` : 'L’AMOUR', host: opts.ui?.loading || document.getElementById('loading') });
    const status = (t, p) => loading.set(t, p);

    const canvas = $('c');
    // phones: no MSAA (its cost scales with the 2-3x screen density) and a lower starting resolution on small-memory devices
    const phone = matchMedia('(pointer: coarse)').matches, weak = phone && (navigator.deviceMemory || 4) <= 4;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: !weak && (phone || devicePixelRatio > 1.25 || 1080 / Math.max(1, innerHeight) <= 1.25), powerPreference: 'high-performance' });
    // quality presets: ?quality=low|medium|high|ultra|auto (default auto). auto starts at medium and adapts the render
    // resolution to hold the frame time (target 30 FPS on weak GPUs, 60 where there is headroom).
    const QUALITY = { low: { dpr: 0.75, lod: '1' }, medium: { dpr: 1, lod: '0' }, high: { dpr: 1.5, lod: '0' }, ultra: { dpr: 2, lod: '0' } };
    let qname = opts.quality || q.get('quality') || 'auto'; const preset = QUALITY[qname] || QUALITY.medium;
    const fullHD = () => Math.min(2, Math.max(devicePixelRatio, 1080 / Math.max(1, innerHeight)));   // desktop web: at least 1080 rendered rows
    let dpr = q.has('dpr') ? +q.get('dpr') : qname === 'auto' ? (phone ? Math.min(weak ? 1.25 : 1.5, devicePixelRatio) : fullHD()) : Math.min(preset.dpr, devicePixelRatio);
    renderer.setPixelRatio(dpr);
    renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = +(q.get('exposure') || 0.84); renderer.outputColorSpace = THREE.SRGBColorSpace;   // as the Blender renders: AgX, exposure -0.25
    const scene = new THREE.Scene();
    const ENV_OUT = +(q.get('env') || 1);
    const HEMI_IN = '#' + (q.get('hemic') || 'fff0dc'), HEMI_K = +(q.get('hemi') || 0.5), ENV_IN = +(q.get('envin') || 0.35);   // indoor fill: warm and low so the room's own lamps model it (the sky env tinted every room pink)
    const hemi = new THREE.HemisphereLight('#ffe9f0', '#40303a', 0.9); scene.add(hemi);
    // no runtime shadows: baked rooms carry light and shadow in a texture. The sky is a painted sunset gradient (no download);
    // prefiltered once it is also what gold, brass and glass reflect, so metals are no longer black. ?env=0 turns it off.
    // shortcut: gradient sky, no clouds or mountains; upgrade to a Blender-rendered panorama (gpu/job_bake_sky.py) later
    {
        const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const c = cv.getContext('2d');
        const gr = c.createLinearGradient(0, 0, 0, 256);
        [[0, '#2b2a5a'], [0.28, '#6a4f8e'], [0.42, '#d98aa0'], [0.49, '#ffc89a'], [0.5, '#f3b58e'], [0.56, '#7a6a72'], [1, '#2c2630']].forEach(([o, col]) => gr.addColorStop(o, col));
        c.fillStyle = gr; c.fillRect(0, 0, 512, 256);
        const sun = c.createRadialGradient(380, 124, 2, 380, 124, 70); sun.addColorStop(0, 'rgba(255,236,200,1)'); sun.addColorStop(1, 'rgba(255,200,150,0)');
        c.fillStyle = sun; c.fillRect(0, 0, 512, 256);
        const t = new THREE.CanvasTexture(cv); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
        scene.background = t;
        if (q.get('env') !== '0') { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(t).texture; pm.dispose(); scene.environmentIntensity = ENV_OUT; }
    }
    const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 900);

    const draco = new DRACOLoader(); draco.setDecoderPath(new URL('./vendor/draco/', import.meta.url).href);
    const loader = new GLTFLoader(); loader.setDRACOLoader(draco);
    const t0 = performance.now();
    let bytes = 0;
    async function glb(url) {
        const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
        const buf = await r.arrayBuffer(); bytes += buf.byteLength;
        return loader.parseAsync(buf, url.replace(/[^/]*$/, ''));
    }

    status('Ордны manifest уншиж байна…');
    const [raw, web] = CODE ? [buildRaw(), { rooms: {} }] : await Promise.all([fetch(WORLD).then(r => r.json()), fetch(BASE + 'web_manifest.json').then(r => r.ok ? r.json() : { rooms: {} })]);
    {   // the couple's own table in the restaurant centre (gameplay/couple-table.js): two paired dine seats, a collider, two chairs; the room spawn moves to its door
        const { room, x, z, seat } = CT, id = s => `SEAT_DineCouple_${s < 0 ? 0 : 1}`;
        const seatAt = s => ({ id: id(s), version: '1.2', kind: 'seat', room, partner: id(-s), table: 'DINE_TableCouple', position: [x + s * seat, -z, 0.47], position_three: [x + s * seat, 0.47, z],
            yaw: s < 0 ? 0 : Math.PI, facing_three: [-s, 0, 0], approach_three: [x + s * (seat - 0.65), 0, z], contact: { hips_three: [x + s * seat, 0.47, z], hands_three: [x + s * (seat - 0.44), 0.87, z] } });
        raw.anchors = [...(raw.anchors || []).filter(a => a.id !== 'SPAWN_08'), seatAt(-1), seatAt(1)];
        for (const a of raw.anchors) if (a.id === 'SEAT_GreenChair_01_nst_1' || a.id === 'PORTRAIT_Model_Seat') { if (a.position_three) a.position_three[1] -= 0.3; for (const k of Object.values(a.contact || {})) if (Array.isArray(k)) k[1] -= 0.3; }   // the chair is put on the floor below (NODE_FIX)
        raw.rooms.find(r => r.id === room)?.collision?.push({ room, kind: 'furniture', name: 'DINE_TableCouple', min: [x - 0.66, 0, z - 0.66], max: [x + 0.66, 0.78, z + 0.66], obb: { center: [x, 0.39, z], half_extents: [0.66, 0.39, 0.66], yaw: 0 } });
        for (const s of [-1, 1]) web.rooms?.[room]?.props?.push({ asset: 'dining_chair_02', node: `COUPLE_Chair_${s}`, position_three: [x + s * seat, 0, z], yaw: s < 0 ? Math.PI / 2 : Math.PI * 1.5, scale: 1, offset_three: [0, 0.001, -0.043] });
    }
    {   // the library's two armchairs faced the wall (one pressed against the bookcase): both turned to their round table, seats with them
        const T13 = [64.4, -2.4];
        for (const node of ['ArmChair_01_inst', 'S6_13_Armchair_2']) {
            const p = web.rooms?.['13']?.props?.find(p => p.node === node); if (!p) continue;
            const [cx, , cz] = p.position_three, yaw = Math.atan2(T13[0] - cx, T13[1] - cz), d = yaw - p.yaw; p.yaw = yaw;
            const turn = v => { const x = v[0] - cx, z = v[2] - cz; v[0] = cx + x * Math.cos(d) + z * Math.sin(d); v[2] = cz - x * Math.sin(d) + z * Math.cos(d); };
            const seat = (raw.anchors || []).find(a => a.kind === 'seat' && a.room === '13' && a.position_three && Math.hypot(a.position_three[0] - cx, a.position_three[2] - cz) < 0.3);
            if (!seat) continue;
            for (const k of ['position_three', 'approach_three']) if (seat[k]) turn(seat[k]);
            for (const v of Object.values(seat.contact || {})) if (Array.isArray(v) && v.length === 3) turn(v);
            seat.facing_three = [Math.sin(yaw), 0, Math.cos(yaw)]; seat.yaw = Math.atan2(-Math.cos(yaw), Math.sin(yaw));   // manifest yaw is Blender's (z-up)
        }
    }
    {   // collider corrections at load (the art is not re-exported)
        const r2 = raw.rooms.find(r => r.id === '02'); if (r2?.collision) r2.collision = r2.collision.filter(c => c.name !== 'fountain');   // square box round a round basin: a disc is added below
        for (const nav of [raw.exterior_nav, raw.rooms.find(r => r.id === '00')?.nav])   // the entrance landing buried its two steps: a 0.35 m kerb
            for (const a of nav?.raised ?? []) if (a.shape === 'box' && a.height === 0 && a.max?.[2] === 39.5) a.max[2] = 37.5;
    }
    const { manifest, errors, warnings } = fromBlenderWorld(raw);
    if (errors.length) console.warn('world manifest contract breaks', errors);
    if (warnings.length) console.info('world manifest adapter notes', warnings);

    // ---------------------------------------------------------------- collision: rooms, corridors, exterior
    const world = new CollisionWorld({ cell: 2 });
    const ROOMS = manifest.rooms.filter(r => r.id !== '00');
    const OPEN = new Set(raw.rooms.filter(r => r.open_air && r.id !== '00').map(r => r.id));   // garden, lake terrace: the palace is in view from there
    for (const r of manifest.rooms) manifestCollisionToWorld(r, world);
    for (let i = 0; i < 4; i++) world.addObb({ x: 0, y: 0.5, z: 0 }, { x: 4.3 * Math.cos(Math.PI / 8), y: 0.5, z: 4.3 * Math.sin(Math.PI / 8) }, i * Math.PI / 4);   // the rotunda fountain as a disc
    for (const c of manifest.corridors ?? []) {
        for (const b of c.collision?.boxes ?? []) world.addObb(xyz(b.obb.center), xyz(b.obb.half_extents), b.obb.yaw ?? 0);
        if (c.area) world.addObb(xyz(c.area.center), xyz(c.area.half_extents), c.area.yaw ?? 0);          // corridor floor
    }
    if (manifest.exteriorNav) manifestCollisionToWorld({ id: 'ext', bounds: { min: [-80, -1, -80], max: [80, 30, 70] }, nav: manifest.exteriorNav, collision: { boxes: [] } }, world);
    // Asset defect workaround, listed and logged, not hidden in the step height: doorways whose floor jumps more than a
    // step (ER-9: garden doors drop 35 cm) get an invisible 1.5 m ramp into the room. Remove when ER-9 is fixed in the art.
    const assetWorkarounds = [];
    for (const r of ROOMS) {
        const f = r.nav?.floor; if (!Number.isFinite(f)) continue;
        const c = [(r.bounds.min[0] + r.bounds.max[0]) / 2, (r.bounds.min[2] + r.bounds.max[2]) / 2];
        for (const d of r.doorways ?? []) {
            const y0 = d.position[1] ?? 0; if (Math.abs(f - y0) <= 0.3) continue;
            let dx = c[0] - d.position[0], dz = c[1] - d.position[2]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
            const hw = (d.width || 2) / 2, px = -dz * hw, pz = dx * hw, len = 1.5, ox = d.position[0] - dx * 0.3, oz = d.position[2] - dz * 0.3;
            const P = [ox + px, y0, oz + pz, ox - px, y0, oz - pz, ox - px + dx * len, f, oz - pz + dz * len, ox + px + dx * len, f, oz + pz + dz * len];
            world.addTriangles(trianglesFromArrays(P, [0, 1, 2, 0, 2, 3]));
            assetWorkarounds.push(`ER-9 ramp: room ${r.id} doorway ${d.id} drops ${(y0 - f).toFixed(2)} m`);
        }
    }
    if (assetWorkarounds.length) console.warn('asset workarounds active (remove when the art is fixed):', assetWorkarounds);
    function xyz(a) { return { x: a[0], y: a[1], z: a[2] }; }

    function corridorAt(p) {
        for (const c of manifest.corridors ?? []) {
            const a = c.area; if (!a) continue;
            const dx = p.x - a.center[0], dz = p.z - a.center[2], co = Math.cos(a.yaw ?? 0), si = Math.sin(a.yaw ?? 0);
            if (Math.abs(dx * co - dz * si) <= a.half_extents[0] + 0.5 && Math.abs(dx * si + dz * co) <= a.half_extents[2] + 0.5) return c;
        }
        return null;
    }
    function roomAt(p) {
        let best = null, vol = Infinity;
        for (const r of ROOMS) {
            const { min, max } = r.bounds;
            if (p.x < min[0] || p.x > max[0] || p.z < min[2] || p.z > max[2] || p.y < min[1] - 0.5 || p.y > max[1]) continue;
            const v = (max[0] - min[0]) * (max[2] - min[2]); if (v < vol) { vol = v; best = r; }
        }
        return best;
    }

    // ---------------------------------------------------------------- visuals: one group per room, loaded room by room
    // The start room and its door neighbours load behind the loading screen; every other room streams in afterwards, nearest
    // first, so a phone downloads ~2 rooms before the first frame instead of the whole palace.
    // Baked rooms (art/blender/gpu/job_bake_lightmaps.py + lightmap_post.py) load lightmaps/room_<id>_lm.glb instead of the
    // plain room: its static geometry with a second UV set and a light atlas, drawn as colour x baked light (MeshBasicMaterial:
    // no light or shadow maths on the GPU). ?lm=0 shows the unbaked rooms.
    const groups = new Map(), baked = new Set(), loaded = new Map(), outdoorChunks = []; let lastRoom, chunkT = 0, isFar = false, skyOpen = false, shellJob = null;
    for (const r of manifest.rooms) { const g = new THREE.Group(); g.name = 'room_' + r.id; groups.set(r.id, g); scene.add(g); }
    const lmIndex = CODE || q.get('lm') === '0' ? {} : await fetch(`${BASE}lightmaps/index.json`).then(r => r.ok ? r.json() : {}).catch(() => ({}));
    const NODE_COLOUR = { Dark_Walnut: [0.1375, 0.0675, 0.034], Burgundy_Velvet: [0.285, 0.024, 0.048], leaf: [0.045, 0.12, 0.035], S5_trim_cream: [0.823, 0.774, 0.676], S5_wall_08: [0.137, 0.028, 0.039] };   // mix/ramp averages read from the .blend (linear): node colours export as white
    function tame(m) {   // idempotent; baked MeshBasic surfaces are skipped
        if (!m.isMeshStandardMaterial) return m;
        if (m.sheen) m.sheen = 0;                                                   // white fuzz turned the red velvet grey
        if (m.transmission) { m.transmission = 0; m.transparent = true; m.opacity = Math.min(m.opacity, 0.55); m.depthWrite = false; m.side = THREE.FrontSide; }   // an extra full-scene pass per glass
        if (NODE_COLOUR[m.name] && !m.map && m.color.getHex() === 0xffffff) m.color.setRGB(...NODE_COLOUR[m.name]);
        if (/flame/i.test(m.name) && m.map) { m.emissive.set(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = 2; }
        if (/^(lamps_classic_chandelier|Chandelier_02_bulb|street_lamp_02_bulb)/.test(m.name)) { m.emissive.set(0xffd2a0); m.emissiveIntensity = 1.6; }
        if (m.metalness > 0.5 && m.roughness === 1 && !m.roughnessMap) m.roughness = 0.35;
        if (m.metalness > 0.5 && /gold|brass|champagne/i.test(m.name) && !m.map) m.color.setHex(0xcf9f4e);   // props (telescope, studio lamps) read cream or copper with the pale export colour
        if (m.name === 'Grass') { m.color.setRGB(0.05, 0.16, 0.03); m.emissive.setRGB(0.05, 0.16, 0.03); m.emissiveMap = m.map; m.envMapIntensity = 0; }   // the pink sunset sky light turned the lawn grey-violet; Blender's lawn stays dark green   // Blender mixes the lawn texture with dark green (node-made, exports as raw beige)
        if (m.name === 'Lake_Water') { m.polygonOffset = true; m.polygonOffsetFactor = m.polygonOffsetUnits = -4; m.color.setRGB(0.008, 0.03, 0.07); m.envMapIntensity = 0.12; m.roughness = 0.25; }   // 5 cm above the far ground: lost the depth test at distance
        if (m.name === 'Garden_Path') { m.envMapIntensity = 0.25; if (m.map) { m.emissiveMap = m.map; m.emissive.setRGB(0.1, 0.11, 0.14); } }   // the pale paving mirrored the violet sky; at night with no sky light it drew as a black band
        if (m.name === 'linen') { m.transparent = false; m.opacity = 1; m.depthWrite = true; m.alphaTest = 0; m.side = THREE.DoubleSide; m.envMapIntensity = 0.2; }   // tablecloths: inside-out shells showed through
        if (/wine_bottles_01_glass/.test(m.name)) { m.transmission = 0; m.color.setHex(0x1c2a16); m.roughness = 0.15; }   // 43 racks of blended double-pass glass were 500k triangles drawn twice
        if (/^(jacaranda_tree_leaves|potted_plant_01_leaves)$/.test(m.name) && m.map) { m.alphaMap = m.map; m.alphaTest = 0.02; m.side = THREE.DoubleSide; }   // the opacity mask did not export: the leaf texture sits on black
        if (/_linen$/.test(m.name)) m.envMapIntensity = 0.2;   // sheer studio curtains picked up the violet sky
        if (/drape/i.test(m.name)) { m.specularIntensity = 0; m.envMapIntensity = 0; m.color.setHex(0x9a6a2a); }   // the sunset sky's sheen turned gold drapes cream
        if (m.name === 'ornate_mirror_01') { m.envMap = MIRROR_ENV; m.envMapIntensity = 1; m.metalness = 0.55; m.roughness = 0.12; }
        if (m.name === 'sofa_02' && m.map) { m.color.setRGB(7, 4.6, 3.6); m.roughness = 0.5; }   // near-black leather texture (avg sRGB 22,15,8) drew as a flat black silhouette
        m.needsUpdate = true; return m;
    }
    // rotunda doors into the wings (gameplay/doors.js): built here so the shader warm-up compiles them; travel is defined
    // further down and the doors only call it once the game runs
    const doors = CODE ? { doors: [], anchors: [], activities: [], update() {} } : createDoors({ THREE, merge: g => mergeGeometries(g, false), manifest, groups, world, open: OPEN, go: (r, o) => travel.go(r, o),
        near: id => { if (groups.has(id)) loadRoom(id).then(() => warm(id)); } });   // walking up to a door gets its room ready, so E is instant
    // the code palace has no door objects: dress its plan openings instead (base on the room-side wall face, out = into the next room)
    function codeDoors() { const L = [];
        for (const sg of wallSegments()) for (const o of sg.openings) { if (o.kind === 'window' || sg.passage) continue;
            const dx = sg.x1 - sg.x0, dz = sg.z1 - sg.z0, n = Math.hypot(dx, dz), x = sg.x0 + dx / n * o.u + sg.nx * WALL_T / 2, z = sg.z0 + dz / n * o.u + sg.nz * WALL_T / 2;
            L.push({ base: [x, 0, z], w: o.w, out: [-sg.nx, -sg.nz], from: sg.room, to: o.to, kind: o.kind, open: o.kind === 'arch' }); }
        return L; }
    // New Year: lights round every door, wreaths on the leaves, trees and snow on the grounds (?festive=0 turns it off)
    const CD = CODE ? codeDoors() : null;
    if (CD) codeDoorLeaves({ THREE, merge: g => mergeGeometries(g, false), doors: CD, groups, world, T: WALL_T });
    // the code doors stand open, so festive dresses them like arches (no wreath hanging in the empty doorway)
    const festive = q.get('festive') === '0' ? null : buildFestive({ THREE, merge: g => mergeGeometries(g, false), doors: CD ? CD.map(k => ({ ...k, open: true })) : doors.doors, groups, outside: id => id === '00' || OPEN.has(id), world, scene });
    const ROOM_GAIN = { '09': 0.6, '12': 0.62 };   // the gift room's candle-lit curtains and the cinema's velvet blew out to pink at the common gain
    const ROOM_TINT = { '09': [1, 0.72, 0.62], '12': [1, 0.85, 0.85] };   // Blender's warm candle light reads red-orange there, the shared gain alone reads pink
    const OWN_COLOUR = { S6_06_podium: 0xd9707f };   // the dais reads rose-pink under the studio key light in Blender; its dark base colour alone reads bordo
    // gold and brass without lighting cost: a small warm gradient map mirrored by the surface, so curved trim catches light and
    // shade like metal instead of a flat paint (the sunset sky map mirrored brown and pink indoors)
    const GOLD_ENV = (() => {
        const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
        const gr = g.createLinearGradient(0, 0, 0, 128);
        gr.addColorStop(0, '#fff4d6'); gr.addColorStop(0.4, '#f0cf8c'); gr.addColorStop(0.6, '#8a6128'); gr.addColorStop(1, '#3a250c');
        g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
        g.fillStyle = 'rgba(255,246,220,0.45)'; for (let i = 0; i < 6; i++) g.fillRect(i * 43 + 12, 0, 7, 128);   // window and lamp streaks
        const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    // the ballroom's wall mirrors drew as flat grey arches: the same trick with the room's own ivory walls, windows and parquet
    const MIRROR_ENV = (() => {
        const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
        const gr = g.createLinearGradient(0, 0, 0, 128);
        gr.addColorStop(0, '#f6efe2'); gr.addColorStop(0.45, '#e8dcc6'); gr.addColorStop(0.55, '#b08a5a'); gr.addColorStop(1, '#6e4f2e');
        g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
        g.fillStyle = 'rgba(150,140,185,0.55)'; for (let i = 0; i < 5; i++) g.fillRect(i * 52 + 14, 18, 18, 42);   // tall dusk windows
        const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    async function bakedRoom(id, meta) {
        const [gl, tex] = await Promise.all([glb(`${BASE}lightmaps/${meta.glb}`), new THREE.TextureLoader().loadAsync(`${BASE}lightmaps/${meta.lightmap}`)]);
        const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        const alb = meta.albedo ? await new THREE.TextureLoader().loadAsync(`${BASE}lightmaps/${meta.albedo}`) : null;   // baked surface colour: node-made Blender colours do not export
        if (alb) { alb.flipY = false; alb.channel = meta.uv ?? 1; alb.colorSpace = THREE.SRGBColorSpace; alb.anisotropy = aniso; }
        tex.flipY = false; tex.channel = meta.uv ?? 1; tex.colorSpace = meta.colorspace === 'srgb' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        const gain = (meta.intensity ?? 1) * +(q.get('lmgain') || 1.35) * (ROOM_GAIN[id] ?? 1);   // 1.35: matches the Blender render CAM_R1 under AgX at exposure 0.84
        gl.scene.traverse(o => {
            if (!o.isMesh || !o.geometry.attributes.uv1) return;            // small props have no atlas UVs: they keep their lit material
            const mats = [].concat(o.material).map(m => {
                if (m.map) m.map.anisotropy = aniso;   // tiled marble/parquet seen at grazing angles
                if (/^PHOTO_SLOT_/.test(m.name)) return m;
                // still water: Cycles baked it near-black; a teal tone mirroring the room's ivory and windows reads as water
                // gallery display case: baked glass came out a 30 % dark film over the base, i.e. invisible; a pale reflective pane
                if (id === '03' && m.name === 'glass_clear') return new THREE.MeshBasicMaterial({ name: m.name, color: 0xe6f1f2, envMap: MIRROR_ENV, combine: THREE.MixOperation, reflectivity: 0.45, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide });
                if (m.name === 'fountain_water') return new THREE.MeshBasicMaterial({ name: m.name, color: 0x2f5f6c, envMap: MIRROR_ENV, combine: THREE.MixOperation, reflectivity: 0.3, side: THREE.DoubleSide });
                // gold and brass take their own colour under the room's baked light: lit by the sunset sky map they read brown or pink indoors
                const metal = m.metalness > 0.5 && !(m.emissiveIntensity > 0 && m.emissive.getHex());
                // Cycles bakes no diffuse light (and no albedo) on metal, so gold gets a flat warm tone instead of a near-black lightmap
                if (metal) return new THREE.MeshBasicMaterial({ name: m.name, color: new THREE.Color(/silver|chrome|steel|iron|black/i.test(m.name) && m.color.getHex() !== 0xffffff ? m.color : 0xcf9f4e), envMap: GOLD_ENV, combine: THREE.MixOperation, reflectivity: 0.4, side: m.side });   // Champagne_Gold's pale base reads cream without its reflections
                if (OWN_COLOUR[m.name]) m.color.setHex(OWN_COLOUR[m.name]);
                const atlas = alb && !OWN_COLOUR[m.name] && !m.map && !m.transparent && !(m.transmission > 0);
                const b = new THREE.MeshBasicMaterial({ name: m.name, color: (m.color && !atlas ? m.color.clone() : new THREE.Color(1, 1, 1)).multiplyScalar(gain).multiply(new THREE.Color(...(ROOM_TINT[id] || [1, 1, 1]))),
                    map: atlas ? alb : m.map || null, lightMap: tex, lightMapIntensity: Math.PI, transparent: !!m.transparent, opacity: m.opacity ?? 1, alphaTest: m.alphaTest || 0, side: m.name === 'linen' ? THREE.DoubleSide : m.side });
                if (m.emissive && m.emissiveIntensity > 0 && m.emissive.getHex() && (m.emissiveMap || m.map || !atlas)) {   /* node-made glow (stars, sky windows) is in the colour atlas instead */ b.lightMap = null; b.map = m.emissiveMap || m.map || null; b.color = m.emissive.clone().multiplyScalar(Math.max(1, m.emissiveIntensity)); }   // lamps, screens and the starry ceiling glow with their own texture
                return b;
            });
            o.material = mats.length === 1 ? mats[0] : mats;
        });
        baked.add(id); return gl;
    }
    // code palace: one room's geometry from world/shell.js, its memory pictures as planes named after their slots
    // (growFrames and applyMedia then frame them and put the couple's photos on them)
    let KIT = null, BUILD = null, slotArt = null; const TREES = CODE ? parkTrees() : null;
    let FURNISH = null;
    const fixtures = new Map();   // code palace: room id -> light fixtures the room declared (inside.userData.lights)
    async function codeRoom(id, g) {
        FURNISH ||= Object.assign({}, ...(await Promise.all(['story', 'evening', 'intimate'].map(n => import(`./world/rooms/${n}.js`).then(m => m.ROOMS, e => { console.warn('furniture', n, e.message); return {}; })))));
        KIT ||= makeKit(renderer); BUILD ||= createBuilder(KIT);
        slotArt ||= (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 192; const k = c.getContext('2d'), gr = k.createLinearGradient(0, 0, 256, 192);
            gr.addColorStop(0, '#3a2430'); gr.addColorStop(0.55, '#7a4a52'); gr.addColorStop(1, '#d9a77a'); k.fillStyle = gr; k.fillRect(0, 0, 256, 192);
            k.fillStyle = 'rgba(255,236,210,.85)'; k.font = '64px Georgia'; k.textAlign = 'center'; k.fillText('♥', 128, 118);
            const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
        const { inside, shell } = BUILD.buildRoom(id, TREES);
        for (const ps of raw.photo_slots || []) if (ps.room === id) {
            const m = new THREE.Mesh(new THREE.PlaneGeometry(ps.width, ps.height), new THREE.MeshBasicMaterial({ name: ps.id, map: slotArt, toneMapped: false }));
            m.position.set(...ps.position_three); m.rotation.y = ps.yaw || 0; m.userData.dynamic = true; inside.add(m);
        }
        try { FURNISH[id]?.(KIT, inside, FURNITURE.filter(f => f[0] === id)); } catch (e) { console.warn('furnish', id, e); }
        fixtures.set(id, inside.userData.lights || []);
        kitBatch(inside); kitBatch(shell); shell.traverse(o => { o.userData.shell = true; });
        g.add(inside, shell);
    }
    function loadRoom(id) {
        if (!loaded.has(id)) loaded.set(id, (async () => {
            const g = groups.get(id); let gl = null;
            if (CODE) { await codeRoom(id, g); growFrames(g); applyMedia(g); if (q.get('halos') !== '0') buildHalos(THREE, g); lastRoom = undefined; return; }
            if (lmIndex[id]) try { gl = await bakedRoom(id, lmIndex[id]); } catch (e) { console.warn('lightmap', id, e.message); }
            if (!gl) try { gl = await glb(`${BASE}room_${id}_lod${LOD}.glb`); } catch (e) { console.warn('room missing', id, e.message); return; }
            gl.scene.traverse(o => { if (o.isMesh) [].concat(o.material).forEach(tame); });
            g.add(gl.scene);
            if (id === '09') {   // ceiling rose (gold rings) and the chandelier's baked glow sat 2.6 m off the room's centre: move the rings, swap two discs of ceiling
                gl.scene.updateMatrixWorld(true); const shift = new THREE.Matrix4().makeTranslation(0, -0.008, -2.6);   // a hair under the ceiling: no flicker
                gl.scene.traverse(o => { if (!o.isMesh || [].concat(o.material)[0].name !== 'Champagne_Gold') return;
                    const b = new THREE.Box3().setFromObject(o);
                    if (b.max.y < 4.8) return; const P = o.geometry.attributes.position, v = new THREE.Vector3(), inv = o.matrixWorld.clone().invert(); let n = 0;
                    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
                        if (v.y > 4.85 && Math.hypot(v.x - 34, v.z - 30.6) < 1.9) { v.applyMatrix4(shift).applyMatrix4(inv); P.setXYZ(i, v.x, v.y, v.z); n++; } }
                    if (n) { P.needsUpdate = true; o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere(); } });
                const c = g.getObjectByName('LM_09_52'), G = c?.geometry; if (G) { c.updateMatrixWorld(true);
                    const P = G.attributes.position, N = G.attributes.normal, w = new THREE.Vector3(), n = new THREE.Vector3(), corner = {};
                    for (let i = 0; i < P.count; i++) { if (n.fromBufferAttribute(N, i).transformDirection(c.matrixWorld).y > -0.5) continue; w.fromBufferAttribute(P, i).applyMatrix4(c.matrixWorld); corner[`${w.x < 34 ? 0 : 1}${w.z < 28 ? 0 : 1}`] = { x: w.x, z: w.z, y: w.y, i }; }
                    const A = corner['00'], B = corner['10'], C = corner['01'];
                    if (A && B && C) {
                        const at = (key, x, z) => { const a = (x - A.x) / (B.x - A.x), b = (z - A.z) / (C.z - A.z), t = G.attributes[key];
                            return [0, 1].map(k => t.getComponent(A.i, k) + a * (t.getComponent(B.i, k) - t.getComponent(A.i, k)) + b * (t.getComponent(C.i, k) - t.getComponent(A.i, k))); };
                        const disc = (cz, dz) => { const d = new THREE.CircleGeometry(2.5, 64); d.rotateX(Math.PI / 2); d.translate(34, A.y - (dz > 0 ? 0.003 : 0.002), cz);   // overlap: the centred disc is nearer
                            const p = d.attributes.position, uv = [], uv1 = [];
                            for (let i = 0; i < p.count; i++) { uv.push(...at('uv', p.getX(i), p.getZ(i) + dz)); if (G.attributes.uv1) uv1.push(...at('uv1', p.getX(i), p.getZ(i) + dz)); }
                            d.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); if (uv1.length) d.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2));
                            const m = new THREE.Mesh(d, c.material); m.applyMatrix4(c.parent.matrixWorld.clone().invert()); c.parent.add(m); };
                        disc(28, 2.6); disc(30.6, -2.6); } } }
            if (id === '03') gl.scene.traverse(o => { if (o.isMesh && [].concat(o.material)[0].name === 'glass_clear')   // gallery case: a brass frame so the glass reads
                o.add(new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 30), new THREE.LineBasicMaterial({ color: 0xc9a45c }))); });
            if (id === '02') {   // the Blender asset sources (sofas, day bed, console, clock, table...) were left stacked at the origin, inside the fountain
                const lib = []; gl.scene.updateMatrixWorld(true);
                gl.scene.traverse(o => { if (!o.isMesh || /Ivory_Marble|fountain|jet_water|Champagne_Gold/.test([].concat(o.material)[0].name)) return;
                    const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3());
                    if (Math.hypot(c.x, c.z) < 1.2 && b.max.y < 2.6 && b.max.x - b.min.x < 2.5 && b.max.z - b.min.z < 2.5) lib.push(o); });
                lib.forEach(o => o.removeFromParent());
            }
            if (id === '08') {   // the central tablecloths are hollow shells with an open ring under the top: fill them
                const tables = (raw.anchors || []).filter(a => a.kind === 'dine_table' && a.position_three);
                if (tables.length) { const core = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.855, 0.855, 0.765, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xb9b2a2 }), tables.length);
                    tables.forEach((t, i) => core.setMatrixAt(i, new THREE.Matrix4().makeTranslation(t.position_three[0], 0.3825, t.position_three[2]))); core.name = 'cloth_core'; g.add(core); }
            }
            if (id === '00' || OPEN.has(id)) { splitCells(g); winter(g); }
            growFrames(g); applyMedia(g); if (!q.has('nobatch')) batchStatic(g); if (q.get('halos') !== '0') buildHalos(THREE, g); lastRoom = undefined;   // re-run cull so a late room gets the right prop visibility
        })());
        return loaded.get(id);
    }
    // the grounds' kit pieces come as one InstancedMesh each (1400 balusters, 300k triangles, drawn even 200 m away):
    // cut them into 40 m cells that the distance cull can drop like the props
    function splitCells(g) {
        const M = new THREE.Matrix4(), P = new THREE.Vector3(), big = []; g.updateMatrixWorld(true);
        g.traverse(o => { if (o.isInstancedMesh && o.count > 64 && !o.instanceColor) big.push(o); });
        const inv = g.matrixWorld.clone().invert();
        for (const o of big) {
            const cells = new Map();
            for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); M.premultiply(o.matrixWorld); P.setFromMatrixPosition(M); const k = `${Math.floor(P.x / 40)},${Math.floor(P.z / 40)}`; (cells.get(k) || cells.set(k, []).get(k)).push(M.clone().premultiply(inv)); }
            for (const list of cells.values()) { const m = new THREE.InstancedMesh(o.geometry, o.material, list.length); list.forEach((x, i) => m.setMatrixAt(i, x)); m.name = o.name; m.computeBoundingSphere(); m.userData.far = 35; g.add(m); outdoorChunks.push(m); }
            o.removeFromParent();
        }
    }
    // winter on the grounds (open-air rooms only): no flowers or summer leaves, the jacarandas bare, snow lying on every
    // upward face of lawn, beds, hedges, bushes, cypresses and branches. Paths stay clear; idempotent (rooms and props call it)
    const BARE = /^(jacaranda_tree_leaves|flower_(pink|white|red)|leaf|S6_rose_\w+|sakura|shrub_0[12])$/;   // shrubs: leaf cards whose mask never exported, black shards on the snow
    const SNOWY = /^(Grass|soil|hedge|shrub_0[12]|cypress|bark|jacaranda_tree_(branches|trunk))$/, snowMat = new Map();
    const snowy = m => snowMat.get(m) || snowMat.set(m, (() => {
        const c = m.clone(); c.name = m.name; c.emissive.setHex(0); c.emissiveMap = null; c.envMapIntensity = 0;
        c.onBeforeCompile = sh => { if (m.name === 'hedge') { sh.vertexShader = 'varying vec3 vHedgeW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvHedgeW = (modelMatrix * vec4(transformed, 1.0)).xyz;'); sh.fragmentShader = 'varying vec3 vHedgeW;\n' + sh.fragmentShader; }
            sh.fragmentShader = sh.fragmentShader
            .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
                float snowK = smoothstep(0.25, 0.7, inverseTransformDirection(normal, viewMatrix).y);
                ${m.name === 'hedge' ? `vec2 hq = vHedgeW.xz * 2.2 + vHedgeW.y; float leafL = 0.5 + 0.2 * (sin(dot(hq, vec2(3.1, 1.7))) + 0.7 * sin(dot(hq, vec2(-1.3, 2.9)) + 1.3) + 0.4 * sin(dot(hq, vec2(5.3, -4.1)) + 2.1));   // clipped box hedges: snow on leaf clumps, green between, not a flat slab
                snowK *= smoothstep(0.2, 0.6, leafL); diffuseColor.rgb *= 0.8 + 0.4 * leafL;
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.97) * (0.8 + 0.2 * leafL), snowK);` : 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.97), snowK);'}`)
            .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
                totalEmissiveRadiance += vec3(0.13, 0.15, 0.21) * snowK + diffuseColor.rgb * 0.3 * (1.0 - snowK);`); };   // moonlit snow never goes black; nor do the hedge and bark sides (no sky light on them)
        c.customProgramCacheKey = () => m.name === 'hedge' ? 'snow_hedge' : 'snow'; c.needsUpdate = true; return c; })()).get(m);
    // outdoor gold (the gazebo dome, lamp trim) mirrored the black night sky and drew as a black silhouette
    const goldOut = new Map(), outGold = m => goldOut.get(m) || goldOut.set(m, Object.assign(m.clone(), { name: m.name, envMap: GOLD_ENV, envMapIntensity: 0.8 })).get(m);
    const SHARDS = new THREE.Box3(new THREE.Vector3(-74, 0.2, -6), new THREE.Vector3(-62, 0.55, 6));
    function dropShards(o) {   // four 3-cm gold and marble slivers lying on the Secret Garden lawn round the gazebo: export debris
        const ix = o.geometry.index, p = o.geometry.attributes.position, v = new THREE.Vector3(), keep = [];
        if (!ix || !SHARDS.intersectsBox(new THREE.Box3().setFromObject(o))) return;
        for (let t = 0; t < ix.count; t += 3) { let shard = true;
            for (let k = 0; k < 3; k++) if (!SHARDS.containsPoint(v.fromBufferAttribute(p, ix.getX(t + k)).applyMatrix4(o.matrixWorld))) shard = false;
            if (!shard) keep.push(ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)); }
        if (keep.length < ix.count) o.geometry.setIndex(keep);
    }
    function winter(g) {
        const drop = []; g.updateMatrixWorld(true);
        g.traverse(o => { if (!o.isMesh || o.name === 'festive') return; const m = [].concat(o.material)[0]; if (!m) return;
            if (BARE.test(m.name)) drop.push(o); else if (SNOWY.test(m.name) && !Array.isArray(o.material)) o.material = snowy(m);
            else if (m.isMeshStandardMaterial && m.metalness > 0.5 && m.envMap !== GOLD_ENV && !Array.isArray(o.material)) o.material = outGold(m);
            if (!o.isInstancedMesh && /^(Champagne_Gold|Ivory_Marble)$/.test(m.name)) dropShards(o); });
        for (const o of drop) o.removeFromParent();
    }
    const centre = id => { const b = manifest.rooms.find(r => r.id === id)?.bounds; return b ? [(b.min[0] + b.max[0]) / 2, (b.min[2] + b.max[2]) / 2] : [0, 0]; };
    const start = manifest.rooms.find(r => r.id === q.get('room')) || manifest.rooms.find(r => r.id === manifest.defaultRoom);   // ?room= is also the 8-digit together code
    const first = [...new Set([start.id, ...(start.id === '01' || OPEN.has(start.id) ? ['00', ...OPEN] : [])])];   // only the room you start in (and the grounds with the garden and terrace: small, and in view the moment you step out)
    let propCount = 0;
    const AUDIT = q.has('audit') ? [] : null;   // ?audit: every placed prop's world box, for the overlap checker
    try {
        if (CODE) throw new Error('code palace: no prop library');
        status('Тавилга ачаалж байна…');
        const props = await glb(BASE + 'props_shared.glb'), byAsset = {};
        props.scene.traverse(o => { const id = o.userData?.asset_id; if (id) (byAsset[id] ||= []).push(o); });
        // every copy of a prop in a room shares one GPU mesh: one InstancedMesh per (room, mesh part)
        const inst = new Map();   // rid|mesh uuid -> { mesh, matrices[] }
        // placed back-to-front in the source scene (the asset's front is +Z): turned round here, footprints stay the same
        const YAW_FIX = { ClassicConsole_01: Math.PI, ornate_mirror_01: Math.PI, vintage_grandfather_clock_01: Math.PI, vintage_day_bed: Math.PI, sofa_02: Math.PI };
        const NODE_YAW_FIX = { 'Sofa_01_inst': Math.PI, 'Sofa_01_inst.001': Math.PI };
        const NODE_FIX = { GreenChair_01_inst: { y: 0, yaw: -Math.PI / 2 } };   // floated 0.3 m, turned away from its seat anchor
        // rotunda lounges: the little table stood inside the sofa's seat with a 1.4x vase blocking it; out 0.3 m towards the room, a vase its own size
        const NODE_MOVE = { '02LD_Table_0': [0.3, -0.3], '02LD_Vase_0': [0.3, -0.3, 1], '02LD_Table_1': [-0.3, -0.3], '02LD_Vase_1': [-0.3, -0.3, 1], 'Chandelier_03_inst.001': [0, -2.6] };   // gift room: chandelier hung 2.6 m off the room's centre
        const SKIP_PART = /pebbles|^wine_bottles_01_wine_/;   // never seen: pot pebbles (93k triangles), wine inside the now opaque bottles (145k)
        for (const [rid, room] of Object.entries(web.rooms || {})) for (const p of room.props || []) {
            const parts = byAsset[p.asset]; if (!parts) continue;
            if (/jacaranda|shrub/.test(p.asset) && q.get('trees') === '0') continue;   // web_lite trees are cut to ~4k triangles (tools_js/lite_trees.mjs)
            const fix = NODE_FIX[p.node];
            const g = new THREE.Group(); g.position.set(p.position_three[0], fix?.y ?? p.position_three[1], p.position_three[2]);
            g.rotation.y = fix?.yaw ?? p.yaw + (YAW_FIX[p.asset] ?? NODE_YAW_FIX[p.node] ?? 0); g.scale.setScalar(p.scale);
            const mv = NODE_MOVE[p.node]; if (mv) { g.position.x += mv[0]; g.position.z += mv[1]; if (mv[2]) g.scale.setScalar(mv[2]); }
            if (p.asset === 'Ottoman_01') g.scale.y = p.scale * 0.51;   // gallery benches: scaled 1.47 they stood 0.92 m high and the seated couple sank 0.45 m into them; now a 0.46 m seat
            // outdoors one InstancedMesh per 40 m cell, so frustum and distance culling can drop what is not in view
            const cell = rid === '00' || OPEN.has(rid) ? `${Math.floor(p.position_three[0] / 40)},${Math.floor(p.position_three[2] / 40)}|` : '';
            const off = new THREE.Vector3(...(p.offset_three || [0, 0, 0]));
            for (const part of parts) { const c = part.clone(); c.position.sub(off); g.add(c); }
            g.updateMatrixWorld(true);
            if (AUDIT) AUDIT.push({ rid, asset: p.asset, node: p.node, box: new THREE.Box3().setFromObject(g) });
            g.traverse(o => { if (!o.isMesh || SKIP_PART.test(o.name) || SKIP_PART.test([].concat(o.material)[0].name)) return; const k = rid + '|' + cell + o.geometry.uuid + '|' + [].concat(o.material).map(m => m.uuid).join();
                (inst.get(k) || inst.set(k, { rid, src: o, matrices: [] }).get(k)).matrices.push(o.matrixWorld.clone()); });
            propCount++;
        }
        // street lanterns at night: the exported glass was an opaque cream panel hiding the bulb; warm see-through glass, a bright bulb
        const LANTERN = { street_lamp_02_glass: new THREE.MeshBasicMaterial({ name: 'street_lamp_02_glass', color: 0xffb35a, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
            street_lamp_02_bulb: new THREE.MeshBasicMaterial({ name: 'street_lamp_02_bulb', color: 0xfff3d6, toneMapped: false }) };
        const pools = [];
        for (const { rid, src, matrices } of inst.values()) {
            let geo = src.geometry;
            if (Object.keys(geo.morphAttributes).length) { geo = geo.clone(); geo.morphAttributes = {}; }   // props never morph; leftover shape keys break instancing
            [].concat(src.material).forEach(tame);
            const lan = LANTERN[[].concat(src.material)[0].name];
            if (lan?.name === 'street_lamp_02_glass') { geo.computeBoundingBox(); const c = geo.boundingBox.getCenter(new THREE.Vector3()); for (const x of matrices) pools.push(c.clone().applyMatrix4(x)); }
            const m = new THREE.InstancedMesh(geo, lan || src.material, matrices.length);
            matrices.forEach((x, i) => m.setMatrixAt(i, x)); m.computeBoundingSphere(); m.name = src.name;
            if (rid === '00' || OPEN.has(rid)) { m.userData.far = /leaf|leaves|flower|shrub_02|rose|plant/i.test(src.name + [].concat(src.material)[0].name) ? 55 : /^tree|jacaranda/i.test(src.name) ? 1e9 : /lamp.*stem/i.test(src.name) ? 35 : 95; outdoorChunks.push(m); }
            (groups.get(rid) || scene).add(m);
        }
        if (pools.length) {   // the warm pool each lantern throws on the paving: one additive decal draw instead of 22 real lights
            const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g2 = cv.getContext('2d'), rg = g2.createRadialGradient(64, 64, 0, 64, 64, 64);
            rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.35, 'rgba(255,255,255,0.45)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g2.fillStyle = rg; g2.fillRect(0, 0, 128, 128);
            const pm = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), color: 0xff9f45, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
            const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(7, 7).rotateX(-Math.PI / 2), pm, pools.length);
            pools.forEach((p, i) => pool.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, 0.03, p.z))); pool.computeBoundingSphere(); pool.name = 'lantern_pools'; pool.renderOrder = 9;
            groups.get('00').add(pool);
        }
    } catch (e) { console.warn('props missing', e.message); }
    for (const [rid, g] of groups) if (rid === '00' || OPEN.has(rid)) winter(g);
    if (q.get('halos') !== '0') for (const g of groups.values()) buildHalos(THREE, g);   // props arrive after the first rooms
    groups.get(CT.room)?.add(buildCoupleTable(THREE, { x: CT.x, z: CT.z, names: opts.gift?.him && opts.gift?.her ? `${opts.gift.him} ♥ ${opts.gift.her}` : '' }));
    // runtime lighting until the lighting contract lands: one warm light per interior room, only near rooms are lit
    // one lamp that cull() moves to the room you are in (ten lamps cost a ten-light loop in every lit shader, even at intensity 0)
    const lamp = new THREE.PointLight(0xffd2a0, 0, 18, 1.6); scene.add(lamp);
    // code palace: four real warm lights sit on the declared fixtures nearest the eye, re-chosen every 0.2 s
    // (a fixed light count: no shader recompiles; unused ones go to intensity 0)
    const FIX = CODE ? Array.from({ length: 4 }, () => { const l = new THREE.PointLight(0xffcf9a, 0, 9, 2); scene.add(l); return l; }) : [], LUX = +(q.get('lux') || 30);
    function placeFixtures() {
        if (!FIX.length) return;
        const px = viewCam ? viewCam.pos[0] : s.player.pos.x, pz = viewCam ? viewCam.pos[2] : s.player.pos.z, list = [];
        for (const [rid, L] of fixtures) if (groups.get(rid)?.visible) for (const f of L) list.push([Math.hypot(f.p[0] - px, f.p[2] - pz) / Math.sqrt(f.power ?? 1), f]);
        list.sort((a, b) => a[0] - b[0]);
        FIX.forEach((l, i) => { const f = list[i]?.[1]; if (!f) { l.intensity = 0; return; } l.position.set(...f.p); l.color.set(f.color || '#ffcf9a'); l.distance = f.dist || 9; l.intensity = (f.power ?? 1) * LUX; });
    }
    const lampAt = Object.fromEntries(raw.rooms.filter(r => !r.open_air && r.id !== '00').map(r => [r.id, { p: [r.centre_three[0], Math.min(r.ceiling - 1, 5.5), r.centre_three[2]], d: Math.max(18, (r.size.diameter || Math.max(...r.size)) * 0.9) }]));
    // ---------------------------------------------------------------- museum: the couple's photos and videos on the memory slots
    // Slot materials are named PHOTO_SLOT_<room>_<n> and the manifest maps each to memory_index 0..11. Empty memories keep
    // the public-domain default art baked into the GLB. Videos are muted until inspected (autoplay rules), then play with sound.
    const videos = new Map();
    // Bigger pictures: every photo slab is re-pivoted on its wall point and scaled to fill its bay (4.2 m between centres,
    // clear wall 1.06..4.78 m), keeping the picture's own aspect, inside a new gold frame built here. Runs before batchStatic.
    const SLOT_MAX = { w: 3.4, h: 2.9 }, MOULD = 0.16, slots = new Map();
    const frameMat = new THREE.MeshBasicMaterial({ name: 'photo_frame', color: 0xcf9f4e, envMap: GOLD_ENV, combine: THREE.MixOperation, reflectivity: 0.4 });
    function layoutSlot(sl, aspect) {
        aspect = Math.min(2.6, Math.max(0.4, aspect || sl.ps.width / sl.ps.height));
        let w = SLOT_MAX.w, h = w / aspect; if (h > SLOT_MAX.h) { h = SLOT_MAX.h; w = h * aspect; }
        sl.pic.scale.set(w / sl.ps.width, h / sl.ps.height, 1);
        const m = MOULD, d = 0.13, bar = (bw, bh, x, y) => new THREE.BoxGeometry(bw, bh, d).translate(x, y, d / 2);
        sl.frame.geometry.dispose();
        sl.frame.geometry = mergeGeometries([bar(w + 2 * m, m, 0, h / 2 + m / 2), bar(w + 2 * m, m, 0, -h / 2 - m / 2), bar(m, h, w / 2 + m / 2, 0), bar(m, h, -w / 2 - m / 2, 0)], false);
    }
    function growFrames(g) {
        g.updateMatrixWorld(true);
        const meshes = []; g.traverse(o => { if (o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material)) meshes.push(o); });
        const box = new THREE.Box3(), c = new THREE.Vector3(), sz = new THREE.Vector3();
        for (const ps of raw.photo_slots || []) {
            if (groups.get(ps.room) !== g || slots.has(ps.id)) continue;
            const P = new THREE.Vector3(...ps.position_three); let pic = null;
            for (const o of meshes) {
                if (!o.parent) continue;
                if (o.material.name === (ps.material || ps.id)) { pic = o; continue; }
                box.setFromObject(o).getCenter(c); if (c.distanceTo(P) > 0.3) continue; box.getSize(sz);
                if (Math.max(sz.x, sz.y, sz.z) < Math.max(ps.width, ps.height) + 0.8) o.removeFromParent();   // the small source frame, replaced below
            }
            if (!pic) continue;
            const yaw = ps.yaw || 0, out = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
            pic.geometry = pic.geometry.clone().applyMatrix4(pic.matrixWorld).translate(-P.x, -P.y, -P.z).rotateY(-yaw);
            pic.removeFromParent(); g.add(pic); pic.position.copy(P).addScaledVector(out, 0.085); pic.quaternion.identity(); pic.rotation.set(0, yaw, 0); pic.scale.set(1, 1, 1);   // in front of the two source frames that are part of the wall mesh
            const frame = new THREE.Mesh(new THREE.BufferGeometry(), frameMat); frame.position.copy(P); frame.rotation.y = yaw; g.add(frame);
            frame.userData.dynamic = pic.userData.dynamic = true;
            const sl = { ps, pic, frame }; slots.set(ps.id, sl); layoutSlot(sl);
        }
    }
    function applyMedia(group) {
        const slotMats = new Map();
        group.traverse(o => { if (o.isMesh && !Array.isArray(o.material) && /^PHOTO_SLOT_/.test(o.material.name)) slotMats.set(o.material.name, o.material); });
        for (const ps of raw.photo_slots || []) {
            if (ps.role !== 'memory' || !Number.isInteger(ps.memory_index)) continue;
            const m = opts.media ? opts.media(ps.memory_index) : null, mat = slotMats.get(ps.material || ps.id);
            if (!m || !mat || !m.url) continue;
            let tex; const sl = slots.get(ps.id);
            if (m.type === 'video') {
                const v = document.createElement('video'); v.src = m.url; v.muted = true; v.loop = true; v.playsInline = true; v.crossOrigin = 'anonymous'; v.preload = 'metadata'; v._p = ps.position_three;
                tex = new THREE.VideoTexture(v); videos.set(ps.memory_index, v); v.addEventListener('loadedmetadata', () => sl && layoutSlot(sl, v.videoWidth / v.videoHeight));
            } else { tex = new THREE.TextureLoader().load(m.url, t => sl && layoutSlot(sl, t.image.width / t.image.height)); }
            tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
            // the photo shows its own colours, sharp and unstretched, not the room's light through the tone curve
            if (sl) sl.pic.material = new THREE.MeshBasicMaterial({ name: mat.name, map: tex, toneMapped: false, side: mat.side });
            else { mat.map = tex; mat.color?.set(0xffffff); mat.emissive?.set(0x000000); mat.needsUpdate = true; }
        }
    }
    const mediaPlayer = { play(i) { const v = videos.get(i); if (v) { v.muted = false; v.currentTime = 0; v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }); } },
        pause(i) { const v = videos.get(i); if (v) v.muted = true; } };   // keeps playing, silent, on the wall

    // static batching: one draw per (material, vertex layout) per room. Rooms are static; only lights and characters move.
    let drawsBefore = 0, drawsAfter = 0;
    function batchStatic(group) {
        group.updateMatrixWorld(true);
        const buckets = new Map(), victims = [];
        group.traverse(o => {
            if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || Array.isArray(o.material) || o.morphTargetInfluences || o.userData.dynamic) return;
            const g = o.geometry, sig = o.material.uuid + '|' + Object.keys(g.attributes).sort().join(',') + '|' + !!g.index;
            (buckets.get(sig) || buckets.set(sig, []).get(sig)).push(o); drawsBefore++;
        });
        for (const list of buckets.values()) {
            if (list.length < 2) { drawsAfter++; continue; }
            const geos = list.map(o => { const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); for (const k of Object.keys(g.morphAttributes)) delete g.morphAttributes[k]; return g; });
            const merged = mergeGeometries(geos, false);
            geos.forEach(g => g.dispose());
            if (!merged) { drawsAfter += list.length; continue; }
            const m = new THREE.Mesh(merged, list[0].material); m.matrixAutoUpdate = false; m.updateMatrix();
            group.add(m); victims.push(...list); drawsAfter++;
        }
        for (const o of victims) o.removeFromParent();
    }
    // (here, after applyMedia and batchStatic exist)
    let done = 0;
    await Promise.all(first.map(id => loadRoom(id).then(() => status(`Өрөө ачаалж байна… ${++done}/${first.length}`, done / first.length * 0.8))));
    // compile every shader now, not when a room first comes into view (that was a multi-second hitch)
    await renderer.compileAsync(scene, camera);
    {   // upload every texture now too (first use of a big texture otherwise stalls the frame it appears in)
        const seen = new Set();
        scene.traverse(o => { for (const m of [].concat(o.material || [])) for (const v of Object.values(m)) if (v && v.isTexture && !seen.has(v)) { seen.add(v); renderer.initTexture(v); } });
    }
    // warm-up: draw once from inside every room so each room's buffers are on the GPU before the player walks in
    // (the first view of a room used to stall 1.8 s on an iGPU). Done at a small size behind the loading screen.
    {
        status('Өрөөнүүдийг бэлдэж байна…');
        const size = renderer.getSize(new THREE.Vector2()), pr = renderer.getPixelRatio();
        renderer.setPixelRatio(1); renderer.setSize(320, 180, false);
        for (const r of manifest.rooms.filter(r => first.includes(r.id))) {
            const sp = r.spawns[0]; if (!sp) continue;
            const keep = new Set([r.id, ...neighbours(manifest, r.id)]);
            for (const [rid, g] of groups) g.visible = keep.has(rid);
            camera.position.set(sp.position[0], sp.position[1] + 1.6, sp.position[2]);
            for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) { camera.rotation.set(0, yaw, 0); renderer.render(scene, camera); }
            await new Promise(res => setTimeout(res, 0));   // keep the page responsive
        }
        renderer.setPixelRatio(pr); renderer.setSize(size.x, size.y, false);
        for (const g of groups.values()) g.visible = true;
    }
    const loadMs = Math.round(performance.now() - t0);

    // ---------------------------------------------------------------- session
    const anchors = ROOMS.flatMap(r => r.anchors).map(sessionAnchor).filter(Boolean).concat(doors.anchors);
    // things you look at: aim at the object itself (photo slot centre, sculpture, letter), not at where you stand
    const objectAt = new Map([...(raw.photo_slots || []).map(p => [p.id, p.position_three]), ...(raw.anchors || []).filter(a => a.position_three).map(a => [a.id, a.position_three])]);
    for (const a of anchors) if (['frame', 'sculpture', 'letter', 'letter_reader'].includes(a.type)) {
        const o = (raw.photo_slots || []).find(p => p.id === a.id)?.position_three || (a.type !== 'frame' && objectAt.get(a.id));
        if (o) a.target = { x: o[0], y: o[1], z: o[2] };
    }
    const sp = start.spawns.find(s => /^SPAWN/.test(s.id)) || start.spawns[0];
    const spawn = { x: sp.position[0], y: sp.position[1], z: sp.position[2], yaw: (sp.yaw * Math.PI) / 180 + Math.PI };
    // the night sky over the grounds: stars, the Milky Way, a full moon low behind the palace, shooting stars (render/sky.js).
    // The sunset map above stays what metals reflect; only the background turns to night.
    const moonDir = new THREE.Vector3(0.45, 0.42, -0.79).normalize();
    const sky = buildSky({ THREE, scene, moonDir, phone }); scene.background = sky.bg;
    // lanterns, fireworks, the aurora, the evening moods and the wish at every festive tree (render/wonders.js)
    const wonders = buildWonders({ THREE, scene, sky, festive, world, phone });
    anchors.push(...wonders.treeAnchors());
    const eyepiece = document.createElement('div');   // the telescope's round field
    eyepiece.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:4;display:none;background:radial-gradient(circle closest-side, rgba(0,0,0,0) 84%, rgba(0,0,0,.92) 96%, #000 100%)';
    document.body.appendChild(eyepiece);
    let teleOn = false;
    const figuresMe = figure(THREE, scene, '#2b2f45', '#e8bfa0'), figuresHer = figure(THREE, scene, '#d9b3c4', '#f1c9a8');
    const s = createSession({ role: (opts.role || q.get('role')) === 'her' ? 'her' : 'him', goTo: async a => { const p = a.approach || a.position, r = p && roomAt(a.position || p); if (r && r.id !== roomAt(s.player.pos)?.id) await travel.go(r, { label: r.name, spawn: { position: [p.x, (a.position || p).y ?? 0, p.z], yaw: ((a.facing || 0) - Math.PI) * 180 / Math.PI } }); }, THREE, renderer, scene, camera, canvas, world, anchors, spawn, gift: opts.gift, media: opts.media, mediaPlayer, activities: [...doors.activities, wonders.activity], wonders,
        sky: { moonDir },
        // inside 3d.html the Le Cœur waiter is the classic one (tuxedo, face, walk); the dinner moves this group and he follows it
        restaurantAssets: window.__classicChars ? { waiter() {
            const g = new THREE.Group(), C = window.__classicChars; g.name = 'waiter';
            const pad = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.004, 0.14), new THREE.MeshStandardMaterial({ color: '#fbf7ee', roughness: 0.6 }));
            pad.position.set(-0.05, 1.12, 0.26); pad.rotation.x = -0.7; pad.visible = false; g.add(pad); g.userData.pad = pad;
            C.follow(C.waiter(), g, scene); return g;
        } } : undefined,
        roomOf: p => roomAt(p)?.id ?? (corridorAt(p) ? null : '00'),
        partnerSpawn: { x: spawn.x + Math.cos(spawn.yaw) * 0.9, z: spawn.z - Math.sin(spawn.yaw) * 0.9 },
        figures: { me: figuresMe, her: figuresHer },
        ui: { state: $('state'), prompt: $('prompt'), debug: $('debug') },
        roomName: p => { const r = roomAt(p); return r ? `${r.id} ${r.name}` : 'гадна / коридор'; },
        map: { rooms: manifest.rooms.filter(r => r.bounds && r.id !== '00').map(r => ({ id: r.id, name: r.name, min: [r.bounds.min[0], r.bounds.min[2]], max: [r.bounds.max[0], r.bounds.max[2]] })) },
        // graphics quality from the HUD settings: a fixed pixel ratio, or auto (the adaptive loop below); LOD stays as loaded
        setQuality: qn => { if (qn === qname || q.has('dpr') || !QUALITY[qn] && qn !== 'auto') return; qname = qn;
            dpr = qn !== 'auto' ? Math.min(QUALITY[qn].dpr, devicePixelRatio) : phone ? Math.min(weak ? 1.25 : 1.5, devicePixelRatio) : fullHD();
            renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false); },
        onFrame: dt => { cull(); adapt(dt); skyFrame(dt); if ((chunkT += dt) > 0.2) { chunkT = 0; placeFixtures(); const pp = s.player.pos; { const here = roomAt(pp)?.id; for (const v of videos.values()) { if (v._p && v._room === undefined) v._room = roomAt({ x: v._p[0], y: v._p[1], z: v._p[2] })?.id ?? null; if (v._room === here) { if (v.paused) v.play().catch(() => {}); } else if (!v.paused && v.muted) v.pause(); } } for (const o of outdoorChunks) o.visible = Math.hypot(o.boundingSphere.center.x - pp.x, o.boundingSphere.center.z - pp.z) - o.boundingSphere.radius < o.userData.far; } doors.update(dt, s); festive?.update(dt, s.player.pos); wonders.update(dt, skyOpen); couple.update(dt, s); window.__classicChars?.tick(dt); if (viewCam) applyView(); } });
    const couple = attachCouple({ THREE, figures: { me: figuresMe, her: figuresHer }, camera, look: opts.gift?.look || {}, localRole: (opts.role || q.get('role')) === 'her' ? 'her' : 'him' });
    // look-dev: put the camera exactly where a Blender render camera stood (art/blender/out/plan/cameras_three.json) to compare
    // the web room with the render side by side: __world.view('CAM_R1') or ?cam=CAM_R1; __world.view(null) gives control back
    let viewCam = null;
    function applyView() {
        const c = viewCam, aspect = camera.aspect;
        camera.position.set(...c.pos); camera.up.set(...c.up); camera.lookAt(c.pos[0] + c.fwd[0], c.pos[1] + c.fwd[1], c.pos[2] + c.fwd[2]);
        camera.fov = 2 * Math.atan(Math.tan(c.fov_h_deg * Math.PI / 360) / aspect) * 180 / Math.PI; camera.updateProjectionMatrix();
        camera.layers.disable(1); figuresMe.g.visible = figuresHer.g.visible = false;   // the render cameras show empty rooms
    }
    async function view(name) {
        if (!name) { viewCam = null; figuresMe.g.visible = figuresHer.g.visible = true; camera.up.set(0, 1, 0); camera.fov = 70; camera.updateProjectionMatrix(); return; }
        const cams = await fetch(WORLD.replace(/[^/]*$/, 'plan/cameras_three.json')).then(r => r.json());
        viewCam = cams[name]; if (!viewCam) throw new Error('no camera ' + name);
        Object.assign(s.player.pos, { x: viewCam.pos[0], y: viewCam.pos[1] - 1.6, z: viewCam.pos[2] });   // culling follows the player
    }
    if (q.get('cam')) view(q.get('cam')).catch(e => console.warn(e.message));
    // adaptive resolution: watch the frame time; step the pixel ratio down fast when slow, up slowly when there is room
    const STEPS = [0.6, 0.7, 0.8, 0.9, 1, 1.25, 1.5, 1.75, 2].filter(v => phone ? v <= devicePixelRatio + 1e-6 : v >= 1 && v <= fullHD() + 1e-6);   // desktop never drops under native sharpness
    if (!phone && !STEPS.includes(fullHD())) STEPS.push(fullHD());
    let win = [], since = 0;
    function adapt(dt) {
        if (qname !== 'auto' || q.has('dpr')) return;
        if (dt > 0.25 || document.hidden) return;   // a throttled or hidden tab says nothing about the GPU
        win.push(dt * 1000); since += dt; if (win.length > 90) win.shift();
        if (since < 2 || win.length < 60) return;
        const sorted = [...win].sort((a, b) => a - b), p90 = sorted[Math.floor(sorted.length * 0.9)];
        let i = STEPS.findIndex(v => v >= dpr - 1e-6); if (i < 0) i = STEPS.length - 1;
        if (p90 > 36 && i > 0) i--; else if (p90 < 18 && i < STEPS.length - 1 && STEPS[i + 1] <= 2) i++; else return;   // adapt() steps back down when slow
        dpr = STEPS[i]; renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false); since = 0; win = [];
    }

    // the sky each frame; through the telescope the room is hidden and the view narrows onto the moon and the stars round it
    const EXPOSURE = renderer.toneMappingExposure, teleDir = moonDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.055).add(new THREE.Vector3(0, 0.04, 0)).normalize();
    function skyFrame(dt) {
        const ra = s.runner.active, tele = ra?.phase === 'active' && ra.act.id === 'telescope';
        if (tele !== teleOn) { teleOn = tele; eyepiece.style.display = tele ? 'block' : 'none';
            if (tele) { for (const g of groups.values()) g.visible = false; scene.background = sky.bg; renderer.toneMappingExposure = EXPOSURE; } else lastRoom = undefined; }   // leaving: cull() puts the rooms back
        if (tele) { camera.fov = 9.5; camera.updateProjectionMatrix(); camera.up.set(0, 1, 0); camera.lookAt(camera.position.clone().add(teleDir)); }
        if (sky.update(dt, camera, { out: skyOpen, tele, dir: teleDir, pixelRatio: renderer.getPixelRatio(), viewH: innerHeight }) ) { s.say('Сүүлт од! Хүслээ шивнээрэй ✦', 3.5); s.audio?.play?.('chime'); }
    }
    // room culling: draw the room you are in and its door neighbours (outside: every room's baked shell)
    const INDOOR = new THREE.Color(0x1a1210);
    // what of a room can be seen from the grounds: walls, trim, gold, windows, glass. Its furniture, rugs, books and pictures
    // (a third of the draws) are behind the walls
    const OUTER = /marble|gold|window|glass|plaster|S5_wall|S5_trim|dado|skylight/i;   // gold: the dome ribs and the capitals outside
    let FRONT = null;
    function cull() {
        const r = roomAt(s.player.pos);
        // in a corridor: keep the rooms at both ends; outside: the grounds and the entrance only
        const cor = r ? null : corridorAt(s.player.pos);
        const id = r ? r.id : cor ? cor.id : 'outside';
        if (id === lastRoom) return; lastRoom = id;
        const far = r ? OPEN.has(r.id) : !cor; if (festive) festive.out = far;   // outside, garden or terrace: the whole palace is in view
        skyOpen = far || !!cor && (OPEN.has(cor.from) || OPEN.has(cor.to));   // a corridor out to the garden or terrace looks at the night sky through its open end
        if (scene.background) { scene.userData.sky ??= scene.background; scene.background = skyOpen ? scene.userData.sky : INDOOR; }
        // night outside: the grounds and the palace walls a little darker and cooler under the moon (lights only: no shader change)
        renderer.toneMappingExposure = far ? EXPOSURE * 0.62 : EXPOSURE; hemi.color.set(far ? '#b9c6ec' : HEMI_IN); hemi.intensity = far ? 0.6 : HEMI_K; if (scene.environment) scene.environmentIntensity = far ? ENV_OUT : ENV_IN;   // inside, openings read as a dim passage instead of a hole to the sky
        // inside a room only that room is drawn (windows show the sky, not the palace); a corridor keeps its two ends and the
        // exterior group, where the corridors themselves live
        // outside the palace itself must stand there: every room already loaded shows its walls and roof (no interior), and the
        // rest arrive one at a time in the background while you are out on the grounds
        let got = []; try { got = [...warmed]; } catch (e) { }
        isFar = far; if (far) streamShells();
        const keep = far ? new Set(['00', ...OPEN, ...got, ...shelled]) : new Set(r ? [r.id, ...(CODE ? neighbours(manifest, r.id).flatMap(n => [n, ...neighbours(manifest, n)]) : [])] : ['00', cor.from, cor.to]);
        if (CODE && !far && r && [...keep].some(k => k === '00' || OPEN.has(k))) { skyOpen = true; if (scene.background) scene.background = scene.userData.sky; }   // open arches and French doors look out at the night
        const ring1 = new Set(r && CODE ? [r.id, ...neighbours(manifest, r.id)] : []);   // rooms seen two doorways away keep their walls and furniture but not the New Year dressing (draw calls)
        // code palace, outside: rooms with a door or glazed doors onto the grounds keep their interior, so doorways show the room (the entrance hall keeps its New Year dressing too)
        FRONT ??= new Set(CODE ? manifest.rooms.filter(x => x.id !== '00' && !OPEN.has(x.id) && neighbours(manifest, x.id).some(n => n === '00' || OPEN.has(n))).map(x => x.id) : []);
        for (const [rid, g] of groups) {
            g.visible = keep.has(rid);
            const thin = far && !warmed.has(rid);   // seen only from outside so far: the small texture copies
            if (rid !== '00' && !OPEN.has(rid)) g.traverse(o => { if (!o.isMesh) return; o.visible = !far || (CODE ? !!o.userData.shell || FRONT.has(rid) && (o.name !== 'festive' || rid === '01') : !!o.geometry.attributes.uv1 && OUTER.test([].concat(o.userData.full || o.material)[0].name)); if (o.userData.lite) o.material = thin ? o.userData.lite : o.userData.full; if (CODE && !far && r && o.name === 'festive') o.visible = ring1.has(rid); });   // from outside: baked walls and roofs only, no interior props
        }
        for (const rid of keep) if (groups.has(rid) && (!far || rid === '00' || OPEN.has(rid))) loadRoom(rid).then(() => warm(rid));   // walked faster than the streaming: load it now (outside, shells stream below)
        // never toggle light.visible: a changed light count recompiles every shader (a 7 s stall on an iGPU)
        const lid = r && !far ? r.id : cor ? cor.to : null, L = lampAt[lid];
        if (L) { lamp.position.set(...L.p); lamp.distance = L.d; lamp.intensity = baked.has(lid) ? 15 : 60; } else lamp.intensity = 0;   // baked rooms: the lamp only lifts the small props a little
    }

    // Outside, a room is only its walls and roof seen from 20 m and more: it is drawn with 256 px copies of its textures. The
    // full set (30-60 megapixels a room) used to go to the GPU on stepping out, in 100-370 ms stalls; it now goes up when you
    // walk into the room (doors and the travel veil warm it).
    const shelled = new Set(), LITE = 256, liteOf = new Map();
    function liteTex(t) {
        const im = t.image; if (!im || !(Math.max(im.width, im.height) > LITE)) return t;
        let l = liteOf.get(t); if (l) return l;
        const k = LITE / Math.max(im.width, im.height), cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(im.width * k)); cv.height = Math.max(1, Math.round(im.height * k));
        cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
        l = t.clone(); l.source = new THREE.Source(cv); l.needsUpdate = true; liteOf.set(t, l); return l;   // clone keeps flipY, uv channel, colour space; a new source keeps the original's image
    }
    async function thinShell(g) {
        const meshes = []; g.traverse(o => { if (o.isMesh && o.geometry.attributes.uv1 && !o.userData.lite) meshes.push(o); });
        for (const [i, o] of meshes.entries()) {
            const ms = [].concat(o.material).map(m => { const c = m.clone(); for (const [k, v] of Object.entries(m)) if (v && v.isTexture) c[k] = liteTex(v); return c; });
            o.userData.full = o.material; o.userData.lite = Array.isArray(o.material) ? ms : ms[0];
            if (i % 12 === 11) await new Promise(r => setTimeout(r, 0));   // a few textures per task
        }
    }
    function streamShells() {
        shellJob ||= (async () => {
            try { const p = s.player.pos, near = [...groups.keys()].sort((a, b) => Math.hypot(centre(a)[0] - p.x, centre(a)[1] - p.z) - Math.hypot(centre(b)[0] - p.x, centre(b)[1] - p.z));   // nearest first
                for (const id of near) { if (!isFar) break; if (warmed.has(id) || shelled.has(id)) continue; await loadRoom(id); await thinShell(groups.get(id)); shelled.add(id); lastRoom = undefined; await new Promise(r => setTimeout(r, 150)); } }
            catch (e) { console.warn('shells', e.message); } finally { shellJob = null; }
        })();
    }
    for (const [b, f] of [['b-sit', s.interact], ['b-hold', () => s.toggleHold()], ['b-pair', s.pairShot], ['b-back', s.back]]) $(b).onclick = () => { f(); canvas.focus(); };
    addEventListener('keydown', e => { if (e.code === 'F3') { e.preventDefault(); $('debug').hidden = !$('debug').hidden; } });
    function resize() { if (!phone && qname === 'auto' && !q.has('dpr')) { dpr = Math.min(dpr, fullHD()); renderer.setPixelRatio(dpr); } renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
    addEventListener('resize', resize); resize();
    // map travel: tap the minimap, tap a room, the screen fades out, you both arrive at its entrance, it fades back in
    const travel = (() => {
        const veil = document.createElement('div'); veil.style.cssText = 'position:fixed;inset:0;background:#0d0a10;opacity:0;pointer-events:none;transition:opacity .35s ease;z-index:20;' +
            'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;color:#f3e9dc;font:500 18px Georgia,serif;letter-spacing:.06em';
        veil.setAttribute('role', 'status'); veil.setAttribute('aria-live', 'polite');
        const veilName = document.createElement('div'), veilBar = document.createElement('div'), veilFill = document.createElement('div');
        veilBar.style.cssText = 'width:min(60vw,260px);height:3px;border-radius:2px;background:rgba(201,164,106,.25);overflow:hidden';
        veilFill.style.cssText = 'height:100%;width:0;background:#c9a46a;transition:width .3s ease';
        veilBar.append(veilFill); veil.append(veilName, veilBar);
        const sheet = document.createElement('div'); sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', 'Өрөө рүү очих');
        sheet.style.cssText = 'position:fixed;inset:0;z-index:19;background:rgba(13,10,16,.82);backdrop-filter:blur(6px);display:none;flex-direction:column;align-items:center;justify-content:center;gap:14px;font:15px system-ui;color:#f3e9dc';
        const plan = document.createElement('div'); plan.style.cssText = 'position:relative;width:min(92vw,560px);aspect-ratio:1';
        const hint = document.createElement('p'); hint.textContent = 'Очих өрөөгөө сонгоорой'; hint.style.margin = '0';
        const close = document.createElement('button'); close.textContent = 'Хаах'; close.style.cssText = 'padding:10px 22px;border-radius:22px;border:1px solid #c9a46a;background:none;color:inherit;font:inherit';
        sheet.append(hint, plan, close); document.body.append(sheet, veil);
        const rooms = manifest.rooms.filter(r => r.bounds && r.id !== '00' && r.spawns?.length);
        const xs = rooms.flatMap(r => [r.bounds.min[0], r.bounds.max[0]]), zs = rooms.flatMap(r => [r.bounds.min[2], r.bounds.max[2]]);
        const x0 = Math.min(...xs), z0 = Math.min(...zs), span = Math.max(Math.max(...xs) - x0, Math.max(...zs) - z0) || 1, pc = v => (v / span * 100).toFixed(2) + '%';
        for (const r of rooms) {
            const b = document.createElement('button'), { min, max } = r.bounds;
            b.textContent = b.title = ROOM_NAMES_MN[r.id] || r.name || r.id;
            // centred on the room and never smaller than its name: small rooms used to cut their labels off
            b.style.cssText = `position:absolute;left:${pc((min[0] + max[0]) / 2 - x0)};top:${pc((min[2] + max[2]) / 2 - z0)};transform:translate(-50%,-50%);width:max(${pc(max[0] - min[0])},86px);height:max(${pc(max[2] - min[2])},48px);` +
                'border-radius:8px;border:1px solid rgba(201,164,106,.7);background:rgba(36,26,32,.92);color:inherit;font:11.5px/1.2 system-ui;padding:3px';
            b.onclick = () => go(r); plan.append(b);
        }
        const open = () => { if (s.player.seat) return s.say?.('Эхлээд босоорой'); document.exitPointerLock?.(); sheet.style.display = 'flex'; };
        close.onclick = () => { sheet.style.display = 'none'; };
        async function go(r, o = {}) {   // o: { label, spawn } from the rotunda doors; the map passes nothing
            sheet.style.display = 'none';
            const cold = !warmed.has(r.id);   // a room that is already loaded and compiled swaps in the same frame: no veil, no wait
            if (cold) { veilName.textContent = o.label || ROOM_NAMES_MN[r.id] || r.name || ''; veilFill.style.width = '12%'; veil.style.transition = 'opacity .1s'; veil.style.opacity = '1';
                // the bar follows the real work: download and build the room, then compile and upload it
                await loadRoom(r.id).then(() => { veilFill.style.width = '70%'; return warm(r.id); }); veilFill.style.width = '100%'; }
            const sp = (typeof o.spawn === 'object' && o.spawn) || (o.spawn && r.spawns.find(x => x.id === o.spawn)) || r.spawns.find(x => /^door_to_/.test(x.id)) || r.spawns.find(x => /^SPAWN/.test(x.id)) || r.spawns[0], yaw = (sp.yaw * Math.PI) / 180 + Math.PI;
            Object.assign(s.player.pos, { x: sp.position[0], y: sp.position[1], z: sp.position[2] }); s.player.yaw = yaw;
            if (!s.online) { Object.assign(s.companion.pos, { x: sp.position[0] + Math.cos(yaw) * 0.9, y: sp.position[1], z: sp.position[2] - Math.sin(yaw) * 0.9 }); s.companion.yaw = yaw; }
            if (cold) requestAnimationFrame(() => requestAnimationFrame(() => { veil.style.opacity = '0'; }));   // two frames: the new room is drawn before the fade-in
        }
        const mini = document.querySelector('.hud-map');
        if (mini) { mini.style.cursor = 'pointer'; mini.setAttribute('role', 'button'); mini.setAttribute('aria-label', 'Газрын зураг — дарж өрөө рүү очих'); mini.tabIndex = 0;
            mini.addEventListener('click', open); mini.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') open(); }); }
        addEventListener('keydown', e => { if (e.code === 'KeyM' && !e.target.closest?.('input,textarea')) sheet.style.display === 'none' ? open() : (sheet.style.display = 'none'); });
        return { open, go };
    })();
    loading.done();
    s.loop.run(window);
    // stream the other rooms in, nearest first; one at a time so the frame rate and the network stay free for the player
    const warmed = new Set(first);
    async function warm(id) { if (warmed.has(id)) return; warmed.add(id);
        const g = groups.get(id); await renderer.compileAsync(g, camera).catch(() => {});
        g.traverse(o => { for (const m of [].concat(o.material || [])) for (const v of Object.values(m)) if (v && v.isTexture) renderer.initTexture(v); }); }
    (async () => {
        const [sx, sz] = centre(start.id);
        const rest = [...groups.keys()].filter(id => !first.includes(id)).sort((a, b) => Math.hypot(...centre(a).map((v, i) => v - [sx, sz][i])) - Math.hypot(...centre(b).map((v, i) => v - [sx, sz][i])));
        if (q.get('stream') !== '1') return;   // off by default: rooms load when you go to them (the travel veil), never all at once
        for (const id of rest) { await loadRoom(id); await warm(id); await new Promise(r => setTimeout(r, 50)); }
        api.stats.streamedMB = +(bytes / 1048576).toFixed(1); api.stats.streamMs = Math.round(performance.now() - t0);
    })();
    // multiplayer: ?net=peer|local&room=<8 digits>&role=him|her&host=1  (local = two tabs on this machine)
    {
        const u = new URLSearchParams(location.search);
        if (u.get('net')) s.connect({ transport: u.get('net') === 'local' ? 'local' : 'peer', role: u.get('role') === 'her' ? 'her' : 'him',
            host: u.has('host'), fault: u.get('netfault') ? (([l, j, p]) => ({ latency: +l || 0, jitter: +j || 0, loss: +p || 0 }))(u.get('netfault').split(',')) : null,
            room: roomId(u.get('slug') || 'engine-demo', (u.get('room') || '').replace(/\D/g, '').slice(0, 8) || '00000000') });
    }
    const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
    const api = { get dpr() { return dpr; }, quality: qname, s, view, camera, renderer, scene, travel, manifest, roomAt, groups, stats: { loadMs, assetWorkarounds, drawsBefore, drawsAfter, megabytes: +(bytes / 1048576).toFixed(1), baked: [...baked], props: propCount, colliders: world.boxes.length + world.tris.length, anchors: anchors.length, heapMB: mem } };
    console.info('palace loaded', api.stats);
    wonders.bind(s); s.onExtra = d => wonders.onRemote(d);   // the page may wrap onExtra for its own extras (3d.html: jukebox, voices)
    api.connect = (code, host) => s.connect({ transport: 'peer', role: (opts.role || q.get('role')) === 'her' ? 'her' : 'him', host: !!host, room: roomId(opts.slug || 'engine-demo', String(code).replace(/\D/g, '').slice(0, 8)) });
    if (AUDIT) api.audit = AUDIT;
    // photo camera: stand at pos looking along fwd (figures hidden); __world.view(null) gives control back
    api.shot = (pos, fwd, fov = 100) => { viewCam = { pos, fwd, up: [0, 1, 0], fov_h_deg: fov }; Object.assign(s.player.pos, { x: pos[0], y: 0, z: pos[2] }); };
    api.doors = doors.doors; api.wonders = wonders; api.festive = festive;
    window.__world = api;
    return api;

}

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
import { createDoors, ROOM_NAMES_MN } from './gameplay/doors.js';
import { COUPLE_TABLE, buildCoupleTable } from './gameplay/couple-table.js';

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
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: !weak, powerPreference: 'high-performance' });
    // quality presets: ?quality=low|medium|high|ultra|auto (default auto). auto starts at medium and adapts the render
    // resolution to hold the frame time (target 30 FPS on weak GPUs, 60 where there is headroom).
    const QUALITY = { low: { dpr: 0.75, lod: '1' }, medium: { dpr: 1, lod: '0' }, high: { dpr: 1.5, lod: '0' }, ultra: { dpr: 2, lod: '0' } };
    let qname = opts.quality || q.get('quality') || 'auto'; const preset = QUALITY[qname] || QUALITY.medium;
    let dpr = Math.min(q.has('dpr') ? +q.get('dpr') : qname === 'auto' && phone ? (weak ? 1.25 : 1.5) : preset.dpr, devicePixelRatio);
    renderer.setPixelRatio(dpr);
    renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = +(q.get('exposure') || 0.84); renderer.outputColorSpace = THREE.SRGBColorSpace;   // as the Blender renders: AgX, exposure -0.25
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight('#ffe9f0', '#40303a', 0.9));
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
        if (q.get('env') !== '0') { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(t).texture; pm.dispose(); scene.environmentIntensity = +(q.get('env') || 1); }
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
    const [raw, web] = await Promise.all([fetch(WORLD).then(r => r.json()), fetch(BASE + 'web_manifest.json').then(r => r.ok ? r.json() : { rooms: {} })]);
    {   // the couple's own table in the restaurant centre (gameplay/couple-table.js): two paired dine seats, a collider, two chairs; the room spawn moves to its door
        const { room, x, z, seat } = COUPLE_TABLE, id = s => `SEAT_DineCouple_${s < 0 ? 0 : 1}`;
        const seatAt = s => ({ id: id(s), version: '1.2', kind: 'seat', room, partner: id(-s), table: 'DINE_TableCouple', position: [x + s * seat, -z, 0.47], position_three: [x + s * seat, 0.47, z],
            yaw: s < 0 ? 0 : Math.PI, facing_three: [-s, 0, 0], approach_three: [x + s * (seat - 0.65), 0, z], contact: { hips_three: [x + s * seat, 0.47, z], hands_three: [x + s * (seat - 0.44), 0.87, z] } });
        raw.anchors = [...(raw.anchors || []).filter(a => a.id !== 'SPAWN_08'), seatAt(-1), seatAt(1)];
        raw.rooms.find(r => r.id === room)?.collision?.push({ room, kind: 'furniture', name: 'DINE_TableCouple', min: [x - 0.66, 0, z - 0.66], max: [x + 0.66, 0.78, z + 0.66], obb: { center: [x, 0.39, z], half_extents: [0.66, 0.39, 0.66], yaw: 0 } });
        for (const s of [-1, 1]) web.rooms?.[room]?.props?.push({ asset: 'dining_chair_02', node: `COUPLE_Chair_${s}`, position_three: [x + s * seat, 0, z], yaw: s < 0 ? Math.PI / 2 : Math.PI * 1.5, scale: 1, offset_three: [0, 0.001, -0.043] });
    }
    const { manifest, errors, warnings } = fromBlenderWorld(raw);
    if (errors.length) console.warn('world manifest contract breaks', errors);
    if (warnings.length) console.info('world manifest adapter notes', warnings);

    // ---------------------------------------------------------------- collision: rooms, corridors, exterior
    const world = new CollisionWorld({ cell: 2 });
    const ROOMS = manifest.rooms.filter(r => r.id !== '00');
    const OPEN = new Set(raw.rooms.filter(r => r.open_air && r.id !== '00').map(r => r.id));   // garden, lake terrace: the palace is in view from there
    for (const r of manifest.rooms) manifestCollisionToWorld(r, world);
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
    const groups = new Map(), baked = new Set(), loaded = new Map(); let lastRoom;
    for (const r of manifest.rooms) { const g = new THREE.Group(); g.name = 'room_' + r.id; groups.set(r.id, g); scene.add(g); }
    const lmIndex = q.get('lm') === '0' ? {} : await fetch(`${BASE}lightmaps/index.json`).then(r => r.ok ? r.json() : {}).catch(() => ({}));
    const NODE_COLOUR = { Dark_Walnut: [0.1375, 0.0675, 0.034], Burgundy_Velvet: [0.285, 0.024, 0.048], leaf: [0.045, 0.12, 0.035], S5_trim_cream: [0.823, 0.774, 0.676], S5_wall_08: [0.137, 0.028, 0.039] };   // mix/ramp averages read from the .blend (linear): node colours export as white
    function tame(m) {   // idempotent; baked MeshBasic surfaces are skipped
        if (!m.isMeshStandardMaterial) return m;
        if (m.sheen) m.sheen = 0;                                                   // white fuzz turned the red velvet grey
        if (m.transmission) { m.transmission = 0; m.transparent = true; m.opacity = Math.min(m.opacity, 0.55); m.depthWrite = false; }   // an extra full-scene pass per glass
        if (NODE_COLOUR[m.name] && !m.map && m.color.getHex() === 0xffffff) m.color.setRGB(...NODE_COLOUR[m.name]);
        if (/flame/i.test(m.name) && m.map) { m.emissive.set(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = 2; }
        if (/^(lamps_classic_chandelier|Chandelier_02_bulb)/.test(m.name)) { m.emissive.set(0xffd2a0); m.emissiveIntensity = 1.6; }
        if (m.metalness > 0.5 && m.roughness === 1 && !m.roughnessMap) m.roughness = 0.35;
        m.needsUpdate = true; return m;
    }
    // rotunda doors into the wings (gameplay/doors.js): built here so the shader warm-up compiles them; travel is defined
    // further down and the doors only call it once the game runs
    const doors = createDoors({ THREE, merge: g => mergeGeometries(g, false), manifest, group: groups.get('02'), go: (r, o) => travel.go(r, o) });
    async function bakedRoom(id, meta) {
        const [gl, tex] = await Promise.all([glb(`${BASE}lightmaps/${meta.glb}`), new THREE.TextureLoader().loadAsync(`${BASE}lightmaps/${meta.lightmap}`)]);
        const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        const alb = meta.albedo ? await new THREE.TextureLoader().loadAsync(`${BASE}lightmaps/${meta.albedo}`) : null;   // baked surface colour: node-made Blender colours do not export
        if (alb) { alb.flipY = false; alb.channel = meta.uv ?? 1; alb.colorSpace = THREE.SRGBColorSpace; alb.anisotropy = aniso; }
        tex.flipY = false; tex.channel = meta.uv ?? 1; tex.colorSpace = meta.colorspace === 'srgb' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        const gain = (meta.intensity ?? 1) * +(q.get('lmgain') || 1.35);   // 1.35: matches the Blender render CAM_R1 under AgX at exposure 0.84
        gl.scene.traverse(o => {
            if (!o.isMesh || !o.geometry.attributes.uv1) return;            // small props have no atlas UVs: they keep their lit material
            const mats = [].concat(o.material).map(m => {
                if (m.map) m.map.anisotropy = aniso;   // tiled marble/parquet seen at grazing angles
                if (/^PHOTO_SLOT_/.test(m.name)) return m;
                if (m.metalness > 0.5 && !(m.emissiveIntensity > 0 && m.emissive.getHex())) { if (m.roughness === 1 && !m.roughnessMap) m.roughness = 0.35; return m; }   // node-made gold roughness exports as 1                    // gold and brass have no diffuse light to bake: they stay shiny, lit by the sky map          // the couple's photos keep their own material
                const atlas = alb && !m.map && !m.transparent && !(m.transmission > 0);
                const b = new THREE.MeshBasicMaterial({ name: m.name, color: (m.color && !atlas ? m.color.clone() : new THREE.Color(1, 1, 1)).multiplyScalar(gain),
                    map: atlas ? alb : m.map || null, lightMap: tex, lightMapIntensity: Math.PI, transparent: !!m.transparent, opacity: m.opacity ?? 1, alphaTest: m.alphaTest || 0, side: m.side });
                if (m.emissive && m.emissiveIntensity > 0 && m.emissive.getHex() && (m.emissiveMap || m.map || !atlas)) {   /* node-made glow (stars, sky windows) is in the colour atlas instead */ b.lightMap = null; b.map = m.emissiveMap || m.map || null; b.color = m.emissive.clone().multiplyScalar(Math.max(1, m.emissiveIntensity)); }   // lamps, screens and the starry ceiling glow with their own texture
                return b;
            });
            o.material = mats.length === 1 ? mats[0] : mats;
        });
        baked.add(id); return gl;
    }
    function loadRoom(id) {
        if (!loaded.has(id)) loaded.set(id, (async () => {
            const g = groups.get(id); let gl = null;
            if (lmIndex[id]) try { gl = await bakedRoom(id, lmIndex[id]); } catch (e) { console.warn('lightmap', id, e.message); }
            if (!gl) try { gl = await glb(`${BASE}room_${id}_lod${LOD}.glb`); } catch (e) { console.warn('room missing', id, e.message); return; }
            gl.scene.traverse(o => { if (o.isMesh) [].concat(o.material).forEach(tame); });
            g.add(gl.scene); applyMedia(g); if (!q.has('nobatch')) batchStatic(g); lastRoom = undefined;   // re-run cull so a late room gets the right prop visibility
        })());
        return loaded.get(id);
    }
    const centre = id => { const b = manifest.rooms.find(r => r.id === id)?.bounds; return b ? [(b.min[0] + b.max[0]) / 2, (b.min[2] + b.max[2]) / 2] : [0, 0]; };
    const start = manifest.rooms.find(r => r.id === q.get('room')) || manifest.rooms.find(r => r.id === manifest.defaultRoom);   // ?room= is also the 8-digit together code
    const first = [...new Set([start.id, ...neighbours(manifest, start.id), ...(start.id === '01' ? ['00'] : [])])];
    let propCount = 0;
    try {
        status('Тавилга ачаалж байна…');
        const props = await glb(BASE + 'props_shared.glb'), byAsset = {};
        props.scene.traverse(o => { const id = o.userData?.asset_id; if (id) (byAsset[id] ||= []).push(o); });
        // every copy of a prop in a room shares one GPU mesh: one InstancedMesh per (room, mesh part)
        const inst = new Map();   // rid|mesh uuid -> { mesh, matrices[] }
        for (const [rid, room] of Object.entries(web.rooms || {})) for (const p of room.props || []) {
            const parts = byAsset[p.asset]; if (!parts) continue;
            if (/jacaranda|shrub/.test(p.asset) && q.get('trees') === '0') continue;   // web_lite trees are cut to ~4k triangles (tools_js/lite_trees.mjs)
            const g = new THREE.Group(); g.position.set(...p.position_three); g.rotation.y = p.yaw; g.scale.setScalar(p.scale);
            const off = new THREE.Vector3(...(p.offset_three || [0, 0, 0]));
            for (const part of parts) { const c = part.clone(); c.position.sub(off); g.add(c); }
            g.updateMatrixWorld(true);
            g.traverse(o => { if (!o.isMesh) return; const k = rid + '|' + o.geometry.uuid + '|' + [].concat(o.material).map(m => m.uuid).join();
                (inst.get(k) || inst.set(k, { rid, src: o, matrices: [] }).get(k)).matrices.push(o.matrixWorld.clone()); });
            propCount++;
        }
        for (const { rid, src, matrices } of inst.values()) {
            let geo = src.geometry;
            if (Object.keys(geo.morphAttributes).length) { geo = geo.clone(); geo.morphAttributes = {}; }   // props never morph; leftover shape keys break instancing
            [].concat(src.material).forEach(tame);
            const m = new THREE.InstancedMesh(geo, src.material, matrices.length);
            matrices.forEach((x, i) => m.setMatrixAt(i, x)); m.computeBoundingSphere(); m.name = src.name;
            (groups.get(rid) || scene).add(m);
        }
    } catch (e) { console.warn('props missing', e.message); }
    groups.get(COUPLE_TABLE.room)?.add(buildCoupleTable(THREE, { names: opts.gift?.him && opts.gift?.her ? `${opts.gift.him} ♥ ${opts.gift.her}` : '' }));
    // runtime lighting until the lighting contract lands: one warm light per interior room, only near rooms are lit
    const lights = new Map();
    for (const r of raw.rooms) {
        if (r.open_air || r.id === '00') continue;
        const l = new THREE.PointLight(0xffd2a0, 60, Math.max(18, (r.size.diameter || Math.max(...r.size)) * 0.9), 1.6);
        l.position.set(r.centre_three[0], Math.min(r.ceiling - 1, 5.5), r.centre_three[2]); scene.add(l); lights.set(r.id, l);
    }
    // ---------------------------------------------------------------- museum: the couple's photos and videos on the memory slots
    // Slot materials are named PHOTO_SLOT_<room>_<n> and the manifest maps each to memory_index 0..11. Empty memories keep
    // the public-domain default art baked into the GLB. Videos are muted until inspected (autoplay rules), then play with sound.
    const videos = new Map();
    function applyMedia(group) {
        const slotMats = new Map();
        group.traverse(o => { if (o.isMesh && !Array.isArray(o.material) && /^PHOTO_SLOT_/.test(o.material.name)) slotMats.set(o.material.name, o.material); });
        for (const ps of raw.photo_slots || []) {
            if (ps.role !== 'memory' || !Number.isInteger(ps.memory_index)) continue;
            const m = opts.media ? opts.media(ps.memory_index) : null, mat = slotMats.get(ps.material || ps.id);
            if (!m || !mat || !m.url) continue;
            let tex;
            if (m.type === 'video') {
                const v = document.createElement('video'); v.src = m.url; v.muted = true; v.loop = true; v.playsInline = true; v.crossOrigin = 'anonymous'; v.preload = 'metadata';
                tex = new THREE.VideoTexture(v); videos.set(ps.memory_index, v);
            } else { tex = new THREE.TextureLoader().load(m.url); }
            tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false;
            mat.map = tex; mat.color?.set(0xffffff); mat.emissive?.set(0x000000); mat.needsUpdate = true;
        }
    }
    const mediaPlayer = { play(i) { const v = videos.get(i); if (v) { v.muted = false; v.currentTime = 0; v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }); } },
        pause(i) { const v = videos.get(i); if (v) { v.pause(); v.muted = true; } } };

    // static batching: one draw per (material, vertex layout) per room. Rooms are static; only lights and characters move.
    let drawsBefore = 0, drawsAfter = 0;
    function batchStatic(group) {
        group.updateMatrixWorld(true);
        const buckets = new Map(), victims = [];
        group.traverse(o => {
            if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || Array.isArray(o.material) || o.morphTargetInfluences) return;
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
    // the moon the observatory telescope looks at (also visible from the terrace and gardens)
    const moonDir = new THREE.Vector3(0.35, 0.72, -0.6).normalize();
    { const moon = new THREE.Mesh(new THREE.SphereGeometry(7, 32, 16), new THREE.MeshBasicMaterial({ color: 0xfff3d6, fog: false }));
      moon.position.copy(moonDir).multiplyScalar(320); scene.add(moon);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xffe9c0, transparent: true, opacity: 0.25, depthWrite: false }));
      halo.scale.setScalar(40); halo.position.copy(moon.position); scene.add(halo); }
    const figuresMe = figure(THREE, scene, '#2b2f45', '#e8bfa0'), figuresHer = figure(THREE, scene, '#d9b3c4', '#f1c9a8');
    const s = createSession({ THREE, renderer, scene, camera, canvas, world, anchors, spawn, gift: opts.gift, media: opts.media, mediaPlayer, activities: doors.activities,
        sky: { moonDir },
        roomOf: p => roomAt(p)?.id ?? (corridorAt(p) ? null : '00'),
        partnerSpawn: { x: spawn.x + Math.cos(spawn.yaw) * 0.9, z: spawn.z - Math.sin(spawn.yaw) * 0.9 },
        figures: { me: figuresMe, her: figuresHer },
        ui: { state: $('state'), prompt: $('prompt'), debug: $('debug') },
        roomName: p => { const r = roomAt(p); return r ? `${r.id} ${r.name}` : 'гадна / коридор'; },
        map: { rooms: manifest.rooms.filter(r => r.bounds && r.id !== '00').map(r => ({ id: r.id, name: r.name, min: [r.bounds.min[0], r.bounds.min[2]], max: [r.bounds.max[0], r.bounds.max[2]] })) },
        // graphics quality from the HUD settings: a fixed pixel ratio, or auto (the adaptive loop below); LOD stays as loaded
        setQuality: qn => { if (qn === qname || q.has('dpr') || !QUALITY[qn] && qn !== 'auto') return; qname = qn;
            if (qn !== 'auto') { dpr = Math.min(QUALITY[qn].dpr, devicePixelRatio); renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false); } },
        onFrame: dt => { cull(); adapt(dt); doors.update(dt, s); couple.update(dt, s); if (viewCam) applyView(); } });
    const couple = attachCouple({ THREE, figures: { me: figuresMe, her: figuresHer }, camera, look: opts.gift?.look || {}, localRole: q.get('role') === 'her' ? 'her' : 'him' });
    // look-dev: put the camera exactly where a Blender render camera stood (art/blender/out/plan/cameras_three.json) to compare
    // the web room with the render side by side: __world.view('CAM_R1') or ?cam=CAM_R1; __world.view(null) gives control back
    let viewCam = null;
    function applyView() {
        const c = viewCam, aspect = camera.aspect;
        camera.position.set(...c.pos); camera.up.set(...c.up); camera.lookAt(c.pos[0] + c.fwd[0], c.pos[1] + c.fwd[1], c.pos[2] + c.fwd[2]);
        camera.fov = 2 * Math.atan(Math.tan(c.fov_h_deg * Math.PI / 360) / aspect) * 180 / Math.PI; camera.updateProjectionMatrix();
        camera.layers.disable(1);
    }
    async function view(name) {
        if (!name) { viewCam = null; camera.up.set(0, 1, 0); camera.fov = 70; camera.updateProjectionMatrix(); return; }
        const cams = await fetch(WORLD.replace(/[^/]*$/, 'plan/cameras_three.json')).then(r => r.json());
        viewCam = cams[name]; if (!viewCam) throw new Error('no camera ' + name);
        Object.assign(s.player.pos, { x: viewCam.pos[0], y: viewCam.pos[1] - 1.6, z: viewCam.pos[2] });   // culling follows the player
    }
    if (q.get('cam')) view(q.get('cam')).catch(e => console.warn(e.message));
    // adaptive resolution: watch the frame time; step the pixel ratio down fast when slow, up slowly when there is room
    const STEPS = [0.6, 0.7, 0.8, 0.9, 1, 1.25, 1.5, 1.75, 2].filter(v => v <= devicePixelRatio + 1e-6);
    let win = [], since = 0;
    function adapt(dt) {
        if (qname !== 'auto' || q.has('dpr')) return;
        if (dt > 0.25 || document.hidden) return;   // a throttled or hidden tab says nothing about the GPU
        win.push(dt * 1000); since += dt; if (win.length > 90) win.shift();
        if (since < 2 || win.length < 60) return;
        const sorted = [...win].sort((a, b) => a - b), p90 = sorted[Math.floor(sorted.length * 0.9)];
        let i = STEPS.findIndex(v => v >= dpr - 1e-6); if (i < 0) i = STEPS.length - 1;
        if (p90 > 36 && i > 0) i--; else if (p90 < 18 && i < STEPS.length - 1 && STEPS[i + 1] <= (phone ? 2 : 1.5)) i++; else return;   // adapt() steps back down when slow
        dpr = STEPS[i]; renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false); since = 0; win = [];
    }

    // room culling: draw the room you are in and its door neighbours (outside: every room's baked shell)
    function cull() {
        const r = roomAt(s.player.pos);
        // in a corridor: keep the rooms at both ends; outside: the grounds and the entrance only
        const cor = r ? null : corridorAt(s.player.pos);
        const id = r ? r.id : cor ? cor.id : 'outside';
        if (id === lastRoom) return; lastRoom = id;
        const far = r ? OPEN.has(r.id) : !cor;   // outside, garden or terrace: the whole palace is in view
        // '00' always: door and window surrounds and the corridors between rooms live in the exterior group
        const keep = far ? new Set(groups.keys()) : new Set(['00', ...(r ? [r.id, ...neighbours(manifest, r.id)] : [cor.from, cor.to, ...neighbours(manifest, cor.from), ...neighbours(manifest, cor.to)])]);
        for (const [rid, g] of groups) {
            g.visible = keep.has(rid);
            if (rid !== '00' && !OPEN.has(rid)) g.traverse(o => { if (o.isMesh) o.visible = !far || !!o.geometry.attributes.uv1; });   // from outside: baked walls and roofs only, no interior props
        }
        for (const rid of keep) if (groups.has(rid)) loadRoom(rid).then(() => warm(rid));   // walked faster than the streaming: load it now
        // never toggle light.visible: a changed light count recompiles every shader (a 7 s stall on an iGPU)
        for (const [rid, l] of lights) l.intensity = (far ? rid === '01' : keep.has(rid)) ? (baked.has(rid) ? 15 : 60) : 0;   // baked rooms: the lamp only lifts the small props a little
    }

    for (const [b, f] of [['b-sit', s.interact], ['b-hold', () => s.toggleHold()], ['b-pair', s.pairShot], ['b-back', s.back]]) $(b).onclick = () => { f(); canvas.focus(); };
    addEventListener('keydown', e => { if (e.code === 'F3') { e.preventDefault(); $('debug').hidden = !$('debug').hidden; } });
    function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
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
            b.style.cssText = `position:absolute;left:${pc(min[0] - x0)};top:${pc(min[2] - z0)};width:${pc(max[0] - min[0])};height:${pc(max[2] - min[2])};min-width:44px;min-height:44px;` +
                'border-radius:8px;border:1px solid rgba(201,164,106,.7);background:rgba(201,164,106,.14);color:inherit;font:12px system-ui;padding:2px;overflow:hidden';
            b.onclick = () => go(r); plan.append(b);
        }
        const open = () => { if (s.player.seat) return s.say?.('Эхлээд босоорой'); document.exitPointerLock?.(); sheet.style.display = 'flex'; };
        close.onclick = () => { sheet.style.display = 'none'; };
        async function go(r, o = {}) {   // o: { label, spawn } from the rotunda doors; the map passes nothing
            sheet.style.display = 'none'; veilName.textContent = o.label || ROOM_NAMES_MN[r.id] || r.name || ''; veilFill.style.width = '12%'; veil.style.opacity = '1';
            // the bar follows the real work: download and build the room, then compile and upload it
            await Promise.all([new Promise(res => setTimeout(res, 380)), loadRoom(r.id).then(() => { veilFill.style.width = '70%'; return warm(r.id); })]);
            veilFill.style.width = '100%';
            const sp = (o.spawn && r.spawns.find(x => x.id === o.spawn)) || r.spawns.find(x => /^SPAWN/.test(x.id)) || r.spawns[0], yaw = (sp.yaw * Math.PI) / 180 + Math.PI;
            Object.assign(s.player.pos, { x: sp.position[0], y: sp.position[1], z: sp.position[2] }); s.player.yaw = yaw;
            if (!s.online) { Object.assign(s.companion.pos, { x: sp.position[0] + Math.cos(yaw) * 0.9, y: sp.position[1], z: sp.position[2] - Math.sin(yaw) * 0.9 }); s.companion.yaw = yaw; }
            requestAnimationFrame(() => requestAnimationFrame(() => { veil.style.opacity = '0'; }));   // two frames: the new room is drawn before the fade-in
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
    const api = { get dpr() { return dpr; }, quality: qname, s, view, camera, travel, manifest, roomAt, groups, stats: { loadMs, assetWorkarounds, drawsBefore, drawsAfter, megabytes: +(bytes / 1048576).toFixed(1), baked: [...baked], props: propCount, colliders: world.boxes.length + world.tris.length, anchors: anchors.length, heapMB: mem } };
    console.info('palace loaded', api.stats);
    window.__world = api;
    return api;

}

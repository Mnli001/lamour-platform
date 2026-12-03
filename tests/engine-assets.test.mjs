// Engine asset contracts, Blender adapter, asset cache and room streaming. Pure Node: fake loader, no three.js.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { validateManifest, validateCharacterManifest, fromBlenderWorld, validateBlenderWorld, MEMORY_SLOT_MAP, MORPH_TARGETS, BASES, neighbours, ANCHOR_TYPES,
  SCALE_MORPHS, MESH_MORPHS, REQUIRED_MORPH_TARGETS, HEIGHT_SCALE_RANGE, morphWeights, eyeHeight, MAKEHUMAN_BONE_MAP, glbJson, validateCharacterGltf, restPosition }
  from "../public/templates/engine/contracts/index.js";
import { createAssetManager, pickLod, disposeGltf } from "../public/templates/engine/assets/asset-manager.js";
import { createEnvironmentLoader } from "../public/templates/engine/assets/environment-loader.js";
import { fixtureManifest } from "../public/templates/engine/fixtures/make-fixtures.mjs";
import { AVATAR_MORPHS, AVATAR_BASES } from "../src/lib/museum-contract.mjs";

const FIX = new URL("../public/templates/engine/fixtures/", import.meta.url);
const json = f => JSON.parse(readFileSync(new URL(f, FIX), "utf8"));
const exists = f => existsSync(fileURLToPath(new URL(f, FIX)));
const codes = r => r.errors.map(e => e.code);
const clone = o => structuredClone(o);

test("fixture environment manifest validates, files exist, and matches its generator", () => {
  const m = json("environment.fixture.json");
  assert.deepEqual(m, JSON.parse(JSON.stringify(fixtureManifest())));
  const r = validateManifest(m, { exists });
  assert.deepEqual(r.errors, []);
  assert.equal(r.ok, true);
  assert.deepEqual(m.rooms.map(x => x.id), ["01", "02", "08"]);
});

test("fixture GLBs are real glTF 2.0 binaries labelled FIXTURE", () => {
  const b = readFileSync(new URL("rooms/02.lod0.glb", FIX));
  assert.equal(b.readUInt32LE(0), 0x46546c67);
  assert.equal(b.readUInt32LE(8), b.length);
  assert.match(b.toString("utf8", 20, 20 + b.readUInt32LE(12)), /FIXTURE/);
});

test("validator: each error class", () => {
  const base = fixtureManifest();
  let m = clone(base); m.version = "2.0.0";
  assert.deepEqual(codes(validateManifest(m)), ["UNSUPPORTED_VERSION"]);

  assert.deepEqual(codes(validateManifest(base, { exists: () => false })).filter(c => c !== "MISSING_FILE"), []);
  assert.ok(codes(validateManifest(base, { exists: f => f !== "rooms/02.lod0.glb" })).includes("MISSING_FILE"));

  m = clone(base); m.rooms[2].id = "01";
  assert.ok(codes(validateManifest(m)).includes("DUPLICATE_ID"));
  m = clone(base); m.rooms[0].anchors.push(clone(m.rooms[1].anchors[0]));
  assert.ok(validateManifest(m).errors.some(e => e.code === "DUPLICATE_ID" && /anchor/.test(e.message)));

  m = clone(base); m.rooms[1].anchors[0].approach.position = [100, 0, 0];
  assert.ok(codes(validateManifest(m)).includes("ANCHOR_OUT_OF_BOUNDS"));

  m = clone(base); m.rooms[1].anchors[0].type = "teleporter";
  assert.ok(codes(validateManifest(m)).includes("UNKNOWN_ANCHOR_TYPE"));

  m = clone(base); m.rooms[0].doorways[0].to = "99";
  assert.ok(codes(validateManifest(m)).includes("BAD_DOORWAY"));

  m = clone(base); m.rooms[1].anchors[1].slot = 0;
  assert.ok(codes(validateManifest(m)).includes("DUPLICATE_ID"));
  assert.ok(codes(validateManifest("nope")).includes("INVALID"));
});

test("Blender world preview adapts to a valid manifest with the doorway graph", () => {
  const world = json("blender-world.preview.json");
  const { manifest, warnings } = fromBlenderWorld(world);
  const r = validateManifest(manifest);
  assert.deepEqual(r.errors, []);
  assert.equal(manifest.rooms.length, 12);
  assert.ok(warnings.some(w => /exterior/.test(w)), "main entrance is an exterior opening");
  for (const l of world.links) {
    assert.ok(neighbours(manifest, l.from).includes(l.to), `${l.from}->${l.to}`);
    assert.ok(neighbours(manifest, l.to).includes(l.from), `${l.to}->${l.from}`);
  }
  // three = (x, z, -y): entrance centre (0,-29) lies at +Z 29
  const e = manifest.rooms.find(x => x.id === "01").bounds;
  assert.deepEqual([e.min[2], e.max[2]], [24, 34]);
  const loader = createEnvironmentLoader({ assets: { pickLod: l => l[0] }, manifest });
  assert.equal(loader.roomAt([0, 1, 29]), "01");
  assert.equal(loader.roomAt([0, 1, 20]), null, "corridor between rotunda and entrance");
});

test("memory slot map: 12 stable, unique PHOTO_SLOT ids; adapter places frames from photo_slots", () => {
  assert.equal(MEMORY_SLOT_MAP.length, 12);
  assert.equal(new Set(MEMORY_SLOT_MAP).size, 12);
  const world = json("blender-world.preview.json");
  world.photo_slots = Array.from({ length: 20 }, (_, i) => {
    const room = i < 10 ? "03" : "04", c = room === "03" ? -37 : 37;
    return { id: `PHOTO_SLOT_${room}_${String((i % 10) + 1).padStart(2, "0")}`, room, position_three: [c - 8 + (i % 10) * 1.6, 1.6, -6.5], yaw: 0, width: 1.2, height: 0.9 };
  });
  const { manifest } = fromBlenderWorld(world);
  const frames = manifest.rooms.flatMap(r => r.anchors).filter(a => a.type === "frame");
  assert.deepEqual(frames.map(f => f.slot).sort((a, b) => a - b), [...Array(12).keys()]);
  assert.ok(validateManifest(manifest).warnings.every(w => !/memory frame/.test(w.message)));
});

test("character manifest: fixture validates; morphs and bases mirror the avatar contract", () => {
  // 13 avatar morphs = 12 signed mesh morphs (pos/_neg pairs) + height as a root scale
  assert.deepEqual([...SCALE_MORPHS, ...MESH_MORPHS].sort(), [...AVATAR_MORPHS].sort());
  assert.equal(REQUIRED_MORPH_TARGETS.length, 24);
  assert.deepEqual(MORPH_TARGETS.slice(24, 27), ["lid_mono", "lid_hooded", "smile"]);
  // then 52 face units (blink, smile, …) and 22 visemes for lip-sync
  assert.equal(MORPH_TARGETS.length, 27 + 52 + 22);
  assert.ok(MORPH_TARGETS.includes("eyeBlinkLeft") && MORPH_TARGETS.includes("mouthSmileRight") && MORPH_TARGETS.includes("vis_p_b_m_21"));
  assert.deepEqual([BASES.male, BASES.female], [AVATAR_BASES.him, AVATAR_BASES.her]);
  const c = json("character.fixture.json");
  const r = validateCharacterManifest(c, { exists });
  assert.deepEqual(r.errors, []);
  assert.ok(r.warnings.some(w => w.code === "MISSING_CLIP"));
  const bad = clone(c);
  delete bad.skeletons.makehuman_default.boneMap.head;
  bad.bases.female.morphs = [];
  bad.version = "1.4";
  assert.deepEqual([...new Set(codes(validateCharacterManifest(bad)))].sort(), ["MISSING_BONE", "MISSING_MORPH"]);
  assert.ok(codes(validateCharacterManifest(c, { exists: () => false })).includes("MISSING_FILE"));
  assert.deepEqual(codes(validateCharacterManifest({ ...c, version: 2 })), ["UNSUPPORTED_VERSION"]);
});

test("morphWeights: signed avatar value picks <name> or <name>_neg; height is the root scale", () => {
  const { weights, rootScale } = morphWeights({ jaw: 0.4, cheek: -0.7, height: 1, build: 2 });
  assert.equal(weights.jaw, 0.4); assert.equal(weights.jaw_neg, 0);
  assert.equal(weights.cheek, 0); assert.equal(weights.cheek_neg, 0.7);
  assert.equal(weights.build, 1, "clamped");
  assert.equal(rootScale, 1 + HEIGHT_SCALE_RANGE);
  assert.ok(!("height" in weights));
  assert.equal(eyeHeight(1.6, rootScale), 1.6 * rootScale);
});

// real base meshes from the character session: glTF JSON chunk of each GLB, frozen in fixtures (no Draco decode).
// Set LAMOUR_CHARS to a lamour-chars checkout to also read the live .glb files.
for (const [id, f] of [["m1", "male_m1"], ["female", "female_f1"]]) test(`real character ${f}: MakeHuman bones, 24+3 morphs, anchors`, () => {
  const live = process.env.LAMOUR_CHARS && `${process.env.LAMOUR_CHARS}/art-src/characters/build/${f}.glb`;
  const g = live && existsSync(live) ? glbJson(readFileSync(live)) : json(`characters/${f}.gltf-json.json`);
  assert.ok(g.extensionsUsed.includes("KHR_draco_mesh_compression"));
  assert.equal(g.skins[0].joints.length, 163);
  const r = validateCharacterGltf(g);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
  const body = g.meshes.find(m => m.name === "Body");
  assert.deepEqual([...body.extras.targetNames].sort(), [...MORPH_TARGETS].sort());
  const eyes = restPosition(g, "anchor_eyes");
  assert.ok(eyes[1] > 1.2 && eyes[1] < 1.8, `eye height ${eyes[1]}`);
  // a broken map is caught
  assert.ok(codes(validateCharacterGltf(g, { boneMap: { ...MAKEHUMAN_BONE_MAP, hips: "pelvis" } })).includes("MISSING_BONE"));
});

// ---- fake three-like objects -------------------------------------------------------------
function fakeGltf() {
  const d = { geo: 0, mat: 0, tex: 0 };
  const tex = { isTexture: true, dispose: () => d.tex++ };
  const mat = { map: tex, normalMap: tex, dispose: () => d.mat++ };
  const geo = { dispose: () => d.geo++ };
  const nodes = [{ geometry: geo, material: mat }, { geometry: { dispose: () => d.geo++ }, material: [mat, { dispose: () => d.mat++ }] }];
  return { d, gltf: { scene: { traverse: f => nodes.forEach(f) }, scenes: [{ traverse: f => nodes.forEach(f) }] } };
}
function fakeLoaderClass(log, fail = new Set()) {
  return class { loadAsync(url) { log.push(url); return fail.has(url) ? Promise.reject(new Error("404 " + url)) : Promise.resolve((({ d, gltf }) => ({ url, d, ...gltf }))(fakeGltf())); } };
}

test("disposeGltf frees each geometry, material and texture exactly once", () => {
  const { d, gltf } = fakeGltf();
  disposeGltf(gltf);
  assert.deepEqual(d, { geo: 2, mat: 2, tex: 1 });
});

test("asset manager: promise cache by URL, refcounts, dispose at zero, failed loads not cached", async () => {
  const log = [], fail = new Set(["bad.glb"]);
  const am = createAssetManager({ GLTFLoader: fakeLoaderClass(log, fail) });
  const [a, b] = await Promise.all([am.load("a.glb"), am.load("a.glb")]);
  assert.equal(a, b);
  assert.deepEqual(log, ["a.glb"]);
  assert.equal(am.refCount("a.glb"), 2);
  assert.equal(am.release("a.glb"), false);
  assert.equal(a.d.geo, 0);
  assert.equal(am.release("a.glb"), true);
  assert.deepEqual(a.d, { geo: 2, mat: 2, tex: 1 });
  assert.equal(am.has("a.glb"), false);
  await am.load("a.glb");
  assert.equal(log.length, 2, "reloads after dispose");

  await assert.rejects(am.load("bad.glb"));
  assert.equal(am.has("bad.glb"), false);
  await assert.rejects(am.load("bad.glb"));
  assert.equal(log.filter(u => u === "bad.glb").length, 2, "retry hits the network again");
});

test("asset manager wires DRACO and picks LOD by tier", () => {
  let path = null, set = null;
  class D { setDecoderPath(p) { path = p; } }
  class G { setDRACOLoader(d) { set = d; } loadAsync() {} }
  createAssetManager({ GLTFLoader: G, DRACOLoader: D, dracoPath: "/x/" });
  assert.equal(path, "/x/"); assert.ok(set instanceof D);
  const lods = [{ level: 0, file: "a" }, { level: 1, file: "b" }];
  assert.equal(pickLod(lods, "high").file, "a");
  assert.equal(pickLod(lods, "mid").file, "b");
  assert.equal(pickLod(lods, "low").file, "b");
  assert.equal(pickLod([{ level: 0, file: "a" }], "low").file, "a");
  assert.throws(() => createAssetManager({}), TypeError);
});

test("environment loader: load, neighbour preload, unload releases, roomAt", async () => {
  const log = [];
  const manifest = fixtureManifest();
  const assets = createAssetManager({ GLTFLoader: fakeLoaderClass(log), tier: "high" });
  const env = createEnvironmentLoader({ assets, manifest, baseUrl: "/f/" });
  const room = await env.loadRoom("02");
  assert.equal(room.scene.url, "/f/rooms/02.lod0.glb");
  await new Promise(r => setTimeout(r, 0));
  await env.preload([]);  // flush
  await Promise.all(env.loaded().map(id => env.loadRoom(id, { preloadNeighbours: false })));
  assert.deepEqual(env.loaded().sort(), ["01", "02"], "rotunda preloads the entrance only");
  await env.loadRoom("02");
  assert.equal(assets.refCount("/f/rooms/02.lod0.glb"), 1, "second loadRoom does not add a reference");

  assert.equal(env.unloadRoom("02"), true);
  assert.equal(assets.has("/f/rooms/02.lod0.glb"), false);
  assert.equal(room.scene.d.geo, 2);
  assert.equal(env.unloadRoom("02"), false);

  await env.enterRoom("08");
  assert.deepEqual(env.loaded().sort(), ["01", "08"]);
  assert.equal(env.roomAt([0, 1, 0]), "02");
  assert.equal(env.roomAt([-30, 1, 30]), "08");
  assert.equal(env.roomAt([0, 50, 0]), null);
  assert.throws(() => env.loadRoom("99"), /unknown room/);
});

test("Blender world v1.1: inline collision and nav validate, loader skips collision fetch", async () => {
  const world = json("blender-world.preview.json");
  assert.equal(world.version, "1.1");
  const { manifest } = fromBlenderWorld(world);
  assert.deepEqual(validateManifest(manifest).errors, []);
  const rot = manifest.rooms.find(r => r.id === "02");
  assert.equal(rot.collision.boxes.length, world.rooms.find(r => r.id === "02").collision.length);
  assert.deepEqual(rot.lod.map(l => l.file), ["room_02_lod0.glb", "room_02_lod1.glb"]);
  assert.ok(manifest.exteriorNav && Number.isFinite(manifest.exteriorNav.floor));
  const bad = structuredClone(manifest); bad.rooms[0].collision.boxes[0].min = [99, 99, 99];
  assert.ok(codes(validateManifest(bad)).includes("INVALID"));

  const log = [];
  const env = createEnvironmentLoader({ assets: createAssetManager({ GLTFLoader: fakeLoaderClass(log), tier: "high" }), manifest });
  const r = await env.loadRoom("02", { preloadNeighbours: false });
  assert.deepEqual(log, ["room_02_lod0.glb"]);
  assert.equal(r.collision, rot.collision);
});

test("manifestCollisionToWorld feeds walls, floor and raised areas as boxes", async () => {
  const { manifestCollisionToWorld } = await import("../public/templates/engine/assets/collision-adapter.js");
  const { manifest } = fromBlenderWorld(json("blender-world.preview.json"));
  const boxes = [], world = { addBox: (min, max) => { boxes.push({ min, max }); return world; } };
  const studio = manifest.rooms.find(r => r.id === "06");   // has a dais circle
  const n = manifestCollisionToWorld(studio, world);
  assert.equal(n.walls, studio.collision.boxes.length);
  assert.equal(boxes.length, n.walls + n.ground);
  assert.ok(boxes.every(b => ["x", "y", "z"].every(k => b.min[k] <= b.max[k])));
  // groundAt-style probe over low boxes: the dais centre stands at dais height, beside it is the floor
  const top = (x, z) => Math.max(...boxes.filter(b => b.max.y < 1 && x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z).map(b => b.max.y));
  const dais = studio.nav.raised.find(a => a.shape === "circle");
  assert.equal(top(dais.center_three[0], dais.center_three[2]), dais.height);
  assert.equal(top(dais.center_three[0] + dais.radius + 1, dais.center_three[2]), studio.nav.floor);
  assert.deepEqual(manifestCollisionToWorld({ bounds: { min: [0, 0, 0], max: [1, 1, 1] }, collision: { file: "x.glb" }, nav: { file: "n.glb" } }, world), { walls: 0, ground: 0 });
});

// ---- Blender world v1.2 (real build output, frozen copy) ---------------------------------------
test("Blender world v1.2: slots, sculptures, letters, corridors, lighting; only Blender-side errors remain", () => {
  const world = json("blender-world.v1.2.json");
  assert.equal(world.version, "1.2");
  const r = validateBlenderWorld(world, validateManifest);
  // every remaining error is a Blender contract break (22 seats exported with room ""); the engine side validates clean
  assert.ok(r.errors.length > 0 && r.errors.every(e => e.code === "BLENDER_CONTRACT" && /^anchor SEAT_.*unknown room ""/.test(e.message)), JSON.stringify(r.errors.slice(0, 3)));
  const m = r.manifest, anchors = m.rooms.flatMap(x => x.anchors);
  assert.ok(anchors.every(a => ANCHOR_TYPES.includes(a.type)));
  const frames = anchors.filter(a => a.type === "frame");
  assert.deepEqual(frames.map(f => f.slot).sort((a, b) => a - b), [...Array(12).keys()]);
  assert.deepEqual(frames.map(f => f.id).sort(), [...MEMORY_SLOT_MAP].sort());
  assert.equal(m.decorativeSlots.length, 8);
  // frames face into the gallery: standing point is on the room side of the wall
  for (const f of frames) assert.ok(m.rooms.find(x => x.id === f.id.slice(11, 13)).bounds.min[2] < f.approach.position[2]);
  assert.deepEqual(anchors.filter(a => a.type === "sculpture").map(a => [a.id, a.slot]).sort(), [["SCULPTURE_01", 0], ["SCULPTURE_02", 1], ["SCULPTURE_03", 2]]);
  assert.ok(m.rooms.find(x => x.id === "09").anchors.some(a => a.id === "LOVE_LETTER" && a.type === "letter"));
  assert.ok(m.rooms.find(x => x.id === "09").anchors.some(a => a.id === "LOVE_LETTER_Reader" && a.type === "letter_reader"));
  assert.equal(m.corridors.length, 11);
  assert.ok(m.corridors.every(c => c.collision.boxes.length >= 2 && c.bounds));
  assert.ok(m.rooms.every(x => x.lighting.preset && (x.lighting.dynamic_lights_web ?? []).length <= 4));
  assert.ok(m.exterior.spawns.some(s => s.id === "SPAWN_Main_Approach" && s.yaw === 0), "faces north = -Z = yaw 0");
  assert.ok(m.conventions);
});

test("Blender world: anchors without approach_three are approached in front of the object, never on it", () => {
  const { manifest } = fromBlenderWorld(json("blender-world.v1.2.json"));
  const all = manifest.rooms.flatMap(x => x.anchors), byId = id => all.find(a => a.id === id);
  const L = byId("LOVE_LETTER"), R = byId("LOVE_LETTER_Reader");
  const d = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  assert.ok(d(L.approach.position, L.character.position) > 0.5, "the lectern is not a place to stand");
  assert.ok(d(L.approach.position, R.approach.position) > 0.5, "the couple does not share one spot");
  assert.ok(d(R.approach.position, R.character.position) < 1e-9, "the reader spot is a stand point already");
  for (const a of all.filter(x => x.type === "portrait_model")) assert.ok(d(a.approach.position, a.character.position) > 0.5, a.id);
});

test("Blender world v1.2: legacy global photo slot names (04_11..20) are rejected", () => {
  const world = json("blender-world.v1.2.json");
  world.photo_slots.find(s => s.id === "PHOTO_SLOT_04_01").id = "PHOTO_SLOT_04_11";
  const r = validateBlenderWorld(world, validateManifest);
  assert.ok(r.errors.some(e => /PHOTO_SLOT_04_11: must be/.test(e.message)));
  assert.ok(r.errors.some(e => /memory slot PHOTO_SLOT_04_01 missing/.test(e.message)));
});

test("Blender world v1.2: corridors block at the walls and give ground; loader exposes lighting and corridorAt", async () => {
  const { manifestCollisionToWorld } = await import("../public/templates/engine/assets/collision-adapter.js");
  const { manifest } = fromBlenderWorld(json("blender-world.v1.2.json"));
  const env = createEnvironmentLoader({ assets: createAssetManager({ GLTFLoader: fakeLoaderClass([]) }), manifest });
  const c = manifest.corridors.find(x => x.from === "02" && x.to === "01");
  assert.equal(env.roomAt([0, 1, 20]), null);
  assert.equal(env.corridorAt([0, 1, 20]).id, c.id);
  assert.equal(env.corridorAt([10, 1, 20]), null);
  const boxes = [], world = { addBox: (min, max) => boxes.push({ min, max }) };
  const n = manifestCollisionToWorld(c, world);
  assert.equal(n.walls, c.collision.boxes.length);
  const hit = (x, y, z) => boxes.some(b => x >= b.min.x && x <= b.max.x && y >= b.min.y && y <= b.max.y && z >= b.min.z && z <= b.max.z);
  assert.ok(hit(2.8, 1.5, 20) && hit(-2.8, 1.5, 20), "side walls");
  assert.ok(!hit(0, 1.5, 20), "walkway is open");
  assert.ok(hit(0, c.nav.floor, 20), "floor under the walkway");
  const room = await env.loadRoom("02", { preloadNeighbours: false });
  assert.equal(room.lighting.preset, manifest.rooms.find(x => x.id === "02").lighting.preset);
  assert.ok(room.corridors.length >= 6);
});

test("outfitFile maps a look's outfit index onto the shipped outfit sets, wrapping and tolerating junk", async () => {
  const { outfitFile, OUTFIT_CREDITS, BASE_FILES, OUTFIT_FILES } = await import("../public/templates/engine/contracts/index.js");
  assert.equal(outfitFile("f1", 0), BASE_FILES.f1);
  assert.equal(outfitFile("f1", 2), OUTFIT_FILES.f1[1]);
  assert.equal(outfitFile("m1", 4), BASE_FILES.m1);          // look.suit allows 6 values, 4 sets: wraps
  assert.equal(outfitFile("m1", -1), OUTFIT_FILES.m1.at(-1));
  assert.equal(outfitFile("m1", "x"), BASE_FILES.m1);
  for (const f of [...Object.values(BASE_FILES), ...Object.values(OUTFIT_FILES).flat()])
    assert.ok(existsSync(fileURLToPath(new URL(`../public/assets/chars/${f}`, import.meta.url))), f);
  for (const f of [BASE_FILES.f1, ...OUTFIT_FILES.f1]) assert.match(OUTFIT_CREDITS[f], /CC-BY/, f);   // every dress is CC-BY
});

test("clipFor picks sit, dance by role, hand-in-hand walk, else leaves it to locomotion", async () => {
  const { clipFor } = await import("../public/templates/engine/gameplay/characters.js");
  assert.equal(clipFor({ seated: true, state: "DANCING", speed: 0, lead: true }), "sit_idle");
  assert.equal(clipFor({ seated: false, state: "DANCING", speed: 0, lead: true }), "waltz_lead");
  assert.equal(clipFor({ seated: false, state: "DANCING", speed: 0, lead: false }), "waltz_follow");
  assert.equal(clipFor({ seated: false, state: "HOLDING_HANDS", speed: 1, lead: false }), "hold_hand_walk");
  assert.equal(clipFor({ seated: false, state: "HOLDING_HANDS", speed: 0, lead: false }), null);
  assert.equal(clipFor({ seated: false, state: "WALKING", speed: 1.2, lead: true }), null);
});

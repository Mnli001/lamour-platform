// FIXTURE generator, NOT FINAL ART. Writes tiny procedural GLBs (boxes and quads) and the fixture manifests.
// Room ids, sizes and positions follow the Blender world contract preview (rooms 01 Entrance, 02 Rotunda, 08 Restaurant).
// Run: node public/templates/engine/fixtures/make-fixtures.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = dirname(fileURLToPath(import.meta.url));

/** Minimal glTF 2.0 binary: one mesh (POSITION + NORMAL + indices) per named node. */
export function glb(nodes) {
  const bins = [], json = { asset: { version: "2.0", generator: "lamour FIXTURE - not final art" }, scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }], nodes: [], meshes: [], accessors: [], bufferViews: [],
    materials: [{ name: "FIXTURE_grey", pbrMetallicRoughness: { baseColorFactor: [0.6, 0.6, 0.62, 1], metallicFactor: 0, roughnessFactor: 0.9 } }] };
  let off = 0;
  const view = (arr, target) => {
    const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    json.bufferViews.push({ buffer: 0, byteOffset: off, byteLength: buf.length, target });
    bins.push(buf); const pad = (4 - (buf.length % 4)) % 4; if (pad) bins.push(Buffer.alloc(pad)); off += buf.length + pad;
    return json.bufferViews.length - 1;
  };
  nodes.forEach(({ name, pos, nrm, idx }) => {
    const p = new Float32Array(pos), n = new Float32Array(nrm), i = new Uint16Array(idx);
    const min = [0, 1, 2].map(k => Math.min(...pos.filter((_, j) => j % 3 === k)));
    const max = [0, 1, 2].map(k => Math.max(...pos.filter((_, j) => j % 3 === k)));
    const a = json.accessors.length;
    json.accessors.push({ bufferView: view(p, 34962), componentType: 5126, count: p.length / 3, type: "VEC3", min, max },
      { bufferView: view(n, 34962), componentType: 5126, count: n.length / 3, type: "VEC3" },
      { bufferView: view(i, 34963), componentType: 5123, count: i.length, type: "SCALAR" });
    json.meshes.push({ name, primitives: [{ attributes: { POSITION: a, NORMAL: a + 1 }, indices: a + 2, material: 0 }] });
    json.nodes.push({ name, mesh: json.meshes.length - 1 });
  });
  const bin = Buffer.concat(bins);
  json.buffers = [{ byteLength: bin.length }];
  let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
  return Buffer.concat([head, ch(js.length, 0x4e4f534a), js, ch(bin.length, 0x004e4942), bin]);
}

/** Axis-aligned box, outward normals. `inward` flips winding/normals so a room is visible from inside. */
export function box(name, min, max, inward = false) {
  const pos = [], nrm = [], idx = [];
  const faces = [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]];
  for (const [ax, s] of faces) {
    const u = (ax + 1) % 3, v = (ax + 2) % 3, base = pos.length / 3;
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const q = []; q[ax] = s > 0 ? max[ax] : min[ax]; q[u] = a ? max[u] : min[u]; q[v] = b ? max[v] : min[v];
      pos.push(...q); const n = [0, 0, 0]; n[ax] = inward ? -s : s; nrm.push(...n);
    }
    const tri = s > 0 !== inward ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    idx.push(...tri.map(t => base + t));
  }
  return { name, pos, nrm, idx };
}
const floor = (name, min, max) => ({ name, pos: [min[0], min[1], min[2], max[0], min[1], min[2], max[0], min[1], max[2], min[0], min[1], max[2]],
  nrm: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], idx: [0, 2, 1, 0, 3, 2] });

// rooms in three space (Blender (x,y,z) -> (x, z, -y)); sizes from the Blender contract preview
const ROOMS = [
  { id: "01", name: "Grand Entrance (FIXTURE)", min: [-8, 0, 24], max: [8, 7, 34] },
  { id: "02", name: "Grand Rotunda (FIXTURE)", min: [-16, 0, -16], max: [16, 18, 16] },
  { id: "08", name: "Restaurant (FIXTURE)", min: [-49, 0, 21], max: [-23, 6, 39] }
];
const anchor = (id, type, p, yaw, extra = {}) => ({ id, type, approach: { position: p, yaw }, character: { position: p, facing: yaw },
  participants: { min: 1, max: 1 }, sync: "local", ...extra });
const two = { participants: { min: 1, max: 2 }, sync: "consent" };

export function fixtureManifest() {
  const frames = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2, r = 12.5, p = [+(Math.sin(a) * r).toFixed(2), 0, +(Math.cos(a) * r).toFixed(2)];
    return anchor(`PHOTO_SLOT_FIXTURE_${String(i + 1).padStart(2, "0")}`, "frame", p, Math.round(a * 180 / Math.PI), { slot: i, camera: { mode: "orbit" } });
  });
  return {
    version: "1.0.0", units: "metres", up: "+Y", handedness: "right", defaultRoom: "01",
    label: "FIXTURE - procedural boxes, not final art",
    rooms: [
      { id: "01", name: ROOMS[0].name, bounds: { min: ROOMS[0].min, max: ROOMS[0].max },
        lod: [{ level: 0, file: "rooms/01.lod0.glb" }, { level: 1, file: "rooms/01.lod1.glb" }],
        collision: { file: "collision/COLL_01.glb" }, nav: { file: "nav/NAV_01.glb" }, lighting: { preset: "interior" },
        doorways: [{ id: "to_02", to: "02", position: [0, 0, 24], width: 4.4 }, { id: "to_08", to: "08", position: [-8, 0, 29], width: 4.4 }],
        spawns: [{ id: "SPAWN_01", position: [0, 0, 32], yaw: 0 }],
        anchors: [anchor("PHOTO_arch", "photo_spot", [0, 0, 27], 0, { ...two, camera: { mode: "fixed", offset: [0, 1.6, 4] } })] },
      { id: "02", name: ROOMS[1].name, bounds: { min: ROOMS[1].min, max: ROOMS[1].max },
        lod: [{ level: 0, file: "rooms/02.lod0.glb" }, { level: 1, file: "rooms/02.lod1.glb" }],
        collision: { file: "collision/COLL_02.glb" }, nav: { file: "nav/NAV_02.glb" }, lighting: { preset: "interior" },
        doorways: [{ id: "to_01", to: "01", position: [0, 0, 16], width: 4.4 }],
        spawns: [{ id: "SPAWN_02", position: [0, 0, 14], yaw: 0 }],
        anchors: [...frames,
          ...[0, 1, 2].map(i => anchor(`SCULPT_${i}`, "sculpture", [[0, 0, 0], [-6, 0, -6], [6, 0, -6]][i], 0, { slot: i })),
          anchor("LETTER", "letter", [0, 0, -9], 180),
          anchor("PIANO_bench", "piano", [8, 0, 4], 90, { seat: { height: 0.48 }, animation: { clip: "play_piano", loop: true } }),
          anchor("DANCE_Center", "dance_floor", [0, 0, 6], 0, { ...two, animation: { clip: "waltz_lead", partnerClip: "waltz_follow", loop: true }, camera: { mode: "orbit" } }),
          anchor("KNEEL_spot", "kneel_kiss", [3, 0, 8], 0, { ...two, hands: { right: [3, 1.0, 7.6] }, animation: { clip: "kneel_hand_kiss", partnerClip: "receive_hand_kiss" } })] },
      { id: "08", name: ROOMS[2].name, bounds: { min: ROOMS[2].min, max: ROOMS[2].max },
        lod: [{ level: 0, file: "rooms/08.lod0.glb" }],
        collision: { file: "collision/COLL_08.glb" }, nav: { file: "nav/NAV_08.glb" }, lighting: { preset: "candlelit" },
        doorways: [{ id: "to_01", to: "01", position: [-23, 0, 30], width: 4.4 }],
        spawns: [{ id: "SPAWN_08", position: [-25, 0, 30], yaw: 90 }],
        anchors: [
          { ...anchor("TABLE_1_SEAT_1", "dine_seat", [-37.1, 0, 30], 90, two), character: [{ role: "him", position: [-37.1, 0, 30], facing: 90 }], seat: { height: 0.46 }, camera: { mode: "first_person" } },
          { ...anchor("TABLE_1_SEAT_2", "dine_seat", [-34.9, 0, 30], -90, two), character: [{ role: "her", position: [-34.9, 0, 30], facing: -90 }], seat: { height: 0.46 }, camera: { mode: "first_person" } },
          anchor("WAITER_bar", "waiter_path", [-46, 0, 23], 0, { sync: "host" })] }
    ]
  };
}

export function fixtureCharacterManifest() {
  const boneMap = Object.fromEntries(["hips", "spine", "chest", "neck", "head",
    "leftUpperLeg", "leftLowerLeg", "leftFoot", "rightUpperLeg", "rightLowerLeg", "rightFoot",
    "leftShoulder", "leftUpperArm", "leftLowerArm", "leftHand", "rightShoulder", "rightUpperArm", "rightLowerArm", "rightHand"]
    .map(b => [b, "FIX_" + b]));
  const morphs = ["height", "build", "head", "faceWidth", "jaw", "cheek", "eyeSize", "eyeTilt", "eyeGap", "noseWidth", "noseLength", "lipFull", "browHeight"];
  return {
    version: "1.0.0", units: "metres", up: "+Y", handedness: "right", label: "FIXTURE - unskinned boxes, not final art",
    skeletons: { humanoid_v1: { boneMap } },
    bases: { male: { id: "m1", file: "characters/m1.fixture.glb", skeleton: "humanoid_v1", morphs },
             female: { id: "f1", file: "characters/f1.fixture.glb", skeleton: "humanoid_v1", morphs } },
    items: ["hair", "brows", "facialHair", "clothing", "shoes", "accessories"].map(slot => ({
      id: `fixture_${slot}`, slot, file: "characters/item.fixture.glb", bases: slot === "facialHair" ? ["m1"] : ["m1", "f1"] })),
    animations: [{ file: "characters/anims.fixture.glb", clips: ["idle", "walk", "run", "sit_down", "sit_idle", "stand_up"] }]
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const put = (rel, data) => { const p = join(OUT, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, data); };
  for (const r of ROOMS) {
    const shell = box(`FIXTURE_${r.id}_shell`, r.min, r.max, true);
    put(`rooms/${r.id}.lod0.glb`, glb([shell, box(`FIXTURE_${r.id}_plinth`, [r.min[0] / 2 + r.max[0] / 2 - 0.5, 0, r.min[2] / 2 + r.max[2] / 2 - 0.5], [r.min[0] / 2 + r.max[0] / 2 + 0.5, 1, r.min[2] / 2 + r.max[2] / 2 + 0.5])]));
    put(`rooms/${r.id}.lod1.glb`, glb([shell]));
    put(`collision/COLL_${r.id}.glb`, glb([box(`COLL_${r.id}`, r.min, r.max, true)]));
    put(`nav/NAV_${r.id}.glb`, glb([floor(`NAV_${r.id}`, r.min, r.max)]));
  }
  put("characters/m1.fixture.glb", glb([box("FIXTURE_m1", [-0.25, 0, -0.15], [0.25, 1.78, 0.15])]));
  put("characters/f1.fixture.glb", glb([box("FIXTURE_f1", [-0.22, 0, -0.13], [0.22, 1.65, 0.13])]));
  put("characters/item.fixture.glb", glb([box("FIXTURE_item", [-0.1, 0, -0.1], [0.1, 0.2, 0.1])]));
  put("characters/anims.fixture.glb", glb([box("FIXTURE_anims", [0, 0, 0], [0.01, 0.01, 0.01])]));
  put("environment.fixture.json", JSON.stringify(fixtureManifest(), null, 1) + "\n");
  put("character.fixture.json", JSON.stringify(fixtureCharacterManifest(), null, 1) + "\n");
  console.log("FIXTURE assets written to", OUT);
}

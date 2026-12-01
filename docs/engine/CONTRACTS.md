# Engine asset contracts (v1)

Code: `public/templates/engine/contracts/` (pure ES modules, no three.js) and `public/templates/engine/assets/` (three.js passed in). Tests: `node --test tests/engine-assets.test.mjs`.

Sources it agrees with:
- `art/blender/PIPELINE.md` and `manifest.example.json` (draft)
- the Blender world contract preview `art/blender/out/contract_preview/world_manifest.json`, copied to `fixtures/blender-world.preview.json`
- `src/lib/museum-contract.mjs`

`docs/GLB-CONTRACT.md` does not exist on `perf-3d`, so there was nothing to reconcile.

## Units and axes

- Metres. The engine manifest is in three.js space: **+Y up, right-handed**, and forward is -Z.
- Blender is Z-up. The mapping is **three = (x, z, -y)**, and Blender yaw about +Z equals three yaw about +Y. Prefer the Blender `*_three` fields (`centre_three`, `position_three`). `toThree()` in `contracts/blender-world.js` converts the others.
- Yaw is in degrees. Yaw 0 faces -Z.
- Bounds are world-space AABBs `{min,max}`. Room y runs from the floor to the ceiling. Open-air rooms get 30 m until Blender ships real bounds.
- Walls are 0.6 m thick, inside the footprint. Corridors are **outside** every room, so `roomAt()` returns `null` there and gameplay keeps the last room.

## Naming

Room ids are the Blender ids: `"01"` Entrance, `"02"` Rotunda, `"08"` Restaurant, and so on. Node names follow PIPELINE.md and the Blender contract:

| Prefix | Meaning |
|---|---|
| `SPAWN_` | spawn point |
| `DANCE_` | dance floor |
| `PHOTO_SLOT_<room>_<nn>` | memory frame |
| `CAM_` | camera |
| `COLL_<room>` | collision |
| `NAV_<room>` | nav mesh |

The `FIXTURE_` prefix marks placeholder art and must never ship.

## Versioning

- `version` is semver, `"1.0.0"`. Integer `1` (the Blender files) is read as major 1.
- The validator rejects any other major with `UNSUPPORTED_VERSION` and stops.
- A minor bump adds optional fields. Readers ignore unknown fields.
- A major bump changes the meaning of a field.
- Character manifests version the same way.

## Environment manifest (`contracts/environment.js`)

```
{ version, units: "metres", up: "+Y", handedness: "right", defaultRoom?, label?,
  rooms: [{ id, name?, bounds:{min,max},
            lod:[{level:0|1|2, file}],          level 0 required
            collision:{file} | {boxes:[{min,max,kind?,obb?}]},   inline = Blender world v1.1
            nav:{file} | {floor, raised:[box{min,max,height} | circle{center_three,radius,height}]},
            lighting:{preset, envMap?, lightmap?, probes?},
            doorways:[{id, to, position, width?, height?}],
            spawns:[{id, position, yaw}],
            anchors:[Anchor], deps?:[file] }] }
```

All file paths are relative to the manifest. Absolute paths, URLs and `..` are rejected.

`validateManifest(json, {exists?})` returns `{ok, errors[], warnings[]}`. Each issue is `{code, path, message}`.

| Code | When |
|---|---|
| `UNSUPPORTED_VERSION` | major is not 1 |
| `MISSING_FILE` | `exists(file)` is false for an LOD, collision, nav, lighting or dep file |
| `DUPLICATE_ID` | room, anchor (global), doorway or spawn (per room), LOD level, or frame/sculpture slot |
| `ANCHOR_OUT_OF_BOUNDS` | an anchor approach/character point, a spawn, or a doorway (0.5 m tolerance) is outside its room bounds |
| `UNKNOWN_ANCHOR_TYPE` | the type is not in `ANCHOR_TYPES` |
| `BAD_DOORWAY` | the doorway leads to an unknown room |
| `INVALID` | wrong shape |

Warnings:
- `ONE_WAY_DOOR`
- `SLOTS` (fewer than 12 frames or 3 sculptures placed)
- `SYNC` (a two-person anchor with local sync)

### Blender adapter (`contracts/blender-world.js`)

`fromBlenderWorld(world, {files?})` returns `{manifest, warnings, errors}`. It reads world v1, v1.1 and v1.2. The test inputs are the v1.1 preview and a frozen copy of v1.2 (`fixtures/blender-world.v1.2.json`).

`errors` lists breaks on the Blender side. `validateBlenderWorld(world, validateManifest)` runs the adapter and the validator together. Adapter errors come back with the code `BLENDER_CONTRACT`.

v1.2 conventions:
- **Direction and yaw:** `facing_three` is a unit vector in three coords. It is preferred over `yaw`, which is radians about +Y measured from +X, so facing = (cos, 0, -sin). Both become engine yaw in degrees, where 0 faces -Z.
- **Contact:** the fields in `contact` (`hips_three`, `hands_three`, `surface_height`) are read. A single `hands_three` point is used for both hands.
- **Exterior:** room `"00"` is the exterior. Its spawns and anchors (`SPAWN_Main_Approach`, `STAIRS_*`) go to `manifest.exterior`, which has no bounds.
- **Kinds:** `ANCHOR_KIND` maps each Blender kind to an engine type. These were added: `dine_table`, `portrait_easel`, `portrait_model`, `portrait_painter`, `gift`, `telescope`, `stairs`, `letter_reader`. `doorway` maps to `door`, and a `seat` whose id contains "dine" maps to `dine_seat`. An unknown kind is an adapter error.
- **Sculptures:** `SCULPTURE_01..03` map to sculpture slots 0..2. Any other sculpture id is an error.
- **Photo slots:** each must be `PHOTO_SLOT_<room>_01..10` with `<room>` equal to its room. The old global names (`04_11..20`) are rejected, and each of the 12 mapped slots must be present.
- **Corridors:** `corridors[]` become `manifest.corridors` with `{id, from, to, start, end, bounds, area, collision:{boxes}, nav:{floor}}`. That is the same shape as a room, so `manifestCollisionToWorld(corridor, world)` adds the side walls and the floor. The loader's `corridorAt(pos)` tests the nav area obb. `roomAt` still returns null in corridors.
- **Lighting:** `rooms[].lighting` (preset, description, up to 4 `dynamic_lights_web`) passes through unchanged. `loadRoom()` returns it as `lighting`, along with the room's `corridors`.
- **Raised nav:** `obb` raised areas (the cinema tiers) are accepted. They go into collision as their AABB.

Earlier versions:
- **Collision and nav (v1.1):** per-room `collision` AABBs (three space, walls split at doors, round rooms as 48 chord boxes; `obb` yaw is in radians) and `nav {floor, raised}` are carried inline. Top-level `exterior_nav` becomes `manifest.exteriorNav`.
- **Web build files:** `room_<id>_lod0.glb` and `room_<id>_lod1.glb`, plus the `deps` entry `props_shared.glb`, all relative to `web_build.dir`.
- **Anchor fields (v1.1):** `facing_three` (a direction vector, or a number in radians) becomes yaw in degrees. `approach_three` becomes `approach.position`, `hips_three` becomes `seat`, and `hands_three` becomes `hands`. `surface_height` becomes `surfaceHeight`.
- **Rooms:** round rooms use their diameter, rectangular ones `size = [x, y]`, which maps to three `[x, z]`.
- **Doorways:** each opening is matched to the `links` partner in its `outward` direction. A spawn goes 1.5 m inside, facing in.
  - Openings with no partner (the main entrance) become exterior spawns only.
  - Open-air rooms (10, 11) get the reverse doorway clamped onto their bounds.
- **Files:** default to the planned web build: `rooms/<id>.glb`, `collision/COLL_<id>.glb`, `nav/NAV_<id>.glb`.
- **Anchors:** see `ANCHOR_KIND` (v1.2 list above).
- **Memory slots:** `MEMORY_SLOT_MAP` maps memory index `i` to a slot id:
  - indices 0-5 → `PHOTO_SLOT_03_01..06`
  - indices 6-11 → `PHOTO_SLOT_04_01..06`
  - slots 07-10 of each gallery stay decorative

  This mapping is stable once shipped. Changing it moves people's photos. Blender confirmed it for v1.2: 01-05 are on the north wall (west to east) and 06-10 on the south wall.

## Anchor spec

```
{ id, type, slot?, order?, node?,
  approach: { position, yaw, radius? },      where the player walks to
  character: { position, facing }            where the body is placed
           | [{ role:"him"|"her"|"any", position, facing }],
  hands?: { left?, right? },                 IK targets, world space
  seat?: { height, position? },
  animation?: { clip, partnerClip?, loop? }, clip names from ANIMATION_CLIPS
  camera?: { mode: follow|orbit|fixed|first_person|over_shoulder, offset?, lookAt?, fov? },
  participants: { min: 1|2, max: 1|2 },
  sync: "local" | "host" | "consent" }       consent = the existing Vote flow
```

`ANCHOR_TYPES`:

| Type | Notes |
|---|---|
| `frame` | slot 0..11 |
| `sculpture` | slot 0..2 |
| `letter` | |
| `seat` | |
| `dine_seat` | |
| `waiter_path` | |
| `dance_floor` | |
| `hand_hold` | |
| `kneel_kiss` | |
| `tiptoe_kiss` | |
| `photo_spot` | |
| `selfie_spot` | |
| `piano` | |
| `gramophone` | |
| `lantern_release` | |
| `tree_wish` | |
| `portrait_date` | |
| `tour_stop` | uses `order` |
| `inspect` | |
| `door` | |

## Character manifest (`contracts/character.js`)

```
{ version, units, up, handedness,
  skeletons: { <id>: { boneMap: { <canonical>: <GLB bone name> } } },
  bases: { male: {id:"m1", file, skeleton, morphs[]}, female: {id:"f1", ...} },
  items: [{ id, slot, file, bases[], hides? }],
  animations: [{ file, clips[] }] }
```

- **Bases** must be `m1`/`f1` (`AVATAR_BASES`).
- **Real bases** (character session, lamour-chars `2e1c3cd`): `male_m1.glb` and `female_f1.glb`. They are Draco-compressed and use the MakeHuman default rig (163 bones). `glbJson()` and `validateCharacterGltf()` check a base from the JSON chunk alone, with no Draco decode. Frozen JSON chunks are in `fixtures/characters/*.gltf-json.json`.
- **Morphs:** the 13 `AVATAR_MORPHS` split into two kinds:
  - `height` is a uniform **root scale**, not a morph.
  - The other 12 (`MESH_MORPHS`) ship as pairs `<name>` and `<name>_neg`. `morphWeights(morph)` sends v > 0 to `<name>` and v < 0 to `<name>_neg`, both clamped to 0..1.
  - Extra targets: `lid_mono`, `lid_hooded`, `smile`.
  - Required targets: 24. All targets: 27 (`MORPH_TARGETS`).
- **Height scale:** `rootScale = 1 + height * HEIGHT_SCALE_RANGE`, with the range at **0.06**. This is a placeholder until the character session gives a range.
- **Anchor empties** (`ANCHOR_NODES`), with their parent bone:
  - `anchor_eyes` and `anchor_lips` [head]
  - `anchor_hand_L` and `anchor_hand_R` [wrist]
  - `anchor_waist` [spine03]
  - `anchor_seat` [root]

  Camera eye height is `eyeHeight(anchor_eyes rest Y, rootScale)`. `restPosition(gltf, name)` composes node TRS up the parent chain. At rest the eyes are at 1.624 m for m1 and 1.348 m for f1.
- **Facing:** the bases face **+Z**, which is the glTF front. Engine yaw 0 faces -Z, so the character root needs a 180° yaw offset.
- **Slots:** `hair`, `brows`, `facialHair`, `clothing`, `shoes`, `accessories`.
- **Bone map:** canonical names are the VRM 1.0 humanoid names.
  - Required: `hips spine chest neck head`, then `left/right` + `UpperLeg LowerLeg Foot Shoulder UpperArm LowerArm Hand`.
  - Optional: `upperChest jaw left/rightEye left/rightToes`, and the finger joints `<side><Thumb|Index|Middle|Ring|Little><Proximal|Intermediate|Distal>`.
  - Two canonical bones may not share one GLB bone.
  - `MAKEHUMAN_BONE_MAP` maps the MakeHuman rig onto these names. Split bones map to the upper segment (01).
    - Trunk and head: hips `root`, spine `spine05`, chest `spine03`, upperChest `spine01`, neck `neck01`, head `head`, jaw `jaw`, eyes `eye.L/R`.
    - Legs: upperLeg `upperleg01`, lowerLeg `lowerleg01`, foot `foot`, toes `toe1-1`.
    - Arms: shoulder `clavicle`, upperArm `upperarm01`, lowerArm `lowerarm01`, hand `wrist`.
    - Fingers: thumb through little are `finger1..5-1..3`.
    - Bones left unmapped: `shoulder01`, the `metacarpal*` bones, the 02 segments, `pelvis.*`, `breast.*`, and the face bones.
- **Clips (`ANIMATION_CLIPS`):** idle, walk, run, turns, sit_down/sit_idle/stand_up, hold_hand_walk, waltz/twirl/dip lead and follow, kneel_hand_kiss/receive_hand_kiss, tiptoe_kiss/receive_kiss, selfie_hold, pose_peace, pose_heart, wave, cheers, eat, drink, play_piano, release_lantern, make_wish, talk.
  - A missing clip is a warning. Gameplay keeps its procedural pose.

## LOD rules

- Level 0 is full detail and required. Levels 1 and 2 are cheaper.
- `TIER_LOD = {high:0, mid:1, low:2}`. `pickLod` takes the coarsest level that is not above the tier's preference, else the finest one available.
- `detectTier()` returns:
  - `low` when deviceMemory ≤ 2, cores ≤ 2 or maxTextureSize < 4096
  - `mid` on touch devices or ≤ 4 GB
  - `high` otherwise

  The template's PERF governor may override it.
- Room loading takes one LOD per room. Collision is always loaded with the room. Nav files are declared but not loaded by `el` (gameplay owns navigation).

## Runtime modules

- `createAssetManager({THREE, GLTFLoader, DRACOLoader?, dracoPath?, MeshoptDecoder?, KTX2Loader?, renderer?, tier?})` returns an object with:
  - `load(url)`: a promise cached per URL. Each call adds a reference. A failed load is not cached.
  - `release(url)`: frees at zero references.
  - `dispose(url)`: frees now: geometries, materials, textures, skeleton bone textures, each once.
  - `refCount`, `has`, `urls`, `pickLod`, `disposeAll`
- `createEnvironmentLoader({assets, manifest, baseUrl?, onError?})` returns an object with:
  - `loadRoom(id, {preloadNeighbours=true})`
  - `preload(ids)`
  - `unloadRoom(id)`
  - `roomAt([x,y,z])`: the smallest containing room, or null
  - `enterRoom(id)`: keeps the room plus its doorway neighbours and unloads the rest
  - `neighbours(id)`, `loaded()`
  - Inline collision is returned as is. Only GLB collision is fetched.
- `manifestCollisionToWorld(room, world)` (`assets/collision-adapter.js`) feeds an engine/core `CollisionWorld` (eb3875b) through `addBox`:
  - each collision AABB
  - a floor slab with its top at `nav.floor`
  - raised boxes up to their `height`
  - circles as 8 strips

  `groundAt` then returns the dais and step heights. This was checked against the real `CollisionWorld`: dais 0.3, floor 0. The adapter does not import core.

## Vendoring GLTFLoader / DRACOLoader (no CDN; CSP `script-src 'self'`)

`public/assets/three.r170.lamour.js` is a classic global build. It ships **no** GLTFLoader or DRACOLoader. `node_modules/three` is not installed, and the repo's `package.json` does not depend on three, so nothing was vendored.

To vendor them, use exactly r170 so the loaders match the core:
1. `npm i -D three@0.170.0` (MIT, free).
2. Copy these files into `public/templates/engine/vendor/`:
   - `node_modules/three/examples/jsm/loaders/GLTFLoader.js`
   - `DRACOLoader.js`
   - `KTX2Loader.js`
   - `examples/jsm/libs/meshopt_decoder.module.js`
   - `examples/jsm/utils/BufferGeometryUtils.js`
   - `examples/jsm/libs/draco/gltf/*` → `vendor/draco/`
   - `examples/jsm/libs/basis/*` → `vendor/basis/`
3. Those files `import ... from 'three'`. The page is not a module build, so either:
   - add an import map `{"imports":{"three":"/templates/engine/vendor/three-global.js"}}`, where that shim re-exports `window.THREE` (the import map must be allowed by the CSP; an inline import map needs a hash), or
   - rewrite the specifier to the shim path during the copy (preferred, no CSP change).
4. Draco and Basis decoders use WASM and workers. The CSP then needs `'wasm-unsafe-eval'` and `worker-src 'self' blob:`. If Blender ships meshopt and KTX2 as planned, Draco is unnecessary.

# GLB contract: Blender rooms into the 3D template

The technical contract between the Blender export (`art/blender/`, see `art/blender/PIPELINE.md` and
`manifest.example.json`) and `public/templates/3d.html`. The art session produces files that pass section 10.
The template session loads them as described here. The same contract is the asset-side interface for the
game engine being built under `public/templates/engine/` (section 11): any consumer that reads the manifest
and GLBs described here must work without knowing which Blender script produced them. Numbers come from the profile in `docs/PERF-3D.md`.

Three.js version: r170 (feature/character-creator, `public/assets/three.r170.lamour.js`). Its UMD bundle does
not include `GLTFLoader`, `DRACOLoader`, `KTX2Loader` or `MeshoptDecoder`. Ship them as one extra local file,
`public/assets/three.r170.loaders.<hash>.js`, built from `three/examples/jsm` (MIT) with the same bundler that
produced the core file. Never load them from a CDN: the template CSP allows `script-src 'self'` only.

## 0. Current state against this contract (2026-12-02)

This document is the **target** (manifest version 2). The export that exists today is the interim format below.
Both sides build against the interim format until a change request moves a part of it to the target.

| Topic | Target (sections 1-11) | Today (`art/blender/export_web.py`) |
|---|---|---|
| Manifest | `public/museum/manifest.<hash>.json`, integer `version: 2`, `lods[]` per room | `art/blender/out/world_manifest.json` v"1.3" (rooms, anchors, collision, nav) + `out/web/web_manifest.json` (props, sizes) |
| Files | `rooms/<room_id>.lod<n>.<hash8>.glb`, names like `rotunda` | `room_<two-digit id>_lod<0|1>.glb`, ids `00`-`13` |
| Compression | meshopt + KTX2 | Draco level 6 + WebP 82, textures at most 1024 px |
| Root and anchor nodes | `ROOM_<id>`, `INTERACT_*`, `ENTRY_*` in the GLB | anchors live only in the manifest; the GLB holds geometry |
| Library props | — | `props_shared.glb`, one node per asset with `extras.asset_id`, placed from `web_manifest.rooms[id].props` |
| Lighting | baked | not baked yet; lightmaps come from `art/blender/gpu/job_bake_lightmaps.py` (TEXCOORD_1) |
| Checks | section 10 | `art/blender/validate_web.py` (6 open problems, `docs/3D-STATE.md`) |

## 1. Naming and manifest

Output tree (published copy of `art/blender/export/`):

```
public/museum/
  manifest.<hash8>.json                 the only file the template looks up by a fixed pointer (see 5)
  rooms/<room_id>.lod0.<hash8>.glb
  rooms/<room_id>.lod1.<hash8>.glb
  rooms/<room_id>.lod2.<hash8>.glb      optional; required for rooms over 60k triangles at LOD0
  tex/<name>.<hash8>.ktx2               only if shared between rooms; otherwise embedded in the GLB
  decoders/draco_wasm_wrapper.<hash8>.js, draco_decoder.<hash8>.wasm
  decoders/basis_transcoder.<hash8>.js, basis_transcoder.<hash8>.wasm
```

- `room_id`: lowercase `[a-z0-9_]+`, equal to `ROOM_<room_id>` in the master file
  (`rotunda`, `gallery`, `cinema`, `ballroom`, `restaurant`, `lake_terrace`, `gift_room`).
- `<hash8>`: first 8 hex chars of SHA-256 of the file bytes, computed after compression. Never hand-written.
- Node names inside a GLB follow the prefixes in `PIPELINE.md` (`STATIC_`, `FURN_`, `INTERACT_`, `ANIM_`,
  `FRAME_xx_IMG`, `SCREEN_xx_IMG`, `DOOR_<to>`, `COL_`, `NAV_`, `ENTRY_`). The exporter must keep names
  (gltf-transform `prune`/`join` must not touch nodes named in the manifest; run `join` with `--keepNamed`).
- The manifest is `manifest.example.json` plus these fields per room (bump `version` to 2):

```json
{
  "id": "rotunda",
  "priority": 0,
  "lods": [
    { "file": "rooms/rotunda.lod0.1a2b3c4d.glb", "bytes": 1830000, "tris": 58000, "texBytesGPU": 22000000, "maxDistance": 18 },
    { "file": "rooms/rotunda.lod1.9f8e7d6c.glb", "bytes": 610000,  "tris": 19000, "texBytesGPU": 6000000,  "maxDistance": 40 },
    { "file": "rooms/rotunda.lod2.0a0b0c0d.glb", "bytes": 120000,  "tris": 3000,  "texBytesGPU": 1000000,  "maxDistance": 1e9 }
  ],
  "neighbours": ["gallery", "restaurant"],
  "compression": { "geometry": "meshopt", "textures": "ktx2-uastc+etc1s" }
}
```

  `file` in v1 becomes `lods[0].file`. `priority` 0 is the spawn room. `bytes`, `tris`, `texBytesGPU` are
  written by the export script, not by hand, and the acceptance test (section 10) checks them against the file.

## 2. Compression (free tools only)

Toolchain: Blender glTF exporter (no compression) then `@gltf-transform/cli` (MIT) plus the KTX-Software `toktx`
binary (Apache-2.0) that gltf-transform calls. Both are free; nothing proprietary.

Geometry: **meshopt** is the default, Draco is the fallback choice.

| | meshopt (`EXT_meshopt_compression`) | Draco (`KHR_draco_mesh_compression`) |
|---|---|---|
| Decoder | ~20 kB JS, plain JS + inline WASM, no worker needed | ~300 kB WASM + wrapper, runs in workers |
| Decode speed | very fast (GB/s), main thread is fine | slow on phones, needs workers |
| Ratio | good, best after gzip/brotli | best raw ratio |
| Morph targets, animation | yes | positions/normals only, no animation data |

Rooms are static, mostly flat-shaded architecture with baked textures, so meshopt + server Brotli is close to
Draco in bytes and much cheaper to decode on a phone. Use Draco only for a single heavy organic asset
(e.g. the jacaranda tree) if it saves over 30 percent after Brotli.

Textures: **KTX2 / Basis Universal**.
- Base color, emissive: ETC1S (`--quality 128`), small on the wire, decodes to a GPU-compressed format.
- Normal, ORM: UASTC (`--level 2 --rdo 1`, then zstd), keeps detail where ETC1S blocks show.
- Max 2048 px on any side for LOD0 hero surfaces (rotunda floor, ballroom ceiling), 1024 px otherwise,
  512 px at LOD1, 256 px at LOD2. Power of two. Mipmaps generated by toktx.

Reference command per room (run by the export script, not by hand):

```sh
npx @gltf-transform/cli copy  raw/rotunda.glb  /tmp/a.glb
npx @gltf-transform/cli dedup /tmp/a.glb /tmp/a.glb
npx @gltf-transform/cli prune /tmp/a.glb /tmp/a.glb
npx @gltf-transform/cli weld  /tmp/a.glb /tmp/a.glb
npx @gltf-transform/cli resize /tmp/a.glb /tmp/a.glb --width 2048 --height 2048
npx @gltf-transform/cli etc1s /tmp/a.glb /tmp/a.glb --slots "{baseColorTexture,emissiveTexture}" --quality 128
npx @gltf-transform/cli uastc /tmp/a.glb /tmp/a.glb --slots "{normalTexture,occlusionTexture,metallicRoughnessTexture}" --level 2 --rdo --zstd 18
npx @gltf-transform/cli meshopt /tmp/a.glb rooms/rotunda.lod0.glb --level medium
```

LOD1/LOD2 add `simplify --ratio 0.33 --error 0.002` / `--ratio 0.06 --error 0.01` (gltf-transform uses
meshoptimizer's simplifier) and smaller `resize`. Then hash and rename.

Why this matters here: today every texture is a `CanvasTexture` uploaded as uncompressed RGBA8 with mipmaps,
about 5.3 MB of GPU memory per 1024 px texture. A 1024 px ETC1S/ASTC texture is about 0.7-1.3 MB on the GPU.

## 3. Per-asset budgets (mobile is the target, desktop gets the same files)

The current procedural scene, idle on the title view, draws 175-230 calls and 0.64-0.70 M triangles per frame
(shadow passes included), with an estimated 73-132 MB of GPU textures and buffers (see PERF-3D.md).
The GLB scene must come in at or below that when the visitor stands anywhere.

| Asset | LOD0 tris | LOD0 textures (GPU) | Wire size (LOD0, compressed) | Materials |
|---|---|---|---|---|
| Room shell (STATIC_, merged) | 40k | 4 maps x 1024 (one 2048 allowed) | 1.5 MB | 4 |
| Furniture item (FURN_) | 4k | shares a room atlas | 150 kB | 1 |
| Interactable (piano, gramophone, table) | 8k | 1 set x 1024 | 300 kB | 2 |
| Plant / tree (Poly Haven) | 12k, alpha-tested leaves as cards | 1 set x 1024 | 600 kB | 2 |
| Sculpture | 10k | 1 set x 1024 | 400 kB | 1 |
| Frame (FRAME_xx) | 300 | shares atlas; picture plane uses the user photo | 20 kB | 1 + photo |
| Collision (COL_) | 2k, never rendered, no UV/normal | none | 30 kB | 0 |

Totals per room at LOD0: 60k triangles, 30 MB GPU texture memory, 2.5 MB on the wire, 40 draw calls after
merging by material. Whole visible set (current room LOD0 + neighbours at LOD1 + the rest at LOD2 or unloaded):
150k triangles, 120 draw calls, 80 MB GPU textures, 2 shadow-casting lights at most.

## 4. LOD rules

- LOD0: the room the camera is inside, and any room within `lods[0].maxDistance` of the camera.
- LOD1: neighbours (listed in `neighbours`) seen through a door, and rooms within `lods[1].maxDistance`.
- LOD2: everything else that is still in view (the aerial / exterior view); else not loaded.
- Switching uses `THREE.LOD` per room root with hysteresis of 10 percent on the distance to stop flicker.
- LOD1 and LOD2 keep every node named in the manifest (frames, doors, interactables, entries) at the same
  world position; only geometry and textures get cheaper. Picture planes keep UV 0-1 at every LOD.
- Collision (`COL_`) is one level only and is loaded with LOD0 or LOD1, whichever comes first.
- Shadows: only LOD0 meshes cast shadows. LOD1/LOD2 receive only.

## 5. Lazy loading by room, priority queue

Load order, one shared queue, at most 2 GLB fetches and 1 decode in flight on phones (4 / 2 on desktop):

1. `manifest` (tiny, fetched at boot in parallel with the template script).
2. Spawn room (`priority: 0`) LOD1 first, then its LOD0. The loading screen hides after LOD1 is on screen.
3. Spawn room's `neighbours` at LOD1.
4. Everything else at LOD2, in `priority` order, only when the browser is idle (`requestIdleCallback`, or
   `setTimeout(0)` chunks on Safari).
5. On camera movement, re-rank: priority = distance from the camera to the room bounds, minus a bonus for
   the room the visitor walks toward (velocity dot door direction). An item already decoding is not cancelled;
   a queued fetch is dropped with `AbortController` if it falls out of the top 4.

Each step ends with `renderer.compileAsync(room, camera)` (r170, uses `KHR_parallel_shader_compile`) before
the room is added to the scene, so shader linking never lands on a frame.

## 6. HTTP caching

- Every GLB, KTX2, WASM and loader JS file has a content hash in its name, so it is served with
  `Cache-Control: public, max-age=31536000, immutable`.
- The manifest is the only mutable pointer. Two options, pick one:
  a. the template embeds the manifest file name (`manifest.<hash>.json`) at publish time, so it is immutable too; or
  b. `museum/manifest.json` served with `Cache-Control: no-cache` (revalidate with ETag, 304 in a few ms).
- Next.js serves `public/` with `Cache-Control: public, max-age=0` by default. Add a `headers()` entry in
  `next.config.ts` for `/museum/:path*` and `/assets/:path*` once those files are hashed. `three.r170.lamour.js`
  today has no hash, so it cannot be immutable yet: rename to `three.r170.lamour.<hash>.js`.
- Serve `.glb`, `.wasm`, `.ktx2` with correct types (`model/gltf-binary`, `application/wasm`, `image/ktx2`).
  `application/wasm` is required for `WebAssembly.instantiateStreaming`.
- Brotli on `.glb`/`.wasm`/`.js` (Vercel does this for static files); not on `.ktx2` with zstd supercompression.
- For gifts stored on R2 (`*.r2.cloudflarestorage.com`) the same headers must be set on upload
  (`CacheControl` metadata), since R2 does not add them.

## 7. CSP impact (src/proxy.ts, TEMPLATE_CSP)

Current template CSP: `script-src 'self' 'unsafe-inline'`, `connect-src 'self' data: blob: <R2> ...`,
`worker-src 'self' blob:`.

| Need | Directive change | Why |
|---|---|---|
| Fetch GLB/KTX2/WASM from same origin | none (`connect-src 'self'` already) | |
| Fetch from R2 bucket | none (`<R2>` already in connect-src) | |
| Any WASM decoder (Draco, Basis, meshopt's WASM path) | add `'wasm-unsafe-eval'` to `script-src` | Chrome and Safari block `WebAssembly.compile/instantiate` without it when a CSP has no `'unsafe-eval'`; production has none. This is the one change that breaks silently if missed. |
| Draco / Basis workers | none (`worker-src 'self' blob:` covers both the file and the blob: URL three's loaders create) | DRACOLoader and KTX2Loader build workers from `blob:` URLs |
| Decoder files from a CDN | not allowed; keep decoders local | `script-src`/`connect-src` would need the CDN host |
| GLB textures as `blob:` / `data:` images | none (`img-src` has `data: blob:`) | GLTFLoader turns embedded images into blob URLs |

The app pages (`APP_CSP`) need nothing: the template runs in a same-origin iframe with its own CSP.
Do not add `'unsafe-eval'`; `'wasm-unsafe-eval'` is enough and narrower.

## 8. Fallbacks

In this order, decided once at boot and remembered in `localStorage('lamour-q')` like the current tier:

1. WebGL2 + KTX2 support (`KTX2Loader.detectSupport(renderer)`) and WASM: full GLB path.
2. No `'wasm-unsafe-eval'` / WASM fails / decoder fetch fails within 8 s: load `*.lod1` built **without**
   KTX2 (WebP textures) and without meshopt. The export script writes these as
   `rooms/<id>.lod1.plain.<hash>.glb` and the manifest lists them under `lods[1].fallback`.
3. GLB fetch fails for a room: keep the current procedural builder for that room (the template keeps
   `buildRotunda()` etc. until every room has shipped and passed section 10 for two releases).
4. WebGL context creation fails or the `webglcontextlost` handler fires twice in a session: show the 2D template
   (already exists) with the same gift data.
5. Per-room error never blocks the others: each room promise resolves to `null` on failure and is logged once.

## 9. Memory disposal

- A room further than 2 rooms away (by `neighbours` graph) for more than 20 s is unloaded: remove from scene,
  then for every mesh `geometry.dispose()`, for every material every texture slot `.dispose()` then
  `material.dispose()`. Keep a `Set` per room of what it created; never dispose shared assets (user photos,
  avatar materials, shared `tex/` files are reference-counted).
- Call `renderer.renderLists.dispose()` after an unload.
- `KTX2Loader` and `DRACOLoader` workers: `dispose()` the loaders when the queue is empty for 30 s; recreate on
  demand. A phone keeps no idle decoder workers.
- Keep only the parsed GLB result, not the `ArrayBuffer` (do not hold the fetch response).
- Video textures on `SCREEN_xx_IMG`: pause and `src = ''` the video element when its room unloads.
- Check: after walking rotunda -> gallery -> cinema -> rotunda, `renderer.info.memory.geometries` and
  `.textures` return to within 5 percent of the first rotunda visit.

## 10. Acceptance tests the integration must pass

Automated (run with `node scripts/profile-3d.mjs` and a gltf-transform validation script in CI):

1. `npx @gltf-transform/cli validate` (Khronos validator) reports 0 errors for every GLB.
2. Every manifest `node` exists in its GLB; every `file` exists and its hash matches its bytes; `tris`,
   `bytes`, `texBytesGPU` in the manifest are within 2 percent of the measured values.
3. Budgets in section 3 hold for every file (script fails the build otherwise).
4. Production build, headless Chromium, mobile emulation (390x844, DPR 3), CPU 4x throttle, cache empty:
   loading screen hidden in under 3.0 s after navigation; under 5.0 s at 6x.
5. Repeat visit (warm HTTP cache): all hashed files come from cache (0 bytes over the network except the HTML
   and manifest if option 6b is used).
6. Steady state at 4x on the mobile profile: median frame under 33 ms, p95 under 50 ms, draw calls under 150,
   triangles under 200k, estimated GPU memory under 150 MB.
7. No `compileShader`/`linkProgram` call in any frame after the loading screen hides, except while a new room
   is being added via `compileAsync` (measured by the hooks in the profile script).
8. CSP: zero `securitypolicyviolation` events during a full walk through every room.
9. Fallback: with WASM disabled (`--js-flags=--noexpose-wasm`) the spawn room still renders via section 8 step 2.
10. Disposal check of section 9 passes.
11. Every `FRAME_xx_IMG` shows a user photo letterboxed without stretching at LOD0 and LOD1.

Manual: phone check on one mid-range Android (Chrome) and one iPhone (Safari), walk all rooms, no context loss.

## 11. Engine interface (`public/templates/engine/`)

The engine consumes only the manifest and the files it points to. Everything below is normative for both
the export script and the engine loader.

### Manifest version

- Top-level `"version"` is an integer. This document defines **version 2**
  (`manifest.example.json` is version 1: one `file` per room, no `lods`).
- Additive, optional fields do not bump the version. Renaming, removing, or changing the meaning or unit of a
  field does.
- The engine declares the versions it supports (`SUPPORTED = [2]`). On an unknown version it refuses the
  manifest, logs once, and uses fallback step 3 of section 8. It never guesses.
- Also top level: `"units": "meters"`, `"up": "+Y"`, `"generator"` (script name + git hash of the Blender repo),
  `"rooms": [...]`.

### Room ids (fixed set for version 2)

| id | Role | priority | neighbours |
|---|---|---|---|
| `rotunda` | spawn, central hall | 0 | `gallery`, `restaurant`, `ballroom`, `lake_terrace` |
| `gallery` | photo frames 00-11 | 1 | `rotunda`, `cinema`, `gift_room` |
| `restaurant` | food / sit / eat interactions | 2 | `rotunda` |
| `ballroom` | dance | 2 | `rotunda` |
| `cinema` | video screen | 3 | `gallery` |
| `gift_room` | gift reveal | 3 | `gallery` |
| `lake_terrace` | exterior, sky, fireworks | 3 | `rotunda` |

Priorities and neighbours are a proposal from the current floor plan; the art session confirms them in the manifest, which wins. Adding a room is additive (no version bump); renaming or removing one is a version bump. Ids match
`ROOM_<id>` in the master `.blend` and `[a-z0-9_]+`.

### Anchors

Every point the engine needs is a named node in the GLB **and** an entry in the manifest (the manifest copy
lets the engine place things before the GLB arrives). The node is the truth; the acceptance test checks they
agree within 1 cm and 1 degree.

| Manifest array | Node name | Fields | Engine use |
|---|---|---|---|
| `entries[]` | `ENTRY_<id>` (empty, -Y forward in Blender) | `id`, `position`, `rotationY` | spawn / arrive through a door |
| `doors[]` | `DOOR_<to_room>` | `node`, `to`, `toEntry`, `position` | trigger volume, preloads `to` at LOD1 |
| `anchors[]` | `INTERACT_<id>` | `id`, `node`, `action`, `position`, optional `rotationY`, `seats` | interaction prompt |
| `photoSlots[]` | `FRAME_<00-11>_IMG` | `slot`, `node`, `size [w,h]`, `position`, `normal` | user photo texture |
| `videoScreens[]` | `SCREEN_<00..>_IMG` | `id`, `node`, `size`, `position` | video texture |
| `sculptures[]` | `INTERACT_sculpt_<00-02>` | `slot`, `node`, `position` | `sculpt[slot]` |
| `nav[]` | `NAV_<n>` | `[x,y,z]` | walk graph / tour |
| `collision[]` | `COL_<name>` | node names | physics, never rendered |

`action` is one of `look`, `sit`, `dance`, `eat`, `play` (piano), `listen` (gramophone), `kneel`, `inspect`.
A new action is additive; the engine ignores unknown actions with one warning. All positions are room-local
(relative to the room's `position`/`rotationY`), metres, +Y up.

### LOD naming

- File: `rooms/<room_id>.lod<0|1|2>.<hash8>.glb`; WASM-free fallback `rooms/<room_id>.lod1.plain.<hash8>.glb`.
- Inside each file the room root node is named `ROOM_<room_id>` at every LOD, and every anchor node listed
  above exists at every LOD with the same name and transform.
- Manifest: `lods[i]` index equals the LOD number; `lods[0]` is required, `lods[1]` required for rooms over
  20k triangles, `lods[2]` required over 60k (section 1).
- The engine may skip a LOD level it does not need; it must not assume `lods.length === 3`.

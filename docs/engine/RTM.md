# Requirements Traceability Matrix: 3D engine (branch engine/assets)

Base: `b8e2f64` (feature/character-creator). Line refs are `public/templates/3d.html` at that commit.

Status:
- **existing**: works today in the single-file template (procedural geometry).
- **engine-module**: needs (or has) a module under `public/templates/engine/` to move it onto manifest-driven assets.
- **pending-asset**: blocked on art (Blender world GLBs or character GLBs) that does not exist yet.
- **future-flag**: not built. Ships behind a flag after launch (Dec 6).

Engine column: the contract or module that carries the requirement. `env` = `contracts/environment.js`, `chr` = `contracts/character.js`, `bw` = `contracts/blender-world.js`, `am` = `assets/asset-manager.js`, `el` = `assets/environment-loader.js`. Gameplay modules belong to the engine/core and engine/gameplay owner.

## A. Features found in 3d.html

| # | Feature | Where (3d.html) | Status | Engine contract / module | Notes |
|---|---|---|---|---|---|
| A1 | Boot snapshot, gift export (self-contained page) | 612-833, `downloadURL` 6210 | existing | none | Gift export inlines the page. Streamed GLBs will need an export policy (see Blockers). |
| A2 | Data model: 12 frames, 3 sculptures, letter, look, theme | 879-957 | existing | `env` MEMORY_SLOTS/SCULPTURE_SLOTS | Mirrors `src/lib/museum-contract.mjs`. |
| A3 | IndexedDB persistence | `IDB` 961 | existing | none | |
| A4 | Procedural textures and paintings (frame themes) | 1030-1504 | existing | none | Sample art for empty frames. |
| A5 | Audio: Salamander piano samples, music playlist | `Audio` 1533, `Music` 1687 | existing | none | |
| A6 | Scene, materials, glow, static batching | 1743-1909 | existing | `am` | Replaced by room GLBs and `am` disposal. |
| A7 | Procedural museum: rotunda, wings, conservatory | `buildRotunda` 2111, `buildEastWing` 2787, `buildWestWing` 2826, `buildConservatory` 2850 | existing, pending-asset | `env` rooms, `el` | Blender world has 12 rooms (preview contract). |
| A8 | Piano and gramophone props | `buildPiano` 2202, `buildGramophone` 2231 | existing | `env` anchor `piano`, `gramophone` | |
| A9 | Restaurant room, bar, food models | `REST` 2276, `buildBar` 2628, `buildRestaurant` 2669, `foodModel` 2485 | existing, pending-asset | `env` `dine_seat`, `waiter_path` | Blender: room 08, 6 tables x 4 seats. |
| A10 | Particles, floor and sky lanterns (decor) | `buildParticles` 2953, sky lanterns 2989, update 8383 | existing | none | Decorative only, not wish lanterns (B11). |
| A11 | New Year 2027: trees, garlands, snow, fireworks, aurora | 3059-3465, `buildNYFireworks` 3189 | existing | none | Theme `newyear` vs `classic` (normalizeData 934). |
| A12 | Gallery frames: auto-fit photo/video, placards, uploads | `buildFrameSlots` 3471, `updatePlacard` 3567, `handleUpload` 3647 | existing, pending-asset | `env` `frame` + `bw` MEMORY_SLOT_MAP | |
| A13 | Sculptures (3) with inspect orbit | `sculpts.push` 2174, 2813, 2846 | existing, pending-asset | `env` `sculpture` slot 0..2 | Blender preview has no sculpture anchors yet. |
| A14 | Couple rigs: two-bone IK, procedural gait | `buildAvatar` 3713, `poseLoco` 3914 | existing | `chr` bone map, clips | |
| A15 | Faces, hair, outfits, one-piece skinned body | 4102-4981, `buildSkinBody` 4870 | existing, pending-asset | `chr` bases m1/f1, slots | |
| A16 | Avatar config v1 (13 morphs) applied | `applyLook` 3832 | existing | `chr` MORPH_TARGETS (test keeps = AVATAR_MORPHS) | |
| A17 | Partner waltz: hold, turns, twirl, promenade, dip | `Dance` 4992, `startDance` 5050, `poseDance` 5146 | existing | `env` `dance_floor`, `chr` waltz_* clips | |
| A18 | Interactions with [E] prompts (frame, sculpt, bench, monument, piano, jukebox, dine, dance, arch, tree) | `buildInteractables` 5236, `doInteract` 5285 | existing | `env` ANCHOR_TYPES | Every kind maps to an anchor type. |
| A19 | Inspect view (frames, sculptures) | `openInspect` 5306 | existing | anchor `camera.mode: orbit` | |
| A20 | Sit on benches (consent) | `sitDown` 5390, `poseSit` 3958 | existing | `env` `seat`, `chr` sit_* | |
| A21 | Love letter | `openLetter` 5425 | existing | `env` `letter` | |
| A22 | Arch photo spot | `startPhoto` 5477 | existing | `env` `photo_spot` | |
| A23 | Kneel hand-kiss / tiptoe kiss ("skill") | `Skill` 5517, `doSkill` 5532, `poseSkill` 5588 | existing | `env` `kneel_kiss`, `tiptoe_kiss` | |
| A24 | Camera modes (title, follow, studio, skill orbit) | `Cam` 5711, `Studio` 5734, `updateCamera` 5735 | existing | anchor `camera` | |
| A25 | Input: keyboard, mouse, touch joystick | `Input` 5807 | existing | none | |
| A26 | Guided tour | `Tour` 5902, `startTour` 5903 | existing | `env` `tour_stop` | Tour stops are hard-coded today. |
| A27 | HUD and minimap | `updateHUD` 6135, `MM` 6147, `#mini` 369 | existing | `env` room bounds | The minimap scale (`MM`) is fixed to the old 62 m layout. |
| A28 | Studio editor: names, letter, frames | `openEditor` 6215, `buildEditor` 6228 | existing | none | |
| A29 | Video recorder for frames | `Rec` 6367, `openRecorder` 6368 | existing | none | |
| A30 | Multiplayer (PeerJS), 8-digit room code | `MP` 6441, `mpAttach` 6464 | existing | anchor `sync` | |
| A31 | Chat bubbles | `#chat-bar` 402, submit 6542 | existing | none | |
| A32 | Restaurant dinner (menu book, waiter, orders, cheers) | `MENU` 6561, `WPT` 6620, `Dine` 6635, `Book` 7022 | existing | `env` `dine_seat`, `waiter_path` | Phases: arrive, menu, take, eating. |
| A33 | Jukebox / gramophone songs | `Jukebox` 7182 | existing | `env` `gramophone` | |
| A34 | Selfie camera with poses | `Selfie` 7305, hand shapes 7529 | existing | `env` `selfie_spot`, `chr` pose_* | |
| A35 | Consent voting for shared actions | `VOTE_INFO` 7635, `Vote` 7642 | existing | anchor `sync: "consent"` | |
| A36 | Voice lines (record own voice) | `VoiceSys` 7766, mic 7935 | existing | none | |
| A37 | Hand-holding while walking | `holdTarget` 8215 | existing | `env` `hand_hold`, `chr` hold_hand_walk | |
| A38 | Christmas-tree wish (New Year tree) | `case 'tree'` 5266/5301 | existing | `env` `tree_wish` | It plays a celebration. The wish text is not stored. |
| A39 | Performance governor | `PERF` 8057, `updateShadowCam` 8400 | existing | `am` `detectTier`/`pickLod` | |
| A40 | Relationship counter (days together) | `daysTogether` 951 | existing | none | |

## B. Required features

| # | Requirement | Status | Trace | What's left |
|---|---|---|---|---|
| B1 | Memory slots: 12 | existing, pending-asset | A12; `env` validator checks slot 0..11 unique and warns when fewer than 12 are placed; `bw` MEMORY_SLOT_MAP | Full Blender manifest with `photo_slots`. Confirm PHOTO_SLOT numbering. |
| B2 | Sculptures: 3 | existing, pending-asset | A13; `env` slot 0..2 | Blender has no sculpture anchors yet. |
| B3 | Letters | existing | A21 | Anchor in the Blender room (a monument). |
| B4 | Guided tour | existing, engine-module | A26; `env` `tour_stop` + `order` | Tour stops for the new layout. |
| B5 | Minimap | existing, engine-module | A27; `env` bounds | Redraw from manifest bounds. |
| B6 | Relationship counter | existing | A40 | |
| B7 | Restaurant 16-step sequence | existing (partial), engine-module | A32: 4 phases with timed waiter beats today | The 16 steps need a spec. Anchors `dine_seat` x2 + `waiter_path` waypoints. |
| B8 | Waltz | existing | A17 | Mocap clips optional (`waltz_lead/follow`). |
| B9 | Hand-holding | existing | A37 | |
| B10 | Kneel hand-kiss | existing | A23 | |
| B11 | Tiptoe kiss | existing | A23 | |
| B12 | Sit | existing | A20 | Blender seats: cinema recliners, piano bench, day beds. |
| B13 | Selfie / photo | existing | A22, A34 | |
| B14 | Voice lines | existing | A36 | |
| B15 | Chat | existing | A31 | Multiplayer only. |
| B16 | Wish lanterns (release) | future-flag | A10 is decor only; `env` `lantern_release` | Interaction and a lantern asset. |
| B17 | Atmosphere: starry night | future-flag | sky in `buildSkyAndLights` 1967 | Lighting presets per room (`lighting.preset`). |
| B18 | Atmosphere: sunset | future-flag | frame theme only (1272) | Same. |
| B19 | Atmosphere: sakura | future-flag | frame theme `blossom` only (1290) | Same. |
| B20 | Atmosphere: snow | existing | A11 New Year snow | Needs a stand-alone theme toggle. |
| B21 | Atmosphere: New Year | existing | A11 | |
| B22 | Christmas tree wishes | existing (partial) | A38; `env` `tree_wish` | Store the wish text (contract field). |
| B23 | Piano / gramophone / music | existing | A5, A8, A33 | |
| B24 | Multiplayer 1/2 and 2/2 consent | existing | A30, A35; anchor `participants` + `sync` | |
| B25 | Portrait Date | future-flag, pending-asset | `env` `portrait_date`; Blender room 06 dais + 3 easels | Gameplay spec. |
| B26 | Future activities (cinema, telescope, lake, garden, gift room) | future-flag, pending-asset | Blender rooms 09-13; `bw` maps `telescope`/`gift` to `inspect` | |
| B27 | Environment manifest, validator, room streaming | engine-module (done) | `env` `validateManifest`, `bw` `fromBlenderWorld`, `am`, `el` | Hook into engine/core (other owner). |
| B28 | Character asset manifest | engine-module (done), pending-asset | `chr` `validateCharacterManifest` | Real m1/f1 GLBs. |

## Summary counts

Section A (40 existing features): 40 existing. 8 of them also depend on new art (A7, A9, A12, A13, A15 and others marked pending-asset).

Section B (28 requirements), by primary status:

| Status | Count |
|---|---|
| existing (incl. partial) | 19 |
| engine-module (B27, B28, plus B4/B5/B7 also need work) | 2 done, 3 follow-ups |
| pending-asset (B1, B2, B25, B26, B28) | 5 |
| future-flag (B16-B19, B25, B26) | 6 |

## Blockers

1. **No real assets.** Today the only GLBs are the procedural fixtures in `public/templates/engine/fixtures/` (labelled FIXTURE).
2. **Blender session.** World v1.1 preview has rooms, doorways, links, inline collision and nav heights, but `anchors`, `photo_slots` and `cameras` are still empty. We need:
   - the full `out/world_manifest.json`: anchors (spawn, dance, dine, seat, portrait, gift, telescope), the 20 `PHOTO_SLOT_<room>_<nn>` entries, cameras, and furniture colliders
   - room GLBs `room_<id>_lod0|1.glb` and `props_shared.glb` (status is still "planned")
   - confirmation that `PHOTO_SLOT` numbering is 01-based, and of the `facing_three` type (a vector or radians)
   - **corridor collision and nav:** corridors lie outside every room, so walls there are missing and walking passes through
   - sculpture (3) and letter anchors
   - lighting presets per room

   Diagonal walls are fed as AABBs and stop the player about 1 m early in round rooms. Use the obb once core supports it.
3. **Character session.** We need these assets:
   - `m1`/`f1` skinned GLBs with the 13 morph targets named exactly as `AVATAR_MORPHS`
   - a skeleton bone map onto the VRM humanoid names (`REQUIRED_BONES`)
   - slot items (hair, brows, facialHair, clothing, shoes, accessories)
   - clips named per `ANIMATION_CLIPS`. Missing clips fall back to the procedural poses.
4. **Loaders not in repo.** `three.r170.lamour.js` is a classic global build without GLTFLoader/DRACOLoader, and `node_modules/three` is not installed. See CONTRACTS.md § Vendoring.
5. **Gift export.** The exported single-file gift cannot stream GLBs without a host. A decision is needed.

# Change requests from engine (Claude) to art (ChatGPT)

Owner: Claude writes this file; ChatGPT never edits it. ChatGPT answers each ER in its own `docs/CHANGE-REQUESTS-ART.md`
(`## Re ER-<n>`: status open / doing / done / declined, one line on what and how it was verified). Newest at the bottom.

## ER-1 Lightmaps per room
*Why:* the web palace is lit by one hemisphere light; it looks flat.
*Want:* `room_<id>_lm.glb` + `room_<id>_lightmap.png` + `room_<id>_lm.json` for every interior room, format as written by
`gpu/job_bake_lightmaps.py` (TEXCOORD_1, linear PNG, `intensity`). No visible noise at 1:1.
*Status:* open

## ER-2 Validation to zero
*Why:* phones. *Want:* `validate_web.py` → `PROBLEMS: 0` (room 00 and 08 under 150k triangles, objects in their own room's GLB,
textures ≤ 2048). *Status:* open

## ER-3 Animation clips for room actions
*Want:* sit_down / sit_idle / stand_up, toast, eat, paint (brush strokes, standing and seated), telescope_look, read_letter,
dance_slow (couple, two clips that match), kneel. Same rig and export settings as `walk.glb`, 30 fps, in place (no root motion),
names exactly as listed. *Status:* open

## ER-4 Keep anchor ids
*Want:* never rename or delete an anchor id in `world_manifest.json`; positions may change (rerun `stage7_gameplay.py`).
*Status:* standing rule

## ER-5 Lightmaps the web player can use (engine side is ready)
*Done on the engine side:* `art/blender/out/web/walk.html` loads `lightmaps/room_<id>_lm.json` (next to the room GLBs), swaps the room for
the baked geometry, keeps each material's look by **name** from `room_<id>_lod*.glb` and shows colour x baked light (key **L** toggles,
`?lmgain=` scales, `?lm=0` disables). Tested with a CPU test bake of room 09 (8 samples, 512 px): 213 of 214 materials matched.
*Measured on the weak Intel UHD machine, GPU time per frame:* room 09 baked 28.5 ms against 20.8 ms live, because the baked GLB holds the
room's full-detail statics as 214 separate primitives.
*Want, from the art side:*
1. Write the bake results into `blender/out/web/lightmaps/` (also keep them in `output/lightmaps/`), so `05_EXPORT_WEB.bat` ships them.
2. In `room_<id>_lm.glb`: one primitive per material (join by material before export), Draco + WebP like the room GLBs, and the same
   decimation as LOD1 for dense meshes; target: baked room no slower than the live room (`__walkApi.bench()` in the browser console).
3. Keep material names identical to the room GLBs (the look is matched by name). Report any material the engine cannot match.
4. Denoise the atlas (OIDN); add `"colorspace": "srgb"` or `"linear"` to the json to say how the PNG was written.
5. Rooms 08 and 02 have 1700-2100 draw calls: merging static meshes by material in the room GLBs is the biggest frame-time win.
*Status:* open

## ER-6 [P0 environment] Spawns inside furniture
*Why:* `SPAWN_03` (-37, 0, 0 three) is inside a 1.56 m tall box (x -37.87..-36.13, z -0.52..0.52); `SPAWN_04` is the same
kind of case. A player who arrives there is pushed out sideways on the first frame.
*Want:* every `SPAWN_*` and `door_to_*` point at least 0.6 m from any collision box, on free floor, facing into the room.
*Check:* engine `world.html` walk test reaches all 13 spawns (it does today only because the engine moves the goal to the nearest free cell).
*Status:* open

## ER-7 [P0 environment] Anchors with no free approach
*Why:* the engine nav grid (0.25 m cells, body radius 0.26 m) finds no free cell within 2 m of `PIANO_Bench`'s approach point,
and the nearest free cell to `TELESCOPE_Eyepiece` is 2.1 m away, so neither can be used. 113 of 115 interaction anchors are fine.
*Want:* a clear strip at least 0.6 m wide and 0.8 m deep in front of each anchor's `approach_three`, in the collision boxes as well as the
art; `approach_three` itself on free floor.
*Status:* open

## ER-8 [P0 environment] Triangle budget and real LOD1
*Why:* measured in a visible browser on the Intel UHD machine, 1280x720, after the engine merged statics by material (5020 -> 393 draw
calls for the whole palace): entrance 29-36 FPS at 4.5 M visible triangles, rotunda 23-25 FPS at 4.1 M. The GPU is now limited by
triangles. `room_03`, `room_04`, `room_10`, `room_11` `lod1` are byte-identical to `lod0`.
*Want:* LOD1 really reduced (about 30-40 % of LOD0) for every room; visible from any spot under 1.5 M triangles on desktop LOD0 and
under 300 k on phones (LOD1). This puts numbers on ER-2.
*Status:* open

## ER-9 [P0 environment] Garden doorway drop
*Why:* the floor of room 11 (Secret Garden) is 35 cm below the corridor at its doors with nothing in between. The engine raised its step
limit to 36 cm so players are not trapped, but a 35 cm single step looks and feels wrong and hides real geometry errors.
*Want:* two risers of at most 18 cm (or a ramp under 10 degrees) at every doorway where the floor height changes; collision and nav
`raised` areas updated to match. The engine will go back to a 0.25 m step limit once this lands.
*Status:* open

## ER-10 [next phase, characters/animation] Clips the engine needs before GLB characters replace the stand-ins
*Want:* `idle`, `run`, `turn_left`, `turn_right`, `hold_hand_walk`, `sit_down`, `sit_idle`, `stand_up`, in place (no root motion),
30 fps, same rig and export settings as `walk.glb`. In `walk.glb` the elbows are bent ~40 degrees and the hands sit in front of the body:
relax them to ~10 degrees. Gameplay keeps the capsule stand-ins until at least `idle` and `walk` exist (never a T-pose).
*Status:* open, next phase

## ER-11 [next phase, characters] Palm contact anchors and a grip pose
*Why:* hand-holding IK currently puts both wrists on one point, so the hands pass through each other.
*Want:* on m1 and f1, empties `palm_L` / `palm_R` parented to `wrist.L` / `wrist.R` at the centre of the palm with +Z out of the palm
and +Y along the middle finger; plus a short `hold_grip_L` / `hold_grip_R` finger-only clip (fingers wrapped around a partner's hand).
*Status:* open, next phase

## ER-12 [next phase, characters] f1 dress skinning
*Why:* in `walk.glb` on `female_f1.glb`, the hip shows through the dress at t = 0.55 s (side view).
*Want:* dress weights follow the pelvis/upper legs smoothly; check walk, sit and waltz extremes.
*Status:* open, next phase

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

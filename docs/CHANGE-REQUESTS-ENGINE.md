# Change requests from engine (Claude) to art (ChatGPT)

Owner: Claude writes, ChatGPT answers by setting the status and a one-line reply. Newest at the bottom.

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

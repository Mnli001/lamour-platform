# L'AMOUR palace — hand-off (2026-12-02)

## What to copy to the other laptop
Copy the whole `lamour-platform` folder (USB or Drive, about 3 GB). Two big folders are not in git and must come along:
- `art/blender/out/` — the master scene `LAMOUR_GRAND_MUSEUM.blend`, `world_manifest.json`, the web build `out/web/`
- `art/blender/assets/` — CC0 textures, models, rugs, paintings

## One-click tasks (no Claude needed)
| File | What it does | Needs |
|---|---|---|
| `art/blender/WALK_IN_BROWSER.bat` | opens the palace in the browser; walk as two players | Python, internet the first time |
| `art/blender/RENDER_ON_RTX.bat` | final Cycles renders of 14 cameras on the RTX GPU → `out/qa/*_cycles.png` | Blender 5.3 |

Walkthrough keys: W A S D walk, drag to look, Shift run, Tab switch player, 1–9/0 jump to a room door,
T top-down view, E use the nearest seat / easel / telescope. The top-left box shows FPS, draw calls, triangles,
and what blocked you.

## State
- Master scene: stages 1–7 applied and saved. Pipeline order in `build_blockout.py`:
  architecture → luxury → refine → `rotunda_lookdev.py` → `stage5_interiors.py` → `stage6_dressing.py` → `stage7_gameplay.py`.
- `stage7_gameplay.py`: gameplay fixes from the functional audit (`out/audit/findings.txt`) and manifest v1.3.
- Web: `export_web.py` → `out/web/room_<id>_lod0/1.glb` (0.7–3.7 MB each), `props_shared.glb` (~12 MB), `web_manifest.json`;
  `validate_web.py` checks it; `glb_fix.py` repairs textures whose image failed to write.
- First browser measurement (Intel UHD, all 13 rooms at once): ~1.4 s load, 43–60 FPS, ~2200 draw calls.

## Open work, in priority order
1. Draw calls (~2200 with everything loaded): load only the current room and its neighbours; merge static meshes per material.
2. Validation leftovers: room 00 has 257k triangles and room 08 has 170k, against a 150k budget. Some objects sit in the wrong room's GLB (02, 09).
   One gallery texture is 2075 px tall, over the 2048 limit.
3. Lighting in three.js is a flat hemisphere light plus one point light per room. Next: bake lightmaps or AO in Blender for each room.
4. Cinema: the screen centre is 21–25° above the row-1 eye (limit 15°). Lower the screen by about 0.7 m, or move the rows back.
5. Rotunda lounge seats have no SEAT anchors yet. Several rooms are still sparse: the restaurant, the studio walls, the crimson room.
6. Rugs in the crimson room and the studio read yellow; swap the texture or tint it.

## Rules kept throughout
0₮ budget, CC0/public-domain assets only, no paid render farms. Work on `development` only. Never commit `.env*`.

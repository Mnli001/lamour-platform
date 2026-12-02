# L'AMOUR 3D — art handoff (ChatGPT, RTX 4060 workstation) — 2026-12-02

You are taking over the **art side** of L'AMOUR 3D: Blender world, environment art, lighting bake, textures, character
assets, animation sources. Claude keeps the **engine side**: game engine, gameplay, camera, multiplayer, platform integration.
Read this file first, then `3D-REQUIREMENTS.md` (the owner's rules), `3D-STATE.md` (where things stand), `3D-CONTRACTS.md`
(what you must not break), `GLB-CONTRACT.md` section 0 (export format today vs target). Nothing else is needed to start.

## 1. What the product is
L'AMOUR is a gift website. A couple builds a 3D "memory palace" for each other: a romantic neoclassical palace on a lake,
walked by **two players** in the browser on phones. Rooms are places where they *do* things together: dine and toast,
paint each other's portrait, look at the moon through a telescope, watch their own video, read a love letter, dance.
Design every room for the action first, then for the picture. Visual target: `art/blender/reference/target_look.webp`.

## 2. Hard rules (from the owner)
- 0₮ budget. Free tools and CC0 / public-domain assets only; record source and licence of every asset (`assets/*/CREDITS.*`).
- No paid render farms, no cloud GPU, no paid assets. No Ulaanbaatar skyline: palace, lake, mountains, gardens.
- Never lower existing quality (architecture, materials, rig, morphs, animation contract) to make something easier.
- Do not touch `master`, production, deployment, customer data. No secrets in files (there are none in this pack; keep it so).
- Placeholder work is never reported as finished. Judge renders and measurements, not "the script ran".
- Phones are the target: budgets in `GLB-CONTRACT.md` section 3 and `3D-CONTRACTS.md`.

## 3. Ownership — one file, one editor
See the table in `3D-CONTRACTS.md`. In short: you own `art/blender/**`, `characters/**`, `animations/**`, `docs/3D-STATE.md`,
`docs/CHANGE-REQUESTS-ART.md`, this file. You **read only** everything under `reference_readonly/` (engine code and contracts)
and the Claude-owned docs. If you need an engine change, or a contract change, write it in `docs/CHANGE-REQUESTS-ART.md`.
Claude's requests to you arrive in `docs/CHANGE-REQUESTS-ENGINE.md` (read it at the start of every session).
Never edit the same file as Claude; never redo finished work listed in `3D-STATE.md`.

## 4. The pack
```
LAMOUR_HANDOFF/
  START_HERE.md                 this file
  docs/                         the 3D documents (owner of each: 3D-CONTRACTS.md)
  blender/                      = repo art/blender/  (scripts, assets, out/LAMOUR_GRAND_MUSEUM.blend, out/world_manifest.json, out/web/)
  characters/                   = repo (lamour-chars) art-src/characters/
  animations/                   = repo (branch claude/animation-cd58db) art-src/animations/ + public/assets/anim/
  reference_readonly/           engine adapter, retarget, morph contract, character RTM: read, never edit
  gpu_tools/*.bat               one-click jobs for this machine (section 6)
  output/                       every job writes here, one folder per job
  PACK_MANIFEST.json            sha256 of every file at packing time: the merge script uses it to find what you changed
```
The scene opens directly: `blender/out/LAMOUR_GRAND_MUSEUM.blend` (image paths are relative to the pack).
Blender **5.3** is required (blender.org, free). Python 3.11+ for the web tools.

## 5. How the Blender pipeline works
`blender/build_blockout.py` rebuilds the whole world from scripts (about 40 minutes on a weak GPU; you rarely need it).
Day-to-day you run single passes on the saved master; each is idempotent and owns one prefix:

| Pass | Prefix | Run |
|---|---|---|
| `stage5_interiors.py` | `S5_` | materials, mouldings, base light per room |
| `stage6_dressing.py` | `S6_<room>_` | furniture, drapes, rugs, flowers, paintings, exterior. Room ids limit it: `-- 08 12` |
| `stage7_gameplay.py` | `S7_` | doors, spawns, seats, steps, colliders, **writes `out/world_manifest.json`** |
| `export_web.py` → `validate_web.py` | — | `out/web/*.glb` + `web_manifest.json`; validation must end with 0 problems |

`blender -b out/LAMOUR_GRAND_MUSEUM.blend --python stage6_dressing.py --python stage7_gameplay.py` saves the master.
Add `-- --no-save` to try a change. Quick look: `--python render_qa.py -- CAM_D1 --res 640 --samples 8 --isolate 40 --no-save`.
Always run `stage7_gameplay.py` after `stage6_dressing.py` (it re-derives anchors and colliders from the scene).

## 6. GPU jobs on this machine (`gpu_tools/`, each can be re-run; finished items are skipped)
| Bat | Job | Output |
|---|---|---|
| `00_CHECK_SYSTEM.bat` | Blender version, OptiX/CUDA device, RAM, VRAM, test render | `output/system_check.json` |
| `01_RENDER_FINAL.bat` | Cycles 1920 px, 384 samples, 20 cameras | `output/renders/CAM_*.png` |
| `02_BAKE_PROBES.bat` | EEVEE irradiance volumes, one process per room (density 10) | `output/lighting/LAMOUR_lit.blend` |
| `03_BAKE_LIGHTMAPS.bat` | web lightmaps per room (2048, 256 samples) | `output/lightmaps/room_<id>_{lm.glb,lightmap.png,lm.json}` |
| `04_RENDER_CHARACTERS.bat` | male and female, 7 views each, Cycles 512 samples | `output/characters/*.png` |
| `05_EXPORT_WEB.bat` | GLB export, repair, validation | `blender/out/web/`, `output/web_validation.txt` |
| `RUN_ALL.bat` | 00 then 01–05; one failure does not stop the others | `logs/*.log` |
`output/<job>/_done/<item>` marks a finished item. Delete the marker (or pass `--force` inside the bat) to redo it.
Limits for this machine (8 GB RAM, 8 GB VRAM): one Blender at a time; Cycles texture limit 4096 (2048 for lightmaps);
persistent data off; render the master at most 1920 px; close the browser while baking.

## 7. Next work, in order (each item: what, how, done-when)
1. **Web lightmaps.** Run `03_BAKE_LIGHTMAPS.bat` for 09 first, check the PNG has no black blotches or seams, then all rooms.
   Known to improve: (a) bakes are noisy at low samples; add an OIDN denoise of the baked image (compositor Denoise node on
   the image, or bake at 512 samples); (b) drapes make thousands of tiny UV islands: exclude cloth/drape meshes from the
   atlas or give them their own small atlas. Done when every interior room has a lightmap without visible noise at 1:1.
   Engine side (Claude) will load them with `material.lightMap` from `room_<id>_lm.json`; do not change that file format
   without a change request.
2. **Validation to zero** (`validate_web.py`): split room 00 (exterior) into near/far and give trees a card impostor;
   reduce room 08 under 150k (merge chairs/props into instances, lighter tablecloth); fix objects exported into the wrong
   room (02, 09: `09_Letter_Lectern` is one mesh across several rooms: split it per room in the exporter);
   resize the 2075 px gallery texture. Done when `validate_web.py` prints `PROBLEMS: 0`.
3. **Cinema screen** 0.7 m lower (centre ≈ 2.2 m), proscenium and drapes with it; check row-1 view angle ≤ 15°.
4. **Fill the empty rooms with purpose**: restaurant (smaller intimate zones, screens, a sommelier station), studio walls
   (salon-hung portraits, props shelf), crimson room (furniture, wall sconces), observatory walls (charts, instruments).
   Each object must serve an action or the story; keep paths ≥ 0.9 m wide and every anchor reachable (rerun the checks in
   `blender/out/audit/check7.py`).
5. **Texture bake of procedural materials** (painted walls, wood, window gradients) into tileable 1K images used by
   `export_web.py`, so the web keeps their look.
6. **Characters: Premium Stylized Realism** (owner approved 2026-12-02): not Pixar/chibi/cartoon; adult proportions;
   Mongolian and East Asian facial variety; keep the MakeHuman skeleton (163 bones), morph names (`AVATAR_MORPHS`),
   modular outfit/hair, anchors (`anchor_eyes`, `anchor_hand_*`, `anchor_seat`). Validate male and female base first
   with `04_RENDER_CHARACTERS.bat`; known defects in `reference_readonly/CHARACTER_RTM.md`. 4K textures and SSS optional.
7. **Animation clips** for the room actions (sit, eat/toast, paint, look through telescope, dance, read): author in
   `animations/author_clips.py` on the MakeHuman rig; export like `walk.glb`. Clip names and the action list are agreed
   through change requests (engine plays them).
8. Later, by change request only: move the export to `GLB-CONTRACT.md` v2 (meshopt + KTX2, hashed names, `ROOM_` nodes).

## 8. Giving work back (merge rules)
- Work inside this pack. Do not rename or move existing files; add new files freely inside your folders.
- When a piece is done: update `docs/3D-STATE.md`, list changed files and how you verified them at the end of it.
- Bring the whole `LAMOUR_HANDOFF` folder (or just the changed files with their paths) back to the main computer.
  There `python art/blender/tools/merge_from_pack.py <pack folder>` compares against `PACK_MANIFEST.json`:
  files you changed are copied into the repo only if the repo copy did not change meanwhile and you own the file;
  anything else is listed as a conflict and copied nowhere. Big binaries (`.blend`, GLB, PNG) merge the same way.
- Before a large change to a shared format (manifest fields, anchor ids, GLB names) write a change request and wait.

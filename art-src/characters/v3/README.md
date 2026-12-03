# v3 characters (m1, f1)

MakeHuman 1.1 CC0 base mesh, rig (163 bones), targets + official MakeHuman CC0 asset packs (skins, eyes, hair, brows,
lashes, shoes, face units, visemes) + MakeHuman community garments (see `character_handoff/LICENSES.md`, CC-BY ones need
on-site credit). Every garment is fitted with its `.mhclo` to the exact body, carries every body morph and the body's
skin weights.

```powershell
# asset packs: makehuman_system_assets_cc0, faceunits01, visemes01 + community garments, unzipped under <assets>
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup --python art-src/characters/v3/build_v3.py -- m ..\lamour-mh-data\makehuman\data art-src/characters/build <assets>
```
`f` builds the woman. Output: `<tag>.glb` (default outfit) and `<tag>_<set>.glb` per extra outfit, see `CHAR` in the script.
`LAMOUR_TRY="a,b"` fits extra garments for preview only; `render_try.py` / `render_sets.py` render them.

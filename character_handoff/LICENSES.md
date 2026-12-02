# Asset Licenses & Provenance (`LICENSES.md`)

All delivered 3D character meshes, textures, rigs, shape keys, and animation clips are 100% commercially redistributable under **CC0 1.0 Universal (Public Domain)** or **MIT/Apache-compatible original project code**. Zero paid plugins, Mixamo animations, or third-party proprietary packs were used.

## Source Provenance

| Component | Source / Authoring Method | License | Verification |
|---|---|---|---|
| Base topology, UVs, facial/body morph targets (`base.obj`, `targets/`), default rig (`default.json`) | MakeHuman Community (`makehuman` commit `a8bc2d54`, `data/` asset tree only — no GPL code executed) | **CC0 1.0 Universal** | Verified in `lamour-mh-data/LICENSE.ASSETS.md` |
| Stylized skin, iris, eyelash, hair & fabric PBR textures (`art-src/characters/textures/*.png`) | Programmatically generated from scratch in Python (`build_textures.py` using NumPy/Pillow) from `base.obj` landmarks | **Original Work (CC0 / Project Repo)** | Reproducible via `art-src/characters/build_textures.py` |
| Stylized outfits, dress shoes, layered hair cards, `palm_L`/`palm_R` anchors (`build_mh.py`) | Programmatically generated in Blender 5.3 from scratch (`art-src/characters/build_mh.py`) | **Original Work (CC0 / Project Repo)** | Reproducible via `art-src/characters/build_mh.py` |
| All 42 animation clips (`public/assets/anim/*.glb`) | Programmatically authored and IK-baked from scratch in Blender 5.3 (`art-src/animations/author_clips.py`) | **Original Work (CC0 / Project Repo)** | Reproducible via `art-src/animations/author_clips.py` |
| Three.js / Draco / WebP runtime dependencies | Existing repository vendor bundles (`three.r170`, Google Draco decoder) | **MIT / Apache 2.0** | Already shipped in repo `public/templates/engine/vendor/` |

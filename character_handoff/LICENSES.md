# Asset Licenses & Provenance (`LICENSES.md`)

All delivered character files are free for commercial use. Most are **CC0** (public domain); the garments marked **CC-BY** below require the author's name in the site credits. Zero paid plugins, Mixamo animations, or third-party proprietary packs were used.

## Source Provenance

| Component | Source / Authoring Method | License | Verification |
|---|---|---|---|
| Base topology, UVs, facial/body morph targets (`base.obj`, `targets/`), default rig (`default.json`) | MakeHuman Community (`makehuman` commit `a8bc2d54`, `data/` asset tree only — no GPL code executed) | **CC0 1.0 Universal** | Verified in `lamour-mh-data/LICENSE.ASSETS.md` |
| Stylized skin, iris, eyelash, hair & fabric PBR textures (`art-src/characters/textures/*.png`) | Programmatically generated from scratch in Python (`build_textures.py` using NumPy/Pillow) from `base.obj` landmarks | **Original Work (CC0 / Project Repo)** | Reproducible via `art-src/characters/build_textures.py` |
| Stylized outfits, dress shoes, layered hair cards, `palm_L`/`palm_R` anchors (`build_mh.py`) | Programmatically generated in Blender 5.3 from scratch (`art-src/characters/build_mh.py`) | **Original Work (CC0 / Project Repo)** | Reproducible via `art-src/characters/build_mh.py` |
| All 42 animation clips (`public/assets/anim/*.glb`) | Programmatically authored and IK-baked from scratch in Blender 5.3 (`art-src/animations/author_clips.py`) | **Original Work (CC0 / Project Repo)** | Reproducible via `art-src/animations/author_clips.py` |
| Three.js / Draco / WebP runtime dependencies | Existing repository vendor bundles (`three.r170`, Google Draco decoder) | **MIT / Apache 2.0** | Already shipped in repo `public/templates/engine/vendor/` |

## v3 characters (MakeHuman CC0 base + MakeHuman community garments)

Built by `art-src/characters/v3/build_v3.py`: base mesh, rig, targets, skins, eyes, hair, brows, lashes, face units and visemes
are MakeHuman CC0 asset packs (static.makehumancommunity.org/assets/assetpacks.html). Shoes `shoes04` and suit `male_elegantsuit01` are CC0 system assets. The gown `elvs_evening_gown1` is edited in the build (neckline raised, slit shortened).
Community garments used (CC-BY items need on-site credit):

- Suit with Dinner Jacket — MargaretToigo — CC0 — http://www.makehumancommunity.org/node/1746
- Men's Suit 3 — MargaretToigo — CC0 — http://www.makehumancommunity.org/node/1733
- Suit with Jacket and Bowtie — MargaretToigo — CC0 — http://www.makehumancommunity.org/node/1317
- Elvs Evening Gown1 — Elvaerwyn — CC-BY — http://www.makehumancommunity.org/node/1419
- Peep-toe Pumps — MargaretToigo — CC0 — http://www.makehumancommunity.org/node/1039
- black cocktail dress — punkduck — CC-BY — http://www.makehumancommunity.org/node/379
- F Dress 09 — Mindfront — CC-BY — http://www.makehumancommunity.org/node/1424
- Elvs Goddess Dress1 — Elvaerwyn — CC-BY — http://www.makehumancommunity.org/node/2558

# Character & Rig Status Report (`CHARACTER-STATUS.md`)

**Date:** 2026-12-03  
**Blender:** 5.3.0 (`--factory-startup`) | **Three.js:** `r170` (`GLTFLoader` + `DRACOLoader`)  
**Local GPU Measured:** `ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A8) Direct3D11 vs_5_0 ps_5_0, D3D11)`

## 1. Asset Specifications & Validation Metrics

| Asset | File Size | Triangles (est.) | Bones | Morph Targets | Anchors | Materials / Images | Validation |
|---|---:|---:|---:|---|---|---:|---|
| `male_m1.glb` | 3539.3 KB | ~35,905 | 163 (max inf ≤ 4, unw = 0) | 27 (`24` signed + `3` extra) on Body, Eye.L/R, Teeth, Lashes, Hair, Outfit | 6 core + `palm_L`, `palm_R` | 12 / 7 WebP | 0 errors, 0 warnings |
| `female_f1.glb` | 3433.8 KB | ~32,468 | 163 (max inf ≤ 4, unw = 0) | 27 (`24` signed + `3` extra) on Body, Eye.L/R, Teeth, Lashes, Hair, Outfit | 6 core + `palm_L`, `palm_R` | 11 / 7 WebP | 0 errors, 0 warnings |

- **Proportional Couple Scale:** `male_m1 = 1.7600 m` (`eyeHeight = 1.6450 m`), `female_f1 = 1.6319 m` (`eyeHeight = 1.5251 m`).
- **UV & Stylized PBR Textures (`art-src/characters/textures/`):** UV-baked via MakeHuman `base.obj` 3D landmark projection onto `1024x1024` sRGB albedo + `512x512` ORM maps, using only glTF-safe `ShaderNodeTexImage` + `ShaderNodeNormalMap` + `ShaderNodeSeparateColor`.
- **ER-11 `palm_L` / `palm_R` World Axes Verified in Three.js Y-up space (`male_m1.glb` & `female_f1.glb`):**
  - `palm_L`: `+Y (along middle finger) ≈ [+0.992, +0.082, -0.097]`, `+Z (out of palm) ≈ [+0.079, -0.996, -0.027]`, rest `[0.7847, 1.4067, 0.0186]` (`m1`) / `[0.6639, 1.2808, 0.0262]` (`f1`).
  - `palm_R`: `+Y (along middle finger) ≈ [-0.992, +0.082, -0.097]`, `+Z (out of palm) ≈ [-0.079, -0.996, -0.027]`.
- **ER-12 Cloth/Body Breakthrough Fix:** Replaced tight proxy dress skirt with lofted A-line gown + champagne waist sash + front/back split pelvis-thigh skinning (`u_leg = sm(0.05, 0.22)` front / `0.36` back). Visually verified zero skin poke-through across `walk`, `run`, `sit_down`, `sit_idle`, `dip_follow`, and `twirl_follow`.

## 2. Morph & Preset Verification (`MORPH_TARGETS`)
- Tested in Blender (`render_extras.py`) across 4 extreme profiles (`var_a_monolid_wide`, `var_b_double_narrow`, `var_c_hooded_smile`, `var_d_minmax`) on both `male_m1` and `female_f1` (`character_handoff/qa/phase_e/`).
- Tested in Three.js (`anim.html`) applying signed morph weights (`morphWeights()` + `EXTRA_MORPHS`) across `10` morphing mesh nodes on `m1` (`140` non-zero target influences applied) and `9` on `f1` (`126` applied) simultaneously with `Hair` deforming cleanly and zero scalp break-through (`e_morphs_threejs.png`).

## 3. Browser Performance Benchmark (Intel UHD Graphics / ANGLE D3D11)

| Scene / Condition | GLB Load Time | Avg Frame Time | p95 Frame Time | FPS | Draw Calls | Triangles | JS Heap | Console/Page Errors |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `demo.html?debug=1` (fixture room baseline) | — | 1.49 ms (CPU sim 0.10 ms) | — | 50 (idle/warmup sample) | 20 | 716 | — | 0 |
| `anim.html` (`male_m1.glb` + `female_f1.glb` both animated in `waltz` + morphs active) | 1377.0 ms | 16.67 ms | 16.80 ms | 60.0 | 23 | 68,373 | 92.9 MB | 0 |

Both full stylized characters animate simultaneously at **60.0 FPS** (`16.67 ms` VSync frame budget, **23 draw calls**, **92.9 MB JS heap**) with **0 console or WebGL errors**.

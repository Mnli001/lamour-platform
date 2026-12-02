# L’AMOUR Character & Animation Asset Audit (`CHARACTER-AUDIT.md`)

**Date:** 2026-12-02  
**Auditor:** Antigravity  
**Isolated Branch / Worktree:** `feature/character-assets-v2` at `C:\Users\lenovo\Desktop\01_Folders\lamour-chars-v2` (branched from `claude/animation-cd58db` @ `38f26f3`)

---

## 1. Environment & Tooling Verified
- **OS:** Windows (`C:\` free space ~30.2 GB)
- **CPU / GPU:** 13th Gen Intel Core i5-13420H, Intel UHD Graphics (2 GB reported AdapterRAM) — matches the project's low/mid Intel UHD benchmark target.
- **Blender:** `Blender 5.3.0` (`C:\Program Files\Blender Foundation\Blender 5.3\blender.exe`, build `02f0899d78e3`, 2026-11-10) with NumPy 2.3.4.
- **Node / Python:** Node `v24.14.1`, Python 3.14 (with Pillow, NumPy, SciPy), Playwright (`C:\Users\lenovo\node_modules\playwright`).
- **Baseline Tests (`claude/animation-cd58db`):** `npm test` -> 177 passed, 0 failed, 62 skipped (staging/DB/build-gated); `tsc --noEmit` -> clean.

---

## 2. Repository, Branches & Worktrees Preserved
| Worktree Path | Branch | HEAD | Ownership / Notes |
|---|---|---|---|
| `lamour-platform` | `development` | `e9801aa` | Main repo; untouched. |
| `lamour-platform\.claude\worktrees\animation-cd58db` | `claude/animation-cd58db` | `38f26f3` | Active engine agent worktree; untouched. |
| `lamour-chars` | `feature/character-creator` | `6b91f8c` | Previous character handoff branch; untouched. |
| `lamour-engine` | `engine/integration` | `a0ed2f8` | Untouched. |
| `lamour-phase5` | `refactor/phase-5` | `6798f26` | Untouched. |
| `lamour-mh-data` | MakeHuman 1.1 sparse checkout | commit `a8bc2d5` | CC0 assets (`LICENSE.ASSETS.md`). |
| `CHARACTER-HANDOFF` | Handoff pack copy | — | Matches `lamour-chars` character/animation files. |
| `lamour-chars-v2` | `feature/character-assets-v2` | `38f26f3` | **New isolated character & animation worktree.** |

---

## 3. Existing Asset Inventory & Measured Metrics

| File | Size (bytes) | SHA-256 | License / Provenance |
|---|---|---|---|
| `art-src/characters/build/male_m1.blend` | 1,508,327 | `4ADA8AE61DFD98521D08DA0AB8639872B04EF58A8F6175C9F212451D7278B523` | MakeHuman 1.1 CC0 mesh/rig/targets + project script |
| `art-src/characters/build/male_m1.glb` | 2,820,528 | `E4791A08DFC46AA1CD9339048F53518839E015B4C7DE4DFD99872CFA7DF9850C` | Draco level 6, no animations |
| `art-src/characters/build/female_f1.blend` | 1,381,023 | `275A28788C7F1E64B069F15D6D5570334CFC7D329FF7DF703EEF6FFA2E973CBE` | MakeHuman 1.1 CC0 mesh/rig/targets + project script |
| `art-src/characters/build/female_f1.glb` | 2,895,700 | `D184B89CE5BD2EBA6AEDE35D5A373401EAECB4D99D24CB01BA06D064BC0C2B1F` | Draco level 6, no animations |
| `public/assets/anim/walk.glb` | 184,148 | `01760D58BEB2C4091D5D7189C90D58ED7C973A8BAD7C4ADA1935B539E2D60211` | In-repo authored clip (`author_clips.py`), 30 fps, 1.1 s (34 keyframes), 164 nodes, 0 meshes |

### Measured Geometry, Rig & Contract Audit (Blender 5.3 + Browser `anim.html`)
1. **Heights & Proportions:**
   - `male_m1.blend`: height `1.7368 m` (`anchor_eyes` Z = `1.6242 m`, `anchor_seat` Z = `0.8487 m`).
   - `female_f1.blend`: height `1.4443 m` (`anchor_eyes` Z = `1.3480 m`, `anchor_seat` Z = `0.6723 m`).
   - **Finding:** `f1` at `1.4443 m` is ~29.3 cm shorter than `m1` because `build_mh.py` combined `asian-female-young` + `idealproportions` + `minheight (0.15)`. In browser `anim.html`, `f1` looks disproportionately child-sized beside `m1`, and `session.js` assumes companion ~1.6 m. Raising `f1` to ~1.63 m (with `m1` ~1.76 m) gives natural adult couple proportions.
2. **Skeleton & Influences:**
   - Both rigs have **163 bones** (MakeHuman default rig, T-pose converted, 0 unweighted vertices).
   - **Finding:** `max_influences = 9`; **3,488 vertices** on `m1` and **3,193 vertices** on `f1` exceed 4 bone influences. Pruning/normalizing to 4 influences (after deformation verification) matches web/glTF baseline.
   - `palm_L` and `palm_R` empties (ER-11) are **missing** (`runtime.js` currently falls back to estimating palm from wrist/finger3-1).
3. **Materials, UVs & Browser Rendering (`qa/audit/audit_walk_front_055.png`, `audit_walk_side_055.png`):**
   - `Body` and `Outfit` have **zero UV layers** (`uvs: Body=[]`, `Outfit=[]`). `build_mh.py` discarded `vt` lines from `base.obj` even though `base.obj` contains 21,334 clean MakeHuman CC0 UV coordinates (`body`, `eyelashes`, `eye`, `teeth`, `tongue`).
   - `Body` and `Eye.L/R` use Blender-only procedural shader nodes (`ShaderNodeVertexColor` + `ShaderNodeMix` / `ShaderNodeValToRGB`) that **do not export to glTF**. Consequently, in Three.js (`anim.html`), **both characters render chalk-white with blank white eyes, no brows, and no lips.**
   - Eyelashes (`helper-l/r-eyelashes-1/2`) were dropped by `build_mh.py`.
   - Hair is a serrated scalp shell (`Hair`, 520 tris on m1) plus a detached cylinder on `f1`.
   - Outfits are raw `Tights` / `Skirt` proxies (`SOLIDIFY`), barefoot (no shoes), with visible armpit/knee/forearm/abdomen skin clipping.
4. **Animations (`walk.glb` & ER-10 / ER-12):**
   - Only `walk.glb` exists (`Animation` action, 1.1 s). `idle`, `run`, `turn_left`, `turn_right`, `hold_hand_walk`, `sit_down`, `sit_idle`, `stand_up`, `hold_grip_L/R`, and all ER-3 clips are missing.
   - Because `idle` is missing, `CharacterAnimator.ready` is `false` (`missing: idle`), keeping gameplay gated to capsules.
   - **ER-12 Reproduced (`qa/audit/audit_walk_side_055.png`):** On `female_f1.glb` at `t = 0.55 s` (side view), the hip skin cleanly breaks through the burgundy dress (`Outfit`), and `m1` shows knee/arm skin poking through `Outfit`.
   - **ER-10 Arm Posture (`qa/audit/audit_walk_side_055.png`):** `walk.glb` has elbows swinging ~12°–19.2° (`upperarm01` lowered 77°, `clavicle` at 0°), causing the arms to sit stiffly forward and slightly out from the torso with splayed hands.

---

## 4. Missing / Target Deliverables Summary
- **Phase B:** Stylized adult base pair (`m1`/`f1`) with clean MakeHuman UVs, baked/authored 1024 px PBR skin/eye/brow/lip/nail textures, eyelashes, styled hair meshes, tailored formal/semi-formal outfits + shoes, 4-influence skinning, and `palm_L`/`palm_R` empties.
- **Phase C:** ER-10 (`idle`, repaired `walk`, `run`, `turn_left`, `turn_right`, `hold_hand_walk`, `sit_down`, `sit_idle`, `stand_up`), ER-11 (`palm_L`/`palm_R` + `hold_grip_L`/`hold_grip_R`), ER-12 (zero dress/suit skin breakthrough across walk/sit/waltz).
- **Phase D:** ER-3 (`toast`, `eat`, `paint_stand`, `paint_sit`, `telescope_look`, `read_letter`, `dance_slow_lead`/`follow` + `waltz_lead`/`follow`, `kneel`) plus remaining `ANIMATION_CLIPS` coverage.

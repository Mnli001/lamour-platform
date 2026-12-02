# L'AMOUR Character & Animation Handoff (`character_handoff/START_HERE.md`)

**Branch:** `feature/character-assets-v2` (branched from `claude/animation-cd58db` at `38f26f3`)  
**Specification:** Executed per `LAMOUR_Antigravity_Character_Animation_Master_Guide.md` (Phases A -> F)

## What Was Delivered
1. **Stylized Adult Character Base Pair (`m1`, `f1`)** — MakeHuman 1.1 CC0 base + UV-baked stylized PBR skin, iris, eyelash, hair & fabric textures:
   - `public/assets/chars/male_m1.glb` (`3539.3 KB`, ~`35,905` tris, `163` bones, `12` materials, `7` packed WebP images, `27` morph targets synced across `Body`, `Eye.L`, `Eye.R`, `Teeth`, `Lashes`, `Hair`, `Outfit`, height `1.7600 m`, `eyeHeight: 1.6450 m`)
   - `public/assets/chars/female_f1.glb` (`3433.8 KB`, ~`32,468` tris, `163` bones, `11` materials, `7` packed WebP images, `27` morph targets synced across `Body`, `Eye.L`, `Eye.R`, `Teeth`, `Lashes`, `Hair`, `Outfit`, height `1.6319 m`, `eyeHeight: 1.5251 m`)
   - Editable Blender sources (packed textures): `art-src/characters/build/male_m1.blend`, `art-src/characters/build/female_f1.blend`
   - Exact ER-11 `palm_L` and `palm_R` empties parented to `wrist.L`/`wrist.R` with Three.js glTF world axes verified (`+Y` along middle finger, `+Z` out of palm).
2. **42 Browser-Ready Animation Clips (`public/assets/anim/*.glb`)** — 30 fps, in-place (except box-step `waltz_lead`/`waltz_follow` which return to origin at loop end), finite keys, retargeting cleanly onto both `m1` & `f1`:
   - **ER-10 Core & Locomotion (10):** `idle`, `walk` (repaired relaxed shoulders/arms/~10° elbows), `run`, `turn_left`, `turn_right`, `hold_hand_walk`, `hold_hand_walk_l`, `sit_down`, `sit_idle`, `stand_up`.
   - **ER-11 Finger-Only Clasp (2):** `hold_grip_L`, `hold_grip_R` (`15` finger bones only, `45` channels, `78.3 KB` each, clean `LINEAR` bake).
   - **ER-3 Room Actions + All 30 Contract `ANIMATION_CLIPS` (30):** `toast`, `cheers`, `eat`, `drink`, `paint`, `paint_sit`, `paint_stand`, `telescope_look`, `read_letter`, `dance_slow_lead`, `dance_slow_follow`, `waltz_lead`, `waltz_follow`, `twirl_lead`, `twirl_follow`, `dip_lead`, `dip_follow`, `kneel`, `kneel_hand_kiss`, `receive_hand_kiss`, `tiptoe_kiss`, `receive_kiss`, `selfie_hold`, `pose_peace`, `pose_heart`, `wave`, `play_piano`, `release_lantern`, `make_wish`, `talk`.
3. **Manifest, Tooling, Audit & Verification:**
   - [CHARACTER-AUDIT.md](file:///C:/Users/lenovo/Desktop/01_Folders/lamour-chars-v2/character_handoff/CHARACTER-AUDIT.md) — baseline root causes + audit renders (`qa/audit/`)
   - [CHARACTER-CONTRACT.md](file:///C:/Users/lenovo/Desktop/01_Folders/lamour-chars-v2/character_handoff/CHARACTER-CONTRACT.md) — frozen bone, morph, anchor & clip contract
   - [CHARACTER-STATUS.md](file:///C:/Users/lenovo/Desktop/01_Folders/lamour-chars-v2/character_handoff/CHARACTER-STATUS.md) — validation metrics, morph tests & Intel UHD performance report
   - [ANIMATION.md](file:///C:/Users/lenovo/Desktop/01_Folders/lamour-chars-v2/character_handoff/ANIMATION.md) — clip catalog, durations, looping flags & paired usage
   - [LICENSES.md](file:///C:/Users/lenovo/Desktop/01_Folders/lamour-chars-v2/character_handoff/LICENSES.md) — CC0 provenance for all geometry, textures & scripts
   - [validate_glb.mjs](file:///C:/Users/lenovo/Desktop/01_Folders/lamour-chars-v2/character_handoff/tools/validate_glb.mjs) — automated character & animation GLB validator
   - `character_handoff/manifests/character-manifest.v1.json` & `character_handoff/SHA256SUMS.txt`

## Key Verification Commands
```powershell
# Validate character & animation GLBs against engine contracts
node character_handoff/tools/validate_glb.mjs .

# Run full engine test suite with real character assets wired via LAMOUR_CHARS
$env:LAMOUR_CHARS = "$PWD\public\assets"
npm test
npm run typecheck
```

## Notes for Engine Merge
- Capsule fallback in `public/3d.html` is **untouched** and preserved (`REQ_READY = idle + walk` verified `true` in `CharacterAnimator`).
- Production deployment, `master` merge, and push were intentionally **not** run per project rules.

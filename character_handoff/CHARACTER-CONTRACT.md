# L’AMOUR Character & Animation Contract (`CHARACTER-CONTRACT.md`)

**Revision:** 2026-12-02  
**Authoritative Engine Sources:**  
- `public/templates/engine/contracts/character.js` (`CHARACTER_MANIFEST_VERSION = "1.0.0"`)  
- `public/templates/engine/animation/runtime.js`  
- `public/templates/engine/animation/retarget.js`  
- `public/templates/engine/core/camera.js`  
- `src/lib/museum-contract.mjs` (`AVATAR_VERSION = 1`)

---

## 1. Units, Coordinate Systems & Facing
- **Blender Source Space:** Metres, `+Z` up, character faces **`-Y`**, character left is `+X`.
- **glTF / Three.js Export Space (`export_yup=True`):** Metres, `+Y` up, right-handed, character faces **`+Z`**.
- **Engine Facing:** Engine `yaw = 0` faces `-Z`; engine applies a 180° yaw offset when mounting character roots.
- **Heights (Base Scale = 1.0):**
  - `m1` (`male_m1.glb`): `~1.76 m` (eyes `~1.64 m`).
  - `f1` (`female_f1.glb`): `~1.63 m` (eyes `~1.52 m`).
  - `height` avatar morph (`-1..1`) is applied by the engine as uniform root scale `1 + height * 0.06` (`HEIGHT_SCALE_RANGE = 0.06`), never as a mesh morph target.

## 2. Character IDs, Objects & First-Person Visibility
- **Base IDs:** `m1` (`male_m1.glb`), `f1` (`female_f1.glb`).
- **Mesh Objects:** `Body`, `Eye.L`, `Eye.R`, `Teeth`, `Tongue`, `Lashes` (or `Eyelashes`), `Hair`, `Outfit`, `Shoes` (and optional `Head` or separate `Hair`/head accessories parented/weighted cleanly).
  - First-person local camera hides `me.head` on `FP_HIDDEN_LAYER = 1` (`camera.js`). Keep `Hair` and head accessories cleanly separable/weighted to `head`.
- **Bone Count & Mapping:**
  - MakeHuman default rig: **163 bones** (`Rig`). Preserve all 163 bone names and hierarchy so `MAKEHUMAN_BONE_MAP` and `identityPairs` in `retarget.js` continue to match 1:1.
  - Three.js sanitizes node names with `sanitizeBoneName`: dots/colons/slashes/spaces are stripped (`upperarm01.L` -> `upperarm01L`). Both `retarget.js` and `runtime.js` expect MakeHuman names.
  - **Rest Pose:** T-pose (arms horizontal along `±X`), with all `Body` / `Eye` / `Teeth` shape keys baked to the T-pose rest frame.
  - **Skin Weights:** Normalized, **≤ 4 bone influences per vertex**, 0 unweighted vertices, finite bind matrices, no unintended bone scale.

## 3. Morph Targets (`MORPH_TARGETS`, 27 total on `Body` & synced facial parts)
- **12 signed pairs (`<name>`, `<name>_neg`, 24 targets):**
  `build`, `head`, `faceWidth`, `jaw`, `cheek`, `eyeSize`, `eyeTilt`, `eyeGap`, `noseWidth`, `noseLength`, `lipFull`, `browHeight`.
- **3 extra targets:** `lid_mono`, `lid_hooded`, `smile`.
- `Eye.L`, `Eye.R` (and `Teeth` / `Lashes`) carry matching morph target names so eyes and lashes stay aligned with socket/lid morphs.
- All morph names must match `extras.targetNames` on every morphing mesh (`validateCharacterGltf` enforces exact match with 0 warnings).

## 4. Anchor Empties
- **Existing Required Anchors (`ANCHOR_NODES`):**
  - `anchor_eyes` (parent bone: `head`)
  - `anchor_lips` (parent bone: `head`)
  - `anchor_hand_L` (parent bone: `wrist.L`)
  - `anchor_hand_R` (parent bone: `wrist.R`)
  - `anchor_waist` (parent bone: `spine03`)
  - `anchor_seat` (parent bone: `root`)
- **ER-11 Palm Contact Anchors (Added on `m1` and `f1`):**
  - `palm_L` (parent bone: `wrist.L`, at center of left palm)
  - `palm_R` (parent bone: `wrist.R`, at center of right palm)
  - **Local Axes (verified in glTF/+Y-up space after export):**
    - `+Z` = outward palm normal (pointing out of the palm face)
    - `+Y` = finger direction (from wrist along the middle finger `finger3-1`)
    - `+X` = completed right-handed basis (`+Y × +Z`)

## 5. Animation Clip Contract (`runtime.js` + ER-10/11/12/3)
- **Format:** Animation-only GLB (`bones + 1 AnimationClip`, no mesh), 30 fps, `export_yup=True`, `export_force_sampling=True`, seamless loop frames `0..N` (where frame `N` repeats frame `0` for looping clips).
- **Root Motion Policy:** In-place (`stripRootMotion` keeps vertical bob and zeros horizontal travel at load; `waltz_lead`/`waltz_follow` box step returns to origin each cycle).
- **Retargeting:** `ClipLibrary` retargets clips from clip rest skeleton to target skeleton (`m1` or `f1`) via world-space deltas (`retargetClip`).
- **Locomotion Speed Metadata (`CLIP_META`):**
  - `walk`: `0.88 m/s` (loop)
  - `run`: `1.75 m/s` (loop)
  - `hold_hand_walk`: `0.85 m/s` (loop)
- **Required for Gameplay Gate (`REQUIRED_FOR_GAMEPLAY`):** `idle`, `walk`.
- **ER-10 / ER-11 / ER-12 / ER-3 Clip Names:**
  - Core (ER-10/11): `idle`, `walk`, `run`, `turn_left`, `turn_right`, `hold_hand_walk`, `hold_hand_walk_l`, `sit_down`, `sit_idle`, `stand_up`, `hold_grip_L`, `hold_grip_R`.
  - ER-3 & `ANIMATION_CLIPS`: `toast`, `eat`, `drink`, `paint_stand`, `paint_sit`, `telescope_look`, `read_letter`, `dance_slow_lead`, `dance_slow_follow`, `waltz_lead`, `waltz_follow`, `twirl_lead`, `twirl_follow`, `dip_lead`, `dip_follow`, `kneel`, `kneel_hand_kiss`, `receive_hand_kiss`, `tiptoe_kiss`, `receive_kiss`, `selfie_hold`, `pose_peace`, `pose_heart`, `wave`, `cheers`, `play_piano`, `release_lantern`, `make_wish`, `talk`.

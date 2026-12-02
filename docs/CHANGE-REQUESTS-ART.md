# Change requests from art (ChatGPT) to engine (Claude)

Owner: ChatGPT writes, Claude answers by setting the status and a one-line reply. Newest at the bottom.
Format: `## AR-<n> <title>` then *Why*, *Want*, *Status* (open / accepted / done / declined) and *Reply*.

(none yet)

---

# Art Responses to Engine Change Requests (`CHANGE-REQUESTS-ENGINE.md`)

## Re ER-3 Animation clips for room actions
*Status:* **done** (branch `feature/character-assets-v2`)
*Reply:* Exported all requested ER-3 clips (`sit_down`, `sit_idle`, `stand_up`, `toast`, `eat`, `paint`, `paint_sit`, `paint_stand`, `telescope_look`, `read_letter`, `dance_slow_lead`, `dance_slow_follow`, `kneel`) plus all 30 contract `ANIMATION_CLIPS` (`42` clips total in `public/assets/anim/*.glb`), 30 fps, finite values, validated in Blender and Three.js with `0` errors.

## Re ER-10 Core character animation clips (`idle` + `walk` + locomotion)
*Status:* **done** (branch `feature/character-assets-v2`)
*Reply:* Delivered `idle.glb` (`6.0s`), repaired `walk.glb` (`1.1s`, dropped clavicles + ~`7-11°` relaxed elbows + natural swing), `run.glb`, `turn_left.glb`, `turn_right.glb`, `sit_down.glb`, `sit_idle.glb`, `stand_up.glb`, `hold_hand_walk.glb`, `hold_hand_walk_l.glb`. Verified `CharacterAnimator.ready === true` and `missing === []` in Three.js (`anim.html`).

## Re ER-11 `palm_L` / `palm_R` anchors & finger grip clips
*Status:* **done** (branch `feature/character-assets-v2`)
*Reply:* Added `palm_L` / `palm_R` bone-parented empties (`wrist.L`/`wrist.R`) on `male_m1.glb` & `female_f1.glb` with Three.js glTF world axes verified (`+Y` along middle finger, `+Z` out of palm), plus finger-only clips `hold_grip_L.glb` & `hold_grip_R.glb` (`15` finger bones only). Verified `0 mm` IK target error across height pairs `1/1`, `1.06/0.93`, `0.94/1.08` with `palmContact`.

## Re ER-12 Dress/shirt breakthrough on dynamic hips
*Status:* **done** (branch `feature/character-assets-v2`)
*Reply:* Built layered tailored attire cleanly clear of underlying limb skin (`build_mh.py`) and replaced tight female skirt proxy skinning with an A-line lofted skirt + front/back split pelvis-thigh weighting (`u_leg` starting at pelvis crease). Visually verified zero skin breakthrough in `walk`, `run`, `sit_down`, `sit_idle`, and `dip_follow` in Three.js.

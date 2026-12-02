# Animation Catalog & Rig Mapping (`ANIMATION.md`)

All **42** animation clips in `public/assets/anim/*.glb` are authored cleanly in Blender 5.3 (`art-src/animations/author_clips.py`) with 30 fps visual FK baking (IK foot constraints baked cleanly so feet stay planted with zero sliding), finite keyframes, and MakeHuman bone naming compatible with `public/templates/engine/animation/retarget.js`.

- **Locomotion Strip Rules (`runtime.js`):** Horizontal `root` motion is stripped at runtime on locomotion clips; vertical `root.y` and seated pelvis drops (`sit_down`, `sit_idle`, `stand_up`, `toast`, `eat`, `drink`, `paint`, `paint_sit`, `play_piano`) are preserved automatically (`0.46 m` seat height).
- **`REQUIRED_FOR_GAMEPLAY` (`idle` + `walk`):** Verified `CharacterAnimator.ready === true`, `missing === []` for both `m1` and `f1`.
- **ER-11 `palmContact` + `hold_grip_L`/`hold_grip_R` Verification:** Tested across all three engine height pairings (`1.0/1.0`, `1.06/0.93`, `0.94/1.08`), achieving **`0 mm` IK target error** (`32 mm` palm-center spacing = `2 × 16 mm` palm half-thickness, `reachable: true`).

## Complete Clip Inventory (42 Clips)

| Clip | File | Duration | Frames | Channels | Loop | Category / Engine Note |
|---|---|---:|---:|---:|---|---|
| `idle` | `idle.glb` | 6.00 s | 181 | 489 | true | Core (`REQUIRED_FOR_GAMEPLAY`), subtle breath + sway, arms clear of gown |
| `walk` | `walk.glb` | 1.10 s | 34 | 489 | true | Core ER-10 repaired walk (`~7-11°` relaxed elbows, dropped clavicles) |
| `run` | `run.glb` | 0.70 s | 22 | 489 | true | Core ER-10 athletic jog |
| `turn_left` | `turn_left.glb` | 0.80 s | 25 | 489 | true | Core ER-10 in-place pivot turn step left |
| `turn_right` | `turn_right.glb` | 0.80 s | 25 | 489 | true | Core ER-10 in-place pivot turn step right |
| `hold_hand_walk` | `hold_hand_walk.glb` | 1.10 s | 34 | 489 | true | Core ER-10 right hand extended for `palmContact` |
| `hold_hand_walk_l` | `hold_hand_walk_l.glb` | 1.10 s | 34 | 489 | true | Core left-hand variant for left-side partner position |
| `sit_down` | `sit_down.glb` | 1.40 s | 43 | 489 | false | Core ER-3/ER-10 stand → 0.46 m seat transition |
| `sit_idle` | `sit_idle.glb` | 6.00 s | 181 | 489 | true | Core ER-3/ER-10 seated idle on 0.46 m seat |
| `stand_up` | `stand_up.glb` | 1.40 s | 43 | 489 | false | Core ER-3/ER-10 0.46 m seat → standing transition |
| `hold_grip_L` | `hold_grip_L.glb` | 1.00 s | 31 | 45 | true | ER-11 left-hand finger-only clasp overlay (`15` finger bones only) |
| `hold_grip_R` | `hold_grip_R.glb` | 1.00 s | 31 | 45 | true | ER-11 right-hand finger-only clasp overlay (`15` finger bones only) |
| `waltz_lead` | `waltz_lead.glb` | 4.30 s | 130 | 489 | true | Ballroom 3/4 box step lead (`BEAT * 6`) |
| `waltz_follow` | `waltz_follow.glb` | 4.30 s | 130 | 489 | true | Ballroom 3/4 box step follow (`BEAT * 6`) |
| `dance_slow_lead` | `dance_slow_lead.glb` | 4.00 s | 121 | 489 | true | ER-3 slow romantic sway lead |
| `dance_slow_follow` | `dance_slow_follow.glb` | 4.00 s | 121 | 489 | true | ER-3 slow romantic sway follow |
| `twirl_lead` | `twirl_lead.glb` | 2.40 s | 73 | 489 | true | Raised left-hand lead for partner spin |
| `twirl_follow` | `twirl_follow.glb` | 2.40 s | 73 | 489 | true | Full 360° graceful twirl under raised arm |
| `dip_lead` | `dip_lead.glb` | 2.60 s | 79 | 489 | true | Grounded lunge dip support lead |
| `dip_follow` | `dip_follow.glb` | 2.60 s | 79 | 489 | true | Romantic back-arch dip follow |
| `toast` | `toast.glb` | 2.20 s | 67 | 489 | false | ER-3 seated glass clink toast (`clink_glasses` dining cue) |
| `cheers` | `cheers.glb` | 2.20 s | 67 | 489 | false | Standing glass toast celebration |
| `eat` | `eat.glb` | 2.40 s | 73 | 489 | true | ER-3 seated dining fork-to-mouth gesture (`DINE_GESTURES`) |
| `drink` | `drink.glb` | 2.40 s | 73 | 489 | true | Seated glass sip gesture (`DINE_GESTURES`) |
| `paint` | `paint.glb` | 2.80 s | 85 | 489 | true | ER-3 seated portrait brush strokes |
| `paint_sit` | `paint_sit.glb` | 2.80 s | 85 | 489 | true | ER-3 explicit seated easel painting alias |
| `paint_stand` | `paint_stand.glb` | 2.80 s | 85 | 489 | true | ER-3 standing easel brush strokes |
| `telescope_look` | `telescope_look.glb` | 4.00 s | 121 | 489 | true | ER-3 terrace telescope viewing & focus hand adjustment |
| `read_letter` | `read_letter.glb` | 4.00 s | 121 | 489 | true | ER-3 lectern two-hand letter holding & soft downward read |
| `kneel` | `kneel.glb` | 1.80 s | 55 | 489 | false | ER-3 romantic one-knee kneel (`proposal` / milestone stance) |
| `kneel_hand_kiss` | `kneel_hand_kiss.glb` | 3.00 s | 91 | 489 | false | Paired one-knee hand kiss initiator |
| `receive_hand_kiss` | `receive_hand_kiss.glb` | 3.00 s | 91 | 489 | false | Paired hand-kiss receiver |
| `tiptoe_kiss` | `tiptoe_kiss.glb` | 2.60 s | 79 | 489 | false | Paired tiptoe heel-rise kiss initiator |
| `receive_kiss` | `receive_kiss.glb` | 2.60 s | 79 | 489 | false | Paired kiss receiver (soft knee flex + waist hold) |
| `selfie_hold` | `selfie_hold.glb` | 3.60 s | 109 | 489 | true | Phone-arm forward selfie pose |
| `pose_peace` | `pose_peace.glb` | 3.00 s | 91 | 489 | true | Two-finger V peace sign photo pose |
| `pose_heart` | `pose_heart.glb` | 3.00 s | 91 | 489 | true | Overhead arched heart photo pose |
| `wave` | `wave.glb` | 2.40 s | 73 | 489 | true | Greeting right-hand wave |
| `play_piano` | `play_piano.glb` | 3.20 s | 97 | 489 | true | Seated upright expressive piano playing |
| `release_lantern` | `release_lantern.glb` | 3.00 s | 91 | 489 | false | Cupping sky lantern upward release + stargaze |
| `make_wish` | `make_wish.glb` | 3.20 s | 97 | 489 | true | Serene hands-clasped wishing tree pose |
| `talk` | `talk.glb` | 3.00 s | 91 | 489 | true | Casual expressive standing conversation |

**Regeneration command:**
```powershell
blender -b art-src/characters/build/male_m1.blend --python art-src/animations/author_clips.py -- <clip_name> public/assets/anim/<clip_name>.glb
```

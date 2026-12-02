# Engine status (2026-12-02)

## Branch ownership and integration path
- Engine work lives on `claude/animation-cd58db`. It was the animation branch; character and animation *assets* moved to
  ChatGPT Work, and the branch now carries the engine. It contains `engine/integration` (a0ed2f8) merged in, plus the
  commits listed under each phase below.
- Owners: engine code `public/templates/engine/**` and `tests/engine-*.test.mjs` = this session. Assets (world GLBs,
  `world_manifest.json`, character GLBs, animation GLBs) = ChatGPT Work, through `docs/CHANGE-REQUESTS-*.md` on
  `development`. `public/templates/3d.html` is unchanged here: it is still the shipping player.
- Path to `development`: open a PR `claude/animation-cd58db` → `engine/integration`, then the usual
  `engine/integration` → `development` merge. The PR brings in `feature/character-creator` (2e1c3cd) as well, because
  that is this branch's base. Never `master` or production.
- Asset swap without code changes: `world.html?world=<world_manifest.json>&base=<folder with room_XX_lodN.glb>`.
  Animation clips are registered by name (`ClipLibrary.add(name, url)`).

## Implementation matrix
| Area | Module | State | Checked how |
|---|---|---|---|
| Game loop | `core/loop.js` | working | 60 Hz fixed step, 0.1 s clamp, pause on hidden tab, lifecycle (node tests) |
| Input | `core/input.js` | working | keys and one-shots, blur and hidden-tab clearing, sensitivity |
| Mobile controls | `core/touch-ui.js` | working | floating joystick, multi-touch look, contextual action, run toggle, safe areas, cancel (375×812 emulation) |
| Collision | `core/collision.js` | working | 2 m spatial hash (3–4 shapes per query in the palace), exact OBB walls, step 0.36 m, slopes, wall slide |
| Navigation | `core/nav.js` | working | lazy grid A* (heap), string pulling, start/goal inside furniture handled, replan when stuck |
| Player | `gameplay/player.js` | working | accel/decel, run, sit/stand, auto-approach along a nav route |
| Player state | `gameplay/state.js` | working | one state, transition table, timeouts |
| Companion AI | `gameplay/companion.js` | working | follow, hold-hands side walk, routes through doors, announced catch-up as a last resort |
| Camera director | `core/camera.js` | working (existing) | 11 states; inspect distance added |
| Interaction | `gameplay/interaction.js` + `session.js` | working for sit / inspect / hold / pair shot | other anchor types show nothing yet |
| Multiplayer | `core/net.js` | working | PeerJS (as 3d.html) + BroadcastChannel, seq, interpolation, resync, reconnect, consent |
| Animation runtime | `animation/runtime.js`, `retarget.js` | working, **gated off** | walk on real m1/f1; IK; gameplay keeps capsules until `idle` exists |
| Session wiring | `gameplay/session.js` | working | shared by `demo.html` (fixture, regression) and `world.html` (palace) |
| Restaurant, portrait date | `gameplay/restaurant.js`, `portrait.js` | logic only | not wired into the session yet |
| Audio, HUD/minimap, photo, cinema, observatory | — | not in engine | still only in 3d.html |

State separation (architecture review): `PlayerState` (body), `CameraController` (view), `Companion.mode` / remote
snapshots (partner), `NetSession.status` (link), `SharedAction.phase` (consent), `CharacterAnimator.state` (clips).
The session only routes events between them; none of them reads another's flags. The only cross-rule is in `session.js`:
a camera cinematic needs the player state `IN_COUPLE_ACTION`.

## Verified
- Unit tests: `npm test` → 136 pass. These include 69 engine tests: loop, state, companion, collision, nav, net and
  animation. `tsc --noEmit` → clean.
- Fixture slice (Playwright, real browser): hold hands → doorway → inspect → back → sit → pair cinematic → back ×2.
- Palace (world manifest v1.3, 13 room GLBs, 220 props), stepped at 60 Hz: walked to every room's spawn (13/13) through
  the corridors and the front steps. 113 of 115 interaction anchors are reachable. Hand-holding entry into the rotunda,
  sitting on the fountain rim and the pair cinematic all work.
- Multiplayer: two isolated Playwright contexts over real PeerJS on this PC:
  - partner position error 1–5 mm after interpolation; per-frame step 2–3 cm (smooth);
  - hold hands with consent (request → INCOMING → accept → both HOLDING_HANDS);
  - partner closes the tab → AI companion takes over;
  - partner rejoins → state resynced. RTT 2 ms (local).
- Animation: walk.glb is retargeted onto m1 and f1, with no T-pose and feet on the floor.
  - Hand-holding IK lands both wrists on the shared contact with 0 mm error at height scale pairs 1/1, 1.06/0.93 and
    0.94/1.08.

## Measured performance (visible Playwright window, Intel UHD Graphics iGPU, 1280×720, LOD0)
| | before | after batching, precompile, light fix |
|---|---|---|
| draw calls (whole palace) | 5020 | 393 |
| entrance | 25 FPS, 3562 draws, 3.2 M tris | 29–36 FPS, 154 draws, 4.5 M tris |
| rotunda | 13 FPS, 4186 draws, 6.1 M tris | 23–25 FPS, 314 draws, 4.1 M tris |
| room change hitch | 9.1 s | 1.8 s |
| load (local disk) | 3.0 s, 37 MB | 4.7–7.7 s (batching + compile), heap ~340 MB |

Simulation (player, companion and collision) costs 0.03–0.07 ms per step. The palace is now GPU-bound on triangles:
4–6 M visible on an iGPU. Not measured: real phones, other GPUs, LOD1 on a phone.

## Known limits
- Capsule stand-ins in gameplay. The GLB characters stay off until `idle` and `walk` both exist. The overlay layer
  (talk, wave) is not built.
- With IK the two wrists meet at one point, so the palms interpenetrate. This needs palm-contact anchors and a grip clip.
- `walk.glb`: the arms are held forward with bent elbows, and f1's dress lets the hip show through. Asset side.
- The remaining 1.8 s hitch on the first room change is probably GPU uploads of buffers that have not been drawn yet.
- Bodies of the two players do not collide with each other (only with the world).

## Change requests to add to `docs/CHANGE-REQUESTS-ENGINE.md` on `development` (art side)
- **ER-5 Spawns inside furniture:** `SPAWN_03` (-37, 0, 0) is inside a 1.56 m box (-37.87..-36.13, -0.52..0.52);
  `SPAWN_04` the same. Move each spawn 1.5 m into free floor.
- **ER-6 Unreachable anchors:**
  - `PIANO_Bench`: no free cell within 2 m of its approach point.
  - `TELESCOPE_Eyepiece`: the nearest free cell is 2.1 m from its approach point.
  - Fix: leave a 0.6 m clear approach strip in the collision.
- **ER-7 Triangle budget:** 4–6 M triangles visible from the entrance and the rotunda. LOD1 is not smaller than LOD0
  for rooms 03, 04, 10 and 11 (identical files). Target under 1.5 M visible per view on desktop and 300 k on phones
  (this is ER-2 with numbers).
- **ER-8 Garden steps:** the garden doors drop 35 cm from the corridor floor with no step. Add a 2-step riser of
  ≤ 18 cm each. The engine now allows 36 cm, which is too high for a natural step.
- **ER-9 Clips needed to switch on GLB characters:**
  - `idle`, `run`, `turn_left`, `turn_right`, `hold_hand_walk`, `sit_down`, `sit_idle`, `stand_up`.
  - In place, 30 fps, same rig as `walk.glb`.
  - Arms in `walk.glb` relaxed (elbows about 10°).
- **ER-10 Hand contact anchors:** `palm_L` and `palm_R` empties at the palm centre, plus a `hold_grip` hand clip.
- **ER-11 Dress skinning:** f1's dress shows the hip through it in the walk clip at t=0.55 s.

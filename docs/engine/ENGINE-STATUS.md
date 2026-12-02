# Engine implementation matrix (2026-12-02)

Branch `claude/animation-cd58db` = `engine/integration` (a0ed2f8) + this work. Character and animation assets now
belong to ChatGPT Work (see `docs/CHARACTER-HANDOFF.md` on `feature/character-creator`); the engine only consumes them.

| Module | State | Notes |
|---|---|---|
| `core/loop.js` | **new, working** | Fixed 60 Hz simulation, frame clamp 0.1 s, max 6 steps per frame, pause on hidden tab without a catch-up burst, INIT/LOADING/RUNNING/PAUSED/DISPOSED lifecycle, CPU frame time |
| `core/input.js` | working, extended | One-shot actions E=interact, Esc=back, H=hold. Keys cleared on blur **and** on a hidden tab. Touch: left half joystick, right half look, multi-touch. No on-screen joystick graphic yet |
| `core/camera.js` | working | 11-state machine with a transition table, blends, wall pull-in, auto-exit. New: `OBJECT_INSPECT` takes `distance` so large objects fit on screen |
| `core/collision.js` | working | Capsule vs boxes and triangles, step-up, ramps, raycast. No spatial index yet: every collider is checked each step (fine for the fixture, **required** before the full palace) |
| `gameplay/player.js` | working, extended | Acceleration and deceleration, run, look, sit/stand, locks. New: `approach()` arrive-steering, then a turn to face; any move input cancels it |
| `gameplay/state.js` | **new, working** | One player state at a time (IDLE … PHOTOGRAPHING, HOLDING_HANDS), explicit transition table, timeouts, recover() |
| `gameplay/companion.js` | **new, working** | Solo companion: follows at 1.1 m, turns toward you, `goTo` with arrival, `hold` mode walks at your side matching your speed. Same capsule collision as the player, never teleports |
| `gameplay/interaction.js` | working | Anchors, nearest-in-front, shared-action consent state machine, wire validation |
| `gameplay/restaurant.js`, `portrait.js` | logic only | Not in the vertical slice yet |
| Character runtime, AnimationMixer, IK | **missing** | Waits for GLBs with clips from ChatGPT Work. `animation/retarget.js` (world-delta retarget, no tests) is a draft |
| Multiplayer in engine | missing | `3d.html` PeerJS path remains the live one |
| Audio, HUD, minimap, streaming, LOD | missing in engine | Live in `3d.html` |

## Vertical slice (`/templates/engine/demo.html`, FIXTURE art)
Two rooms joined by a 1.6 m doorway, a chair, a memory frame, a capsule stand-in partner.
Checked in the browser by stepping the loop at 60 Hz:
hold hands → walk through the doorway side by side → E on the frame (hands let go, approach, inspect) → Esc →
walk back → E on the chair (approach, turn, sit, seated camera, partner stands nearby) → C pair cinematic →
Esc → Esc (stand up). Looking down shows your own body; your head is hidden from your own camera.

Not yet: real characters, hand IK, animation, an on-screen joystick, mobile test, real-time FPS on a visible
window, multiplayer in the slice.

## Decisions
- Movement is controller-driven; future clips must be in place (no root motion), with playback speed matched to
  velocity.
- Hand-holding never drags: if the partner falls more than 1.4 m behind, the hands let go.

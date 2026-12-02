# Engine status (2026-12-02, gameplay phase)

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
| Restaurant date | `gameplay/restaurant.js` (state machine), `restaurant-view.js` (activity, props, waiter, menu book, HUD), `restaurant-menu.js` | **working, placeholder art** | 9 unit tests + 22 browser checks (solo, two tabs, phone); see "Restaurant date" below |
| Portrait date | `gameplay/portrait.js` (state machine, privacy), `portrait-view.js` (activity, pad, easels, reveal) | **working, placeholder easels** | 3 unit tests + 17 browser checks (solo, two tabs, phone); see "Portrait date" below |
| Private cinema | `gameplay/cinema.js` (playback sync), `cinema-view.js` (activity, screen, playlist, controls, lights) | **working, placeholder screen** | 5 unit tests + 19 browser checks; see "Private cinema" below |
| HUD, minimap, chat, tour, settings | `ui/hud.js`, `ui/state.js`, `ui/tokens.js`, `ui/loading.js` | **working** | 20 browser checks + palace and `3d.html?engine=1`; see "Unified HUD" and "Palace integration" below |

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


## Gameplay phase (same day, later)
Branch now also contains `development` (merged at d6ad6ee); `npm test` → 157 pass.

### Production integration decision
- One engine, no long-lived second one. `public/templates/3d.html` keeps its shell (boot, gift data, IndexedDB, editor,
  media, gift export, multiplayer room ids). `?engine=1` hands the same `data` and media to `engine/app.js`
  (`startPalace`) on the Blender palace. The default stays the classic world, so published gifts, media and personalisation
  are untouched. `tests/engine-integration.test.mjs` guards this.
- New gameplay goes only into the engine. The classic world gets bug fixes only.
- When an activity works in the engine, its classic version is frozen. When the parity list below is done, new gifts
  default to the engine and old gifts are switched only after a visual check.
- Multiplayer: the engine uses the same PeerJS room ids (`lamour-3d-<slug>-<code>`). Its message format (sequence
  numbers, sync) is newer, so both partners must run the same mode; mixed classic/engine pairs are not supported.
- Assets: production hosting of the palace GLBs is not decided (`art/blender/out` is not in git). `?world=` points at the
  manifest; this has to be settled before the engine can become the default.

### Activity framework (`gameplay/activities.js`)
Every interaction runs through `ActivityRunner`: detect → prompt → consent (shared + real partner) → nav approach →
align → enter (state, camera, audio, UI) → update → exit → recover. A failed approach or a throwing exit hook still
ends in a free state.

| Order | Activity | State | Verified |
|---|---|---|---|
| 1 | Museum memory: the couple's photo/video on the real `PHOTO_SLOT_*`, card with title, date and text; video plays on inspect | done | palace, Playwright screenshot |
| 2 | Couple: hold hands (consent online), hug shot, body collision policy, palm IK | done (capsules; IK on GLB characters) | two contexts over PeerJS, IK numbers |
| 3 | Ballroom waltz: consent, partner joins, turning box at 84 bpm, synthesised waltz, dance camera, Esc | done (stand-in motion) | palace screenshots |
| 4 | Restaurant date: consent, both seated opposite, waiter, book menu, independent orders, drinks, kitchen countdown, cart service, eat / drink / toast, leave | done (placeholder waiter, food and glasses) | `tests/engine-restaurant.test.mjs`, `scripts/e2e-restaurant.mjs` |
| 5 | Portrait date: consent, two stations face to face, private drawing (colours, sizes, eraser, undo, clear), ready handshake, simultaneous cinematic reveal, download | done (placeholder easels) | `tests/engine-portrait-view.test.mjs`, `scripts/e2e-portrait.mjs` |
| 6 | Piano: sit, keys 1–8 / on-screen keys, partner hears the notes | done | fixture slice (palace bench is blocked, ER-7) |
| 7 | Private cinema: consent, seats side by side, the couple's memory films (photos if no video), play/pause/seek/next/volume/full screen, synced on both screens, room dims while playing | done (placeholder screen) | `tests/engine-cinema.test.mjs`, `scripts/e2e-cinema.mjs` |
| 8 | Observatory: telescope view of the moon, days-together card | done | fixture slice (palace telescope blocked, ER-7) |
| 9 | Selfie / couple photo: countdown, shutter, flash, polaroid, download; HUD never in the image | done; framing needs work | fixture slice |
| 10 | Love letter cinematic: consent, lectern + reader spot, composed camera, sealed envelope with the couple's initials, wax seal, opening, the gift's own letter in reading type; seal shared, text never sent | done (placeholder envelope) | `tests/engine-letter.test.mjs`, `scripts/e2e-letter.mjs` |
| 11 | Garden / terrace: sitting on benches works through `sit` | partly | palace nav reaches both |

### Engine fixes this phase
- Body-to-body collision with a policy per activity. The two body axes stay at least this far apart: walking 0.54 m,
  holding hands 0.42 m, dancing 0.30 m, hug 0.24 m. Measured over the network, the minimum distance seen was 0.54 m.
- Palm IK in 3 height pairs: palm-centre error 0 mm, normals 0°, palms 3.2 cm apart (touching, not intersecting), and
  the fingers hang down.
- Companion catch-up: it fully replans after 4 s. Only after 12 s, out of the player's view, does it reposition, and the
  game says so.
- Step height is back to 0.30 m. The garden doors (ER-9) get a logged, removable ramp workaround.
- Room change 1.8 s → 18–178 ms, from a per-room GPU warm-up. The 178 ms is the first entry into the rotunda.
- Network:
  - Faults can be injected for tests (latency, jitter, loss). The interpolation delay adapts to jitter and the render
    clock never runs backwards.
  - A connection that never opens is retried after 15 s; the host waits for the partner as long as it takes.
  - Under 120 ms latency, 80 ms jitter and 25 % loss, the partner's position converges to 1–6 mm within 400 ms.
  - A request interrupted by a disconnect clears on both sides.

### Measured (visible Playwright window, Intel UHD, 1280×720, quality auto, palace)
94 s walk through 4 rooms:

| Average FPS | p50 | p95 | 1 % low | Worst frame | Room changes | Peak JS heap | Load |
|---|---|---|---|---|---|---|---|
| 42.3 | 17.8 ms | 37.8 ms | 12 FPS | 243 ms | 18–178 ms | 374 MB | 9.9 s |

The target of a stable 30 FPS on Intel UHD is **not met** yet: p95 is 37.8 ms. Most frame time is GPU triangles
(ER-8).

Not measured: real phones, other GPUs, 60 FPS hardware.

### Next
- Restaurant and portrait date into the activity framework (their logic modules exist).
- Cinema.
- Cinematic letter reveal.
- Room streaming: unload rooms far from the player. Everything is resident today (37 MB of GLB, 374 MB heap).
- Photo framing.
- GLB characters as soon as ER-10 delivers `idle`.


## Restaurant date (2026-12-02)
Branch `claude/animation-cd58db`, on top of d9b85d5. Gameplay, sync and UI are done; the art is placeholder.

**How it fits the engine**
- One activity, `dine`, in the existing `ActivityRunner`. It runs on `dine_seat` anchors that have a partner chair within 3.5 m facing the other way (`pairSeat`).
- With a real partner it goes through `SharedAction` consent. Whoever asked takes the chair they chose; the one who agreed walks to the other chair (`resolve`).
- `restaurant.js` stays the host-authoritative state machine, and all its existing tests are unchanged. New in it:
  - the solo AI companion orders by itself 7 s into ordering, or at once when the player confirms first;
  - eat/drink gestures (`rd`), mirrored to the partner and allowed only once the food is served.
- `restaurant-view.js` only shows the machine and feeds it input:
  - the waiter timeline is a pure function of (step, seconds into the step), so every screen agrees;
  - the waiter walks a nav route;
  - table layout and attachment points come from the two chairs (`tableFrame`, `placeOf`).
- The net layer now passes `rs/ro/rc/rx/rq/rd`, which `validRestaurantMessage` validates.
- The session routes them, ticks the machine, and gives activities `interact` / `back` / `prompt` hooks:
  - E opens the menu or raises the toast;
  - Esc closes the menu first, then stands up.
- `npm test` → 166 pass, 0 fail, 62 skipped (staging/server suites); `tsc` clean.
- Browser run (`node scripts/e2e-restaurant.mjs`, fixture `demo.html?timescale=6`, Chromium) → **22/22 checks**. Screenshots and `results.json` are in `docs/engine/restaurant/`.

| Checked in the browser | Result |
|---|---|
| Solo: seated, AI companion in the other chair, menu book (4 pages + summary, page turn), my order exact, companion ordered, pour, countdown, cart, plates and glasses, eat, drink, toast in the pair cinematic, Esc leaves cleanly | pass |
| Cancel mid-ordering with the book open (Esc closes the book, the second Esc stands up) | pass |
| Chair and memory frame still work after a dinner | pass |
| Two tabs (local transport): consent, own chairs, one session id, waiter waits for both orders, independent orders identical on both screens | pass |
| 1.5 s blip in both directions changes nothing | pass |
| The guest drinks and the host sees her glass rise | pass |
| Toast on both screens | pass |
| The guest closes the tab: the host keeps dining, the AI companion takes the chair, the status line says so | pass |
| Phone 390×844 with touch: joystick buttons hidden at the table, book fits, bar in two rows, ≥ 44 px buttons, card and bar don't overlap | pass |
| Console errors | none |

Performance on the fixture scene while dining: 60 FPS, JS heap 11 MB. The props add 1 waiter, 2 menus, 2 glasses, up to 6 plates, a bottle and a cart.

**Limits and asset dependencies**
- **Placeholder art:** the waiter (capsule in a burgundy vest), plates with an emoji sprite, glasses, menus, bottle and cart. They are named `PLACEHOLDER_*`. Final assets plug in through `createSession({ restaurantAssets: { waiter, plate, glass, menu, bottle, cart } })` without touching gameplay.
- **Animation:** the machine emits cues (`sit_opposite`, `waiter_pour`, `clink_glasses`, …) through `onAnim`. Without character clips, the bodies stay capsules and the hands do not hold the glass; the glass moves on its own.
- **Not verified on the palace yet:** the palace manifest's restaurant chairs are untested. Rule: both chairs must be `dine_seat` and face each other within 3.5 m. Not checked on real phones, over real PeerJS between two machines, or in Firefox/Safari.
- **Rejoining:** a partner who reloads mid-dinner is not seated again. The host goes on with the AI companion; the partner can start a new dinner afterwards.
- **Classic world:** `3d.html` keeps its own `Dine`. Mixed classic/engine pairs are not supported (as before).


## Portrait date (2026-12-02)
Same pattern as the dinner. One activity, `portrait`, on `portrait_model` / `portrait_date` anchors that come in facing pairs (`pairSeat`, now shared with the dinner). `portrait.js` is unchanged; it stays the authority on privacy.

**How it works**
- **Consent:** `SharedAction` (new action `portrait`). The one who agreed takes the other station.
- **Session id:** both screens start with the consent vote id (`ctx.sharedId`), at their own moment. Each sends a `hello` when it starts, so a partner who was already "ready" repeats it.
- **Drawing:**
  - A 4:5 paper beside the seated first-person view, so the partner stays in sight.
  - Tools: 8 soft colours, 3 sizes, eraser, undo (also Ctrl+Z), clear (undo brings it back).
  - Input is mouse, touch and pen through pointer events. Coalesced points are used where the browser gives them.
  - My easel mirrors my paper. The partner's easel shows its back until the reveal.
- **Privacy:**
  - Strokes never leave the machine.
  - Only `pt` phase messages and, after both are ready and the reveal handshake, the final PNG travels, in chunks.
  - The browser run checks the keys of every portrait message on the wire.
- **Reveal:**
  - The camera goes seated → `CINEMATIC_REVEAL`.
  - Then a soft overlay shows both portraits side by side: "Таны зурсан …" / "… таныг зурсан".
  - Each can be downloaded as PNG. A busy drawing is scaled down to stay under the 240 kB cap.
- **Solo:** the AI companion sits opposite and "draws" a simple sketch of the player, shown in the reveal.
- **Leaving:**
  - Mid-drawing, leaving ends the date on both screens.
  - After the reveal, the partner leaving keeps the portraits on screen.
  - Esc closes the reveal and stands up. E does nothing at the easel, so you cannot stand up by accident.

**Verified**
- `npm test` → 169 pass, 0 fail, 62 skipped. `tsc` is clean.
- `node scripts/e2e-portrait.mjs` → **17/17** (Chromium, fixture). Screenshots are in `docs/engine/portrait/`.

| Run | Checked |
|---|---|
| Solo, desktop | Seated, pad and easels, companion opposite; mouse strokes with colour, size and eraser; undo and clear; reveal camera with both portraits; PNG download; closing restores walking, camera and companion; the dinner still works afterwards |
| Two tabs | One session id from the vote; the guest sees "ready" but no drawing; the simultaneous reveal shows each the other's exact image; only `t/id/ph/i/n/d` keys on the wire; the partner leaving after the reveal keeps the host's portraits; leaving mid-drawing ends both |
| Phone 390×844 | Touch stroke; pad on screen with the partner above it; buttons ≥ 40 px; joystick buttons hidden; both portraits fit in the reveal |

Fixed during the run (real defects, not harness):
- The pad overflowed a 600 px-tall window.
- The pad showed behind the reveal (`[hidden]` was overridden).
- The joystick buttons were not hidden unless the dinner had been opened first.
- A stroke was lost when `getCoalescedEvents()` returned an empty list.
- The easel blocked the view of the partner.

**Limits**
- **Placeholder easels:** `PLACEHOLDER_easel`, replaceable through `createSession({ portraitAssets: { easel } })`.
- **No drawing animation:** there are no painter/sitter clips, so the bodies are capsules and nothing animates the hand.
- **Not saved to the museum:** `persist` stays unset; it needs a server endpoint with authorisation.
- **Untested:** real phones, a pen, real PeerJS between two machines, the palace's portrait anchors.
- **No resume after a reload:** a partner who reloads mid-drawing cannot continue. The machine keeps the local drawing on a network blip only.

## Private cinema (2026-12-02)
`cinema` activity on `seat` anchors whose id contains "Cinema" (the palace's `SEAT_Cinema_R*_*`) that have a neighbour in the same row: within 1.6 m, facing the same way (`adjacentSeat`). Consent goes through `SharedAction` (action `cinema`); the partner takes the seat beside.

**What it shows**
- **Playlist:** the gift's memories that have media, videos first in gift order. With no video it plays the photos (7 s each). With nothing, a poster says "Видео дурсамж хараахан алга — Студид бичлэг нэмээрэй" and the controls are disabled.
- **Media privacy:** URLs come only from the app's own `media(i)`, the same signed or local URLs the museum uses. They never travel; only the memory index and the time do.
- **Screen:** a mesh named `SCREEN_*` in the room GLB gets the film. Without one, a placeholder screen (`PLACEHOLDER_cinema_screen`) is built, or `createSession({ cinemaScreen })` places it.

**How it runs**
- **Opening:** a 3 s two-shot of the couple, then the seated view turns to the screen. The host starts the first film.
- **Lighting:** while a film plays, the room's lights (ambient, and all lights within 20 m of the screen) fade to 30 %. The screen is unlit, so it stays bright. Every light goes back to its exact value on exit; in the browser run, mean brightness went 75 → 43.
- **Controls:**
  - prev / play-pause / next, seek, time, volume, full screen;
  - Space plays/pauses, arrows seek ±10 s, E plays/pauses;
  - the bar fades while a film plays;
  - Esc leaves full screen first, then the cinema.
- **Sync:** both partners control the film. A change is a full state `{i, p, pos, seq, by}`, and the higher `(seq, by)` wins, so crossing presses settle the same way on both screens. The host repeats the state every 3 s while playing.
  - A late or returning guest asks with `cq`.
  - Each screen seeks when its video is more than 1.2 s off the shared time (buffering, a sleeping tab).
- **Failures:**
  - A film that fails to load is announced and skipped.
  - A buffering film says "Ачаалж байна…".
  - When autoplay with sound is blocked, it plays muted and says so; ▶ or the volume slider unmutes.
- **Leaving:**
  - When the partner leaves, the other keeps watching from the same second, alone.
  - If the partner's link drops, the film continues. With no real partner online, the AI companion sits beside you.
  - On exit the film stops, its source is released, the lights come back, and the camera, movement and input are restored.

**Verified**
- `npm test` → 174 pass, 0 fail, 62 skipped. `tsc` is clean.
- `node scripts/e2e-cinema.mjs` → **19/19** (Chromium, fixture with two generated test-pattern videos in `fixtures/media/`). Screenshots are in `docs/engine/cinema/`.

| Run | Checked |
|---|---|
| Solo | Intro two-shot, AI companion beside; first film starts, screen view, room dims; pause; seek; next; volume; full screen and Esc out of it; the last film's end stops playback; Esc leaves with the film stopped, lights back, first-person camera |
| Two tabs | Consent, seats side by side, same film on both within the drift limit (1.61 vs 1.44 s); the guest pauses for both; the host seeks and the guest follows (4.63 vs 4.64 s); the guest leaves and the host carries on from the same second |
| Edge | A missing film is skipped to the next; no video memories gives the poster and a note, controls off |
| Phone 390×844 | Controls on screen, ≥ 40 px, title clear of them, joystick buttons hidden; tap pauses |

Fixed during the run (real defects):
- The partner leaving restarted the other's film at 0, paused.
- On phones, the joystick buttons were not hidden and the control bar overflowed the screen by its padding.
- A media element was created for every session, even those that never visit the cinema.

The test server was changed to one that serves byte ranges, as R2 does; python's server cannot seek videos, which was a harness issue.

**Limits**
- **Placeholder screen:** the palace has no `SCREEN_*` mesh yet.
- **No seated couple poses:** leaning on a shoulder or holding hands while seated need character clips.
- **Room audio:** footsteps and ambience are not ducked while a film plays; the film's own audio is the video element's.
- **Not tested:** real phones (iOS autoplay and inline video), real PeerJS between two machines, large R2 videos over a slow link.

## Love letter cinematic (2026-12-02)
`letter` activity on the `letter` (lectern) and `letter_reader` anchors, as in the palace (`LOVE_LETTER`, `LOVE_LETTER_Reader`). It replaces the old letter card in `coreActivities`, so there is one letter path only. Consent goes through `SharedAction` (action `letter`); one partner stands at the lectern, the other at the reader spot. Alone, the AI companion comes and stands beside.

**The moment**
1. The camera moves into a composed `OBJECT_INSPECT` shot of the lectern, and the room's lights soften to 55 % (restored on exit).
   - No extra light is added: that would change every shader's light count and recompile.
2. A warm veil fades in, with a few slow golden motes.
3. A sealed envelope appears, with a wax seal bearing the couple's initials ("Б♥С").
4. Tap or click the seal (or press E): the seal breaks, the flap lifts, and the letter rises (2.4 s).
5. The gift's own letter appears, set in Cormorant/Georgia at 17–20 px with 1.75 line height:
   - paragraphs come from blank lines, single line breaks are kept;
   - it scrolls inside the paper and is focused for keyboard reading;
   - it is inserted as text only, never HTML.
   - No letter: "Энэ захидал хараахан бичигдээгүй байна."
6. "Алгасах" (or E again) skips the opening. Esc or "Захидлыг хаах" closes, the text is cleared from the page, and gameplay is restored.
7. `prefers-reduced-motion`: no motes and no transitions.

**Multiplayer**
- `letter.js` shares only the moment: `lv {t, id, ph:'seal'|'done'}`. Validation refuses any extra key. The text never travels; both screens have the gift.
- When one breaks the seal, both envelopes open. A seal that arrives while the partner is still walking is kept and applied when they arrive.
- Each person closes at their own pace, and the other hears "Хайрт тань захидлаа уншиж дууслаа".

**Verified**
- `npm test` → 177 pass, 0 fail, 62 skipped. `tsc` is clean.
- `node scripts/e2e-letter.mjs` → **15/15** (Chromium, fixture lectern in room B). Screenshots are in `docs/engine/letter/`.

| Run | Checked |
|---|---|
| Solo | Composed camera, envelope with the initials; the seal opens it; the letter appears in 3 paragraphs and is focused; Esc restores walking and the first-person camera, removes the overlay and clears the text; skip; close button |
| Long Mongolian letter (~7 000 characters) | 14 paragraphs; scrolls inside the paper; the last paragraph is reachable; Ө/Ү/Ё intact |
| No letter | The gentle note |
| Two tabs | She asks from the reader spot and he comes to the lectern; her seal opens his envelope; only `{t,id,ph}` on the wire; she closes and he keeps reading |
| Phone 390×844, reduced motion | Envelope fits and the motes are off; the long letter fits the width at 17 px, scrolls, and the close button is on screen |

Fixed during the run (real defects):
- A seal broken by the partner who arrived first was lost.
- On phones, the joystick buttons showed through the veil.
- The programmatic focus drew a gold outline around the paper.

**Limits**
- **Placeholder envelope:** `PLACEHOLDER_envelope` on the lectern, replaceable through `createSession({ letterAssets: { envelope } })`. The envelope animation itself is DOM and CSS by design, for readability and reliability.
- **No reading pose:** there are no character clips for holding the letter.
- **Letter content:** no signature or author line. The gift data does not say who wrote it.
- **Not tested:** real phones or screen readers (dialog roles and labels are set), and the palace's own letter anchors.

## Unified HUD and UI framework (2026-12-02)
One HUD for the whole session, and one set of rules every activity follows. The old dev buttons, `#prompt` and help were removed from `demo.html` and `world.html`; the session now draws its own interface.

**Framework rules** (`ui/tokens.js`, `session.js` `frameUI()`)
- Shared tokens: CSS variables `--eng-*` and classes `.eng-ui`, `.eng-btn`, `.eng-surface`, `.eng-sheet`, `.eng-chip`. `.eng-ui[hidden]` is always `display:none`, so hidden really means hidden.
- An activity with its own interface declares `ownUI: true` (restaurant, portrait, cinema, letter). While it is active:
  - the body gets `eng-activity-ui`, which hides the touch buttons and hint and the world HUD;
  - any open HUD sheet closes, pointer lock is released, and held keys are cleared.
- On leaving it, keys are cleared again and focus returns to the canvas (the canvas gets `tabIndex=-1`).
- Any non-first-person camera (inspect, cinematic) sets `eng-cinematic`, and the HUD steps back.
- `eng-reduced` and `eng-lowfx` come from the settings.
- The activity cards (piano, telescope, photo, couple) and piano keys use the same tokens.

**Components** (`ui/hud.js`, `ui/state.js`, `ui/loading.js`)
- **Couple panel:** names, "N дахь өдөр" from the gift's start date, and the partner's status dot.
- **Minimap:** room outlines from the manifest bounds, both players and tour stops; redrawn at 6 Hz, north-up.
- **Context prompt:** one line above the controls. On phones the "E …" hints are dropped, because the tap button is the prompt.
- **Chat:** log, quick lines, and an input.
  - Plain text only, 1–200 characters, validated on both ends; the net whitelist gains `ch`.
  - Alone, the AI companion answers with a short line. Partner lines also show as a bubble.
  - Enter opens the chat.
- **Actions sheet:** the romantic actions and activities, the couple photo, and holding hands.
- **Guided tour:** walks to each frame that holds something of the couple, in slot order, with a bar of Дараах / Дуусгах.
- **Settings**, saved in `localStorage` and sanitized on load:
  - quality, reduced motion, text size, mouse sensitivity;
  - volume and mute, minimap on or off.
- **Help:** keyboard and touch controls; opened with Shift+/.
- **Invitation dialog:** replaces the old toast, with Зөвшөөрөх / Татгалзах / Цуцлах and a 25 s bar.
- **Loading screen:** the names, a status line and a progress line, then a fade. When the page brings its own `#loading` (3d.html), that element is used as it is.

**Verified**
- `npx tsc --noEmit` is clean; `npm test` → 182 pass, 0 fail, 62 skipped.
- `node scripts/e2e-hud.mjs` → **20/20** (solo, two tabs, phone). Screenshots are in `docs/engine/hud/`.
- Regression of every activity after the move to the shared framework:
  - restaurant 22/22
  - portrait 17/17
  - cinema 19/19
  - letter 15/15

Fixed during the run (real defects):
- **A long walk to a tour stop gave up after 8 s.** This was the same cause as the earlier letter-duo timeout. APPROACHING now times out only after 8 s *without progress*, and a unit test covers it.
- **Focus stayed on the activity's button after closing it.** The canvas now takes focus back.
- **On phones, the names overlapped the minimap and tool icons.** The tools now stand in a column, and the panel width counts its padding.
- **The tour bar disappeared during a frame inspect.** It now lives outside the HUD.
- **The phone sheets had no way to close them.** Each sheet now has a ✕.
- **Found by the regression, both caused by the move to the framework:**
  - the cinema toolbar stayed on screen after leaving, because `render()` cannot hide it while the runner still reports `cinema`;
  - the film poster lost its gold names, because a CSS variable had been written into a canvas `fillStyle`.

**Limits**
- **No voice recording:** the "voice lines" are the quick chat lines and the existing sound cues.
- **Quality setting:** it changes only the pixel ratio in the palace, and does nothing in the demo.
- **Minimap:** north-up only, and it does not rotate with the camera.
- **Not tested:** real phones and screen readers (roles and labels are set). The HUD inside `3d.html?engine=1` is now checked; see "Palace integration".

## Palace integration (2026-12-02)
Until now every activity and the HUD had been checked only on the fixture. They are now checked on the real Blender palace and through the production entry `3d.html?engine=1`. `scripts/e2e-palace.mjs` serves `/art/blender/out/` read-only from the main checkout, because the palace GLBs are not in git.

**Verified:** `node scripts/e2e-palace.mjs` → **17/17**. Screenshots are in `docs/engine/palace/`.

| Run | Checked |
|---|---|
| Activities | The palace offers each of them: dine on 40 seats, portrait on the sitter pair, cinema on 2 seats, the letter on the lectern and the reader spot. Each one walks there, starts with its own interface, and Esc brings back walking, the first-person camera, the HUD and canvas focus, with nothing left on screen. |
| HUD | Names and "N дахь өдөр", the minimap from the room bounds, the loading screen gone. The guided tour walks 56 m to the first memory and inspects it (about 33 s). |
| Phone 390×844 | Names and tools stay on screen without overlapping. |
| `3d.html?engine=1` | The palace starts with the HUD, and both loading screens (the page's and the engine's) are gone. |

Fixed during the run (real defects found only on the palace):
- **Lectern and portrait stools:** these v1.2 anchors have no `approach_three`, so the approach point was the object itself.
  - The adapter now places the person in front of the object, along `facing_three`.
  - The lectern spot moves 0.65 m to the side of its reader spot, so the couple stands side by side.
- **Portrait pairing:** the old `PORTRAIT_Model_Seat` took `Sitter_A` away from `Sitter_B`.
  - The manifest's `partner` field now travels to the anchor as `pair`.
  - `pairSeat` follows a named pair and never splits one.
- **Cinema screen:** static batching drops node names, so no `SCREEN_*` mesh was found. A placeholder was put 6 m ahead, behind the palace's own screen.
  - The screen is now found by its material (`S5_screen`, the nearest one within 25 m), with glTF UVs (no flip).
  - The couple's photos and films now play on the palace screen.
- **Cinema poster font:** an inline comment I had added swallowed the poster's `g.font` statement; fixed.
- **Guided tour:** a long route was walked at walking speed (over a minute to the first memory). Routes over 10 m are now run, with the last leg walked; short approaches are unchanged.

Harness issues, not gameplay: the test first placed the player at the object's height, and read the tour index 0 as "no tour".

**Limits**
- The palace has its own easels and the portrait date still adds its placeholder easels, so the room shows both. Placeholder art was left as it is.
- The palace's own 3d.html gift data (names, media) was not checked against a real published gift. This run used the page's default data.

## Rejoin after a reload (2026-12-02)
A partner who reloads the page in the middle of the dinner, the portrait or the cinema is invited back. The host never stopped.

**How it works**
- A new page has a new net `sid`. When the host's `hello` handler sees one while the host is in a shared activity, it waits 1.5 s, then sends that activity as a `SharedAction` request with `{anchor, sid, rejoin:1}`.
- The partner sees the usual invitation. On accepting, they walk to the free seat (`resolve`, `initiator:false`) and start with the running session's id.
- Each activity declares this through two hooks:
  - `rejoin()` returns the session id, or `null` when there is nothing to join: solo, the dinner already leaving, or the portrait past its reveal.
  - `rejoined()` is the host's side.
- What each activity does on the way back:
  - **Restaurant:** the host pushes a snapshot at once, and the guest adopts it at the current step.
  - **Portrait:** the guest says `hello`, and the host repeats its ready state.
  - **Cinema:** the guest asks with `cq` and catches up to the second.
- A brief network drop keeps the same `sid`, so nothing is offered: the existing resync covers it.
- **Restaurant change:** a freshly loaded page no longer answers the host's snapshots with `rx`. Only a page that tried to join a table and failed does that. Before, a reload during the early steps ended the host's dinner.
- No session id is stored in sessionStorage; the invitation carries it.

**Verified:** `node scripts/e2e-rejoin.mjs` → **10/10**, two tabs on the fixture. For each activity:
- the host stays in it, and the reloaded partner is invited;
- the partner returns to the free seat with the same session id;
- dine: both screens are at the same step;
- portrait: both get ready and receive each other's drawing;
- cinema: the same film, within 0.1 s.

**Limits**
- Only the host invites. If the host reloads, the guest's dinner or portrait ends as before (host-authoritative), and the cinema guest carries on alone.
- An activity that started solo (no partner online) is not offered to a partner who arrives later.
- The love letter is not included: each partner reads at their own pace, and a reloaded partner can simply open it again.

## Technical debt
- **Host reload:** see the rejoin limits above. Making a guest take over as host needs state hand-over in `restaurant.js` and `portrait.js`.
- **Late partner:** a partner who arrives during a solo activity is not invited. This needs a solo-to-shared switch in each machine.

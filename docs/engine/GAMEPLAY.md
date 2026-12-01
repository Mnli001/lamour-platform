# Engine core and gameplay modules

ES modules under `public/templates/engine/`. They are served from `'self'`, so the template CSP allows them. They contain math and state only. THREE is touched in two places: `CameraController.apply(camera)` and `hideFromLocalCamera`, which only use `.layers`. Everything else runs in Node (`node --test tests/engine-core.test.mjs`).

Demo: `/templates/engine/demo.html`. It uses a procedural FIXTURE room, a chair and a stand-in partner.

## core/camera.js

| Export | What it does |
|---|---|
| `CAM` | The state names: FIRST_PERSON, FIRST_PERSON_SEATED, FIRST_PERSON_INTERACTION, OBJECT_INSPECT, PORTRAIT_DRAWING, CINEMATIC_PAIR, CINEMATIC_DANCE, CINEMATIC_REVEAL, PHOTO_MODE, INTRO_CINEMATIC, OUTRO_CINEMATIC |
| `TRANSITIONS` | The explicit `from -> [to]` table. `request()` refuses anything that is not in it. |
| `new CameraController({fov, headBob, reducedMotion, raycast})` | Head bob is off by default. Pass `reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches`. With reduced motion, head bob and orbit drift are off. `raycast(from, dir, max)` returns a hit distance and drives the collision pull-in for composed shots. |
| `.request(state, {shot, focus, blend})` | Returns false if the table refuses the transition. Otherwise it starts an eased blend (cubic in-out) from the current pose. |
| `.interrupt()` / `.recover(seated)` | Always lands in FIRST_PERSON, or in FIRST_PERSON_SEATED when seated. It clears the shot and focus and fixes a NaN yaw or pitch. |
| `.look(dYaw, dPitch)` | Pitch is clamped to ±1.45 rad. |
| `.setFov(f)` | Clamps f to the range 40–95. |
| `.update(dt, {eye, a, b, aspect, speed, seated})` | Returns `{position, target, fov}`. `eye` is the local eye position. `a` and `b` are the two head positions for composed shots. INTRO, OUTRO and REVEAL exit on their own after a set time. A non-finite pose triggers `recover()`. |
| `.apply(camera)` | Writes the pose to the camera and sets `near = 0.05`. |
| `composeShot(kind, a, b, aspect, {fov, t})` | `two-shot`, `medium`, `close`, `ots`, `profile` or `orbit`. It fits both heads into the horizontal frustum, so portrait screens get a camera further back. |
| `pullIn(pose, raycast)` | Moves the camera toward its target when a wall is between them. |
| `eyeHeight(avatar)` / `seatedEyeHeight(avatar, seatY)` | Uses `avatar.eyeAnchor.y` when present, otherwise `0.93 × height`. |
| `hideFromLocalCamera(meshes, camera, otherCameras)` | Puts the meshes on layer `FP_HIDDEN_LAYER` (1) and disables that layer on the local camera only. Re-enable it in third-person states with `camera.layers.enable(1)`; the demo shows this. |

The camera is local only. Never send camera state over the network.

## core/input.js

`new Input()` then `.attach(canvas)`:

- Keys: WASD and the arrow keys move, Shift runs, E sets the one-shot `consume('interact')`.
- Clicking takes pointer lock on desktop, and the mouse then looks.
- Touch: the left half of the screen is a joystick. Pushing it past 1.15 of its radius runs. The right half looks.
- Polling: `axes()` gives `{x, z}` with length at most 1, `run` is a boolean, and `consumeLook()` gives `{dx, dy}` in radians.
- `clear()` runs on window blur.

## core/collision.js

- `new CollisionWorld()` with `.addBox(min, max)` and `.addTriangles(tris)`.
- `trianglesFromArrays(positions, indices?, matrix4?)` takes the manifest collision mesh, or a BufferGeometry's `attributes.position.array` and `index.array` plus `matrixWorld.elements`.
- `moveCapsule(world, pos, vel, dt, {radius, height, stepHeight, gravity, grounded})` returns `{grounded, hitWall}`:
  - It substeps at half a radius per step, so a run-speed move or a long frame cannot tunnel.
  - It slides along walls by removing the part of the velocity that points into the wall.
  - Walls only block above `stepHeight`. Walkable surfaces (normal.y ≥ 0.65) and box tops are found by a ground probe, which climbs steps, follows ramps and snaps down while walking.
- `.groundAt(x, z, yTop, yBottom)` and `.raycast(o, d, max)`.
- The triangle test runs a vertical segment against the triangle, alternating closest points three times. This is exact enough for an upright capsule.
- Shortcut: every query is brute force. Add a grid if a room grows past a few thousand triangles.

## gameplay/player.js

- `new Player({avatar, walk, run, accel, decel, radius, stepHeight})` then `.update(dt, input, world)`. Acceleration and deceleration are exponential.
- `.lock(reason)` / `.unlock(reason)` freeze walking for interactions. Look still works.
- `.sit({position, facing, floorY})` / `.stand()`. While seated, yaw is limited to ±1.4 rad around the seat's facing.
- `.eye()` returns the standing or seated eye position. Feed it to `cam.update`.

## gameplay/interaction.js

- `ACTIONS` lists every action. The ones that exist in 3d.html are implemented: sit, sit_together, dine, waltz, hold_hands, kneel_kiss, tiptoe_kiss, selfie and inspect. The new ones are marked `implemented: false`, so they are flag-off and show no prompt: hug, embrace, forehead_kiss, cheek_kiss, romantic_kiss, both_hands, give_flowers, give_gift, proposal and high_five.
- `defaultFlags(overrides)` builds the feature flags.
- `ANCHOR_ACTIONS` maps anchor `type` to action ids. An anchor's own `actions` array overrides it. Type `partner` is a pseudo-anchor at the partner's position.
- `new InteractionManager({flags, range}).nearest(anchors, pos, {partnerOnline, yaw})` returns `{anchor, actions, action, prompt, dist}` or null. It uses the anchor schema from the environment loader (`id, type, position, facing, ...`). For example, pass `loader.roomAt(pos).anchors` together with the partner pseudo-anchor.
- `new SharedAction({send, now, online, newId, on:{phase, run, toast}})` runs the shared-action flow:
  - Phases: IDLE → REQUESTED or INCOMING (1/2) → ALIGN (2/2) → EXECUTE → COMPLETE.
  - Local calls: `request(id)`, `accept()`, `decline()`, `cancel()`, `aligned()`, `finished()`, `disconnect()`, `tick()` and `onRemote(msg)`.
  - Timeouts: 25 s for a request (the same as 3d.html), 8 s for align and 60 s for execute. Every timeout ends in IDLE.
  - Duplicate, stale and out-of-order messages are no-ops. Finished ids are remembered.
  - If both players request the same action, that counts as agreement, and the lower id is the single initiator.
  - With no partner online, `request` runs the action immediately, as `Vote.ask` does.

### Wire protocol

There is no second protocol. Requests use the existing messages:

- `{t:'vote', id, kind, payload}`
- `{t:'vote-ok', id}`
- `{t:'vote-no', id}`

`kind` and `payload` stay the legacy ones: `dance`, `dine`, `sit`, `selfie`, and `skill` with `{kind:'kneel'|'tiptoe'}`. `payload.action` carries the new action id. Today's `Vote.onRemote` drops unknown kinds (`if (!VOTE_INFO[d.kind]) return;`), so a new action sent to an old client is ignored there.

One new message carries the phases after consent: `{t:'act', id, ph:'align'|'exec'|'done'|'cancel'}`. `validMessage(d)` applies the same rules as `mpValid` (an object, `t` at most 16 characters, at most 20 kB of JSON, `mpShape` with depth ≤ 3, at most 64 entries and finite numbers), then checks each type's shape. Ids must match `/^[a-z0-9]{1,16}$/`.

## Wiring into 3d.html (for the integration owner)

1. Load the modules with `<script type="module">import {...} from './engine/core/camera.js'</script>`, or with an external module file. `window.THREE` is already present.
2. In `conn.on('data')`, after `mpValid(d)`, add `else if (d.t === 'act') shared.onRemote(d);`. Then send `vote`, `vote-ok` and `vote-no` to both `Vote.onRemote` and `shared.onRemote`, or replace `Vote` with `SharedAction`. When replacing it, keep the `#vote` UI: `phase` REQUESTED or INCOMING shows 1/2, and ALIGN shows 2/2. Map `on.run(action, payload, initiator)` to `startDance`, `sitDown`, `doSkill`, `Selfie.open` and `Dine.sitDown`.
3. In `mpReset()`, call `shared.disconnect()` and `cam.interrupt()`.
4. In the frame loop:
   - `player.update(dt, input, world)`
   - `cam.yaw = player.yaw; cam.pitch = player.pitch`
   - `cam.update(dt, {eye: player.eye(), a, b, aspect, speed: player.speed, seated: !!player.seat})`
   - `cam.apply(camera)`
   - `shared.tick()`
5. Build the world from the loader with `trianglesFromArrays(manifest collision mesh positions, indices)`. A room without a mesh can use `addBox`.
6. Call `hideFromLocalCamera([myHead, myHair], camera, [selfieCamera])`. While `!cam.isFirstPerson`, enable layer 1 on the main camera.
7. Dance or skill start → `cam.request(CAM.CINEMATIC_DANCE)` or `CINEMATIC_PAIR`. On stop or cancel → `cam.recover(seated)`.

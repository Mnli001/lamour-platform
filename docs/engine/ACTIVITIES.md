# Activities: Le Cœur dinner and Portrait Date

Two pure-logic state machines under `public/templates/engine/gameplay/`. Neither touches THREE or the DOM. They drive animation, props and camera through an injected `emit(type, data)` and talk to the partner through an injected `send(msg)`. Tests: `node --test tests/engine-activities.test.mjs`.

## restaurant.js

| Export | What it is |
|---|---|
| `MENU_IDS`, `MENU_ORDER`, `MENU_PAGES` | Item ids per category, the same as `MENU` in 3d.html (`s1–s3`, `m1–m5`, `d1–d4`, `w1–w6`; main and drink required). Labels and art stay in 3d.html. |
| `STEP`, `SHARED_STEPS`, `DURATION`, `STEP_ANIM` | Step names, the wire order, host seconds per step, and the animation cue for each step. |
| `cleanOrder(o)` | Keeps whitelisted ids only. Returns null without a main and a drink. |
| `validRestaurantMessage(d)` | The `mpValid` rules (object, `t` ≤ 16, ≤ 20 kB, `mpShape`, id `/^[a-z0-9]{1,16}$/`), then per-type shape. |
| `new Restaurant({send, emit, now, online, role:'him'|'her', shared})` | The machine. `shared` is a `SharedAction`. |

Steps: `IDLE → APPROACH → CONSENT` (local) → `SEATED → WAITER_APPROACH → MENUS_DELIVERED → ORDERING → ORDERS_RECORDED → DRINKS_POURED → FOOD_PREPARING → CART_DELIVERY → DINING ⇄ CLINK → LEAVING → IDLE`.

Methods:
- `approach()`, `requestSeat()` (calls `shared.request('dine')`), `consentPhase(phase)` (forward `SharedAction` `on.phase`; IDLE during CONSENT means declined).
- `begin({id, host, solo})` from `SharedAction` `on.run('dine')`. Use `id = shared.id`. `host` = `Dine.auth()` (room host). Solo: `{solo:true}`.
- `turnPage(±1)`, `select(cat, id|null)`, `confirm()`: selections are local only; `confirm` is the one moment an order leaves.
- `clink()`, `leave(reason)` (cancel or leave from any step).
- `disconnect()`, `reconnect()`, `tick()` (every frame or second), `onRemote(msg)`.

Authority: the host owns the clock and every shared step. The guest only follows `rs` snapshots, sends its own order and clink requests, and leaves.

Recovery:
- Host loses the partner: it carries on. In ORDERING the waiter serves only the players present. A confirmed partner order is kept.
- Guest loses the host (`online()` false, or 20 s with no snapshot): it freezes and waits 30 s for a snapshot, then goes IDLE. `reconnect()` sends `rq`; the host answers with a snapshot and the guest jumps to the host's step.
- Every step has a cap (ORDERING 300 s, DINING 1200 s), so nothing waits forever. The fuzz test checks this for 300 seeds.
- Messages for a finished session id are ignored. A host that gets `ro`/`rq`/`rc` for an unknown session answers `rx`.

### Events (`emit(type, data)`)

| type | data | when |
|---|---|---|
| `step` | `{step, prev, reason?}` | every step change; `reason` on the way to IDLE |
| `anim` | `{name, step}` | entering a shared step; `name` from `STEP_ANIM` |
| `camera` | `{state}` or `{recover:true}` | SEATED and CLINK: `CINEMATIC_PAIR`, then `FIRST_PERSON_SEATED` after 2.5 s / 3.5 s (on `tick`); LEAVING or end: recover |
| `page` | `{page, name}` | local menu page turn |
| `pick` | `{cat, id}` | local selection |
| `confirmed` | `{role}` | an order is confirmed (mine, or the partner's when it reaches me) |
| `order` | `{role, order}` | ORDERS_RECORDED: what the waiter writes down |
| `partner` | `{online}` | link state |
| `toast` | `{reason}` | `declined`, `timeout`, `lost`, `partner_left` |

### Messages

All carry `id` (session id, the SharedAction vote id).

| t | fields | direction | idempotency |
|---|---|---|---|
| `rs` | `st` (index into `SHARED_STEPS`), `seq` (int), `c:{him,her}` (bool: confirmed), `o?:{him?,her?}` (orders, only from ORDERS_RECORDED on) | host → guest, on each change and every 5 s | applied only when `seq` grows |
| `ro` | `o:{starter?,main,dessert?,drink}` | guest → host | first one wins; the guest resends until `c[role]` is true |
| `rc` | `n` (clink count + 1) | guest → host | accepted only when `n == clinks + 1` |
| `rx` | none | either way | leave; closes the id |
| `rq` | none | guest → host | asks for a snapshot |

## portrait.js

| Export | What it is |
|---|---|
| `LIMITS` | 300 strokes, 20 000 points total, 2000 per stroke, size 1–64, image ≤ 240 000 chars, chunk ≤ 15 000 chars |
| `validPng(s)` | `data:image/png;base64,…` within the cap |
| `validPortraitMessage(m)` | the `mpValid` rules plus per-type shape |
| `new Drawing()` | `begin({color:'#rrggbb', size, eraser})`, `point(x,y)` (0..1, clamped), `end()`, `undo()`, `redo()`, `clear()` (undoable), `strokes`, `pointCount`, `locked` |
| `new PortraitDate({send, emit, render, download, persist, online})` | the session. `render(drawing)` returns a PNG dataURL (canvas `toDataURL('image/png')`). |

Steps: `IDLE → DRAWING ⇄ READY → REVEAL → DONE`.

Methods: `begin({id, host, solo})`, `ready()`, `unready()`, `cancel()`, `disconnect()`, `reconnect()`, `tick()`, `onRemote(m)`, `download('mine'|'theirs')`, `saveToMuseum()`.

Privacy, enforced in `_send`:
- Strokes are never put in any message.
- `pimg` is refused until this side has both sent and received `reveal`.
- The test records every message and checks that no coordinates and no images go out before the reveal.

Reveal handshake:
1. When both are ready, the host sends `reveal` and enters REVEAL (emits `CINEMATIC_REVEAL`).
2. The guest enters REVEAL, answers `reveal`, then sends its image.
3. The host gets the answer, then sends its image.
4. Each side is DONE when it has both images.
If the guest unreadies while the host's `reveal` is in flight, the host wins and the guest's drawing is locked.

Disconnect: the drawing stays. The partner's ready flag is forgotten, and there is no reveal while offline. `reconnect()` sends `hello`, and the partner repeats its `ready` or `reveal`. A disconnect during REVEAL after my image moves to DONE with `theirs = null`.

Save to museum: `saveToMuseum()` calls the injected `persist({id, mine, theirs})`. **TODO(server):** there is no endpoint yet. It needs a backend authorization design first (who may write to which museum, quotas, moderation). Leave `persist` unset until then.

### Events

`step {step}`, `camera {state: PORTRAIT_DRAWING | CINEMATIC_REVEAL}` or `{recover:true}`, `partner {ready}` or `{online}`, `image {who:'mine'|'theirs', dataUrl}`, `toast {reason: 'cancel' | 'partner_left' | 'image_invalid'}`.

### Messages

| t | fields |
|---|---|
| `pt` | `ph`: `ready`, `unready`, `reveal`, `hello` or `cancel` |
| `pimg` | `i`, `n` (≤ 16), `d` (≤ 15 000 chars of the dataURL). The receiver joins the chunks and checks `validPng`. |

Each chunk stays under `mpValid`'s 20 kB, so no validation change is needed.

## Wiring into 3d.html (integration owner)

1. Import both modules with `type="module"`, next to `interaction.js` and `camera.js`.
2. Create `rest = new Restaurant({role: Dine.myRole(), send: MP.send, shared, emit})` and `portrait = new PortraitDate({send: MP.send, render, download, emit})`.
3. In `conn.on('data')`, after `mpValid(d)`:
   - `['rs','ro','rc','rx','rq'].includes(d.t)` → `rest.onRemote(d)`
   - `d.t === 'pt' || d.t === 'pimg'` → `portrait.onRemote(d)`
4. In SharedAction `on.run`:
   - `'dine'` → `rest.begin({id: shared.id, host: Dine.auth(), solo: !MP.open})`
   - the portrait action → `portrait.begin(...)` the same way
   - Forward `on.phase` to `rest.consentPhase(p)`.
5. Restaurant `emit`:
   - `step` and `anim` → `Dine.enter`. The map is:
     - WAITER_APPROACH and MENUS_DELIVERED → 'arrive'
     - ORDERING → 'menu'
     - ORDERS_RECORDED through CART_DELIVERY → 'take' (the existing timeline offsets 0 / 4.9 / 32.5 / 52 / 62)
     - DINING → 'eating'
     - IDLE → `Dine.leave(true)`
   - `camera` → `cam.request(state)` or `cam.recover(true)`.
   - `page` and `pick` → `Book`.
   - `order` → `Dine.orders` and `dressPlates()`.
   - The Book's order button → `rest.confirm()`.
   - `dn-*` messages are replaced by these.
6. Portrait `render` draws `drawing.strokes` to an offscreen canvas. Use `destination-out` for eraser strokes, and make it small (for example 512×512) so the image stays under the cap. Then return `toDataURL('image/png')`.
7. In `mpReset()`: `rest.disconnect(); portrait.disconnect()`. On reconnect: `rest.reconnect(); portrait.reconnect()`.
8. In the frame loop: `rest.tick(); portrait.tick()`.

## Still needs animations or assets

- Restaurant:
  - The waiter's walk, menu placement, order writing, pour and cart animations exist only as the hard-coded timeline in 3d.html `Dine.state()`. Each `STEP_ANIM` cue must be mapped onto it, or new clips made for: `sit_opposite`, `waiter_walk_to_table`, `waiter_place_menus`, `waiter_wait`, `waiter_write_order`, `waiter_pour`, `waiter_to_kitchen`, `waiter_cart_serve`, `dine_idle`, `clink_glasses`, `stand_up`.
  - A clink-glasses arm animation and glass-touch pose, plus the clink sound.
  - The page-turn animation for the menu book (`Book`), driven by `page` events.
- Portrait Date:
  - All of it: room 06 dais and the 3 easels (RTM B25, `pending-asset`).
  - A seated-opposite drawing pose, an easel or sketchbook prop, and the pencil and eraser hand animation.
  - The drawing UI (palette, size, eraser, undo/redo/clear, ready button).
  - The CINEMATIC_REVEAL easel-turn animation.
  - A museum frame to show a saved portrait.
- Server persistence for `saveToMuseum` (the TODO above).

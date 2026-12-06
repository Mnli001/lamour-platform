// Game session: wires input, player, player state, companion, camera director and interactions into one loop.
// Shared by the fixture slice (demo.html, kept as a regression scene) and the palace (world.html).
// Each system keeps its own state: PlayerState (what the body does), CameraController (what we see),
// Companion.mode (what the partner does), net (who is connected). The session only routes events between them.
import { CameraController, CAM, hideFromLocalCamera } from '../core/camera.js';
import { Input } from '../core/input.js';
import { TouchControls, wantsTouchUI } from '../core/touch-ui.js';
import { GameLoop } from '../core/loop.js';
import { NavGrid } from '../core/nav.js';
import { Player } from './player.js';
import { PlayerState, PS } from './state.js';
import { Companion } from './companion.js';
import { SharedAction, PHASE } from './interaction.js';
import { NetSession } from '../core/net.js';
import { separate, minBodyDistance } from './bodies.js';
import { ActivityRunner, coreActivities, coupleActivities, placeActivities, makeCard } from './activities.js';
import { AudioManager, surfaceFor, waltzMusic } from '../core/audio.js';
import { restaurantActivity, RESTAURANT_MSG } from './restaurant-view.js';
import { portraitActivity, PORTRAIT_MSG } from './portrait-view.js';
import { cinemaActivity, CINEMA_MSG } from './cinema-view.js';
import { letterActivity, LETTER_MSG } from './letter-view.js';
import { createHud } from '../ui/hud.js';


/**
 * Engine manifest anchor (contracts/environment.js: positions [x,y,z], yaw degrees, 0 faces -Z)
 * -> session anchor (player yaw radians, 0 faces +Z).
 */
export function sessionAnchor(a) {
    if (!a.approach?.position) return null;
    const p = a.character?.position ?? a.approach.position, ap = a.approach.position;
    const yawDeg = a.character?.facing ?? a.approach.yaw;
    const facing = (yawDeg * Math.PI) / 180 + Math.PI;
    // `position` is what prompts measure to: the approach point (a seat on a fountain rim is inside the rim's collider)
    const look = ['frame', 'sculpture', 'letter', 'letter_reader'].includes(a.type);
    return { id: a.id, type: a.type, slot: a.slot, ...(a.pair ? { pair: a.pair } : {}), position: { x: ap[0], y: p[1], z: ap[2] }, target: { x: p[0], y: p[1], z: p[2] },
        approach: { x: ap[0], z: ap[2] }, facing, radius: look ? 2.6 : 1.6 };
}

/**
 * @param {{ THREE:any, renderer:any, scene:any, camera:any, canvas:HTMLElement, world:import('../core/collision.js').CollisionWorld,
 *   anchors:any[], spawn:{x:number,y:number,z:number,yaw:number}, partnerSpawn?:{x:number,z:number},
 *   ui:{ state?:HTMLElement, prompt:HTMLElement, debug?:HTMLElement }, roomName?:(p)=>string, figures:{ me:any, her:any }, onFrame?:Function }} o
 */
export function createSession(o) {
    const o0 = o;
    const { renderer, scene, camera, canvas, world, ui } = o;
    const nav = new NavGrid(world, { radius: 0.26 });
    const input = new Input();
    const touch = wantsTouchUI() ? true : false;
    input.attach(canvas, window, { touch: !touch });
    const tc = touch ? new TouchControls(input) : null;
    if (touch) document.body.classList.add('touch');
    const player = new Player({ avatar: { height: 1.75 } });
    Object.assign(player.pos, { x: o.spawn.x, y: o.spawn.y || 0, z: o.spawn.z }); player.yaw = o.spawn.yaw || 0;
    const st = new PlayerState();
    const companion = new Companion({ height: 1.6, nav, onCatchUp: c => {
        // last resort after the route failed for a long time: only while neither the partner nor the arrival spot is in view,
        // on a free nav cell behind the player, and announced. Returns false (try again later) otherwise.
        const s = Math.sin(player.yaw), k = Math.cos(player.yaw), inView = (x, z) => ((x - player.pos.x) * s + (z - player.pos.z) * k) > 0;
        if (inView(c.pos.x, c.pos.z)) return false;
        const [ix, iz] = nav.toCell({ x: player.pos.x - s * 1.2, z: player.pos.z - k * 1.2 });
        const f = nav.probe(ix, iz, player.pos.y) !== null ? [ix, iz] : nav.nearestFree(ix, iz, player.pos.y, 4);
        if (!f) return false;
        const p = nav.center(f[0], f[1], player.pos.y); if (inView(p.x, p.z)) return false;
        Object.assign(c.pos, p); c.vel.x = c.vel.z = 0; say('Хамтрагч тань ирлээ'); return true;
    } });
    const ps = o.partnerSpawn || { x: o.spawn.x + 1.2, z: o.spawn.z + 1 };
    Object.assign(companion.pos, { x: ps.x, y: o.spawn.y || 0, z: ps.z }); companion.yaw = player.yaw + Math.PI;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cam = new CameraController({ fov: 70, headBob: false, reducedMotion: reduced, raycast: (p, d, m) => world.raycast(p, d, m) });
    cam.yaw = player.yaw;
    const { me, her } = o.figures;
    hideFromLocalCamera([me.head], camera);
    const anchors = o.anchors;
    let near = null, partnerNear = false, toast = '', toastT = 0;
    function say(t, secs = 2.5) { toast = t; toastT = secs; }

    // ---------------------------------------------------------------- activities (one framework for every interaction)
    const audio = new AudioManager();
    for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, () => audio.unlock(), { capture: true, passive: true });
    const card = makeCard();
    const clockBase = performance.now();
    const ctx = {
        player, st, cam, companion, nav, anchors, audio, say, card, touch, media: o.mediaPlayer || null,
        remote: () => remote(), holding: () => st.state === PS.HOLDING_HANDS, release: s => toggleHold(s), sendSync: () => sendSync(),
        get shared() { return shared; }, get net() { return net; }, role: () => net?.role || o.role || 'him', clock: () => (performance.now() - clockBase) / 1000,
        partnerClose: d => Math.hypot(companion.pos.x - player.pos.x, companion.pos.z - player.pos.z) < d,
        walkRoute: (a, done, cancel) => walkRoute(a, done, cancel),
        partnerJoin: a => { if (!remote()) companion.goTo(a.target.x, a.target.z, null); },
        partnerNear: a => { if (remote()) return; const t = a.target || a.position, s = Math.sin(a.facing), c = Math.cos(a.facing);   // stands a step in front, to the side
            companion.goTo(t.x + s * 1.1 - c * 0.7, t.z + c * 1.1 + s * 0.7, a.facing + Math.PI); },
        finish: why => runner.cancel(why),
        runnerActive: () => runner.active?.act.id ?? null, runnerPhase: () => runner.active?.phase ?? null,
    };
    const dine = restaurantActivity({ THREE: o.THREE, scene, camera, ctx, gift: o.gift, touch, assets: o.restaurantAssets, now: o.restaurantNow });
    const portrait = portraitActivity({ THREE: o.THREE, scene, ctx, gift: o.gift, touch, assets: o.portraitAssets });
    const cinema = cinemaActivity({ THREE: o.THREE, scene, ctx, gift: o.gift, media: o.media, touch, screen: o.cinemaScreen });
    const letter = letterActivity({ THREE: o.THREE, scene, ctx, gift: o.gift, touch, assets: o.letterAssets });
    const runner = new ActivityRunner({ ctx, list: [dine.activity, portrait.activity, cinema.activity, letter.activity, ...placeActivities({ gift: o.gift, card, touch, sky: o.sky }), ...coreActivities({ gift: o.gift, media: o.media || (() => null), card, touch }),
        ...coupleActivities({ waltzMusic: () => waltzMusic(audio) }), ...(o.activities || [])] });

    function back() {
        if (player.auto && !runner.active) { player.cancelApproach(); return; }
        if (runner.active?.phase === 'active' && runner.active.act.back?.(runner.active.anchor, ctx)) return;   // e.g. close the menu first
        if (runner.active) { runner.cancel('back'); return; }
        if (cam.state === CAM.CINEMATIC_PAIR) { cam.recover(!!player.seat); st.recover(!!player.seat); return; }
        if (st.state === PS.HOLDING_HANDS) return toggleHold();
    }
    function interact() {
        if (shared.phase === PHASE.INCOMING) { shared.accept(); audio.play('ok'); return; }      // say yes to the partner's request
        if (runner.active?.phase === 'active' && runner.active.act.interact) { runner.active.act.interact(runner.active.anchor, ctx); return; }
        if (runner.active) { runner.cancel(player.seat ? 'stand' : 'back'); return; }
        if (!near) return partnerNear ? toggleHold() : undefined;
        audio.play('soft');
        runner.start(near.anchor);
    }
    /** Approach along a nav route (around furniture, through doors). An approach point inside furniture
     *  (restaurant chairs) moves to the nearest free cell; sitting then puts the body on the seat. */
    function walkRoute(a, done, cancel) {
        let goal = { x: a.approach.x, y: player.pos.y, z: a.approach.z };
        const [gx, gz] = nav.toCell(goal);
        if (nav.probe(gx, gz, player.pos.y) === null) { const f = nav.nearestFree(gx, gz, player.pos.y, 12); if (f) goal = nav.center(f[0], f[1], player.pos.y); }   // 12 cells (3 m): the telescope eyepiece stands on its dais, 2 m from the nearest floor
        const path = nav.findPath({ ...player.pos }, goal);
        if (!path || Math.hypot(path[path.length - 1].x - goal.x, path[path.length - 1].z - goal.z) > 1.2) {
            say('Тэнд хүрэх зам алга'); (cancel || (() => st.recover(false)))(); return;   // ER-7: blocked anchors
        }
        let i = 1, left = 0;
        for (let k = 1; k < path.length; k++) left += Math.hypot(path[k].x - path[k - 1].x, path[k].z - path[k - 1].z);
        const step = () => {
            if (i >= path.length) return done();
            const w = path[i++], last = i >= path.length;
            // a long route (the guided tour across the palace) is run, the last leg walked; a few steps stay a walk
            player.approach(w.x, w.z, last ? a.facing : null, step, cancel || (() => st.recover(false)), left > 10 && !last);
        };
        step();
    }
    function toggleHold(silent) {
        if (st.state === PS.HOLDING_HANDS) {
            st.set(PS.IDLE); if (!remote()) companion.mode = 'follow';
            if (remote()) { if (shared.phase !== PHASE.IDLE) shared.finished(); sendSync(); }
            if (!silent) say('Гараа сулласан'); return;
        }
        if (remote() && shared.phase === PHASE.INCOMING && shared.action === 'hold_hands') return void shared.accept();
        if (!partnerNear) return say('Хамтрагчдаа ойртоно уу');
        if (remote()) { shared.request('hold_hands'); say('Гар хөтлөх хүсэлт илгээлээ'); return; }   // the real partner must agree
        startHold();
    }
    function startHold() {
        if (!st.set(PS.HOLDING_HANDS)) return say('Одоо боломжгүй');
        if (!remote()) { companion.mode = 'hold'; companion.side = -1; }
        say('Гар хөтлөлцөв'); sendSync();
    }

    // ---------------------------------------------------------------- network: real partner replaces the companion AI
    let net = null, remoteState = null, wasOnline = false;
    const remote = () => !!net && net.online;
    const shared = new SharedAction({ send: d => net?.sendShared(d), online: () => remote(), now: () => performance.now(),
        on: { run: (id, payload, initiator) => {
                  if (id === 'hold_hands') { shared.finished(); startHold(); return; }
                  if (id === 'kneel_kiss' || id === 'tiptoe_kiss') { shared.finished(); session.onCoupleAction?.(id, initiator); return; }   // played by the page's characters (3d.html)
                  const sa_id = shared.id; shared.finished();
                  if (runner.active) { if (payload?.rejoin && runner.active.act.id === id) runner.active.act.rejoined?.(); return; }   // the host is in it already
                  // both screens know the vote id: shared sessions use it; a partner coming back takes the running session's id
                  ctx.sharedId = payload?.rejoin && /^[a-z0-9]{1,16}$/.test(String(payload.sid)) ? String(payload.sid) : sa_id;
                  runner.run(id, payload?.anchor, { initiator }) || say('Тэр газар руу хүрч чадсангүй');
              },
              phase: (ph, sa) => {
                  if (ph === PHASE.INCOMING) audio.play('soft');   // the HUD shows the invitation with Accept / Decline
                  if (ph === PHASE.ALIGN) sa.aligned();
              },
              toast: r => say(r === 'declined' ? 'Хамтрагч татгалзлаа' : r === 'timeout' ? 'Хариу ирсэнгүй' : 'Цуцлагдлаа') } });
    function sendSync() { net?.sendSync({ s: st.state, seat: player.seat?.id ?? null, act: runner?.active?.act.id ?? null }); }
    st.on(() => sendSync());
    /** A partner who (re)loaded the page while the host is in a shared activity is invited back into it (their seat is free). */
    function offerRejoin() {
        setTimeout(() => {   // give the fresh page a moment to finish its first frames
            const A = runner.active, sid = A?.phase === 'active' && A.act.rejoin?.();
            if (!remote() || !net?.host || !sid || shared.phase !== PHASE.IDLE) return;
            shared.request(A.act.id, { anchor: A.anchor.id, sid, rejoin: 1 }); say(`${A.act.label}: хамтрагчаа дахин урьж байна`);
        }, 1500);
    }
    /** Connect to the partner. role: 'him'|'her'; room from roomId(slug, code); transport 'peer' (real) or 'local' (two tabs). */
    function connect(o) {
        o = { spawnHint: { x: o0.spawn.x, z: o0.spawn.z }, ...o };
        net?.close();
        net = new NetSession({ ...o, fault: o.fault, onStatus: stt => { session.netStatus = stt; if (stt === 'reconnecting' && wasOnline) say('Холболт тасарлаа — дахин холбогдож байна'); },
            onSync: d => { remoteState = d; if (d.s !== 'HOLDING_HANDS' && st.state === PS.HOLDING_HANDS) toggleHold(true); },
            onShared: d => { if (d.t === 'ch') return void hud.onChat(d); if (d.t === 'x') return void session.onExtra?.(d); if (RESTAURANT_MSG.has(d.t)) return void dine.onRemote(d); if (PORTRAIT_MSG.has(d.t)) return void portrait.onRemote(d); if (CINEMA_MSG.has(d.t)) return void cinema.onRemote(d); if (LETTER_MSG.has(d.t)) return void letter.onRemote(d); if (d.t === 'note') return audio.note([261.6, 293.7, 329.6, 349.2, 392, 440, 493.9, 523.3][d.i], { x: companion.pos.x, y: companion.pos.y + 1, z: companion.pos.z }); shared.onRemote(d); }, onHello: () => { say('Хайрт тань орж ирлээ'); sendSync(); offerRejoin(); } });
        // the guest starts beside the host instead of on the same spawn point (bodies would push each other apart)
        // and the partner's body waits on the host's spot, not on the guest's new one (it was the AI companion's place)
        if (!o.host && Math.hypot(player.pos.x - o.spawnHint?.x, player.pos.z - o.spawnHint?.z) < 0.5) { player.pos.x = ps.x; player.pos.z = ps.z; companion.pos.x = o.spawnHint.x; companion.pos.z = o.spawnHint.z; }
        net.connect(); session.net = net; return net;
    }
    /** Couple photo: frame both, 3-2-1, shutter, polaroid with download. The HUD is DOM, so it is never in the picture. */
    let photoBusy = false;
    async function photo() {
        if (photoBusy || runner.active) return;
        if (!partnerNear && !player.seat) return say('Хамтрагчтайгаа ойрхон зогсож зураг авна');
        if (!st.set(PS.PHOTOGRAPHING)) return say('Одоо боломжгүй');
        photoBusy = true; cam.request(CAM.PHOTO_MODE, { shot: 'two-shot' });
        for (const n of ['3', '2', '1']) { say(n, 0.9); audio.play('soft'); await new Promise(r => setTimeout(r, 900)); }
        renderer.render(scene, camera); audio.play('shutter');
        const url = renderer.domElement.toDataURL('image/jpeg', 0.92);
        const flash = document.createElement('div'); flash.style.cssText = 'position:fixed;inset:0;background:#fff;opacity:.85;z-index:8;transition:opacity .5s'; document.body.appendChild(flash);
        requestAnimationFrame(() => { flash.style.opacity = '0'; setTimeout(() => flash.remove(), 600); });
        const pol = document.createElement('figure'); pol.setAttribute('role', 'dialog');
        pol.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%) rotate(-2deg);background:#fffdf8;padding:12px 12px 44px;box-shadow:0 12px 40px rgba(0,0,0,.5);z-index:9;margin:0;max-width:min(480px,86vw)';
        const img = document.createElement('img'); img.src = url; img.alt = 'Хосын зураг'; img.style.cssText = 'display:block;width:100%';
        const cap = document.createElement('figcaption'); cap.style.cssText = 'font:italic 18px Georgia,serif;color:#5a3d45;text-align:center;margin-top:10px';
        cap.textContent = o.gift ? `${o.gift.him || ''} ♥ ${o.gift.her || ''} · ${new Date().toLocaleDateString('mn-MN')}` : new Date().toLocaleDateString();
        const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px;justify-content:center;margin-top:10px';
        const dl = document.createElement('a'); dl.href = url; dl.download = 'lamour-photo.jpg'; dl.textContent = 'Татах'; dl.style.cssText = 'background:#e85d8f;color:#fff;padding:6px 14px;border-radius:14px;text-decoration:none;font:14px system-ui';
        const close = document.createElement('button'); close.type = 'button'; close.textContent = 'Хаах'; close.style.cssText = 'background:#444;color:#fff;border:0;padding:6px 14px;border-radius:14px;font:14px system-ui';
        row.append(dl, close); pol.append(img, cap, row); document.body.appendChild(pol); close.focus();
        await new Promise(r => { close.onclick = r; const k = e => { if (e.code === 'Escape') { removeEventListener('keydown', k); r(); } }; addEventListener('keydown', k); });
        pol.remove(); cam.recover(!!player.seat); st.recover(!!player.seat); photoBusy = false;
        session.lastPhoto = url;
    }
    function pairShot() {
        if (cam.state === CAM.CINEMATIC_PAIR) { cam.recover(!!player.seat); st.recover(!!player.seat); return; }
        if (!partnerNear && !player.seat) return say('Хамтрагчдаа ойртоно уу');
        if (st.set(PS.IN_COUPLE_ACTION, { action: 'pair_shot' }) && cam.request(CAM.CINEMATIC_PAIR)) say('Тэврэлдлээ 💞');
        else st.recover(!!player.seat);
    }

    /** Closest anchor in front of the player (within its radius of the approach point) that offers an activity. */
    function nearestAnchor() {
        let best = null; const s = Math.sin(player.yaw), c = Math.cos(player.yaw);
        for (const a of anchors) {
            const dx = a.position.x - player.pos.x, dz = a.position.z - player.pos.z, d = Math.hypot(dx, dz);
            if (d > a.radius || Math.abs(a.position.y - player.pos.y) > 2.5) continue;
            if (d > 0.3 && (s * dx + c * dz) / d < 0.2) continue;
            const label = runner.label(a); if (!label) continue;
            if (!best || d < best.dist) best = { anchor: a, label, dist: d };
        }
        return best;
    }
    // footsteps and room ambience
    let stepDist = 0, partnerStep = 0, lastP = { ...companion.pos };
    function sounds(dt) {
        const room = o.roomOf ? o.roomOf(player.pos) : null;
        audio.ambience(room ?? 'out', room === '11' ? 'garden' : room == null || room === '00' || room === '10' ? 'outdoor' : 'hall');
        if (!player.seat) { stepDist += player.speed * dt; const stride = player.speed > 2.4 ? 1.1 : 0.72;
            if (stepDist > stride) { stepDist = 0; audio.step({ x: player.pos.x, y: player.pos.y, z: player.pos.z }, surfaceFor(room), player.speed > 2.4 ? 1.3 : 0.8); } }
        const pm = Math.hypot(companion.pos.x - lastP.x, companion.pos.z - lastP.z); lastP = { ...companion.pos };
        partnerStep += pm; if (partnerStep > 0.7) { partnerStep = 0; audio.step({ x: companion.pos.x, y: companion.pos.y, z: companion.pos.z }, surfaceFor(o.roomOf ? o.roomOf(companion.pos) : null), 0.7); }
        const f = cam.pose.target, p = cam.pose.position, L = Math.hypot(f.x - p.x, f.y - p.y, f.z - p.z) || 1;
        audio.listen(p, { x: (f.x - p.x) / L, y: (f.y - p.y) / L, z: (f.z - p.z) / L });
    }

    // ---------------------------------------------------------------- HUD and the UI framework
    // One place decides what the screen shows: activities with their own interface (ownUI) get the screen to
    // themselves (touch controls and world HUD hidden, pointer released, keys cleared, focus back to the game after);
    // cinematic and inspect cameras hide the HUD. No activity repeats these rules.
    if (!canvas.hasAttribute('tabindex')) canvas.tabIndex = -1;   // focusable from code (focus returns here after an overlay), not in the tab order
    const _v = new o.THREE.Vector3();
    const hud = createHud({ goTo: o.goTo, ctx, wonders: o.wonders, gift: o.gift, media: o.media, touch, map: o.map, roomOf: o.roomOf, setQuality: o.setQuality, storage: o.storage,
        api: { toggleHold: () => toggleHold(), pairShot: () => pairShot(), photo: () => photo(), runner, shared, input, audio, cam },
        project: p => { _v.set(p.x, p.y, p.z).project(camera); return { x: (_v.x + 1) / 2 * innerWidth, y: (1 - _v.y) / 2 * innerHeight, on: _v.z < 1 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05 }; } });
    if (ui.prompt) ui.prompt.style.display = 'none';            // the HUD owns the prompt now
    let uiMode = '';
    function frameUI() {
        const A = runner.active, own = !!(A && A.phase === 'active' && A.act.ownUI), cine = !cam.isFirstPerson;
        const mode = (own ? 'own' : '') + (cine ? '|cine' : '');
        if (mode === uiMode) return;
        const wasOwn = uiMode.startsWith('own'); uiMode = mode;
        document.body.classList.toggle('eng-activity-ui', own); document.body.classList.toggle('eng-cinematic', cine);
        if (own && !wasOwn) { hud.closeSheet(); document.exitPointerLock?.(); input.clear(); }
        if (!own && wasOwn) { input.clear(); canvas.focus?.({ preventScroll: true }); }
    }

    // ---------------------------------------------------------------- loop
    let fps = 0, fpsN = 0, fpsT = 0, simMs = 0;
    const loop = new GameLoop({
        input() {
            if (input.consume('interact')) interact();
            if (input.consume('back')) back();
            if (input.consume('hold')) toggleHold();
            if (input.consume('pair')) pairShot();
            if (input.consume('photo')) photo();
        },
        fixed(h) {
            const t0 = performance.now();
            if (cam.isFirstPerson) player.update(h, input, world); else input.consumeLook();
            if (remote()) {
                // real partner: follow their interpolated snapshots; correct smoothly, never teleport mid-room
                const r = net.track.sample(performance.now());
                if (r) {
                    const k = 1 - Math.exp(-12 * h), far = Math.hypot(r.x - companion.pos.x, r.z - companion.pos.z) > 4;
                    for (const a of ['x', 'y', 'z']) companion.pos[a] = far ? r[a] : companion.pos[a] + (r[a] - companion.pos[a]) * k;
                    companion.yaw = r.h; companion.vel.x = Math.sin(r.h) * r.v; companion.vel.z = Math.cos(r.h) * r.v;
                }
                wasOnline = true;
            } else {
                if (wasOnline) { wasOnline = false; companion.mode = 'follow'; remoteState = null; shared.disconnect(); if (st.state === PS.HOLDING_HANDS) toggleHold(true); say('Хамтрагч гарлаа — автомат хамтрагч үргэлжлүүлнэ'); }
                if (!companion.seated) companion.update(h, player, world);   // a seated AI companion stays on its chair
            }
            shared.tick();
            dine.tick(); portrait.tick(); cinema.tick();
            st.update(h, player.speed, input.run);
            // bodies never pass through each other; the policy decides how close the current activity lets them come
            const min = minBodyDistance(st.state, remote() ? remoteState?.s : st.state === PS.HOLDING_HANDS ? PS.HOLDING_HANDS : companion.mode === 'still' ? PS.SITTING : PS.IDLE);
            // online each side sees the other a little late: if both pushed, each would flee the other's old position and
            // the two would slide off together. So only the one walking resolves; two standing still: the guest steps aside.
            const mine = !remote() || player.speed > 0.05 || !net?.host ? 1 : 0;
            if (!player.seat && mine && separate(player.pos, companion.pos, min, 1, remote() ? 0 : 1, 0.05) > 0) {
                world.depenetrate(player.pos, player.radius, player.height, player.stepHeight);
                if (!remote()) world.depenetrate(companion.pos, companion.radius, companion.height, 0.3);
            }
            const d = Math.hypot(companion.pos.x - player.pos.x, companion.pos.z - player.pos.z);
            partnerNear = d < 1.6;
            // hand-holding never drags: a partner stuck more than 1.4 m away lets go
            if (st.state === PS.HOLDING_HANDS && d > 1.4) { toggleHold(true); say('Гар салсан'); }
            net?.tick({ x: player.pos.x, y: player.pos.y, z: player.pos.z, h: player.yaw, v: player.speed });
            simMs += (performance.now() - t0 - simMs) * 0.05;
        },
        late(dt) {
            cam.yaw = player.yaw; cam.pitch = player.pitch;
            const eye = player.eye();
            // sit_idle puts the thighs 0.45 m above the feet: higher or lower seats lift the body onto the cushion
            const lift = (y, f) => y == null ? 0 : Math.min(0.2, Math.max(-0.1, y - f - 0.45));
            me.g.position.set(player.pos.x, player.pos.y + (player.seat ? lift(player.seat.position.y, player.seat.floorY || 0) : 0), player.pos.z); me.g.rotation.y = player.yaw;
            me.body.scale.y = player.seat ? 0.55 : 1; me.body.position.y = player.seat ? 0.75 : 0.65;
            me.head.position.y = eye.y - player.pos.y + 0.02;
            her.g.position.set(companion.pos.x, companion.pos.y + (!remote() && companion.seated ? lift(companion.seated.y, companion.pos.y) : 0), companion.pos.z); her.g.rotation.y = companion.yaw;
            const herSeated = remote() ? remoteState?.s === 'SITTING' : !!companion.seated;
            her.body.scale.y = herSeated ? 0.55 : 1; her.body.position.y = herSeated ? 0.75 : 0.65; her.head.position.y = herSeated ? 1.2 : 1.5;
            const holding = st.state === PS.HOLDING_HANDS;
            for (const [f, side] of [[me, -1], [her, 1]]) { f.arm.visible = holding; f.arm.position.set(side * 0.3, 0.95, 0.04); f.arm.rotation.z = side * 0.5; }
            const free = [PS.IDLE, PS.WALKING, PS.RUNNING, PS.HOLDING_HANDS].includes(st.state);
            near = player.seat || !free || runner.active ? null : nearestAnchor();
            runner.update(dt);
            const own = runner.active?.phase === 'active' && runner.active.act.prompt ? runner.active.act.prompt() : null;
            const text = toastT > 0 ? toast : own != null ? own : runner.active?.phase === 'active' ? (player.seat ? 'E — босох' : 'E / Esc — буцах')
                : near ? `E — ${near.label}` : partnerNear && st.state !== PS.HOLDING_HANDS ? (touch ? 'Хамтрагч хажууд байна' : 'H — гар хөтлөх · C — тэврэх') : '';
            toastT -= dt;
            const shown = text && !(touch && toastT <= 0 && /^E/.test(text)) && (card.el.hidden || toastT > 0) ? text : '';   // on phones the action button carries E prompts
            frameUI(); hud.update(dt, shown);
            session.prompt = text; tc?.setPrompt(text);
            const hb = { x: companion.pos.x, y: companion.pos.y + 1.5, z: companion.pos.z };
            cam.update(dt, { eye, a: { x: player.pos.x, y: eye.y - 0.05, z: player.pos.z }, b: hb, aspect: camera.aspect, speed: player.speed, seated: !!player.seat });
            cam.apply(camera);
            if (cam.showsSelf) camera.layers.enable(1); else camera.layers.disable(1);
            if (ui.state) ui.state.textContent = `${st.state} · ${cam.state}`;
            sounds(dt);
            o.onFrame?.(dt, session);
        },
        render(dt) {
            renderer.render(scene, camera);
            fpsN++; fpsT += dt; if (fpsT >= 0.5) { fps = fpsN / fpsT; fpsN = 0; fpsT = 0; }
            if (ui.debug && !ui.debug.hidden) {
                const i = renderer.info.render, ws = world.stats;
                ui.debug.textContent = `FPS ${fps.toFixed(0)} · CPU ${loop.frameMs.toFixed(2)} ms (sim ${simMs.toFixed(2)}) · draws ${i.calls} · tris ${i.triangles}\n` +
                    `collision ${ws.queries ? (ws.candidates / ws.queries).toFixed(1) : 0} shapes/query · pos ${player.pos.x.toFixed(2)} ${player.pos.y.toFixed(2)} ${player.pos.z.toFixed(2)} · ${o.roomName ? o.roomName(player.pos) : ''}\n` +
                    `net ${net ? net.status + (net.rtt != null ? ' ' + net.rtt.toFixed(0) + ' ms' : '') + ' · ' : ''}player ${st.state} · camera ${cam.state} · companion ${remote() ? 'REMOTE' : companion.mode}${companion.follower?.path ? ' (route)' : ''} · approach ${player.auto ? 'yes' : 'no'}`;
                ws.queries = ws.candidates = 0;
            }
        },
    });
    const session = { player, st, companion, cam, input, tc, world, nav, loop, anchors, interact, back, toggleHold, pairShot, photo, say, connect, shared, runner, audio, card, dine, portrait, cinema, letter, hud, net: null, netStatus: 'offline',
        get remoteState() { return remoteState; }, get online() { return remote(); },
        /** extras (lanterns, moods, the page's jukebox and voices): {k, ...} to the partner; onExtra receives theirs */
        sendExtra: d => remote() ? net.sendShared({ ...d, t: 'x' }) : false, onExtra: null, onCoupleAction: null,
        get near() { return near; }, get fps() { return fps; }, prompt: '' };
    return session;
}

/** Stand-in capsule figure (clearly FIXTURE) until character GLBs with clips exist. */
export function figure(THREE, scene, body, head) {
    const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 1.3, 16), mat(body)); b.position.y = 0.65; g.add(b);
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), mat(head)); h.position.y = 1.5; g.add(h);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.62, 8), mat(head)); g.add(arm); arm.visible = false;
    scene.add(g); return { g, body: b, head: h, arm };
}

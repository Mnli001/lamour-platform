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
import { InteractionManager, SharedAction, PHASE } from './interaction.js';
import { NetSession } from '../core/net.js';
import { separate, minBodyDistance } from './bodies.js';

/** Anchor types the slice can act on, and how. */
const SIT = new Set(['seat', 'bench', 'dine_seat', 'portrait_model']);
const LOOK = new Set(['frame', 'sculpture', 'letter', 'letter_reader', 'telescope', 'gift', 'portrait_easel']);
export const actionOf = type => SIT.has(type) ? 'sit' : LOOK.has(type) ? 'inspect' : null;
const LABEL = { sit: 'суух', inspect: 'ойроос харах' };

/**
 * Engine manifest anchor (contracts/environment.js: positions [x,y,z], yaw degrees, 0 faces -Z)
 * -> session anchor (player yaw radians, 0 faces +Z).
 */
export function sessionAnchor(a) {
    const act = actionOf(a.type); if (!act) return null;
    const p = a.character?.position ?? a.approach.position, ap = a.approach.position;
    const yawDeg = a.character?.facing ?? a.approach.yaw;
    const facing = (yawDeg * Math.PI) / 180 + Math.PI;
    // `position` is what prompts measure to: the approach point (a seat on a fountain rim is inside the rim's collider)
    return { id: a.id, type: a.type, act, actions: [act], position: { x: ap[0], y: p[1], z: ap[2] }, target: { x: p[0], y: p[1], z: p[2] },
        approach: { x: ap[0], z: ap[2] }, facing, radius: act === 'sit' ? 1.6 : 2.6 };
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
    const im = new InteractionManager();
    const anchors = o.anchors;
    let near = null, partnerNear = false, toast = '', toastT = 0;
    function say(t) { toast = t; toastT = 2.5; }

    // ---------------------------------------------------------------- actions
    function back() {
        if (player.auto) { player.cancelApproach(); return; }
        if (st.state === PS.INSPECTING || cam.state === CAM.CINEMATIC_PAIR) { cam.recover(!!player.seat); st.recover(!!player.seat); return; }
        if (st.state === PS.HOLDING_HANDS) return toggleHold();
        if (player.seat) { player.stand(); cam.recover(false); st.recover(false); companion.mode = 'follow'; }
    }
    function interact() {
        if (player.seat || st.state === PS.INSPECTING) return back();
        if (!near) return partnerNear ? toggleHold() : undefined;
        const a = near.anchor;
        if (st.state === PS.HOLDING_HANDS) toggleHold(true);           // let go before walking up to an object
        if (!st.set(PS.APPROACHING, { anchor: a.id })) return say('Одоо боломжгүй');
        walkRoute(a, () => arrive(a));
    }
    /** Approach along a nav route (around furniture, through doors). An approach point inside furniture
     *  (restaurant chairs) moves to the nearest free cell; sitting then puts the body on the seat. */
    function walkRoute(a, done) {
        let goal = { x: a.approach.x, y: player.pos.y, z: a.approach.z };
        const [gx, gz] = nav.toCell(goal);
        if (nav.probe(gx, gz, player.pos.y) === null) { const f = nav.nearestFree(gx, gz, player.pos.y, 6); if (f) goal = nav.center(f[0], f[1], player.pos.y); }
        const path = nav.findPath({ ...player.pos }, goal) || [goal];
        let i = 1;
        const step = () => {
            if (i >= path.length) return done();
            const w = path[i++], last = i >= path.length;
            player.approach(w.x, w.z, last ? a.facing : null, step, () => st.recover(false));
        };
        step();
    }
    function arrive(a) {
        const t = a.target || a.position;
        if (a.act === 'sit') {
            player.sit({ id: a.id, position: t, facing: a.facing, floorY: player.pos.y });
            st.set(PS.SITTING); cam.yaw = player.yaw; cam.pitch = 0; cam.request(CAM.FIRST_PERSON_SEATED);
            const s = Math.sin(a.facing), c = Math.cos(a.facing);              // partner stands a step in front, to the side
            companion.goTo(t.x + s * 1.1 - c * 0.7, t.z + c * 1.1 + s * 0.7, a.facing + Math.PI);
        } else {
            st.set(PS.INSPECTING, { anchor: a.id });
            cam.request(CAM.OBJECT_INSPECT, { focus: { x: t.x, y: Math.max(t.y, player.pos.y + 1.2), z: t.z }, distance: 1.7 });
        }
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
        on: { run: id => { if (id === 'hold_hands') { shared.finished(); startHold(); } },
              phase: (ph, sa) => { if (ph === PHASE.INCOMING) say(touch ? 'Хамтрагч гараа сунгаж байна — "Гар" дарна уу' : 'Хамтрагч гараа сунгаж байна — H дарж зөвшөөр'); if (ph === PHASE.ALIGN) sa.aligned(); },
              toast: r => say(r === 'declined' ? 'Хамтрагч татгалзлаа' : r === 'timeout' ? 'Хариу ирсэнгүй' : 'Цуцлагдлаа') } });
    function sendSync() { net?.sendSync({ s: st.state, seat: player.seat?.id ?? null }); }
    st.on(() => sendSync());
    /** Connect to the partner. role: 'him'|'her'; room from roomId(slug, code); transport 'peer' (real) or 'local' (two tabs). */
    function connect(o) {
        o = { spawnHint: { x: o0.spawn.x, z: o0.spawn.z }, ...o };
        net?.close();
        net = new NetSession({ ...o, fault: o.fault, onStatus: stt => { session.netStatus = stt; if (stt === 'reconnecting' && wasOnline) say('Холболт тасарлаа — дахин холбогдож байна'); },
            onSync: d => { remoteState = d; if (d.s !== 'HOLDING_HANDS' && st.state === PS.HOLDING_HANDS) toggleHold(true); },
            onShared: d => shared.onRemote(d), onHello: () => { say('Хайрт тань орж ирлээ'); sendSync(); } });
        // the guest starts beside the host instead of on the same spawn point (bodies would push each other apart)
        if (!o.host && Math.hypot(player.pos.x - o.spawnHint?.x, player.pos.z - o.spawnHint?.z) < 0.5) { player.pos.x = ps.x; player.pos.z = ps.z; }
        net.connect(); session.net = net; return net;
    }
    function pairShot() {
        if (cam.state === CAM.CINEMATIC_PAIR) { cam.recover(!!player.seat); st.recover(!!player.seat); return; }
        if (!partnerNear && !player.seat) return say('Хамтрагчдаа ойртоно уу');
        if (st.set(PS.IN_COUPLE_ACTION, { action: 'pair_shot' }) && cam.request(CAM.CINEMATIC_PAIR)) say('Тэврэлт (FIXTURE cinematic)');
        else st.recover(!!player.seat);
    }

    // ---------------------------------------------------------------- loop
    let fps = 0, fpsN = 0, fpsT = 0, simMs = 0;
    const loop = new GameLoop({
        input() {
            if (input.consume('interact')) interact();
            if (input.consume('back')) back();
            if (input.consume('hold')) toggleHold();
            if (input.consume('pair')) pairShot();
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
                companion.update(h, player, world);
            }
            shared.tick();
            st.update(h, player.speed, input.run);
            // bodies never pass through each other; the policy decides how close the current activity lets them come
            const min = minBodyDistance(st.state, remote() ? remoteState?.s : st.state === PS.HOLDING_HANDS ? PS.HOLDING_HANDS : companion.mode === 'still' ? PS.SITTING : PS.IDLE);
            if (!player.seat && separate(player.pos, companion.pos, min, 1, remote() ? 0 : 1) > 0) {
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
            me.g.position.set(player.pos.x, player.pos.y, player.pos.z); me.g.rotation.y = player.yaw;
            me.body.scale.y = player.seat ? 0.55 : 1; me.body.position.y = player.seat ? 0.75 : 0.65;
            me.head.position.y = eye.y - player.pos.y + 0.02;
            her.g.position.set(companion.pos.x, companion.pos.y, companion.pos.z); her.g.rotation.y = companion.yaw;
            const herSeated = remoteState?.s === 'SITTING';
            her.body.scale.y = herSeated ? 0.55 : 1; her.body.position.y = herSeated ? 0.75 : 0.65; her.head.position.y = herSeated ? 1.2 : 1.5;
            const holding = st.state === PS.HOLDING_HANDS;
            for (const [f, side] of [[me, -1], [her, 1]]) { f.arm.visible = holding; f.arm.position.set(side * 0.3, 0.95, 0.04); f.arm.rotation.z = side * 0.5; }
            const free = [PS.IDLE, PS.WALKING, PS.RUNNING, PS.HOLDING_HANDS].includes(st.state);
            near = player.seat || !free ? null : im.nearest(anchors, player.pos, { yaw: player.yaw });
            if (near && Math.abs(near.anchor.position.y - player.pos.y) > 2.5) near = null;   // other floor   // other floor
            const text = toastT > 0 ? toast : player.seat ? 'E — босох' : st.state === PS.INSPECTING ? 'E / Esc — буцах'
                : near ? `E — ${LABEL[near.anchor.act] || near.prompt}` : partnerNear && st.state !== PS.HOLDING_HANDS ? (touch ? 'Хамтрагч хажууд байна' : 'H — гар хөтлөх · C — тэврэх') : '';
            toastT -= dt; ui.prompt.style.display = text && !(touch && toastT <= 0 && /^E/.test(text)) ? 'block' : 'none'; ui.prompt.textContent = text;   // on phones the action button carries E prompts
            session.prompt = text; tc?.setPrompt(text);
            const hb = { x: companion.pos.x, y: companion.pos.y + 1.5, z: companion.pos.z };
            cam.update(dt, { eye, a: { x: player.pos.x, y: eye.y - 0.05, z: player.pos.z }, b: hb, aspect: camera.aspect, speed: player.speed, seated: !!player.seat });
            cam.apply(camera);
            if (cam.isFirstPerson) camera.layers.disable(1); else camera.layers.enable(1);
            if (ui.state) ui.state.textContent = `${st.state} · ${cam.state}`;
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
    const session = { player, st, companion, cam, input, tc, world, nav, loop, anchors, interact, back, toggleHold, pairShot, say, connect, shared, net: null, netStatus: 'offline',
        get remoteState() { return remoteState; }, get online() { return remote(); },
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

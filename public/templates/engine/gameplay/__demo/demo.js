// FIXTURE vertical slice: two connected procedural rooms, a chair, a memory frame and a stand-in partner.
// Not real art. Exercises: game loop, first-person body, approach, hand-holding, sit/stand, pair cinematic,
// memory inspect, back/escape recovery, solo companion.
import { CameraController, CAM, hideFromLocalCamera } from '../../core/camera.js';
import { CollisionWorld, trianglesFromArrays } from '../../core/collision.js';
import { Input } from '../../core/input.js';
import { GameLoop } from '../../core/loop.js';
import { Player } from '../player.js';
import { PlayerState, PS } from '../state.js';
import { Companion } from '../companion.js';
import { InteractionManager } from '../interaction.js';

const THREE = window.THREE;
const $ = id => document.getElementById(id);
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
const scene = new THREE.Scene();
scene.background = new THREE.Color('#1d1418');
scene.add(new THREE.HemisphereLight('#ffe9f0', '#3a2a30', 1.2));
const sun = new THREE.DirectionalLight('#fff4e0', 1.6); sun.position.set(3, 6, 2); scene.add(sun);
const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 200);

// ----- fixture rooms: every box is drawn and collides -----
const world = new CollisionWorld();
const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
function box(min, max, color) {
    world.addBox(min, max);
    const m = new THREE.Mesh(new THREE.BoxGeometry(max.x - min.x, max.y - min.y, max.z - min.z), mat(color));
    m.position.set((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
    scene.add(m); return m;
}
// room A (rotunda stand-in) z -6..6, room B (gallery) z -14..-6, joined by a 1.6 m doorway at x -0.8..0.8
box({ x: -6, y: -0.2, z: -14 }, { x: 6, y: 0, z: 6 }, '#5a4048');
box({ x: -6, y: 0, z: 6 }, { x: 6, y: 3, z: 6.2 }, '#8a6a74');
box({ x: -6, y: 0, z: -6.2 }, { x: -0.8, y: 3, z: -6 }, '#8a6a74');
box({ x: 0.8, y: 0, z: -6.2 }, { x: 6, y: 3, z: -6 }, '#8a6a74');
box({ x: -0.8, y: 2.3, z: -6.2 }, { x: 0.8, y: 3, z: -6 }, '#8a6a74');     // lintel
box({ x: -6, y: 0, z: -14.2 }, { x: 6, y: 3, z: -14 }, '#6f5560');
box({ x: -6.2, y: 0, z: -14 }, { x: -6, y: 3, z: 6 }, '#7a5c66');
box({ x: 6, y: 0, z: -14 }, { x: 6.2, y: 3, z: 6 }, '#7a5c66');
box({ x: -1.5, y: 0, z: 1.5 }, { x: -0.9, y: 3, z: 2.1 }, '#c9a27a');      // pillar
box({ x: 2, y: 0, z: -2 }, { x: 3.5, y: 0.2, z: 0 }, '#b0808f');            // a low step
const rampPos = [-4, 0, -5, -4, 0, -3, -2, 0.8, -3, -2, 0.8, -5], rampIdx = [0, 1, 2, 0, 2, 3];
world.addTriangles(trianglesFromArrays(rampPos, rampIdx));
{
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(rampPos, 3)); g.setIndex(rampIdx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat('#9b7d6a')); m.material.side = THREE.DoubleSide; scene.add(m);
    box({ x: -2, y: 0, z: -5 }, { x: -1, y: 0.8, z: -3 }, '#9b7d6a');
}
// chair in room A, facing +z. Collider is the back only so you can step up to the seat.
const chair = new THREE.Group(); chair.position.set(3, 0, 3); scene.add(chair);
const seatM = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.5), mat('#6b2d3e')); seatM.position.y = 0.45; chair.add(seatM);
const backM = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.06), mat('#6b2d3e')); backM.position.set(0, 0.72, -0.24); chair.add(backM);
world.addBox({ x: 2.75, y: 0, z: 2.7 }, { x: 3.25, y: 1, z: 2.8 });
// memory frame on room B's far wall (z = -14), photo is a generated gradient
const tex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 192; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 256, 192); g.addColorStop(0, '#f6c6d4'); g.addColorStop(1, '#7c4a8a'); x.fillStyle = g; x.fillRect(0, 0, 256, 192);
    x.fillStyle = '#fff'; x.font = '20px serif'; x.fillText('FIXTURE memory #1', 40, 100); return new THREE.CanvasTexture(c); })();
const frame = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.2), new THREE.MeshBasicMaterial({ map: tex }));
frame.position.set(0, 1.6, -13.95); scene.add(frame);
const anchors = [
    { id: 'fixture-chair', type: 'seat', position: { x: 3, y: 0.45, z: 3 }, facing: 0, approach: { x: 3, z: 3.45 }, radius: 1.6 },
    { id: 'fixture-memory', type: 'exhibit', position: { x: 0, y: 1.6, z: -13.95 }, facing: Math.PI, approach: { x: 0, z: -12.6 }, radius: 2.4 },
];

// ----- characters (stand-in capsules, clearly FIXTURE) -----
function figure(body, head) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 1.3, 16), mat(body)); b.position.y = 0.65; g.add(b);
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), mat(head)); h.position.y = 1.5; g.add(h);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.62, 8), mat(head)); g.add(arm);   // reaching arm, shown while holding hands
    arm.visible = false; scene.add(g); return { g, body: b, head: h, arm };
}
const her = figure('#d9b3c4', '#f1c9a8');
const companion = new Companion({ height: 1.6 }); companion.pos.x = 1.2; companion.pos.z = 1; companion.yaw = Math.PI;
const me = figure('#2b2f45', '#e8bfa0');
hideFromLocalCamera([me.head], camera);                 // own head hidden from our camera, body and arm stay visible

const input = new Input(); input.attach(canvas);
const player = new Player({ avatar: { height: 1.75 } }); player.pos.z = 4.5; player.yaw = Math.PI;
const st = new PlayerState();
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const cam = new CameraController({ fov: 70, headBob: false, reducedMotion: reduced, raycast: (o, d, m) => world.raycast(o, d, m) });
cam.yaw = player.yaw;
const im = new InteractionManager();
let near = null, partnerNear = false, toast = '', toastT = 0;
const say = t => { toast = t; toastT = 2.5; };

// ----- actions -----
function back() {
    if (player.auto) { player.cancelApproach(); return; }
    if (st.state === PS.INSPECTING || cam.state === CAM.CINEMATIC_PAIR) { cam.recover(!!player.seat); st.recover(!!player.seat); return; }
    if (st.state === PS.HOLDING_HANDS) return toggleHold();
    if (player.seat) { player.stand(); cam.recover(false); st.recover(false); companion.mode = 'follow'; }
}
function interact() {
    if (player.seat || st.state === PS.INSPECTING) return back();
    if (!near) return;
    const a = near.anchor;
    if (st.state === PS.HOLDING_HANDS) toggleHold(true);      // let go before walking up to an object
    if (!st.set(PS.APPROACHING, { anchor: a.id })) return say('Одоо боломжгүй');
    player.approach(a.approach.x, a.approach.z, a.facing, () => arrive(a), () => st.recover(false));
}
function arrive(a) {
    if (a.type === 'seat') {
        player.sit({ position: a.position, facing: a.facing, floorY: 0 });
        st.set(PS.SITTING); cam.yaw = player.yaw; cam.pitch = 0; cam.request(CAM.FIRST_PERSON_SEATED);
        companion.goTo(a.position.x + 0.9, a.position.z + 1.1, Math.PI + 0.6);        // she stands near, facing you
    } else {
        st.set(PS.INSPECTING, { anchor: a.id });
        cam.request(CAM.OBJECT_INSPECT, { focus: a.position, distance: 1.7 });   // whole 1.6 m frame on screen
    }
}
function toggleHold(silent) {
    if (st.state === PS.HOLDING_HANDS) { st.set(PS.IDLE); companion.mode = 'follow'; if (!silent) say('Гараа сулласан'); return; }
    if (!partnerNear) return say('Хамтрагчдаа ойртоно уу');
    if (!st.set(PS.HOLDING_HANDS)) return say('Одоо боломжгүй');
    companion.mode = 'hold'; companion.side = -1; say('Гар хөтлөлцөв');
}
function pairShot() {
    if (cam.state === CAM.CINEMATIC_PAIR) { cam.recover(!!player.seat); st.recover(!!player.seat); return; }
    if (!partnerNear && !player.seat) return say('Хамтрагчдаа ойртоно уу');
    if (st.set(PS.IN_COUPLE_ACTION, { action: 'pair_shot' }) && cam.request(CAM.CINEMATIC_PAIR)) say('Тэврэлт (FIXTURE cinematic)');
    else st.recover(!!player.seat);
}
$('b-sit').onclick = () => { interact(); canvas.focus(); };
$('b-hold').onclick = () => toggleHold();
$('b-pair').onclick = pairShot;
$('b-back').onclick = back;
addEventListener('keydown', e => { if (e.code === 'KeyC') pairShot(); if (e.code === 'F3') { e.preventDefault(); dbg.hidden = !dbg.hidden; } });
const dbg = $('debug');

function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// ----- loop -----
let fps = 0, fpsN = 0, fpsT = 0;
const loop = new GameLoop({
    input() {
        if (input.consume('interact')) interact();
        if (input.consume('back')) back();
        if (input.consume('hold')) toggleHold();
    },
    fixed(h) {
        if (cam.isFirstPerson) player.update(h, input, world); else input.consumeLook();
        companion.update(h, player, world);
        st.update(h, player.speed, input.run);
        partnerNear = Math.hypot(companion.pos.x - player.pos.x, companion.pos.z - player.pos.z) < 1.6;
        // hand-holding never drags: if the partner gets stuck more than 1.4 m away, the hands let go
        if (st.state === PS.HOLDING_HANDS && Math.hypot(companion.pos.x - player.pos.x, companion.pos.z - player.pos.z) > 1.4) { toggleHold(true); say('Гар салсан'); }
    },
    late(dt) {
        cam.yaw = player.yaw; cam.pitch = player.pitch;
        const eye = player.eye();
        me.g.position.set(player.pos.x, player.pos.y, player.pos.z); me.g.rotation.y = player.yaw;
        me.body.scale.y = player.seat ? 0.55 : 1; me.body.position.y = player.seat ? 0.75 : 0.65;
        me.head.position.y = eye.y - player.pos.y + 0.02;
        her.g.position.set(companion.pos.x, companion.pos.y, companion.pos.z); her.g.rotation.y = companion.yaw;
        const holding = st.state === PS.HOLDING_HANDS;
        for (const [f, side] of [[me, -1], [her, 1]]) {           // near arms angled toward the shared hand contact
            f.arm.visible = holding; f.arm.position.set(side * 0.3, 0.95, 0.04); f.arm.rotation.z = side * 0.5;
        }
        near = player.seat || st.state !== PS.IDLE && st.state !== PS.WALKING && st.state !== PS.RUNNING && st.state !== PS.HOLDING_HANDS
            ? null : im.nearest(anchors, player.pos, { yaw: player.yaw });
        const pr = $('prompt');
        const text = toastT > 0 ? toast : player.seat ? 'E — босох' : st.state === PS.INSPECTING ? 'E / Esc — буцах' : near ? `E — ${near.prompt}` : partnerNear && st.state !== PS.HOLDING_HANDS ? 'H — гар хөтлөх · C — тэврэх' : '';
        toastT -= dt; pr.style.display = text ? 'block' : 'none'; pr.textContent = text;
        const hb = { x: companion.pos.x, y: 1.5, z: companion.pos.z };
        cam.update(dt, { eye, a: { x: player.pos.x, y: eye.y - 0.05, z: player.pos.z }, b: hb, aspect: camera.aspect, speed: player.speed, seated: !!player.seat });
        cam.apply(camera);
        if (cam.isFirstPerson) camera.layers.disable(1); else camera.layers.enable(1);
        $('state').textContent = `${st.state} · ${cam.state}`;
    },
    render(dt) {
        renderer.render(scene, camera);
        fpsN++; fpsT += dt; if (fpsT >= 0.5) { fps = fpsN / fpsT; fpsN = 0; fpsT = 0; }
        if (!dbg.hidden) {
            const i = renderer.info.render;
            dbg.textContent = `FPS ${fps.toFixed(0)} · CPU ${loop.frameMs.toFixed(2)} ms · draws ${i.calls} · tris ${i.triangles}\n` +
                `pos ${player.pos.x.toFixed(2)} ${player.pos.y.toFixed(2)} ${player.pos.z.toFixed(2)} · room ${player.pos.z < -6 ? 'B gallery' : 'A rotunda'}\n` +
                `player ${st.state} · camera ${cam.state} · companion ${companion.mode} · approach ${player.auto ? 'yes' : 'no'}`;
        }
    },
});
loop.run(window);

// for automated checks
window.__demo = { player, cam, input, world, st, companion, loop, interact, back, toggleHold, pairShot, anchors, get near() { return near; } };

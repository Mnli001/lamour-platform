// FIXTURE demo: a procedural box room, a chair, and a stand-in partner. Not real art.
import { CameraController, CAM, hideFromLocalCamera } from '../../core/camera.js';
import { CollisionWorld, trianglesFromArrays } from '../../core/collision.js';
import { Input } from '../../core/input.js';
import { Player } from '../player.js';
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

// ----- fixture room: every box is drawn and collides -----
const world = new CollisionWorld();
const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
function box(min, max, color) {
    world.addBox(min, max);
    const m = new THREE.Mesh(new THREE.BoxGeometry(max.x - min.x, max.y - min.y, max.z - min.z), mat(color));
    m.position.set((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
    scene.add(m); return m;
}
box({ x: -6, y: -0.2, z: -6 }, { x: 6, y: 0, z: 6 }, '#5a4048');
box({ x: -6, y: 0, z: -6.2 }, { x: 6, y: 3, z: -6 }, '#8a6a74');
box({ x: -6, y: 0, z: 6 }, { x: 6, y: 3, z: 6.2 }, '#8a6a74');
box({ x: -6.2, y: 0, z: -6 }, { x: -6, y: 3, z: 6 }, '#7a5c66');
box({ x: 6, y: 0, z: -6 }, { x: 6.2, y: 3, z: 6 }, '#7a5c66');
box({ x: -1.5, y: 0, z: 1.5 }, { x: -0.9, y: 3, z: 2.1 }, '#c9a27a');   // pillar
box({ x: 2, y: 0, z: -2 }, { x: 3.5, y: 0.2, z: 0 }, '#b0808f');         // a low step
// a ramp as a triangle mesh, like a manifest collision mesh
const rampPos = [-4, 0, -5, -4, 0, -3, -2, 0.8, -3, -2, 0.8, -5], rampIdx = [0, 1, 2, 0, 2, 3];
world.addTriangles(trianglesFromArrays(rampPos, rampIdx));
{
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(rampPos, 3)); g.setIndex(rampIdx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat('#9b7d6a')); m.material.side = THREE.DoubleSide; scene.add(m);
    box({ x: -2, y: 0, z: -5 }, { x: -1, y: 0.8, z: -3 }, '#9b7d6a'); // landing at the top
}
// chair: seat + back. Its collider is the back only so you can walk up to the seat.
const chair = new THREE.Group(); chair.position.set(0, 0, -3); scene.add(chair);
const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.5), mat('#6b2d3e')); seat.position.y = 0.45; chair.add(seat);
const back = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.06), mat('#6b2d3e')); back.position.set(0, 0.72, -0.24); chair.add(back);
world.addBox({ x: -0.25, y: 0, z: -3.3 }, { x: 0.25, y: 1, z: -3.2 });
const anchors = [{ id: 'fixture-chair', type: 'seat', position: { x: 0, y: 0.45, z: -3 }, facing: 0, radius: 1.2 }];

// stand-in partner
const partner = new THREE.Group(); partner.position.set(1.2, 0, 1); scene.add(partner);
const pb = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 1.3, 16), mat('#d9b3c4')); pb.position.y = 0.65; partner.add(pb);
const ph = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), mat('#f1c9a8')); ph.position.y = 1.5; partner.add(ph);

// ----- local player -----
const input = new Input(); input.attach(canvas);
const player = new Player({ avatar: { height: 1.75 } }); player.pos.z = 3; player.yaw = Math.PI;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const cam = new CameraController({ fov: 70, headBob: false, reducedMotion: reduced, raycast: (o, d, m) => world.raycast(o, d, m) });
cam.yaw = player.yaw;
// the player's own head: visible to other cameras, hidden from ours
const myHead = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), mat('#e8bfa0')); scene.add(myHead);
const myBody = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 1.35, 16), mat('#2b2f45')); scene.add(myBody);
hideFromLocalCamera([myHead], camera);

const im = new InteractionManager();
let near = null;
function interact() {
    if (player.seat) { player.stand(); cam.recover(false); return; }
    if (near && near.action === 'sit') {
        const a = near.anchor;
        player.sit({ position: a.position, facing: a.facing, floorY: 0 });
        cam.yaw = player.yaw; cam.pitch = 0;
        cam.request(CAM.FIRST_PERSON_SEATED);
    }
}
function pairShot() {
    if (cam.state === CAM.CINEMATIC_PAIR) cam.recover(!!player.seat);
    else cam.request(CAM.CINEMATIC_PAIR);
}
$('b-sit').onclick = () => { interact(); canvas.focus(); };
$('b-pair').onclick = pairShot;
addEventListener('keydown', e => { if (e.code === 'KeyC') pairShot(); });

function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

let last = performance.now();
function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (input.consume('interact')) interact();
    if (cam.isFirstPerson) player.update(dt, input, world); else input.consumeLook();
    cam.yaw = player.yaw; cam.pitch = player.pitch;
    const eye = player.eye();
    myHead.position.set(eye.x, eye.y + 0.02, eye.z);
    myBody.position.set(player.pos.x, player.pos.y + (player.seat ? 0.75 : 0.68), player.pos.z);
    myBody.scale.y = player.seat ? 0.55 : 1;
    near = player.seat ? null : im.nearest(anchors, player.pos, { yaw: player.yaw });
    const pr = $('prompt');
    pr.style.display = near || player.seat ? 'block' : 'none';
    pr.textContent = player.seat ? 'E — stand up' : near ? `E — ${near.prompt}` : '';
    const ph = { x: partner.position.x, y: 1.5, z: partner.position.z };
    cam.update(dt, { eye, a: { x: eye.x, y: eye.y - 0.05, z: eye.z }, b: ph, aspect: camera.aspect, speed: player.speed, seated: !!player.seat });
    cam.apply(camera);
    if (cam.isFirstPerson) camera.layers.disable(1); else camera.layers.enable(1); // own head shows in third-person shots
    $('state').textContent = cam.state;
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// for automated checks
window.__demo = { player, cam, input, world, interact, pairShot, get near() { return near; } };

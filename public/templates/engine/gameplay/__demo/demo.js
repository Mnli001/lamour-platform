// FIXTURE vertical slice: two connected procedural rooms, a chair, a memory frame and a stand-in partner.
// Not real art. Exercises: game loop, first-person body, approach, hand-holding, sit/stand, pair cinematic,
// memory inspect, back/escape recovery, solo companion.
import { CollisionWorld, trianglesFromArrays } from '../../core/collision.js';
import { roomId } from '../../core/net.js';
import { createSession, figure } from '../session.js';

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
    { id: 'fixture-chair', type: 'seat', position: { x: 3, y: 0.45, z: 3.45 }, target: { x: 3, y: 0.45, z: 3 }, facing: 0, approach: { x: 3, z: 3.45 }, radius: 1.6 },
    { id: 'PIANO_fixture', type: 'seat', position: { x: -3, y: 0.45, z: -9.5 }, target: { x: -3, y: 0.45, z: -10 }, facing: Math.PI, approach: { x: -3, z: -9.5 }, radius: 1.6 },
    { id: 'fixture-telescope', type: 'telescope', position: { x: 3, y: 1.2, z: -9.5 }, target: { x: 3, y: 1.2, z: -10 }, facing: Math.PI, approach: { x: 3, z: -9.5 }, radius: 1.6 },
    { id: 'fixture-memory', type: 'frame', slot: 0, position: { x: 0, y: 1.6, z: -12.6 }, target: { x: 0, y: 1.6, z: -13.95 }, facing: Math.PI, approach: { x: 0, z: -12.6 }, radius: 2.4 },
];
const gift = { him: 'Бат', her: 'Сараа', start: '2024-12-01', letter: 'FIXTURE захидал', frames: [{ title: 'FIXTURE memory #1', date: '2024.12.01', desc: 'Тестийн дурсамж: анх уулзсан өдөр.' }], sculpt: [] };

const s = createSession({ THREE, renderer, scene, camera, canvas, world, anchors, gift,
    spawn: { x: 0, y: 0, z: 4.5, yaw: Math.PI }, partnerSpawn: { x: 1.2, z: 1 },
    figures: { me: figure(THREE, scene, '#2b2f45', '#e8bfa0'), her: figure(THREE, scene, '#d9b3c4', '#f1c9a8') },
    ui: { state: $('state'), prompt: $('prompt'), debug: $('debug') }, roomName: p => (p.z < -6 ? 'room B gallery' : 'room A rotunda') });
$('b-sit').onclick = () => { s.interact(); canvas.focus(); };
$('b-hold').onclick = () => s.toggleHold();
$('b-pair').onclick = s.pairShot;
$('b-back').onclick = s.back;
addEventListener('keydown', e => { if (e.code === 'F3') { e.preventDefault(); $('debug').hidden = !$('debug').hidden; } });
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
s.loop.run(window);
// multiplayer: ?net=peer|local&room=<8 digits>&role=him|her&host=1  (local = two tabs on this machine)
{
    const u = new URLSearchParams(location.search);
    if (u.get('net')) s.connect({ transport: u.get('net') === 'local' ? 'local' : 'peer', role: u.get('role') === 'her' ? 'her' : 'him',
        host: u.has('host'), fault: u.get('netfault') ? (([l, j, p]) => ({ latency: +l || 0, jitter: +j || 0, loss: +p || 0 }))(u.get('netfault').split(',')) : null,
        room: roomId(u.get('slug') || 'engine-demo', (u.get('room') || '').replace(/\D/g, '').slice(0, 8) || '00000000') });
}
window.__demo = s;   // for automated checks

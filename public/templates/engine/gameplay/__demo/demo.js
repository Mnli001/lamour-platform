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
// FIXTURE dinner table in room A: two chairs facing each other across x (Le Cœur, restaurant activity)
{
    const T = { x: -4, z: 3.5 }, top = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 0.9), mat('#f4ede2')); top.position.set(T.x, 0.74, T.z); scene.add(top);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.72, 12), mat('#5a3a2a')); leg.position.set(T.x, 0.36, T.z); scene.add(leg);
    world.addBox({ x: T.x - 0.45, y: 0, z: T.z - 0.45 }, { x: T.x + 0.45, y: 0.76, z: T.z + 0.45 });
    for (const s of [-1, 1]) {
        const c = new THREE.Group(); c.position.set(T.x + s * 0.95, 0, T.z); c.rotation.y = s < 0 ? Math.PI / 2 : -Math.PI / 2; scene.add(c);
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.46), mat('#6b2d3e')); seat.position.y = 0.45; c.add(seat);
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.5, 0.06), mat('#6b2d3e')); back.position.set(0, 0.72, -0.22); c.add(back);
        world.addBox({ x: T.x + s * 1.17 - 0.03, y: 0, z: T.z - 0.23 }, { x: T.x + s * 1.17 + 0.03, y: 1, z: T.z + 0.23 });
    }
}
// FIXTURE portrait stations in room A: two stools facing each other across z (the easels come from the activity)
for (const z of [-4.3, -1.7]) {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.46, 16), mat('#7a5236')); st.position.set(4.6, 0.23, z); scene.add(st);
}
// FIXTURE private cinema in room A: two seats side by side facing the -z wall; the screen comes from the activity
for (const x of [-4.4, -3.6]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.45, 0.6), mat('#5a1a2a')); st.position.set(x, 0.225, -1.5); scene.add(st); }
// FIXTURE love letter in room B: a lectern by the far wall, the reader spot beside it
{ const lec = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.0, 0.4), mat('#6b4a2a')); lec.position.set(4.5, 0.5, -12.9); scene.add(lec); world.addBox({ x: 4.25, y: 0, z: -13.1 }, { x: 4.75, y: 1.0, z: -12.7 }); }
const anchors = [
    { id: 'LOVE_LETTER_fixture', type: 'letter', position: { x: 4.5, y: 1.0, z: -12.0 }, target: { x: 4.5, y: 1.0, z: -12.9 }, facing: Math.PI, approach: { x: 4.5, z: -12.0 }, radius: 2.6 },
    { id: 'LOVE_LETTER_fixture_Reader', type: 'letter_reader', position: { x: 3.4, y: 0, z: -12.1 }, target: { x: 3.4, y: 0, z: -12.6 }, facing: Math.PI, approach: { x: 3.4, z: -12.1 }, radius: 2.6 },
    { id: 'SEAT_Cinema_fixture_1', type: 'seat', position: { x: -5.1, y: 0.45, z: -1.5 }, target: { x: -4.4, y: 0.45, z: -1.5 }, facing: Math.PI, approach: { x: -5.1, z: -1.5 }, radius: 1.6 },
    { id: 'SEAT_Cinema_fixture_2', type: 'seat', position: { x: -2.9, y: 0.45, z: -1.5 }, target: { x: -3.6, y: 0.45, z: -1.5 }, facing: Math.PI, approach: { x: -2.9, z: -1.5 }, radius: 1.6 },
    { id: 'PORTRAIT_fixture_1', type: 'portrait_model', position: { x: 5.35, y: 0.46, z: -4.3 }, target: { x: 4.6, y: 0.46, z: -4.3 }, facing: 0, approach: { x: 5.35, z: -4.3 }, radius: 1.6 },
    { id: 'PORTRAIT_fixture_2', type: 'portrait_model', position: { x: 5.35, y: 0.46, z: -1.7 }, target: { x: 4.6, y: 0.46, z: -1.7 }, facing: Math.PI, approach: { x: 5.35, z: -1.7 }, radius: 1.6 },
    { id: 'TABLE_fixture_SEAT_1', type: 'dine_seat', position: { x: -4.95, y: 0.45, z: 4.25 }, target: { x: -4.95, y: 0.45, z: 3.5 }, facing: Math.PI / 2, approach: { x: -4.95, z: 4.25 }, radius: 1.6 },
    { id: 'TABLE_fixture_SEAT_2', type: 'dine_seat', position: { x: -3.05, y: 0.45, z: 4.25 }, target: { x: -3.05, y: 0.45, z: 3.5 }, facing: -Math.PI / 2, approach: { x: -3.05, z: 4.25 }, radius: 1.6 },
    { id: 'fixture-chair', type: 'seat', position: { x: 3, y: 0.45, z: 3.45 }, target: { x: 3, y: 0.45, z: 3 }, facing: 0, approach: { x: 3, z: 3.45 }, radius: 1.6 },
    { id: 'PIANO_fixture', type: 'seat', position: { x: -3, y: 0.45, z: -9.5 }, target: { x: -3, y: 0.45, z: -10 }, facing: Math.PI, approach: { x: -3, z: -9.5 }, radius: 1.6 },
    { id: 'fixture-telescope', type: 'telescope', position: { x: 3, y: 1.2, z: -9.5 }, target: { x: 3, y: 1.2, z: -10 }, facing: Math.PI, approach: { x: 3, z: -9.5 }, radius: 1.6 },
    { id: 'fixture-memory', type: 'frame', slot: 0, position: { x: 0, y: 1.6, z: -12.6 }, target: { x: 0, y: 1.6, z: -13.95 }, facing: Math.PI, approach: { x: 0, z: -12.6 }, radius: 2.4 },
];
// ?letter=long | none: a long Mongolian letter (paragraphs, line breaks, ~7 000 characters) or no letter at all
const LONG_LETTER = Array.from({ length: 14 }, (_, k) => `${k + 1}. Хайрт минь, бид хоёрын анх уулзсан тэр өдрийг би одоо ч тод санаж байна. Чиний инээмсэглэл, нүдний гэрэл, \"сайн уу\" гэж хэлсэн хоолой чинь зүрхэнд минь үүрд үлджээ.
Өдөр бүр чамтай хамт байхдаа би илүү сайн хүн болохыг хичээдэг. Ёстой азтай хүн шүү, Өлзийт өглөө, Үүрийн гэгээ — Ө, Ү, Ё үсгүүд ч бүгд энд байна.
Чамд хайртай, үргэлж хайртай.`).join('\n\n');
const letterMode = new URLSearchParams(location.search).get('letter');
const gift = { him: 'Бат', her: 'Сараа', start: '2024-12-01', letter: letterMode === 'none' ? '' : letterMode === 'long' ? LONG_LETTER : 'Хайрт Сараа минь,\n\nБидний анхны жил ингэж өнгөрлөө. Чамтай хамт өнгөрүүлсэн өдөр бүр миний хамгийн дуртай дурсамж.\n\nЧамд үргэлж хайртай,\nБат', frames: [{ title: 'FIXTURE memory #1', date: '2024.12.01', desc: 'Тестийн дурсамж: анх уулзсан өдөр.' }, { title: 'FIXTURE video: анхны аялал' }, { title: 'FIXTURE video: шинэ жил' }], sculpt: [] };
// FIXTURE media: two generated test-pattern videos (ffmpeg testsrc2 / smptebars), never customer media. ?novideo=1 leaves them out.
const mq = new URLSearchParams(location.search);   // ?badvideo=1: the first film is a missing file (error path)
const fixtureMedia = mq.has('novideo') ? () => null
    : i => (i === 1 ? { type: 'video', url: mq.has('badvideo') ? 'fixtures/media/missing.webm' : 'fixtures/media/fixture-memory-a.webm' } : i === 2 ? { type: 'video', url: 'fixtures/media/fixture-memory-b.webm' } : null);

// ?timescale=N runs the restaurant clock N times faster (automated checks only; the palace never sets it)
const timescale = Math.min(20, Math.max(1, +new URLSearchParams(location.search).get('timescale') || 1)), t0 = performance.now();
const s = createSession({ THREE, renderer, scene, camera, canvas, world, anchors, gift, roomOf: p => (p.z < -6 ? 'B' : 'A'),
    map: { rooms: [{ id: 'A', name: 'room A', min: [-6, -6], max: [6, 6] }, { id: 'B', name: 'room B', min: [-6, -14], max: [6, -6] }] }, media: fixtureMedia, cinemaScreen: { x: -4.0, y: 1.75, z: -5.9, yaw: 0, width: 2.8, height: 1.575 }, restaurantNow: () => t0 + (performance.now() - t0) * timescale,
    spawn: { x: 0, y: 0, z: 4.5, yaw: Math.PI }, partnerSpawn: { x: 1.2, z: 1 },
    figures: { me: figure(THREE, scene, '#2b2f45', '#e8bfa0'), her: figure(THREE, scene, '#d9b3c4', '#f1c9a8') },
    ui: { state: $('state'), prompt: $('prompt'), debug: $('debug') }, roomName: p => (p.z < -6 ? 'room B gallery' : 'room A rotunda') });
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

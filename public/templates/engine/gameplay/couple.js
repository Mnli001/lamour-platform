// The couple, built in the browser: two stylised figures from smooth primitives (no downloaded models), posed and animated
// in code (walk, run, idle, sit, hold hands, waltz). One shared material per colour, ~3k triangles each, and a soft blob
// shadow instead of a shadow map, so a phone pays almost nothing for them. Colours follow the gift's look (3d.html palettes).
import { hideFromLocalCamera } from '../core/camera.js';
import { PS } from './state.js';

const SKIN = ['#f4d6c2', '#ebbf9f', '#d9a27c', '#b47a55', '#8a5638'];
const HAIR = ['#17110f', '#3a2418', '#6b4326', '#a8784a', '#d9b57e'];
const DRESS = ['#7d1530', '#b0102e', '#e8a3b4', '#e9cfa4', '#f4eee4', '#0f5c46', '#1c2a4f', '#5b2a6e'];
const SUIT = ['#161a26', '#0b0b0e', '#2d2f35', '#1d2950', '#4a1020', '#efe8dc'];
const pick = (list, i) => list[Math.min(list.length - 1, Math.max(0, i | 0))];

function blobShadow(THREE) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
    g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.015; m.renderOrder = 1; return m;
}

/** One figure. Joints are groups so the animation only sets rotations; every mesh hangs below its joint. */
function build(THREE, { her, skin, hair, cloth, accent }) {
    const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 });
    const mSkin = mat(skin), mHair = new THREE.MeshStandardMaterial({ color: hair, roughness: 0.5 }), mCloth = mat(cloth), mAcc = mat(accent), mShoe = new THREE.MeshStandardMaterial({ color: her ? accent : '#0c0c0f', roughness: 0.35 });
    const cap = (r, len, m) => { const o = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 12), m); o.position.y = -len / 2 - r * 0.6; return o; };
    const joint = (parent, x, y, z) => { const j = new THREE.Group(); j.position.set(x, y, z); parent.add(j); return j; };
    const s = her ? 0.94 : 1;   // her: a little shorter
    const root = new THREE.Group(), hips = joint(root, 0, 0.93 * s, 0), meshes = [];
    const add = (j, o) => { j.add(o); meshes.push(o); return o; };
    // torso: a lathe from waist to shoulders (a cinched waist for her, a straight jacket for him)
    const prof = (her ? [[0.13, 0], [0.12, 0.12], [0.11, 0.2], [0.14, 0.33], [0.15, 0.4], [0.11, 0.47], [0.05, 0.5]]
                      : [[0.15, 0], [0.15, 0.15], [0.16, 0.3], [0.19, 0.42], [0.18, 0.5], [0.08, 0.55]]).map(([r, y]) => new THREE.Vector2(r, y * s));
    const chest = joint(hips, 0, 0.02, 0);
    add(chest, new THREE.Mesh(new THREE.LatheGeometry(prof, 20), her ? mCloth : mCloth)).scale.z = 0.72;
    if (!her) { const shirt = add(chest, new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.3, 3), mat('#f2efe8'))); shirt.position.set(0, 0.4, 0.105); shirt.rotation.x = Math.PI; shirt.scale.z = 0.3; }
    const neckY = (her ? 0.5 : 0.55) * s;
    add(chest, new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.09, 10), mSkin)).position.y = neckY + 0.03;
    const head = joint(chest, 0, neckY + 0.07, 0);
    add(head, new THREE.Mesh(new THREE.SphereGeometry(0.105, 20, 16), mSkin)).scale.set(0.92, 1.12, 1);
    head.children[0].position.y = 0.11;
    // hair: a cap; hers falls to the shoulders
    const capH = add(head, new THREE.Mesh(new THREE.SphereGeometry(0.112, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), mHair));
    capH.position.set(0, 0.125, -0.008); capH.rotation.x = -0.25; capH.scale.set(0.95, 1.1, 1.05);
    if (her) { const fall = add(head, new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.16, 4, 12), mHair)); fall.position.set(0, 0.04, -0.045); fall.scale.set(1.15, 1, 0.6); }
    add(hips, new THREE.Mesh(new THREE.SphereGeometry(her ? 0.13 : 0.155, 16, 10), mCloth)).scale.set(1, 0.62, 0.74);   // pelvis: closes the hip-to-thigh gap
    // legs: hip -> knee -> shoe; her dress hides the thighs
    const legs = [-1, 1].map(side => {
        const hip = joint(hips, side * (her ? 0.07 : 0.09), 0, 0);
        add(hip, cap(her ? 0.055 : 0.075, 0.36 * s, her ? mSkin : mCloth));
        const knee = joint(hip, 0, -0.45 * s, 0);
        add(knee, cap(her ? 0.045 : 0.064, 0.36 * s, her ? mSkin : mCloth));
        const shoe = add(knee, new THREE.Mesh(new THREE.BoxGeometry(her ? 0.07 : 0.09, 0.06, her ? 0.2 : 0.25), mShoe)); shoe.position.set(0, -0.45 * s - 0.01, 0.04);
        return { hip, knee };
    });
    if (her) {   // the dress: bodice-to-hem flare, swings with the walk
        const skirt = add(hips, new THREE.Mesh(new THREE.LatheGeometry([[0.13, 0.04], [0.2, -0.2], [0.28, -0.5], [0.34, -0.72], [0.33, -0.75]].map(([r, y]) => new THREE.Vector2(r, y * s)), 24), mCloth));
        skirt.material = skirt.material.clone(); skirt.material.side = THREE.DoubleSide;
    } else { const belt = add(hips, new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.152, 0.04, 20), mAcc)); belt.scale.z = 0.72; belt.position.y = 0.02; }
    // arms: shoulder -> elbow -> hand
    const arms = [-1, 1].map(side => {
        const sh = joint(chest, side * (her ? 0.16 : 0.2), (her ? 0.44 : 0.48) * s, 0);
        add(sh, cap(her ? 0.038 : 0.05, 0.24 * s, her ? mSkin : mCloth));
        const el = joint(sh, 0, -0.3 * s, 0);
        add(el, cap(her ? 0.033 : 0.042, 0.22 * s, her ? mSkin : mCloth));
        add(el, new THREE.Mesh(new THREE.SphereGeometry(her ? 0.04 : 0.047, 10, 8), mSkin)).position.y = -0.3 * s;
        return { sh, el, side };
    });
    for (const m of meshes) { m.castShadow = false; m.receiveShadow = false; }
    return { root, hips, chest, head, legs, arms, meshes, phase: Math.random() * 6, hipY: 0.93 * s, s };
}

/** Pose a figure from what its body is doing. t: seconds; spd: m/s. hold: hand toward the partner on side +1/-1. */
function pose(f, t, dt, { spd, seated, dancing, hold }) {
    const run = spd > 2.4, walk = !seated && !dancing && spd > 0.15;
    f.phase += dt * (walk ? (run ? 9 : 6.2) * Math.min(1.4, spd / (run ? 3.5 : 1.3)) : 0);
    const p = f.phase, A = walk ? (run ? 0.75 : 0.42) : 0;
    let hipY = f.hipY, lean = run ? 0.18 : walk ? 0.04 : 0, sway = 0, twist = 0;
    f.legs.forEach(({ hip, knee }, i) => {
        const ph = p + i * Math.PI;
        if (seated) { hip.rotation.set(-1.5, 0, i ? -0.06 : 0.06); knee.rotation.x = 1.5; return; }
        if (dancing) { const st = Math.sin(t * 2.6 + i * Math.PI); hip.rotation.set(st * 0.22, 0, 0); knee.rotation.x = Math.max(0, -st) * 0.35; return; }
        hip.rotation.set(Math.sin(ph) * A, 0, 0); knee.rotation.x = walk ? Math.max(0, Math.sin(ph - 1.3)) * A * 1.7 : 0.02;
    });
    if (walk) hipY += Math.abs(Math.cos(p)) * (run ? 0.05 : 0.025) - 0.02;
    if (seated) hipY = 0.5;
    if (dancing) { sway = Math.sin(t * 1.3) * 0.08; twist = Math.sin(t * 1.3) * 0.25; hipY += Math.abs(Math.sin(t * 2.6)) * 0.02; }
    if (!walk && !seated && !dancing) sway = Math.sin(t * 0.9) * 0.015;
    f.hips.position.y = hipY; f.hips.rotation.set(0, twist, sway);
    f.chest.rotation.set(lean + Math.sin(t * 1.6) * 0.012, -twist * 0.5, -sway * 0.5);
    f.head.rotation.set(-lean * 0.6, 0, sway * 0.4);
    f.arms.forEach(({ sh, el, side }, i) => {
        if (dancing) {   // ballroom hold: one hand on the partner's back, the other raised together
            if (i === 0) { sh.rotation.set(-1.25, 0, side * 0.55); el.rotation.x = -1.2; } else { sh.rotation.set(-0.9, 0, side * -0.35); el.rotation.x = -1.0; }
            return;
        }
        if (hold && side === hold) { sh.rotation.set(-0.15, 0, side * 0.55); el.rotation.x = -0.15; return; }   // reaching across to the partner's hand
        if (seated) { sh.rotation.set(-0.5, 0, side * 0.08); el.rotation.x = -0.9; return; }
        const sw = walk ? -Math.sin(p + i * Math.PI) * A * 0.9 : Math.sin(t * 0.9 + i) * 0.02;
        sh.rotation.set(sw, 0, side * 0.07); el.rotation.x = walk ? -0.25 - Math.max(0, sw) * 0.6 : -0.12;
    });
}

/** @returns {{update(dt:number, s:any):void}} the figures follow the session's me/her groups; capsules are hidden */
export function attachCouple({ THREE, figures, camera, look = {}, localRole = 'him' }) {
    const classic = typeof window !== 'undefined' && window.__classicChars;
    if (classic) {   // inside 3d.html: the classic couple (same faces, hair and outfits as the classic world) follows the session
        const { him: H, her: S } = classic.couple(), [mineA, theirsA] = localRole === 'him' ? [H, S] : [S, H];
        let last = null;
        const seated = who => () => !!last && (who === 'me' ? !!last.player.seat : last.online ? last.remoteState?.s === PS.SITTING : !!last.companion.seated);
        for (const [f, A, who] of [[figures.me, mineA, 'me'], [figures.her, theirsA, 'her']]) {
            for (const m of [f.body, f.head, f.arm]) m.material.visible = false;
            classic.follow(A, f.g, f.g.parent, { sit: seated(who) });
        }
        const mine = []; for (const r of [mineA.root, ...(mineA.extra || [])]) r.traverse(o => { if (o.isMesh) mine.push(o); });
        hideFromLocalCamera(mine, camera);
        classic.pair.hold = () => !!last?.holding?.() || last?.st?.state === PS.HOLDING_HANDS;
        classic.pair.dance = () => last?.st?.state === PS.DANCING ? last.runner?.active?.anchor?._centre || null : null;
        classic.pair.cuddle = () => !!last && !last.online && !!last.player.seat && !!last.companion.seated;
        classic.pair.hug = () => last?.cam?.state === 'CINEMATIC_PAIR' || last?.st?.state === PS.PHOTOGRAPHING;
        return { update(dt, s) { last = s; } };   // posed by window.__classicChars.tick, once a frame for every classic body
    }
    const him = build(THREE, { her: false, skin: pick(SKIN, look.skinHim ?? 1), hair: pick(HAIR, look.hairHim ?? 0), cloth: pick(SUIT, look.suit ?? 0), accent: '#121217' });
    const her = build(THREE, { her: true, skin: pick(SKIN, look.skinHer ?? 0), hair: pick(HAIR, look.hairHer ?? 1), cloth: pick(DRESS, look.dress ?? 1), accent: '#c9a46a' });
    const [mine, theirs] = localRole === 'him' ? [him, her] : [her, him];
    for (const [f, body] of [[figures.me, mine], [figures.her, theirs]]) {
        for (const m of [f.body, f.head, f.arm]) m.material.visible = false;   // the session keeps moving the group; only the capsule hides
        f.g.add(body.root, blobShadow(THREE));
    }
    hideFromLocalCamera(mine.meshes, camera);   // first person: your own body never fills the screen (its shadow stays)
    let t = 0;
    return {
        update(dt, s) {
            t += dt;
            const holding = s.st.state === PS.HOLDING_HANDS, dancing = s.st.state === PS.DANCING;
            const herState = s.online ? s.remoteState?.s : null;
            pose(mine, t, dt, { spd: s.player.speed || 0, seated: !!s.player.seat, dancing, hold: holding ? (mine === him ? 1 : -1) : 0 });
            pose(theirs, t, dt, { spd: s.companion.speed || 0, seated: s.online ? herState === PS.SITTING : !!s.companion.seated,
                dancing: s.online ? herState === PS.DANCING : dancing, hold: holding ? (theirs === him ? 1 : -1) : 0 });
        },
    };
}

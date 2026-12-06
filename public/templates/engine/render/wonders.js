/* Wonders for the two of you, all shared with the partner (session.sendExtra, net message {t:'x', k}):
   - wish lanterns: paper lanterns with a flame that carry a wish up into the night (indoors they rise to the ceiling and fade);
   - fireworks over the grounds: rockets, bursts (a quarter of them hearts) and a boom that arrives late with the distance;
   - an aurora over the mountains on clear nights;
   - four evening moods: the sky, a colour grade, and what falls (snow, heavy snow or sakura petals);
   - the wish at a festive tree: whisper it, a lantern carries it up from the tree and the sky answers with fireworks.
   One draw for all fireworks, one for the petals, two for the aurora, four per lantern. */
import { PS } from '../gameplay/state.js';
import { CAM } from '../core/camera.js';
import { form } from '../gameplay/activities.js';

export const ATMOS = {
    night: { name: 'Одтой шөнө', snow: 1, aurora: true, grade: null,
        sky: [[0, '#020309'], [0.25, '#050a1a'], [0.42, '#0c1631'], [0.5, '#1b2a4c'], [0.53, '#121a30'], [1, '#05070d']] },
    sunset: { name: 'Алтан жаргал', snow: 0, aurora: false, grade: ['#ff9a5a', 0.3],
        sky: [[0, '#0b0a1e'], [0.25, '#2a1838'], [0.4, '#6a2d4a'], [0.48, '#d9744a'], [0.5, '#f0a25c'], [0.53, '#7a3a3a'], [1, '#120a10']] },
    sakura: { name: 'Сакура үдэш', snow: 0, aurora: false, petals: true, grade: ['#ff9ccc', 0.24],
        sky: [[0, '#08061a'], [0.25, '#1e1236'], [0.42, '#4a2550'], [0.5, '#c27aa6'], [0.53, '#4c2a44'], [1, '#0c070d']] },
    snow: { name: 'Цастай үдэш', snow: 2, aurora: true, grade: ['#a8c8ff', 0.22],
        sky: [[0, '#05080f'], [0.25, '#0d1628'], [0.42, '#1e2e4e'], [0.5, '#5a7092'], [0.53, '#26324a'], [1, '#080b12']] },
};
const TEXT_MAX = 46, LANTERNS_MAX = 18, LIMIT = 500;
const finite = v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= LIMIT;
const cleanText = t => typeof t === 'string' ? t.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, TEXT_MAX) : '';

function canvasTex(THREE, w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const radial = (THREE, stops) => canvasTex(THREE, 64, 64, (g, w) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    stops.forEach(([o, c]) => r.addColorStop(o, c)); g.fillStyle = r; g.fillRect(0, 0, w, w); });

/**
 * @param {{ THREE:any, scene:any, sky:any, festive?:any, world:any, phone:boolean, storage?:Storage|null }} o
 * Call bind(session) once the session exists; update(dt, out) every frame (out: under the open sky).
 */
export function buildWonders({ THREE, scene, sky, festive = null, world, phone, storage = globalThis.localStorage }) {
    let s = null, out = false;
    const partnerName = () => 'Хайрт тань';

    // ------------------------------------------------------------------ lanterns
    const paperTex = canvasTex(THREE, 64, 128, (g, w, h) => {
        const gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, '#fff3c8'); gr.addColorStop(0.45, '#ffc46e'); gr.addColorStop(1, '#e0703a');
        g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(120,50,20,.18)';
        for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 1.5, h);   // the bamboo ribs show through the paper
    });
    const L = {
        paper: new THREE.CylinderGeometry(0.16, 0.11, 0.34, 18, 1, true),
        top: new THREE.SphereGeometry(0.16, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2),
        rim: new THREE.TorusGeometry(0.11, 0.01, 6, 18),
        flame: new THREE.SphereGeometry(0.035, 10, 8),
        mPaper: new THREE.MeshBasicMaterial({ map: paperTex, side: THREE.DoubleSide, transparent: true, toneMapped: false }),
        mTop: new THREE.MeshBasicMaterial({ color: 0xd8673a, transparent: true, toneMapped: false }),
        mRim: new THREE.MeshBasicMaterial({ color: 0x4a2a18, transparent: true }),
        mFlame: new THREE.MeshBasicMaterial({ color: 0xfff4c2, transparent: true, toneMapped: false }),
        glow: radial(THREE, [[0, 'rgba(255,200,120,.9)'], [0.35, 'rgba(255,150,70,.35)'], [1, 'rgba(255,120,40,0)']]),
    };
    const lanterns = [];
    function label(text) {
        const t = canvasTex(THREE, 512, 96, (g, w, h) => { g.font = 'italic 600 38px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
            g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 10; g.fillStyle = '#ffe9c4'; g.fillText(text, w / 2, h / 2, w - 24); });
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
        sp.scale.set(1.7, 0.32, 1); sp.position.y = -0.42; return sp;
    }
    /** a lantern rising from p with an optional wish written under it */
    function lantern(p, text = '') {
        while (lanterns.length >= LANTERNS_MAX) drop(lanterns[0]);
        const g = new THREE.Group(); g.name = 'wish_lantern';
        const mats = [L.mPaper, L.mTop, L.mRim, L.mFlame].map(m => m.clone());   // each fades on its own
        const paper = new THREE.Mesh(L.paper, mats[0]), top = new THREE.Mesh(L.top, mats[1]), rim = new THREE.Mesh(L.rim, mats[2]), flame = new THREE.Mesh(L.flame, mats[3]);
        top.position.y = 0.17; rim.rotation.x = Math.PI / 2; rim.position.y = -0.17; flame.position.y = -0.12;
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: L.glow, color: 0xffb766, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
        glow.scale.setScalar(1.3);
        g.add(paper, top, rim, flame, glow);
        const tag = text ? label(text) : null; if (tag) g.add(tag);
        g.position.set(p.x, p.y, p.z); scene.add(g);
        // indoors it stops under the ceiling; outdoors it climbs out of sight
        const up = world?.raycast ? world.raycast({ x: p.x, y: p.y + 0.3, z: p.z }, { x: 0, y: 1, z: 0 }, 45) : 99;
        const open = !(up < 45);
        lanterns.push({ g, mats, glow, tag, flame, open, top: open ? p.y + 42 : p.y + 0.3 + up - 0.4, v: 0.55 + Math.random() * 0.3, ph: Math.random() * 6.3, x0: p.x, z0: p.z, t: 0, life: open ? 90 : 16 });
    }
    function drop(l) { scene.remove(l.g); l.mats.forEach(m => m.dispose()); l.glow.material.dispose(); if (l.tag) { l.tag.material.map.dispose(); l.tag.material.dispose(); } lanterns.splice(lanterns.indexOf(l), 1); }
    function lanterns_(dt) {
        for (let i = lanterns.length - 1; i >= 0; i--) {
            const l = lanterns[i]; l.t += dt;
            const y = Math.min(l.top, l.g.position.y + l.v * dt * Math.min(1, l.t / 1.5));   // eases off the hands
            const drift = Math.min(1, l.t / 6) * (l.open ? 1.6 : 0.25);
            l.g.position.set(l.x0 + Math.sin(l.t * 0.4 + l.ph) * drift + (l.open ? l.t * 0.08 : 0), y, l.z0 + Math.cos(l.t * 0.33 + l.ph) * drift);
            l.g.rotation.y += dt * 0.3; l.g.rotation.z = Math.sin(l.t * 0.9 + l.ph) * 0.05;
            const fade = Math.max(0, Math.min(1, l.open ? (l.top - y) / 8 : (l.life - l.t) / 4)) * Math.min(1, l.t / 0.4);
            const fl = 0.85 + 0.15 * Math.sin(l.t * 13 + l.ph) * Math.sin(l.t * 7.3);   // the flame flickers
            l.mats[0].opacity = 0.95 * fade; l.mats[1].opacity = l.mats[2].opacity = fade; l.mats[3].opacity = fade;
            l.glow.material.opacity = 0.6 * fade * fl; l.flame.scale.setScalar(fl);
            if (l.tag) l.tag.material.opacity = fade * Math.max(0, Math.min(1, (9 - l.t) / 3));   // the words stay a few seconds
            if (fade <= 0 || l.t > l.life) drop(l);
        }
    }

    // ------------------------------------------------------------------ fireworks: one Points draw, recycled particles
    const N = phone ? 480 : 900, fp = new Float32Array(N * 3).fill(-1e4), fc = new Float32Array(N * 3);
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(fp, 3).setUsage(THREE.DynamicDrawUsage));
    fg.setAttribute('color', new THREE.BufferAttribute(fc, 3).setUsage(THREE.DynamicDrawUsage));
    const dot = radial(THREE, [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,.7)'], [1, 'rgba(255,255,255,0)']]);
    const fw = new THREE.Points(fg, new THREE.PointsMaterial({ size: 1.5, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
    fw.frustumCulled = false; fw.name = 'fireworks'; scene.add(fw);
    const P = Array.from({ length: N }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1, rocket: false, ty: 0 }));
    const PAL = [[1, 0.78, 0.35], [1, 0.42, 0.6], [0.55, 0.85, 1], [0.8, 0.55, 1], [1, 1, 0.92], [0.5, 1, 0.65]];
    let cur = 0, queue = [], live = 0;
    const alloc = () => { for (let k = 0; k < N; k++) { cur = (cur + 1) % N; if (P[cur].life <= 0) return P[cur]; } return null; };
    const rnd = (a, b) => a + Math.random() * (b - a);
    function burst(x, y, z) {
        const c = PAL[(Math.random() * PAL.length) | 0], c2 = PAL[(Math.random() * PAL.length) | 0], heart = Math.random() < 0.25, n = phone ? 80 : 120;
        for (let i = 0; i < n; i++) {
            const p = alloc(); if (!p) break; let vx, vy, vz;
            if (heart) { const t = i / n * Math.PI * 2; vx = Math.pow(Math.sin(t), 3) * 9; vy = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16 * 9; vz = rnd(-0.6, 0.6); }
            else { const u = rnd(-1, 1), a = rnd(0, Math.PI * 2), sq = Math.sqrt(1 - u * u), sp = rnd(7, 11); vx = sq * Math.cos(a) * sp; vy = u * sp; vz = sq * Math.sin(a) * sp; }
            const cc = i % 3 ? c : c2;
            Object.assign(p, { life: rnd(1.8, 2.8), max: 2.8, x, y, z, vx, vy, vz, r: cc[0], g: cc[1], b: cc[2], rocket: false });
        }
        boom(Math.hypot(x - (s?.player.pos.x || 0), z - (s?.player.pos.z || 0)));
    }
    function boom(dist) {   // the bang arrives late with the distance; inside, muffled by the walls
        const A = s?.audio; if (!A?.ready) return;
        const c = A.ctx, t = c.currentTime + Math.min(0.6, dist / 340), len = Math.floor(c.sampleRate * 0.9), b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3) * (i < len * 0.08 ? 1 : 0.35 + (Math.random() < 0.02 ? 0.65 : 0));
        const src = c.createBufferSource(); src.buffer = b;
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = out ? 900 : 300;
        const gn = c.createGain(); gn.gain.value = (out ? 0.22 : 0.08) * Math.max(0.25, 1 - dist / 200);
        src.connect(lp); lp.connect(gn); gn.connect(A.master); src.start(t);
    }
    /** a volley in front of where you look, over the grounds */
    function volley(n = 8) {
        const p = s?.player.pos || { x: 0, y: 0, z: 0 }, yaw = s?.player.yaw || 0, fx = Math.sin(yaw), fz = Math.cos(yaw);
        for (let i = 0; i < n; i++) { const d = rnd(55, 85), side = rnd(-30, 30);
            queue.push({ t: i * rnd(0.3, 0.6), x: p.x + fx * d - fz * side, y: p.y, z: p.z + fz * d + fx * side, ty: p.y + rnd(28, 44) }); }
    }
    function fireworks_(dt) {
        if (!queue.length && !live) { fw.visible = false; return; }
        fw.visible = out;
        for (let i = queue.length - 1; i >= 0; i--) { const q = queue[i]; if ((q.t -= dt) > 0) continue; queue.splice(i, 1);
            const p = alloc(); if (p) Object.assign(p, { life: 9, max: 9, x: q.x, y: q.y, z: q.z, vx: rnd(-1, 1), vy: 26, vz: rnd(-1, 1), r: 1, g: 0.85, b: 0.55, rocket: true, ty: q.ty }); }
        live = 0; const k = Math.exp(-1.3 * dt);
        for (let i = 0; i < N; i++) { const p = P[i], j = i * 3;
            if (p.life <= 0) { if (fp[j + 1] !== -1e4) { fp[j + 1] = -1e4; fc[j] = fc[j + 1] = fc[j + 2] = 0; } continue; }
            live++; p.life -= dt;
            if (p.rocket) {
                p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
                if (p.y >= p.ty) { p.life = 0; burst(p.x, p.y, p.z); continue; }
                if (Math.random() < 0.6) { const tr = alloc(); if (tr) Object.assign(tr, { life: 0.45, max: 0.9, x: p.x, y: p.y, z: p.z, vx: 0, vy: -1, vz: 0, r: 1, g: 0.7, b: 0.4, rocket: false }); }
            } else { p.vx *= k; p.vy = p.vy * k - 3.5 * dt; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
            const a = p.rocket ? 1 : Math.max(0, p.life / p.max) * (0.75 + 0.25 * Math.random());   // sparkle as they die
            fp[j] = p.x; fp[j + 1] = p.y; fp[j + 2] = p.z; fc[j] = p.r * a; fc[j + 1] = p.g * a; fc[j + 2] = p.b * a;
        }
        fg.attributes.position.needsUpdate = fg.attributes.color.needsUpdate = true;
    }

    // ------------------------------------------------------------------ aurora: two curtains over the mountains, where the grounds look out (part of the sky)
    const curtain = canvasTex(THREE, 512, 128, (g, w, h) => {
        for (let x = 0; x < w; x += 2) {
            const k = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(x * 0.045) * Math.sin(x * 0.013 + 1.7), 1.6);
            const gr = g.createLinearGradient(0, h, 0, 0);
            gr.addColorStop(0, `rgba(80,255,170,${0.9 * k})`); gr.addColorStop(0.35, `rgba(60,230,190,${0.55 * k})`);
            gr.addColorStop(0.75, `rgba(150,90,230,${0.25 * k})`); gr.addColorStop(1, 'rgba(150,90,230,0)');
            g.fillStyle = gr; g.fillRect(x, 0, 2, h);
        }
    });
    curtain.wrapS = THREE.RepeatWrapping;
    const auroraMat = new THREE.MeshBasicMaterial({ map: curtain, vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false });
    const aurora = [[0.35, 0.26, 0.94, 380, 70, 0], [-0.42, 0.33, 0.9, 320, 55, 1]].map(([dx, dy, dz, w, h, i]) => {
        const geo = new THREE.PlaneGeometry(w, h, 40, 1), pa = geo.attributes.position;
        const ca = new Float32Array(pa.count * 4);
        for (let k = 0; k < pa.count; k++) { const u = pa.getX(k) / w + 0.5;
            pa.setZ(k, Math.sin(pa.getX(k) * 0.03 + i * 2) * 26);   // the curtain folds
            ca.set([1, 1, 1, Math.min(1, u / 0.25, (1 - u) / 0.25)], k * 4); }   // and fades out at both ends
        geo.setAttribute('color', new THREE.BufferAttribute(ca, 4));
        const m = new THREE.Mesh(geo, auroraMat); const d = new THREE.Vector3(dx, dy, dz).normalize().multiplyScalar(300);
        m.position.copy(d); m.lookAt(0, d.y, 0); m.name = 'aurora'; m.renderOrder = -1; sky.group.add(m);
        return { m, y: d.y, i };
    });
    let at = 0;
    function aurora_(dt) {
        at += dt; curtain.offset.x = (at * 0.006) % 1;
        for (const a of aurora) a.m.position.y = a.y + Math.sin(at * 0.2 + a.i) * 6;
        auroraMat.opacity = 0.42 + 0.12 * Math.sin(at * 0.31);
    }

    // ------------------------------------------------------------------ evening moods
    const grade = document.createElement('div'); grade.setAttribute('aria-hidden', 'true');
    grade.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:1;mix-blend-mode:soft-light;opacity:0;transition:opacity 1.2s,background-color 1.2s';
    document.body.appendChild(grade);
    const PN = phone ? 160 : 320, PR = 16, PH = 10, pp = new Float32Array(PN * 3), psp = new Float32Array(PN);
    for (let i = 0; i < PN; i++) { pp[i * 3] = rnd(-PR, PR); pp[i * 3 + 1] = Math.random() * PH; pp[i * 3 + 2] = rnd(-PR, PR); psp[i] = rnd(0.35, 0.7); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3).setUsage(THREE.DynamicDrawUsage));
    const petalTex = canvasTex(THREE, 32, 32, g => { g.translate(16, 16); g.rotate(0.6); const r = g.createRadialGradient(0, 0, 1, 0, 0, 14);
        r.addColorStop(0, '#fff0f6'); r.addColorStop(0.6, '#ffb6d2'); r.addColorStop(1, 'rgba(255,160,200,0)'); g.fillStyle = r; g.beginPath(); g.ellipse(0, 0, 14, 8, 0, 0, Math.PI * 2); g.fill(); });
    const petals = new THREE.Points(pg, new THREE.PointsMaterial({ map: petalTex, size: 0.14, transparent: true, depthWrite: false, opacity: 0.95, toneMapped: false }));
    petals.material.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex> if (-mvPosition.z < 1.2) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);'); };   // none on the lens
    petals.frustumCulled = false; petals.visible = false; petals.name = 'sakura_petals'; scene.add(petals);
    let pt = 0;
    function petals_(dt) {
        petals.visible = out && !!ATMOS[mood].petals; if (!petals.visible || !s) return; pt += dt; const c = s.player.pos;
        for (let i = 0; i < PN; i++) { const j = i * 3;
            pp[j] += (Math.sin(pt * 0.8 + i) * 0.5 + 0.25) * dt; pp[j + 1] -= psp[i] * dt; pp[j + 2] += Math.cos(pt * 0.6 + i * 1.3) * 0.3 * dt;   // they drift on the breeze
            if (pp[j] - c.x > PR) pp[j] -= 2 * PR; else if (pp[j] - c.x < -PR) pp[j] += 2 * PR;
            if (pp[j + 2] - c.z > PR) pp[j + 2] -= 2 * PR; else if (pp[j + 2] - c.z < -PR) pp[j + 2] += 2 * PR;
            if (pp[j + 1] < c.y - 1) pp[j + 1] += PH; else if (pp[j + 1] > c.y - 1 + PH) pp[j + 1] -= PH; }
        pg.attributes.position.needsUpdate = true;
    }
    const KEY = 'lamour-atmo';
    let mood = (() => { try { const v = storage?.getItem(KEY); return Object.hasOwn(ATMOS, v) ? v : 'night'; } catch { return 'night'; } })();
    function applyMood() {
        const A = ATMOS[mood]; sky.paint(A.sky);
        if (festive) festive.snowScale = A.snow;
        for (const a of aurora) a.m.visible = A.aurora;
        grade.style.backgroundColor = A.grade ? A.grade[0] : 'transparent'; gradeOn();
    }
    const gradeOn = () => { const A = ATMOS[mood]; grade.style.opacity = A.grade ? String(A.grade[1] * (out ? 1 : 0.5)) : '0'; };   // indoors the evening only tints the windows' light
    applyMood();
    function setMood(v, mine = true) {
        if (!Object.hasOwn(ATMOS, v) || v === mood) return false; mood = v; applyMood();
        try { storage?.setItem(KEY, v); } catch { /* private mode */ }
        if (mine) s?.sendExtra?.({ k: 'atmo', v }); else s?.say(`Хамтрагч тань уур амьсгалыг солилоо: ${ATMOS[v].name}`, 3);
        return true;
    }

    // ------------------------------------------------------------------ the wish at a festive tree (an activity)
    let wishForm = null;
    const wishAt = (p, text, mine) => {
        lantern({ x: p.x, y: p.y + 2.4, z: p.z }, text); if (out) volley(6);
        s?.audio?.play('chime', p); s?.audio?.play('heart');
        if (mine) { s?.sendExtra?.({ k: 'wish', text, x: p.x, y: p.y, z: p.z }); s?.say('Хүсэл чинь биелэх болтугай ✨', 3.5); }
        else s?.say(`${partnerName()} гацууранд хүсэл шивнэлээ ✨`, 3.5);
    };
    const activity = { id: 'tree_wish', label: 'гацууранд хүслээ шивнэх', types: ['tree'], state: PS.INSPECTING, camera: CAM.OBJECT_INSPECT, distance: 3.6, sound: 'soft',   // the whole tree in view, star and all
        focus: a => ({ x: a.target.x, y: a.target.y + 1.6, z: a.target.z }),
        enter: (a, c) => {
            c.card?.show('Гацуурын хүсэл', 'Шинэ оны шөнө шивнэсэн хүсэл биелдэг гэдэг', '', c.touch ? '"Буцах" дарж гарна' : 'E эсвэл Esc дарж гарна');
            wishForm = form('Хүслээ шивнээрэй', 'Шивнэх', v => { const t = cleanText(v); if (!t) return; wishAt(a.target, t, true); c.finish('done'); });
            wishForm.querySelector('input').maxLength = TEXT_MAX; wishForm.querySelector('input').focus({ preventScroll: true });
        },
        exit: (a, c) => { c.card?.hide(); wishForm?.remove(); wishForm = null; } };

    /** session anchors for every festive tree: stand on its door side, facing it */
    function treeAnchors() {
        return (festive?.trees || []).map(({ p, door }, i) => {
            let dx = door[0] - p.x, dz = door[2] - p.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
            const ax = p.x + dx * 2.3, az = p.z + dz * 2.3;   // the tree is 2.4 m wide at the foot: room to look at it
            return { id: 'TREE_' + i, type: 'tree', position: { x: ax, y: p.y, z: az }, target: { x: p.x, y: p.y, z: p.z }, approach: { x: ax, z: az }, facing: Math.atan2(-dx, -dz), radius: 2.6 };
        });
    }

    return {
        ATMOS, activity, treeAnchors, get mood() { return mood; }, setMood,
        bind(session) { s = session; },
        /** your lantern: from your hands, 1.15 m in front, with your wish */
        lantern(text) {
            if (!s) return; const t = cleanText(text), p = s.player.pos, y = s.player.yaw;
            lantern({ x: p.x + Math.sin(y) * 1.15, y: p.y + 1.45, z: p.z + Math.cos(y) * 1.15 }, t);
            s.audio?.play('chime'); s.sendExtra?.({ k: 'lan', text: t });
            s.say(out ? 'Дэнлүү тань тэнгэр өөд хөөрлөө 🏮' : 'Дэнлүү хөөрлөө 🏮 Гадаа гарвал тэнгэрт хүртэл нисдэг', 3);
        },
        fireworks(mine = true) {
            volley(8);
            if (mine) { s?.sendExtra?.({ k: 'fw' }); s?.say(out ? 'Салют! 🎆' : 'Салют асгарч байна — гадаа гарч хараарай 🎆', 3); }
            else if (!out) s?.say('Хамтрагч тань салют буудууллаа — гадаа гарч хараарай 🎆', 3);
        },
        /** a partner's wonder (net message already passed validNet); false when it is not one of these */
        onRemote(d) {
            if (!s || !d || typeof d.k !== 'string') return false;
            if (d.k === 'lan') { const c = s.companion, y = c.yaw || 0; lantern({ x: c.pos.x + Math.sin(y) * 1.15, y: c.pos.y + 1.45, z: c.pos.z + Math.cos(y) * 1.15 }, cleanText(d.text)); s.audio?.play('chime', c.pos); return true; }
            if (d.k === 'fw') { this.fireworks(false); return true; }
            if (d.k === 'atmo') { if (typeof d.v === 'string') setMood(d.v, false); return true; }
            if (d.k === 'wish') { if (finite(d.x) && finite(d.y) && finite(d.z)) wishAt({ x: d.x, y: d.y, z: d.z }, cleanText(d.text), false); return true; }
            return false;
        },
        update(dt, isOut) {
            if (isOut !== out) { out = isOut; gradeOn(); }
            if (lanterns.length) lanterns_(dt);
            fireworks_(dt); petals_(dt);
            if (out && ATMOS[mood].aurora) aurora_(dt);
        },
    };
}

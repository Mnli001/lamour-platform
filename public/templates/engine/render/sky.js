/* The night sky over the grounds: a deep blue gradient, tens of thousands of twinkling stars with the Milky Way across them,
   a full moon with its seas and craters, and shooting stars. Everything sits on a 380 m sphere that follows the camera, so it
   stays at infinity and the palace hides it where it stands in front. Stars and meteors are one draw each.
   tele: the telescope view (a narrow field round the moon) shows faint stars brighter and sends a shooting star past soon. */
export function buildSky({ THREE, scene, moonDir, phone }) {
    const R = 380, group = new THREE.Group(); group.name = 'night_sky'; scene.add(group);
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const gauss = () => { let s = 0; for (let i = 0; i < 4; i++) s += rnd(); return (s - 2) / 0.58; };

    // ---- background: near black at the zenith, a cool blue glow along the horizon
    // paint(stops) repaints it for another evening mood (render/wonders.js); the stars and the moon stay
    const bgCv = document.createElement('canvas'); bgCv.width = 64; bgCv.height = 512;
    const bg = new THREE.CanvasTexture(bgCv); bg.mapping = THREE.EquirectangularReflectionMapping; bg.colorSpace = THREE.SRGBColorSpace;
    function paint(stops) { const c = bgCv.getContext('2d'), gr = c.createLinearGradient(0, 0, 0, 512);
        stops.forEach(([o, col]) => gr.addColorStop(o, col)); c.fillStyle = gr; c.fillRect(0, 0, 64, 512);
        bg.dispose(); bg.needsUpdate = true; }   // dispose: the renderer's cube copy of the background is made again from the new paint
    paint([[0, '#020309'], [0.25, '#050a1a'], [0.42, '#0c1631'], [0.5, '#1b2a4c'], [0.53, '#121a30'], [1, '#05070d']]);

    // ---- stars: a third of them crowd a tilted band (the Milky Way); most are faint, a few are bright and coloured
    const N = phone ? 16000 : 30000, band = new THREE.Vector3(0.25, 0.9, 0.35).normalize();   // the band's pole
    const u = new THREE.Vector3(1, 0, 0).cross(band).normalize(), w = band.clone().cross(u);
    const pos = new Float32Array(N * 3), size = new Float32Array(N), col = new Float32Array(N * 3), ph = new Float32Array(N);
    const TINT = [[0.75, 0.84, 1], [0.9, 0.94, 1], [1, 1, 1], [1, 1, 1], [1, 0.95, 0.85], [1, 0.86, 0.68], [1, 0.78, 0.6]];
    const d = new THREE.Vector3();
    for (let i = 0, n = 0; n < N; i++) {
        if (n < N * 0.35) { const a = rnd() * Math.PI * 2, off = gauss() * 0.09; d.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a)).addScaledVector(band, off).normalize(); }
        else { const z = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - z * z); d.set(r * Math.cos(a), z, r * Math.sin(a)); }
        if (d.y < -0.05) continue;   // under the horizon nobody sees them
        pos.set([d.x * R, d.y * R, d.z * R], n * 3);
        const m = rnd(); size[n] = 1.1 + 3.4 * Math.pow(m, 14) + 0.7 * rnd();
        const t = TINT[Math.floor(rnd() * TINT.length)], b = 0.35 + 0.65 * Math.pow(rnd(), 2.2) + 0.4 * Math.pow(m, 14);
        col.set([t[0] * b, t[1] * b, t[2] * b], n * 3); ph[n] = rnd() * 6.283; n++;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sg.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    sg.setAttribute('color', new THREE.BufferAttribute(col, 3)); sg.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
    const starMat = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uScale: { value: 1 }, uGain: { value: 1 } },
        vertexShader: `attribute float aSize; attribute float aPh; attribute vec3 color; uniform float uTime, uScale, uGain; varying vec3 vC;
            void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
                float tw = 0.72 + 0.28 * sin(uTime * (1.3 + fract(aPh * 3.7) * 2.6) + aPh);
                vC = color * tw * uGain; gl_PointSize = aSize * uScale; }`,
        fragmentShader: `varying vec3 vC; void main() { vec2 p = gl_PointCoord * 2.0 - 1.0; float r = dot(p, p); if (r > 1.0) discard;
                float a = exp(-r * 4.5) + 0.35 * exp(-r * 1.2) * 0.4; gl_FragColor = vec4(vC * a, 1.0); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
    const stars = new THREE.Points(sg, starMat); stars.frustumCulled = false; stars.renderOrder = -2; group.add(stars);

    // the band's glow: a few hundred big, very faint blobs
    { const M = phone ? 260 : 420, p = new Float32Array(M * 3), s = new Float32Array(M), c = new Float32Array(M * 3), f = new Float32Array(M);
        for (let i = 0; i < M; i++) { const a = rnd() * Math.PI * 2, off = gauss() * 0.06; d.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a)).addScaledVector(band, off).normalize();
            p.set([d.x * R, d.y * R, d.z * R], i * 3); s[i] = 50 + rnd() * 90; const k = 0.022 + rnd() * 0.03; c.set([k * 0.85, k * 0.9, k * 1.1], i * 3); f[i] = 0; }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(s, 1));
        g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aPh', new THREE.BufferAttribute(f, 1));
        const glowMat = starMat.clone(); glowMat.uniforms = { uTime: { value: 0 }, uScale: starMat.uniforms.uScale, uGain: { value: 1 } };
        const mw = new THREE.Points(g, glowMat); mw.frustumCulled = false; mw.renderOrder = -3; group.add(mw); }

    // ---- what the telescope gathers: thousands of faint stars round its field, drawn only while looking through it
    const deep = (() => { const M = 6000, p = new Float32Array(M * 3), s = new Float32Array(M), c = new Float32Array(M * 3), f = new Float32Array(M);
        for (let i = 0; i < M; i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 0.12; f[i] = a; p.set([Math.cos(a) * r, Math.sin(a) * r, 1], i * 3);
            s[i] = 0.9 + 2.2 * Math.pow(rnd(), 10); const t = TINT[Math.floor(rnd() * TINT.length)], b = 0.25 + 0.6 * Math.pow(rnd(), 2); c.set([t[0] * b, t[1] * b, t[2] * b], i * 3); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(s, 1));
        g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aPh', new THREE.BufferAttribute(f, 1));
        const o = new THREE.Points(g, starMat); o.frustumCulled = false; o.visible = false; o.scale.setScalar(R * 0.99); group.add(o); return o; })();

    // ---- the full moon: a painted disc (seas, craters, a darker rim) and two soft halos
    const moonTex = (() => { const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S; const c = cv.getContext('2d'), h = S / 2, r = S * 0.46;
        c.save(); c.beginPath(); c.arc(h, h, r, 0, Math.PI * 2); c.clip();
        const base = c.createRadialGradient(h - r * 0.15, h - r * 0.15, 0, h, h, r); base.addColorStop(0, '#fffaf0'); base.addColorStop(0.75, '#efe8d8'); base.addColorStop(1, '#cfc6b2');
        c.fillStyle = base; c.fillRect(0, 0, S, S);
        const blob = (x, y, rad, a) => { const g = c.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, `rgba(118,116,112,${a})`); g.addColorStop(0.65, `rgba(128,126,120,${a * 0.75})`); g.addColorStop(1, 'rgba(140,138,130,0)'); c.fillStyle = g; c.fillRect(x - rad, y - rad, rad * 2, rad * 2); };
        // the seas, roughly where they sit on the real near side
        [[-0.32, -0.3, 0.26, 0.5], [-0.05, -0.38, 0.2, 0.45], [0.12, -0.1, 0.2, 0.5], [-0.45, 0.05, 0.3, 0.42], [0.3, -0.32, 0.16, 0.45], [0.05, 0.12, 0.17, 0.35], [-0.2, 0.3, 0.17, 0.32], [0.42, 0.05, 0.12, 0.3], [-0.55, -0.15, 0.14, 0.35]]
            .forEach(([x, y, rad, a]) => blob(h + x * r, h + y * r, rad * r, a));
        for (let i = 0; i < 70; i++) { const a = rnd() * 6.283, q = Math.sqrt(rnd()) * 0.95, x = h + Math.cos(a) * q * r, y = h + Math.sin(a) * q * r, cr = (2 + Math.pow(rnd(), 3) * 14) * S / 512;
            c.fillStyle = 'rgba(95,92,86,0.22)'; c.beginPath(); c.arc(x, y, cr, 0, 6.283); c.fill();
            c.strokeStyle = 'rgba(255,252,240,0.28)'; c.lineWidth = cr * 0.35; c.beginPath(); c.arc(x - cr * 0.15, y - cr * 0.15, cr, 3.6, 5.6); c.stroke(); }
        { const x = h + 0.18 * r, y = h + 0.62 * r; c.fillStyle = 'rgba(255,253,245,0.55)'; c.beginPath(); c.arc(x, y, 7 * S / 512, 0, 6.283); c.fill();   // Tycho and its rays
            c.strokeStyle = 'rgba(255,252,240,0.12)'; c.lineWidth = 3; for (let i = 0; i < 14; i++) { const a = rnd() * 6.283, l = r * (0.3 + rnd() * 0.6); c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); } }
        const limb = c.createRadialGradient(h, h, r * 0.7, h, h, r); limb.addColorStop(0, 'rgba(0,0,0,0)'); limb.addColorStop(1, 'rgba(60,52,40,0.28)'); c.fillStyle = limb; c.fillRect(0, 0, S, S);
        c.restore();
        const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; })();
    const glowTex = (() => { const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S; const c = cv.getContext('2d'), g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
        g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,0.5)'); g.addColorStop(0.5, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g; c.fillRect(0, 0, S, S); return new THREE.CanvasTexture(cv); })();
    const MOON = 34, sprite = (map, sc, color, opacity, blending) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, transparent: true, opacity, depthWrite: false, toneMapped: false, fog: false, blending }));
        s.scale.setScalar(sc); s.position.copy(moonDir).multiplyScalar(R * 0.97); s.renderOrder = -1; group.add(s); return s; };
    const haloFar = sprite(glowTex, MOON * 7, 0x9fb4e0, 0.16, THREE.AdditiveBlending), haloNear = sprite(glowTex, MOON * 2.4, 0xfff4dc, 0.45, THREE.AdditiveBlending);
    sprite(moonTex, MOON, 0xffffff, 1, THREE.NormalBlending);

    // ---- shooting stars: a ribbon from a fading tail to a bright head, one draw for all of them
    const MET = 4, mp = new Float32Array(MET * 4 * 3), ma = new Float32Array(MET * 4), ms = new Float32Array(MET * 4), idx = [];
    for (let i = 0; i < MET; i++) { const b = i * 4; idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); ma.set([0, 0, 1, 1], b); ms.set([-1, 1, -1, 1], b); }
    const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3)); mg.setAttribute('aT', new THREE.BufferAttribute(ma, 1)); mg.setAttribute('aS', new THREE.BufferAttribute(ms, 1)); mg.setIndex(idx);
    mg.setAttribute('aF', new THREE.BufferAttribute(new Float32Array(MET * 4), 1));
    const metMat = new THREE.ShaderMaterial({ vertexShader: `attribute float aT; attribute float aF; attribute float aS; varying float vT; varying float vF; varying float vS; void main() { vT = aT; vF = aF; vS = aS; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying float vT; varying float vF; varying float vS; void main() { float e = 1.0 - vS * vS; float a = pow(vT, 2.2) * vF * e * e; gl_FragColor = vec4(vec3(0.85, 0.92, 1.0) * a + vec3(1.0, 0.95, 0.8) * pow(vT, 12.0) * vF * e, 1.0); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, side: THREE.DoubleSide });
    const meteors = new THREE.Mesh(mg, metMat); meteors.frustumCulled = false; group.add(meteors);
    const live = Array.from({ length: MET }, () => null);
    function shoot(from, vel, dur, len) { const i = live.findIndex(m => !m); if (i < 0) return false; live[i] = { from: from.clone(), vel: vel.clone(), dur, len, t: 0 }; return true; }
    const tmp = new THREE.Vector3(), head = new THREE.Vector3(), tail = new THREE.Vector3(), side = new THREE.Vector3(), view = new THREE.Vector3();
    function drawMeteors(dt, camera, pxWorld) {
        const P = mg.attributes.position, F = mg.attributes.aF;
        for (let i = 0; i < MET; i++) { const m = live[i]; let f = 0;
            if (m) { m.t += dt; const k = m.t / m.dur; if (k >= 1) live[i] = null;
                else { f = Math.min(1, k * 6) * Math.min(1, (1 - k) * 3);
                    head.copy(m.from).addScaledVector(m.vel, m.t).normalize().multiplyScalar(R * 0.95);
                    tail.copy(m.from).addScaledVector(m.vel, Math.max(0, m.t - m.len)).normalize().multiplyScalar(R * 0.95);
                    view.copy(head).normalize(); side.copy(head).sub(tail).cross(view).normalize().multiplyScalar(pxWorld * 1.5);
                    P.setXYZ(i * 4, tail.x - side.x * 0.15, tail.y - side.y * 0.15, tail.z - side.z * 0.15); P.setXYZ(i * 4 + 1, tail.x + side.x * 0.15, tail.y + side.y * 0.15, tail.z + side.z * 0.15);
                    P.setXYZ(i * 4 + 2, head.x - side.x, head.y - side.y, head.z - side.z); P.setXYZ(i * 4 + 3, head.x + side.x, head.y + side.y, head.z + side.z); } }
            for (let j = 0; j < 4; j++) F.setX(i * 4 + j, f); }
        P.needsUpdate = F.needsUpdate = true;
    }
    // a random meteor somewhere above 15 degrees, or one that crosses the given view direction
    function randomMeteor() { const a = rnd() * 6.283, e = 0.3 + rnd() * 0.7; tmp.set(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
        const dir = new THREE.Vector3(rnd() - 0.5, -0.35 - rnd() * 0.4, rnd() - 0.5).normalize().multiplyScalar(0.25 + rnd() * 0.2); return shoot(tmp, dir, 0.9 + rnd() * 0.6, 0.35); }
    function meteorAcross(dir, fovRad) {   // starts off one edge of the telescope field and crosses it in about a second
        const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize(), up = new THREE.Vector3().crossVectors(right, dir);
        const s = rnd() < 0.5 ? -1 : 1, from = dir.clone().addScaledVector(right, s * fovRad * 0.75).addScaledVector(up, fovRad * (0.25 + rnd() * 0.3));
        const vel = right.clone().multiplyScalar(-s).addScaledVector(up, -0.45 - rnd() * 0.3).normalize().multiplyScalar(fovRad * 1.4);
        return shoot(from, vel, 1.15, 0.28); }

    let time = 0, nextOut = 5, nextTele = 0, wasTele = false;
    return { bg, group, paint,
        /** out: under the open sky; tele: looking through the telescope (dir = view direction); returns true when a meteor crosses the eyepiece */
        update(dt, camera, { out, tele, dir, pixelRatio, viewH }) {
            group.visible = out || tele; if (!group.visible) { wasTele = false; return false; }
            time += dt; group.position.copy(camera.position);
            const fovRad = camera.fov * Math.PI / 180, zoom = Math.min(8, 70 / camera.fov);
            deep.visible = !!tele; if (tele) { deep.lookAt(tmp.copy(group.position).add(dir)); }
            haloFar.material.opacity = tele ? 0.035 : 0.16; haloNear.material.opacity = tele ? 0.18 : 0.45;
            starMat.uniforms.uTime.value = time; starMat.uniforms.uScale.value = pixelRatio * (tele ? 1.6 : 1); starMat.uniforms.uGain.value = tele ? 1.9 : 1;
            let crossed = false;
            if (tele) { if (!wasTele) nextTele = 2.2; nextTele -= dt; if (nextTele <= 0) { crossed = meteorAcross(dir, fovRad); nextTele = 6 + rnd() * 6; } }
            else if ((nextOut -= dt) <= 0) { randomMeteor(); nextOut = 7 + rnd() * 10; }
            wasTele = tele;
            drawMeteors(dt, camera, R * fovRad / Math.max(200, viewH) * (tele ? 1.2 : 1) * Math.max(1, zoom * 0.25));
            return crossed;
        } };
}

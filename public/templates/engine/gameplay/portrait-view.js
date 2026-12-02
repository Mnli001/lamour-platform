// Portrait Date in the engine: the `portrait` activity, its drawing pad, easels and the shared reveal.
// portrait.js is the state machine and the privacy rule (strokes never leave it; only the final PNG, after both are
// ready and the reveal handshake). This file shows it and feeds it input. Easels are replaceable: pass `assets.easel`.
import { PortraitDate, PSTEP, validPng } from './portrait.js';
import { pairSeat, tableFrame } from './restaurant-view.js';
import { PS } from './state.js';
import { ensureTokens } from '../ui/tokens.js';
import { CAM } from '../core/camera.js';

export const PORTRAIT_MSG = new Set(['pt', 'pimg']);
/** Soft palette: charcoal, sepia, rose, blush, gold, sky, sage, paper white. */
export const PALETTE = ['#2b2b2b', '#6b4a3a', '#c25b6e', '#f2b5c0', 'var(--eng-gold)', '#7fa7d6', '#8fb08a', '#fbf6ec'];
export const SIZES = [{ label: 'Нарийн', v: 3 }, { label: 'Дунд', v: 8 }, { label: 'Бүдүүн', v: 18 }];
export const PAPER = '#fbf6ec';
const PW = 512, PH = 640;          // portrait paper 4:5; stroke sizes are pixels at this width
const TOAST = { partner_left: 'Хамтрагч зургийн ширээнээс боссон', image_invalid: 'Зургийг илгээж чадсангүй', lost: 'Холболт тасарсан' };

/** Paint a Drawing onto a 2D context of size w×h (normalized points, sizes in PW pixels; the eraser paints paper). */
export function paint(g, d, w, h) {
    g.fillStyle = PAPER; g.fillRect(0, 0, w, h);
    const all = d.cur ? [...d.strokes, d.cur] : d.strokes, k = w / PW;
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const s of all) stroke(g, s, w, h, k);
}
function stroke(g, s, w, h, k, from = 0) {
    const p = s.pts; if (p.length < 2) return;
    g.strokeStyle = s.eraser ? PAPER : s.color; g.fillStyle = g.strokeStyle; g.lineWidth = s.size * k;
    if (p.length === 2) { g.beginPath(); g.arc(p[0] * w, p[1] * h, s.size * k / 2, 0, Math.PI * 2); g.fill(); return; }
    g.beginPath(); g.moveTo(p[Math.max(0, from - 2)] * w, p[Math.max(1, from - 1)] * h);
    for (let i = Math.max(2, from); i < p.length; i += 2) g.lineTo(p[i] * w, p[i + 1] * h);
    g.stroke();
}
/** Final PNG within the machine's size cap: full size first, smaller if a busy drawing would not fit. */
export function renderPng(d, doc = document) {
    for (const scale of [1, 0.75, 0.56, 0.42]) {
        const c = doc.createElement('canvas'); c.width = Math.round(PW * scale); c.height = Math.round(PH * scale);
        paint(c.getContext('2d'), d, c.width, c.height);
        const url = c.toDataURL('image/png');
        if (validPng(url)) return url;
    }
    return '';
}
/** Solo: the AI companion's own sketch of the player (soft, simple, clearly a drawing). */
export function companionSketch(doc = document) {
    const c = doc.createElement('canvas'); c.width = 384; c.height = 480; const g = c.getContext('2d');
    g.fillStyle = PAPER; g.fillRect(0, 0, c.width, c.height);
    g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#4a3a34'; g.lineWidth = 4;
    g.beginPath(); g.ellipse(192, 210, 92, 116, 0, 0, Math.PI * 2); g.stroke();                       // face
    g.lineWidth = 5; g.beginPath(); g.moveTo(98, 196); g.quadraticCurveTo(120, 70, 200, 88); g.quadraticCurveTo(286, 92, 288, 204); g.stroke();   // hair
    g.lineWidth = 3.5; for (const x of [154, 230]) { g.beginPath(); g.arc(x, 200, 16, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }   // closed, smiling eyes
    g.beginPath(); g.arc(192, 262, 34, Math.PI * 0.15, Math.PI * 0.85); g.stroke();                   // smile
    g.fillStyle = 'rgba(232,120,140,.35)'; for (const x of [138, 246]) { g.beginPath(); g.ellipse(x, 240, 20, 11, 0, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#c25b6e'; g.beginPath(); const hx = 300, hy = 380;                                   // a small heart
    g.moveTo(hx, hy + 22); g.bezierCurveTo(hx - 34, hy, hx - 20, hy - 26, hx, hy - 10); g.bezierCurveTo(hx + 20, hy - 26, hx + 34, hy, hx, hy + 22); g.fill();
    return c.toDataURL('image/png');
}

const CSS = `
.pd-pad{position:fixed;z-index:7;right:calc(18px + env(safe-area-inset-right));top:50%;transform:translateY(-50%);width:min(420px,44vw,calc((100vh - 240px) * .8));
  display:flex;flex-direction:column;gap:10px;align-items:stretch}
.pd-paper{position:relative;aspect-ratio:4/5;border-radius:6px;background:${PAPER};box-shadow:0 18px 40px rgba(0,0,0,.45);overflow:hidden;touch-action:none}
.pd-paper canvas{width:100%;height:100%;display:block;cursor:crosshair;touch-action:none}
.pd-paper.locked canvas{cursor:default;filter:saturate(.85)}
.pd-paper.locked::after{content:"";position:absolute;inset:0;background:rgba(251,246,236,.25)}
.pd-tools{display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:center;padding:8px;border-radius:14px;background:rgba(26,12,18,.72);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
.pd-sw{width:30px;height:30px;border-radius:50%;border:2px solid rgba(255,255,255,.35);padding:0;cursor:pointer}
.pd-sw[aria-pressed=true]{border-color:#fff;box-shadow:0 0 0 2px rgba(246,223,174,.9)}
.pd-tools button.t,.pd-row button,.pd-reveal button{min-height:40px;border-radius:999px;border:1px solid var(--eng-line);background:var(--eng-surface-strong);color:var(--eng-ink);
  font:600 13px var(--eng-font);padding:6px 12px;cursor:pointer;touch-action:manipulation}
.pd-tools button.t[aria-pressed=true]{background:var(--eng-gold-soft);color:#2a1218}
.pd-row{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}
.pd-row button.gold,.pd-reveal button.gold{background:linear-gradient(180deg,var(--eng-gold-soft),var(--eng-gold));color:#2a1218;border-color:transparent}
.pd-pad button:disabled{opacity:.45;cursor:default}
.pd-pad button:focus-visible,.pd-reveal button:focus-visible,.pd-sw:focus-visible{outline:2px solid var(--eng-gold-soft);outline-offset:2px}
.pd-status{margin:0;text-align:center;color:var(--eng-ink);font:14px/1.4 var(--eng-font);text-shadow:0 1px 3px rgba(0,0,0,.6)}
.pd-reveal{position:fixed;inset:0;z-index:8;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:16px;
  background:radial-gradient(ellipse at center,rgba(60,20,32,.55),rgba(10,4,8,.82));opacity:0;transition:opacity 1.2s ease}
.pd-reveal.on{opacity:1}
.pd-reveal h2{margin:0;color:var(--eng-gold-soft);font:600 26px/1.2 var(--eng-serif);letter-spacing:.06em;text-align:center}
.pd-pair{display:flex;gap:min(4vw,36px);align-items:flex-start;justify-content:center;flex-wrap:wrap}
.pd-pair figure{margin:0;display:flex;flex-direction:column;align-items:center;gap:8px;transform:translateY(16px) rotate(var(--r,0deg));opacity:0;transition:transform 1.4s cubic-bezier(.2,.8,.2,1),opacity 1.4s}
.pd-reveal.on .pd-pair figure{transform:translateY(0) rotate(var(--r,0deg));opacity:1}
.pd-pair img,.pd-pair .pd-wait{width:min(260px,40vw);aspect-ratio:4/5;object-fit:cover;background:${PAPER};padding:10px;box-shadow:0 14px 34px rgba(0,0,0,.5)}
.pd-pair .pd-wait{display:flex;align-items:center;justify-content:center;color:#7a5a46;font:14px Georgia,serif;text-align:center;box-sizing:border-box}
.pd-pair figcaption{color:var(--eng-ink);font:italic 16px Georgia,serif;text-align:center}
@media (max-width:700px){.pd-pad{left:50%;right:auto;top:auto;bottom:calc(10px + env(safe-area-inset-bottom));transform:translateX(-50%);width:min(380px,94vw)}
  .pd-paper{max-height:46vh;aspect-ratio:auto;height:46vh}.pd-sw{width:26px;height:26px}
  .pd-pair img,.pd-pair .pd-wait{width:40vw}.pd-reveal h2{font-size:21px}}
@media (prefers-reduced-motion:reduce){.pd-reveal,.pd-pair figure{transition:none}}
`;

/**
 * @param {{ THREE:any, scene:any, ctx:any, gift?:any, touch?:boolean, assets?:{easel?:()=>any}, now?:()=>number }} o
 */
export function portraitActivity(o) {
    const { THREE, scene, ctx } = o;
    const gift = { him: o.gift?.him || 'Тэр', her: o.gift?.her || 'Тэр' };
    let mine = null, theirs = null, frame = null, ui = null, easels = null, reveal = null, images = { mine: null, theirs: null };
    let tool = { color: PALETTE[0], size: SIZES[1].v, eraser: false }, partner = { ready: false, online: true }, wasOnline = false, lastStep = PSTEP.IDLE;
    let dpr = 1, ptr = null, keys = null, companionReadyAt = 0;

    const P = new PortraitDate({ send: m => ctx.net?.sendShared?.(m), online: () => ctx.remote(), render: d => renderPng(d),
        download: (url, name) => { const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); },
        emit: (t, d) => { try { on(t, d); } catch (e) { console.error('portrait view', e); } } });
    const partnerName = () => gift[ctx.role() === 'her' ? 'him' : 'her'];

    function on(t, d) {
        if (t === 'step') {
            const prev = lastStep; lastStep = d.step;
            if (d.step === PSTEP.REVEAL) startReveal();
            if (d.step === PSTEP.DONE) fillReveal();
            if (d.step === PSTEP.IDLE && reveal) { partner.online = false; fillReveal(); }        // partner left during the reveal: keep what we have
            if (d.step === PSTEP.IDLE && ctx.runnerActive?.() === 'portrait' && !(prev === PSTEP.DONE || reveal)) ctx.finish('partner_left');
            render();
        } else if (t === 'camera') {
            if (d.state === CAM.CINEMATIC_REVEAL) { ctx.cam.recover(true); ctx.cam.request(CAM.CINEMATIC_REVEAL); }   // drawing -> seated -> reveal
            else if (d.recover) ctx.cam.recover(!!ctx.player.seat);
            // PORTRAIT_DRAWING: keep the seated first-person view, so the partner stays in sight beside the paper
        } else if (t === 'partner') { if ('ready' in d) partner.ready = d.ready; if ('online' in d) partner.online = d.online; render(); }
        else if (t === 'image') { images[d.who] = d.dataUrl; if (d.who === 'mine') setEaselImage('me', d.dataUrl); else setEaselImage('partner', d.dataUrl); fillReveal(); }
        else if (t === 'toast') { if (TOAST[d.reason]) ctx.say(TOAST[d.reason], 4); }
    }

    // ------------------------------------------------------------------ easels (placeholder)
    function easel() {
        if (o.assets?.easel) return o.assets.easel();
        const M = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 });
        const g = new THREE.Group(); g.name = 'PLACEHOLDER_easel'; g.userData.placeholder = 'easel';
        for (const [x, z, r] of [[-0.28, 0.1, 0.12], [0.28, 0.1, -0.12], [0, -0.32, 0]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.6, 8), M('#7a5236')); l.position.set(x, 0.78, z); l.rotation.set(z < 0 ? -0.22 : 0.08, 0, r); g.add(l); }
        const c = document.createElement('canvas'); c.width = 256; c.height = 320; const t = new THREE.CanvasTexture(c);
        if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
        const board = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.7), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 })); board.position.set(0, 1.18, 0.14); board.rotation.x = -0.1; g.add(board);
        const back = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.7), M('#d8c9ae')); back.position.copy(board.position); back.rotation.set(-0.1, Math.PI, 0); back.position.z -= 0.005; g.add(back);
        g.userData.canvas = c; g.userData.tex = t; paper(c);
        return g;
    }
    function paper(c) { const g = c.getContext('2d'); g.fillStyle = PAPER; g.fillRect(0, 0, c.width, c.height); }
    function placeEasels() {
        if (!easels) { easels = { g: new THREE.Group(), me: easel(), partner: easel() }; easels.g.name = 'portrait-easels'; easels.g.add(easels.me, easels.partner); scene.add(easels.g); }
        for (const w of ['me', 'partner']) {
            const s = frame[w], E = easels[w], c = s.seat;
            E.position.set(c.x + s.d.x * 0.55 + s.r.x * 0.68, frame.floorY, c.z + s.d.z * 0.55 + s.r.z * 0.68);   // beside the line of sight: the partner stays in view
            E.rotation.y = Math.atan2(-s.d.x, -s.d.z);       // the drawing faces its painter; the partner sees the back
            paper(E.userData.canvas); E.userData.tex.needsUpdate = true;
        }
        easels.g.visible = true;
    }
    function setEaselImage(w, url) {
        if (!easels) return;
        const E = easels[w], img = new Image();
        img.onload = () => { const g = E.userData.canvas.getContext('2d'); g.drawImage(img, 0, 0, E.userData.canvas.width, E.userData.canvas.height); E.userData.tex.needsUpdate = true; };
        img.src = url;
        if (w === 'partner') E.rotation.y += Math.PI;            // turned round for the reveal
    }
    function mirrorToEasel() {
        if (!easels || !ui) return;
        const c = easels.me.userData.canvas; c.getContext('2d').drawImage(ui.canvas, 0, 0, c.width, c.height); easels.me.userData.tex.needsUpdate = true;
    }

    // ------------------------------------------------------------------ drawing pad
    function buildUI() {
        if (ui) return ui;
        ensureTokens(); const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
        const pad = document.createElement('section'); pad.className = 'pd-pad eng-ui'; pad.hidden = true; pad.setAttribute('aria-label', 'Зургийн цаас');
        pad.innerHTML = `<p class="pd-status" aria-live="polite"></p><div class="pd-paper"><canvas aria-label="Хамтрагчаа зурах цаас" role="img"></canvas></div>
          <div class="pd-tools" role="toolbar" aria-label="Багаж"></div><div class="pd-row"></div>`;
        document.body.appendChild(pad);
        ui = { style: st, pad, paper: pad.querySelector('.pd-paper'), canvas: pad.querySelector('canvas'), status: pad.querySelector('.pd-status'), tools: pad.querySelector('.pd-tools'), row: pad.querySelector('.pd-row'), sig: '' };
        const toXY = e => { const r = ui.canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
        ui.canvas.addEventListener('pointerdown', e => {
            if (P.step !== PSTEP.DRAWING || ptr != null) return;
            e.preventDefault(); ptr = e.pointerId; try { ui.canvas.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
            if (P.drawing.begin(tool)) { P.drawing.point(...toXY(e)); redraw(); }
        });
        ui.canvas.addEventListener('pointermove', e => {
            if (e.pointerId !== ptr || !P.drawing.cur) return;
            const co = e.getCoalescedEvents ? e.getCoalescedEvents() : [], evs = co.length ? co : [e];   // some browsers return [] here
            const g = ui.canvas.getContext('2d'), n = P.drawing.cur.pts.length;
            for (const ev of evs) P.drawing.point(...toXY(ev));
            g.lineCap = 'round'; g.lineJoin = 'round'; stroke(g, P.drawing.cur, ui.canvas.width, ui.canvas.height, ui.canvas.width / PW, n);
        });
        const up = e => { if (e.pointerId !== ptr) return; ptr = null; if (P.drawing.end()) { redraw(); mirrorToEasel(); render(); } };
        ui.canvas.addEventListener('pointerup', up); ui.canvas.addEventListener('pointercancel', up);
        addEventListener('resize', fitCanvas);
        return ui;
    }
    function fitCanvas() {
        if (!ui || ui.pad.hidden) return;
        const r = ui.paper.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1);
        const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
        if (ui.canvas.width !== w || ui.canvas.height !== h) { ui.canvas.width = w; ui.canvas.height = h; redraw(); }
    }
    function redraw() { if (ui) paint(ui.canvas.getContext('2d'), P.drawing, ui.canvas.width, ui.canvas.height); }
    function statusText() {
        if (P.solo) return P.step === PSTEP.READY ? '' : `${partnerName()} таныг зурж байна — та ч ${partnerName()}-г зураарай`;
        if (!partner.online) return 'Хамтрагчийн холболт тасарсан — зураг тань хадгалагдсан';
        if (P.step === PSTEP.READY) return partner.ready ? 'Хоёулаа бэлэн — нээж байна…' : `${partnerName()} дуусгахыг хүлээж байна…`;
        return partner.ready ? `${partnerName()} дуусгачихлаа — яарах хэрэггүй` : `${partnerName()} таныг зурж байна…`;
    }
    function render() {
        const act = ctx.runnerActive?.() === 'portrait' && (P.step === PSTEP.DRAWING || P.step === PSTEP.READY);
        if (!ui && !act) return;
        buildUI();
        const wasHidden = ui.pad.hidden; ui.pad.hidden = !act;
        if (!act) return;
        if (wasHidden) requestAnimationFrame(fitCanvas);
        ui.status.textContent = statusText();
        ui.paper.classList.toggle('locked', P.step === PSTEP.READY);
        const sig = [P.step, tool.color, tool.size, tool.eraser, P.drawing.strokes.length > 0, P.drawing.redoStack.length > 0, !!P.drawing.cleared].join('|');
        if (sig === ui.sig) return; ui.sig = sig;
        const drawing = P.step === PSTEP.DRAWING;
        ui.tools.textContent = ''; ui.row.textContent = '';
        for (const c of PALETTE) {
            const b = document.createElement('button'); b.type = 'button'; b.className = 'pd-sw'; b.style.background = c; b.disabled = !drawing;
            b.setAttribute('aria-label', 'Өнгө ' + c); b.setAttribute('aria-pressed', String(!tool.eraser && tool.color === c));
            b.addEventListener('click', () => { tool = { ...tool, color: c, eraser: false }; render(); }); ui.tools.append(b);
        }
        const t = (label, pressed, fn, dis = !drawing) => { const b = document.createElement('button'); b.type = 'button'; b.className = 't'; b.textContent = label; b.disabled = dis;
            if (pressed != null) b.setAttribute('aria-pressed', String(pressed)); b.addEventListener('click', fn); ui.tools.append(b); };
        for (const s of SIZES) t(s.label, !tool.eraser && tool.size === s.v, () => { tool = { ...tool, size: s.v, eraser: false }; render(); });
        t('Баллуур', tool.eraser, () => { tool = { ...tool, eraser: true, size: Math.max(tool.size, 14) }; render(); });
        t('↶ Буцаах', null, () => { if (P.drawing.undo()) { redraw(); mirrorToEasel(); render(); } }, !drawing || (!P.drawing.strokes.length && !P.drawing.cleared));
        t('Арилгах', null, () => { if (P.drawing.clear()) { redraw(); mirrorToEasel(); render(); } }, !drawing || !P.drawing.strokes.length);
        const r = (label, fn, cls = '', dis = false) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = label; b.disabled = dis; b.addEventListener('click', fn); ui.row.append(b); };
        if (drawing) r('Бэлэн боллоо ✓', () => { P.ready(); ctx.audio?.play('ok', ctx.player.pos); render(); }, 'gold', !P.drawing.strokes.length);
        else r('Дахин засах', () => { P.unready(); render(); });
        r('Гарах', () => ctx.finish('leave'));
    }

    // ------------------------------------------------------------------ reveal
    function startReveal() {
        if (reveal) return;
        ui && (ui.pad.hidden = true);
        ctx.audio?.play('chime', ctx.player.pos);
        const el = document.createElement('section'); el.className = 'pd-reveal eng-ui'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Хөргүүд');
        const h = document.createElement('h2'); h.textContent = 'Бие биенийхээ нүдээр';
        const pair = document.createElement('div'); pair.className = 'pd-pair';
        const row = document.createElement('div'); row.className = 'pd-row';
        el.append(h, pair, row); document.body.appendChild(el);
        reveal = { el, pair, row, shown: '' };
        setTimeout(() => el.classList.add('on'), 1400);      // let the reveal camera settle first
        fillReveal();
    }
    function fig(url, caption, rot, wait) {
        const f = document.createElement('figure'); f.style.setProperty('--r', rot + 'deg');
        if (url) { const i = document.createElement('img'); i.src = url; i.alt = caption; f.append(i); }
        else { const w = document.createElement('div'); w.className = 'pd-wait'; w.textContent = wait; f.append(w); }
        const c = document.createElement('figcaption'); c.textContent = caption; f.append(c); return f;
    }
    function fillReveal() {
        if (!reveal) return;
        if (P.solo && !images.theirs && images.mine) images.theirs = companionSketch();
        const key = `${!!images.mine}|${!!images.theirs}|${partner.online}`;
        if (key === reveal.shown) return; reveal.shown = key;
        const other = partnerName();
        reveal.pair.textContent = ''; reveal.row.textContent = '';
        reveal.pair.append(fig(images.mine, `Таны зурсан ${other}`, -2, 'Хадгалж байна…'),
            fig(images.theirs, `${other} таныг зурсан`, 2, partner.online ? `${other}-ийн зураг ирж байна…` : 'Хамтрагчийн зураг ирсэнгүй'));
        const r = (label, fn, cls = '', dis = false) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = label; b.disabled = dis; b.addEventListener('click', fn); reveal.row.append(b); return b; };
        r('Миний зургийг татах', () => P.download('mine') || dl(images.mine, 'mine'), 'gold', !images.mine);
        r(`${other}-ийн зургийг татах`, () => (P.solo ? dl(images.theirs, 'companion') : P.download('theirs') || dl(images.theirs, 'theirs')), '', !images.theirs);
        r('Хаах', () => ctx.finish('done')).focus();
    }
    function dl(url, which) { if (!url) return false; const a = document.createElement('a'); a.href = url; a.download = `lamour-portrait-${which}.png`; document.body.append(a); a.click(); a.remove(); return true; }
    function closeReveal() { if (!reveal) return false; reveal.el.remove(); reveal = null; return true; }

    // ------------------------------------------------------------------ the activity
    function seatCompanion() {
        if (ctx.remote() || !theirs) { ctx.companion.seated = false; return; }
        const t = theirs.target || theirs.position, c = ctx.companion;
        c.stop(); c.seated = true; c.pos.x = t.x; c.pos.z = t.z; c.yaw = theirs.facing; c.vel.x = c.vel.z = 0;
    }
    const activity = {
        id: 'portrait', ownUI: true, label: 'хамтдаа хөрөг зурах', types: ['portrait_model', 'portrait_date'], state: PS.SITTING, camera: CAM.FIRST_PERSON_SEATED, sound: 'sit', shared: true,
        rejoin: () => (P.host && !P.solo && (P.step === PSTEP.DRAWING || P.step === PSTEP.READY) ? P.id : null),   // partner reloaded: same drawing session
        available: a => !!pairSeat(ctx.anchors, a),
        resolve: (a, c, opts) => (opts && opts.initiator === false ? pairSeat(c.anchors, a) || a : a),
        enter: (a, c) => {
            mine = a; theirs = pairSeat(c.anchors, a);
            c.player.sit({ id: a.id, position: a.target || a.position, facing: a.facing, floorY: c.player.pos.y });
            c.player.pitch = -0.05; c.cam.yaw = c.player.yaw;
            frame = tableFrame(mine, theirs, c.player.pos.y);
            images = { mine: null, theirs: null }; partner = { ready: false, online: c.remote() }; tool = { color: PALETTE[0], size: SIZES[1].v, eraser: false };
            placeEasels(); seatCompanion();
            const solo = !c.remote();
            // both screens start the same session: the consent vote id (online), a local id (alone)
            const id = solo ? Math.random().toString(36).slice(2, 10) : String(c.sharedId || '').toLowerCase();
            if (!P.begin({ id, host: solo || !!c.net?.host, solo })) { c.say('Зураг эхлүүлж чадсангүй'); c.finish('error'); return; }
            if (!solo && !P.host) P.reconnect();   // hello: a host already drawing repeats its ready state (partner came back)
            if (!solo) P.reconnect();                     // hello: the partner repeats its ready state if it started first
            wasOnline = c.remote();
            keys = e => { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && P.drawing.undo()) { e.preventDefault(); redraw(); mirrorToEasel(); render(); } };
            addEventListener('keydown', keys);
            ctx.say(solo ? `${partnerName()} таныг зурж эхэллээ` : 'Хамтрагчаа зураарай — дуусаад «Бэлэн боллоо» дарна', 4);
            render();
        },
        update: () => {},
        exit: (a, c) => {
            removeEventListener('keydown', keys); keys = null; ptr = null;
            if (P.step !== PSTEP.IDLE) P.cancel();
            closeReveal(); render();
            if (ui) ui.pad.hidden = true;
            if (easels) easels.g.visible = false;
            c.companion.seated = false; if (!c.remote()) c.companion.mode = 'follow';
            c.player.stand(); c.audio?.play('stand', c.player.pos);
        },
        interact: () => {},                                 // E does nothing at the easel: no accidental standing up mid-drawing
        back: () => closeReveal() ? (ctx.finish('done'), true) : false,
        prompt: () => '',
    };

    return {
        activity, machine: P,
        get images() { return images; }, get easels() { return easels; }, get revealOpen() { return !!reveal; },
        tick() {
            P.tick();
            const seated = ctx.runnerActive?.() === 'portrait';
            if (seated && P.step !== PSTEP.IDLE) seatCompanion();
            const on_ = ctx.remote();
            if (seated && on_ && !wasOnline) P.reconnect();   // link back: hello, the partner repeats ready/reveal
            wasOnline = on_;
        },
        onRemote: d => P.onRemote(d),
        destroy() { closeReveal(); ui?.pad.remove(); ui?.style.remove(); removeEventListener('resize', fitCanvas); ui = null; if (easels) { scene.remove(easels.g); easels = null; } },
    };
}

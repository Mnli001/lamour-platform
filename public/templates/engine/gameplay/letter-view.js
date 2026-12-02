// The love letter in the engine: the `letter` activity. A composed camera on the lectern, the room goes soft and warm,
// a sealed envelope with the couple's initials, the wax seal breaks, the letter rises and unfolds, and the gift's own
// letter is shown in comfortable type. letter.js shares only the moment (who broke the seal), never the text.
// The 3D envelope on the lectern is replaceable: pass `assets.envelope`.
import { LetterMoment, LSTEP, letterParagraphs } from './letter.js';
import { PS } from './state.js';
import { CAM } from '../core/camera.js';

export const LETTER_MSG = new Set(['lv']);

/** The other letter anchor (letter <-> letter_reader) within 4 m, where the partner stands. */
export function letterPair(anchors, a) {
    if (!a) return null;
    const want = a.type === 'letter' ? 'letter_reader' : 'letter';
    let best = null, bd = 4; const t = a.target || a.position;
    for (const b of anchors) { if (b.type !== want) continue; const u = b.target || b.position, d = Math.hypot(u.x - t.x, u.z - t.z); if (d < bd) { best = b; bd = d; } }
    return best;
}
const initial = s => (typeof s === 'string' && s.trim() ? [...s.trim()][0].toUpperCase() : '');

const CSS = `
.lv-stage{position:fixed;inset:0;z-index:8;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:16px;box-sizing:border-box}
.lv-stage[hidden]{display:none}
.lv-veil{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 45%,rgba(70,28,36,.35),rgba(12,5,8,.78) 70%);opacity:0;transition:opacity 1.4s ease}
.lv-stage.on .lv-veil{opacity:1}
.lv-motes{position:absolute;inset:0;overflow:hidden;pointer-events:none}
.lv-motes i{position:absolute;bottom:-12px;width:4px;height:4px;border-radius:50%;background:#f6dfae;opacity:0;filter:blur(.4px);animation:lvMote 9s linear infinite}
@keyframes lvMote{0%{transform:translate(0,0);opacity:0}12%{opacity:.55}100%{transform:translate(var(--dx),-108vh);opacity:0}}
.lv-env{position:relative;width:min(400px,82vw);aspect-ratio:1.6;perspective:1200px;opacity:0;transform:translateY(24px) scale(.96);transition:opacity 1.1s ease .3s,transform 1.1s cubic-bezier(.2,.8,.2,1) .3s}
.lv-stage.on .lv-env{opacity:1;transform:none}
.lv-back,.lv-front,.lv-flap,.lv-peek{position:absolute;border-radius:6px}
.lv-back{inset:0;background:#e9dcc4;box-shadow:0 22px 50px rgba(0,0,0,.5)}
.lv-peek{left:6%;right:6%;top:8%;height:80%;background:#fbf6ec;border-radius:3px;transition:transform 1s cubic-bezier(.3,.7,.2,1) .7s}
.lv-front{inset:0;background:linear-gradient(160deg,#f1e6d1,#e3d3b6);clip-path:polygon(0 30%,50% 64%,100% 30%,100% 100%,0 100%)}
.lv-flap{left:0;right:0;top:0;height:64%;background:linear-gradient(180deg,#e6d7bb,#d9c7a6);clip-path:polygon(0 0,100% 0,50% 100%);transform-origin:50% 0;transition:transform .9s cubic-bezier(.5,.1,.3,1) .25s;z-index:2}
.lv-seal{position:absolute;left:50%;top:64%;width:76px;height:76px;margin:-38px 0 0 -38px;border-radius:50%;border:0;cursor:pointer;z-index:3;
  background:radial-gradient(circle at 38% 34%,#c2475e,#8a1f33 62%,#5e1222);color:#f4cfa0;font:600 19px/1 "Cormorant Garamond",Georgia,serif;letter-spacing:.02em;
  box-shadow:0 4px 10px rgba(60,10,20,.5),inset 0 -3px 6px rgba(0,0,0,.25);transition:transform .25s,opacity .5s}
.lv-seal:hover{transform:scale(1.05)}
.lv-seal:focus-visible{outline:2px solid #f6dfae;outline-offset:4px}
.lv-stage.opening .lv-seal{transform:scale(1.25) rotate(-8deg);opacity:0}
.lv-stage.opening .lv-flap{transform:rotateX(180deg)}
.lv-stage.opening .lv-peek{transform:translateY(-58%)}
.lv-hint{position:relative;margin:0;color:#fff4e6;font:15px/1.4 system-ui,sans-serif;text-shadow:0 1px 4px rgba(0,0,0,.7);opacity:.85}
.lv-paper{position:relative;box-sizing:border-box;width:min(640px,92vw);max-height:min(74vh,820px);overflow:auto;padding:clamp(22px,5vw,48px) clamp(20px,6vw,56px);
  background:linear-gradient(180deg,#fdf9f1,#f7efe0);color:#3b2128;border-radius:4px;box-shadow:0 26px 60px rgba(0,0,0,.55);
  font:clamp(17px,1.6vw,20px)/1.75 "Cormorant Garamond",Georgia,"Times New Roman",serif;opacity:0;transform:translateY(18px) scale(.985);
  transition:opacity 1.2s ease,transform 1.2s cubic-bezier(.2,.8,.2,1);overscroll-behavior:contain}
.lv-paper.on{opacity:1;transform:none}
.lv-paper:focus{outline:none}
body.rs-dining .tc-btns,body.rs-dining .tc-hint{display:none}
.lv-paper h2{margin:0 0 4px;text-align:center;font:600 clamp(22px,2.4vw,28px)/1.2 "Cormorant Garamond",Georgia,serif;color:#6b1a2c;letter-spacing:.04em}
.lv-paper .lv-sub{margin:0 0 22px;text-align:center;font:13px system-ui,sans-serif;color:#8a6a58;letter-spacing:.08em}
.lv-paper p{margin:0 0 1em;white-space:pre-line;overflow-wrap:anywhere}
.lv-paper .lv-none{text-align:center;color:#8a6a58;font-style:italic}
.lv-actions{position:relative;display:flex;gap:10px}
.lv-actions button{min-height:42px;border-radius:999px;padding:8px 18px;border:1px solid rgba(240,207,150,.4);background:rgba(22,10,15,.7);color:#fff4e6;font:600 14px system-ui,sans-serif;cursor:pointer}
.lv-actions button:focus-visible{outline:2px solid #f6dfae;outline-offset:2px}
.lv-stage.reading .lv-env,.lv-stage.reading .lv-hint{display:none}
@media (prefers-reduced-motion:reduce){.lv-motes{display:none}.lv-veil,.lv-env,.lv-flap,.lv-peek,.lv-paper,.lv-seal{transition:none!important}}
`;

/**
 * @param {{ THREE:any, scene:any, ctx:any, gift?:any, touch?:boolean, assets?:{envelope?:()=>any}, now?:()=>number }} o
 */
export function letterActivity(o) {
    const { THREE, scene, ctx } = o;
    const g = o.gift || {};
    let ui = null, env3d = null, lights = null, level = 1, anchor = null;
    const M = new LetterMoment({ send: m => ctx.net?.sendShared?.(m), now: o.now, emit: (t, d) => { try { on(t, d); } catch (e) { console.error('letter view', e); } } });

    function on(t, d) {
        if (t === 'step') {
            if (!ui) return;
            ui.stage.classList.toggle('opening', d.step === LSTEP.OPENING || d.step === LSTEP.READING);
            if (d.step === LSTEP.OPENING) { ctx.audio?.play('paper', anchor?.target || ctx.player.pos); if (d.remote) ctx.say('Хайрт тань лацыг хагалав', 2.5); }
            if (d.step === LSTEP.READING) showLetter();
            ui.skip.hidden = !(d.step === LSTEP.SEALED || d.step === LSTEP.OPENING);
            ui.hint.textContent = d.step === LSTEP.SEALED ? (o.touch ? 'Лацан дээр дарж нээнэ үү' : 'Лацыг дарж нээнэ үү (E)') : '';
        } else if (t === 'partner') ctx.say('Хайрт тань захидлаа уншиж дууслаа', 3);
    }

    // ------------------------------------------------------------------ 3D: envelope on the lectern, warm light
    function envelope() {
        if (o.assets?.envelope) return o.assets.envelope();
        const grp = new THREE.Group(); grp.name = 'PLACEHOLDER_envelope'; grp.userData.placeholder = 'envelope';
        const paper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.006, 0.15), new THREE.MeshStandardMaterial({ color: '#ead9bb', roughness: 0.8 })); grp.add(paper);
        const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.006, 20), new THREE.MeshStandardMaterial({ color: '#8a1f33', roughness: 0.4 })); seal.position.y = 0.006; grp.add(seal);
        return grp;
    }
    function stageLights(on_) {
        const at = anchor.target || anchor.position;
        if (on_) {
            if (!env3d) { env3d = envelope(); scene.add(env3d); }
            env3d.position.set(at.x, (at.y || 0) + 0.02, at.z); env3d.rotation.y = anchor.facing; env3d.visible = true;
            // no extra light (a new light changes every shader's light count and recompiles); the room softens instead,
            // and the warm veil of the overlay carries the colour
            lights = []; const p = new THREE.Vector3(at.x, at.y || 0, at.z);
            scene.traverse(x => { if (x.isLight && (x.isAmbientLight || x.isHemisphereLight || x.position.distanceTo(p) < 15)) lights.push([x, x.intensity]); });
            level = 1;
        } else {
            if (lights) for (const [l, i0] of lights) l.intensity = i0; lights = null; level = 1;
            if (env3d) env3d.visible = false;
        }
    }

    // ------------------------------------------------------------------ DOM: envelope, letter
    function buildUI() {
        if (ui) return ui;
        const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
        const stage = document.createElement('section'); stage.className = 'lv-stage'; stage.hidden = true; stage.setAttribute('role', 'dialog'); stage.setAttribute('aria-modal', 'true'); stage.setAttribute('aria-label', 'Хайрын захидал');
        const veil = document.createElement('div'); veil.className = 'lv-veil';
        const motes = document.createElement('div'); motes.className = 'lv-motes'; motes.setAttribute('aria-hidden', 'true');
        for (let i = 0; i < 16; i++) { const m = document.createElement('i'); m.style.left = `${(i * 37) % 100}%`; m.style.animationDelay = `${(i * 0.61) % 9}s`; m.style.setProperty('--dx', `${((i * 53) % 60) - 30}px`); motes.append(m); }
        const env = document.createElement('div'); env.className = 'lv-env';
        const back = document.createElement('div'); back.className = 'lv-back'; const peek = document.createElement('div'); peek.className = 'lv-peek';
        const front = document.createElement('div'); front.className = 'lv-front'; const flap = document.createElement('div'); flap.className = 'lv-flap';
        const seal = document.createElement('button'); seal.type = 'button'; seal.className = 'lv-seal'; seal.setAttribute('aria-label', 'Лацыг хагалж захидлыг нээх');
        env.append(back, peek, front, flap, seal);
        const hint = document.createElement('p'); hint.className = 'lv-hint'; hint.setAttribute('aria-live', 'polite');
        const paper = document.createElement('article'); paper.className = 'lv-paper'; paper.hidden = true; paper.tabIndex = 0; paper.setAttribute('aria-label', 'Захидлын бичвэр');
        const actions = document.createElement('div'); actions.className = 'lv-actions';
        const skip = document.createElement('button'); skip.type = 'button'; skip.textContent = 'Алгасах';
        const close = document.createElement('button'); close.type = 'button'; close.textContent = 'Захидлыг хаах'; close.hidden = true;
        actions.append(skip, close);
        stage.append(veil, motes, env, hint, paper, actions);
        document.body.appendChild(stage);
        seal.addEventListener('click', () => M.seal());
        skip.addEventListener('click', () => M.skip());
        close.addEventListener('click', () => ctx.finish('done'));
        ui = { style: st, stage, seal, hint, paper, skip, close };
        return ui;
    }
    function showLetter() {
        const P = ui.paper; P.textContent = '';
        const h = document.createElement('h2'); h.textContent = g.him && g.her ? `${g.him} ♥ ${g.her}` : 'Хайрын захидал';
        const sub = document.createElement('p'); sub.className = 'lv-sub'; sub.textContent = 'ЗӨВХӨН ЧАМД';
        P.append(h, sub);
        const paras = letterParagraphs(g.letter);
        if (!paras.length) { const n = document.createElement('p'); n.className = 'lv-none'; n.textContent = 'Энэ захидал хараахан бичигдээгүй байна.'; P.append(n); }
        for (const t of paras) { const p = document.createElement('p'); p.textContent = t; P.append(p); }    // text only, never HTML
        P.hidden = false; P.scrollTop = 0;
        ui.stage.classList.add('reading'); ui.close.hidden = false; ui.skip.hidden = true;
        requestAnimationFrame(() => { P.classList.add('on'); P.focus({ preventScroll: true }); });
        if (env3d) env3d.visible = false;                         // the letter has been taken from the lectern
    }

    // ------------------------------------------------------------------ the activity
    const activity = {
        id: 'letter', label: 'захидлыг нээх', types: ['letter', 'letter_reader'], state: PS.INSPECTING, camera: CAM.OBJECT_INSPECT, distance: 1.35, sound: 'paper', shared: true,
        focus: (a, c) => ({ x: (a.target || a.position).x, y: c.player.pos.y + 1.05, z: (a.target || a.position).z }),
        resolve: (a, c, opts) => (opts && opts.initiator === false ? letterPair(c.anchors, a) || a : a),
        enter: (a, c) => {
            anchor = a.type === 'letter' ? a : letterPair(c.anchors, a) || a;          // the lectern is the letter anchor
            stageLights(true); buildUI();
            if (!c.remote()) c.partnerNear(a);                                     // the companion comes and stands beside
            const solo = !c.remote();
            const id = solo ? Math.random().toString(36).slice(2, 10) : String(c.sharedId || '').toLowerCase();
            document.exitPointerLock?.();
            ui.stage.classList.remove('opening', 'reading', 'on'); ui.paper.hidden = true; ui.paper.classList.remove('on'); ui.close.hidden = true; ui.skip.hidden = false;
            ui.seal.textContent = initial(g.him) && initial(g.her) ? `${initial(g.him)}♥${initial(g.her)}` : '♥';
            ui.stage.hidden = false; requestAnimationFrame(() => ui.stage.classList.add('on')); document.body.classList.add('rs-dining');
            if (!M.begin({ id, solo })) M.begin({ id: Math.random().toString(36).slice(2, 10), solo: true });
            ui.seal.focus({ preventScroll: true });
        },
        update: dt => {
            M.tick();
            if (lights) { level += (0.55 - level) * (1 - Math.exp(-1.5 * dt)); for (const [l, i0] of lights) l.intensity = i0 * level; }
        },
        exit: () => {
            M.close();
            if (ui) { ui.stage.hidden = true; ui.stage.classList.remove('on', 'opening', 'reading'); ui.paper.classList.remove('on'); ui.paper.textContent = ''; }
            stageLights(false); document.body.classList.remove('rs-dining');
            if (!ctx.remote() && ctx.companion.mode === 'still') ctx.companion.mode = 'follow';
        },
        interact: () => { if (M.step === LSTEP.SEALED) M.seal(); else if (M.step === LSTEP.OPENING) M.skip(); },
        back: () => false,
        prompt: () => '',
    };
    return {
        activity, moment: M, get open() { return !!ui && !ui.stage.hidden; },
        tick() {},
        onRemote: d => M.onRemote(d),
        destroy() { ui?.stage.remove(); ui?.style.remove(); ui = null; if (env3d) scene.remove(env3d); env3d = null; },
    };
}

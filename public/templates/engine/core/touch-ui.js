// On-screen game controls for phones and tablets. Pointer events, so each finger is independent:
// left zone = floating joystick (appears where the thumb lands), right zone = look, plus a contextual action
// button, run toggle and small action buttons. Respects safe areas. Drives core/input.js, nothing else.

const CSS = `
.tc{position:fixed;inset:0;pointer-events:none;z-index:5;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.tc-zone{position:absolute;pointer-events:auto;touch-action:none}
.tc-move{left:0;bottom:0;width:45%;height:62%}
.tc-look{right:0;top:0;width:55%;height:100%}
.tc-joy{position:absolute;width:120px;height:120px;margin:-60px 0 0 -60px;border-radius:50%;border:2px solid rgba(255,255,255,.45);
  background:rgba(0,0,0,.18);display:none;pointer-events:none}
.tc-knob{position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;background:rgba(255,255,255,.75)}
.tc-joy.run{border-color:#ffd60a}.tc-joy.run .tc-knob{background:#ffd60a}
.tc-hint{position:absolute;left:calc(24px + env(safe-area-inset-left));bottom:calc(28px + env(safe-area-inset-bottom));width:96px;height:96px;
  border-radius:50%;border:2px dashed rgba(255,255,255,.28);pointer-events:none}
.tc-btns{position:absolute;right:calc(14px + env(safe-area-inset-right));bottom:calc(18px + env(safe-area-inset-bottom));display:grid;
  grid-template-columns:auto auto;gap:10px;align-items:end;justify-items:end;pointer-events:none}
.tc-b{pointer-events:auto;touch-action:none;min-width:52px;min-height:52px;border-radius:26px;border:0;font:600 13px/1.1 system-ui,sans-serif;
  color:#fff;background:rgba(20,12,18,.62);padding:6px 10px;box-shadow:0 2px 8px rgba(0,0,0,.35)}
.tc-b[aria-pressed=true]{background:#ffd60a;color:#000}
.tc-act{position:absolute;right:0;bottom:0;min-width:120px;min-height:64px;border-radius:32px;background:#e85d8f;font-size:15px;white-space:nowrap;max-width:calc(100vw - 150px);overflow:hidden;text-overflow:ellipsis}
.tc-btns:has(.tc-act:not([hidden])){padding-bottom:74px}
.tc-act[hidden]{display:none}
.tc-b:focus-visible{outline:2px solid #ffd60a;outline-offset:2px}
`;

const cap = (el, e) => { try { el.setPointerCapture(e.pointerId); } catch { /* synthetic or already released pointer */ } };

export class TouchControls {
    /** @param {import('./input.js').Input} input @param {{ root?: HTMLElement, onAction?: (id:string)=>void }} [o] */
    constructor(input, o = {}) {
        this.input = input; this.onAction = o.onAction || (id => input.press(id));
        const doc = (o.root || document.body).ownerDocument;
        if (!doc.getElementById('tc-css')) { const st = doc.createElement('style'); st.id = 'tc-css'; st.textContent = CSS; doc.head.appendChild(st); }
        const el = this.el = doc.createElement('div'); el.className = 'tc';
        el.innerHTML = `<div class="tc-zone tc-look"></div><div class="tc-zone tc-move"></div><div class="tc-hint" aria-hidden="true"></div>
          <div class="tc-joy" aria-hidden="true"><div class="tc-knob"></div></div>
          <div class="tc-btns">
            <button class="tc-b" data-a="hold" type="button">Гар</button><button class="tc-b" data-a="pair" type="button">Тэврэх</button>
            <button class="tc-b" data-a="photo" type="button">Зураг</button><button class="tc-b" data-a="back" type="button">Буцах</button><button class="tc-b" data-run type="button" aria-pressed="false">Гүйх</button>
            <button class="tc-b tc-act" data-a="interact" type="button" hidden></button>
          </div>`;
        (o.root || doc.body).appendChild(el);
        this.joyEl = el.querySelector('.tc-joy'); this.knob = el.querySelector('.tc-knob'); this.act = el.querySelector('.tc-act');
        this.hint = el.querySelector('.tc-hint');
        const R = input.joyRadius;
        const move = el.querySelector('.tc-move'), look = el.querySelector('.tc-look');
        const looks = new Map();
        move.addEventListener('pointerdown', e => {
            if (input.joy) return;
            cap(move, e); input.joyStart(e.pointerId, e.clientX, e.clientY);
            Object.assign(this.joyEl.style, { display: 'block', left: e.clientX + 'px', top: e.clientY + 'px' }); this.hint.style.display = 'none';
            e.preventDefault();
        });
        move.addEventListener('pointermove', e => {
            if (!input.joy || input.joy.id !== e.pointerId) return;
            input.joyMove(e.pointerId, e.clientX, e.clientY);
            const dx = e.clientX - input.joy.x0, dy = e.clientY - input.joy.y0, L = Math.hypot(dx, dy), k = L > R ? R / L : 1;
            this.knob.style.transform = `translate(${dx * k}px,${dy * k}px)`;
            this.joyEl.classList.toggle('run', input.run);
        });
        const endMove = e => { if (input.joy && input.joy.id === e.pointerId) { input.joyEnd(e.pointerId); this.joyEl.style.display = 'none'; this.knob.style.transform = ''; this.hint.style.display = ''; } };
        for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) move.addEventListener(t, endMove);
        look.addEventListener('pointerdown', e => { cap(look, e); looks.set(e.pointerId, { x: e.clientX, y: e.clientY }); e.preventDefault(); });
        look.addEventListener('pointermove', e => {
            const p = looks.get(e.pointerId); if (!p) return;
            input.lookPixels(e.clientX - p.x, e.clientY - p.y); p.x = e.clientX; p.y = e.clientY;
        });
        for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) look.addEventListener(t, e => looks.delete(e.pointerId));
        for (const b of el.querySelectorAll('[data-a]')) b.addEventListener('click', () => this.onAction(b.dataset.a));
        const run = el.querySelector('[data-run]');
        run.addEventListener('click', () => { input.runToggle = !input.runToggle; run.setAttribute('aria-pressed', String(input.runToggle)); });
        // input cancellation: a phone call, app switch or rotation drops every finger
        this._cancel = () => { input.joyEnd(null); looks.clear(); this.joyEl.style.display = 'none'; this.hint.style.display = ''; };
        doc.addEventListener('visibilitychange', this._cancel); addEventListener('orientationchange', this._cancel);
        this.runBtn = run;
    }
    /** Contextual action button: label = current prompt, hidden when there is nothing to do. */
    setPrompt(text) {
        const label = text ? text.replace(/^E(\s*\/\s*Esc)?\s*—\s*/, '') : '';
        const show = !!text && /^E/.test(text);
        if (this.act.hidden === !show && this.act.textContent === label) return;
        this.act.hidden = !show; this.act.textContent = label;
        if (!this.input.runToggle) this.runBtn.setAttribute('aria-pressed', 'false');
    }
    dispose() { this.el.remove(); }
}

/** Phones and tablets, or ?touch=1 for testing on desktop. */
export const wantsTouchUI = (win = globalThis.window) => new URLSearchParams(win.location.search).has('touch') || win.matchMedia('(pointer: coarse)').matches;

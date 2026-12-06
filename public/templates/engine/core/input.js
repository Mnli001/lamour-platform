// Keyboard + mouse (pointer lock) + touch (left-half joystick, right-half look).
// State is plain data; attach() wires DOM events. Node tests can drive keyDown/keyUp directly.

const MOVE_KEYS = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };

/** Keys that fire a one-shot action on press (not on auto-repeat). */
const ONE_SHOT = { KeyE: 'interact', Escape: 'back', KeyH: 'hold', KeyC: 'pair', KeyP: 'photo' };

export class Input {
    constructor(o = {}) {
        this.keys = new Set();
        this.lookDX = 0; this.lookDY = 0;     // radians, consumed each frame
        this.mouseSens = o.mouseSens || 0.0022;
        this.touchSens = o.touchSens || 0.005;
        this.joy = null;                       // { id, x0, y0, x, y }
        this.lookTouch = null;                 // { id, x, y }
        this.joyRadius = o.joyRadius || 60;
        this.pressed = new Set();              // one-shot actions (e.g. 'interact')
        this.runToggle = false;                // mobile run button
        this.sensitivity = 1;                  // settings multiplier for mouse and touch look
        this._off = [];
    }
    keyDown(code) {
        if (!this.keys.has(code) && ONE_SHOT[code]) this.pressed.add(ONE_SHOT[code]);
        this.keys.add(code);
    }
    keyUp(code) { this.keys.delete(code); }
    /** Movement axes, x = strafe right, z = forward, length <= 1. */
    axes() {
        let x = 0, z = 0;
        for (const k of this.keys) { const m = MOVE_KEYS[k]; if (m) { x += m[0]; z += m[1]; } }
        if (this.joy) { x += (this.joy.x - this.joy.x0) / this.joyRadius; z -= (this.joy.y - this.joy.y0) / this.joyRadius; }
        const L = Math.hypot(x, z);
        return L > 1 ? { x: x / L, z: z / L } : { x, z };
    }
    get run() { return this.runToggle || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || (this.joy ? Math.hypot(this.joy.x - this.joy.x0, this.joy.y - this.joy.y0) > this.joyRadius * 1.15 : false); }
    consumeLook() { const r = { dx: this.lookDX * this.sensitivity, dy: this.lookDY * this.sensitivity }; this.lookDX = this.lookDY = 0; return r; }
    // ---- on-screen controls (core/touch-ui.js) drive these; pixels in, normalised/radians out
    joyStart(id, x, y) { this.joy = { id, x0: x, y0: y, x, y }; }
    joyMove(id, x, y) { if (this.joy && this.joy.id === id) { this.joy.x = x; this.joy.y = y; } }
    joyEnd(id) { if (!this.joy || id == null || this.joy.id === id) this.joy = null; }
    lookPixels(dx, dy) { this.lookDX -= dx * this.touchSens; this.lookDY -= dy * this.touchSens; }
    press(action) { this.pressed.add(action); }
    consume(action) { const had = this.pressed.has(action); this.pressed.delete(action); return had; }
    clear() { this.keys.clear(); this.joy = this.lookTouch = null; this.lookDX = this.lookDY = 0; this.runToggle = false; }

    /** Wire DOM events on a canvas. Returns a detach function. */
    attach(el, win = globalThis.window, o = {}) {
        const doc = el.ownerDocument;
        const on = (t, ev, fn, opt) => { t.addEventListener(ev, fn, opt); this._off.push(() => t.removeEventListener(ev, fn, opt)); };
        const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target && e.target.tagName);
        // Ctrl alone (pressed and released with no other key, so Ctrl+Z etc. still work) locks or frees the mouse
        let ctrlSolo = false;
        on(win, 'keydown', e => { ctrlSolo = /^Control/.test(e.code) && !e.repeat ? true : /^Control/.test(e.code) && ctrlSolo; if (!typing(e)) this.keyDown(e.code); });
        on(win, 'keyup', e => {
            this.keyUp(e.code);
            if (!/^Control/.test(e.code) || !ctrlSolo || typing(e)) return; ctrlSolo = false;
            if (doc.pointerLockElement === el) doc.exitPointerLock(); else el.requestPointerLock?.()?.catch?.(() => {});
        });
        on(win, 'blur', () => this.clear());
        on(doc, 'visibilitychange', () => { if (doc.hidden) this.clear(); });   // no stuck keys after a tab switch
        on(el, 'mousedown', () => { ctrlSolo = false; });
        // mouse look: locked pointer (Ctrl), or dragging over the game with a held button; a free mouse alone never turns the view
        on(doc, 'mousemove', e => {
            if (doc.pointerLockElement !== el && !(e.target === el && e.buttons)) return;
            this.lookDX -= e.movementX * this.mouseSens; this.lookDY -= e.movementY * this.mouseSens;
        });
        if (o.touch === false) return () => { this._off.splice(0).forEach(f => f()); };   // touch-ui.js owns touch
        on(el, 'touchstart', e => {
            for (const t of e.changedTouches) {
                if (t.clientX < el.clientWidth / 2 && !this.joy) this.joy = { id: t.identifier, x0: t.clientX, y0: t.clientY, x: t.clientX, y: t.clientY };
                else if (!this.lookTouch) this.lookTouch = { id: t.identifier, x: t.clientX, y: t.clientY };
            }
            e.preventDefault();
        }, { passive: false });
        on(el, 'touchmove', e => {
            for (const t of e.changedTouches) {
                if (this.joy && t.identifier === this.joy.id) { this.joy.x = t.clientX; this.joy.y = t.clientY; }
                else if (this.lookTouch && t.identifier === this.lookTouch.id) {
                    this.lookDX -= (t.clientX - this.lookTouch.x) * this.touchSens; this.lookDY -= (t.clientY - this.lookTouch.y) * this.touchSens;
                    this.lookTouch.x = t.clientX; this.lookTouch.y = t.clientY;
                }
            }
            e.preventDefault();
        }, { passive: false });
        const end = e => { for (const t of e.changedTouches) { if (this.joy && t.identifier === this.joy.id) this.joy = null; if (this.lookTouch && t.identifier === this.lookTouch.id) this.lookTouch = null; } };
        on(el, 'touchend', end); on(el, 'touchcancel', end);
        return () => { this._off.splice(0).forEach(f => f()); };
    }
}

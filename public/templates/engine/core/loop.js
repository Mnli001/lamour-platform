// Game loop: fixed-step simulation, variable-rate presentation, explicit lifecycle.
// Order each frame: input -> fixed steps (movement, collision, gameplay) -> late (animation, network, camera) -> render.
// Pure scheduling: no DOM needed, so node tests drive it with tick(now).

export const LIFE = Object.freeze({ INIT: 'INIT', LOADING: 'LOADING', RUNNING: 'RUNNING', PAUSED: 'PAUSED', DISPOSED: 'DISPOSED' });

export class GameLoop {
    /**
     * @param {{ step?: number, maxFrame?: number, maxSteps?: number,
     *   input?: (dt:number)=>void, fixed?: (h:number)=>void, late?: (dt:number, alpha:number)=>void, render?: (dt:number)=>void }} o
     * step: fixed simulation step (s). maxFrame: longest frame we accept (tab switch, debugger) before clamping.
     */
    constructor(o = {}) {
        this.step = o.step || 1 / 60;
        this.maxFrame = o.maxFrame || 0.1;
        this.maxSteps = o.maxSteps || 6;
        this.hooks = { input: o.input, fixed: o.fixed, late: o.late, render: o.render };
        this.state = LIFE.INIT;
        this.acc = 0; this.last = null; this.time = 0; this.frames = 0; this.steps = 0;
        this.frameMs = 0;                       // smoothed CPU time of one frame, ms
        this._raf = null; this._off = null;
    }
    setLoading() { if (this.state === LIFE.INIT) this.state = LIFE.LOADING; }
    start() { if (this.state === LIFE.DISPOSED) return; this.state = LIFE.RUNNING; this.last = null; }
    pause() { if (this.state === LIFE.RUNNING) this.state = LIFE.PAUSED; }
    /** After a pause the first frame starts fresh: no catch-up burst. */
    resume() { if (this.state === LIFE.PAUSED) { this.state = LIFE.RUNNING; this.last = null; this.acc = 0; } }

    /** One frame at timestamp `now` (ms). Returns the number of fixed steps run. */
    tick(now) {
        if (this.state !== LIFE.RUNNING) { this.last = now; return 0; }
        const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
        let dt = this.last == null ? this.step : (now - this.last) / 1000;
        this.last = now;
        if (!Number.isFinite(dt) || dt < 0) dt = 0;
        dt = Math.min(dt, this.maxFrame);       // long stalls are dropped, not simulated
        const h = this.hooks;
        h.input?.(dt);
        this.acc += dt;
        let n = 0;
        while (this.acc >= this.step && n < this.maxSteps) { h.fixed?.(this.step); this.acc -= this.step; n++; }
        if (n === this.maxSteps) this.acc = 0;  // spiral-of-death guard
        this.time += dt; this.frames++; this.steps += n;
        h.late?.(dt, this.acc / this.step);
        h.render?.(dt);
        if (t0) this.frameMs += ((performance.now() - t0) - this.frameMs) * 0.1;
        return n;
    }

    /** Browser driver: requestAnimationFrame + pause while the tab is hidden. */
    run(win = globalThis.window) {
        this.start();
        const doc = win.document;
        const vis = () => (doc.hidden ? this.pause() : this.resume());
        doc.addEventListener('visibilitychange', vis);
        const loop = now => { if (this.state === LIFE.DISPOSED) return; this.tick(now); this._raf = win.requestAnimationFrame(loop); };
        this._raf = win.requestAnimationFrame(loop);
        this._off = () => { doc.removeEventListener('visibilitychange', vis); win.cancelAnimationFrame(this._raf); };
    }
    dispose() { this._off?.(); this.state = LIFE.DISPOSED; }
}

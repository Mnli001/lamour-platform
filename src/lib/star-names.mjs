/* L'AMOUR — names written in stars.
   One canvas, no dependencies. scripts/sync-templates.mjs copies this file into 1d/2d/3d.html (without `export`),
   and the landing hero imports it, so the couple's names look the same everywhere they appear in the sky. */

/**
 * @typedef {{ font?: string, maxStars?: number, reduced?: boolean, maxSize?: number, centerY?: number, padX?: number, star?: () => boolean, onFormed?: () => void }} StarOptions
 * font: CSS family for the lettering. centerY: 0..1 height of the names inside the canvas. maxSize: largest letter size in px.
 */

/** One point on the line of a heart, or of a star for two friends. t goes once round (0..2π); the shape is about 32 wide, and up is minus.
 * @param {number} t @param {boolean} [star] @returns {[number, number]} */
export function skyShape(t, star = false) {
  if (!star) return [16 * Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))];
  const u = ((t / (Math.PI * 2)) % 1 + 1) % 1 * 10, i = Math.floor(u), f = u - i, tip = k => { const r = k % 2 ? 7.4 : 17, a = k * Math.PI / 5; return [Math.sin(a) * r, -Math.cos(a) * r]; }, a = tip(i), b = tip(i + 1);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

/** @param {HTMLCanvasElement} canvas @param {StarOptions} [options] */
export function createStarNames(canvas, options = {}) {
  const ctx = canvas.getContext("2d");
  if (!ctx) { // no drawing here: the evening goes on without the stars
    const none = () => {}, formed = () => setTimeout(() => options.onFormed?.(), 0);
    return { write: formed, heart: none, seed: none, launch: none, burst: none, pause: none, resume: none, destroy: none };
  }
  const font = options.font || 'Georgia, serif';
  const reduced = options.reduced ?? (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a);
  let W = 0, H = 0, dpr = 1, lines = [], layout = [], stars = [], sparks = [], shells = [];
  let raf = 0, last = 0, clock = 0, running = false, dead = false, formedAt = -1, waiting = false, wash = 0, resizeTimer = 0;
  let heart = null; // the heart's shape while the stars stand in one

  /* One soft dot per colour, drawn once and stamped: far cheaper than shadowBlur on every star. */
  const dot = (r, g, b) => {
    const c = document.createElement("canvas"); c.width = c.height = 48;
    const x = c.getContext("2d"), grd = x.createRadialGradient(24, 24, 0, 24, 24, 24);
    grd.addColorStop(0, "rgba(255,255,255,1)"); grd.addColorStop(0.16, `rgba(${r},${g},${b},.9)`);
    grd.addColorStop(0.32, `rgba(${r},${g},${b},.2)`); grd.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = grd; x.fillRect(0, 0, 48, 48); return c;
  };
  const INK = [dot(255, 226, 160), dot(255, 238, 204), dot(255, 203, 128)];
  const FIRE = [dot(255, 214, 130), dot(255, 120, 158), dot(255, 244, 222), dot(255, 160, 190)];

  function measure() {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    dpr = Math.min(window.devicePixelRatio || 1, 2); W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    return true;
  }

  /* Fit the text on one line, or two when that makes it clearly bigger ("Бат &" / "Сараа" on a phone). */
  function fit(x, text) {
    const pad = options.padX ?? Math.max(18, W * 0.06), room = W - pad * 2, top = options.maxSize || Math.min(150, H * 0.42);
    const size = rows => { x.font = `600 100px ${font}`; const w = Math.max(...rows.map(t => x.measureText(t).width), 1); return Math.min(top, room / w * 100, H * 0.8 / (rows.length * 1.02)); };
    const one = [text], parts = text.split(" & ");
    const two = parts.length === 2 ? [parts[0] + " &", parts[1]] : one;
    return size(two) > size(one) * 1.35 ? { rows: two, px: size(two) } : { rows: one, px: size(one) };
  }

  function targets(text) {
    const o = document.createElement("canvas"); o.width = Math.ceil(W); o.height = Math.ceil(H);
    const x = o.getContext("2d", { willReadFrequently: true });
    const { rows, px } = fit(x, text), cy = H * (options.centerY ?? 0.5), lh = px * 0.98;
    x.font = `600 ${px}px ${font}`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = "#fff";
    layout = rows.map((t, i) => ({ t, x: W / 2, y: cy + (i - (rows.length - 1) / 2) * lh, px }));
    for (const l of layout) x.fillText(l.t, l.x, l.y);
    const px4 = x.getImageData(0, 0, o.width, o.height).data, max = options.maxStars || (W < 640 ? 620 : 1300), all = [];
    const step = Math.max(2, Math.round(px / 26));
    for (let yy = 0; yy < o.height; yy += step) for (let xx = 0; xx < o.width; xx += step) if (px4[(yy * o.width + xx) * 4 + 3] > 120) all.push([xx + rnd(-0.5, 0.5) * step * 0.7, yy + rnd(-0.5, 0.5) * step * 0.7]);
    for (let i = all.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [all[i], all[j]] = [all[j], all[i]]; }
    return { pts: all.slice(0, max), px };
  }

  /* A heart of stars: most of them on the line, evenly spaced, the rest thinning out towards the middle. */
  function heartPoints({ centerY = 0.42, size = Math.min(W * 0.52, H * 0.34) } = {}) {
    const star = Boolean(options.star?.()), at = t => { const [x, y] = skyShape(t, star); return [x, star ? y : y - 2.5]; };
    const k = size / 32, line = [], long = [0];
    for (let i = 0; i <= 720; i++) { line.push(at(i / 720 * TAU)); if (i) long.push(long[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])); }
    const n = Math.min(options.maxStars || (W < 640 ? 620 : 1300), Math.round(size * 2.3)), rim = Math.round(n * 0.7), pts = [];
    for (let i = 0, j = 0; i < n; i++) {
      const on = i < rim;
      if (on) while (long[j] < i / rim * long[720]) j++; else j = (Math.random() * 720) | 0;
      const f = on ? rnd(0.985, 1.015) : 1 - Math.random() ** 2 * 0.42;
      pts.push([W / 2 + line[j][0] * k * f, H * centerY + line[j][1] * k * f]);
    }
    for (let i = n - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [pts[i], pts[j]] = [pts[j], pts[i]]; }
    return { pts, px: size / 2.4 };
  }

  function aim(text, shape) {
    const { pts, px } = shape ? heartPoints(shape) : text ? targets(text) : { pts: [], px: 0 };
    if (!text) layout = [];
    const base = Math.max(1, Math.min(2.2, px / 58));
    while (stars.length < pts.length) {
      const a = rnd(0, TAU), far = Math.hypot(W, H) * rnd(0.35, 0.75);
      stars.push({ x: W / 2 + Math.cos(a) * far, y: H / 2 + Math.sin(a) * far * 0.8, vx: 0, vy: 0, a: 0 });
    }
    stars.forEach((s, i) => {
      const p = pts[i];
      s.on = !!p; s.ph = rnd(0, TAU); s.sp = rnd(1.1, 3.2); s.r = base * (Math.random() < 0.05 ? rnd(2, 3.1) : rnd(0.65, 1.2)); s.k = (Math.random() * INK.length) | 0;
      s.sx = s.x; s.sy = s.y; s.t0 = clock + (p ? (p[0] / Math.max(1, W)) * 0.5 + rnd(0, 0.28) : 0); s.d = rnd(0.75, 1.2);
      s.bend = rnd(-1, 1) * Math.min(120, W * 0.12);
      if (p) { s.tx = p[0]; s.ty = p[1]; } else { s.tx = s.x + rnd(-60, 60); s.ty = s.y - rnd(30, 110); }
      if (reduced && p) { s.x = s.tx; s.y = s.ty; s.a = 1; s.t0 = clock - 9; }
    });
    heart = shape || null; formedAt = -1; waiting = !!text; if (reduced && text) { wash = 1; formedAt = clock; waiting = false; }
  }

  function burstAt(x, y, scale = 1, heart = true) {
    if (reduced) return;
    const n = Math.round((W < 640 ? 96 : 150) * Math.min(1.3, scale)), k = (Math.random() * FIRE.length) | 0, k2 = (k + 1) % FIRE.length;
    for (let i = 0; i < n; i++) {
      let vx, vy;
      if (heart) { const t = i / n * TAU, f = rnd(0.94, 1.05), p = skyShape(t, Boolean(options.star?.())); vx = p[0] / 16 * 150 * scale * f; vy = p[1] / 16 * 150 * scale * f; }
      else { const a = rnd(0, TAU), v = 160 * scale * Math.sqrt(Math.random()); vx = Math.cos(a) * v; vy = Math.sin(a) * v; }
      sparks.push({ x, y, vx, vy, t: 0, life: rnd(1.4, 2.4), r: rnd(1.5, 3.1) * (W < 640 ? 0.85 : 1.15), k: i % 4 ? k : k2 });
    }
    sparks.push({ x, y, vx: 0, vy: 0, t: 0, life: 0.5, r: 26 * scale, k }); // the flash
    if (sparks.length > 900) sparks.splice(0, sparks.length - 900);
  }

  function frame(now) {
    raf = 0; if (!running || dead) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; clock += dt;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    let landed = 0, on = 0;
    ctx.globalCompositeOperation = "lighter";
    if (wash > 0.01 && layout.length) { // a faint, solid lettering behind the stars keeps every letter readable
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = `rgba(250,206,128,${(0.5 * wash).toFixed(3)})`;
      ctx.shadowColor = `rgba(255,176,84,${(0.55 * wash).toFixed(3)})`; ctx.shadowBlur = 18 * dpr;
      for (const l of layout) { ctx.font = `600 ${l.px}px ${font}`; ctx.fillText(l.t, l.x, l.y); }
      ctx.shadowBlur = 0; ctx.shadowColor = "transparent";
    }
    for (const s of stars) {
      const u = Math.max(0, Math.min(1, (clock - s.t0) / s.d)), e = 1 - Math.pow(1 - u, 4);
      if (!reduced) { const arc = Math.sin(u * Math.PI) * s.bend; s.x = s.sx + (s.tx - s.sx) * e + arc * 0.35; s.y = s.sy + (s.ty - s.sy) * e - Math.abs(arc) * 0.3; }
      s.a += ((s.on ? 1 : 0) - s.a) * Math.min(1, dt * (s.on ? 5 : 3.4));
      if (s.on) { on++; if (u >= 1) landed++; }
      if (s.a < 0.02) continue;
      const tw = reduced ? 0.9 : 0.66 + 0.34 * Math.sin(clock * s.sp + s.ph), R = s.r * (3 + (1 - e) * 2.4);
      ctx.globalAlpha = s.a * tw; ctx.drawImage(INK[s.k], s.x - R, s.y - R, R * 2, R * 2);
    }
    stars = stars.filter(s => s.on || s.a > 0.02);
    if (waiting && on && landed / on > 0.94) { waiting = false; formedAt = clock; options.onFormed?.(); }
    wash += ((formedAt >= 0 ? 1 : 0) - wash) * Math.min(1, dt * (formedAt >= 0 ? 2.6 : 9));
    for (const s of shells) { s.t += dt; if (s.t >= s.d) { burstAt(s.x, s.y, s.s, s.h); s.done = true; } else if (s.t > 0) { const u = s.t / s.d, y = H + (s.y - H) * (1 - Math.pow(1 - u, 2)); ctx.globalAlpha = 0.9; ctx.drawImage(FIRE[0], s.x - 5, y - 5, 10, 10); ctx.globalAlpha = 0.3; ctx.drawImage(FIRE[0], s.x - 3, y + 4, 6, 22); } }
    shells = shells.filter(s => !s.done);
    for (const p of sparks) {
      p.t += dt; const u = p.t / p.life; if (u >= 1) continue;
      const drag = Math.exp(-1.9 * dt); p.vx *= drag; p.vy = p.vy * drag + 26 * dt; p.x += p.vx * dt * 1.6; p.y += p.vy * dt * 1.6;
      const R = p.r * 3 * (1 - u * 0.5); ctx.globalAlpha = Math.pow(1 - u, 1.4) * (u > 0.55 ? 0.55 + 0.45 * Math.random() : 1); ctx.drawImage(FIRE[p.k], p.x - R, p.y - R, R * 2, R * 2);
    }
    sparks = sparks.filter(p => p.t < p.life);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    if (reduced && !sparks.length) { running = false; return; }
    raf = requestAnimationFrame(frame);
  }
  const start = () => { if (dead || running) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); };
  const stop = () => { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; };
  const redraw = () => { if (!measure()) return; aim(heart ? "" : lines[0] || "", heart); start(); };
  const onResize = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (Math.abs(canvas.getBoundingClientRect().width - W) > 1 || Math.abs(canvas.getBoundingClientRect().height - H) > 90) redraw(); }, 160); };
  const onVis = () => { if (document.hidden) stop(); else if (!paused) start(); };
  let paused = false;
  addEventListener("resize", onResize); document.addEventListener("visibilitychange", onVis);

  return {
    /** Write a line in the sky; the stars already there fly to their new places. Empty clears it. */
    write(text) { lines = [String(text || "").trim()]; if (!W && !measure()) return; aim(lines[0]); start(); },
    /** The same stars fly into a heart; new ones join when there are too few. centerY is 0..1, size is its width in px.
     * @param {{ centerY?: number, size?: number }} [shape] */
    heart(shape = {}) { lines = [""]; if (dead || (!W && !measure())) return; aim("", shape); start(); },
    /** n more stars at x, y (0..1): what is left of a photo. They drift until the next heart() or write(). */
    seed(x, y, n = 46) {
      if (reduced || dead || (!W && !measure())) return;
      const room = (options.maxStars || (W < 640 ? 620 : 1300)) - stars.length, wide = Math.min(34, W * 0.06);
      for (let i = Math.min(n, room); i > 0; i--) {
        const sx = x * W + rnd(-wide, wide), sy = y * H + rnd(-wide, wide) * 0.8;
        stars.push({ x: sx, y: sy, sx, sy, tx: sx + rnd(-46, 46), ty: sy - rnd(6, 74), vx: 0, vy: 0, a: 0, on: true, ph: rnd(0, TAU), sp: rnd(1.1, 3.2), r: rnd(0.8, 1.5), k: (Math.random() * INK.length) | 0, t0: clock, d: rnd(3.5, 6), bend: rnd(-14, 14) });
      }
      start();
    },
    /** Fireworks that rise from the bottom of the canvas. x and y are 0..1. */
    launch(x, y, { delay = 0, scale = 1, heart = true } = {}) { if (reduced || dead) return; if (!W) measure(); shells.push({ x: x * W, y: y * H, t: -delay, d: rnd(0.65, 0.85), s: scale, h: heart }); start(); },
    burst(x, y, scale = 1, heart = true) { if (dead) return; burstAt(x * W, y * H, scale, heart); start(); },
    pause() { paused = true; stop(); },
    resume() { paused = false; if (!document.hidden) start(); },
    destroy() { dead = true; stop(); clearTimeout(resizeTimer); removeEventListener("resize", onResize); document.removeEventListener("visibilitychange", onVis); stars = []; sparks = []; shells = []; }
  };
}

/** The names as they are written in the sky, trimmed so a very long pair still fits. */
export function starLabel(him, her) {
  const cut = s => { const t = [...String(s || "").trim()]; return t.length > 24 ? t.slice(0, 23).join("") + "…" : t.join(""); }; // «Номин-Эрдэнэцэцэг» stays whole
  return [cut(him), cut(her)].filter(Boolean).join(" & ");
}

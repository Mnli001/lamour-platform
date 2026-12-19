// 01A: camera at the end of the shared hot-cocoa moment in the Winter date.
//   node audit-v3.mjs --phase DATE --run 01A --set after --raw --script scripts/audit/fd-cocoa.mjs [--size 1366x768] [--mobile --size 390x844]
//   options: --metrics-only (no images), --walk (walk there instead of "Шууд очих"), --tp (3rd-person camera), --role her, --turn (drag the view during the hand-back)
// Every frame of the camera is recorded in the page (rAF), so a one-frame cut cannot hide between samples.
import { until, enterFree } from './fd-common.mjs';

const REC = `
  const V = A.camera.position.constructor, d = new V(), hd = new V(), hp = new V();
  const vis = X => { const p = (X.head ? X.head.getWorldPosition(hp) : hp.copy(X.root.position).setY(1.55)).project(A.camera); return Math.abs(p.x) < .95 && Math.abs(p.y) < .95 && p.z < 1; };
  window.__rec = { on: true, f: [] }; const fade = document.getElementById('fade');
  const loop = () => {
    if (!__rec.on) return;
    const c = A.camera, mp = A.me.root.position, pp = A.partner.root.position; c.getWorldDirection(d);
    const dxz = P => Math.hypot(c.position.x - P.x, c.position.z - P.z);
    let wall = 0; // how far the camera sits behind something solid, seen from the player's head (3rd person only)
    if (!A.Cam.isFP()) { hd.set(mp.x, 1.42, mp.z); const to = c.position.clone().sub(hd), L = to.length(); if (L > .7) wall = Math.max(0, L - .35 - A.camCollide(hd, to.normalize(), L)); }
    __rec.f.push([performance.now(), c.position.x, c.position.y, c.position.z, d.x, d.y, d.z, c.fov, A.Cam.fp ? 1 : 0, A.Cocoa3D.on ? 1 : 0, A.Cam.hand ? 1 : 0,
      c.position.y < 1.95 ? dxz(pp) : 9, A.me.root.visible && c.position.y < 1.95 ? dxz(mp) : 9, wall, vis(A.HIM) ? 1 : 0, vis(A.HER) ? 1 : 0, A.Cam.yaw, +getComputedStyle(fade).opacity]);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop); return true;`;
// distance to the first solid thing straight ahead (under 3 m = the view ends on a board, fence or wall) (props smaller than 0.25 m and characters ignored)
const SIGHT = `
  const c = A.camera, d = new c.position.constructor(); c.getWorldDirection(d);
  const rc = new THREE.Raycaster(c.position.clone(), d, 0.05, 8); rc.camera = c;
  const shown = o => { for (; o; o = o.parent) { if (!o.visible) return false; if (o === A.HIM.root || o === A.HER.root) return false; } return true; };
  const big = o => { const g = o.geometry; if (!g) return false; if (!g.boundingSphere) g.computeBoundingSphere(); return g.boundingSphere && g.boundingSphere.radius >= .25; };
  const hit = rc.intersectObjects(A.scene.children, true).find(h => h.object.isMesh && !h.object.isInstancedMesh && shown(h.object) && big(h.object)
    && !(h.object.material && h.object.material.transparent && h.object.material.opacity < .5));
  return hit ? { d: +hit.distance.toFixed(2), name: hit.object.name || hit.object.parent?.name || hit.object.type } : { d: 8 };`;

export default async function (c) {
  const { ev, wait, arg, cdp, W, H, MOBILE } = c, out = { taps: [], shots: {}, sight: {} };
  const shot = arg('metrics-only') ? async () => {} : c.shot;
  const timings = arg('metrics-only') ? (out.samples = {}) : out.shots;
  let step = 'start';
  const tap = async sel => { try { return await c.tap(sel); } catch (e) {
    const st = await ev(`const g = document.getElementById('date-guide'); return { hidden: g.hidden, copy: document.getElementById('date-copy').textContent, cocoa: A.Cocoa3D.on, walking: A.WinterDate.walking(), idx: A.WinterDate.index, guide: !!A.Guide.auto };`);
    throw new Error(`${e.message} (step ${step}, ${JSON.stringify(st)})`); } };
  out.taps.push(...await enterFree(c, arg('role', 'him')));
  if (arg('tp', false)) await ev(`if (A.Cam.fp) A.Cam.toggleFP();`);
  await until(ev, wait, `!document.getElementById('date-guide').hidden && document.getElementById('date-next').getBoundingClientRect().width > 0`, 20000);
  step = 'date-start'; out.taps.push(['date-start', await tap('#date-next')]);
  await until(ev, wait, `window.__AUDIT.WinterDate.walking()`, 8000);
  if (arg('walk', false)) await until(ev, wait, `!window.__AUDIT.WinterDate.walking() && window.__AUDIT.WinterDate.nearby()`, 120000, 250);
  else { await until(ev, wait, `document.getElementById('date-next').getBoundingClientRect().width > 0`, 6000); step = 'skip-walk'; out.taps.push(['skip-walk', await tap('#date-next')]); await until(ev, wait, `!window.__AUDIT.WinterDate.walking() && window.__AUDIT.WinterDate.nearby()`, 10000); }
  await wait(1500);
  await shot('a0-arrive');
  await until(ev, wait, `!document.getElementById('date-guide').hidden`, 6000);
  step = 'cocoa'; out.taps.push(['cocoa', await tap('#date-next')]);
  await until(ev, wait, `window.__AUDIT.Cocoa3D.on`, 5000);
  await ev(REC);
  const marks = [[-0.5, 'b-0.5'], [0, 'b+0'], [0.25, 'b+0.25'], [0.7, 'b+0.7'], [1.5, 'b+1.5'], [3, 'b+3']];
  let mi = 0, endAt = null; const t0 = Date.now();
  while (Date.now() - t0 < 60000 && mi < marks.length) {
    const s = await ev(`return { on: A.Cocoa3D.on, t: A.Cocoa3D.t };`);
    if (mi === 0) { if (s.on && s.t <= 0.5) await shot(marks[mi++][1]); else await wait(40); continue; }
    if (!s.on && endAt === null) endAt = Date.now();
    if (endAt === null) { await wait(30); continue; }
    const since = Date.now() - endAt;
    if (since >= marks[mi][0] * 1000) {
      if (mi === 2 && arg('turn', false)) { // the player drags the view right while the camera is being handed back
        const x0 = W * 0.62, y0 = H * 0.42;
        out.dragAt = await ev(`const h = document.elementFromPoint(${x0}, ${y0}); return { hit: h && (h.id || h.tagName), yaw: A.Cam.yaw, lock: document.pointerLockElement ? 1 : 0 };`);
        if (MOBILE) {
          await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
          for (let k = 1; k <= 6; k++) { await cdp('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + k * 25, y: y0 }] }); await wait(50); }
          await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        } else {
          await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: y0, button: 'left', clickCount: 1 });
          for (let k = 1; k <= 6; k++) { await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + k * 25, y: y0, button: 'left', buttons: 1 }); await wait(50); } // a hand drag, ~300 ms
          await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x0 + 150, y: y0, button: 'left', clickCount: 1 });
        }
        out.turnedAt = Date.now() - endAt; out.dragAt.after = await ev(`return A.Cam.yaw;`);
      }
      timings[marks[mi][1]] = since; await shot(marks[mi][1]);
      if (marks[mi][0] >= 0.7) out.sight[marks[mi][1]] = await ev(SIGHT);
      mi++;
    } else await wait(25);
  }
  const R = await ev(`__rec.on = false; return __rec.f;`);
  const missing = marks.slice(mi).map(m => m[1]);
  out.dateIndex = await ev(`return A.WinterDate.index;`);
  await until(ev, wait, `!document.getElementById('date-guide').hidden`, 6000).catch(() => {});
  out.nextLabel = await ev(`return document.getElementById('date-copy').textContent + ' | ' + document.getElementById('date-progress').textContent;`);
  step = 'next-stop'; out.taps.push(['next-stop', await tap('#date-next')]);
  await wait(700);
  out.nextWalking = await ev(`return A.WinterDate.walking() && A.Guide.tgt.key;`);

  // per-frame analysis around the end of the scene
  const iEnd = R.findIndex((f, i) => i > 0 && R[i - 1][9] === 1 && f[9] === 0);
  const bad = [];
  if (missing.length) bad.push('missing shots ' + missing.join(','));
  if (iEnd < 0) { bad.push('scene end not recorded'); out.tail = R.slice(-5); out.cocoaT = await ev(`return [A.Cocoa3D.on, A.Cocoa3D.t];`); }
  else {
    const tEnd = R[iEnd][0], win = R.filter(f => f[0] >= tEnd - 500 && f[0] <= tEnd + 3000);
    let covered = 0, jump = 0, turn = 0, fov = [99, 0], dP = 9, dM = 9, wall = 0;
    win.forEach((f, i) => {
      fov = [Math.min(fov[0], f[7]), Math.max(fov[1], f[7])]; dP = Math.min(dP, f[11]); dM = Math.min(dM, f[12]); wall = Math.max(wall, f[13]);
      if (!i) return; const g = win[i - 1];
      if (f[17] > .9 || g[17] > .9) { covered++; return; } // a change under the full fade is a hidden cut, not a jump
      jump = Math.max(jump, Math.hypot(f[1] - g[1], f[2] - g[2], f[3] - g[3]));
      turn = Math.max(turn, Math.acos(Math.min(1, f[4] * g[4] + f[5] * g[5] + f[6] * g[6])));
    });
    const before = R[Math.max(0, R.findIndex(f => f[0] >= tEnd - 500))];
    out.frames = { n: win.length, fps: +(win.length / 3.5).toFixed(1), jumpMax: +jump.toFixed(2), turnMax: +turn.toFixed(2), fov, partnerMin: +dP.toFixed(2), meMin: +dM.toFixed(2), wallMax: +wall.toFixed(2),
      coupleBefore: before[14] + before[15], fpAfter: R.at(-1)[8], fpBefore: R[0][8], handFrames: win.filter(f => f[10]).length, covered, yawEnd: +R[iEnd][16].toFixed(3), yawLast: +R.at(-1)[16].toFixed(3),
      // yaw on the first frame the player owns the camera again (later the follow camera's own wall-avoid may still turn it)
      yawHanded: +(R.find((f, i) => i > iEnd && !f[10]) || R.at(-1))[16].toFixed(3) };
    out.rec = win.map(f => f.map(v => +(+v).toFixed(3))); // every frame of the window, for the report
    const F = out.frames;
    if (F.jumpMax > 0.8) bad.push('camera cut ' + F.jumpMax + ' m in one frame');
    if (F.turnMax > 0.8) bad.push('view flipped ' + F.turnMax + ' rad in one frame');
    if (F.fov[1] - F.fov[0] > 0.5) bad.push('fov moved ' + F.fov);
    if (F.partnerMin < 0.28 || F.meMin < 0.28) bad.push(`camera inside a character (partner ${F.partnerMin}, me ${F.meMin})`);
    if (F.wallMax > 0.15) bad.push('camera behind a wall by ' + F.wallMax + ' m');
    if (F.coupleBefore < 2) bad.push('couple not both in frame before the end');
    if (F.fpAfter !== F.fpBefore) bad.push('1st/3rd-person choice changed');
    if (arg('turn', false) && Math.abs(F.yawHanded - F.yawEnd) < 0.4) bad.push('drag during hand-back was overwritten (yaw ' + F.yawEnd + ' -> ' + F.yawHanded + ')');
  }
  for (const [k, s] of Object.entries(out.sight)) if (s.d < 3) bad.push(`view blocked at ${k} by ${s.name} ${s.d} m`);
  if (out.dateIndex !== 1) bad.push('date index ' + out.dateIndex + ' (want 1)');
  if (out.nextWalking !== 'roses') bad.push('next tap did not start the walk to roses: ' + out.nextWalking);
  out.status = bad.length ? 'FAIL' : 'PASS'; out.why = bad.join('; ');
  return out;
}

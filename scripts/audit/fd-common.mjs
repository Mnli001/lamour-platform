// Shared steps for the first-date scenario scripts (run through audit-v3.mjs --raw --script ...).
// Every step taps the visible button the player would tap; direct function calls are only used to read state.
export async function until(ev, wait, expr, ms = 20000, step = 100) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await ev(`return !!(${expr});`)) return Date.now() - t0; await wait(step); }
  throw new Error('timeout waiting for ' + expr.slice(0, 120));
}
// Free date from the title screen: pick a role, enter, skip the opening, close the guide card.
export async function enterFree(c, role = 'him') {
  const { ev, wait, tap } = c, taps = [];
  // the loading veil fades out over the title; wait until the role button is the element under its own centre
  await until(ev, wait, `(() => { const e = document.getElementById('role-${role}'), q = e.getBoundingClientRect(), h = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return h && e.contains(h); })()`, 20000);
  taps.push(['role', await tap('#role-' + role)]);
  taps.push(['enter', await tap('#btn-enter')]);
  await until(ev, wait, `document.getElementById('ic-skip')?.offsetParent || (window.__AUDIT.me && !window.__AUDIT.IntroCine.on && document.body.classList.contains('playing'))`, 30000);
  if (await ev(`return !!document.getElementById('ic-skip')?.offsetParent;`)) taps.push(['skip', await tap('#ic-skip')]);
  await until(ev, wait, `!window.__AUDIT.IntroCine.on && document.body.classList.contains('playing')`, 30000);
  await wait(1200);
  if (await ev(`return !!document.getElementById('gd-close')?.offsetParent;`)) taps.push(['guide-close', await tap('#gd-close')]);
  await wait(400);
  return taps;
}
// Camera/scene state for one frame.
export const CAM_STATE = `const c = A.camera, d = new c.position.constructor();
  const head = X => X.head ? X.head.getWorldPosition(new c.position.constructor()) : X.root.position.clone().setY(1.55);
  const vis = X => { const p = head(X).project(c); return Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.95 && p.z < 1; };
  return { t: +performance.now().toFixed(0), cam: c.position.toArray().map(v => +v.toFixed(2)), look: A.Cam.look.toArray().map(v => +v.toFixed(2)),
    fov: +c.fov.toFixed(2), fp: A.Cam.isFP(), mode: A.Cam.mode, yaw: +A.Cam.yaw.toFixed(3), cocoa: A.Cocoa3D.on, ct: +A.Cocoa3D.t.toFixed(2),
    himIn: vis(A.HIM), herIn: vis(A.HER), date: A.WinterDate?.index, me: [A.me.root.position.x, A.me.root.position.z].map(v => +v.toFixed(2)) };`;

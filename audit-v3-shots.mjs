// L'AMOUR 3D V3 — fixed, repeatable camera list (Phase 0 step 4). Coordinates come from walkable()/roomAt()
// in public/templates/3d.html (see docs/3D-V3-P00-MAP.md). A zone yields 4 side views, one top view and
// one player eye-level view, so every phase can shoot identical before/after frames.
//   cam:    [px, py, pz, lx, ly, lz]  fixed camera through window.__CAM (no collision, no smoothing)
//   follow: [x, z, yaw, pitch, dist]  player teleported, normal follow camera (what a player sees)
export const ZONES = {
  approach:   { c: [0, 45],     r: 10, h: 1.2, out: true,  eye: [0, 52, 0] },
  forecourt:  { c: [0, 31],     r: 8,  h: 2.5, out: true,  d: 3.2,  eye: [0, 34.5, 0] },
  restaurant: { c: [0, 19],     r: 7,  h: 1.2, out: false, ceil: 5.3, eye: [0, 25.2, 0] },
  rotunda:    { c: [0, 0],      r: 9,  h: 2.0, out: false, ceil: 8.2, eye: [0, 8.6, 0] },
  east:       { c: [20, 0],     r: 7.5, h: 1.6, out: false, ceil: 7.1, eye: [12.6, 0, -Math.PI / 2] },
  west:       { c: [-20, 0],    r: 7.5, h: 1.6, out: false, ceil: 7.1, eye: [-12.6, 0, Math.PI / 2] },
  terrace:    { c: [0, -19],    r: 7,  h: 1.6, out: true,  eye: [0, -12.8, 0] },
  garden:     { c: [-24, -23],  r: 12, h: 1.4, out: true,  d: 12.5,  eye: [-11.5, -20, Math.PI / 2] },
  lake:       { c: [27, -25],   r: 15, h: 0.8, out: true,  d: 12.5,  eye: [11.5, -20, -Math.PI / 2] },
  park:       { c: [30, -50],   r: 11, h: 2.5, out: true,  eye: [24, -42.5, 0.6] },
  gazebo:     { c: [-25, -48],  r: 6,  h: 2.0, out: true,  eye: [-25, -39, 0] },
  lookout:    { c: [70, -25],   r: 6,  h: 1.0, out: true,  eye: [62, -25, -Math.PI / 2] },
  sled:       { c: [52, -9],    r: 9,  h: 2.0, out: true,  eye: [45, -9, -Math.PI / 2] },
};

// The four sides look at the zone centre from N/E/S/W. Interior zones stay inside the room (0.85 r, below
// the ceiling) so walls do not block the frame; outdoor zones step back to 1.7 r (or z.d when a wing would block).
export function zoneShots(key, kinds = ['N', 'E', 'S', 'W', 'top', 'eye']) {
  const z = ZONES[key], [cx, cz] = z.c, d = z.d ?? (z.out ? z.r * 1.7 : z.r * 0.85), y = z.out ? z.r * 0.75 : 3.0;
  const side = { N: [cx, cz - d], E: [cx + d, cz], S: [cx, cz + d], W: [cx - d, cz] };
  return kinds.map(k => {
    if (k === 'eye') return { name: `${key}-eye`, follow: [z.eye[0], z.eye[1], z.eye[2], 0.14, 4.6], fov: 55 };
    if (k === 'top') return { name: `${key}-top`, cam: [cx + 0.01, z.out ? z.r * 2.6 : z.ceil - 0.6, cz + (z.out ? z.r * 0.9 : 0.6), cx, 0, cz], fov: 60 };
    const [px, pz] = side[k];
    return { name: `${key}-${k}`, cam: [px, y, pz, cx, z.h, cz], fov: 60 };
  });
}

export const SETS = {
  // Phase 0 baseline: every zone, six views each
  zones: () => Object.keys(ZONES).flatMap(k => zoneShots(k)),
  // Phase 1 facade: far front, under the gate, left/right oblique, from the ice lake, inside looking out
  facade: () => [
    { name: 'facade-front-far', cam: [0, 6, 62, 0, 7, 20], fov: 50 },
    { name: 'facade-under-gate', cam: [0, 1.6, 29.6, 0, 6.5, 26], fov: 70 },
    { name: 'facade-oblique-left', cam: [-24, 6, 48, 0, 6, 24], fov: 50 },
    { name: 'facade-oblique-right', cam: [24, 6, 48, 0, 6, 24], fov: 50 },
    { name: 'facade-from-lake', cam: [34, 4, -30, 0, 6, 4], fov: 50 },
    { name: 'facade-inside-out', cam: [0, 1.7, 23.6, 0, 1.6, 40], fov: 60 },
  ],
  // Phase 1 gate close-ups: frame, crest, jambs, hinges; the second pair with the leaves open
  // Phase 2 approach: start view, meeting point, bridge (side/oblique), looking back, two overviews
  approach: () => [
    { name: 'ap-start-eye', cam: [0.3, 1.6, 48.4, 0, 2.5, 27], fov: 55 },
    { name: 'ap-meet', cam: [3.2, 1.7, 50.5, 0, 1.1, 44.5], fov: 55 },
    { name: 'ap-bridge-side', cam: [7.5, 1.3, 41.5, 0, 0.4, 41.5], fov: 55 },
    { name: 'ap-bridge-oblique', cam: [-5, 2.4, 47.5, 0, 0.5, 41], fov: 55 },
    { name: 'ap-look-back', cam: [0, 1.7, 33, 0, 1.5, 56], fov: 60 },
    { name: 'ap-drone', cam: [14, 22, 52, 0, 0, 40], fov: 50 },
    { name: 'ap-high-front', cam: [0, 9, 62, 0, 2, 30], fov: 50 },
  ],
  // Phase 4 route: walking in through the dining hall, its walk-through line from above, the rotunda arch, the guide after the opening
  route: () => [
    { name: 'rt-gate-in', follow: [0, 25.2, 0, 0.14, 4.6], fov: 55 },
    { name: 'rt-dining-top', cam: [0.01, 4.7, 19.6, 0, 0, 19], fov: 75 },
    { name: 'rt-side-lane', cam: [3.4, 1.6, 23.4, 1.2, 1.0, 13], fov: 60 },
    { name: 'rt-arch', follow: [0, 15.2, 0, 0.14, 4.6], fov: 55 },
  ],
  // Phase 5 hall: entering view, dome view from the floor, waltz floor from the fountain side
  hall: () => [
    ...zoneShots('rotunda', ['S', 'eye', 'top']),
    { name: 'hall-dome-up', cam: [0, 1.6, 9.6, 0, 8.6, 0], fov: 70 },
    { name: 'hall-waltz', cam: [-3.4, 2.4, 1.2, 0, 1.0, 6.4], fov: 60 },
  ],
  // P5 item 3: couple at the rotunda arrival point, filmed face-on (selfie/photo angle) — statue vs heads
  statue: () => [0, 1.4, 2.2].map(x => ({ name: `statue-x${x}`, run: `A.Guide.stop(); A.teleport(${x}, 8.6, 0);`, cam: [x + 0.3, 1.5, 11.3, x + 0.3, 1.4, 8.6], fov: 55, wait: 900 })),
  // V3.1 A1: portraits with the rotunda fountain behind the heads (solo selfie, couple selfie at two offsets, the pulled photo)
  portrait: () => [
    { name: 'pt-solo', run: `A.Guide.stop(); if (A.Selfie.on) A.Selfie.close(); A.teleport(0.6, 6.0, 0); A.Selfie.open();`, wait: 2500 },
    ...[0, 1.4].map(x => ({ name: `pt-couple-x${x}`, run: `if (A.Selfie.on) A.Selfie.close(); A.teleport(${x}, 6.0, 0); A.Selfie.open(); setTimeout(() => A.Selfie.setMode('couple'), 700);`, wait: 3200 })),
    { name: 'pt-capture', run: `A.Selfie.capture();`, wait: 1500 },
  ],
  // V3.1 A3: the low viewing dais (SE of the fountain): overview, feet on the step, couple selfie from the top, frame 1 still clear
  dais: () => [
    { name: 'dais-over', run: `A.Guide.stop(); if (A.Selfie.on) A.Selfie.close(); A.teleport(6.75, 4.6, -2.2); A.partner.root.position.set(7.15, 0.22, 4.85);`, cam: [2.2, 2.6, 1.2, 6.9, 0.6, 4.6], fov: 55, wait: 1500 },
    { name: 'dais-step', run: `A.teleport(6.0, 4.0, -2.2);`, cam: [4.4, 0.9, 2.6, 6.2, 0.2, 4.4], fov: 50, wait: 1500 },
    { name: 'dais-selfie', run: `A.teleport(6.9, 4.6, -2.2); A.Selfie.open(); setTimeout(() => A.Selfie.setMode('couple'), 700);`, wait: 3200 },
    { name: 'dais-frame1', run: `if (A.Selfie.on) A.Selfie.close(); A.teleport(5.6, 5.6, Math.PI * 0.75);`, cam: [4.6, 1.6, 4.6, 7.8, 2.2, 7.8], fov: 55, wait: 1200 },
  ],
  // P9: back to the wall (0.5 m), follow camera has to shorten without looking through the wall
  camwall: () => [['rot', 0, 0, 1], ['east', 20, 0, 1], ['rest', 0, 19, 2]].map(([n, cx, cz, k]) => ({ name: `cw-${n}${k}`, wait: 3000,
    run: `window.__CAM=null; A.Guide.stop(); const a=${k}/8*Math.PI*2, dx=Math.sin(a), dz=Math.cos(a); let d=1; while(d<15&&A.walkable(${cx}+dx*d, ${cz}+dz*d)) d+=0.1; A.teleport(${cx}+dx*(d-0.5), ${cz}+dz*(d-0.5), Math.atan2(dx,dz)); A.Cam.fp=false; A.Cam.mode='follow';` })),
  // Phase 6 gallery: both wings head-on (frames 4-7 west, 8-11 east) and the dining table
  gallery: () => [
    { name: 'gal-west', cam: [-12.6, 1.7, 0, -20, 1.9, 0], fov: 70 },
    { name: 'gal-east', cam: [12.6, 1.7, 0, 20, 1.9, 0], fov: 70 },
    { name: 'gal-dine', cam: [0, 1.5, 22.6, 0, 1.0, 19], fov: 55 },
  ],
  wall: () => [{ name: 'south-wall-left', cam: [-6.5, 3.2, 35, -6.5, 3.2, 27], fov: 50 }, { name: 'south-wall-right', cam: [6.5, 3.2, 35, 6.5, 3.2, 27], fov: 50 }],
  gate: () => [
    { name: 'gate-front', cam: [0, 3.2, 36.5, 0, 3.4, 27], fov: 50 },
    { name: 'gate-oblique', cam: [5.5, 2.2, 31.5, 0.5, 2.2, 27], fov: 55 },
    { name: 'gate-front-open', run: 'A.teleport(0, 29.5, Math.PI); A.Cam.snap = true; await new Promise(r => setTimeout(r, 2500));', cam: [0, 3.2, 36.5, 0, 3.4, 27], fov: 50 },
    { name: 'gate-oblique-open', cam: [5.5, 2.2, 31.5, 0.5, 2.2, 27], fov: 55 },
  ],
};

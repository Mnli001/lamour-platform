// Feeds a manifest room's inline collision (Blender world v1.1) into engine/core's CollisionWorld
// (core/collision.js: addBox(min, max) with {x,y,z}; box tops double as ground for groundAt). No import of core:
// the world instance is passed in, so this stays decoupled from the engine/core branch.

const xyz = a => ({ x: a[0], y: a[1], z: a[2] });
const FLOOR_THICKNESS = 0.2;
const CIRCLE_STRIPS = 8;   // shortcut: circles become 8 axis-aligned strips just inside the edge; use triangles if dais steps feel off

/**
 * @param {import("../contracts/environment.js").Room} room  room with collision.boxes and/or nav {floor, raised}
 * @param {{ addBox(min: {x:number,y:number,z:number}, max: {x:number,y:number,z:number}): any }} world  CollisionWorld
 * @returns {{ walls: number, ground: number }} boxes added
 */
export function manifestCollisionToWorld(room, world) {
  let walls = 0, ground = 0;
  // rotated walls (round rooms' chords) go in exactly when the world supports obbs, else as their AABB
  for (const b of room.collision?.boxes ?? []) {
    if (b.obb && world.addObb) world.addObb(xyz(b.obb.center), xyz(b.obb.half_extents), b.obb.yaw ?? 0);
    else world.addBox(xyz(b.min), xyz(b.max));
    walls++;
  }

  const nav = room.nav;
  if (!nav || !Number.isFinite(nav.floor)) return { walls, ground };
  const { min, max } = room.bounds;
  world.addBox({ x: min[0], y: nav.floor - FLOOR_THICKNESS, z: min[2] }, { x: max[0], y: nav.floor, z: max[2] }); ground++;
  const nb = world.boxes.length, nt = world.tris.length, no = world.obbs?.length ?? 0;
  for (const a of nav.raised ?? []) {
    if (a.shape === "box") {
      world.addBox({ x: a.min[0], y: Math.min(a.min[1], a.height), z: a.min[2] }, { x: a.max[0], y: a.height, z: a.max[2] }); ground++;
    } else if (a.shape === "obb") {
      if (world.addObb) { const base = Math.min(nav.floor, a.height) - FLOOR_THICKNESS;   // exact rotated tier (its AABB was an invisible 6 m block in the cinema)
        world.addObb({ x: a.center[0], y: (base + a.height) / 2, z: a.center[2] }, { x: a.half_extents[0], y: (a.height - base) / 2, z: a.half_extents[2] }, a.yaw); ground++; continue; }
      // shortcut: rotated tiers (cinema) go in as their AABB, so a tier's top reaches slightly past its edge; triangles if it shows
      const [cx, , cz] = a.center, [hx, , hz] = a.half_extents, co = Math.abs(Math.cos(a.yaw)), si = Math.abs(Math.sin(a.yaw));
      const ex = co * hx + si * hz, ez = si * hx + co * hz;
      world.addBox({ x: cx - ex, y: Math.min(nav.floor, a.height) - FLOOR_THICKNESS, z: cz - ez }, { x: cx + ex, y: a.height, z: cz + ez }); ground++;
    } else if (a.shape === "circle") {
      const [cx, , cz] = a.center_three, r = a.radius, base = Math.min(nav.floor, a.height) - FLOOR_THICKNESS;
      for (let i = 0; i < CIRCLE_STRIPS; i++) {
        const z0 = -r + (2 * r * i) / CIRCLE_STRIPS, z1 = z0 + (2 * r) / CIRCLE_STRIPS;
        const zm = Math.abs(z0) < Math.abs(z1) ? z0 : z1;          // inner edge: strip stays inside the circle
        const hw = Math.sqrt(Math.max(0, r * r - zm * zm));
        world.addBox({ x: cx - hw, y: base, z: cz + z0 }, { x: cx + hw, y: a.height, z: cz + z1 }); ground++;
      }
    }
  }
  for (const l of [world.boxes.slice(nb), world.tris.slice(nt), (world.obbs ?? []).slice(no)]) for (const x of l) x.soft = true;   // raised walkable areas tolerate a slightly higher step
  return { walls, ground };
}

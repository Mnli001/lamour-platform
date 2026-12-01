// Adapter: Blender world contract (art/blender/out[/contract_preview]/world_manifest.json, Blender Z-up)
// -> engine environment manifest v1 (three.js Y-up). Pure, no three.js.
// Blender -> three: (x, y, z) => (x, z, -y); yaw_three = yaw_blender (about +Y). Fields *_three are preferred.
import { isRecord, isVec3, majorOf } from "./common.js";
import { ENV_MANIFEST_VERSION, MEMORY_SLOTS } from "./environment.js";

export const toThree = ([x, y, z]) => [x, z, -y];
const OPEN_AIR_HEIGHT = 30;   // shortcut: open-air rooms have ceiling 0; a fixed box height until Blender ships real bounds

/**
 * Memory index (museum `frames[i]`, 0..11) -> PHOTO_SLOT id. Galleries 03 and 04 have 10 slots each;
 * the first 6 of each carry memories, slots 07..10 stay decorative (hidden or sample art).
 * PROPOSAL until the full world_manifest.json confirms the PHOTO_SLOT_<room>_<nn> numbering (01-based assumed).
 */
export const MEMORY_SLOT_MAP = Object.freeze(Array.from({ length: MEMORY_SLOTS }, (_, i) =>
  `PHOTO_SLOT_${i < 6 ? "03" : "04"}_${String((i % 6) + 1).padStart(2, "0")}`));

/** Web build file names from world v1.1 `web_build` (room_<id>_lod<0|1>.glb, props_shared.glb), relative to its dir. */
export const defaultFiles = id => ({
  lod: [{ level: 0, file: `room_${id}_lod0.glb` }, { level: 1, file: `room_${id}_lod1.glb` }],
  deps: ["props_shared.glb"]
});

// facing_three: a direction vector (yaw 0 faces -Z) or, if a number, a Blender yaw in radians
const deg = r => Math.round(r * 180 / Math.PI * 100) / 100;
function yawOf(a) {
  const f = a.facing_three;
  if (Array.isArray(f)) return deg(Math.atan2(-f[0], -f[2]));
  if (Number.isFinite(f)) return deg(f);
  return a.yaw ?? a.rotationY ?? 0;
}
const handsOf = h => Array.isArray(h) && h.length === 2 && h.every(isVec3) ? { left: h[0], right: h[1] }
  : isRecord(h) ? Object.fromEntries(Object.entries(h).filter(([, v]) => isVec3(v)).map(([k, v]) => [k.replace(/_three$/, ""), v])) : null;

const ANCHOR_KIND = { dance: "dance_floor", dine_table: "dine_seat", seat: "seat", portrait: "portrait_date",
  gift: "inspect", telescope: "inspect", piano: "piano" };

function boundsOf(r) {
  const c = isVec3(r.centre_three) ? r.centre_three : toThree(r.centre);
  const [w, d] = r.shape === "round" ? [r.size.diameter, r.size.diameter] : r.size;   // size = [blender x, blender y] = [three x, three z]
  const h = r.open_air || !r.ceiling ? OPEN_AIR_HEIGHT : r.ceiling;
  return { min: [c[0] - w / 2, c[1], c[2] - d / 2], max: [c[0] + w / 2, c[1] + h, c[2] + d / 2] };
}

/**
 * @param {any} world  Blender world_manifest.json
 * @param {{ files?: (roomId: string) => object }} [opts]
 * @returns {{ manifest: import("./environment.js").EnvironmentManifest, warnings: string[] }}
 */
export function fromBlenderWorld(world, opts = {}) {
  if (!isRecord(world) || majorOf(world.version) !== 1) throw new Error(`unsupported Blender world version ${JSON.stringify(world?.version)}`);
  const files = opts.files ?? defaultFiles, warnings = [];
  const rooms = new Map(world.rooms.map(r => [r.id, {
    id: r.id, name: r.name, bounds: boundsOf(r),
    // v1.1 inlines collision AABBs (three space) and nav heights; older previews fall back to planned files
    collision: Array.isArray(r.collision) ? { boxes: r.collision.map(({ min, max, kind, obb }) => ({ min, max, kind, obb })) } : { file: `COLL_${r.id}.glb` },
    nav: isRecord(r.nav) && Number.isFinite(r.nav.floor) ? { floor: r.nav.floor, raised: r.nav.raised ?? [] } : { file: `NAV_${r.id}.glb` },
    ...files(r.id),
    lighting: { preset: r.open_air ? "open_air" : "interior" },
    doorways: [], spawns: [], anchors: []
  }]));
  const centre = id => { const r = world.rooms.find(q => q.id === id); return r.centre_three ?? toThree(r.centre); };
  const links = world.links ?? [];

  (world.doorways ?? []).forEach((d, i) => {
    const room = rooms.get(d.room);
    if (!room) return warnings.push(`doorway ${i}: unknown room ${d.room}`);
    const p = d.position_three ?? toThree(d.position), out = d.outward_three ?? toThree(d.outward ?? [0, 0, 0]);
    // which linked room lies in the outward direction (XZ plane)
    let best = null, bestDot = 0.7;
    for (const l of links) {
      const other = l.from === d.room ? l.to : l.to === d.room ? l.from : null;
      if (!other || !rooms.has(other)) continue;
      const c = centre(other), dx = c[0] - p[0], dz = c[2] - p[2], len = Math.hypot(dx, dz) || 1;
      const dot = (dx * out[0] + dz * out[2]) / len;
      if (dot > bestDot) { bestDot = dot; best = other; }
    }
    // spawn 1.5 m inside the opening, facing into the room (yaw 0 faces -Z)
    const sp = [p[0] - out[0] * 1.5, p[1], p[2] - out[2] * 1.5];
    const yaw = Math.round(Math.atan2(out[0], out[2]) * 180 / Math.PI);   // facing -outward
    let id = best ? `to_${best}` : `exterior_${i}`;
    if (room.doorways.some(o => o.id === id)) id += `_${i}`;   // two openings toward the same room (e.g. ballroom -> lake)
    room.spawns.push({ id: `door_${id}`, position: sp, yaw });
    if (best) room.doorways.push({ id, to: best, position: p, width: d.width, height: d.height });
    else warnings.push(`doorway ${i} in room ${d.room} (width ${d.width}) has no linked room: exterior opening`);
  });

  // open-air rooms have no wall openings: give them the doorway back, clamped onto their bounds
  for (const l of links) for (const [a, b] of [[l.from, l.to], [l.to, l.from]]) {
    const ra = rooms.get(a), rb = rooms.get(b);
    if (!ra || !rb || ra.doorways.some(d => d.to === b)) continue;
    const door = rb.doorways.find(d => d.to === a);
    if (!door) { warnings.push(`link ${a}-${b}: no doorway on either side`); continue; }
    const p = door.position.map((v, k) => Math.min(ra.bounds.max[k], Math.max(ra.bounds.min[k], v)));
    const c = centre(a), dx = c[0] - p[0], dz = c[2] - p[2], len = Math.hypot(dx, dz) || 1;
    ra.doorways.push({ id: `to_${b}`, to: b, position: p, width: l.corridor_width ?? door.width });
    ra.spawns.push({ id: `door_to_${b}`, position: [p[0] + dx / len * 1.5, p[1], p[2] + dz / len * 1.5],
      yaw: Math.round(Math.atan2(-dx, -dz) * 180 / Math.PI) });
  }

  const slotOf = new Map(MEMORY_SLOT_MAP.map((id, i) => [id, i]));
  (world.anchors ?? []).forEach(a => {
    const room = rooms.get(a.room), pos = a.position_three ?? (a.position && toThree(a.position));
    if (!room || !pos) return warnings.push(`anchor ${a.id}: missing room or position`);
    const yaw = yawOf(a);
    if (a.kind === "spawn") return room.spawns.push({ id: a.id, position: pos, yaw });
    const type = ANCHOR_KIND[a.kind];
    if (!type) return warnings.push(`anchor ${a.id}: kind "${a.kind}" not mapped`);
    const approach = a.approach_three ?? pos, hands = handsOf(a.hands_three);
    room.anchors.push({ id: a.id, type, node: a.id, approach: { position: approach, yaw }, character: { position: pos, facing: yaw },
      ...(a.hips_three ? { seat: { height: a.hips_three[1], position: a.hips_three } } : {}),
      ...(hands ? { hands } : {}),
      ...(Number.isFinite(a.surface_height) ? { surfaceHeight: a.surface_height } : {}),
      participants: { min: 1, max: type === "dance_floor" || type === "dine_seat" ? 2 : 1 }, sync: type === "inspect" ? "local" : "consent" });
  });
  (world.photo_slots ?? []).forEach(s => {
    const room = rooms.get(s.room), pos = s.position_three ?? (s.position && toThree(s.position));
    if (!room || !pos || !slotOf.has(s.id)) return;   // spare slots stay decorative
    const yaw = yawOf(s);
    const stand = [pos[0] - Math.sin(yaw * Math.PI / 180) * 2, 0, pos[2] - Math.cos(yaw * Math.PI / 180) * 2];
    room.anchors.push({ id: s.id, type: "frame", slot: slotOf.get(s.id), node: s.id, approach: { position: stand, yaw: yaw + 180 },
      character: { position: stand, facing: yaw + 180 }, camera: { mode: "orbit" }, participants: { min: 1, max: 2 }, sync: "local" });
  });

  return {
    manifest: { version: ENV_MANIFEST_VERSION, units: "metres", up: "+Y", handedness: "right",
      label: "adapted from Blender world_manifest", source: { version: world.version, webBuild: world.web_build },
      ...(isRecord(world.exterior_nav) ? { exteriorNav: world.exterior_nav } : {}), defaultRoom: rooms.has("01") ? "01" : world.rooms[0]?.id, rooms: [...rooms.values()] },
    warnings
  };
}

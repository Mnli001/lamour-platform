// Adapter: Blender world contract (art/blender/out[/contract_preview]/world_manifest.json, Blender Z-up)
// -> engine environment manifest v1 (three.js Y-up). Pure, no three.js.
// Blender -> three: (x, y, z) => (x, z, -y); yaw_three = yaw_blender (about +Y). Fields *_three are preferred.
import { isRecord, isVec3, majorOf } from "./common.js";
import { ENV_MANIFEST_VERSION, MEMORY_SLOTS } from "./environment.js";

export const toThree = ([x, y, z]) => [x, z, -y];
const OPEN_AIR_HEIGHT = 30;   // shortcut: open-air rooms have ceiling 0; a fixed box height until Blender ships real bounds

/**
 * Memory index (museum `frames[i]`, 0..11) -> PHOTO_SLOT id. Confirmed with Blender (world v1.2):
 * slots are numbered per room from 01 (01-05 north wall, 06-10 south wall); 0-5 -> 03_01..06, 6-11 -> 04_01..06.
 * Slots 07..10 of each gallery stay decorative. Never change: it would move people's photos.
 */
export const MEMORY_SLOT_MAP = Object.freeze(Array.from({ length: MEMORY_SLOTS }, (_, i) =>
  `PHOTO_SLOT_${i < 6 ? "03" : "04"}_${String((i % 6) + 1).padStart(2, "0")}`));
const PHOTO_SLOT_ID = /^PHOTO_SLOT_(\d{2})_(\d{2})$/;

/** Web build file names from world v1.1 `web_build` (room_<id>_lod<0|1>.glb, props_shared.glb), relative to its dir. */
export const defaultFiles = id => ({
  lod: [{ level: 0, file: `room_${id}_lod0.glb` }, { level: 1, file: `room_${id}_lod1.glb` }],
  deps: ["props_shared.glb"]
});

// Blender v1.2: facing_three is a unit vector in three coords; yaw is radians about three +Y measured from +X
// (facing = (cos yaw, 0, -sin yaw)). Engine yaw is degrees with 0 facing -Z.
const deg = r => Math.round(r * 180 / Math.PI * 100) / 100;
const facingOf = a => isVec3(a.facing_three) ? a.facing_three : Number.isFinite(a.yaw) ? [Math.cos(a.yaw), 0, -Math.sin(a.yaw)] : [0, 0, -1];
const yawOfDir = f => deg(Math.atan2(-f[0], -f[2])) || 0;
const yawOf = a => yawOfDir(facingOf(a));
// contact.hands_three: one point (both hands) or {left,right}
const handsOf = h => isVec3(h) ? { left: h, right: h }
  : Array.isArray(h) && h.length === 2 && h.every(isVec3) ? { left: h[0], right: h[1] }
  : isRecord(h) ? Object.fromEntries(Object.entries(h).filter(([, v]) => isVec3(v)).map(([k, v]) => [k.replace(/_three$/, ""), v])) : null;

/** Blender anchor kind -> engine anchor type. Unlisted kinds are reported as adapter errors. */
// v1.3 renamed the restaurant table kind from dine_table to table; both map to dine_table.
export const ANCHOR_KIND = Object.freeze({
  dance: "dance_floor", dine_table: "dine_table", table: "dine_table", dine: "dine_seat", seat: "seat", piano: "piano",
  portrait: "portrait_date", portrait_easel: "portrait_easel", portrait_model: "portrait_model", portrait_painter: "portrait_painter",
  gift: "gift", telescope: "telescope", doorway: "door", stairs: "stairs",
  sculpture: "sculpture", letter: "letter", letter_reader: "letter_reader",
  portrait_sitter: "portrait_model"   // v1.3: the two facing portrait-date seats
});
const TWO = new Set(["dance_floor", "dine_seat", "dine_table", "portrait_date", "portrait_model", "letter", "letter_reader", "gift"]);
const LOCAL = new Set(["door", "stairs", "inspect", "telescope", "portrait_easel", "portrait_painter"]);
// v1.2 anchors with no approach_three sit on or in furniture (stools, the lectern): the person stands this far in front
// of them along facing_three, never on the object itself (a route into a collider fails at once).
const STAND_OFF = Object.freeze({ portrait_model: 0.6, portrait_painter: 0.6, letter: 0.75 });
const standFor = (type, pos, f) => (STAND_OFF[type] && isVec3(f) ? [pos[0] + f[0] * STAND_OFF[type], 0, pos[2] + f[2] * STAND_OFF[type]] : pos);

const obbAabb = ({ center: c, half_extents: h, yaw }) => {
  const ex = Math.abs(Math.cos(yaw)) * h[0] + Math.abs(Math.sin(yaw)) * h[2], ez = Math.abs(Math.sin(yaw)) * h[0] + Math.abs(Math.cos(yaw)) * h[2];
  return { min: [c[0] - ex, c[1] - h[1], c[2] - ez], max: [c[0] + ex, c[1] + h[1], c[2] + ez] };
};
const boxesOf = list => (Array.isArray(list) ? list : []).map(b => isVec3(b?.min) ? { min: b.min, max: b.max, kind: b.kind, obb: b.obb }
  : isRecord(b?.obb) ? { ...obbAabb(b.obb), kind: b.kind, obb: b.obb } : isRecord(b) && isVec3(b.center) ? { ...obbAabb(b), kind: b.kind, obb: b } : null).filter(Boolean);

function boundsOf(r) {
  const c = isVec3(r.centre_three) ? r.centre_three : toThree(r.centre);
  const [w, d] = r.shape === "round" ? [r.size.diameter, r.size.diameter] : r.size;   // size = [blender x, blender y] = [three x, three z]
  const h = r.open_air || !r.ceiling ? OPEN_AIR_HEIGHT : r.ceiling;
  const low = Math.min(c[1], r.nav?.floor ?? c[1], ...(r.nav?.raised ?? []).map(a => a.min?.[1] ?? a.height ?? c[1])) - (r.open_air ? 1 : 0);
  return { min: [c[0] - w / 2, low, c[2] - d / 2], max: [c[0] + w / 2, c[1] + h, c[2] + d / 2] };
}

/**
 * @param {any} world  Blender world_manifest.json
 * @param {{ files?: (roomId: string) => object }} [opts]
 * @returns {{ manifest: import("./environment.js").EnvironmentManifest, warnings: string[], errors: string[] }}  errors = Blender-side contract breaks
 */
export function fromBlenderWorld(world, opts = {}) {
  if (!isRecord(world) || majorOf(world.version) !== 1) throw new Error(`unsupported Blender world version ${JSON.stringify(world?.version)}`);
  const files = opts.files ?? defaultFiles, warnings = [], errors = [];
  const rooms = new Map(world.rooms.map(r => [r.id, {
    id: r.id, name: r.name, bounds: boundsOf(r),
    // v1.1 inlines collision AABBs (three space) and nav heights; older previews fall back to planned files
    collision: Array.isArray(r.collision) ? { boxes: r.collision.map(({ min, max, kind, obb }) => ({ min, max, kind, obb })) } : { file: `COLL_${r.id}.glb` },
    nav: isRecord(r.nav) && Number.isFinite(r.nav.floor) ? { floor: r.nav.floor, raised: r.nav.raised ?? [] } : { file: `NAV_${r.id}.glb` },
    ...files(r.id),
    // v1.2: {preset, description, dynamic_lights_web: [{type, position_three, color, three_intensity_candela}] (max 4)}
    lighting: isRecord(r.lighting) && r.lighting.preset ? r.lighting : { preset: r.open_air ? "open_air" : "interior" },
    doorways: [], spawns: [], anchors: []
  }]));
  const centre = id => { const r = world.rooms.find(q => q.id === id); return r.centre_three ?? toThree(r.centre); };
  const hasExterior = world.rooms.some(r => r.id === "00");
  const links = [...(world.links ?? [])];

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
    if (!best && hasExterior && d.room !== "00") { best = "00"; links.push({ from: d.room, to: "00" }); }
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

  // room "00" is the exterior (main approach, front stairs): no bounds, its own spawns/anchors
  const exterior = { nav: isRecord(world.exterior_nav) ? world.exterior_nav : null, spawns: [], anchors: [] };
  const holder = id => id === "00" && !hasExterior ? exterior : rooms.get(id);
  const slotOf = new Map(MEMORY_SLOT_MAP.map((id, i) => [id, i]));
  (world.anchors ?? []).forEach(a => {
    const room = holder(a.room), pos = a.position_three ?? (a.position && toThree(a.position));
    if (!room || !isVec3(pos)) return errors.push(`anchor ${a.id}: unknown room "${a.room}" or no position`);
    const yaw = yawOf(a), c = isRecord(a.contact) ? { ...a, ...a.contact } : a;
    if (a.kind === "spawn") return room.spawns.push({ id: a.id, position: pos, yaw });
    // v1.3 "stand": where to stand for another anchor (a.target); that anchor's own approach already covers it
    if (a.kind === "stand") return warnings.push(`anchor ${a.id}: stand point for ${a.target} not used`);
    let type = ANCHOR_KIND[a.kind];
    if (!type) return errors.push(`anchor ${a.id}: unknown kind "${a.kind}"`);
    if (type === "seat" && /dine/i.test(`${a.seat ?? ""} ${a.id}`)) type = "dine_seat";
    const extra = {};
    if (type === "sculpture") {
      const m = /^SCULPTURE_(\d{2})$/.exec(a.id), slot = m ? Number(m[1]) - 1 : -1;
      if (slot < 0 || slot > 2) return errors.push(`anchor ${a.id}: sculpture ids must be SCULPTURE_01..03`);
      extra.slot = slot;
    }
    const hands = handsOf(c.hands_three);
    if (typeof a.partner === "string" && a.partner) extra.pair = a.partner;   // v1.3: the seat facing this one (portrait date)
    room.anchors.push({ id: a.id, type, node: a.id, ...extra,
      approach: { position: c.approach_three ?? standFor(type, pos, a.facing_three), yaw }, character: { position: pos, facing: yaw },
      ...(isVec3(c.hips_three) ? { seat: { height: c.hips_three[1], position: c.hips_three } } : {}),
      ...(hands ? { hands } : {}),
      ...(Number.isFinite(c.surface_height) ? { surfaceHeight: c.surface_height } : {}),
      participants: { min: 1, max: TWO.has(type) ? 2 : 1 }, sync: LOCAL.has(type) ? "local" : "consent" });
  });

  // the lectern's stand point lands on its reader spot: the reader keeps it, the lectern side moves 0.65 m aside, so the
  // couple stands side by side in front of the letter
  for (const r of [...rooms.values(), exterior]) for (const L of r.anchors) {
    if (L.type !== "letter") continue;
    const ap = L.approach.position, R = r.anchors.find(b => b.type === "letter_reader" && Math.hypot(b.approach.position[0] - ap[0], b.approach.position[2] - ap[2]) < 0.45);
    if (!R) continue;
    const t = L.character.position, dx = ap[0] - t[0], dz = ap[2] - t[2], n = Math.hypot(dx, dz) || 1;
    L.approach.position = [ap[0] - dz / n * 0.65, ap[1], ap[2] + dx / n * 0.65];
  }

  const decorative = [];
  (world.photo_slots ?? []).forEach(s => {
    const m = PHOTO_SLOT_ID.exec(s.id ?? "");
    if (!m || m[1] !== s.room || Number(m[2]) < 1 || Number(m[2]) > 10)
      return errors.push(`photo slot ${s.id}: must be PHOTO_SLOT_<room>_01..10 numbered per room (room ${s.room})`);
    const room = rooms.get(s.room), pos = s.position_three ?? (s.position && toThree(s.position));
    if (!room || !isVec3(pos)) return errors.push(`photo slot ${s.id}: unknown room or no position`);
    if (!slotOf.has(s.id)) return decorative.push(s.id);
    // normal into the room: facing_three, else toward the room centre across the wall (north/south walls)
    const f = isVec3(s.facing_three) ? s.facing_three : [0, 0, Math.sign(centre(s.room)[2] - pos[2]) || 1];
    const stand = [pos[0] + f[0] * 2, 0, pos[2] + f[2] * 2], yaw = yawOfDir([-f[0], 0, -f[2]]);
    room.anchors.push({ id: s.id, type: "frame", slot: slotOf.get(s.id), node: s.id, size: [s.width, s.height],
      approach: { position: stand, yaw }, character: { position: stand, facing: yaw },
      camera: { mode: "orbit" }, participants: { min: 1, max: 1 }, sync: "local" });
  });
  if ((world.photo_slots ?? []).length) for (const id of MEMORY_SLOT_MAP)
    if (!world.photo_slots.some(s => s.id === id)) errors.push(`memory slot ${id} missing from photo_slots`);

  // v1.2 corridors: same collision/nav shape as rooms, so the collision adapter takes them as is
  const corridors = (world.corridors ?? []).map((c, i) => {
    const area = c.nav?.area ?? c.nav?.area_obb ?? c.nav?.obb;
    const col = c.collision;
    const boxes = boxesOf(Array.isArray(col) ? col : [...(col?.walls ?? col?.obbs ?? col?.side_walls ?? []), ...(Array.isArray(col?.aabb) ? col.aabb : col?.aabb ? [col.aabb] : []), ...(col?.boxes ?? [])]);
    const b = isRecord(area) ? obbAabb(area) : null;
    if (!b) errors.push(`corridor ${i} (${c.from}-${c.to}): nav.area obb missing`);
    if (!boxes.length) errors.push(`corridor ${i} (${c.from}-${c.to}): no collision boxes`);
    const floor = Number.isFinite(c.nav?.floor) ? c.nav.floor : 0;
    return { id: c.id ?? `C_${c.from}_${c.to}`, from: c.from, to: c.to, start: c.start_three, end: c.end_three,
      bounds: b ? { min: [b.min[0], floor, b.min[2]], max: [b.max[0], floor + 6, b.max[2]] } : null,
      area, collision: { boxes }, nav: { floor, raised: [] } };
  });

  return {
    manifest: { version: ENV_MANIFEST_VERSION, units: "metres", up: "+Y", handedness: "right",
      label: "adapted from Blender world_manifest", source: { version: world.version, webBuild: world.web_build },
      ...(isRecord(world.conventions) ? { conventions: world.conventions } : {}),
      ...(hasExterior ? {} : { exterior }), ...(isRecord(world.exterior_nav) ? { exteriorNav: world.exterior_nav } : {}), corridors, decorativeSlots: decorative, defaultRoom: rooms.has("01") ? "01" : world.rooms[0]?.id, rooms: [...rooms.values()] },
    warnings, errors
  };
}

/** Adapter + engine validator in one call: what Blender needs to fix comes back as errors. */
export function validateBlenderWorld(world, validate) {
  let adapted;
  try { adapted = fromBlenderWorld(world); }
  catch (e) { return { ok: false, errors: [{ code: "UNSUPPORTED_VERSION", path: "$.version", message: e.message }], warnings: [], manifest: null }; }
  const r = validate(adapted.manifest);
  const errors = [...adapted.errors.map(message => ({ code: "BLENDER_CONTRACT", path: "$", message })), ...r.errors];
  return { ok: errors.length === 0, errors, warnings: [...adapted.warnings.map(message => ({ code: "ADAPTER", path: "$", message })), ...r.warnings], manifest: adapted.manifest };
}

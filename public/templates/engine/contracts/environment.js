// Environment manifest + interaction anchor contract (v1). See docs/engine/CONTRACTS.md.
// Pure: no three.js import, unit-tested in Node (tests/engine-assets.test.mjs).
import { isRecord, isVec3, isNonEmptyString, majorOf, issues, fileChecker, idChecker } from "./common.js";

export const ENV_MANIFEST_VERSION = "1.0.0";
export const SUPPORTED_MAJOR = 1;
export const LOD_LEVELS = [0, 1, 2];            // 0 = full detail
export const DEVICE_TIERS = ["low", "mid", "high"];
export const MEMORY_SLOTS = 12;                 // museum contract: frames.length === 12
export const SCULPTURE_SLOTS = 3;               // museum contract: sculpt.length === 3

/** Every interaction the gameplay layer knows. Unknown types are an error, not silently ignored. */
export const ANCHOR_TYPES = Object.freeze([
  "frame",          // memory slot (photo/video), `slot` 0..11
  "sculpture",      // `slot` 0..2
  "letter",         // love-letter monument
  "seat",           // bench / chair, one or two seats
  "dine_seat",      // restaurant table seat (16-step dinner)
  "waiter_path",    // waiter waypoint (bar, table, kitchen)
  "dance_floor",    // waltz start
  "hand_hold",      // walk hand in hand start
  "kneel_kiss",     // kneel + hand-kiss spot
  "tiptoe_kiss",    // tiptoe kiss spot
  "photo_spot",     // posed photo (arch)
  "selfie_spot",
  "piano",
  "gramophone",
  "lantern_release",
  "tree_wish",
  "portrait_date",
  "tour_stop",      // guided tour waypoint, `order`
  "inspect",        // generic look-at
  "door",           // explicit doorway trigger (doorways are listed on the room too)
  // Blender world v1.2 kinds
  "dine_table",     // table surface (surfaceHeight)
  "portrait_easel", "portrait_model", "portrait_painter",
  "gift", "telescope", "stairs", "letter_reader"
]);
export const CAMERA_MODES = ["follow", "orbit", "fixed", "first_person", "over_shoulder"];
export const SYNC_MODES = ["local", "host", "consent"];  // consent = both players accept (Vote) before it starts

/**
 * @typedef {import("./common.js").Vec3} Vec3
 * @typedef {{ min: Vec3, max: Vec3 }} Bounds                   world-space AABB, metres
 * @typedef {{ level: number, file: string }} LodFile
 * @typedef {{ id: string, to: string, toDoorway?: string, position: Vec3, width?: number }} Doorway
 * @typedef {{ id: string, position: Vec3, yaw: number }} Spawn
 * @typedef {{ min: Vec3, max: Vec3, kind?: string, obb?: { center: Vec3, half_extents: Vec3, yaw: number } }} CollisionBox   obb yaw in radians (Blender)
 * @typedef {{ shape: "box", min: Vec3, max: Vec3, height: number } | { shape: "circle", center_three: Vec3, radius: number, height: number }
 *   | { shape: "obb", center: Vec3, half_extents: Vec3, yaw: number, height: number }} RaisedArea   obb yaw: radians about +Y
 * @typedef {{ floor: number, raised: RaisedArea[] }} NavHeights       yaw in degrees, 0 faces -Z
 * @typedef {{ preset: string, envMap?: string, lightmap?: string, probes?: string }} Lighting
 * @typedef {{
 *   id: string, type: string,
 *   slot?: number, order?: number, node?: string,
 *   approach: { position: Vec3, yaw: number, radius?: number },
 *   character: { position: Vec3, facing: number } | Array<{ role: "him"|"her"|"any", position: Vec3, facing: number }>,
 *   hands?: { left?: Vec3, right?: Vec3 },
 *   seat?: { height: number, position?: Vec3 },
 *   animation?: { clip: string, partnerClip?: string, loop?: boolean },
 *   camera?: { mode: string, offset?: Vec3, lookAt?: Vec3, fov?: number },
 *   participants: { min: 1|2, max: 1|2 },
 *   sync: "local"|"host"|"consent"
 * }} Anchor
 * @typedef {{
 *   id: string, name?: string, bounds: Bounds,
 *   lod: LodFile[],
 *   collision: { file: string } | { boxes: CollisionBox[] },     inline boxes = Blender world v1.1
 *   nav: { file: string } | NavHeights,
 *   lighting: Lighting, doorways: Doorway[], spawns: Spawn[], anchors: Anchor[],
 *   deps?: string[]
 * }} Room
 * @typedef {{
 *   version: string, units: "metres", up: "+Y", handedness: "right",
 *   label?: string, rooms: Room[], defaultRoom?: string
 * }} EnvironmentManifest
 */

const inBounds = (p, b, pad = 0) => p.every((v, i) => v >= b.min[i] - pad && v <= b.max[i] + pad);

function checkAnchor(a, path, room, out, anchorId) {
  if (!isRecord(a)) return out.error("INVALID", path, "anchor must be an object");
  anchorId(path + ".id", a.id);
  if (!ANCHOR_TYPES.includes(a.type)) out.error("UNKNOWN_ANCHOR_TYPE", path + ".type", `unknown anchor type "${a.type}"`);
  if (!isRecord(a.approach) || !isVec3(a.approach.position) || !Number.isFinite(a.approach.yaw))
    out.error("INVALID", path + ".approach", "approach needs position [x,y,z] and yaw (degrees)");
  const chars = Array.isArray(a.character) ? a.character : [a.character];
  chars.forEach((c, i) => {
    if (!isRecord(c) || !isVec3(c.position) || !Number.isFinite(c.facing))
      out.error("INVALID", `${path}.character${Array.isArray(a.character) ? `[${i}]` : ""}`, "character needs position and facing (degrees)");
  });
  if (!isRecord(a.participants) || ![1, 2].includes(a.participants.min) || ![1, 2].includes(a.participants.max) || a.participants.min > a.participants.max)
    out.error("INVALID", path + ".participants", "participants must be {min,max} with 1 <= min <= max <= 2");
  if (!SYNC_MODES.includes(a.sync)) out.error("INVALID", path + ".sync", `sync must be one of ${SYNC_MODES.join(", ")}`);
  if (a.camera !== undefined && (!isRecord(a.camera) || !CAMERA_MODES.includes(a.camera.mode)))
    out.error("INVALID", path + ".camera", `camera.mode must be one of ${CAMERA_MODES.join(", ")}`);
  if (a.hands !== undefined && (!isRecord(a.hands) || !Object.values(a.hands).every(isVec3)))
    out.error("INVALID", path + ".hands", "hand targets must be [x,y,z]");
  if (a.seat !== undefined && (!isRecord(a.seat) || !Number.isFinite(a.seat.height)))
    out.error("INVALID", path + ".seat", "seat needs a height (metres)");
  if (a.animation !== undefined && (!isRecord(a.animation) || !isNonEmptyString(a.animation.clip)))
    out.error("INVALID", path + ".animation", "animation needs a clip name");
  if (a.participants?.max === 2 && a.sync === "local") out.warn("SYNC", path + ".sync", "two-person anchor with local sync will not reach the partner");

  if (!isRecord(room.bounds) || !isVec3(room.bounds?.min) || !isVec3(room.bounds.max)) return;
  const pts = [[".approach.position", a.approach?.position], ...chars.map((c, i) => [`.character${Array.isArray(a.character) ? `[${i}]` : ""}.position`, c?.position])];
  for (const [p, v] of pts) if (isVec3(v) && !inBounds(v, room.bounds))
    out.error("ANCHOR_OUT_OF_BOUNDS", path + p, `anchor "${a.id}" point ${JSON.stringify(v)} is outside room "${room.id}" bounds`);
}

/**
 * Validates an environment manifest.
 * @param {unknown} json
 * @param {{ exists?: (file: string) => boolean }} [opts]  existence check for declared files (relative to the manifest)
 * @returns {import("./common.js").ValidationResult}
 */
export function validateManifest(json, opts = {}) {
  const out = issues();
  if (!isRecord(json)) { out.error("INVALID", "$", "manifest must be an object"); return out.done(); }
  const major = majorOf(json.version);
  if (major !== SUPPORTED_MAJOR) {
    out.error("UNSUPPORTED_VERSION", "$.version", `manifest version ${JSON.stringify(json.version)} is not supported (need ${SUPPORTED_MAJOR}.x)`);
    return out.done();  // fields of another major mean other things; stop here
  }
  if (!["metres", "meters", "metre", "meter"].includes(json.units)) out.error("INVALID", "$.units", 'units must be "metres"');
  if (json.up !== "+Y") out.error("INVALID", "$.up", 'up must be "+Y"');
  if (json.handedness !== "right") out.error("INVALID", "$.handedness", 'handedness must be "right"');
  if (!Array.isArray(json.rooms) || json.rooms.length === 0) { out.error("INVALID", "$.rooms", "rooms must be a non-empty array"); return out.done(); }

  const file = fileChecker(out, opts.exists);
  const roomId = idChecker(out, "room"), anchorId = idChecker(out, "anchor");
  const ids = new Set(json.rooms.map(r => r?.id));
  const slots = { frame: new Map(), sculpture: new Map() };

  json.rooms.forEach((r, ri) => {
    const p = `$.rooms[${ri}]`;
    if (!isRecord(r)) return out.error("INVALID", p, "room must be an object");
    roomId(p + ".id", r.id);
    const b = r.bounds;
    if (!isRecord(b) || !isVec3(b.min) || !isVec3(b.max) || !b.min.every((v, i) => v < b.max[i]))
      out.error("INVALID", p + ".bounds", "bounds need min < max on every axis");
    if (!Array.isArray(r.lod) || r.lod.length === 0) out.error("INVALID", p + ".lod", "at least one LOD file is required");
    else {
      r.lod.forEach((l, li) => {
        if (!isRecord(l) || !LOD_LEVELS.includes(l.level)) out.error("INVALID", `${p}.lod[${li}].level`, `level must be one of ${LOD_LEVELS}`);
        file(`${p}.lod[${li}].file`, l?.file);
      });
      if (!r.lod.some(l => l?.level === 0)) out.error("INVALID", p + ".lod", "LOD level 0 (full detail) is required");
      if (new Set(r.lod.map(l => l?.level)).size !== r.lod.length) out.error("DUPLICATE_ID", p + ".lod", "duplicate LOD level");
    }
    if (!isRecord(r.collision)) out.error("INVALID", p + ".collision", "collision is required: { file } or { boxes }");
    else if (Array.isArray(r.collision.boxes)) r.collision.boxes.forEach((c, ci) => {
      if (!isVec3(c?.min) || !isVec3(c?.max) || !c.min.every((v, i) => v <= c.max[i])) out.error("INVALID", `${p}.collision.boxes[${ci}]`, "box needs min <= max");
    });
    else file(p + ".collision.file", r.collision.file);
    if (!isRecord(r.nav)) out.error("INVALID", p + ".nav", "nav is required: { file } or { floor, raised }");
    else if (Number.isFinite(r.nav.floor)) (Array.isArray(r.nav.raised) ? r.nav.raised : []).forEach((a, ai) => {
      const ok = a?.shape === "box" ? isVec3(a.min) && isVec3(a.max)
        : a?.shape === "circle" ? isVec3(a.center_three) && a.radius > 0
        : a?.shape === "obb" && isVec3(a.center) && isVec3(a.half_extents) && Number.isFinite(a.yaw);
      if (!ok || !Number.isFinite(a.height)) out.error("INVALID", `${p}.nav.raised[${ai}]`, "raised area must be a box {min,max,height}, circle {center_three,radius,height} or obb {center,half_extents,yaw,height}");
    });
    else file(p + ".nav.file", r.nav.file);
    if (!isRecord(r.lighting) || !isNonEmptyString(r.lighting.preset)) out.error("INVALID", p + ".lighting", "lighting.preset is required");
    else for (const k of ["envMap", "lightmap", "probes"]) if (r.lighting[k] !== undefined) file(`${p}.lighting.${k}`, r.lighting[k]);
    (r.deps ?? []).forEach((d, di) => file(`${p}.deps[${di}]`, d));

    const doorId = idChecker(out, `doorway in room "${r.id}"`);
    if (!Array.isArray(r.doorways)) out.error("INVALID", p + ".doorways", "doorways must be an array");
    else r.doorways.forEach((d, di) => {
      const dp = `${p}.doorways[${di}]`;
      if (!isRecord(d)) return out.error("INVALID", dp, "doorway must be an object");
      doorId(dp + ".id", d.id);
      if (!ids.has(d.to)) out.error("BAD_DOORWAY", dp + ".to", `doorway leads to unknown room "${d.to}"`);
      if (!isVec3(d.position)) out.error("INVALID", dp + ".position", "doorway needs a position");
      else if (isRecord(b) && isVec3(b.min) && isVec3(b.max) && !inBounds(d.position, b, 0.5))
        out.error("ANCHOR_OUT_OF_BOUNDS", dp + ".position", `doorway "${d.id}" is not on room "${r.id}" bounds`);
      const back = json.rooms.find(o => o?.id === d.to);
      if (back && Array.isArray(back.doorways) && !back.doorways.some(o => o?.to === r.id))
        out.warn("ONE_WAY_DOOR", dp, `room "${d.to}" has no doorway back to "${r.id}"`);
    });

    const spawnId = idChecker(out, `spawn in room "${r.id}"`);
    if (!Array.isArray(r.spawns) || r.spawns.length === 0) out.error("INVALID", p + ".spawns", "at least one spawn is required");
    else r.spawns.forEach((s, si) => {
      const sp = `${p}.spawns[${si}]`;
      spawnId(sp + ".id", s?.id);
      if (!isVec3(s?.position) || !Number.isFinite(s?.yaw)) out.error("INVALID", sp, "spawn needs position and yaw");
      else if (isRecord(b) && isVec3(b.min) && isVec3(b.max) && !inBounds(s.position, b))
        out.error("ANCHOR_OUT_OF_BOUNDS", sp + ".position", `spawn "${s.id}" is outside room "${r.id}" bounds`);
    });

    if (!Array.isArray(r.anchors)) out.error("INVALID", p + ".anchors", "anchors must be an array");
    else r.anchors.forEach((a, ai) => {
      const ap = `${p}.anchors[${ai}]`;
      checkAnchor(a, ap, r, out, anchorId);
      const limit = a?.type === "frame" ? MEMORY_SLOTS : a?.type === "sculpture" ? SCULPTURE_SLOTS : 0;
      if (!limit) return;
      if (!Number.isInteger(a.slot) || a.slot < 0 || a.slot >= limit) return out.error("INVALID", ap + ".slot", `${a.type} slot must be 0..${limit - 1}`);
      const m = slots[a.type];
      if (m.has(a.slot)) out.error("DUPLICATE_ID", ap + ".slot", `${a.type} slot ${a.slot} already used at ${m.get(a.slot)}`);
      else m.set(a.slot, ap);
    });
  });

  // corridors (Blender v1.2): link two known rooms, carry bounds + collision boxes + nav floor
  (Array.isArray(json.corridors) ? json.corridors : []).forEach((c, ci) => {
    const p = `$.corridors[${ci}]`;
    if (!ids.has(c?.from) || !ids.has(c?.to)) out.error("BAD_DOORWAY", p, `corridor links unknown room(s) ${c?.from}-${c?.to}`);
    if (!isRecord(c?.bounds) || !isVec3(c.bounds.min) || !isVec3(c.bounds.max)) out.error("INVALID", p + ".bounds", "corridor needs bounds");
    if (!Array.isArray(c?.collision?.boxes) || !c.collision.boxes.every(b => isVec3(b?.min) && isVec3(b?.max) && b.min.every((v, i) => v <= b.max[i])))
      out.error("INVALID", p + ".collision", "corridor collision boxes need min <= max");
  });
  // exterior (room "00"): anchors and spawns without bounds
  if (isRecord(json.exterior)) {
    const ext = { id: "00", bounds: null };
    (json.exterior.anchors ?? []).forEach((a, ai) => checkAnchor(a, `$.exterior.anchors[${ai}]`, ext, out, anchorId));
    (json.exterior.spawns ?? []).forEach((s, si) => { if (!isVec3(s?.position) || !Number.isFinite(s?.yaw)) out.error("INVALID", `$.exterior.spawns[${si}]`, "spawn needs position and yaw"); });
  }

  if (json.defaultRoom !== undefined && !ids.has(json.defaultRoom)) out.error("INVALID", "$.defaultRoom", `unknown room "${json.defaultRoom}"`);
  if (slots.frame.size !== MEMORY_SLOTS) out.warn("SLOTS", "$", `${slots.frame.size}/${MEMORY_SLOTS} memory frame slots placed`);
  if (slots.sculpture.size !== SCULPTURE_SLOTS) out.warn("SLOTS", "$", `${slots.sculpture.size}/${SCULPTURE_SLOTS} sculpture slots placed`);
  return out.done();
}

/** Neighbour room ids reachable through one doorway. */
export const neighbours = (manifest, id) => [...new Set((manifest.rooms.find(r => r.id === id)?.doorways ?? []).map(d => d.to))];

// Character asset manifest contract (v1). See docs/engine/CONTRACTS.md.
// Pure: no three.js import. Morph names mirror AVATAR_MORPHS in src/lib/museum-contract.mjs (a test keeps them equal);
// public/templates cannot import from src/, so the list is copied here.
import { isRecord, isNonEmptyString, majorOf, issues, fileChecker, idChecker } from "./common.js";

export const CHARACTER_MANIFEST_VERSION = "1.0.0";
export const SUPPORTED_MAJOR = 1;
export const BASES = { male: "m1", female: "f1" };  // = AVATAR_BASES him/her
export const MORPH_TARGETS = Object.freeze(["height", "build", "head", "faceWidth", "jaw", "cheek", "eyeSize", "eyeTilt", "eyeGap",
  "noseWidth", "noseLength", "lipFull", "browHeight"]);
export const SLOTS = Object.freeze(["hair", "brows", "facialHair", "clothing", "shoes", "accessories"]);

/** Canonical humanoid bones (VRM 1.0 humanoid names). Required ones must be mapped on every base mesh. */
export const REQUIRED_BONES = Object.freeze([
  "hips", "spine", "chest", "neck", "head",
  "leftUpperLeg", "leftLowerLeg", "leftFoot", "rightUpperLeg", "rightLowerLeg", "rightFoot",
  "leftShoulder", "leftUpperArm", "leftLowerArm", "leftHand",
  "rightShoulder", "rightUpperArm", "rightLowerArm", "rightHand"
]);
export const OPTIONAL_BONES = Object.freeze([
  "upperChest", "jaw", "leftEye", "rightEye", "leftToes", "rightToes",
  ...["Thumb", "Index", "Middle", "Ring", "Little"].flatMap(f => ["left", "right"].flatMap(s =>
    ["Proximal", "Intermediate", "Distal"].map(j => `${s}${f}${j}`)))
]);
export const CANONICAL_BONES = Object.freeze([...REQUIRED_BONES, ...OPTIONAL_BONES]);

/** Clip names gameplay asks for. Missing ones are warnings: gameplay falls back to procedural poses. */
export const ANIMATION_CLIPS = Object.freeze([
  "idle", "walk", "run", "turn_left", "turn_right",
  "sit_down", "sit_idle", "stand_up",
  "hold_hand_walk", "waltz_lead", "waltz_follow", "twirl_lead", "twirl_follow", "dip_lead", "dip_follow",
  "kneel_hand_kiss", "receive_hand_kiss", "tiptoe_kiss", "receive_kiss",
  "selfie_hold", "pose_peace", "pose_heart", "wave", "cheers", "eat", "drink",
  "play_piano", "release_lantern", "make_wish", "talk"
]);

/**
 * @typedef {{ id: string, file: string, skeleton: string, morphs: string[] }} BaseMesh
 * @typedef {{ id: string, slot: string, file: string, bases: string[], hides?: string[] }} SlotItem
 * @typedef {{
 *   version: string, units: "metres", up: "+Y", handedness: "right", label?: string,
 *   bases: { male: BaseMesh, female: BaseMesh },
 *   skeletons: Record<string, { boneMap: Record<string, string> }>,   canonical -> name in the GLB
 *   items: SlotItem[],
 *   animations: { file: string, clips: string[] }[]
 * }} CharacterManifest
 */

/**
 * @param {unknown} json
 * @param {{ exists?: (file: string) => boolean }} [opts]
 * @returns {import("./common.js").ValidationResult}
 */
export function validateCharacterManifest(json, opts = {}) {
  const out = issues();
  if (!isRecord(json)) { out.error("INVALID", "$", "manifest must be an object"); return out.done(); }
  if (majorOf(json.version) !== SUPPORTED_MAJOR) {
    out.error("UNSUPPORTED_VERSION", "$.version", `character manifest version ${JSON.stringify(json.version)} is not supported (need ${SUPPORTED_MAJOR}.x)`);
    return out.done();
  }
  if (!["metres", "meters", "metre", "meter"].includes(json.units)) out.error("INVALID", "$.units", 'units must be "metres"');
  if (json.up !== "+Y" || json.handedness !== "right") out.error("INVALID", "$.up", 'axes must be up "+Y", handedness "right"');
  const file = fileChecker(out, opts.exists);
  const skeletons = isRecord(json.skeletons) ? json.skeletons : {};
  if (!isRecord(json.skeletons)) out.error("INVALID", "$.skeletons", "skeletons must be an object");

  Object.entries(skeletons).forEach(([sid, s]) => {
    const p = `$.skeletons.${sid}.boneMap`;
    if (!isRecord(s?.boneMap)) return out.error("INVALID", p, "boneMap must map canonical names to GLB bone names");
    for (const b of REQUIRED_BONES) if (!isNonEmptyString(s.boneMap[b])) out.error("MISSING_BONE", `${p}.${b}`, `required bone "${b}" is not mapped`);
    for (const b of Object.keys(s.boneMap)) if (!CANONICAL_BONES.includes(b)) out.warn("UNKNOWN_BONE", `${p}.${b}`, `"${b}" is not a canonical bone`);
    const targets = Object.values(s.boneMap);
    if (new Set(targets).size !== targets.length) out.error("DUPLICATE_ID", p, "two canonical bones map to the same GLB bone");
  });

  const baseId = idChecker(out, "base");
  const baseIds = new Set();
  if (!isRecord(json.bases)) out.error("INVALID", "$.bases", "bases {male, female} required");
  else for (const sex of Object.keys(BASES)) {
    const b = json.bases[sex], p = `$.bases.${sex}`;
    if (!isRecord(b)) { out.error("INVALID", p, `${sex} base mesh is required`); continue; }
    baseId(p + ".id", b.id); baseIds.add(b.id);
    if (b.id !== BASES[sex]) out.error("INVALID", p + ".id", `${sex} base id must be "${BASES[sex]}" (museum contract AVATAR_BASES)`);
    file(p + ".file", b.file);
    if (!(b.skeleton in skeletons)) out.error("INVALID", p + ".skeleton", `unknown skeleton "${b.skeleton}"`);
    const morphs = Array.isArray(b.morphs) ? b.morphs : [];
    for (const m of MORPH_TARGETS) if (!morphs.includes(m)) out.error("MISSING_MORPH", p + ".morphs", `morph target "${m}" is missing`);
    for (const m of morphs) if (!MORPH_TARGETS.includes(m)) out.warn("UNKNOWN_MORPH", p + ".morphs", `morph "${m}" is not in the avatar contract`);
  }

  const itemId = idChecker(out, "item");
  (Array.isArray(json.items) ? json.items : (out.error("INVALID", "$.items", "items must be an array"), [])).forEach((it, i) => {
    const p = `$.items[${i}]`;
    if (!isRecord(it)) return out.error("INVALID", p, "item must be an object");
    itemId(p + ".id", it.id);
    if (!SLOTS.includes(it.slot)) out.error("INVALID", p + ".slot", `slot must be one of ${SLOTS.join(", ")}`);
    file(p + ".file", it.file);
    if (!Array.isArray(it.bases) || !it.bases.length || !it.bases.every(b => baseIds.has(b))) out.error("INVALID", p + ".bases", "bases must list known base ids");
  });

  const clips = new Set();
  (Array.isArray(json.animations) ? json.animations : (out.error("INVALID", "$.animations", "animations must be an array"), [])).forEach((a, i) => {
    file(`$.animations[${i}].file`, a?.file);
    (Array.isArray(a?.clips) ? a.clips : []).forEach(c => {
      if (clips.has(c)) out.error("DUPLICATE_ID", `$.animations[${i}].clips`, `clip "${c}" is defined twice`);
      clips.add(c);
    });
  });
  for (const c of ANIMATION_CLIPS) if (!clips.has(c)) out.warn("MISSING_CLIP", "$.animations", `clip "${c}" not provided; gameplay uses its procedural fallback`);
  return out.done();
}

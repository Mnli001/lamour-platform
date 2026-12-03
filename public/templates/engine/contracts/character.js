// Character asset manifest contract (v1). See docs/engine/CONTRACTS.md.
// Pure: no three.js import. Morph names mirror AVATAR_MORPHS in src/lib/museum-contract.mjs (a test keeps them equal);
// public/templates cannot import from src/, so the list is copied here.
import { isRecord, isNonEmptyString, majorOf, issues, fileChecker, idChecker } from "./common.js";

export const CHARACTER_MANIFEST_VERSION = "1.0.0";
export const SUPPORTED_MAJOR = 1;
export const BASES = { male: "m1", female: "f1" };  // = AVATAR_BASES him/her
/** Real base files from the character session (lamour-chars 2e1c3cd, art-src/characters/build/), Draco-compressed. */
export const BASE_FILES = Object.freeze({ m1: "male_m1.glb", f1: "female_f1.glb" });
/** Extra outfits: the same body in another outfit, one file each (default outfit is BASE_FILES). */
export const OUTFIT_FILES = Object.freeze({ m1: ["male_m1_evening.glb", "male_m1_gown.glb", "male_m1_white.glb"], f1: ["female_f1_evening.glb", "female_f1_gown.glb", "female_f1_white.glb"] });
/** GLB for a look's outfit choice (look.suit for m1, look.dress for f1); the index wraps over the outfit sets. */
export function outfitFile(base, index = 0) {
    const all = [BASE_FILES[base], ...(OUTFIT_FILES[base] || [])];
    const n = Math.trunc(Number(index)) || 0;
    return all[((n % all.length) + all.length) % all.length];
}
/** CC-BY garments by file: the site must show the credit wherever that outfit appears (CC0 outfits need none). */
export const OUTFIT_CREDITS = Object.freeze({
    "female_f1.glb": "Black cocktail dress — punkduck (CC-BY)",
    "female_f1_evening.glb": "F Dress 09 — Mindfront (CC-BY)",
    "female_f1_gown.glb": "Elvs Evening Gown1 — Elvaerwyn (CC-BY)",
    "female_f1_white.glb": "Elvs Goddess Dress1 — Elvaerwyn (CC-BY)",
});

// Avatar morphs (museum contract AVATAR_MORPHS, 13): `height` is a uniform root scale; the other 12 are signed mesh morphs,
// each shipped as a pair `<name>` (value > 0) and `<name>_neg` (value < 0).
export const SCALE_MORPHS = Object.freeze(["height"]);
export const MESH_MORPHS = Object.freeze(["build", "head", "faceWidth", "jaw", "cheek", "eyeSize", "eyeTilt", "eyeGap",
  "noseWidth", "noseLength", "lipFull", "browHeight"]);
export const EXTRA_MORPHS = Object.freeze(["lid_mono", "lid_hooded", "smile"]);   // lids follow avatar `lid`; smile is expression
export const REQUIRED_MORPH_TARGETS = Object.freeze(MESH_MORPHS.flatMap(n => [n, `${n}_neg`]));
/** Facial expression controls (MakeHuman CC0 "faceunits01", ARKit names): blink, smile, brows, jaw, mouth shapes. */
export const FACE_MORPHS = Object.freeze([
  "browDownLeft", "browDownRight", "browInnerUp", "browOuterUpLeft", "browOuterUpRight", "cheekPuff",
  "cheekSquintLeft", "cheekSquintRight", "eyeBlinkLeft", "eyeBlinkRight", "eyeLookDownLeft", "eyeLookDownRight",
  "eyeLookInLeft", "eyeLookInRight", "eyeLookOutLeft", "eyeLookOutRight", "eyeLookUpLeft", "eyeLookUpRight",
  "eyeSquintLeft", "eyeSquintRight", "eyeWideLeft", "eyeWideRight", "jawForward", "jawLeft", "jawOpen", "jawRight",
  "mouthClose", "mouthDimpleLeft", "mouthDimpleRight", "mouthFrownLeft", "mouthFrownRight", "mouthFunnel",
  "mouthLeft", "mouthLowerDownLeft", "mouthLowerDownRight", "mouthPressLeft", "mouthPressRight", "mouthPucker",
  "mouthRight", "mouthRollLower", "mouthRollUpper", "mouthShrugLower", "mouthShrugUpper", "mouthSmileLeft",
  "mouthSmileRight", "mouthStretchLeft", "mouthStretchRight", "mouthUpperUpLeft", "mouthUpperUpRight",
  "noseSneerLeft", "noseSneerRight", "tongueOut"]);
/** Lip-sync mouth shapes (MakeHuman CC0 "visemes01"). */
export const VISEME_MORPHS = Object.freeze([
  "vis_aa_02", "vis_aa_ah_ax_01", "vis_ao_03", "vis_aw_09", "vis_ay_11", "vis_d_t_n_19", "vis_er_05",
  "vis_ey_eh_uh_04", "vis_f_v_18", "vis_h_12", "vis_k_g_ng_20", "vis_l_14", "vis_ow_08", "vis_oy_10", "vis_p_b_m_21",
  "vis_r_13", "vis_s_z_15", "vis_sh_ch_jh_zh_16", "vis_sil_00", "vis_th_dh_17", "vis_w_uw_07", "vis_y_iy_ih_ix_06"]);
/** Every morph target name a base mesh carries (glTF `extras.targetNames`). */
export const MORPH_TARGETS = Object.freeze([...REQUIRED_MORPH_TARGETS, ...EXTRA_MORPHS, ...FACE_MORPHS, ...VISEME_MORPHS]);
// shortcut: the character session gave no height range; +-6% at avatar height -1..1 until they specify one
export const HEIGHT_SCALE_RANGE = 0.06;

/** Avatar morph values (-1..1) -> { morph target name: weight 0..1 } plus the uniform root scale. */
export function morphWeights(morph = {}) {
  const weights = Object.fromEntries(MORPH_TARGETS.map(n => [n, 0]));
  for (const n of MESH_MORPHS) {
    const v = Math.max(-1, Math.min(1, Number(morph[n]) || 0));
    if (v > 0) weights[n] = v; else if (v < 0) weights[`${n}_neg`] = -v;
  }
  const h = Math.max(-1, Math.min(1, Number(morph.height) || 0));
  return { weights, rootScale: 1 + h * HEIGHT_SCALE_RANGE };
}

/** Anchor empties on every base mesh (parent bone in brackets): eyes/lips [head], hand_L/R [wrist], waist [spine03], seat [root]. */
export const ANCHOR_NODES = Object.freeze(["anchor_eyes", "anchor_lips", "anchor_hand_L", "anchor_hand_R", "anchor_waist", "anchor_seat"]);
/** Camera eye height: anchor_eyes world Y at rest (scale 1) times the avatar root scale. */
export const eyeHeight = (anchorEyesY, rootScale = 1) => anchorEyesY * rootScale;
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

/**
 * MakeHuman default rig (163 bones) -> canonical. Split bones (upperarm01/02, lowerleg01/02...) use the upper
 * segment (01), which carries the parent joint's rotation. MakeHuman spine runs spine05 (lowest) .. spine01 (top).
 * Shoulder = clavicle (shoulder01 is a helper between clavicle and upper arm). Thumb = finger1, little = finger5.
 */
export const MAKEHUMAN_BONE_MAP = Object.freeze({
  hips: "root", spine: "spine05", chest: "spine03", upperChest: "spine01", neck: "neck01", head: "head",
  jaw: "jaw", leftEye: "eye.L", rightEye: "eye.R",
  ...Object.fromEntries([["left", "L"], ["right", "R"]].flatMap(([s, k]) => [
    [`${s}UpperLeg`, `upperleg01.${k}`], [`${s}LowerLeg`, `lowerleg01.${k}`], [`${s}Foot`, `foot.${k}`], [`${s}Toes`, `toe1-1.${k}`],
    [`${s}Shoulder`, `clavicle.${k}`], [`${s}UpperArm`, `upperarm01.${k}`], [`${s}LowerArm`, `lowerarm01.${k}`], [`${s}Hand`, `wrist.${k}`],
    ...["Thumb", "Index", "Middle", "Ring", "Little"].flatMap((f, fi) =>
      ["Proximal", "Intermediate", "Distal"].map((j, ji) => [`${s}${f}${j}`, `finger${fi + 1}-${ji + 1}.${k}`]))
  ]))
});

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
    for (const m of REQUIRED_MORPH_TARGETS) if (!morphs.includes(m)) out.error("MISSING_MORPH", p + ".morphs", `morph target "${m}" is missing`);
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

/** glTF JSON of a .glb (header + first chunk only; no buffers, no Draco decode). Works on ArrayBuffer/Uint8Array/Buffer. */
export function glbJson(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(16, true) !== 0x4e4f534a) throw new Error("not a GLB with a JSON chunk");
  return JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + dv.getUint32(12, true))));
}

/**
 * Checks a real base mesh's glTF JSON against the contract: skin bones for the bone map, morph target names on
 * every morphing mesh, anchor empties.
 * @param {any} gltf  parsed glTF JSON
 * @param {{ boneMap?: Record<string,string> }} [opts]
 */
export function validateCharacterGltf(gltf, { boneMap = MAKEHUMAN_BONE_MAP } = {}) {
  const out = issues();
  const nodes = gltf?.nodes ?? [], skin = gltf?.skins?.[0];
  if (!skin) { out.error("INVALID", "$.skins", "no skin"); return out.done(); }
  const joints = new Set(skin.joints.map(i => nodes[i]?.name));
  for (const [canon, bone] of Object.entries(boneMap))
    if (!joints.has(bone)) out.error(REQUIRED_BONES.includes(canon) ? "MISSING_BONE" : "MISSING_OPTIONAL_BONE", `$.skins[0].${canon}`, `bone "${bone}" (${canon}) not in the skin`);
  for (const b of REQUIRED_BONES) if (!(b in boneMap)) out.error("MISSING_BONE", "$.boneMap", `required bone "${b}" is not mapped`);
  const morphing = (gltf.meshes ?? []).filter(m => m.primitives?.some(p => p.targets?.length));
  if (!morphing.length) out.error("MISSING_MORPH", "$.meshes", "no mesh has morph targets");
  for (const m of morphing) {
    const names = m.extras?.targetNames ?? [];
    if (names.length !== m.primitives[0].targets.length) out.error("INVALID", `$.meshes.${m.name}`, "extras.targetNames does not match the target count");
    for (const t of REQUIRED_MORPH_TARGETS) if (!names.includes(t)) out.error("MISSING_MORPH", `$.meshes.${m.name}`, `morph target "${t}" missing`);
    for (const t of names) if (!MORPH_TARGETS.includes(t)) out.warn("UNKNOWN_MORPH", `$.meshes.${m.name}`, `morph target "${t}" not in the contract`);
    for (const t of SCALE_MORPHS) if (names.includes(t)) out.warn("SCALE_AS_MORPH", `$.meshes.${m.name}`, `"${t}" should be a root scale, not a morph`);
  }
  const names = new Set(nodes.map(n => n.name));
  for (const a of ANCHOR_NODES) if (!names.has(a)) out.error("MISSING_ANCHOR", "$.nodes", `anchor empty "${a}" missing`);
  return out.done();
}

/** World-space rest position (three space, scale 1) of a named node, composing TRS up the parent chain. */
export function restPosition(gltf, name) {
  const nodes = gltf.nodes, parent = new Map();
  nodes.forEach((n, i) => (n.children ?? []).forEach(c => parent.set(c, i)));
  let i = nodes.findIndex(n => n.name === name);
  if (i < 0) return null;
  let p = [0, 0, 0];
  for (; i !== undefined; i = parent.get(i)) {
    const n = nodes[i], s = n.scale ?? [1, 1, 1], [x, y, z, w] = n.rotation ?? [0, 0, 0, 1], t = n.translation ?? [0, 0, 0];
    const v = [p[0] * s[0], p[1] * s[1], p[2] * s[2]];
    // v' = v + w*u + q x u, u = 2 (q x v)
    const u = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
    p = [v[0] + w * u[0] + (y * u[2] - z * u[1]) + t[0], v[1] + w * u[1] + (z * u[0] - x * u[2]) + t[1], v[2] + w * u[2] + (x * u[1] - y * u[0]) + t[2]];
  }
  return p;
}

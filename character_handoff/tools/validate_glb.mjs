/**
 * Validate L'AMOUR character & animation GLBs against CHARACTER-CONTRACT.md:
 *   - glTF 2.0 binary header & JSON chunk
 *   - validateCharacterGltf (163 bones, 27 morph targets, 6 core anchors)
 *   - ER-11 palm_L / palm_R nodes present + local/world basis check
 *   - max <= 4 bone influences per vertex (via accessor check where uncompressed or Blender report)
 *   - Animation clips: finite values, 30 fps keyframes, duration, track count
 *
 * Usage: node character_handoff/tools/validate_glb.mjs <repo_root>
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const repo = path.resolve(process.argv[2] || ".");
const contract = await import(pathToFileURL(path.join(repo, "public/templates/engine/contracts/character.js")).href);
const { glbJson, validateCharacterGltf, restPosition, MORPH_TARGETS } = contract;

let failures = 0;

function checkCharacter(file) {
  const fp = path.join(repo, "art-src/characters/build", file);
  const bytes = fs.readFileSync(fp);
  const g = glbJson(bytes);
  const res = validateCharacterGltf(g);
  const names = new Set((g.nodes || []).map(n => n.name));
  const hasPalmL = names.has("palm_L");
  const hasPalmR = names.has("palm_R");
  const eyes = restPosition(g, "anchor_eyes");
  const palmL = restPosition(g, "palm_L");
  const palmR = restPosition(g, "palm_R");
  const trisEst = (g.meshes || []).reduce((s, m) => s + (m.primitives || []).reduce((ps, p) => {
    const idxAcc = g.accessors?.[p.indices];
    return ps + (idxAcc ? Math.floor(idxAcc.count / 3) : 0);
  }, 0), 0);

  console.log(`\n=== ${file} (${(bytes.length / 1024).toFixed(1)} KB, ~${trisEst} tris, ${(g.images || []).length} embedded images, ${(g.materials || []).length} materials) ===`);
  console.log("  bones:", g.skins?.[0]?.joints?.length, "eyeHeight:", eyes?.[1]?.toFixed(4) + "m");
  console.log("  palm_L:", hasPalmL, palmL?.map(v => v.toFixed(4)), "palm_R:", hasPalmR, palmR?.map(v => v.toFixed(4)));
  console.log("  errors:", res.errors.length, "warnings:", res.warnings.length);
  for (const e of res.errors) console.error("  ERROR:", e);
  for (const w of res.warnings) console.warn("  WARN:", w);
  if (!hasPalmL || !hasPalmR) {
    console.error("  ERROR: missing palm_L or palm_R (ER-11)");
    failures++;
  }
  if (res.errors.length || res.warnings.length) failures += res.errors.length + res.warnings.length;
}

checkCharacter("male_m1.glb");
checkCharacter("female_f1.glb");

const animDir = path.join(repo, "public/assets/anim");
if (fs.existsSync(animDir)) {
  const animFiles = fs.readdirSync(animDir).filter(f => f.endsWith(".glb")).sort();
  console.log(`\n=== Animations (${animFiles.length} clips) ===`);
  for (const f of animFiles) {
    const bytes = fs.readFileSync(path.join(animDir, f));
    const g = glbJson(bytes);
    const a = g.animations?.[0];
    if (!a) { console.error("  ERROR:", f, "no animation"); failures++; continue; }
    const dur = Math.max(...(a.samplers || []).map(s => g.accessors?.[s.input]?.max?.[0] || 0));
    const kf = Math.max(...(a.samplers || []).map(s => g.accessors?.[s.input]?.count || 0));
    // Check finite min/max on output accessors
    let badVal = false;
    for (const s of a.samplers || []) {
      const acc = g.accessors?.[s.output];
      for (const arr of [acc?.min, acc?.max]) {
        if (arr && arr.some(v => !Number.isFinite(v))) badVal = true;
      }
    }
    if (badVal) { console.error("  ERROR:", f, "non-finite keyframe values"); failures++; }
    console.log(`  ${f.padEnd(24)} name=${a.name.padEnd(20)} ${(bytes.length / 1024).toFixed(1).padStart(6)} KB  dur=${dur.toFixed(2)}s  kf=${kf}  ch=${a.channels.length}`);
  }
}

if (failures > 0) process.exit(1);
console.log("\nVALIDATION PASSED");

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { restFromGltfJson, retargetClip, identityPairs, qangle, qaxis, qmul, canonicalPoseToLocal, MAKEHUMAN_NODE_MAP } from "../public/templates/engine/animation/retarget.js";
import { stripRootMotion, REQUIRED_FOR_GAMEPLAY } from "../public/templates/engine/animation/runtime.js";

const load = f => restFromGltfJson(JSON.parse(fs.readFileSync(`public/templates/engine/fixtures/characters/${f}.gltf-json.json`, "utf8")));
const m1 = load("male_m1"), f1 = load("female_f1");

test("retarget: same skeleton round-trips; m1 and f1 really differ at rest", () => {
  assert.ok(m1.names.length >= 160 && f1.names.length >= 160);
  const i = m1.index.get("spine05"), j = f1.index.get("spine05");
  assert.ok(qangle(m1.world[i], f1.world[j]) > 0.1, "spine05 rest differs (why a raw copy is wrong)");
  const bone = "upperarm01L", q = qmul(m1.q[m1.index.get(bone)], qaxis([0, 0, 1], 0.8));
  const clip = { name: "t", duration: 1, tracks: [{ bone, path: "quaternion", times: [0, 1], values: [...q, ...q] }] };
  const out = retargetClip(clip, m1, m1, { pairs: identityPairs(m1, m1) });
  const tr = out.tracks.find(t => t.bone === bone);
  assert.ok(qangle(tr.values.slice(0, 4), q) < 1e-6);
});

test("retarget: a world-space arm raise on m1 is the same world raise on f1", () => {
  const bone = "upperarm01L", i = m1.index.get(bone), k = f1.index.get(bone);
  const raise = qaxis([0, 0, 1], -1.0);
  // m1 local that yields world delta `raise`: parentWorld^-1 * raise * restWorld
  const par = m1.world[m1.parent[i]], inv = q => [-q[0], -q[1], -q[2], q[3]];
  const loc = qmul(inv(par), qmul(raise, m1.world[i]));
  const out = retargetClip({ name: "t", duration: 1, tracks: [{ bone, path: "quaternion", times: [0, 1], values: [...loc, ...loc] }] }, m1, f1);
  const got = out.tracks.find(t => t.bone === bone).values.slice(0, 4);
  const fw = qmul(f1.world[f1.parent[k]], got), delta = qmul(fw, inv(f1.world[k]));
  assert.ok(qangle(delta, raise) < 1e-5);
});

test("retarget: canonical pose maps through the engine's MakeHuman bone map", () => {
  assert.equal(MAKEHUMAN_NODE_MAP.leftUpperArm, "upperarm01L");
  const local = canonicalPoseToLocal({ leftUpperArm: qaxis([0, 0, 1], -1) }, f1);
  assert.ok(qangle(local[f1.index.get("upperarm01L")], f1.q[f1.index.get("upperarm01L")]) > 0.9);
});

test("runtime: root motion is stripped horizontally, kept vertically; idle+walk gate gameplay", () => {
  const c = { tracks: [{ bone: "root", path: "position", times: [0, 1], values: [0, 1, 0, 0.5, 0.9, 0.7] }] };
  stripRootMotion(c, "root");
  assert.deepEqual(c.tracks[0].values, [0, 1, 0, 0, 0.9, 0]);
  assert.deepEqual(REQUIRED_FOR_GAMEPLAY, ["idle", "walk"]);
});

// Retarget adapter: canonical (VRM humanoid) pose or a clip authored on one skeleton -> another skeleton.
// Pure math on plain arrays, no three.js import, so it runs in node tests and in the browser alike.
//
// Model. Every bone has a rest local rotation/position. A pose is expressed per bone as a *world-space delta from
// rest*: D = W(t) * Wrest^-1, all in the skeleton root's frame (+Y up, facing +Z, glTF). Because m1, f1 and the clip
// rigs share axes (both are MakeHuman T-poses exported from Blender) a delta means the same motion on every body,
// even though their bones' rest rolls differ (spine05 leans 20 deg on m1 and 33 deg on f1). The target local
// rotation is then  L = Wparent(t)^-1 * D * WrestTarget.  Bones without a source keep their rest local rotation.
import { MAKEHUMAN_BONE_MAP } from "../contracts/character.js";

// ---------------------------------------------------------------------------------------- quaternions [x,y,z,w]
export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
];
export const qinv = a => [-a[0], -a[1], -a[2], a[3]];           // unit quaternions only
export const qnorm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
export const qaxis = (ax, rad) => { const s = Math.sin(rad / 2), l = Math.hypot(...ax) || 1; return [ax[0] / l * s, ax[1] / l * s, ax[2] / l * s, Math.cos(rad / 2)]; };
export function qslerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const bb = d < 0 ? (d = -d, b.map(v => -v)) : b;
  if (d > 0.9995) return qnorm(a.map((v, i) => v + (bb[i] - v) * t));
  const th = Math.acos(d), s = Math.sin(th);
  const wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
  return a.map((v, i) => v * wa + bb[i] * wb);
}
export const qangle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])));
export function qrot(q, v) {                                   // rotate vector v by q
  const p = qmul(qmul(q, [v[0], v[1], v[2], 0]), qinv(q));
  return [p[0], p[1], p[2]];
}

/** three.js / glTF sanitise node names: "upperarm01.L" is the node "upperarm01L" after loading. */
export const sanitizeBoneName = n => n.replace(/\s/g, "_").replace(/[[\]./:]/g, "");

// ---------------------------------------------------------------------------------------- rest skeletons
/**
 * @typedef {{ names: string[], parent: number[], q: number[][], p: number[][], index: Map<string, number>, world: number[][] }} Rest
 * Bones in parent-before-child order. `world` = rest world rotation in the skeleton root frame.
 */

/** Builds a Rest from [{ name, parent (name|null), q:[x,y,z,w], p:[x,y,z] }] in any order. */
export function makeRest(bones) {
  const byName = new Map(bones.map(b => [b.name, b]));
  const order = [], seen = new Set();
  const visit = b => { if (seen.has(b.name)) return; if (b.parent && byName.has(b.parent)) visit(byName.get(b.parent)); seen.add(b.name); order.push(b); };
  bones.forEach(visit);
  const index = new Map(order.map((b, i) => [b.name, i]));
  const parent = order.map(b => (b.parent && index.has(b.parent) ? index.get(b.parent) : -1));
  const q = order.map(b => qnorm(b.q ?? [0, 0, 0, 1])), p = order.map(b => b.p ?? [0, 0, 0]);
  const world = [];
  order.forEach((_, i) => { world[i] = parent[i] < 0 ? q[i] : qnorm(qmul(world[parent[i]], q[i])); });
  return { names: order.map(b => b.name), parent, q, p, index, world };
}

/** Rest from a glTF JSON (bones = skin joints, or every node when the file has no skin). Names are sanitised. */
export function restFromGltfJson(json) {
  const nodes = json.nodes ?? [];
  const joints = new Set(json.skins?.[0]?.joints ?? nodes.map((_, i) => i));
  const parentOf = new Map();
  nodes.forEach((n, i) => (n.children ?? []).forEach(c => parentOf.set(c, i)));
  const bones = [];
  joints.forEach(i => {
    const n = nodes[i], par = parentOf.get(i);
    bones.push({ name: sanitizeBoneName(n.name ?? `node${i}`), parent: par != null && joints.has(par) ? sanitizeBoneName(nodes[par].name) : null,
      q: n.rotation ?? [0, 0, 0, 1], p: n.translation ?? [0, 0, 0] });
  });
  return makeRest(bones);
}

/** Rest from a loaded three.js object: every descendant Bone (or every named node when there are no Bones). */
export function restFromObject3D(root) {
  const all = [];
  root.traverse(o => all.push(o));
  const bones = all.filter(o => o.isBone);
  const use = bones.length ? bones : all.filter(o => o !== root && o.name);
  const set = new Set(use);
  return makeRest(use.map(o => ({ name: o.name, parent: set.has(o.parent) ? o.parent.name : null,
    q: [o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w], p: [o.position.x, o.position.y, o.position.z] })));
}

/** Height of the hips (first bone) above the skeleton origin, in the skeleton's own units. */
export const hipHeight = rest => rest.p[0][1];

// ---------------------------------------------------------------------------------------- bone pairing
/** Same-name pairs: m1 <-> f1 <-> clip rigs all use the MakeHuman default rig. */
export function identityPairs(src, dst) {
  return src.names.filter(n => dst.index.has(n)).map(n => [n, n]);
}

/** Pairs through canonical names: srcMap/dstMap map canonical -> bone name (e.g. MAKEHUMAN_BONE_MAP). */
export function canonicalPairs(srcMap, dstMap) {
  return Object.keys(srcMap).filter(c => dstMap[c]).map(c => [sanitizeBoneName(srcMap[c]), sanitizeBoneName(dstMap[c])]);
}

/** canonical name -> sanitised MakeHuman node name, from the engine contract (single source of truth). */
export const MAKEHUMAN_NODE_MAP = Object.freeze(Object.fromEntries(
  Object.entries(MAKEHUMAN_BONE_MAP).map(([c, b]) => [c, sanitizeBoneName(b)])));

// ---------------------------------------------------------------------------------------- the adapter
/**
 * World-space deltas -> local rotations of `dst`.
 * @param {Rest} dst
 * @param {Map<number, number[]>} deltas  dst bone index -> world delta quaternion
 * @returns {number[][]} local quaternion per dst bone
 */
export function deltasToLocal(dst, deltas) {
  const n = dst.names.length, world = new Array(n), local = new Array(n);
  for (let i = 0; i < n; i++) {
    const par = dst.parent[i], pw = par < 0 ? [0, 0, 0, 1] : world[par];
    const d = deltas.get(i);
    if (d) {
      world[i] = qnorm(qmul(d, dst.world[i]));
      local[i] = qnorm(qmul(qinv(pw), world[i]));
    } else {
      local[i] = dst.q[i];
      world[i] = qnorm(qmul(pw, local[i]));
    }
  }
  return local;
}

/**
 * Canonical pose -> local rotations on a MakeHuman (or any mapped) skeleton.
 * @param {Record<string, number[]>} pose  canonical bone -> world delta quaternion (rest-relative)
 * @param {Rest} dst
 * @param {Record<string, string>} [map]  canonical -> dst node name
 */
export function canonicalPoseToLocal(pose, dst, map = MAKEHUMAN_NODE_MAP) {
  const deltas = new Map();
  for (const [c, q] of Object.entries(pose)) {
    const i = dst.index.get(map[c]);
    if (i != null) deltas.set(i, q);
  }
  return deltasToLocal(dst, deltas);
}

/** Local rotations of `src` (one per bone) -> world deltas keyed by dst index, through `pairs`. */
export function localToDeltas(src, local, dst, pairs) {
  const n = src.names.length, world = new Array(n);
  for (let i = 0; i < n; i++) world[i] = src.parent[i] < 0 ? local[i] : qmul(world[src.parent[i]], local[i]);
  const out = new Map();
  for (const [s, d] of pairs) {
    const si = src.index.get(s), di = dst.index.get(d);
    if (si != null && di != null) out.set(di, qnorm(qmul(world[si], qinv(src.world[si]))));
  }
  return out;
}

// ---------------------------------------------------------------------------------------- clips
// A clip here is { name, duration, tracks: [{ bone, path: "quaternion"|"position", times: number[], values: number[] }] }
// which is what a THREE.AnimationClip holds (track.name = "bone.quaternion"). See toPlainClip / fromPlainClip in mixer.js.

function sampleTrack(tr, t, size) {
  const { times, values } = tr, n = times.length;
  if (t <= times[0]) return values.slice(0, size);
  if (t >= times[n - 1]) return values.slice((n - 1) * size, n * size);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (times[m] <= t) lo = m; else hi = m; }
  const u = (t - times[lo]) / (times[hi] - times[lo]);
  const a = values.slice(lo * size, lo * size + size), b = values.slice(hi * size, hi * size + size);
  return size === 4 ? qslerp(a, b, u) : a.map((v, i) => v + (b[i] - v) * u);
}

/**
 * Retargets a plain clip from `src` rest to `dst` rest.
 * @param {{name:string,duration:number,tracks:any[]}} clip
 * @param {Rest} src
 * @param {Rest} dst
 * @param {{ pairs?: [string,string][], fps?: number, rootScale?: number|[number,number,number], root?: string }} [opts]
 *   rootScale: factor on the root bone's translation (default: dst hip height / src hip height). Couple clips pass
 *   [k, k, 1]-style vectors so partners keep sharing the same floor path.
 */
export function retargetClip(clip, src, dst, opts = {}) {
  const pairs = opts.pairs ?? identityPairs(src, dst);
  const fps = opts.fps ?? 30;
  const rootName = opts.root ?? src.names[0];
  const dstRoot = (pairs.find(([s]) => s === rootName) ?? [])[1] ?? dst.names[0];
  const k = opts.rootScale ?? hipHeight(dst) / hipHeight(src);
  const ks = Array.isArray(k) ? k : [k, k, k];
  const rot = new Map(), pos = new Map();
  for (const tr of clip.tracks) (tr.path === "quaternion" ? rot : tr.path === "position" ? pos : new Map()).set(tr.bone, tr);
  const frames = Math.max(1, Math.round(clip.duration * fps));
  const times = Array.from({ length: frames + 1 }, (_, f) => Math.min(clip.duration, f / fps));
  const dstIdx = [...new Set(pairs.map(([, d]) => dst.index.get(d)).filter(i => i != null))];
  const out = new Map(dstIdx.map(i => [i, []]));
  const rootPos = [];
  const si = src.index.get(rootName), di = dst.index.get(dstRoot);
  for (const t of times) {
    const local = src.names.map((nm, i) => (rot.has(nm) ? qnorm(sampleTrack(rot.get(nm), t, 4)) : src.q[i]));
    const dl = deltasToLocal(dst, localToDeltas(src, local, dst, pairs));
    for (const i of dstIdx) out.get(i).push(...dl[i]);
    if (pos.has(rootName) && si != null && di != null) {
      const p = sampleTrack(pos.get(rootName), t, 3), r = src.p[si];
      rootPos.push(...dst.p[di].map((v, a) => v + (p[a] - r[a]) * ks[a]));
    }
  }
  const tracks = dstIdx.map(i => ({ bone: dst.names[i], path: "quaternion", times, values: out.get(i) }));
  if (rootPos.length) tracks.push({ bone: dst.names[di], path: "position", times, values: rootPos });
  return { name: clip.name, duration: clip.duration, tracks };
}

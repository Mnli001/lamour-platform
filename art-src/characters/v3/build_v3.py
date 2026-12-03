"""L'AMOUR v3 characters: MakeHuman 1.1 CC0 base mesh, targets and skeleton + official CC0 MakeHuman clothes, hair, skins, face units, visemes.

Run:  blender -b --factory-startup --python art-src/characters/build_mh.py -- <m|f> <makehuman/data dir> <out_dir>
Source data: https://github.com/makehumancommunity/makehuman (commit a8bc2d54, assets CC0, see LICENSE.ASSETS.md).
Only data files are read; no MakeHuman code runs.

Output per character: <tag>.blend (editable, packed textures) and <tag>.glb (Three.js Draco PBR):
  Objects: Body, Eye.L, Eye.R, Teeth, Tongue, Lashes, Hair, Outfit, Shoes, Rig
  Skeleton: MakeHuman default (163 bones incl. face + fingers), <= 4 weights/vert, normalized
  Shape keys: 27 MORPH_TARGETS on Body, Eye.L, Eye.R, Teeth, Lashes, Outfit
  Anchors: anchor_eyes, anchor_lips, anchor_hand_L/R, anchor_waist, anchor_seat, palm_L/R (ER-11)
"""
import json
import math
import os
import sys
import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

argv = sys.argv[sys.argv.index("--") + 1:]
SEX, DATA, OUT = argv[0], os.path.abspath(argv[1]), os.path.abspath(argv[2])
FEM = SEX == "f"
TAG = "female_f1" if FEM else "male_m1"
TEX_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "textures")
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def mh(x, y, z):
    """MakeHuman decimetres (+Y up) -> Blender metres (+Z up, facing -Y)."""
    return Vector((x * 0.1, -z * 0.1, y * 0.1))


def sm(a, b, x):
    if a == b:
        return 1.0 if x >= b else 0.0
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3.0 - 2.0 * t)


# ------------------------------------------------------------------ 1. Base mesh + UVs
verts, uv_coords, faces, face_uvs, fgroup = [], [], [], [], []
group = "body"
with open(os.path.join(DATA, "3dobjs", "base.obj"), encoding="utf8") as fh:
    for line in fh:
        if line.startswith("v "):
            _, x, y, z = line.split()[:4]
            verts.append(mh(float(x), float(y), float(z)))
        elif line.startswith("vt "):
            _, u, v = line.split()[:3]
            uv_coords.append((float(u), float(v)))
        elif line.startswith("g "):
            group = line.split()[1]
        elif line.startswith("f "):
            vis, tis = [], []
            for tok in line.split()[1:]:
                sp = tok.split("/")
                vis.append(int(sp[0]) - 1)
                tis.append(int(sp[1]) - 1 if len(sp) > 1 and sp[1] else 0)
            faces.append(vis)
            face_uvs.append(tis)
            fgroup.append(group)
N = len(verts)


def target(rel):
    d = {}
    with open(os.path.join(DATA, "targets", rel), encoding="utf8") as fh:
        for line in fh:
            if line[:1].isdigit():
                i, x, y, z = line.split()
                d[int(i)] = mh(float(x), float(y), float(z))
    return d


def add(coords, rel, w):
    if w:
        for i, dv in target(rel).items():
            coords[i] += dv * w


# ------------------------------------------------------------------ 2. Macro shape: adult couple (~1.76m m1, ~1.63m f1)
g = "female" if FEM else "male"
base = [v.copy() for v in verts]
add(base, f"macrodetails/universal-{g}-young-averagemuscle-averageweight.target", 1.0)
add(base, f"macrodetails/asian-{g}-young.target", 1.0)
add(base, f"macrodetails/proportions/{g}-young-averagemuscle-averageweight-idealproportions.target", 1.0)
add(base, f"macrodetails/height/{g}-young-averagemuscle-averageweight-maxheight.target", 0.18)

FIRST_F = {  # the first face: the user preferred its structure over the later tweaks
    "head/head-oval.target": 0.25,
    "cheek/l-cheek-bones-incr.target": 0.25, "cheek/r-cheek-bones-incr.target": 0.25,
    "nose/nose-hump-decr.target": 0.35, "nose/nose-width1-decr.target": 0.15,
    "mouth/mouth-cupidsbow-incr.target": 0.30, "mouth/mouth-angles-up.target": 0.18,
    "mouth/mouth-upperlip-volume-decr.target": 0.08, "mouth/mouth-scale-depth-decr.target": 0.25,
    "eyes/l-eye-scale-incr.target": 0.12, "eyes/r-eye-scale-incr.target": 0.12,
    "eyebrows/eyebrows-trans-up.target": 0.10,
}


def kpop(k):  # K-pop small face: flat (not wide) cheekbones, slim V-line jaw, small chin, big eyes, straight brows, small nose
    lr = lambda stem, w: {stem.replace("*", "l"): w, stem.replace("*", "r"): w}
    face = {n: w for n, w in FIRST_F.items() if "cheek-bones" not in n}   # wide cheekbones are the opposite of the idol ideal
    return {**face,
        "head/head-oval.target": 0.40, "head/head-age-decr.target": 0.40 * k, "head/head-fat-decr.target": 0.35 * k,
        "head/head-scale-horiz-decr.target": 0.10 * k,
        **lr("cheek/*-cheek-bones-decr.target", 0.45 * k), **lr("cheek/*-cheek-volume-incr.target", 0.10 * k),
        "chin/chin-triangle.target": 0.45 * k, "chin/chin-bones-decr.target": 0.65 * k,
        "chin/chin-width-decr.target": 0.50 * k, "chin/chin-height-decr.target": 0.10 * k,
        **lr("eyes/*-eye-scale-incr.target", 0.12 + 0.25 * k), **lr("eyes/*-eye-height2-incr.target", 0.30 * k),
        "eyebrows/eyebrows-angle-down.target": 0.20 * k,
        "nose/nose-scale-horiz-decr.target": 0.30 * k, "nose/nose-scale-vert-decr.target": 0.20 * k,
        "nose/nose-point-up.target": 0.25 * k, "nose/nose-flaring-decr.target": 0.30 * k,
        "mouth/mouth-scale-horiz-decr.target": 0.20 * k, "mouth/mouth-lowerlip-volume-incr.target": 0.15 * k,
    }


if FEM:
    FACE = kpop(1.2)
else:  # leaner, defined jaw and chin, less boyish
    FACE = {
        "head/head-square.target": 0.20, "head/head-fat-decr.target": 0.45, "head/head-age-incr.target": 0.20,
        "chin/chin-prominent-incr.target": 0.30, "chin/chin-height-incr.target": 0.20, "chin/chin-width-incr.target": 0.10,
        "cheek/l-cheek-bones-incr.target": 0.30, "cheek/r-cheek-bones-incr.target": 0.30,
        "cheek/l-cheek-volume-decr.target": 0.35, "cheek/r-cheek-volume-decr.target": 0.35,
        "nose/nose-hump-decr.target": 0.25, "nose/nose-scale-horiz-decr.target": 0.15, "nose/nose-point-width-decr.target": 0.20,
        "mouth/mouth-scale-horiz-incr.target": 0.20, "mouth/mouth-scale-depth-decr.target": 0.40,
        "mouth/mouth-lowerlip-volume-decr.target": 0.25, "mouth/mouth-upperlip-volume-decr.target": 0.20,
        "mouth/mouth-trans-backward.target": 0.30, "mouth/mouth-angles-up.target": 0.10,
        "eyes/l-eye-corner2-up.target": 0.10, "eyes/r-eye-corner2-up.target": 0.10,
        "eyes/l-eye-scale-incr.target": 0.08, "eyes/r-eye-scale-incr.target": 0.08,
    }
for rel, w in FACE.items():
    add(base, rel, w)

GROUND = min(base[i].z for f, gn in zip(faces, fgroup) if gn == "body" for i in f)
base = [c - Vector((0, 0, GROUND)) for c in base]

me = bpy.data.meshes.new(TAG)
me.from_pydata(base, [], faces)
me.update()
uv_layer = me.uv_layers.new(name="UVMap")
for poly, tis in zip(me.polygons, face_uvs):
    for li, ti in zip(poly.loop_indices, tis):
        uv_layer.data[li].uv = uv_coords[ti]

obj = bpy.data.objects.new("Body", me)
scene.collection.objects.link(obj)
bpy.context.view_layer.objects.active = obj
obj.select_set(True)

# ------------------------------------------------------------------ 3. Shape keys (27 MORPH_TARGETS)
obj.shape_key_add(name="Basis")


def key(name, parts):
    k = obj.shape_key_add(name=name, from_mix=False)
    co = [Vector(p) for p in base]
    for rel, w in parts:
        add(co, rel, w)
    k.data.foreach_set("co", [c for p in co for c in p])


def lr(stem, w=1.0):
    return [(stem.replace("{s}", "l"), w), (stem.replace("{s}", "r"), w)]


MORPHS = {
    "faceWidth": ([("head/head-scale-horiz-incr.target", 1)], [("head/head-scale-horiz-decr.target", 1)]),
    "jaw": ([("chin/chin-width-incr.target", 1), ("chin/chin-bones-incr.target", 0.6)], [("chin/chin-width-decr.target", 1), ("chin/chin-triangle.target", 0.5)]),
    "cheek": (lr("cheek/{s}-cheek-bones-incr.target"), lr("cheek/{s}-cheek-bones-decr.target")),
    "eyeSize": (lr("eyes/{s}-eye-scale-incr.target"), lr("eyes/{s}-eye-scale-decr.target")),
    "eyeTilt": (lr("eyes/{s}-eye-corner1-down.target") + lr("eyes/{s}-eye-corner2-up.target"), lr("eyes/{s}-eye-corner1-up.target") + lr("eyes/{s}-eye-corner2-down.target")),
    "eyeGap": (lr("eyes/{s}-eye-trans-out.target"), lr("eyes/{s}-eye-trans-in.target")),
    "noseWidth": ([("nose/nose-scale-horiz-incr.target", 1), ("nose/nose-flaring-incr.target", 0.5)], [("nose/nose-scale-horiz-decr.target", 1)]),
    "noseLength": ([("nose/nose-scale-vert-incr.target", 1)], [("nose/nose-scale-vert-decr.target", 1)]),
    "lipFull": ([("mouth/mouth-lowerlip-volume-incr.target", 1), ("mouth/mouth-upperlip-volume-incr.target", 1)], [("mouth/mouth-lowerlip-volume-decr.target", 1), ("mouth/mouth-upperlip-volume-decr.target", 1)]),
    "browHeight": ([("eyebrows/eyebrows-trans-up.target", 1)], [("eyebrows/eyebrows-trans-down.target", 1)]),
    "head": ([("head/head-scale-vert-incr.target", 0.5), ("head/head-scale-horiz-incr.target", 0.5), ("head/head-scale-depth-incr.target", 0.5)],
             [("head/head-scale-vert-decr.target", 0.5), ("head/head-scale-horiz-decr.target", 0.5), ("head/head-scale-depth-decr.target", 0.5)]),
    "build": ([(f"macrodetails/universal-{g}-young-maxmuscle-averageweight.target", 0.6), (f"macrodetails/universal-{g}-young-averagemuscle-averageweight.target", -0.6)],
              [(f"macrodetails/universal-{g}-young-minmuscle-minweight.target", 0.6), (f"macrodetails/universal-{g}-young-averagemuscle-averageweight.target", -0.6)]),
}
for name, (pos, neg) in MORPHS.items():
    key(name, pos)
    key(name + "_neg", neg)
key("lid_mono", lr("eyes/{s}-eye-epicanthus-in.target") + lr("eyes/{s}-eye-eyefold-down.target", 0.8) + lr("eyes/{s}-eye-eyefold-concave.target", 0.4))
key("lid_hooded", lr("eyes/{s}-eye-eyefold-down.target") + lr("eyes/{s}-eye-eyefold-convex.target", 0.6))
key("smile", [("mouth/mouth-angles-up.target", 1), ("mouth/mouth-laugh-lines-in.target", 0.5)] + lr("cheek/{s}-cheek-trans-up.target", 0.3))

# ------------------------------------------------------------------ 4. Skeleton + CC0 weights
skel = json.load(open(os.path.join(DATA, "rigs", "default.mhskel"), encoding="utf8"))
joint = {n: sum((base[i] for i in idx), Vector()) / len(idx) for n, idx in skel["joints"].items()}
arm = bpy.data.armatures.new("Rig")
rig = bpy.data.objects.new("Rig", arm)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
eb = {}
for name, b in skel["bones"].items():
    e = arm.edit_bones.new(name)
    e.head, e.tail = joint[b["head"]], joint[b["tail"]]
    if (e.tail - e.head).length < 1e-4:
        e.tail = e.head + Vector((0, 0, 0.01))
    eb[name] = e
for name, b in skel["bones"].items():
    if b["parent"]:
        eb[name].parent = eb[b["parent"]]
bpy.ops.object.mode_set(mode="OBJECT")

weights = json.load(open(os.path.join(DATA, "rigs", skel["weights_file"]), encoding="utf8"))["weights"]
for bone, pairs in weights.items():
    vg = obj.vertex_groups.new(name=bone)
    for i, w in pairs:
        vg.add([i], w, "REPLACE")
obj.parent = rig
obj.modifiers.new("Rig", "ARMATURE").object = rig


# ------------------------------------------------------------------ 4b. Face controls: 52 face units (ARKit names) + 22 visemes, CC0 MakeHuman packs
import glob
from collections import Counter
import numpy as np

ASSETS = os.path.abspath(argv[3])


def key_abs(name, path):
    k = obj.shape_key_add(name=name, from_mix=False)
    co = [Vector(p) for p in base]
    with open(path, encoding="utf8") as fh:
        for line in fh:
            if line[:1].isdigit():
                i, x, y, z = line.split()[:4]
                co[int(i)] += mh(float(x), float(y), float(z))
    k.data.foreach_set("co", [c for p in co for c in p])


FACE_KEYS = []
for p in sorted(glob.glob(os.path.join(ASSETS, "faceunits01", "targets", "faceunits", "*.target"))):
    FACE_KEYS.append(os.path.basename(p)[:-7])
    key_abs(FACE_KEYS[-1], p)
for p in sorted(glob.glob(os.path.join(ASSETS, "visemes01", "**", "*.target"), recursive=True)):
    FACE_KEYS.append("vis_" + os.path.basename(p)[:-7])
    key_abs(FACE_KEYS[-1], p)
FACE_SET = set(FACE_KEYS)

# Snapshot the full base.obj index space (every key + weights) for fitting MakeHuman proxies (.mhclo)
KB = obj.data.shape_keys.key_blocks
KEYS = {}
for kb in KB:
    a = np.empty(N * 3, dtype=np.float64)
    kb.data.foreach_get("co", a)
    KEYS[kb.name] = a.reshape(N, 3)
CORE_KEYS = [kb.name for kb in KB if kb.name != "Basis" and kb.name not in FACE_SET]
VW = [[(obj.vertex_groups[g.group].name, g.weight) for g in v.groups] for v in obj.data.vertices]
orig = me.attributes.new("orig", "INT", "POINT")
orig.data.foreach_set("value", list(range(N)))


def find_asset(name, ext):
    hits = glob.glob(os.path.join(ASSETS, "**", f"{name}.{ext}"), recursive=True)
    if not hits:
        raise FileNotFoundError(name)
    return hits[0]


def _num(tokens):
    try:
        [float(t) for t in tokens]
        return True
    except ValueError:
        return False


def load_mhclo(path):
    d = os.path.dirname(path)
    refs, scales, dele, info, mode = [], {}, set(), {}, None
    for line in open(path, encoding="utf8"):
        s = line.split()
        if not s or s[0].startswith("#"):
            continue
        if mode == "verts":
            if len(s) == 1 and s[0].isdigit():
                refs.append(([int(s[0])] * 3, [1.0, 0.0, 0.0], [0.0, 0.0, 0.0]))
                continue
            if len(s) == 9 and _num(s):
                refs.append(([int(t) for t in s[:3]], [float(t) for t in s[3:6]], [float(t) for t in s[6:]]))
                continue
            # a keyword line (e.g. "material") may sit inside the verts block; stay in verts mode
        if mode == "delete":
            if all(t == "-" or t.isdigit() for t in s):
                i = 0
                while i < len(s):
                    if i + 2 < len(s) and s[i + 1] == "-":
                        dele.update(range(int(s[i]), int(s[i + 2]) + 1))
                        i += 3
                    else:
                        dele.add(int(s[i]))
                        i += 1
                continue
            mode = None
        if s[0] == "verts":
            mode = "verts"
        elif s[0] == "delete_verts":
            mode = "delete"
        elif s[0] in ("x_scale", "y_scale", "z_scale"):
            scales[s[0]] = (int(s[1]), int(s[2]), float(s[3]))
        elif s[0] in ("obj_file", "material"):
            info[s[0]] = os.path.normpath(os.path.join(d, s[1]))
    return refs, scales, dele, info


def load_obj(path):
    uvs, faces, fuv = [], [], []
    for line in open(path, encoding="utf8"):
        if line.startswith("vt "):
            _, u, v = line.split()[:3]
            uvs.append((float(u), float(v)))
        elif line.startswith("f "):
            vs, ts = [], []
            for tok in line.split()[1:]:
                sp = tok.split("/")
                vs.append(int(sp[0]) - 1)
                ts.append(int(sp[1]) - 1 if len(sp) > 1 and sp[1] else 0)
            faces.append(vs)
            fuv.append(ts)
    return uvs, faces, fuv


def fit(I, W, O, scales, K):
    def ratio(k, ax):
        a, b, den = scales[k]
        return abs(K[a, ax] - K[b, ax]) / (den * 0.1)
    sx, sy, sz = ratio("x_scale", 0), ratio("y_scale", 2), ratio("z_scale", 1)
    off = np.stack([O[:, 0] * sx * 0.1, -O[:, 2] * sz * 0.1, O[:, 1] * sy * 0.1], 1)
    return (K[I] * W[:, :, None]).sum(1) + off


PROXIES = {}  # object name -> (object, mhmat path)


def boundary_loops(faces):
    ec = Counter(tuple(sorted((f[i], f[(i + 1) % len(f)]))) for f in faces for i in range(len(f)))
    adj = {}
    for (a, b), n in ec.items():
        if n == 1:
            adj.setdefault(a, []).append(b)
            adj.setdefault(b, []).append(a)
    loops, seen = [], set()
    for s in adj:
        if s in seen:
            continue
        loop, prev, v = [], None, s
        while v not in seen:
            seen.add(v)
            loop.append(v)
            nxt = [u for u in adj[v] if u != prev and u not in seen]
            if not nxt:
                break
            prev, v = v, nxt[0]
        loops.append(loop)
    return loops


def close_gap(co, faces, pick, z_full, z_open, R=0.06):
    """Zip a garment opening shut: the boundary run chosen by pick() is split at its z-apex into two edges,
    matched by z; pairs meet fully past z_full and stay as they are past z_open. Returns a per-vertex delta."""
    D = np.zeros_like(co)
    for loop in boundary_loops(faces):
        flags = [pick(co[v]) for v in loop]
        if all(flags) or not any(flags):
            continue
        k = flags.index(False)
        loop, flags = loop[k:] + loop[:k], flags[k:] + flags[:k]
        runs, cur = [], []
        for v, f in zip(loop + [None], flags + [False]):
            if f:
                cur.append(v)
            elif cur:
                runs.append(cur)
                cur = []
        run = max(runs, key=len)
        if len(run) < 4:
            continue
        zs = co[run, 2]
        ap = int(np.argmax(zs)) if zs[0] < zs.mean() else int(np.argmin(zs))
        A, B = np.array(run[:ap]), np.array(run[ap + 1:])
        if not len(A) or not len(B):
            continue
        for side, other in ((A, B), (B, A)):
            for v in side:
                o = other[np.argmin(np.abs(co[other, 2] - co[v, 2]))]
                t = min(max((z_open - co[v, 2]) / (z_open - z_full), 0.0), 1.0)
                D[v] = t * (co[o] - co[v]) / 2
    moved = np.nonzero(np.abs(D).sum(1) > 1e-6)[0]
    assert len(moved), "close_gap found nothing to close"
    kd = KDTree(len(moved))
    for i, v in enumerate(moved):
        kd.insert(co[v], i)
    kd.balance()
    for v in range(len(co)):
        if not D[v].any():
            _, i, d = kd.find(co[v])
            if d < R:
                D[v] = D[moved[i]] * (1 - d / R) ** 2
    return D


# per-garment fixes (Basis-space deltas, also added to every morph key)
EDITS = {
    "elvs_evening_gown1": lambda co, faces: (
        close_gap(co, faces, lambda p: p[1] < -0.02 and p[2] < 1.32, z_full=1.19, z_open=1.27)   # deep V -> modest
        + close_gap(co, faces, lambda p: p[2] > 0.30, z_full=0.62, z_open=0.40)),                 # slit -> below knee
}


def skirt_weights(acc, z, blend):
    """Below the hips a long skirt shares the two legs' weights, so a hem stretched between a leg forward
    and a leg back (kneel, waltz) stays in one piece instead of tearing into spikes."""
    s = blend * min(max((0.55 - z) / 0.4, 0.0), 1.0)   # thighs keep their own leg, the hem below the knee shares
    if not s:
        return acc
    out = {}
    for g, w in acc.items():
        side = g[-2:]
        m = g[:-2] + {".L": ".R", ".R": ".L"}[side] if side in (".L", ".R") else g
        out[g] = out.get(g, 0.0) + w * (1 - s / 2)
        out[m] = out.get(m, 0.0) + w * s / 2
    return out


def proxy(objname, mhclo_name, face=False, skirt=0.0):
    path = find_asset(mhclo_name, "mhclo")
    refs, scales, dele, info = load_mhclo(path)
    uvs, faces, fuv = load_obj(info["obj_file"])
    I = np.array([r[0] for r in refs])
    W = np.array([r[1] for r in refs])
    O = np.array([r[2] for r in refs])
    co0 = fit(I, W, O, scales, KEYS["Basis"])
    D = EDITS[mhclo_name](co0, faces) if mhclo_name in EDITS else 0
    co0 = co0 + D
    pm = bpy.data.meshes.new(objname)
    pm.from_pydata([tuple(p) for p in co0], [], faces)
    pm.update()
    if uvs:
        ul = pm.uv_layers.new(name="UVMap")
        for poly, ts in zip(pm.polygons, fuv):
            for li, ti in zip(poly.loop_indices, ts):
                ul.data[li].uv = uvs[ti]
    po = bpy.data.objects.new(objname, pm)
    scene.collection.objects.link(po)
    po.shape_key_add(name="Basis")
    for kn in CORE_KEYS + (FACE_KEYS if face else []):
        c = fit(I, W, O, scales, KEYS[kn]) + D
        if kn in FACE_SET and np.abs(c - co0).max() < 1e-5:
            continue
        k = po.shape_key_add(name=kn, from_mix=False)
        k.data.foreach_set("co", c.astype(np.float32).ravel())
    groups = {}
    for vi in range(len(refs)):
        acc = {}
        for j in range(3):
            if W[vi, j] == 0:
                continue
            for gname, w in VW[I[vi, j]]:
                acc[gname] = acc.get(gname, 0.0) + W[vi, j] * w
        if skirt:
            acc = skirt_weights(acc, co0[vi, 2], skirt)
        for gname, w in acc.items():
            if w > 1e-4:
                if gname not in groups:
                    groups[gname] = po.vertex_groups.new(name=gname)
                groups[gname].add([vi], w, "REPLACE")
    po.parent = rig
    po.modifiers.new("Rig", "ARMATURE").object = rig
    bpy.context.view_layer.objects.active = po
    po.select_set(True)
    bpy.ops.object.shade_smooth()
    po.select_set(False)
    PROXIES[objname] = (po, info.get("material"))
    return po, dele


CHAR = {  # first outfit set is the default GLB; each other set gets <tag>_<set>.glb
    "m": dict(skin="young_asian_male", eyes="brown", hair="short02", brows="eyebrow001", lashes="eyelashes01",
              sets={"cocktail": ("suit3", "shoes04"), "evening": ("jacket_bowtie_pants", "shoes04"),
                    "gown": ("male_elegantsuit01", "shoes04"), "white": ("suit_dinner_jacket", "shoes04")}),
    "f": dict(skin="young_asian_female", eyes="brown", hair="long01", brows="eyebrow010", lashes="eyelashes02",
              sets={"cocktail": ("cocktaildress", "peeptoepumps"), "evening": ("f_dress_09", "peeptoepumps"),
                    "gown": ("elvs_evening_gown1", "peeptoepumps"), "white": ("elvs_goddessdress1", "peeptoepumps")}),
}[SEX]
SKIRT = {"f_dress_09": 0.7, "elvs_evening_gown1": 0.7, "elvs_goddessdress1": 0.7}  # long dresses only
SHOE_TINT = {"peeptoepumps": (0.06, 0.05, 0.05)}
# ------------------------------------------------------------------ 5. Split parts (keep Lashes & Tights helper!)
part_of = {
    "body": "Body",
    "helper-upper-teeth": "Teeth",
    "helper-lower-teeth": "Teeth",
    "helper-tongue": "Tongue",
}
parts = sorted(set(part_of.values()))
for p in parts:
    me.materials.append(bpy.data.materials.new(p))
me.materials.append(bpy.data.materials.new("_drop"))
for poly, gname in zip(me.polygons, fgroup):
    p = part_of.get(gname)
    poly.material_index = parts.index(p) if p else len(parts)

bpy.context.view_layer.objects.active = obj
bpy.ops.object.mode_set(mode="EDIT")
bm = bmesh.from_edit_mesh(me)
drop = [f for f in bm.faces if f.material_index == len(parts)]
bmesh.ops.delete(bm, geom=drop, context="FACES_ONLY")
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
bmesh.update_edit_mesh(me)
bpy.ops.mesh.separate(type="MATERIAL")
bpy.ops.object.mode_set(mode="OBJECT")

objs = {}
for o in list(scene.objects):
    if o.type == "MESH":
        nm = o.material_slots[o.data.polygons[0].material_index].material.name
        o.name = nm
        o.data.name = nm
        objs[nm] = o
        for p in o.data.polygons:
            p.material_index = 0
        o.data.materials.clear()
        o.data.materials.append(bpy.data.materials[nm])

for o in objs.values():
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.shade_smooth()
    o.select_set(False)

body = objs["Body"]
bodyk = body.data.shape_keys.key_blocks


if objs["Tongue"].data.shape_keys:
    objs["Tongue"].shape_key_clear()

# ------------------------------------------------------------------ 6. MakeHuman CC0 proxies fitted exactly to this body (every morph included)
proxy("Eyes", "high-poly", face=True)
proxy("Brows", CHAR["brows"], face=True)
proxy("Lashes", CHAR["lashes"], face=True)
hair_obj, _ = proxy("Hair", CHAR["hair"])
OUTFITS, SET_DEL = {}, []
for n, (set_name, (dress, shoes)) in enumerate(CHAR["sets"].items()):
    sfx = "" if n == 0 else "_" + set_name.capitalize()
    o1, d1 = proxy("Outfit" + sfx, dress, skirt=SKIRT.get(dress, 0.0))
    o2, d2 = proxy("Shoes" + sfx, shoes)
    OUTFITS[set_name] = [o1, o2]
    SET_DEL.append(d1 | d2)
# hide skin only where EVERY outfit covers it, so any outfit can be worn on the same body
DEL = set.intersection(*SET_DEL)
# preview mode: LAMOUR_TRY="a,b,c" fits extra garments named Try_<asset>, body skin kept whole
TRY = [t for t in os.environ.get("LAMOUR_TRY", "").split(",") if t]
for t in TRY:
    proxy("Try_" + t, t)
if TRY:
    DEL = set()
bo = body.data.attributes["orig"].data
gone = {i for i in range(len(body.data.vertices)) if bo[i].value in DEL}
bpy.context.view_layer.objects.active = body
bpy.ops.object.mode_set(mode="EDIT")
bm = bmesh.from_edit_mesh(body.data)
bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(v.index in gone for v in f.verts)], context="FACES")
bmesh.update_edit_mesh(body.data)
bpy.ops.object.mode_set(mode="OBJECT")
body.data.attributes.remove(body.data.attributes["orig"])
for o in objs.values():
    if "orig" in o.data.attributes:
        o.data.attributes.remove(o.data.attributes["orig"])
print(f"STAT hidden skin verts={len(gone)}")
# ------------------------------------------------------------------ 10. T-pose bake across all meshes
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="POSE")
for sx, side in ((1, "L"), (-1, "R")):
    for bn in (f"upperarm01.{side}", f"lowerarm01.{side}", f"wrist.{side}"):
        pb = rig.pose.bones[bn]
        bpy.context.view_layer.update()
        cur = (pb.tail - pb.head).normalized()
        q = cur.rotation_difference(Vector((sx, 0, 0)))
        m = pb.matrix.copy()
        loc = m.translation.copy()
        m = q.to_matrix().to_4x4() @ Matrix(m.to_3x3()).to_4x4()
        m.translation = loc
        pb.matrix = m
bpy.ops.object.mode_set(mode="OBJECT")
bpy.context.view_layer.update()

for o in [x for x in scene.objects if x.type == "MESH"]:
    others = [m for m in o.modifiers if m.type != "ARMATURE"]
    for m in others:
        m.show_viewport = False
    kb = o.data.shape_keys.key_blocks if o.data.shape_keys else [None]
    baked = []
    for k in range(len(kb)):
        if kb[0] is not None:
            for j, blk in enumerate(kb):
                blk.value = 1.0 if (j == k and k > 0) else 0.0
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        ev = o.evaluated_get(dg).data
        baked.append([vv.co.copy() for vv in ev.vertices])
    for j, blk in enumerate(kb):
        if blk is not None:
            blk.value = 0.0
            for i, c in enumerate(baked[j]):
                blk.data[i].co = c
    for i, c in enumerate(baked[0]):
        o.data.vertices[i].co = c
    for m in others:
        m.show_viewport = True

bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="POSE")
bpy.ops.pose.armature_apply(selected=False)
bpy.ops.object.mode_set(mode="OBJECT")
joint_t = {b.name: (rig.matrix_world @ b.head_local, rig.matrix_world @ b.tail_local) for b in rig.data.bones}

# Prune & normalize weights to <= 4 influences per vertex on EVERY mesh
for o in [x for x in scene.objects if x.type == "MESH"]:
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    if len(o.vertex_groups) > 0:
        bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
        bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    o.select_set(False)
# ------------------------------------------------------------------ 11. glTF-Compatible Image PBR Materials
img_cache = {}


def load_img(fname, colorspace="sRGB"):
    if fname in img_cache:
        return img_cache[fname]
    fp = fname if os.path.isabs(fname) else os.path.join(TEX_DIR, fname)
    im = bpy.data.images.load(fp)
    im.colorspace_settings.name = colorspace
    img_cache[fname] = im
    return im


def make_pbr(mat, base_col=(0.5, 0.5, 0.5), rough=0.5, metal=0.0, albedo_img=None, orm_img=None, norm_img=None, alpha_mode=None, alpha_cutoff=0.4, double_sided=False):
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Base Color"].default_value = (*base_col, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if double_sided:
        mat.use_backface_culling = False
    if albedo_img:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = load_img(albedo_img, "sRGB")
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if alpha_mode:
            mat.blend_method = alpha_mode if hasattr(mat, "blend_method") else "CLIP"
            if alpha_mode == "CLIP" and hasattr(mat, "alpha_threshold"):
                mat.alpha_threshold = alpha_cutoff
            nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    if orm_img:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = load_img(orm_img, "Non-Color")
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(tex.outputs["Color"], sep.inputs[0])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    if norm_img:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = load_img(norm_img, "Non-Color")
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = 0.45
        nt.links.new(tex.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return mat




def mhmat(path):
    d, out = os.path.dirname(path), {}
    for line in open(path, encoding="utf8"):
        s = line.split(None, 1)
        if len(s) == 2 and s[0] in ("diffuseTexture", "normalmapTexture", "transparent"):
            v = s[1].strip()
            if s[0].endswith("Texture"):
                fp = os.path.normpath(os.path.join(d, v))
                if not os.path.exists(fp):
                    fp = os.path.join(d, os.path.basename(v))
                v = fp if os.path.exists(fp) else None
            out[s[0]] = v
    return out


def apply_mhmat(o, path, rough=0.6, alpha=None, cutoff=0.5, double=False, tint=None):
    m = mhmat(path)
    mat = bpy.data.materials.new(o.name)
    o.data.materials.clear()
    o.data.materials.append(mat)
    make_pbr(mat, base_col=tint or (1, 1, 1), rough=rough, albedo_img=m.get("diffuseTexture"),
             norm_img=m.get("normalmapTexture"), alpha_mode=alpha, alpha_cutoff=cutoff, double_sided=double)
    if tint:  # multiply the texture by a colour (old-money palette)
        nt = mat.node_tree
        tex = next(n for n in nt.nodes if n.type == "TEX_IMAGE")
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        mix.inputs["B"].default_value = (*tint, 1)
        nt.links.new(tex.outputs["Color"], mix.inputs["A"])
        nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])


apply_mhmat(body, find_asset(CHAR["skin"], "mhmat"), rough=0.5, tint=(1.0, 0.93, 0.87))  # warmer, less chalky
apply_mhmat(PROXIES["Eyes"][0], find_asset(CHAR["eyes"], "mhmat"), rough=0.1, alpha="CLIP", cutoff=0.5)
apply_mhmat(PROXIES["Brows"][0], PROXIES["Brows"][1], rough=0.8, alpha="CLIP", cutoff=0.3, double=True, tint=(0.35, 0.28, 0.24))
apply_mhmat(PROXIES["Lashes"][0], PROXIES["Lashes"][1], rough=0.8, alpha="CLIP", cutoff=0.3, double=True)
apply_mhmat(hair_obj, PROXIES["Hair"][1], rough=0.55, alpha="CLIP", cutoff=0.45, double=True, tint=(0.16, 0.11, 0.08))
for name, (o, mp) in PROXIES.items():
    if name.startswith(("Outfit", "Shoes", "Try_")):
        tr = mhmat(mp).get("transparent") == "True"
        tint = SHOE_TINT.get(os.path.splitext(os.path.basename(mp))[0])
        apply_mhmat(o, mp, rough=0.35 if tint else 0.7, alpha="CLIP" if tr else None, double=True, tint=tint)
make_pbr(objs["Teeth"].data.materials[0], base_col=(0.86, 0.83, 0.76), rough=0.25)
make_pbr(objs["Tongue"].data.materials[0], base_col=(0.55, 0.20, 0.22), rough=0.42)

# ------------------------------------------------------------------ 12. Anchors + ER-11 Palm Contact Anchors
def anchor(name, loc, bone, rot_mat=None):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.03
    scene.collection.objects.link(e)
    e.parent = rig
    e.parent_type = "BONE"
    e.parent_bone = bone
    m = rot_mat.to_4x4() if rot_mat is not None else Matrix.Identity(4)
    m.translation = loc
    e.matrix_world = m
    return e


eyes_mid = (joint["eye.L____head"] + joint["eye.R____head"]) / 2.0
anchor("anchor_eyes", eyes_mid, "head")
lips = [base[i] for i in skel["joints"].get("jaw____tail", [])] or [eyes_mid + Vector((0, -0.01, -0.07))]
anchor("anchor_lips", sum(lips, Vector()) / len(lips) + Vector((0, -0.012, 0)), "head")
for s in ("L", "R"):
    anchor(f"anchor_hand_{s}", joint_t[f"wrist.{s}"][1], f"wrist.{s}")
anchor("anchor_waist", joint["spine03____head"], "spine03")
anchor("anchor_seat", joint["root____head"] + Vector((0, 0.05, -0.08)), "root")

for s in ("L", "R"):
    w = joint_t[f"wrist.{s}"][0]
    mid = joint_t[f"finger3-1.{s}"][0]
    idx = joint_t[f"finger2-1.{s}"][0]
    lit = joint_t[f"finger5-1.{s}"][0]
    along = (mid - w).normalized()
    across = (lit - idx).normalized() if s == "L" else (idx - lit).normalized()
    normal = across.cross(along).normalized()
    palm_x = along.cross(normal).normalized()
    rot_m = Matrix((palm_x, -normal, along)).transposed()
    palm_loc = w.lerp(mid, 0.5) + normal * 0.012
    anchor(f"palm_{s}", palm_loc, f"wrist.{s}", rot_m)


# ------------------------------------------------------------------ 13. Save .blend; export one GLB per outfit set
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))


def export(path, skip):
    bpy.ops.object.select_all(action="DESELECT")
    for o in scene.objects:
        o.select_set(o not in skip)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
        export_image_format="WEBP", export_image_quality=88,
        export_morph=True, export_skins=True, export_animations=False, export_yup=True,
    )


glb_path = os.path.join(OUT, f"{TAG}.glb")
for n, set_name in enumerate(OUTFITS):
    others = [o for k, v in OUTFITS.items() if k != set_name for o in v]
    export(glb_path if n == 0 else os.path.join(OUT, f"{TAG}_{set_name}.glb"), others)

for o in scene.objects:
    if o.type == "MESH":
        p = o.data.polygons
        tris = sum(len(f.vertices) - 2 for f in p)
        max_inf = max((len(v.groups) for v in o.data.vertices), default=0)
        unw = sum(1 for v in o.data.vertices if len(v.groups) == 0)
        sk = len(o.data.shape_keys.key_blocks) if o.data.shape_keys else 0
        print(f"STAT {o.name}: verts={len(o.data.vertices)} tris={tris} keys={sk} max_inf={max_inf} unw={unw}")
zs_b = [v.co.z for v in body.data.vertices]
print(f"STAT {TAG} height={max(zs_b)-min(zs_b):.4f}m bones={len(arm.bones)} glb_kb={os.path.getsize(glb_path)//1024}")

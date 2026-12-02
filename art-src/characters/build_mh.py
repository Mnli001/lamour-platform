"""L'AMOUR base characters built on the MakeHuman 1.1 CC0 base mesh, targets and default skeleton.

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
add(base, f"macrodetails/proportions/{g}-young-averagemuscle-averageweight-idealproportions.target", 0.6)
add(base, f"macrodetails/height/{g}-young-averagemuscle-averageweight-maxheight.target", 0.18)

if FEM:
    FACE = {
        "head/head-oval.target": 0.25,
        "cheek/l-cheek-bones-incr.target": 0.25, "cheek/r-cheek-bones-incr.target": 0.25,
        "nose/nose-hump-decr.target": 0.35, "nose/nose-width1-decr.target": 0.15,
        "mouth/mouth-cupidsbow-incr.target": 0.30, "mouth/mouth-angles-up.target": 0.18,
        "mouth/mouth-upperlip-volume-decr.target": 0.08, "mouth/mouth-scale-depth-decr.target": 0.25,
        "eyes/l-eye-scale-incr.target": 0.12, "eyes/r-eye-scale-incr.target": 0.12,
        "eyebrows/eyebrows-trans-up.target": 0.10,
    }
else:
    FACE = {
        "head/head-oval.target": 0.15,
        "cheek/l-cheek-bones-incr.target": 0.20, "cheek/r-cheek-bones-incr.target": 0.20,
        "nose/nose-hump-decr.target": 0.30,
        "mouth/mouth-angles-up.target": 0.12,
        "mouth/mouth-lowerlip-volume-decr.target": 0.18, "mouth/mouth-upperlip-volume-decr.target": 0.22,
        "mouth/mouth-scale-depth-decr.target": 0.25,
        "eyebrows/eyebrows-trans-up.target": 0.08,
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

# ------------------------------------------------------------------ 5. Split parts (keep Lashes & Tights helper!)
part_of = {
    "body": "Body",
    "helper-l-eye": "Eye.L",
    "helper-r-eye": "Eye.R",
    "helper-l-eyelashes-2": "Lashes",
    "helper-r-eyelashes-2": "Lashes",
    "helper-upper-teeth": "Teeth",
    "helper-lower-teeth": "Teeth",
    "helper-tongue": "Tongue",
    "helper-tights": "Tights",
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
tights_src = objs.pop("Tights")

# Sync Eye.L / Eye.R shape keys to socket ring
for nm in ("Eye.L", "Eye.R"):
    o = objs[nm]
    if o.data.shape_keys:
        o.shape_key_clear()
    ec = sum((v.co for v in o.data.vertices), Vector()) / len(o.data.vertices)
    ring = [i for i, v in enumerate(bodyk["Basis"].data) if 0.012 < (v.co - ec).length < 0.022 and v.co.y < ec.y]

    def stats(kb):
        pts = [kb.data[i].co for i in ring]
        c = sum(pts, Vector()) / len(pts)
        return c, sum((p - c).length for p in pts) / len(pts)

    c0, r0 = stats(bodyk["Basis"])
    o.shape_key_add(name="Basis")
    for kb in list(bodyk)[1:]:
        c1, r1 = stats(kb)
        k = o.shape_key_add(name=kb.name, from_mix=False)
        for i, v in enumerate(o.data.vertices):
            k.data[i].co = c1 + (v.co - ec) * (r1 / r0) + (ec - c0)

if objs["Tongue"].data.shape_keys:
    objs["Tongue"].shape_key_clear()

# Re-map Lashes UVs cleanly
lashes = objs["Lashes"]
l_uv = lashes.data.uv_layers[0]
for poly in lashes.data.polygons:
    vs = [lashes.data.vertices[vi].co for vi in poly.vertices]
    cx = sum(v.x for v in vs) / len(vs)
    ex = joint["eye.L____head"].x if cx > 0 else joint["eye.R____head"].x
    ys = [v.y for v in vs]
    ymin_f, ymax_f = min(ys), max(ys)
    for li, vi in zip(poly.loop_indices, poly.vertices):
        v = lashes.data.vertices[vi].co
        u = max(0.02, min(0.98, 0.5 + (v.x - ex) / 0.032))
        vv = 1.0 - sm(ymin_f, ymax_f, v.y) if ymax_f > ymin_f + 1e-5 else 0.5
        l_uv.data[li].uv = (u, vv)

# ------------------------------------------------------------------ 6. Filtered Body Vertex Sets (NO arms bleeding into torso/skirt!)
body_verts_co = [v.co.copy() for v in body.data.vertices]
body_kd = KDTree(len(body_verts_co))
for i, p in enumerate(body_verts_co):
    body_kd.insert(p, i)
body_kd.balance()

b_vg_idx_to_name = {vg.index: vg.name for vg in body.vertex_groups}


def vertex_primary_bone_group(v):
    best_n, best_w = "", 0.0
    for ge in v.groups:
        if ge.weight > best_w:
            best_w = ge.weight
            best_n = b_vg_idx_to_name[ge.group]
    return best_n


ARM_PREFIXES = ("clavicle", "shoulder", "upperarm", "lowerarm", "wrist", "metacarpal", "finger")
LEG_PREFIXES = ("upperleg", "lowerleg", "foot", "toe")
FOOT_PREFIXES = ("foot", "toe")
HEAD_PREFIXES = ("head", "neck", "jaw", "eye", "oculi", "oris", "levator", "orbicularis", "risorius", "temporalis", "tongue")

torso_pelvis_leg_verts = []
foot_verts_by_side = {"L": [], "R": []}
skull_verts = []
for vi, v in enumerate(body.data.vertices):
    bn = vertex_primary_bone_group(v)
    if not bn.startswith(ARM_PREFIXES):
        torso_pelvis_leg_verts.append(body_verts_co[vi])
    if bn.startswith(FOOT_PREFIXES):
        if bn.endswith(".L"):
            foot_verts_by_side["L"].append(body_verts_co[vi])
        elif bn.endswith(".R"):
            foot_verts_by_side["R"].append(body_verts_co[vi])
    if bn.startswith("head"):
        skull_verts.append(body_verts_co[vi])


def sample_ring_filtered(center, n_seg, offset_fn, vpool, z_slab=0.025):
    """Sample closed XY ring strictly outside `vpool` (no arms!)."""
    slice_v = [p for p in vpool if abs(p.z - center.z) < z_slab]
    if not slice_v:
        slice_v = vpool
    pts = []
    for k in range(n_seg):
        ang = 2.0 * math.pi * k / n_seg
        ca, sa = math.cos(ang), math.sin(ang)
        d = Vector((ca, sa, 0))
        max_r = 0.05
        for p in slice_v:
            dv = p - center
            r = dv.x * ca + dv.y * sa
            if r > max_r:
                tang = abs(-dv.x * sa + dv.y * ca)
                if tang < 0.032:
                    max_r = r
        pts.append(center + d * (max_r + offset_fn(ang, ca, sa, max_r)))
    out = []
    for k in range(n_seg):
        out.append(pts[(k - 1) % n_seg] * 0.22 + pts[k] * 0.56 + pts[(k + 1) % n_seg] * 0.22)
    return out


def duplicate_tights(name):
    o = tights_src.copy()
    o.data = tights_src.data.copy()
    o.name = o.data.name = name
    scene.collection.objects.link(o)
    if o.data.shape_keys:
        o.shape_key_clear()
    return o


def push_along_normals(mesh_obj, offset_fn):
    """Push mesh vertices along their smooth normals across Basis and all shape keys."""
    mesh_obj.data.update()
    norms = [v.normal.copy() for v in mesh_obj.data.vertices]
    if mesh_obj.data.shape_keys:
        basis = mesh_obj.data.shape_keys.key_blocks["Basis"]
        deltas = [norms[i] * offset_fn(basis.data[i].co) for i in range(len(norms))]
        for kb in mesh_obj.data.shape_keys.key_blocks:
            for i in range(len(norms)):
                kb.data[i].co += deltas[i]
        for i in range(len(norms)):
            mesh_obj.data.vertices[i].co = basis.data[i].co
    else:
        for i, v in enumerate(mesh_obj.data.vertices):
            v.co += norms[i] * offset_fn(v.co)


def bisect_cut(mesh_obj, co, no):
    """Clean straight cut removing everything on +no side of plane (no jagged face-delete stairs)."""
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.mode_set(mode="EDIT")
    bmx = bmesh.from_edit_mesh(mesh_obj.data)
    geom = bmx.verts[:] + bmx.edges[:] + bmx.faces[:]
    bmesh.ops.bisect_plane(bmx, geom=geom, plane_co=co, plane_no=no, clear_outer=True)
    bmesh.ops.delete(bmx, geom=[v for v in bmx.verts if not v.link_faces], context="VERTS")
    bmesh.update_edit_mesh(mesh_obj.data)
    bpy.ops.object.mode_set(mode="OBJECT")
    mesh_obj.select_set(False)


def delete_faces_where(mesh_obj, pred):
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.mode_set(mode="EDIT")
    bmx = bmesh.from_edit_mesh(mesh_obj.data)
    bmx.verts.ensure_lookup_table()
    bmx.faces.ensure_lookup_table()
    drop = [f for f in bmx.faces if pred(f)]
    bmesh.ops.delete(bmx, geom=drop, context="FACES_ONLY")
    bmesh.ops.delete(bmx, geom=[v for v in bmx.verts if not v.link_faces], context="VERTS")
    bmesh.update_edit_mesh(mesh_obj.data)
    bpy.ops.object.mode_set(mode="OBJECT")


def transfer_weights_from_body(target_obj, k_near=4, power=2.0):
    for vg in list(target_obj.vertex_groups):
        target_obj.vertex_groups.remove(vg)
    created = {}
    for vi, v in enumerate(target_obj.data.vertices):
        hits = body_kd.find_n(v.co, k_near)
        acc = {}
        for _, bi, dist in hits:
            inv = 1.0 / (max(dist, 1e-4) ** power)
            for ge in body.data.vertices[bi].groups:
                bname = b_vg_idx_to_name[ge.group]
                acc[bname] = acc.get(bname, 0.0) + ge.weight * inv
        top = sorted(acc.items(), key=lambda kv: kv[1], reverse=True)[:4]
        s = sum(w for _, w in top) or 1.0
        for bname, w in top:
            vg = created.get(bname)
            if vg is None:
                vg = target_obj.vertex_groups.new(name=bname)
                created[bname] = vg
            vg.add([vi], w / s, "REPLACE")


def transfer_shapekeys_from_body(target_obj, k_near=4):
    if target_obj.data.shape_keys:
        target_obj.shape_key_clear()
    target_obj.shape_key_add(name="Basis")
    near_info = []
    for v in target_obj.data.vertices:
        hits = body_kd.find_n(v.co, k_near)
        ws = [1.0 / (max(d, 1e-4) ** 2) for _, _, d in hits]
        sw = sum(ws) or 1.0
        near_info.append(([(bi, w / sw) for (_, bi, _), w in zip(hits, ws)], v.co.copy()))
    b_basis = bodyk["Basis"].data
    for kb in list(bodyk)[1:]:
        nk = target_obj.shape_key_add(name=kb.name, from_mix=False)
        kd = kb.data
        coords = []
        for neigh, p0 in near_info:
            dv = Vector((0, 0, 0))
            for bi, w in neigh:
                dv += (kd[bi].co - b_basis[bi].co) * w
            coords.extend(p0 + dv)
        nk.data.foreach_set("co", coords)


def add_lofted_tube(bmx, rings, mat_idx=0, closed_u=True, v_scale=1.0, cap_ends=False):
    uv_lay = bmx.loops.layers.uv.verify()
    n_rings, n_seg = len(rings), len(rings[0])
    grid = [[bmx.verts.new(p) for p in r] for r in rings]
    for ri in range(n_rings - 1):
        v0 = ri / max(1, n_rings - 1) * v_scale
        v1 = (ri + 1) / max(1, n_rings - 1) * v_scale
        m = n_seg if closed_u else n_seg - 1
        for si in range(m):
            s_next = (si + 1) % n_seg
            u0, u1 = si / n_seg, (si + 1) / n_seg
            try:
                f = bmx.faces.new([grid[ri][si], grid[ri][s_next], grid[ri + 1][s_next], grid[ri + 1][si]])
                f.material_index = mat_idx
                f.smooth = True
                for lp, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                    lp[uv_lay].uv = uv
            except ValueError:
                pass
    if cap_ends:
        for r in (grid[0][::-1], grid[-1]):
            try:
                f = bmx.faces.new(r)
                f.material_index = mat_idx
                f.smooth = True
            except ValueError:
                pass
    return grid


# ------------------------------------------------------------------ 7. Dress Shoes (strictly enclosing foot_verts)
def build_shoes_object():
    bm_s = bmesh.new()
    for side in ("L", "R"):
        fv = foot_verts_by_side[side]
        ankle = joint[f"foot.{side}____head"]
        y_back = max(p.y for p in fv) + 0.012
        y_front = min(p.y for p in fv) - 0.018
        x_min, x_max = min(p.x for p in fv) - 0.012, max(p.x for p in fv) + 0.012
        cx = (x_min + x_max) * 0.5
        half_w = (x_max - x_min) * 0.5
        z_top_foot = max(p.z for p in fv if p.y < ankle.y - 0.02)
        n_y = 10
        n_ang = 20
        rings = []
        for iy in range(n_y):
            t = iy / (n_y - 1)  # 0=heel, 1=toe tip
            y = y_back * (1 - t) + y_front * t
            # Sample local foot profile around this Y slice
            sl = [p for p in fv if abs(p.y - y) < 0.028] or fv
            lx_min = min(p.x for p in sl) - 0.016
            lx_max = max(p.x for p in sl) + 0.016
            lz_max = max(p.z for p in sl) + 0.014
            # Taper nicely toward toe tip and raise opening collar around ankle
            if t < 0.40:
                lz_max = max(lz_max, ankle.z + 0.020)
            elif t < 0.78:
                lz_max = max(lz_max, z_top_foot + 0.016)
            rx = max(0.025, (lx_max - lx_min) * 0.5 * (1.0 - 0.16 * (t ** 3)) + 0.004)
            lcx = (lx_min + lx_max) * 0.5
            z_bot = 0.000
            z_mid = (z_bot + lz_max) * 0.5
            rz = max(0.012, (lz_max - z_bot) * 0.5)
            ring = []
            for ka in range(n_ang):
                ang = 2.0 * math.pi * ka / n_ang
                ca, sa = math.cos(ang), math.sin(ang)
                px = lcx + ca * rx
                pz = z_mid + sa * rz
                if pz < 0.012:
                    pz = 0.000  # crisp flat sole
                ring.append(Vector((px, y, pz)))
            rings.append(ring)
        # Close heel & toe caps cleanly
        add_lofted_tube(bm_s, rings, mat_idx=0, closed_u=True, cap_ends=True)
    bmesh.ops.recalc_face_normals(bm_s, faces=bm_s.faces)
    shoe_me = bpy.data.meshes.new("Shoes")
    bm_s.to_mesh(shoe_me)
    bm_s.free()
    shoe_obj = bpy.data.objects.new("Shoes", shoe_me)
    scene.collection.objects.link(shoe_obj)
    shoe_obj.data.materials.append(bpy.data.materials.new("Shoes"))
    bpy.context.view_layer.objects.active = shoe_obj
    shoe_obj.select_set(True)
    bpy.ops.object.shade_smooth()
    shoe_obj.select_set(False)
    transfer_weights_from_body(shoe_obj)
    shoe_obj.parent = rig
    shoe_obj.modifiers.new("Rig", "ARMATURE").object = rig
    return shoe_obj


# ------------------------------------------------------------------ 8. Tailored Outfits (clean hems, lapels, smooth sweetheart neckline)
def build_male_outfit():
    """Tailored navy suit jacket + crisp lapels + ivory dress shirt + silk tie + tailored trousers."""
    hip_z = joint["root____head"].z
    waist_z = joint["spine03____head"].z - 0.03
    neck_z = joint["neck01____head"].z + 0.015
    ankle_z = joint["foot.L____head"].z + 0.026
    wx = abs(joint["wrist.L____head"].x) - 0.014
    sh_x = abs(joint["upperarm01.L____head"].x) - 0.005

    # 1. Trousers (tailored straight-leg drape, zero inner-thigh legging seam)
    trousers = duplicate_tights("Trousers")
    bisect_cut(trousers, Vector((0, 0, hip_z + 0.05)), Vector((0, 0, 1)))
    bisect_cut(trousers, Vector((0, 0, ankle_z)), Vector((0, 0, -1)))
    bisect_cut(trousers, Vector((0.30, 0, 0)), Vector((1, 0, 0)))
    bisect_cut(trousers, Vector((-0.30, 0, 0)), Vector((-1, 0, 0)))
    push_along_normals(trousers, lambda p: 0.014 + 0.008 * sm(hip_z + 0.05, ankle_z, p.z))

    # 2. Dress shirt (center chest V-zone only — never spills onto shoulders)
    shirt = duplicate_tights("Shirt")
    bisect_cut(shirt, Vector((0, 0, waist_z - 0.04)), Vector((0, 0, -1)))
    bisect_cut(shirt, Vector((0, 0, neck_z + 0.005)), Vector((0, 0, 1)))
    bisect_cut(shirt, Vector((0.092, 0, 0)), Vector((1, 0, 0)))
    bisect_cut(shirt, Vector((-0.092, 0, 0)), Vector((-1, 0, 0)))
    push_along_normals(shirt, lambda p: 0.004)

    # 3. Seamless Suit Jacket (continuous shoulders + sleeves + open coat skirt, clean V-opening!)
    jacket = duplicate_tights("Jacket")
    j_bot = hip_z - 0.11
    j_top = neck_z - 0.008
    bisect_cut(jacket, Vector((0, 0, j_bot)), Vector((0, 0, -1)))
    bisect_cut(jacket, Vector((0, 0, j_top)), Vector((0, 0, 1)))
    bisect_cut(jacket, Vector((wx - 0.032, 0, 0)), Vector((1, 0, 0)))
    bisect_cut(jacket, Vector((-(wx - 0.032), 0, 0)), Vector((-1, 0, 0)))
    push_along_normals(jacket, lambda p: 0.017 + 0.008 * sm(waist_z, j_bot, p.z) + 0.005 * sm(waist_z, j_top, p.z))

    bpy.ops.object.select_all(action="DESELECT")
    jacket.select_set(True)
    bpy.context.view_layer.objects.active = jacket
    bpy.ops.object.mode_set(mode="EDIT")
    bmj = bmesh.from_edit_mesh(jacket.data)
    # Remove inner-crotch indentation below waist so coat skirt hangs smoothly over trousers
    for v in bmj.verts:
        if v.co.z < hip_z + 0.04 and abs(v.co.x) < 0.20:
            t_sk = sm(hip_z + 0.04, j_bot, v.co.z)
            sign_y = -1.0 if v.co.y < 0.0 else 1.0
            if abs(v.co.x) < 0.13:
                min_ry = 0.128 + 0.014 * t_sk
                if abs(v.co.y) < min_ry:
                    v.co.y = sign_y * min_ry
            v.co.y += sign_y * (0.010 * t_sk)
            v.co.x *= (1.0 + 0.05 * t_sk)
    skirt_v = [v for v in bmj.verts if v.co.z < hip_z + 0.03 and abs(v.co.x) < 0.18]
    for _ in range(3):
        bmesh.ops.smooth_vert(bmj, verts=skirt_v, factor=0.55, use_axis_x=True, use_axis_y=True, use_axis_z=False)
    front_geom = [f for f in bmj.faces if f.calc_center_median().y < -0.02 and f.calc_center_median().z > waist_z + 0.03]
    front_edges = list({e for f in front_geom for e in f.edges})
    front_verts = list({v for f in front_geom for v in f.verts})
    bmesh.ops.bisect_plane(bmj, geom=front_verts + front_edges + front_geom, plane_co=Vector((0, 0, 0)), plane_no=Vector((1, 0, 0)))
    bmj.verts.ensure_lookup_table()
    seam_edges = [e for e in bmj.edges if all(v.co.y < -0.02 and v.co.z > waist_z + 0.035 and abs(v.co.x) < 0.004 for v in e.verts)]
    if seam_edges:
        bmesh.ops.split_edges(bmj, edges=seam_edges)
    bmj.verts.ensure_lookup_table()
    for v in bmj.verts:
        if v.co.y < -0.02 and v.co.z > waist_z + 0.035 and abs(v.co.x) < 0.12:
            t = sm(waist_z + 0.035, j_top, v.co.z)
            v_half = 0.082 * t
            if abs(v.co.x) < v_half:
                fcx = sum(f.calc_center_median().x for f in v.link_faces) / max(1, len(v.link_faces))
                sg = 1.0 if fcx >= 0 else -1.0
                v.co.x = sg * v_half
                v.co.y -= 0.004 * t
    bmesh.update_edit_mesh(jacket.data)
    bpy.ops.object.mode_set(mode="OBJECT")
    jacket.select_set(False)

    # 4. Crisp Notched Lapels (separate mesh, m_suit) + Silk Tie (separate mesh, m_tie — guaranteed burgundy material!)
    bm_lap = bmesh.new()
    for sg in (1.0, -1.0):
        lap_rings = []
        for i in range(8):
            t = i / 7.0
            z = (waist_z + 0.045) * (1 - t) + (j_top - 0.012) * t
            x_in = sg * (0.080 * t)
            lap_w = 0.020 * sm(0.05, 0.55, t) * (1.0 - 0.35 * sm(0.85, 1.0, t))
            pts_in = [p for p in torso_pelvis_leg_verts if abs(p.z - z) < 0.024 and abs(p.x - x_in) < 0.028 and p.y < 0]
            pts_out = [p for p in torso_pelvis_leg_verts if abs(p.z - z) < 0.024 and abs(p.x - (x_in + sg * lap_w)) < 0.028 and p.y < 0]
            yf_in = (min(p.y for p in pts_in) if pts_in else -0.11) - 0.022
            yf_out = (min(p.y for p in pts_out) if pts_out else yf_in + 0.008) - 0.022
            lap_rings.append([Vector((x_in, yf_in, z)), Vector((x_in + sg * lap_w, yf_out, z))])
        add_lofted_tube(bm_lap, lap_rings, mat_idx=0, closed_u=False)
    for f in bm_lap.faces:
        f.normal_update()
        if f.normal.y > 0.0:
            f.normal_flip()
    lap_me = bpy.data.meshes.new("Lapels")
    bm_lap.to_mesh(lap_me)
    bm_lap.free()
    lap_obj = bpy.data.objects.new("Lapels", lap_me)
    scene.collection.objects.link(lap_obj)
    transfer_weights_from_body(lap_obj)
    lap_obj.parent = rig
    lap_obj.modifiers.new("Rig", "ARMATURE").object = rig

    bm_tie = bmesh.new()
    tie_rings = []
    for i in range(7):
        t = i / 6.0
        z = (neck_z - 0.015) * (1 - t) + (waist_z + 0.08) * t
        front_pts = [p for p in torso_pelvis_leg_verts if abs(p.z - z) < 0.022 and abs(p.x) < 0.03 and p.y < 0]
        yf = min(p.y for p in front_pts) - 0.014
        hw = 0.014 + 0.012 * sm(0.15, 0.80, t) - (0.017 if t > 0.88 else 0.0)
        tie_rings.append([Vector((-hw, yf, z)), Vector((0.0, yf - 0.006, z)), Vector((hw, yf, z))])
    add_lofted_tube(bm_tie, tie_rings, mat_idx=0, closed_u=False)
    for f in bm_tie.faces:
        f.normal_update()
        if f.normal.y > 0.0:
            f.normal_flip()
    tie_me = bpy.data.meshes.new("Tie")
    bm_tie.to_mesh(tie_me)
    bm_tie.free()
    tie_obj = bpy.data.objects.new("Tie", tie_me)
    scene.collection.objects.link(tie_obj)
    transfer_weights_from_body(tie_obj)
    tie_obj.parent = rig
    tie_obj.modifiers.new("Rig", "ARMATURE").object = rig

    m_suit = bpy.data.materials.new("Outfit_Suit")
    m_shirt = bpy.data.materials.new("Outfit_Shirt")
    m_tie = bpy.data.materials.new("Outfit_Tie")
    for part_o, mat in ((trousers, m_suit), (jacket, m_suit), (lap_obj, m_suit), (shirt, m_shirt), (tie_obj, m_tie)):
        part_o.data.materials.clear()
        part_o.data.materials.append(mat)

    bpy.ops.object.select_all(action="DESELECT")
    for part_o in (trousers, jacket, lap_obj, shirt, tie_obj):
        part_o.select_set(True)
    bpy.context.view_layer.objects.active = trousers
    bpy.ops.object.join()
    trousers.name = trousers.data.name = "Outfit"
    transfer_shapekeys_from_body(trousers)
    bpy.ops.object.shade_smooth()
    trousers.select_set(False)
    return trousers


def build_female_outfit():
    """Smooth lofted sweetheart bodice + champagne sash + flowing A-line skirt (ER-12 anti-breakthrough)."""
    hip_z = joint["root____head"].z
    waist_z = joint["spine03____head"].z - 0.025
    clav_z = joint["clavicle.L____head"].z - 0.028
    hem_z = 0.16

    bm_sk = bmesh.new()
    n_seg = 36

    # 1. Smooth Sweetheart Bodice (sampled from torso_pelvis_leg_verts — razor-smooth neckline!)
    n_b = 10
    b_rings = []
    for i in range(n_b):
        t = i / (n_b - 1)
        z_base = waist_z * (1 - t) + clav_z * t
        cy = joint["spine03____head"].y * (1 - t) + joint["spine01____head"].y * t
        center = Vector((0, cy, z_base))
        slice_v = [p for p in torso_pelvis_leg_verts if abs(p.z - z_base) < 0.026 and abs(p.x) < 0.138]
        ring = []
        for k in range(n_seg):
            ang = 2.0 * math.pi * k / n_seg
            ca, sa = math.cos(ang), math.sin(ang)
            d = Vector((ca, sa, 0))
            max_r = 0.06
            for p in slice_v:
                dv = p - center
                r = dv.x * ca + dv.y * sa
                if r > max_r and abs(-dv.x * sa + dv.y * ca) < 0.032:
                    max_r = r
            # Graceful sweetheart dip at front center, soft curve down toward armhole, low scoop at back
            front = max(0.0, -sa)
            back = max(0.0, sa)
            side = abs(ca)
            dip = (0.042 * (front ** 1.5) * (0.45 + 0.55 * math.exp(-(ca / 0.35) ** 2))
                   + 0.015 * (side ** 2.0)
                   + 0.065 * (back ** 1.5)) * sm(0.55, 1.0, t)
            pz = z_base - dip
            off = 0.016 + 0.002 * (1 - t)
            ring.append(Vector((center.x + ca * (max_r + off), center.y + sa * (max_r + off), pz)))
        if i >= n_b - 3:
            for _ in range(2):
                ring = [Vector((
                    ring[(k - 1) % n_seg].x * 0.22 + ring[k].x * 0.56 + ring[(k + 1) % n_seg].x * 0.22,
                    ring[(k - 1) % n_seg].y * 0.22 + ring[k].y * 0.56 + ring[(k + 1) % n_seg].y * 0.22,
                    ring[k].z
                )) for k in range(n_seg)]
            # Re-expand slightly after smooth so bust contours never poke through
            for k in range(n_seg):
                dv = Vector((ring[k].x - center.x, ring[k].y - center.y, 0))
                if dv.length > 1e-4:
                    dv_n = dv.normalized()
                    ring[k].x += dv_n.x * 0.004
                    ring[k].y += dv_n.y * 0.004
        b_rings.append(ring)
    add_lofted_tube(bm_sk, b_rings, mat_idx=0, closed_u=True, v_scale=1.0)

    # 2. Champagne Waist Sash (sits cleanly outside bodice/skirt seam)
    sash_rings = []
    for i in range(4):
        t = i / 3.0
        z = (waist_z - 0.018) * (1 - t) + (waist_z + 0.018) * t
        cy = joint["spine03____head"].y
        bulge = 0.002 * math.sin(t * math.pi)
        sr = sample_ring_filtered(Vector((0, cy, z)), n_seg, lambda a, ca, sa, r, bg=bulge: 0.024 + bg, torso_pelvis_leg_verts)
        for _ in range(2):
            sr = [sr[(k - 1) % n_seg] * 0.2 + sr[k] * 0.6 + sr[(k + 1) % n_seg] * 0.2 for k in range(n_seg)]
        # Guarantee sash ring sits outside bodice waist ring
        b_ref = b_rings[min(1, len(b_rings) - 1)]
        for k in range(n_seg):
            d0 = Vector((sr[k].x, sr[k].y - cy, 0))
            db = Vector((b_ref[k].x, b_ref[k].y - cy, 0))
            if d0.length < db.length + 0.004 and d0.length > 1e-4:
                d_n = d0.normalized()
                sr[k].x = d_n.x * (db.length + 0.004)
                sr[k].y = cy + d_n.y * (db.length + 0.004)
        sash_rings.append(sr)
    add_lofted_tube(bm_sk, sash_rings, mat_idx=1, closed_u=True)

    # 3. Flowing A-Line Skirt (ER-12 Fix across walk, run, and sit_idle!)
    waist_ring = sample_ring_filtered(Vector((0, joint["spine03____head"].y, waist_z)), n_seg, lambda a, ca, sa, r: 0.014, torso_pelvis_leg_verts)
    hip_ring = sample_ring_filtered(Vector((0, joint["root____head"].y, hip_z - 0.05)), n_seg, lambda a, ca, sa, r: 0.048 + 0.018 * max(0.0, -sa), torso_pelvis_leg_verts, z_slab=0.045)

    n_sk = 18
    sk_rings = []
    hip_cy, waist_cy = joint["root____head"].y, joint["spine03____head"].y
    for i in range(n_sk):
        t = i / (n_sk - 1)
        z = waist_z * (1 - t) + hem_z * t
        cy = waist_cy * (1 - sm(0, 0.22, t)) + hip_cy * sm(0, 0.22, t)
        ring = []
        for k in range(n_seg):
            ang = 2.0 * math.pi * k / n_seg
            ca, sa = math.cos(ang), math.sin(ang)
            wr = Vector((waist_ring[k].x, waist_ring[k].y - waist_cy, 0)).length
            hr = Vector((hip_ring[k].x, hip_ring[k].y - hip_cy, 0)).length
            if t < 0.22:
                u = sm(0.0, 0.22, t)
                rad = wr * (1 - u) + hr * u
            else:
                u = (t - 0.22) / 0.78
                rad = hr + 0.168 * (u ** 0.90)
            pleat = 0.010 * sm(0.15, 0.85, t) * math.cos(ang * 10.0)
            front_ease = 0.014 * sm(0.04, 0.22, t) * (1.0 - sm(0.35, 0.65, t)) * max(0.0, -sa)
            rad += pleat + front_ease
            ring.append(Vector((ca * rad * (1.02 if t > 0.25 else 1.0), cy + sa * rad * (0.98 if t > 0.25 else 1.0), z)))
        sk_rings.append(ring)
    add_lofted_tube(bm_sk, sk_rings, mat_idx=0, closed_u=True, v_scale=2.0)
    bmesh.ops.recalc_face_normals(bm_sk, faces=bm_sk.faces)

    outfit_me = bpy.data.meshes.new("Outfit")
    bm_sk.to_mesh(outfit_me)
    bm_sk.free()
    outfit_obj = bpy.data.objects.new("Outfit", outfit_me)
    scene.collection.objects.link(outfit_obj)

    # Weight bodice & sash from Body; skirt with ER-12 smooth pelvis/thigh blend (seated + dynamic stride safe!)
    transfer_weights_from_body(outfit_obj)
    vg_map = {n: outfit_obj.vertex_groups.get(n) or outfit_obj.vertex_groups.new(name=n)
              for n in ("root", "spine05", "spine03", "upperleg01.L", "upperleg01.R", "lowerleg01.L", "lowerleg01.R")}
    skirt_start_vi = (n_b + 4) * n_seg
    for vi in range(skirt_start_vi, len(outfit_obj.data.vertices)):
        v = outfit_obj.data.vertices[vi]
        for ge in list(v.groups):
            outfit_obj.vertex_groups[ge.group].remove([vi])
        t = max(0.0, min(1.0, (waist_z - v.co.z) / max(1e-4, waist_z - hem_z)))
        if t < 0.05:
            u = sm(0.0, 0.05, t)
            vg_map["spine03"].add([vi], 1.0 - u, "REPLACE")
            vg_map["root"].add([vi], u, "REPLACE")
        else:
            is_front = v.co.y < hip_cy + 0.03
            u_leg = sm(0.05, 0.22 if is_front else 0.36, t)
            x_norm = max(-1.0, min(1.0, v.co.x / 0.10))
            w_l = 0.5 + 0.5 * x_norm
            w_r = 1.0 - w_l
            min_root = 0.04 if is_front else 0.20
            w_root = max(min_root, 1.0 - (1.0 - min_root) * u_leg)
            w_rem = 1.0 - w_root
            w_lower = sm(0.45, 0.92, t) * 0.42
            w_upper = 1.0 - w_lower
            wlist = [
                ("root", w_root),
                ("upperleg01.L", w_rem * w_l * w_upper),
                ("upperleg01.R", w_rem * w_r * w_upper),
            ]
            if w_lower > 0.01:
                wlist.append(("lowerleg01.L" if w_l >= w_r else "lowerleg01.R", w_rem * (w_l if w_l >= w_r else w_r) * w_lower))
            tot = sum(w for _, w in wlist) or 1.0
            for bn, w in wlist:
                if w > 0.001:
                    vg_map[bn].add([vi], w / tot, "REPLACE")

    transfer_shapekeys_from_body(outfit_obj)
    outfit_obj.parent = rig
    outfit_obj.modifiers.new("Rig", "ARMATURE").object = rig

    m_gown = bpy.data.materials.new("Outfit_Gown")
    m_sash = bpy.data.materials.new("Outfit_Sash")
    outfit_obj.data.materials.append(m_gown)
    outfit_obj.data.materials.append(m_sash)
    bpy.context.view_layer.objects.active = outfit_obj
    outfit_obj.select_set(True)
    bpy.ops.object.shade_smooth()
    outfit_obj.select_set(False)
    return outfit_obj


outfit_obj = build_female_outfit() if FEM else build_male_outfit()
shoe_obj = build_shoes_object()
bpy.data.objects.remove(tights_src, do_unlink=True)


# ------------------------------------------------------------------ 9. Stylized Layered Hair (skull-hugging + face-framing)
def build_stylized_hair():
    bpy.context.view_layer.update()
    head_head = joint["head____head"]
    head_top = joint["head____tail"]
    head_c = head_head.lerp(head_top, 0.55)
    eye_z = (joint["eye.L____head"].z + joint["eye.R____head"].z) / 2.0

    skull_kd = KDTree(len(skull_verts))
    for i, p in enumerate(skull_verts):
        skull_kd.insert(p, i)
    skull_kd.balance()

    def skull_point(d_unit, off):
        hit, loc, _, _ = body.ray_cast(head_c, d_unit, distance=0.25)
        if hit and (loc - head_c).length > 0.055:
            return loc + d_unit * off
        max_r = 0.065
        for _, si, _ in skull_kd.find_range(head_c + d_unit * 0.08, 0.08):
            p = skull_verts[si]
            proj = (p - head_c).dot(d_unit)
            if proj > max_r:
                max_r = proj
        return head_c + d_unit * (max_r + off)

    # 1. Smooth skull-hugging scalp cap (rim tucks cleanly into scalp at hairline so zero shadow strip)
    bm_cap = bmesh.new()
    n_u, n_v = 36, 12
    cap_rings = []
    for iv in range(n_v):
        t = iv / (n_v - 1)
        ring = []
        for iu in range(n_u):
            ang = 2.0 * math.pi * iu / n_u
            ca, sa = math.cos(ang), math.sin(ang)
            front, back, side = max(0.0, -sa), max(0.0, sa), abs(ca)
            rim_z = eye_z + (0.050 if FEM else 0.049) * (front ** 1.1) + 0.008 * (side ** 1.3) - (0.095 if FEM else 0.062) * (back ** 1.2)
            rim_z += 0.010 * math.exp(-((side - 0.95) / 0.16) ** 2) * math.exp(-((sa - 0.05) / 0.35) ** 2)
            p_rim = Vector((ca * 0.085, head_c.y + sa * 0.102, rim_z))
            d = Vector((0, 0, 1)).lerp((p_rim - head_c).normalized(), sm(0.0, 1.0, t)).normalized()
            off = -0.0018 if iv == n_v - 1 else (0.0040 + (0.004 if not FEM else 0.005) * (1.0 - (t ** 1.4)))
            ring.append(skull_point(d, off))
        cap_rings.append(ring)
    add_lofted_tube(bm_cap, cap_rings, mat_idx=0, closed_u=True, v_scale=0.5)

    bm_cards = bmesh.new()
    uv_lay = bm_cards.loops.layers.uv.verify()

    def add_ribbon(pts_center, widths, normal_out):
        n = len(pts_center)
        rows = []
        for i in range(n):
            p = pts_center[i]
            tang = (pts_center[min(n - 1, i + 1)] - pts_center[max(0, i - 1)]).normalized()
            side_v = tang.cross(normal_out).normalized()
            hw = widths[i] * 0.5
            rows.append([
                bm_cards.verts.new(p - side_v * hw),
                bm_cards.verts.new(p + normal_out * (hw * 0.14)),
                bm_cards.verts.new(p + side_v * hw),
            ])
        for i in range(n - 1):
            v0 = 1.0 - i / (n - 1)
            v1 = 1.0 - (i + 1) / (n - 1)
            for j in range(2):
                u0, u1 = j * 0.5, (j + 1) * 0.5
                f = bm_cards.faces.new([rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]])
                f.material_index = 1
                f.smooth = True
                for lp, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                    lp[uv_lay].uv = uv

    if FEM:
        # Silky layered romantic hair framing cheeks & draping smoothly across shoulders/upper back
        for k in range(26):
            frac = k / 25.0
            ang = math.radians(-35 + 250 * frac)
            ca, sa = math.cos(ang), math.sin(ang)
            r0 = skull_point(Vector((ca * 0.85, sa * 0.85, 0.48)).normalized(), 0.003)
            pts = []
            for s_i in range(8):
                u = s_i / 7.0
                if u < 0.35:
                    elev = 0.72 * (1 - u / 0.35) + 0.05 * (u / 0.35)
                    d = Vector((ca * math.cos(elev), sa * math.cos(elev), math.sin(elev))).normalized()
                    pts.append(skull_point(d, 0.002 + 0.006 * sm(0.0, 0.35, u)))
                else:
                    v = (u - 0.35) / 0.65
                    p_ear = pts[2] if len(pts) > 2 else r0
                    wave_x = 0.005 * math.sin(v * 3.8 + k * 0.5)
                    wave_y = 0.006 * math.cos(v * 3.2 + k * 0.4)
                    x_out = p_ear.x * (1.0 + 0.20 * v) + wave_x
                    y_drape = p_ear.y + (0.022 if sa < 0.2 else 0.028) * v + wave_y
                    z_drape = p_ear.z - 0.25 * v
                    pts.append(Vector((x_out, y_drape, z_drape)))
            add_ribbon(pts, [0.028, 0.036, 0.042, 0.044, 0.042, 0.036, 0.026, 0.014], Vector((ca, sa, 0.12)).normalized())

        # Soft face-framing bangs sweeping from top center-part down over crown & temples
        for sg in (1.0, -1.0):
            for idx_t in range(5):
                pts = []
                for s_i in range(6):
                    u = s_i / 5.0
                    ang = math.radians(-90 + sg * (6 + 76 * sm(0.0, 0.72, u) + idx_t * 8))
                    elev = 1.15 * (1 - u) + 0.16 * u
                    d = Vector((math.cos(ang) * math.cos(elev), math.sin(ang) * math.cos(elev), math.sin(elev))).normalized()
                    pts.append(skull_point(d, 0.001 + 0.004 * math.sin(u * math.pi)))
                add_ribbon(pts, [0.016, 0.022, 0.024, 0.022, 0.016, 0.010], Vector((sg * 0.45, -0.82, 0.28)).normalized())
    else:
        # Clean close-hugging modern textured male hair (tapers flush into hairline, zero bowl brim!)
        for k in range(18):
            frac = k / 17.0
            ang_start = math.radians(-145 + 115 * frac)
            pts = []
            for s_i in range(6):
                u = s_i / 5.0
                ang = ang_start + 0.35 * u
                elev = 1.05 * (1 - u) + 0.16 * u
                d = Vector((math.cos(ang) * math.cos(elev), math.sin(ang) * math.cos(elev), math.sin(elev))).normalized()
                pts.append(skull_point(d, 0.001 + 0.004 * math.sin(u * math.pi)))
            add_ribbon(pts, [0.018, 0.022, 0.022, 0.018, 0.013, 0.008], Vector((0.15, -0.82, 0.52)).normalized())
        for sg in (1.0, -1.0):
            for k in range(5):
                pts = []
                for s_i in range(5):
                    u = s_i / 4.0
                    elev = 0.48 - 0.58 * u
                    ang = math.radians((0 if sg > 0 else 180) + sg * (-22 + k * 24))
                    d = Vector((math.cos(ang) * math.cos(elev), math.sin(ang) * math.cos(elev), math.sin(elev))).normalized()
                    pts.append(skull_point(d, 0.001 + 0.003 * math.sin(u * math.pi)))
                add_ribbon(pts, [0.020, 0.024, 0.022, 0.017, 0.010], Vector((sg, 0.1, 0.1)).normalized())

    tmp_cards = bpy.data.meshes.new("_tmp_cards")
    bm_cards.to_mesh(tmp_cards)
    bm_cards.free()
    bm_cap.from_mesh(tmp_cards)
    bpy.data.meshes.remove(tmp_cards)
    bmesh.ops.recalc_face_normals(bm_cap, faces=bm_cap.faces)

    hair_me = bpy.data.meshes.new("Hair")
    bm_cap.to_mesh(hair_me)
    bm_cap.free()
    hair_obj = bpy.data.objects.new("Hair", hair_me)
    scene.collection.objects.link(hair_obj)
    hair_obj.data.materials.append(bpy.data.materials.new("Hair_Cap"))
    hair_obj.data.materials.append(bpy.data.materials.new("Hair_Cards"))
    bpy.context.view_layer.objects.active = hair_obj
    hair_obj.select_set(True)
    bpy.ops.object.shade_smooth()
    hair_obj.select_set(False)

    vg_h = hair_obj.vertex_groups.new(name="head")
    vg_s = hair_obj.vertex_groups.new(name="spine01") if FEM else None
    for vi, v in enumerate(hair_obj.data.vertices):
        if FEM and v.co.z < eye_z - 0.10 and v.co.y > head_c.y:
            w_s = min(0.35, sm(eye_z - 0.10, eye_z - 0.25, v.co.z) * 0.35)
            vg_h.add([vi], 1.0 - w_s, "REPLACE")
            vg_s.add([vi], w_s, "REPLACE")
        else:
            vg_h.add([vi], 1.0, "REPLACE")
    transfer_shapekeys_from_body(hair_obj)
    hair_obj.parent = rig
    hair_obj.modifiers.new("Rig", "ARMATURE").object = rig
    return hair_obj


hair_obj = build_stylized_hair()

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
    fp = os.path.join(TEX_DIR, fname)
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


make_pbr(body.data.materials[0], rough=0.55, albedo_img=f"skin_{TAG}_albedo.png", orm_img=f"skin_{TAG}_orm.png")

for nm in ("Eye.L", "Eye.R"):
    eo = objs[nm]
    bpy.context.view_layer.objects.active = eo
    bpy.ops.object.select_all(action="DESELECT")
    eo.select_set(True)
    bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
    eo.select_set(False)
    ec = sum((v.co for v in eo.data.vertices), Vector()) / len(eo.data.vertices)
    r_eye = max((v.co - ec).length for v in eo.data.vertices)
    euv = eo.data.uv_layers[0] if eo.data.uv_layers else eo.data.uv_layers.new(name="UVMap")
    for poly in eo.data.polygons:
        for li, vi in zip(poly.loop_indices, poly.vertices):
            v = eo.data.vertices[vi].co
            if v.y < ec.y:
                euv.data[li].uv = (0.5 + (v.x - ec.x) / (2.0 * r_eye), 0.5 + (v.z - ec.z) / (2.0 * r_eye))
            else:
                euv.data[li].uv = (0.05, 0.05)
    make_pbr(eo.data.materials[0], rough=0.08, albedo_img="eye_albedo.png")

make_pbr(objs["Teeth"].data.materials[0], base_col=(0.86, 0.83, 0.76), rough=0.25)
make_pbr(objs["Tongue"].data.materials[0], base_col=(0.55, 0.20, 0.22), rough=0.42)
make_pbr(objs["Lashes"].data.materials[0], rough=0.72, albedo_img="eyelashes_albedo.png", alpha_mode="BLEND", double_sided=True)

make_pbr(hair_obj.data.materials[0], base_col=(0.018, 0.012, 0.010), rough=0.78, norm_img="hair_norm.png")
make_pbr(hair_obj.data.materials[1], rough=0.62, albedo_img="hair_albedo.png", norm_img="hair_norm.png", alpha_mode="CLIP", alpha_cutoff=0.38, double_sided=True)

if FEM:
    make_pbr(outfit_obj.data.materials[0], base_col=(0.36, 0.035, 0.085), rough=0.52, norm_img="fabric_norm.png", double_sided=True)
    make_pbr(outfit_obj.data.materials[1], base_col=(0.68, 0.48, 0.26), rough=0.32, metal=0.22, double_sided=True)
    make_pbr(shoe_obj.data.materials[0], base_col=(0.24, 0.025, 0.055), rough=0.28)
else:
    make_pbr(outfit_obj.data.materials[0], base_col=(0.030, 0.038, 0.068), rough=0.68, norm_img="fabric_norm.png", double_sided=True)
    make_pbr(outfit_obj.data.materials[1], base_col=(0.88, 0.85, 0.80), rough=0.62, norm_img="fabric_norm.png", double_sided=True)
    make_pbr(outfit_obj.data.materials[2], base_col=(0.42, 0.038, 0.072), rough=0.34, double_sided=True)
    make_pbr(shoe_obj.data.materials[0], base_col=(0.025, 0.020, 0.018), rough=0.26)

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


eyes_mid = (objs["Eye.L"].location + objs["Eye.R"].location) / 2.0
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

# ------------------------------------------------------------------ 13. Pack textures, save .blend, export Draco + WebP GLB
bpy.ops.file.pack_all()
bpy.ops.object.select_all(action="SELECT")
blend_path = os.path.join(OUT, f"{TAG}.blend")
glb_path = os.path.join(OUT, f"{TAG}.glb")
bpy.ops.wm.save_as_mainfile(filepath=blend_path)
bpy.ops.export_scene.gltf(
    filepath=glb_path,
    export_format="GLB",
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
    export_image_format="WEBP",
    export_image_quality=88,
    export_morph=True,
    export_skins=True,
    export_animations=False,
    export_yup=True,
)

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

"""L'AMOUR base characters built on the MakeHuman 1.1 CC0 base mesh, targets and default skeleton.

Run:  blender -b --factory-startup --python art-src/characters/build_mh.py -- <m|f> <makehuman/data dir> <out_dir>
Source data: https://github.com/makehumancommunity/makehuman (commit a8bc2d54, assets CC0, see LICENSE.ASSETS.md).
Only data files are read; no MakeHuman code runs.

Output per character: <tag>.blend (editable) and <tag>.glb (Three.js):
  Body (skin) / Head-hideable parts are separate objects: Body, Eyes, Teeth, Tongue, Brows, Hair, Outfit
  Skeleton: MakeHuman default (163 bones incl. face + fingers), its CC0 weights
  Shape keys on Body named after AVATAR_MORPHS (+ "_neg"), lid_mono / lid_hooded, smile, build
  Anchors (empties parented to bones): eyes, lips, hands, waist, seat
"""
import bpy, bmesh, json, math, os, sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
SEX, DATA, OUT = argv[0], os.path.abspath(argv[1]), os.path.abspath(argv[2])
FEM = SEX == "f"
TAG = "female_f1" if FEM else "male_m1"
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def mh(x, y, z):  # MakeHuman decimetres, Y up  ->  Blender metres, Z up, facing -Y
    return Vector((x * 0.1, -z * 0.1, y * 0.1))

# ------------------------------------------------------------------ base mesh (own parser keeps vertex order)
verts, faces, fgroup = [], [], []
group = "body"
for line in open(os.path.join(DATA, "3dobjs", "base.obj"), encoding="utf8"):
    if line.startswith("v "):
        _, x, y, z = line.split()[:4]; verts.append(mh(float(x), float(y), float(z)))
    elif line.startswith("g "):
        group = line.split()[1]
    elif line.startswith("f "):
        faces.append([int(t.split("/")[0]) - 1 for t in line.split()[1:]]); fgroup.append(group)
N = len(verts)

def target(rel):
    d = {}
    for line in open(os.path.join(DATA, "targets", rel), encoding="utf8"):
        if line[:1].isdigit():
            i, x, y, z = line.split()
            d[int(i)] = mh(float(x), float(y), float(z))
    return d

def add(coords, rel, w):
    if w:
        for i, dv in target(rel).items(): coords[i] += dv * w

# ------------------------------------------------------------------ macro shape: young adult, East Asian
g = "female" if FEM else "male"
base = [v.copy() for v in verts]
add(base, f"macrodetails/universal-{g}-young-averagemuscle-averageweight.target", 1.0)
add(base, f"macrodetails/{g}-young.target" if False else f"macrodetails/asian-{g}-young.target", 1.0)
add(base, f"macrodetails/proportions/{g}-young-averagemuscle-averageweight-idealproportions.target", 0.6)
add(base, f"macrodetails/height/{g}-young-averagemuscle-averageweight-{'minheight' if FEM else 'maxheight'}.target", 0.15)
# L'AMOUR default face: natural, soft; individual variety comes from shape keys and presets
FACE = {
    "cheek/l-cheek-bones-incr.target": 0.25, "cheek/r-cheek-bones-incr.target": 0.25,
    "nose/nose-hump-decr.target": 0.3, "mouth/mouth-lowerlip-volume-decr.target": 0.0 if FEM else 0.25,
    "mouth/mouth-upperlip-volume-decr.target": 0.1 if FEM else 0.3, "mouth/mouth-scale-depth-decr.target": 0.3,
    "eyebrows/eyebrows-trans-up.target": 0.1,
}
for rel, w in FACE.items(): add(base, rel, w)
GROUND = min(base[i].z for f, gn in zip(faces, fgroup) if gn == "body" for i in f)
def grounded(co): return [c - Vector((0, 0, GROUND)) for c in co]
base = grounded(base)

me = bpy.data.meshes.new(TAG)
me.from_pydata(base, [], faces)
me.update()
obj = bpy.data.objects.new("Body", me); scene.collection.objects.link(obj)
bpy.context.view_layer.objects.active = obj; obj.select_set(True)

# ------------------------------------------------------------------ shape keys (deltas from the same targets)
obj.shape_key_add(name="Basis")
def key(name, parts):
    k = obj.shape_key_add(name=name, from_mix=False)
    co = [Vector(p) for p in base]
    for rel, w in parts: add(co, rel, w)
    k.data.foreach_set("co", [c for p in co for c in p])
def lr(stem, w=1.0):  # both sides of an l-/r- target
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
# height is applied as a uniform scale in the engine so the skeleton, seats and IK stay consistent
for name, (pos, neg) in MORPHS.items():
    key(name, pos); key(name + "_neg", neg)
# eyelids: 0 monolid (epicanthic fold covers the crease), 1 double (basis), 2 hooded
key("lid_mono", lr("eyes/{s}-eye-epicanthus-in.target") + lr("eyes/{s}-eye-eyefold-down.target", 0.8) + lr("eyes/{s}-eye-eyefold-concave.target", 0.4))
key("lid_hooded", lr("eyes/{s}-eye-eyefold-down.target") + lr("eyes/{s}-eye-eyefold-convex.target", 0.6))
key("smile", [("mouth/mouth-angles-up.target", 1), ("mouth/mouth-laugh-lines-in.target", 0.5)] + lr("cheek/{s}-cheek-trans-up.target", 0.3))

# ------------------------------------------------------------------ skeleton + CC0 weights (before splitting: same vertex indices)
skel = json.load(open(os.path.join(DATA, "rigs", "default.mhskel"), encoding="utf8"))
joint = {n: sum((base[i] for i in idx), Vector()) / len(idx) for n, idx in skel["joints"].items()}
arm = bpy.data.armatures.new("Rig"); rig = bpy.data.objects.new("Rig", arm); scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
eb = {}
for name, b in skel["bones"].items():
    e = arm.edit_bones.new(name); e.head, e.tail = joint[b["head"]], joint[b["tail"]]
    if (e.tail - e.head).length < 1e-4: e.tail = e.head + Vector((0, 0, 0.01))
    eb[name] = e
for name, b in skel["bones"].items():
    if b["parent"]: eb[name].parent = eb[b["parent"]]
bpy.ops.object.mode_set(mode="OBJECT")
weights = json.load(open(os.path.join(DATA, "rigs", skel["weights_file"]), encoding="utf8"))["weights"]
for bone, pairs in weights.items():
    vg = obj.vertex_groups.new(name=bone)
    for i, w in pairs: vg.add([i], w, "REPLACE")
obj.parent = rig; obj.modifiers.new("Rig", "ARMATURE").object = rig

def sm(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a))); return t * t * (3 - 2 * t)
lipw = [0.0] * N
for bone, pairs in weights.items():
    if bone.startswith("oris"):
        for i, w in pairs: lipw[i] += w
nailw = [0.0] * N
for bone, pairs in weights.items():
    if bone.startswith("finger") and bone.split(".")[0].endswith("-3"):
        for i, w in pairs: nailw[i] = max(nailw[i], w)
hand_tip = {s: joint[f"wrist.{s}____head"] for s in ("L", "R")}
eye_c = {s: joint[f"eye.{s}____head"] for s in ("L", "R")}
col = me.color_attributes.new("mask", "FLOAT_COLOR", "POINT")
for i, pnt in enumerate(base):
    lip = sm(0.72, 0.95, lipw[i]) * sm(-0.02, 0.0, -(pnt.y - min(eye_c["L"].y, eye_c["R"].y)))  # front of the face only
    brow = 0.0
    for s, e in eye_c.items():
        dx = (pnt.x - e.x) * (1 if s == "L" else -1)       # + towards the temple
        arch = 0.0175 + 0.004 * math.cos(max(-1.0, min(1.0, (dx - 0.003) / 0.024)) * math.pi / 2) - 0.003 * max(0.0, -dx - 0.012) / 0.01
        band = 1 - sm(0.0035, 0.0065, abs(pnt.z - e.z - arch))
        span = sm(-0.022, -0.016, dx) * (1 - sm(0.022, 0.028, dx))
        front = sm(0.0, 0.012, e.y + 0.012 - pnt.y)
        brow = max(brow, band * span * front * (0.85 - 0.25 * sm(0.0, 0.025, dx)))
    nail = sm(0.6, 0.95, nailw[i])
    col.data[i].color = (lip, brow, nail, 1.0)
# the face masks are made symmetric: each vertex takes the stronger of itself and its mirror twin
from mathutils.kdtree import KDTree
kd = KDTree(N)
for i, pnt in enumerate(base): kd.insert(pnt, i)
kd.balance()
for i, pnt in enumerate(base):
    _, j, dist = kd.find(Vector((-pnt.x, pnt.y, pnt.z)))
    if dist < 0.002:
        a_, b_ = col.data[i].color, col.data[j].color
        col.data[i].color = (max(a_[0], b_[0]), max(a_[1], b_[1]), max(a_[2], b_[2]), 1.0)

# ------------------------------------------------------------------ split into parts, drop proxies and joint cubes
part_of = {"body": "Body", "helper-l-eye": "Eye.L", "helper-r-eye": "Eye.R", "helper-upper-teeth": "Teeth",
           "helper-lower-teeth": "Teeth", "helper-tongue": "Tongue", "helper-tights": "Tights", "helper-skirt": "Skirt"}
parts = sorted(set(part_of.values()))
for p in parts: me.materials.append(bpy.data.materials.new(p))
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
        # after a split each part's faces all use one slot: that slot's material names the part
        nm = o.material_slots[o.data.polygons[0].material_index].material.name
        o.name = nm; o.data.name = nm; objs[nm] = o
        for p in o.data.polygons: p.material_index = 0
        o.data.materials.clear(); o.data.materials.append(bpy.data.materials[nm])
for o in objs.values():
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.shade_smooth(); o.select_set(False)

# small parts only need their own few keys; keep shape keys only on Body (+ Tights/Skirt follow body build)
# Eye targets move the lids but not the eyeballs: give each eyeball, for every Body key, the move and
# scale of the skin ring around its socket, so it stays inside the lids.
bodyk = objs["Body"].data.shape_keys.key_blocks
for nm in ("Eye.L", "Eye.R"):
    o = objs[nm]
    if o.data.shape_keys: o.shape_key_clear()
    ec = sum((v.co for v in o.data.vertices), Vector()) / len(o.data.vertices)
    ring = [i for i, v in enumerate(bodyk["Basis"].data) if 0.012 < (v.co - ec).length < 0.022 and v.co.y < ec.y]
    def stats(kb):
        pts = [kb.data[i].co for i in ring]; c = sum(pts, Vector()) / len(pts)
        return c, sum((p - c).length for p in pts) / len(pts)
    c0, r0 = stats(bodyk["Basis"])
    o.shape_key_add(name="Basis")
    for kb in list(bodyk)[1:]:
        c1, r1 = stats(kb); k = o.shape_key_add(name=kb.name, from_mix=False)
        for i, v in enumerate(o.data.vertices):
            k.data[i].co = c1 + (v.co - ec) * (r1 / r0) + (ec - c0)
for nm in ("Tongue",):
    o = objs[nm]
    if o.data.shape_keys:
        bpy.context.view_layer.objects.active = o
        o.shape_key_clear()

# ------------------------------------------------------------------ outfit from the fitting proxies
def cut(bmx, co, no):
    """removes everything on the +no side of the plane, leaving a straight hem"""
    geom = bmx.verts[:] + bmx.edges[:] + bmx.faces[:]
    bmesh.ops.bisect_plane(bmx, geom=geom, plane_co=co, plane_no=no, clear_outer=True)
def thicken(o, t, off=1):
    m = o.modifiers.new("Thick", "SOLIDIFY"); m.thickness = t; m.offset = off
if FEM:
    # gown: skirt proxy + bodice from the tights above the waist
    tights = objs.pop("Tights")
    bpy.context.view_layer.objects.active = tights; bpy.ops.object.mode_set(mode="EDIT")
    tb = bmesh.from_edit_mesh(tights.data); waist = joint["spine03____head"].z if "spine03____head" in joint else 1.0
    cut(tb, Vector((0, 0, waist - 0.05)), Vector((0, 0, -1)))
    cut(tb, Vector((0, 0, joint["neck01____head"].z - 0.11)), Vector((0, 0, 1)))
    sx_ = abs(joint["upperarm01.L____head"].x) - 0.01                       # sleeveless bodice
    cut(tb, Vector((sx_, 0, 0)), Vector((1, 0, 0))); cut(tb, Vector((-sx_, 0, 0)), Vector((-1, 0, 0)))
    bmesh.update_edit_mesh(tights.data); bpy.ops.object.mode_set(mode="OBJECT")
    skirt = objs.pop("Skirt")
    bpy.ops.object.select_all(action="DESELECT"); tights.select_set(True); skirt.select_set(True)
    bpy.context.view_layer.objects.active = skirt; bpy.ops.object.join()
    outfit = skirt
else:
    bpy.data.objects.remove(objs.pop("Skirt"))
    outfit = objs.pop("Tights")   # suit base: full tights; sleeves and trouser cuffs trimmed at wrists/ankles
    bpy.context.view_layer.objects.active = outfit; bpy.ops.object.mode_set(mode="EDIT")
    ob = bmesh.from_edit_mesh(outfit.data)
    wx = abs(joint["wrist.L____head"].x) - 0.015
    cut(ob, Vector((wx, 0, 0)), Vector((1, 0, 0))); cut(ob, Vector((-wx, 0, 0)), Vector((-1, 0, 0)))
    cut(ob, Vector((0, 0, joint["foot.L____head"].z + 0.03)), Vector((0, 0, -1)))
    cut(ob, Vector((0, 0, joint["neck01____head"].z - 0.005)), Vector((0, 0, 1)))
    bmesh.update_edit_mesh(outfit.data); bpy.ops.object.mode_set(mode="OBJECT")
outfit.name = outfit.data.name = "Outfit"
thicken(outfit, 0.003)

# ------------------------------------------------------------------ hair (own geometry over the scalp) + brows
head_top = joint["head____tail"] if "head____tail" in joint else max(base, key=lambda p: p.z)
head_c = joint["head____head"].lerp(head_top, 0.55)
body = objs["Body"]
scalp = bpy.data.meshes.new("Hair"); hair = bpy.data.objects.new("Hair", scalp); scene.collection.objects.link(hair)
hb = bmesh.new(); hb.from_mesh(body.data)
eye_z = (joint["eye.L____head"].z + joint["eye.R____head"].z) / 2
ear_c = {sx: Vector((sx * 0.072, joint["head____head"].y + 0.004, eye_z - 0.012)) for sx in (1, -1)}
keep = set()
for v in hb.verts:
    d = (v.co - head_c); r = d.length; d = d / (r + 1e-9)
    f, side = -d.y, abs(d.x)
    if r > 0.16: continue
    hl = eye_z + (0.058 if FEM else 0.064) - 0.022 * sm(0.3, 0.75, side)    # smooth line: forehead -> temples
    if f > 0.12 and v.co.z < hl: continue
    nape = eye_z - (0.11 if FEM else 0.065)
    if v.co.z < nape: continue
    near_ear = min(((v.co.y - c.y) / 0.034) ** 2 + ((v.co.z - c.z) / 0.04) ** 2 for c in ear_c.values())
    if side > 0.5 and near_ear < 1.0: continue
    if f > -0.05 and v.co.z < eye_z + 0.01: continue                     # no strands down the cheeks
    keep.add(v.index)
bmesh.ops.delete(hb, geom=[v for v in hb.verts if v.index not in keep], context="VERTS")
# distance in edge rings from the hairline, so the volume fades into the scalp instead of ending in a ledge
ring = {v: 0 for v in hb.verts if any(e.is_boundary for e in v.link_edges)}
front = list(ring)
for k in range(1, 6):
    nxt = []
    for v in front:
        for e in v.link_edges:
            w = e.other_vert(v)
            if w not in ring: ring[w] = k; nxt.append(w)
    front = nxt
for v in hb.verts:
    lift = sm(eye_z, eye_z + 0.09, v.co.z)                                   # fuller on the crown
    fade = sm(0, 5, ring.get(v, 5))
    v.co += (v.co - head_c).normalized() * (0.0015 + fade * ((0.003 + 0.010 * lift) if not FEM else (0.005 + 0.013 * lift)))
hb.to_mesh(scalp); hb.free()
thicken(hair, 0.0015)
sub = hair.modifiers.new("Smooth", "SUBSURF"); sub.levels = 1; sub.render_levels = 2
if FEM:   # long hair: a soft drape behind the shoulders
    bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=0.09, depth=0.36, location=head_c + Vector((0, 0.055, -0.19)))
    drape = bpy.context.active_object; drape.scale = (1.12, 0.42, 1)
    bpy.ops.object.transform_apply(scale=True)
    bpy.ops.object.select_all(action="DESELECT"); drape.select_set(True); hair.select_set(True)
    bpy.context.view_layer.objects.active = hair; bpy.ops.object.join()
for o in (hair,):
    vg = o.vertex_groups.new(name="head"); vg.add(list(range(len(o.data.vertices))), 1.0, "REPLACE")
    o.parent = rig; o.modifiers.new("Rig", "ARMATURE").object = rig

# ------------------------------------------------------------------ T-pose
from mathutils import Matrix
bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode="POSE")
for sx, side in ((1, "L"), (-1, "R")):
    for bn in (f"upperarm01.{side}", f"lowerarm01.{side}", f"wrist.{side}"):
        pb = rig.pose.bones[bn]
        bpy.context.view_layer.update()
        cur = (pb.tail - pb.head).normalized()
        q = cur.rotation_difference(Vector((sx, 0, 0)))
        m = pb.matrix.copy(); loc = m.translation.copy()
        m = q.to_matrix().to_4x4() @ Matrix(m.to_3x3()).to_4x4(); m.translation = loc
        pb.matrix = m
bpy.ops.object.mode_set(mode="OBJECT"); bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
for o in [x for x in scene.objects if x.type == "MESH"]:
    others = [m for m in o.modifiers if m.type != "ARMATURE"]
    for m in others: m.show_viewport = False
    kb = o.data.shape_keys.key_blocks if o.data.shape_keys else [None]
    baked = []
    for k in range(len(kb)):
        if kb[0] is not None:
            for j, blk in enumerate(kb): blk.value = 1.0 if (j == k and k > 0) else 0.0
        bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
        ev = o.evaluated_get(dg).data
        baked.append([vv.co.copy() for vv in ev.vertices])
    for j, blk in enumerate(kb):
        if blk is not None:
            blk.value = 0.0
            for i, c in enumerate(baked[j]): blk.data[i].co = c
    for i, c in enumerate(baked[0]): o.data.vertices[i].co = c
    for m in others: m.show_viewport = True
bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode="POSE")
bpy.ops.pose.armature_apply(selected=False)
bpy.ops.object.mode_set(mode="OBJECT")
joint_t = {b.name: (rig.matrix_world @ b.head_local, rig.matrix_world @ b.tail_local) for b in rig.data.bones}

# ------------------------------------------------------------------ materials
def principled(name, col, rough, sss=0.0, metal=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*col, 1); b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if "Subsurface Weight" in b.inputs:
        b.inputs["Subsurface Weight"].default_value = sss
        b.inputs["Subsurface Radius"].default_value = (1.0, 0.35, 0.2)
        if "Subsurface Scale" in b.inputs: b.inputs["Subsurface Scale"].default_value = 0.01
    return m, b
skin, sb = principled("Body", (0.50, 0.32, 0.22) if not FEM else (0.58, 0.38, 0.28), 0.48, 0.2)
nt = skin.node_tree
ca = nt.nodes.new("ShaderNodeVertexColor"); ca.layer_name = "mask"
sep = nt.nodes.new("ShaderNodeSeparateColor")
nt.links.new(ca.outputs["Color"], sep.inputs[0])
def mix(prev, fac, color):
    m = nt.nodes.new("ShaderNodeMix"); m.data_type = "RGBA"
    nt.links.new(fac, m.inputs["Factor"])
    if isinstance(prev, tuple): m.inputs["A"].default_value = prev
    else: nt.links.new(prev, m.inputs["A"])
    m.inputs["B"].default_value = color
    return m.outputs["Result"]
c = mix(tuple(sb.inputs["Base Color"].default_value), sep.outputs["Red"], (0.42, 0.14, 0.13, 1) if FEM else (0.40, 0.19, 0.15, 1))
c = mix(c, sep.outputs["Green"], (0.025, 0.017, 0.013, 1))
c = mix(c, sep.outputs["Blue"], (0.62, 0.40, 0.33, 1))
nt.links.new(c, sb.inputs["Base Color"])
def eye_uv(o):
    c = sum((v.co for v in o.data.vertices), Vector()) / len(o.data.vertices)
    r = max((v.co - c).length for v in o.data.vertices)
    uv = o.data.uv_layers.new(name="UVMap")
    for loop in o.data.loops:
        v = o.data.vertices[loop.vertex_index].co
        uv.data[loop.index].uv = (0.5 + (v.x - c.x) / (2 * r), 0.5 + (v.z - c.z) / (2 * r)) if v.y < c.y else (0.0, 0.0)
    return r
def eye_mat(o):
    r_eye = eye_uv(o)
    m = bpy.data.materials.new("Eye"); m.use_nodes = True; nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"); b.inputs["Roughness"].default_value = 0.08
    tc = nt.nodes.new("ShaderNodeUVMap"); sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    sub = nt.nodes.new("ShaderNodeVectorMath"); sub.operation = "MULTIPLY_ADD"
    sub.inputs[1].default_value = (2 * r_eye, 2 * r_eye, 0); sub.inputs[2].default_value = (-r_eye, -r_eye, 0)
    vm = nt.nodes.new("ShaderNodeVectorMath"); vm.operation = "LENGTH"
    cmb = nt.nodes.new("ShaderNodeCombineXYZ"); ramp = nt.nodes.new("ShaderNodeValToRGB")
    nt.links.new(tc.outputs["UV"], sub.inputs[0]); nt.links.new(sub.outputs[0], sep.inputs[0])
    nt.links.new(sep.outputs["X"], cmb.inputs["X"]); nt.links.new(sep.outputs["Y"], cmb.inputs["Z"])
    nt.links.new(cmb.outputs[0], vm.inputs[0]); nt.links.new(vm.outputs["Value"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
    r = ramp.color_ramp; r.interpolation = "EASE"
    r.elements[0].position = 0.0; r.elements[0].color = (0.01, 0.006, 0.004, 1)
    r.elements[1].position = 0.0075; r.elements[1].color = (0.9, 0.88, 0.85, 1)
    for pos, col in ((0.0022, (0.02, 0.012, 0.008, 1)), (0.0032, (0.13, 0.065, 0.03, 1)), (0.0052, (0.07, 0.035, 0.018, 1)), (0.0058, (0.85, 0.82, 0.78, 1))):
        e = r.elements.new(pos); e.color = col
    o.data.materials.clear(); o.data.materials.append(m)
for nm in ("Eye.L", "Eye.R"):
    o = objs[nm]
    bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action="DESELECT"); o.select_set(True)
    bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
    eye_mat(o)
principled("Teeth", (0.86, 0.83, 0.76), 0.25)
principled("Tongue", (0.55, 0.2, 0.22), 0.4, 0.3)
hm, hbsdf = principled("Hair", (0.016, 0.012, 0.010), 0.5); hair.data.materials.clear(); hair.data.materials.append(hm)
# strand-like detail: stretched noise drives a bump and a little colour variation
hnt = hm.node_tree
tco = hnt.nodes.new("ShaderNodeTexCoord"); mp = hnt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (900, 900, 60)
nz = hnt.nodes.new("ShaderNodeTexNoise"); nz.inputs["Detail"].default_value = 8
bump = hnt.nodes.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.35
hnt.links.new(tco.outputs["Object"], mp.inputs["Vector"]); hnt.links.new(mp.outputs["Vector"], nz.inputs["Vector"])
hnt.links.new(nz.outputs["Fac"], bump.inputs["Height"]); hnt.links.new(bump.outputs["Normal"], hbsdf.inputs["Normal"])
if "Coat Weight" in hbsdf.inputs: hbsdf.inputs["Coat Weight"].default_value = 0.0
om, _ = principled("Outfit", (0.40, 0.03, 0.08) if FEM else (0.018, 0.02, 0.032), 0.4 if FEM else 0.65)
outfit.data.materials.clear(); outfit.data.materials.append(om)

# ------------------------------------------------------------------ anchors for first-person camera + paired interactions
def anchor(name, loc, bone):
    e = bpy.data.objects.new(name, None); e.empty_display_size = 0.03; scene.collection.objects.link(e)
    e.parent = rig; e.parent_type = "BONE"; e.parent_bone = bone
    e.matrix_world = __import__("mathutils").Matrix.Translation(loc)
eyes_mid = (objs["Eye.L"].location + objs["Eye.R"].location) / 2
anchor("anchor_eyes", eyes_mid, "head")
lips = [base[i] for i in skel["joints"].get("jaw____tail", [])] or [eyes_mid + Vector((0, -0.01, -0.07))]
anchor("anchor_lips", sum(lips, Vector()) / len(lips) + Vector((0, -0.012, 0)), "head")
for s in ("L", "R"):
    anchor(f"anchor_hand_{s}", joint_t[f"wrist.{s}"][1], f"wrist.{s}")
anchor("anchor_waist", joint["spine03____head"] if "spine03____head" in joint else joint["spine02____head"], "spine03" if "spine03" in skel["bones"] else "spine02")
anchor("anchor_seat", joint["root____head"] + Vector((0, 0.05, -0.08)), "root")

# ------------------------------------------------------------------ save + export
bpy.ops.object.select_all(action="SELECT")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{TAG}.blend"))
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, f"{TAG}.glb"), export_format="GLB",
    export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
    export_morph=True, export_skins=True, export_animations=False, export_yup=True)
for o in scene.objects:
    if o.type == "MESH":
        p = o.data.polygons
        print(f"STAT {o.name}: verts={len(o.data.vertices)} faces={len(p)} quads={sum(1 for f in p if len(f.vertices)==4)} keys={len(o.data.shape_keys.key_blocks) if o.data.shape_keys else 0}")
print("STAT bones", len(arm.bones), "glb_kb", os.path.getsize(os.path.join(OUT, f"{TAG}.glb")) // 1024)

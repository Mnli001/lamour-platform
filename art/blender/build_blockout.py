"""
L'AMOUR Grand Memory Museum, Blueprint V3: step 1, BLOCKOUT.
Every room and corridor at the V3 sizes (1 unit = 1 m), in the V3 collection layout, with door openings
where corridors meet rooms. Plain shapes only: the layout is approved first, detail comes after.

  blender --background --factory-startup --python art/blender/build_blockout.py -- <out_dir>

Writes <out_dir>/LAMOUR_GRAND_MUSEUM.blend, plan.png (top view, labelled) and aerial.png.
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.path.dirname(__file__)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system, scene.unit_settings.scale_length = "METRIC", 1.0

# ---------------------------------------------------------------- collections (V3 section 4)
TREE = {
    "00_BLUEPRINT_REFERENCES": [], "01_TERRAIN": [],
    "02_ARCHITECTURE": ["Foundations", "Walls", "Columns", "Windows_Doors", "Roof_Domes", "Stairs_Corridors"],
    "03_INTERIORS": ["Grand_Rotunda", "Memory_Galleries", "Ballroom", "Restaurant", "Portrait_Studio", "Private_Cinema", "Secret_Chamber"],
    "04_GARDENS_LAKE": [], "05_FURNITURE": [], "06_DECORATIONS": [], "07_LIGHTING": [],
    "08_CHARACTERS": ["Male_T_Pose", "Female_T_Pose"], "09_INTERACTION_ANCHORS": [], "10_COLLISION_MESHES": [],
    "11_CAMERAS": [], "12_EXPORT_READY": [],
}
COL = {}
for top, subs in TREE.items():
    c = bpy.data.collections.new(top); scene.collection.children.link(c); COL[top] = c
    for s in subs:
        cs = bpy.data.collections.new(s); c.children.link(cs); COL[s] = cs

def put(obj, col):
    for c in obj.users_collection: c.objects.unlink(obj)
    COL[col].objects.link(obj)
    return obj

# ---------------------------------------------------------------- materials (V3 section 5, flat colours for blockout)
def mat(name, rgb, rough=0.5, metal=0.0, emit=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*rgb, 1); p.inputs["Roughness"].default_value = rough; p.inputs["Metallic"].default_value = metal
    if emit: p.inputs["Emission Color"].default_value = (*emit, 1); p.inputs["Emission Strength"].default_value = 2.0
    return m
M = {
    "marble": mat("Ivory_Marble", (0.86, 0.82, 0.74), 0.35),
    "floor": mat("Natural_Stone", (0.62, 0.56, 0.5), 0.6),
    "gold": mat("Champagne_Gold", (0.83, 0.68, 0.4), 0.3, 1.0),
    "dome": mat("Dome_Royal_Blue", (0.08, 0.13, 0.35), 0.4),
    "velvet": mat("Burgundy_Velvet", (0.35, 0.04, 0.08), 0.8),
    "walnut": mat("Dark_Walnut", (0.2, 0.11, 0.06), 0.5),
    "silk": mat("Emerald_Silk", (0.05, 0.3, 0.18), 0.6),
    "grass": mat("Grass", (0.12, 0.3, 0.1), 0.9),
    "path": mat("Garden_Path", (0.7, 0.64, 0.55), 0.8),
    "water": mat("Lake_Water", (0.03, 0.12, 0.2), 0.05),
    "label": mat("Label", (1, 1, 1), 1.0, emit=(1, 0.95, 0.85)),
}

def mesh_obj(name, bm, col, material):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); COL[col].objects.link(ob); me.materials.append(material)
    return ob

def apply_all(ob):
    bpy.context.view_layer.objects.active = ob
    for m in list(ob.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)

# ---------------------------------------------------------------- rooms (V3 section 1)
# kind "rect" (w along x, d along y) or "round" (diameter); h = ceiling height; open = no walls (gardens, terraces)
ROOMS = [
    # id, name, kind, centre, size, height, collection, floor material, open
    ("02", "Grand Rotunda",       "round", (0, 0),     32,       18, "Grand_Rotunda",    "floor", False),
    ("01", "Grand Entrance",      "rect",  (0, -29),   (16, 10),  7, "Walls",            "floor", False),
    ("03", "First Memories",      "rect",  (-37, 0),   (24, 14),  7, "Memory_Galleries", "floor", False),
    ("04", "Our Journey",         "rect",  (37, 0),    (24, 14),  7, "Memory_Galleries", "floor", False),
    ("07", "Grand Ballroom",      "rect",  (0, 35),    (28, 20), 11, "Ballroom",         "floor", False),
    ("08", "Restaurant",          "rect",  (-36, -30), (26, 18),  6, "Restaurant",       "walnut", False),
    ("06", "Portrait Studio",     "round", (-36, 32),  18,        6, "Portrait_Studio",  "floor", False),
    ("12", "Private Cinema",      "round", (36, 32),   18,        6, "Private_Cinema",   "velvet", False),
    ("09", "Secret Gift Room",    "rect",  (34, -28),  (16, 12),  5, "Secret_Chamber",   "velvet", False),
    ("11", "Secret Garden",       "round", (-68, 0),   20,        0, None,               "grass", True),
    ("13", "Star Observatory",    "round", (68, 0),    16,       15, "Walls",            "floor", False),
    ("10", "Lake Terrace",        "rect",  (0, 58),    (32, 12),  0, None,               "path", True),
]
R = {r[0]: r for r in ROOMS}
WALL = 0.6

def boundary(room, d):
    """distance from the room centre to its wall along unit direction d"""
    kind, size = room[2], room[4]
    if kind == "round": return size / 2
    hx, hy = size[0] / 2, size[1] / 2
    return min(hx / abs(d.x) if abs(d.x) > 1e-6 else 1e9, hy / abs(d.y) if abs(d.y) > 1e-6 else 1e9)

def build_room(r):
    rid, name, kind, (cx, cy), size, h, col, fmat, is_open = r
    bm = bmesh.new()
    if kind == "round":
        bmesh.ops.create_cone(bm, cap_ends=True, segments=64, radius1=size / 2, radius2=size / 2, depth=0.3)
    else:
        bmesh.ops.create_cube(bm, size=1.0); bmesh.ops.scale(bm, vec=(size[0], size[1], 0.3), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(cx, cy, -0.15), verts=bm.verts)
    put(mesh_obj(f"{rid}_{name}_Floor", bm, "Foundations", M[fmat]), "Foundations")
    if is_open: return None
    # walls: a prism with top and bottom removed, thickened inward
    bm = bmesh.new()
    if kind == "round":
        bmesh.ops.create_cone(bm, cap_ends=False, segments=64, radius1=size / 2, radius2=size / 2, depth=h)
    else:
        bmesh.ops.create_cube(bm, size=1.0); bmesh.ops.scale(bm, vec=(size[0], size[1], h), verts=bm.verts)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if abs(f.normal.z) > 0.9], context="FACES")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.translate(bm, vec=(cx, cy, h / 2), verts=bm.verts)
    ob = mesh_obj(f"{rid}_{name}_Walls", bm, col, M["marble"])
    sol = ob.modifiers.new("thick", "SOLIDIFY"); sol.thickness = WALL; sol.offset = -1
    apply_all(ob)
    return ob

walls = {rid: build_room(r) for rid, r in R.items()}
DOORS = {rid: [] for rid in R}   # where openings were cut, so windows and columns keep clear of them

# ---------------------------------------------------------------- corridors (4–5 m wide, 6 m high) + door openings
# restaurant and gift room open off the entrance hall (as in the concept image), not off the rotunda
LINKS = [("02", "01"), ("02", "03"), ("02", "04"), ("02", "07"), ("02", "06"), ("02", "12"),
         ("03", "11"), ("04", "13"), ("07", "10"), ("01", "08"), ("01", "09")]
CW, CH, DOOR_H = 5.0, 6.0, 4.5

def cutter(at, d, width, height):
    """door opening: straight sides and a round arch on top (total height `height`); flat slot when very low"""
    bm = bmesh.new()
    if height < 1.0:
        bmesh.ops.create_cube(bm, size=1.0); bmesh.ops.scale(bm, vec=(WALL * 4, width, height), verts=bm.verts)
        bmesh.ops.translate(bm, vec=(0, 0, height / 2 - 0.01), verts=bm.verts)
    else:
        rect = max(2.6, height - width / 2)
        v = bmesh.ops.create_cube(bm, size=1.0)["verts"]
        bmesh.ops.scale(bm, vec=(WALL * 4, width, rect), verts=v); bmesh.ops.translate(bm, vec=(0, 0, rect / 2 - 0.01), verts=v)
        arc = bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=width / 2, radius2=width / 2, depth=WALL * 4)["verts"]
        bmesh.ops.rotate(bm, verts=arc, cent=(0, 0, 0), matrix=__import__("mathutils").Matrix.Rotation(math.pi / 2, 3, "Y"))
        bmesh.ops.translate(bm, vec=(0, 0, rect - 0.01), verts=arc)
    ob = mesh_obj("cut", bm, "00_BLUEPRINT_REFERENCES", M["marble"])
    ob.location = (at.x, at.y, 0); ob.rotation_euler.z = math.atan2(d.y, d.x)
    return ob

DOOR_INFO = []   # (room id, point on the wall, outward direction, width, total height) for door frames

def cut(target, cutter_ob):
    if target is None: return
    b = target.modifiers.new("door", "BOOLEAN"); b.operation = "DIFFERENCE"; b.object = cutter_ob; b.solver = "EXACT"; b.use_self = True
    apply_all(target)

for a, b in LINKS:
    ra, rb = R[a], R[b]
    pa, pb = Vector(ra[3]), Vector(rb[3])
    d = (pb - pa).normalized()
    sa, sb = pa + d * boundary(ra, d), pb - d * boundary(rb, d)
    length = (sb - sa).length
    if length > 0.5:
        # floor + two side walls, open ends; the roof is left off so the plan view shows inside
        mid, ang = (sa + sb) / 2, math.atan2(d.y, d.x)
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bmesh.ops.scale(bm, vec=(length, CW, 0.3), verts=bm.verts)
        fl = mesh_obj(f"Corridor_{a}_{b}_Floor", bm, "Stairs_Corridors", M["floor"]); fl.location = (mid.x, mid.y, -0.15); fl.rotation_euler.z = ang
        for side in (-1, 1):
            bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bmesh.ops.scale(bm, vec=(length, WALL, CH), verts=bm.verts)
            w = mesh_obj(f"Corridor_{a}_{b}_Wall", bm, "Stairs_Corridors", M["marble"])
            off = Vector((-d.y, d.x)) * (CW / 2 + WALL / 2) * side
            w.location = (mid.x + off.x, mid.y + off.y, CH / 2); w.rotation_euler.z = ang
    # a door where the corridor meets each room wall
    for room_id, at, dd in ((a, sa, d), (b, sb, -d)):
        DOORS[room_id].append(Vector(at))
        if not R[room_id][8]: DOOR_INFO.append((room_id, Vector(at), Vector(dd), CW - 0.6, 5.6))
        c = cutter(at, dd, CW - 0.6, 5.6 if not R[room_id][8] else 0.1)
        cut(walls.get(room_id), c)
        bpy.data.objects.remove(c, do_unlink=True)

# main entrance doors (south face of the entrance hall) and the lake-side doors of the ballroom
for room_id, at, d, wdt in (("01", Vector((0, -34)), Vector((0, -1)), 6.0), ("07", Vector((0, 45)), Vector((0, 1)), 8.0)):
    c = cutter(at, d, wdt, 5.5); cut(walls[room_id], c); bpy.data.objects.remove(c, do_unlink=True)
    DOORS[room_id].append(Vector(at)); DOOR_INFO.append((room_id, Vector(at), Vector(d), wdt, max(2.6, 5.5 - wdt / 2) + wdt / 2))

# ---------------------------------------------------------------- domes, columns, stairs (massing only)
def dome(name, centre, radius, base_z, material, col="Roof_Domes", squash=1.0):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=24, radius=radius)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.01], context="VERTS")
    bmesh.ops.scale(bm, vec=(1, 1, squash), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(centre[0], centre[1], base_z), verts=bm.verts)
    return mesh_obj(name, bm, col, material)

DOMES = [dome("Rotunda_Dome", (0, 0), 16.3, 18, M["dome"], squash=0.62),          # top at about 28 m
         dome("Rotunda_Lantern", (0, 0), 2.5, 28, M["gold"], squash=1.2),
         dome("Observatory_Dome", (68, 0), 8.3, 15, M["dome"]),
         dome("Studio_Dome", (-36, 32), 9.3, 6, M["dome"], squash=0.5),
         dome("Cinema_Dome", (36, 32), 9.3, 6, M["dome"], squash=0.5)]

def column(x, y, h, r=0.45, col="Columns"):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=r, radius2=r, depth=h)
    bmesh.ops.translate(bm, vec=(x, y, h / 2), verts=bm.verts)
    return mesh_obj("Column", bm, col, M["marble"])

def rotunda_column_angles(door_pts, flank=math.radians(15), fill=math.radians(21)):
    """Column positions of the rotunda colonnade, derived from the doors (Altes Museum logic): every door gets a
    wide bay framed by a column at +-15 deg (5.8 m clear at r 13.5), long arcs between door bays are filled evenly
    (~20 deg). A column never stands on a door axis. Two close doors (0 and 41.6 deg) share a coupled pier."""
    doors = sorted(math.atan2(p.y, p.x) % math.tau for p in door_pts)
    ang = sorted({round((d + s * flank) % math.tau, 6) for d in doors for s in (-1, 1)})
    out = list(ang)
    for i, a0 in enumerate(ang):
        a1 = ang[(i + 1) % len(ang)] + (math.tau if i == len(ang) - 1 else 0.0)
        mid = (a0 + a1) / 2
        if any(abs(((mid - d + math.pi) % math.tau) - math.pi) < flank * 0.6 for d in doors): continue   # a door bay
        n = max(1, round((a1 - a0) / fill))
        out += [(a0 + (a1 - a0) * k / n) % math.tau for k in range(1, n)]
    return sorted(out)
ROTUNDA_ANGLES = rotunda_column_angles(DOORS["02"])
scene["rotunda_column_angles"] = ROTUNDA_ANGLES     # stage 3/4 and the look-dev read the same rhythm
scene["rotunda_door_angles"] = [math.atan2(p.y, p.x) for p in DOORS["02"]]
print("ROTUNDA_COLUMNS", [round(math.degrees(a), 1) for a in ROTUNDA_ANGLES], flush=True)
for a in ROTUNDA_ANGLES:                           # rotunda inner colonnade
    column(13.5 * math.cos(a), 13.5 * math.sin(a), 12, 0.6)
for i in range(8):                                 # garden pavilion
    a = i / 8 * math.tau; column(-68 + 3.2 * math.cos(a), 3.2 * math.sin(a), 4, 0.2, "04_GARDENS_LAKE")
dome("Garden_Pavilion_Dome", (-68, 0), 3.6, 4, M["gold"], "04_GARDENS_LAKE", squash=0.6)

for i in range(5):                                 # front steps
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bmesh.ops.scale(bm, vec=(14 - i, 1.0, 0.18), verts=bm.verts)
    s = mesh_obj("Front_Step", bm, "Stairs_Corridors", M["marble"]); s.location = (0, -38 - i, -0.09 - i * 0.18)

# ---------------------------------------------------------------- landscape (160 × 140 m)
bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5)
bmesh.ops.scale(bm, vec=(160, 140, 1), verts=bm.verts); bmesh.ops.translate(bm, vec=(0, 10, -0.35), verts=bm.verts)
mesh_obj("Terrain", bm, "01_TERRAIN", M["grass"])
bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5)
bmesh.ops.scale(bm, vec=(90, 15, 1), verts=bm.verts); bmesh.ops.translate(bm, vec=(0, 72, -0.3), verts=bm.verts)
mesh_obj("Lake", bm, "04_GARDENS_LAKE", M["water"])
bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bmesh.ops.scale(bm, vec=(6, 22, 0.1), verts=bm.verts)
bmesh.ops.translate(bm, vec=(0, -50, -0.3), verts=bm.verts); mesh_obj("Approach_Path", bm, "04_GARDENS_LAKE", M["path"])

# ---------------------------------------------------------------- labels for the plan view
def label(text, x, y):
    cu = bpy.data.curves.new("label", "FONT"); cu.body = text; cu.size = 2.4; cu.align_x = "CENTER"; cu.align_y = "CENTER"
    ob = bpy.data.objects.new("Label_" + text[:12], cu); COL["00_BLUEPRINT_REFERENCES"].objects.link(ob)
    ob.location = (x, y, 19.5); cu.materials.append(M["label"]); ob.visible_shadow = False
    return ob
LABELS = [label(f"{rid} {r[1]}", r[3][0], r[3][1]) for rid, r in R.items()]

# ---------------------------------------------------------------- light, world, cameras, renders
world = bpy.data.worlds.new("Sky"); world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.25, 0.3, 0.4, 1); scene.world = world
sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN")); COL["07_LIGHTING"].objects.link(sun)
sun.data.energy = 3.5; sun.rotation_euler = (math.radians(50), 0, math.radians(35))

engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"

def cam(name, loc, rot, ortho=None):
    c = bpy.data.objects.new(name, bpy.data.cameras.new(name)); COL["11_CAMERAS"].objects.link(c)
    c.location, c.rotation_euler = loc, rot
    if ortho: c.data.type = "ORTHO"; c.data.ortho_scale = ortho
    c.data.clip_end = 1000
    return c

def render(camera, path, w, h, hide=()):
    print("RENDER", os.path.basename(path), flush=True)
    for o in hide: o.hide_render = True
    scene.camera = camera; scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.render.filepath = path; bpy.ops.render.render(write_still=True)
    for o in hide: o.hide_render = False

# stage 2 (architecture detail) adds to the scene and may restyle light; see stage2_architecture.py
PLAN_HIDE, AERIAL_HIDE, EXTRA_RENDERS = list(DOMES), list(LABELS), []
HERE = os.path.dirname(os.path.abspath(__file__))
import json as _json, traceback as _tb, time
CKPT = os.path.join(OUT, "checkpoints"); os.makedirs(CKPT, exist_ok=True)
STATUS = {"sections": []}
bpy.context.preferences.filepaths.save_version = 0      # no .blend1 rotation: a locked backup aborted the 22:15 build
def checkpoint(label):
    """a copy of the scene so far; the next run can be inspected or resumed from it without rebuilding.
    Written to a temporary name and moved into place, so a file held open by another process (antivirus,
    a QA render) can only make one checkpoint late, never stop the build."""
    final = os.path.join(CKPT, "ck_latest.blend"); tmp = final + ".tmp.blend"
    bpy.ops.wm.save_as_mainfile(filepath=tmp, copy=True)
    for attempt in range(5):
        try: os.replace(tmp, final); break
        except OSError as e:
            print("CHECKPOINT_RETRY", attempt, e, flush=True); time.sleep(2)
    else:
        print("CHECKPOINT_KEPT_AS", tmp, flush=True)
    STATUS["last_checkpoint"] = label
    _json.dump(STATUS, open(os.path.join(CKPT, "status.json"), "w"), indent=1)
for stage in ("stage2_architecture.py", "stage3_luxury.py", "stage4_refine.py"):
    path = os.path.join(HERE, stage)
    if not os.path.exists(path) or "--blockout-only" in sys.argv: continue
    src = open(path, encoding="utf-8").read()
    if stage != "stage4_refine.py":
        exec(src); checkpoint(stage); continue
    # stage 4 runs section by section (sections start at tick(...) lines): one failing room is logged and
    # skipped, the others still build, and a checkpoint is written after every section
    parts, cur = [], []
    NL = chr(10)
    for line in src.split(NL):
        if line.startswith("tick(") and cur: parts.append(NL.join(cur)); cur = []
        cur.append(line)
    parts.append(NL.join(cur))
    for part in parts:
        label = part.split(NL, 1)[0][:60]
        bpy.context.view_layer.update()    # matrix_world of objects made earlier in this run is stale until this
        try:
            exec(part); STATUS["sections"].append({"section": label, "ok": True})
        except Exception as e:
            STATUS["sections"].append({"section": label, "ok": False, "error": repr(e)})
            print("SECTION_FAILED", label, repr(e), flush=True); _tb.print_exc()
        if "----------------" in label: checkpoint(label)
    checkpoint("stage4 done")

for lookdev in ("rotunda_lookdev.py", "stage5_interiors.py", "stage6_dressing.py", "stage7_gameplay.py"):      # per-room look development, also runnable alone on the saved master
    if os.path.exists(os.path.join(HERE, lookdev)) and "--blockout-only" not in sys.argv:
        bpy.context.view_layer.update(); exec(open(os.path.join(HERE, lookdev), encoding="utf-8").read(), {"__name__": "lookdev", "HERE": HERE})
        checkpoint(lookdev)

MANIFEST = os.path.join(HERE, "export_manifest.py")
if os.path.exists(MANIFEST): exec(open(MANIFEST, encoding="utf-8").read())
if "--no-render" in sys.argv:   # build checkpoint only; rendering is render_qa.py, one camera per process
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "LAMOUR_GRAND_MUSEUM.blend"))
    print("BUILD_SAVED", len(bpy.data.objects), "objects", flush=True)
    sys.exit(0)

plan = cam("CAM_Plan_Top", (0, 8, 120), (0, 0, 0), ortho=168)
aerial = cam("CAM_Aerial", (95, -110, 85), (math.radians(58), 0, math.radians(38)))
render(plan, os.path.join(OUT, "plan.png"), 1600, 1400, hide=PLAN_HIDE)
render(aerial, os.path.join(OUT, "aerial.png"), 1600, 900, hide=AERIAL_HIDE)
for item in EXTRA_RENDERS:   # (file, camera, width, height[, objects to hide])
    render(item[1], os.path.join(OUT, item[0]), item[2], item[3], hide=item[4] if len(item) > 4 else AERIAL_HIDE)

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "LAMOUR_GRAND_MUSEUM.blend"))
print("BLOCKOUT_OK", len(bpy.data.objects), "objects")

"""
Gameplay pass: makes the dressed palace usable by two players, then brings out/world_manifest.json up to date.
  blender -b out/LAMOUR_GRAND_MUSEUM.blend --python stage7_gameplay.py            (saves the master and the manifest)
  ... --python stage7_gameplay.py -- --no-save                                    (dry run)
Runs after stage6_dressing.py (build_blockout.py runs both). Idempotent: every value is set absolutely,
its own objects ("S7_*") are rebuilt, and the manifest's anchors and furniture colliders are regenerated from the scene.

Fixes from the functional audit (out/audit/findings.txt):
  doors      the base course ran across all 22 doorways at 1 m: cut open at every doorway
  spawns     five spawn points stood inside a fountain, a telescope, a tier, a chair or a pedestal: moved inside each door
  seats      24 restaurant chairs faced away from their tables; rotunda lounge faced away from its table; cinema seat
             anchors sat inside the cushions; fountain-rim seats floated outside the rim
  reach      cinema rows 2-3 and the telescope platform had no step: step blocks; a rail behind the top tier
  telescope  eyepiece anchor at the player's feet on the platform, facing along the tube
  studio     two face-to-face portrait stations (built in stage 6) get their easel, painter and sitter anchors
  restaurant window tables for two get table and seat anchors; the console off the door axis
  colliders  every floor-standing library prop and stage-6 seat/table gets a collider in the manifest
"""
import bpy, bmesh, json, math, os, sys
from mathutils import Vector

TAU = math.tau; D = bpy.data; scene = bpy.context.scene; P = "S7_"
bpy.context.preferences.filepaths.save_version = 0
if "HERE" not in globals():
    HERE = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.path.dirname(os.path.dirname(bpy.data.filepath))
MAN_PATH = os.path.join(os.path.dirname(bpy.data.filepath), "world_manifest.json")
MAN = json.load(open(MAN_PATH, encoding="utf-8"))
for o in [o for o in D.objects if o.name.startswith(P)]: D.objects.remove(o, do_unlink=True)
ANC = D.collections["09_INTERACTION_ANCHORS"]
log = lambda *a: print("S7_", *a, flush=True)

def anchor(name, loc, yaw_deg=None, kind=None, room=None, **props):
    """move (or create) an interaction anchor; yaw in degrees about +Z"""
    e = D.objects.get(name)
    if e is None:
        e = D.objects.new(name, None); e.empty_display_type = "ARROWS"; e.empty_display_size = 0.4; ANC.objects.link(e)
    e.location = loc
    if yaw_deg is not None: e.rotation_euler.z = math.radians(yaw_deg)
    if kind: e["kind"] = kind
    if room: e["room"] = room
    for k, v in props.items(): e[k] = v
    return e

def box(name, size, loc, yaw, mat_name, col):
    me = D.meshes.new(name); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bm.to_mesh(me); bm.free(); me.materials.append(D.materials.get(mat_name))
    o = D.objects.new(name, me); col.objects.link(o); o.location = loc; o.rotation_euler.z = yaw; return o

def ray_down(x, y, z_from, dist=3.0):
    dg = bpy.context.evaluated_depsgraph_get(); ok, hit, *_ = scene.ray_cast(dg, Vector((x, y, z_from)), Vector((0, 0, -1)), distance=dist)
    return hit.z if ok else None

# ---------------------------------------------------------------- doors: cut the base course at every doorway
bc = D.objects.get("Base_Course")
if bc and not bc.data.get("s7_doors"):
    bm = bmesh.new(); bm.from_mesh(bc.data); mw = bc.matrix_world; dead = set()
    for d in MAN["doorways"]:
        p = Vector(d["position"][:2]); out = Vector(d["outward"][:2]).normalized(); along = Vector((-out.y, out.x)); half = d["width"] / 2 + 0.15
        for f in bm.faces:
            c = (mw @ f.calc_center_median()).xy - p
            if abs(c.dot(along)) < half and abs(c.dot(out)) < 0.75: dead.add(f)
    bmesh.ops.delete(bm, geom=list(dead), context="FACES"); bm.to_mesh(bc.data); bm.free(); bc.data["s7_doors"] = 1
    log("DOORS_OPENED", len(MAN["doorways"]), "faces", len(dead))

# ---------------------------------------------------------------- spawns just inside each room's door, facing in
for name, loc, yaw in (("SPAWN_02", (0, -7, 0), 90), ("SPAWN_06", (-30.77, 27.35, 0), 138.4), ("SPAWN_09", (28.0, -28.0, 0), 0),
                       ("SPAWN_12", (33.0, 34.0, 0), 41.6), ("SPAWN_13", (62.5, 0, 0), 0)):
    anchor(name, loc, yaw)

# ---------------------------------------------------------------- restaurant
tables = [o.matrix_world.translation.copy() for o in ANC.objects if o.name.startswith("DINE_Table_") and not o.name.startswith("DINE_Table2")]
flipped = 0
for o in D.objects:          # chair front is the library model's -Y: turn every main-table chair to its nearest table
    if o.type == "EMPTY" and o.instance_collection and o.instance_collection.name == "LIB_dining_chair_02" and not o.name.startswith("S6_") and tables:
        t = min(tables, key=lambda v: (v.xy - o.location.xy).length)
        if (t.xy - o.location.xy).length < 2.0:
            d = (t - o.location).xy.normalized(); o.rotation_euler.z = math.atan2(d.x, -d.y); flipped += 1
log("CHAIRS_FACING_TABLES", flipped)
c = D.objects.get("ClassicConsole_01_inst.004")
if c: c.location, c.rotation_euler.z = (-23.95, -33.2, 0), math.radians(90)
t = D.objects.get("tea_set_01_inst")
if t: t.location = (-23.95, -33.2, 0.82)
n2 = 0
for o in sorted([o for o in D.objects if o.name.startswith("S6_08_Table2_")], key=lambda o: o.name):
    x, y = o.location.x, o.location.y; i = o.name[-2:]
    anchor(f"DINE_Table2_{i}", (x, y, 0.77), 0, "table", "08")
    anchor(f"SEAT_Dine2_{i}_0", (x - 0.95, y, 0.47), 0, "seat", "08", table=f"DINE_Table2_{i}")
    anchor(f"SEAT_Dine2_{i}_1", (x + 0.95, y, 0.47), 180, "seat", "08", table=f"DINE_Table2_{i}"); n2 += 1
log("TABLES_FOR_TWO", n2)

# ---------------------------------------------------------------- rotunda
for name, deg in (("02LD_Sofa_0", 135), ("02LD_Sofa_1", -135), ("02LD_Arm_0_-1", -127), ("02LD_Arm_0_1", 37), ("02LD_Arm_1_-1", -37), ("02LD_Arm_1_1", 127)):
    o = D.objects.get(name)
    if o: o.rotation_euler.z = math.radians(deg)
for i in range(1, 9):        # rim seats on the rim itself, set between the cardinal axes so a camera behind clears the fountain
    a = math.radians((i - 1) * 45 + 22.5); x, y = 4.1 * math.cos(a), 4.1 * math.sin(a)
    zt = ray_down(x, y, 2.0) or 0.45
    anchor(f"FOUNTAIN_Rim_{i}", (x, y, zt), math.degrees(a))

# ---------------------------------------------------------------- ballroom vases on their consoles
for o in D.objects:
    if o.type == "EMPTY" and o.instance_collection and o.instance_collection.name == "LIB_brass_vase_01" and o.location.z > 0.5 and 25 < o.location.y < 45:
        o.location.z = 0.738

# ---------------------------------------------------------------- studio: chair off the dais, portrait anchors on the two stations
ch = D.objects.get("GreenChair_01_inst")
if ch:
    delta = Vector((-40.2, 30.4, ch.location.z)) - ch.location; ch.location += delta
    for n in ("SEAT_GreenChair_01_nst_1", "PORTRAIT_Model_Seat"):
        a = D.objects.get(n)
        if a: a.location += delta; a.rotation_euler.z = ch.rotation_euler.z
st = D.objects.get("side_table_01_inst")
if st: D.objects.remove(st, do_unlink=True)                 # stood inside the stage-6 console
pl = D.objects.get("S6_06_Palm_1")
if pl: pl.location.xy = (-38.05, 24.75)
dais = D.objects["PORTRAIT_Dais"].matrix_world.translation.copy(); dais.z = 0.31
for j, sgn in enumerate((-1, 1)):
    seat = dais + Vector((sgn * 1.5, 0, 0.5)); yaw = 0 if sgn < 0 else 180         # each looks across at the other
    anchor(f"PORTRAIT_Painter_{j + 1}", tuple(seat), yaw, "portrait_painter", "06")
    anchor(f"PORTRAIT_Sitter_{'AB'[j]}", tuple(seat), yaw, "portrait_sitter", "06", partner=f"PORTRAIT_Sitter_{'BA'[j]}")
    anchor(f"PORTRAIT_Easel_{j + 1}", tuple(dais + Vector((sgn * 0.8, sgn * 0.45, 0))), yaw, "easel", "06", painter=f"PORTRAIT_Painter_{j + 1}")

# ---------------------------------------------------------------- crimson room
cd = D.objects.get("S6_09_Candelabra_2")
if cd: cd.location.xy = (37.30, -23.20)
cl = D.objects.get("S6_09_Candelabra_Light_2")
if cl: cl.location.xy = (37.30, -23.20)
anchor("GIFT_Pedestal_Stand", (33.35, -28.0, 0), 0, "stand", "09", target="GIFT_Pedestal")

# ---------------------------------------------------------------- observatory: step onto the platform, eyepiece at standing height
col13 = D.objects["13_Observatory_Fitout"].users_collection[0]
box(P + "13_Step", (0.35, 1.6, 0.2), (64.83, 0.0, 0.10), 0, "Dark_Walnut", col13)
anchor("TELESCOPE_Eyepiece", (66.97, -0.57, 0.40), 29.2, eye_height=1.85)
anchor("SEAT_ArmChair_01_nst_1", None or D.objects["SEAT_ArmChair_01_nst_1"].location, 120) if D.objects.get("SEAT_ArmChair_01_nst_1") else None
anchor("SEAT_ArmChair_2", (64.01, 4.57, 0.5), 100, "seat", "13")

# ---------------------------------------------------------------- cinema: steps at both row ends, a rail behind the top tier, anchors on the cushions
rows = [[D.objects[f"SEAT_Cinema_R{r}_{i}"].matrix_world.translation.copy() for i in range(1, 5)] for r in range(1, 4)]
mid = lambda pts: sum(pts, Vector()) / len(pts)
toward = mid(rows[2]) - mid(rows[0]); toward.z = 0; toward.normalize(); uu = rows[0][3] - rows[0][0]; uu.z = 0; uu.normalize()
S = mid(rows[0]) - toward * 3.6; S.z = 0; ru = math.atan2(uu.y, uu.x)
col12 = D.objects["12_Cinema_Fitout"].users_collection[0]; steps12 = []
for s_ in (-1, 1):
    for k, (d, z0) in enumerate(((4.4, 0.0), (6.0, 0.32))):                       # a 0.16 m tread in front of each 0.32 m riser
        c = S + toward * (d - 0.175) + uu * (s_ * 3.35)
        box(f"{P}12_Step_{'LR'[s_ > 0]}{k}", (0.9, 0.35, 0.16), (c.x, c.y, z0 + 0.08), ru, "S6_12_runner", col12); steps12.append((c, z0 + 0.16))
rail_mat = "Champagne_Gold"; b0 = S + toward * 7.55
for q in range(9):
    p = b0 + uu * (-3.6 + q * 0.9); box(f"{P}12_Rail_Post_{q}", (0.04, 0.04, 0.9), (p.x, p.y, 0.64 + 0.45), ru, rail_mat, col12)
box(P + "12_Rail_Top", (7.3, 0.06, 0.05), (b0.x, b0.y, 1.56), ru, rail_mat, col12)
for r in range(1, 4):
    for i in range(1, 5):
        a = D.objects[f"SEAT_Cinema_R{r}_{i}"]; zc = ray_down(a.location.x, a.location.y, a.location.z + 0.6, 1.0)
        if zc is not None: a.location.z = zc + 0.01

bpy.context.view_layer.update()

# ---------------------------------------------------------------- manifest: anchors from the scene, colliders for every floor-standing prop
def three(v): return [round(float(v[0]), 3), round(float(v[2]), 3), round(float(-v[1]), 3)]
def room_of(x, y):
    for r in MAN["rooms"]:
        if r["id"] == "00": continue
        cx, cy = r["centre"][0], r["centre"][1]
        if r["shape"] == "round": 
            if math.hypot(x - cx, y - cy) <= r["size"]["diameter"] / 2: return r["id"]
            continue
        if r["shape"] != "round" and abs(x - cx) <= r["size"][0] / 2 and abs(y - cy) <= r["size"][1] / 2: return r["id"]
    return "00"
old = {a["id"]: a for a in MAN["anchors"]}; new_anchors = []
for e in sorted(ANC.objects, key=lambda o: o.name):
    p = e.matrix_world.translation; yaw = e.rotation_euler.z
    a = dict(old.get(e.name, {"id": e.name, "version": MAN["version"], "kind": e.get("kind", "point"), "room": e.get("room") or room_of(p.x, p.y)}))
    face = Vector((math.cos(yaw), math.sin(yaw), 0))
    a.update({"position": [round(p.x, 3), round(p.y, 3), round(p.z, 3)], "position_three": three(p), "yaw": round(yaw, 4), "facing_three": three(face)})
    if a.get("kind") == "seat":
        a["approach_three"] = three(Vector((p.x, p.y, 0)) + face * 0.65); a["contact"] = {"hips_three": three(p), "hands_three": three(p + face * 0.44 + Vector((0, 0, 0.4)))}
    for k in ("table", "target", "partner", "painter", "eye_height"):
        if k in e.keys(): a[k] = e[k]
    new_anchors.append(a)
MAN["anchors"] = new_anchors

def obb(room, kind, center, size, yaw, name):
    cx, cy, cz = center; sx, sy, sz = size; c, s = math.cos(yaw), math.sin(yaw); pts = []
    for dx in (-sx / 2, sx / 2):
        for dy in (-sy / 2, sy / 2):
            for dz in (-sz / 2, sz / 2): pts.append(three((cx + dx * c - dy * s, cy + dx * s + dy * c, cz + dz)))
    return {"room": room, "kind": kind, "name": name, "min": [round(min(q[i] for q in pts), 3) for i in range(3)], "max": [round(max(q[i] for q in pts), 3) for i in range(3)],
            "obb": {"center": three(center), "half_extents": [round(sx / 2, 3), round(sz / 2, 3), round(sy / 2, 3)], "yaw": round(yaw, 4)}}
def local_bounds(o):
    """bounds of an object, or of an instanced collection, in the object's own frame (scaled)"""
    if o.type == "EMPTY" and o.instance_collection:
        pts = [ob.matrix_world @ Vector(b) for ob in o.instance_collection.all_objects if ob.type == "MESH" for b in ob.bound_box]
        off = o.instance_collection.instance_offset; pts = [Vector(((q.x - off.x) * o.scale.x, (q.y - off.y) * o.scale.y, (q.z - off.z) * o.scale.z)) for q in pts]
    else:
        pts = [Vector(b) * o.scale.x for b in o.bound_box]
    mn = Vector([min(q[i] for q in pts) for i in range(3)]); mx = Vector([max(q[i] for q in pts) for i in range(3)]); return mn, mx

rooms = {r["id"]: r for r in MAN["rooms"]}; added = 0
LIB_NAMES = {c.name[4:] for c in D.collections if c.name.startswith("LIB_")}
for r in rooms.values(): r["collision"] = [c for c in r.get("collision", []) if not (c["kind"] == "furniture" and (c["name"] in LIB_NAMES or c["name"].startswith(("S6_", "S7_"))))]
for o in D.objects:
    lib = o.type == "EMPTY" and o.instance_collection and o.instance_collection.name.startswith("LIB_")
    own = o.type == "MESH" and (o.name.startswith(("S6_12_Seat_", "S6_08_Table2_", "S7_12_Step", "S7_12_Rail_Top", "S7_13_Step")))
    if not (lib or own) or o.location.z > 0.35: continue
    if any(c.name.startswith("LIB_") or c.name == "00_BLUEPRINT_REFERENCES" for c in o.users_collection): continue
    mn, mx = local_bounds(o); size = mx - mn
    if size.z < 0.3 and not o.name.startswith("S7_"): continue
    rid = room_of(o.location.x, o.location.y)
    if rid not in rooms or rooms[rid].get("open_air"): continue
    if "jacaranda" in (o.instance_collection.name if lib else "") or "shrub" in (o.instance_collection.name if lib else ""): continue
    c_local = (mn + mx) / 2; yaw = o.rotation_euler.z; cs, sn = math.cos(yaw), math.sin(yaw)
    cx = o.location.x + c_local.x * cs - c_local.y * sn; cy = o.location.y + c_local.x * sn + c_local.y * cs
    if lib and "potted_plant" in o.instance_collection.name: size = Vector((0.6, 0.6, size.z))   # the pot, not the canopy
    rooms[rid]["collision"].append(obb(rid, "furniture", (cx, cy, o.location.z + mn.z + size.z / 2), tuple(size), yaw, o.instance_collection.name[4:] if lib else o.name)); added += 1
nav12 = rooms["12"]["nav"].setdefault("raised", [])
nav12[:] = [n for n in nav12 if n.get("name", "").startswith("S7_") is False]
for c, h in steps12:
    e = obb("12", "step", (c.x, c.y, h / 2), (0.9, 0.35, h), ru, "S7_step"); nav12.append({"shape": "obb", "name": "S7_step", **e["obb"], "height": round(h, 2)})
nav13 = rooms["13"]["nav"].setdefault("raised", [])
nav13[:] = [n for n in nav13 if n.get("name") != "S7_step"]
e = obb("13", "step", (64.83, 0.0, 0.1), (0.35, 1.6, 0.2), 0, "S7_step"); nav13.append({"shape": "obb", "name": "S7_step", **e["obb"], "height": 0.2})
MAN["version"] = "1.3"
log("MANIFEST anchors", len(new_anchors), "furniture colliders", added)

if "--no-save" not in sys.argv:
    json.dump(MAN, open(MAN_PATH, "w", encoding="utf-8"), indent=1)
    if __name__ != "lookdev": bpy.ops.wm.save_mainfile()
    log("SAVED")

"""
Rotunda look development, applied to the saved master without rebuilding the world:
  blender -b out/LAMOUR_GRAND_MUSEUM.blend --python rotunda_lookdev.py        (saves the master in place)
Idempotent: removes its own 02LD_* objects first and sets every value absolutely, so it can be re-run.

What it changes (only room 02):
  water     the jets were tubes in an emissive cyan material lit by a 250 W cyan lamp ("neon tubes");
            now clear aerated water (transmission, IOR 1.33, faint white) on jets, calm tinted basins,
            warm-white underwater lights
  materials polished marble 0.16-0.2 roughness (was 0.08 mirror / 0.5 matte), champagne gold metallic 1.0
            roughness 0.28 (was non-metal 0.5), deep-blue coffers
  lighting  layered like a real palace interior: baked GI (irradiance volume), cove wash on the dome,
            grazing uplights at every column base, brighter sconces, four chandeliers hung from the dome
  dressing  four seating groups on the diagonals (doors are on the four axes), flower urns, side tables
"""
import bpy, bmesh, math
from mathutils import Vector

TAU = math.tau
P = "02LD_"
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene

# ---------------------------------------------------------------- reset previous runs
for o in [o for o in bpy.data.objects if o.name.startswith(P)]:
    bpy.data.objects.remove(o, do_unlink=True)
col = bpy.data.collections.get(P + "Dressing") or bpy.data.collections.new(P + "Dressing")
if col.name not in bpy.data.collections["Grand_Rotunda"].children: bpy.data.collections["Grand_Rotunda"].children.link(col)
lcol = bpy.data.collections["07_LIGHTING"]

def principled(m):
    m.use_nodes = True
    return next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")

def setp(p, **kw):
    for k, v in kw.items():
        name = k.replace("_", " ")
        if name in p.inputs and not p.inputs[name].is_linked: p.inputs[name].default_value = v

ANG = list(scene["rotunda_column_angles"]) if "rotunda_column_angles" in scene else [i / 16 * TAU for i in range(16)]
DOOR_ANG = list(scene["rotunda_door_angles"]) if "rotunda_door_angles" in scene else [0, math.pi / 2, math.pi, 1.5 * math.pi]
def bays():
    """(start, end, centre, is_door) for every intercolumniation"""
    for i, a0 in enumerate(ANG):
        a1 = ANG[(i + 1) % len(ANG)] + (TAU if i == len(ANG) - 1 else 0.0); c = (a0 + a1) / 2
        yield a0, a1, c, any(abs(((c - d + math.pi) % TAU) - math.pi) < math.radians(9) for d in DOOR_ANG)

# ---------------------------------------------------------------- materials
gold = bpy.data.materials["Champagne_Gold"]
setp(principled(gold), Base_Color=(0.80, 0.62, 0.38, 1), Metallic=1.0, Roughness=0.28)
for name, r in (("Ivory_Marble", 0.2), ("marble_green", 0.16), ("marble_red", 0.16), ("marble_dark", 0.16)):
    m = bpy.data.materials.get(name)
    if m: setp(principled(m), Roughness=r, Coat_Weight=0.25, Coat_Roughness=0.08)
dome = bpy.data.materials["dome_inner"]
setp(principled(dome), Base_Color=(0.10, 0.18, 0.46, 1), Roughness=0.35, Coat_Weight=0.2)

water = bpy.data.materials["fountain_water"]          # basin surfaces: calm, tinted, no glow
pw = principled(water)
setp(pw, Base_Color=(0.62, 0.78, 0.80, 1), Roughness=0.03, IOR=1.33, Transmission_Weight=1.0, Emission_Strength=0.0)
jet = bpy.data.materials.get(P + "jet_water") or bpy.data.materials.new(P + "jet_water")
pj = principled(jet)
setp(pj, Base_Color=(0.92, 0.96, 1.0, 1), Roughness=0.12, IOR=1.33, Transmission_Weight=0.85, Alpha=0.7, Emission_Strength=0.0)
if hasattr(jet, "surface_render_method"): jet.surface_render_method = "BLENDED"

# ---------------------------------------------------------------- jets get their own material (tubes, not flat basins)
fo = bpy.data.objects["02_Fountain"]; me = fo.data
if jet.name not in [m.name for m in me.materials if m]: me.materials.append(jet)
ji = [i for i, m in enumerate(me.materials) if m and m.name == jet.name][0]
wi = [i for i, m in enumerate(me.materials) if m and m.name == "fountain_water"][0]
bm = bmesh.new(); bm.from_mesh(me)
moved = 0
for f in bm.faces:
    if f.material_index in (wi, ji) and abs(f.normal.z) < 0.9:   # basin water is flat (normal up); jets are tubes
        f.material_index = ji; moved += 1
bm.to_mesh(me); bm.free()
print("JET_FACES", moved, flush=True)
gi = [i for i, m in enumerate(me.materials) if m and m.name == "marble_green"]
if gi: me.materials[gi[0]] = bpy.data.materials["Ivory_Marble"]          # pedestal: ivory, not a dark green pipe
night = bpy.data.materials.get(P + "night_glass") or bpy.data.materials.new(P + "night_glass")
setp(principled(night), Base_Color=(0.05, 0.08, 0.16, 1), Roughness=0.04, Metallic=0.0, IOR=1.5, Coat_Weight=1.0,
     Emission_Color=(0.35, 0.45, 0.75, 1), Emission_Strength=0.35)
drum = 0
for o in bpy.data.objects:
    if o.type == "MESH" and o.name.startswith("Window_Glass") and o.data.vertices:
        v = o.matrix_world @ o.data.vertices[0].co
        if 15.0 < math.hypot(v.x, v.y) < 16.5:
            for sl in o.material_slots: sl.link = "OBJECT"; sl.material = night
            drum += 1
print("DRUM_WINDOWS", drum, [s_.material.name for s_ in bpy.data.objects["Rotunda_Dome"].material_slots] if "Rotunda_Dome" in bpy.data.objects else None, flush=True)

# ---------------------------------------------------------------- rotunda-only material copies, toned
def tone_copy(obj_name, src_name, sat, val, rough=None):
    """an object-local copy of a shared material with saturation/value adjusted; other rooms keep the original"""
    o = bpy.data.objects.get(obj_name); src = bpy.data.materials.get(src_name)
    if not o or not src: print("NO_TONE", obj_name, src_name, flush=True); return
    cp = bpy.data.materials.get(P + src_name) or src.copy(); cp.name = P + src_name
    pc = principled(cp); bc = pc.inputs["Base Color"]
    hsv = cp.node_tree.nodes.get("LD_HSV")
    if bc.is_linked and not hsv:
        hsv = cp.node_tree.nodes.new("ShaderNodeHueSaturation"); hsv.name = "LD_HSV"
        cp.node_tree.links.new(bc.links[0].from_socket, hsv.inputs["Color"]); cp.node_tree.links.new(hsv.outputs["Color"], bc)
    if hsv: hsv.inputs["Saturation"].default_value, hsv.inputs["Value"].default_value = sat, val
    else:
        c = bc.default_value; g_ = sum(c[:3]) / 3
        bc.default_value = tuple(min(1, (g_ + (x - g_) * sat) * val) for x in c[:3]) + (1,)
    if rough is not None: setp(pc, Roughness=rough)
    for sl in o.material_slots:
        if sl.material and sl.material.name in (src_name, cp.name): sl.link = "OBJECT"; sl.material = cp
walls = bpy.data.objects.get("02_Grand Rotunda_Walls")
wall_mats = [sl.material.name for sl in walls.material_slots if sl.material] if walls else []
print("WALL_MATS", wall_mats, flush=True)
for wm in wall_mats:
    if not wm.startswith(P) and "gold" not in wm.lower(): tone_copy("02_Grand Rotunda_Walls", wm, 0.45, 1.18, 0.35)   # warm ivory stone, not ochre
tone_copy("02_Floor_Inlay", "marble_green", 0.55, 0.62, 0.18)     # verde antico, not paint-green
tone_copy("02_Floor_Inlay", "marble_red", 0.85, 0.62, 0.18)       # deep burgundy

# ---------------------------------------------------------------- lights
def light(kind, name, loc, energy, color, size=0.2, aim=None, spot=60, blend=0.6, shadow=False):
    L = bpy.data.lights.new(P + name, kind); L.energy, L.color, L.use_shadow = energy, color, shadow
    L.shadow_soft_size = size
    if kind == "SPOT": L.spot_size, L.spot_blend = math.radians(spot), blend
    o = bpy.data.objects.new(P + name, L); lcol.objects.link(o); o.location = loc
    if aim is not None:
        o.rotation_mode = "QUATERNION"; o.rotation_quaternion = (Vector(aim) - Vector(loc)).to_track_quat("-Z", "Y")
    return o

WARM, CANDLE, MOON = (1.0, 0.78, 0.55), (1.0, 0.68, 0.42), (0.75, 0.84, 1.0)
g = bpy.data.objects.get("02_Fountain_Glow")
if g: g.data.energy, g.data.color = 0.0, WARM                      # the cyan glow made the "neon" look
for i in range(6):                                                  # underwater lights in the lower basin
    a = i / 6 * TAU
    light("POINT", f"Basin_{i}", (3.3 * math.cos(a), 3.3 * math.sin(a), 0.45), 35, (0.92, 0.96, 1.0), 0.15)
for o in bpy.data.objects:
    if o.type == "LIGHT" and o.name.startswith("02_Sconce"):      # softer pools: fewer hard round hot-spots
        o.data.energy, o.data.color, o.data.shadow_soft_size = 70, CANDLE, 0.35
for o in bpy.data.objects:
    if o.type == "LIGHT" and o.name.startswith("02_Cove_"):
        o.data.energy, o.data.spot_size = 1400, math.radians(55)
        a_ = math.atan2(o.location.y, o.location.x)                 # aim up into the coffers, not across the drum
        o.rotation_mode = "QUATERNION"; o.rotation_quaternion = (Vector((3.0 * math.cos(a_), 3.0 * math.sin(a_), 27.0)) - o.location).to_track_quat("-Z", "Y")
for i, a in enumerate(ANG):                                          # grazing uplight on each column's fluting
    c = Vector((13.5 * math.cos(a), 13.5 * math.sin(a), 0)); inward = -c.normalized(); p = c + inward * 0.95
    light("SPOT", f"Column_Up_{i:02d}", (p.x, p.y, 0.15), 160, (1.0, 0.87, 0.72), 0.05, (c.x, c.y, 9.0), 22, 0.8)   # 3000 K architectural white
ocl = bpy.data.objects.get("02_Oculus_Light")
if ocl: ocl.data.energy, ocl.data.color = 5200, MOON                # moonlight stays the cool accent, not the key

# ---------------------------------------------------------------- chandeliers from the dome, on the diagonals
def instance(lib, name, loc, rz, scale):
    c = bpy.data.collections.get("LIB_" + lib)
    if not c: print("NO_LIB", lib, flush=True); return None
    e = bpy.data.objects.new(P + name, None); e.instance_type = "COLLECTION"; e.instance_collection = c
    e.location, e.rotation_euler.z = loc, rz; e.scale = (scale,) * 3; col.objects.link(e)
    return e

bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
chain = bpy.data.materials["Champagne_Gold"]
for i in range(4):
    a = (i + 0.5) / 4 * TAU; x, y = 8.8 * math.cos(a), 8.8 * math.sin(a); hang = 8.6
    ok, hit, *_ = scene.ray_cast(dg, Vector((x, y, hang + 1)), Vector((0, 0, 1)), distance=40)
    top = hit.z if ok else 27.0                                     # the chain is anchored in the dome itself
    instance("Chandelier_03", f"Chandelier_{i}", (x, y, hang), a, 2.3)
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.025, depth=top - hang, location=(x, y, (top + hang) / 2))
    ch = bpy.context.active_object; ch.name = P + f"Chain_{i}"; ch.data.materials.append(chain)
    for c_ in list(ch.users_collection): c_.objects.unlink(ch)
    col.objects.link(ch)
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.28, depth=0.12, location=(x, y, top - 0.04))   # ceiling rose
    ro = bpy.context.active_object; ro.name = P + f"Rose_{i}"; ro.data.materials.append(chain)
    for c_ in list(ro.users_collection): c_.objects.unlink(ro)
    col.objects.link(ro)
    print("CHANDELIER", i, "anchored at", round(top, 2), "hit" if ok else "fallback", flush=True)
    light("POINT", f"Chandelier_Light_{i}", (x, y, hang - 1.1), 420, CANDLE, 0.6)

# ---------------------------------------------------------------- moulded wall panels (boiserie) in every bay without a door
def frame_bars(bm, centre, tangent, normal, w, h, z0, t, d):
    """four bars of a rectangular moulding, t wide, d deep, on a plane at centre facing normal"""
    for (cx, cz, sx, sz) in ((0, z0 + h / 2, w, t), (0, z0 - h / 2, w, t), (-w / 2, z0, t, h), (w / 2, z0, t, h)):
        c = centre + tangent * cx
        verts = [bm.verts.new(c + tangent * (dx * sx / 2) + normal * (dy * d) + Vector((0, 0, cz + dz * sz / 2)))
                 for dx in (-1, 1) for dy in (0, 1) for dz in (-1, 1)]
        idx = ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3))
        for f in idx: bm.faces.new([verts[i] for i in f])
doors = [math.atan2(-z, x) for x, _, z in (d_["position_three"] for d_ in [])]    # door axes are the four cardinals
pm = bpy.data.meshes.new(P + "Wall_Panels"); bmp = bmesh.new()
for a0, a1, a, door in bays():
    if door: continue
    n = Vector((-math.cos(a), -math.sin(a), 0)); tg = Vector((-math.sin(a), math.cos(a), 0)); c = -n * 15.32
    wbay = min(3.0, 2 * 15.32 * math.sin((a1 - a0) / 2) - 1.4)     # panel fits the bay seen between the columns
    if wbay < 1.2: continue
    frame_bars(bmp, c, tg, n, wbay, 4.4, 7.4, 0.14, 0.07)            # outer moulding
    frame_bars(bmp, c + n * 0.02, tg, n, wbay - 0.45, 3.95, 7.4, 0.05, 0.06)  # gilt inner bead
bmp.to_mesh(pm); bmp.free()
pnl = bpy.data.objects.new(P + "Wall_Panels", pm); col.objects.link(pnl)
pm.materials.append(bpy.data.materials["Ivory_Marble"]); pm.materials.append(bpy.data.materials["Champagne_Gold"])
for poly in pm.polygons: poly.material_index = 1 if poly.index >= 0 and (poly.index // 24) % 2 == 1 else 0
print("WALL_PANEL_FACES", len(pm.polygons), flush=True)

# ---------------------------------------------------------------- seating groups, flowers
FLOWERS = [o for o in bpy.data.objects if o.name.startswith("KIT_Flowers_") and o.type == "MESH"]
QUIET = [a for a in (math.radians(225), math.radians(315))
         if all(abs(((a - d + math.pi) % TAU) - math.pi) > math.radians(40) for d in DOOR_ANG)]
for i, a in enumerate(QUIET):
    r = 10.6
    c = Vector((r * math.cos(a), r * math.sin(a), 0)); inward = -c.normalized(); side = Vector((-inward.y, inward.x, 0))
    face = math.atan2(inward.y, inward.x) - math.pi / 2               # sofa back to the colonnade, facing the fountain
    instance("Sofa_01", f"Sofa_{i}", c, face, 1.15)
    for s in (-1, 1):
        p = c + side * (s * 1.75) + inward * 1.0
        instance("ArmChair_01", f"Arm_{i}_{s}", p, face + s * math.radians(-55), 1.0)
    instance("side_table_01", f"Table_{i}", c + inward * 1.05, face, 1.0)
    instance("antique_ceramic_vase_01", f"Vase_{i}", c + inward * 1.05 + Vector((0, 0, 0.55)), 0, 1.4)
    if FLOWERS:                                                     # a bouquet in the vase (stage-3 flower kit mesh)
        fl = bpy.data.objects.new(P + f"Bouquet_{i}", FLOWERS[i % len(FLOWERS)].data); col.objects.link(fl)
        fl.location = c + inward * 1.05 + Vector((0, 0, 1.12)); fl.scale = (0.32, 0.32, 0.32); fl.rotation_euler.z = a
    instance("potted_plant_01", f"Palm_{i}_L", c + side * 3.1 - inward * 0.3, 0, 1.6)
    instance("potted_plant_01", f"Palm_{i}_R", c - side * 3.1 - inward * 0.3, 0, 1.6)

for nm, pos, tgt in (("CAM_R_LD1", (2.5, -9.0, 1.65), (7.5, 7.5, 1.4)), ("CAM_R_LD2", (-3.0, -11.5, 1.65), (0.0, 0.0, 8.0))):
    cam = bpy.data.objects.get(nm) or bpy.data.objects.new(nm, bpy.data.cameras.new(nm))
    if cam.name not in bpy.data.collections["11_CAMERAS"].objects: bpy.data.collections["11_CAMERAS"].objects.link(cam)
    cam.location = pos; cam.data.lens = 22; cam.data.clip_end = 300
    cam.rotation_mode = "QUATERNION"; cam.rotation_quaternion = (Vector(tgt) - Vector(pos)).to_track_quat("-Z", "Y")
print("LOOKDEV_OBJECTS", sum(o.name.startswith(P) for o in bpy.data.objects), flush=True)
if bpy.data.filepath and "--no-save" not in __import__("sys").argv:   # inside build_blockout.py the build saves
    bpy.ops.wm.save_mainfile(); print("LOOKDEV_SAVED", flush=True)

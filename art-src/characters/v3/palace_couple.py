"""Put the couple into a COPY of the palace and render a few cameras. The master .blend is never saved.
blender -b LAMOUR_GRAND_MUSEUM.blend --python palace_couple.py -- <chars_dir> <idle.glb> <out_dir> CAM_A CAM_B ..."""
import math, os, sys
import bpy
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
CHARS, IDLE, OUT, CAMS = a[0], a[1], a[2], a[3:]
S = bpy.context.scene
OUTFIT = {"male_m1": "Evening", "female_f1": "Gown"}   # tuxedo + long gown

HAVE = "COUPLE" in bpy.data.collections
if not HAVE:
  bpy.ops.import_scene.gltf(filepath=IDLE)
  idle = next(act for act in bpy.data.actions if act.users and act.name.lower().startswith("idle")) if any(x.name.lower().startswith("idle") for x in bpy.data.actions) else bpy.data.actions[-1]
  for o in list(bpy.context.selected_objects): bpy.data.objects.remove(o, do_unlink=True)   # keep only the action
  idle.use_fake_user = True
  coll = bpy.data.collections.new("COUPLE"); S.collection.children.link(coll)
rigs = {}
for tag, look in (() if HAVE else OUTFIT.items()):
    with bpy.data.libraries.load(os.path.join(CHARS, tag + ".blend")) as (src, dst):
        dst.objects = list(src.objects)
    for o in dst.objects:
        coll.objects.link(o)
        base = o.name.split(".")[0]
        if base.startswith(("Outfit", "Shoes")):
            keep = base in (f"Outfit_{look}", f"Shoes_{look}")
            o.hide_render = o.hide_viewport = not keep
        if o.type == "ARMATURE":
            rigs[tag] = o
    r = rigs[tag]; r.animation_data_create(); r.animation_data.action = idle
    if hasattr(r.animation_data, "action_slot") and idle.slots: r.animation_data.action_slot = idle.slots[0]
if HAVE:
    arms = [o for o in bpy.data.collections["COUPLE"].objects if o.type == "ARMATURE"]
    rigs = dict(zip(("male_m1", "female_f1"), sorted(arms, key=lambda o: o.name)))   # appended man first: Rig, Rig.001
S.frame_set(10)
# preview budget for this integrated GPU (same as art/blender/render_qa.py): key shadows only, small shadow pool
key = ("Sun", "02_Oculus_Light", "09_Gift_Spot", "07_Stage_Light", "06_Key_Light")
for o in bpy.data.objects:
    if o.type == "LIGHT": o.data.use_shadow = o.name.startswith(key)
    if o.get("preview_optional") or o.name.startswith(("Label_", "SCALE_Human")): o.hide_render = True
ee = S.eevee
for attr, val in (("taa_render_samples", 24), ("shadow_pool_size", "512"), ("shadow_resolution_scale", 0.5), ("use_volumetric_shadows", False)):
    try: setattr(ee, attr, val)
    except Exception: pass

dg = bpy.context.evaluated_depsgraph_get()
for cam_name in CAMS:
    cam = bpy.data.objects[cam_name]; S.camera = cam
    fwd = cam.matrix_world.to_quaternion() @ Vector((0, 0, -1)); fwd.z = 0; fwd.normalize()
    eye = cam.matrix_world.translation
    spot = eye + fwd * 5.5 + Vector((0, 0, 0.5))
    hit, loc, *_ = S.ray_cast(dg, spot, Vector((0, 0, -1)))
    floor = loc.z if hit else 0.0
    side = Vector((fwd.y, -fwd.x, 0))
    yaw = math.atan2(-fwd.x, fwd.y) + math.pi   # character front (-Y) towards the camera
    for tag, off in (("male_m1", -0.38), ("female_f1", 0.38)):
        p = spot + side * off; rigs[tag].location = (p.x, p.y, floor); rigs[tag].rotation_euler = (0, 0, yaw + (0.25 if off < 0 else -0.25))
    c = cam.matrix_world.translation
    for o in bpy.data.objects:   # hide far geometry (render_qa --isolate 40): a whole-world frame takes 15-26 min here
        if o.type in ("MESH", "CURVE") and not o.hide_render and "COUPLE" not in [u.name for u in o.users_collection]                 and not any(u.name.startswith(("LIB_", "01_TERRAIN")) for u in o.users_collection):
            if (sum((o.matrix_world @ Vector(b) for b in o.bound_box), Vector()) / 8 - c).length > 40: o.hide_render = True; o["_iso"] = 1
    S.render.resolution_x, S.render.resolution_y, S.render.resolution_percentage = 1280, 720, 100
    S.render.filepath = os.path.join(OUT, cam_name + ".png")
    bpy.ops.render.render(write_still=True)
    print("RENDERED", cam_name, "floor", round(floor, 2))
    for o in bpy.data.objects:
        if o.get("_iso"): o.hide_render = False; del o["_iso"]
if not HAVE:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "palace_with_couple.blend"), copy=True); print("SAVED copy")

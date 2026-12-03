"""blender -b build/try/<tag>.blend --python tools/render_try.py -- <out_dir>: one full-length shot per Try_* garment"""
import bpy, sys, os
from mathutils import Vector
out = sys.argv[sys.argv.index("--") + 1]
os.makedirs(out, exist_ok=True)
sc = bpy.context.scene
for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
    try: sc.render.engine = eng; break
    except TypeError: pass
sc.render.resolution_x, sc.render.resolution_y = 500, 900
w = bpy.data.worlds.new("W"); sc.world = w; w.color = (0.32, 0.30, 0.29)
def light(name, loc, e):
    l = bpy.data.lights.new(name, "AREA"); l.energy = e; l.size = 2.5
    o = bpy.data.objects.new(name, l); o.location = loc; sc.collection.objects.link(o)
    o.rotation_euler = (Vector((0, 0, 1.2)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
light("key", (2, -3, 2.8), 260); light("fill", (-3, -2, 1.6), 110); light("rim", (0, 3, 2.5), 160)
cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.lens = 50; t = Vector((0, 0, 0.85)); cam.location = t + Vector((0.3, -1, 0.05)).normalized() * 3.6
cam.rotation_euler = (t - cam.location).to_track_quat("-Z", "Y").to_euler()
# relax arms from T-pose so the dress reads naturally
rig = bpy.data.objects["Rig"]
for s, sgn in (("L", 1), ("R", -1)):
    pb = rig.pose.bones.get(f"upperarm01.{s}")
    if pb:
        pb.rotation_mode = "XYZ"; pb.rotation_euler = (0, 0, 0)
tries = [o for o in sc.objects if o.name.startswith("Try_")]
for o in sc.objects:
    if o.name.startswith("Outfit"): o.hide_render = True
    if o.name == "Shoes_Evening": o.hide_render = True
for t in tries:
    for o in tries: o.hide_render = o is not t
    sc.render.filepath = os.path.join(out, t.name + ".png"); bpy.ops.render.render(write_still=True)

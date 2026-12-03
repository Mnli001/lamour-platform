"""blender -b build/<tag>.blend --python tools/render_sets.py -- <out_dir> <tag>: one full-length shot per outfit set"""
import bpy, sys, os
from mathutils import Vector
out, tag = sys.argv[sys.argv.index("--") + 1:][:2]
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
sfx = sorted({o.name[len("Outfit"):] for o in sc.objects if o.name.startswith("Outfit")})
for s in sfx:
    for o in sc.objects:
        if o.name.startswith(("Outfit", "Shoes")):
            o.hide_render = o.name not in ("Outfit" + s, "Shoes" + s)
    sc.render.filepath = os.path.join(out, f"{tag}_set{s or '_default'}.png"); bpy.ops.render.render(write_still=True)

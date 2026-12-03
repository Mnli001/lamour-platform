"""blender -b build/<tag>.blend --python tools/render_face.py -- <out_png>   (portrait close-up for face reviews)"""
import bpy, sys
from mathutils import Vector
out = sys.argv[sys.argv.index("--") + 1]
sc = bpy.context.scene
for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
    try: sc.render.engine = eng; break
    except TypeError: pass
sc.render.resolution_x, sc.render.resolution_y = 600, 700
w = bpy.data.worlds.new("W"); sc.world = w; w.color = (0.32, 0.30, 0.29)
sc.view_settings.view_transform = "AgX"
def light(name, loc, e):
    l = bpy.data.lights.new(name, "AREA"); l.energy = e; l.size = 2.5
    o = bpy.data.objects.new(name, l); o.location = loc; sc.collection.objects.link(o)
    o.rotation_euler = (Vector((0, 0, 1.4)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
light("key", (2, -3, 2.8), 260); light("fill", (-3, -2, 1.6), 110); light("rim", (0, 3, 2.5), 160)
cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam")); sc.collection.objects.link(cam); sc.camera = cam
t = bpy.data.objects["anchor_eyes"].matrix_world.translation + Vector((0, 0.03, -0.04))
cam.data.lens = 85; cam.location = t + Vector((0.25, -1, 0.04)).normalized() * 0.75
cam.rotation_euler = (t - cam.location).to_track_quat("-Z", "Y").to_euler()
sc.render.filepath = out; bpy.ops.render.render(write_still=True)

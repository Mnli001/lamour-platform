"""blender -b build/<tag>.blend --python tools/render_v3.py -- <out_dir> <tag>"""
import bpy, sys, os
from mathutils import Vector
out, tag = sys.argv[sys.argv.index("--") + 1:][:2]
os.makedirs(out, exist_ok=True)
sc = bpy.context.scene
for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
    try: sc.render.engine = eng; break
    except TypeError: pass
sc.render.resolution_x, sc.render.resolution_y = 700, 1000
w = bpy.data.worlds.new("W"); sc.world = w; w.color = (0.32, 0.30, 0.29)
sc.view_settings.view_transform = "AgX" if "AgX" in [i.identifier for i in sc.view_settings.bl_rna.properties["view_transform"].enum_items] else "Filmic"
def light(name, loc, e):
    l = bpy.data.lights.new(name, "AREA"); l.energy = e; l.size = 2.5
    o = bpy.data.objects.new(name, l); o.location = loc; sc.collection.objects.link(o)
    o.rotation_euler = (Vector((0, 0, 1.2)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
light("key", (2, -3, 2.8), 260); light("fill", (-3, -2, 1.6), 110); light("rim", (0, 3, 2.5), 160)
cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam")); sc.collection.objects.link(cam); sc.camera = cam
def shot(name, target, direction, lens, dist):
    cam.data.lens = lens; t = Vector(target); cam.location = t + Vector(direction).normalized() * dist
    cam.rotation_euler = (t - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(out, f"{tag}_{name}.png"); bpy.ops.render.render(write_still=True)
hc = bpy.data.objects["anchor_eyes"].matrix_world.translation + Vector((0, 0.03, -0.02))
show = lambda pre, v: [setattr(o, "hide_render", not v) for o in sc.objects if o.name.startswith(pre)]
show("Outfit_Evening", False); show("Shoes_Evening", False)
shot("formal", (0, 0, 0.88), (0.35, -1, 0.08), 50, 4.2)
shot("face", hc, (0.3, -1, 0.05), 100, 0.65)
show("Outfit_Evening", True); show("Shoes_Evening", True)
for o in sc.objects:
    if o.name in ("Outfit", "Shoes"): o.hide_render = True
shot("evening", (0, 0, 0.88), (-0.35, -1, 0.08), 50, 4.2)

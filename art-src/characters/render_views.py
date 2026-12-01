"""Reference renders: blender -b <file.blend> --python render_views.py -- <out_dir> <tag>"""
import bpy, sys, os, math
from mathutils import Vector
out, tag = sys.argv[sys.argv.index("--") + 1:][:2]
os.makedirs(out, exist_ok=True)
sc = bpy.context.scene
for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "BLENDER_WORKBENCH"):
    try: sc.render.engine = eng; break
    except TypeError: pass
sc.render.resolution_x, sc.render.resolution_y = 900, 1200
w = bpy.data.worlds.new("W"); sc.world = w; w.color = (0.25, 0.25, 0.27)
def light(name, loc, e):
    l = bpy.data.lights.new(name, "AREA"); l.energy = e; l.size = 2
    o = bpy.data.objects.new(name, l); o.location = loc; sc.collection.objects.link(o)
    o.rotation_euler = (Vector((0, 0, 1.2)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
light("key", (2, -3, 2.5), 180); light("fill", (-3, -2, 1.5), 70); light("rim", (0, 3, 2.5), 120)
cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam")); sc.collection.objects.link(cam); sc.camera = cam
def shot(name, target, direction, ortho=None, lens=85, dist=4.0):
    cam.data.type = "ORTHO" if ortho else "PERSP"
    if ortho: cam.data.ortho_scale = ortho
    cam.data.lens = lens
    t = Vector(target); cam.location = t + Vector(direction).normalized() * dist
    cam.rotation_euler = (t - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(out, f"{tag}_{name}.png")
    bpy.ops.render.render(write_still=True)
hc = bpy.data.objects["anchor_eyes"].matrix_world.translation + Vector((0, 0.03, -0.01))
H = max((o.matrix_world @ Vector(c)).z for o in sc.objects if o.type == "MESH" for c in o.bound_box)
mid = (0, 0, H / 2)
shot("front", mid, (0, -1, 0), ortho=H * 1.12)
shot("side", mid, (1, 0, 0), ortho=H * 1.12)
shot("back", mid, (0, 1, 0), ortho=H * 1.12)
shot("face", hc, (0.25, -1, 0.05), lens=100, dist=0.6)
shot("face_side", hc, (1, -0.15, 0.05), lens=100, dist=0.75)
palm = bpy.data.objects["anchor_hand_L"].matrix_world.translation
shot("hand", palm + Vector((0.03, 0, 0)), (0.2, -0.4, 1), lens=100, dist=0.6)
# wireframe overlay via workbench
sc.render.engine = "BLENDER_WORKBENCH"; sh = sc.display.shading
sh.show_object_outline = False
for o in sc.objects:
    if o.type == "MESH":
        m = o.modifiers.new("W", "WIREFRAME"); m.thickness = 0.0012; m.use_replace = False
shot("wire_face", hc, (0.3, -1, 0.1), lens=100, dist=0.75)
shot("wire_front", mid, (0, -1, 0), ortho=H * 1.12)

"""
Character quality renders with Cycles (skin, hair, cloth read correctly only with path tracing).
  blender -b characters/build/female_f1.blend --python gpu/job_render_characters.py -- female [--samples 512] [--res 1600] [--force]
Output: output/characters/<tag>_<view>.png (front, three_quarter, side, back, face, face_three_quarter, hands).
Neutral studio: three area lights and a grey cyclorama, the same for every build so versions compare one to one.
"""
import bpy, math, os, sys
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gpu_common import ARGS, out_dir, done, mark, log, setup_gpu

tag = next((a for a in ARGS if not a.startswith("--") and not a.replace(".", "").isdigit()), "character")
res = int(ARGS[ARGS.index("--res") + 1]) if "--res" in ARGS else 1600
sc = bpy.context.scene; setup_gpu(sc, int(ARGS[ARGS.index("--samples") + 1]) if "--samples" in ARGS else 512)
sc.render.resolution_x, sc.render.resolution_y = res * 3 // 4, res
sc.view_settings.view_transform = "AgX"
w = bpy.data.worlds.new("Studio"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.18, 0.18, 0.19, 1)
meshes = [o for o in sc.objects if o.type == "MESH" and not o.hide_render]
H = max((o.matrix_world @ Vector(c)).z for o in meshes for c in o.bound_box)
def light(name, loc, energy, size, colour):
    L = bpy.data.lights.new(name, "AREA"); L.energy, L.size, L.color = energy, size, colour
    o = bpy.data.objects.new(name, L); sc.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector((0, 0, H * 0.6)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
light("Key", (2.2, -2.6, H * 1.2), 420, 2.0, (1.0, 0.95, 0.9)); light("Fill", (-2.8, -1.8, H * 0.8), 160, 3.0, (0.9, 0.95, 1.0)); light("Rim", (0.5, 3.0, H * 1.3), 300, 1.5, (1.0, 1.0, 1.0))
bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0))                     # cyclorama floor
cam = bpy.data.objects.new("QA_Cam", bpy.data.cameras.new("QA_Cam")); sc.collection.objects.link(cam); sc.camera = cam
eye = bpy.data.objects.get("anchor_eyes"); head = eye.matrix_world.translation.copy() if eye else Vector((0, 0, H * 0.93))
hand = bpy.data.objects.get("anchor_hand_R"); handp = hand.matrix_world.translation.copy() if hand else Vector((0.3, 0, H * 0.5))
VIEWS = {"front": (Vector((0, 0, H / 2)), Vector((0, -1, 0)), 50, H * 2.2), "three_quarter": (Vector((0, 0, H / 2)), Vector((0.7, -1, 0.05)), 50, H * 2.2),
         "side": (Vector((0, 0, H / 2)), Vector((1, 0, 0)), 50, H * 2.2), "back": (Vector((0, 0, H / 2)), Vector((0, 1, 0)), 50, H * 2.2),
         "face": (head, Vector((0, -1, 0.02)), 85, 0.75), "face_three_quarter": (head, Vector((0.75, -1, 0.05)), 85, 0.75), "hands": (handp, Vector((0.3, -1, 0.4)), 85, 0.7)}
d = out_dir("characters"); bad = 0
for name, (target, direction, lens, dist) in VIEWS.items():
    item = f"{tag}_{name}"
    if done("characters", item): log("skip", item); continue
    try:
        cam.data.lens = lens; cam.location = target + direction.normalized() * dist
        cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(d, item + ".png"); bpy.ops.render.render(write_still=True); mark("characters", item); log("rendered", item)
    except Exception as e: bad += 1; log("FAILED", item, e)
sys.exit(1 if bad else 0)

"""Face variations + rig demonstration: blender -b <file.blend> --python render_extras.py -- <out_dir> <tag>"""
import bpy, sys, os, math
from mathutils import Vector, Euler
out, tag = sys.argv[sys.argv.index("--") + 1:][:2]
exec(open(os.path.join(os.path.dirname(__file__), "render_views.py")).read().split("hc = ")[0].replace(
    "out, tag = sys.argv", "_o, _t = sys.argv"))   # reuse lights, camera and shot()
hc = bpy.data.objects["anchor_eyes"].matrix_world.translation + Vector((0, 0.03, -0.01))
body = bpy.data.objects["Body"]
keys = body.data.shape_keys.key_blocks
def set_keys(vals):
    # the engine applies a morph by name to every mesh that has it (body, eyes, teeth, outfit)
    for o in sc.objects:
        if o.type != "MESH" or not o.data.shape_keys: continue
        kk = o.data.shape_keys.key_blocks
        for k in kk: k.value = 0
        for name, v in vals.items():
            k = kk.get(name if v >= 0 or name in ("lid_mono", "lid_hooded", "smile") else name + "_neg")
            if k: k.value = abs(v)
VARIANTS = {
    "var_a_monolid_wide": {"lid_mono": 1, "faceWidth": 0.6, "cheek": 0.8, "jaw": 0.5, "noseWidth": 0.4},
    "var_b_double_narrow": {"faceWidth": -0.6, "jaw": -0.6, "eyeSize": 0.5, "noseLength": 0.5, "cheek": -0.3},
    "var_c_hooded_smile": {"lid_hooded": 1, "smile": 1, "lipFull": 0.6, "browHeight": 0.5, "eyeTilt": 0.6},
    "var_d_minmax": {"faceWidth": -1, "jaw": 1, "cheek": 1, "eyeSize": -1, "eyeGap": 1, "noseWidth": 1, "noseLength": -1, "lipFull": -1, "browHeight": -1, "head": 1},
}
for name, vals in VARIANTS.items():
    set_keys(vals); shot(name, hc, (0.25, -1, 0.05), lens=100, dist=0.6)
set_keys({})
# rig: wave, bent elbow, curled fingers, head turn
rig = bpy.data.objects["Rig"]
pose = {"upperarm01.R": (0, 0, 0), "lowerarm01.R": (0, 0, -1.2), "head": (0.1, 0.0, 0.35), "neck01": (0, 0, 0.1),
        "upperarm01.L": (0, 0, 0.9), "thigh.L" if "thigh.L" in rig.pose.bones else "upperleg01.L": (-0.5, 0, 0)}
for n in rig.pose.bones.keys():
    if n.startswith("finger") and n.endswith(".R"): pose[n] = (0.9, 0, 0)
for n, r in pose.items():
    pb = rig.pose.bones.get(n)
    if pb: pb.rotation_mode = "XYZ"; pb.rotation_euler = Euler(r)
bpy.context.view_layer.update()
H = max((o.matrix_world @ Vector(c)).z for o in sc.objects if o.type == "MESH" for c in o.bound_box)
shot("rig_pose", (0, 0, H / 2), (0.6, -1, 0.15), lens=50, dist=4.2)
shot("rig_hand", rig.matrix_world @ rig.pose.bones["wrist.R"].head, (-0.3, -1, 0.3), lens=100, dist=0.7)

# Blender: dump rest pose of the Rig (read-only). Usage: blender -b <char>.blend --python inspect_rig.py -- out.json
import bpy, json, sys, math
out = sys.argv[sys.argv.index("--")+1]
rig = bpy.data.objects["Rig"]; body = bpy.data.objects["Body"]
W = rig.matrix_world
bones = {}
for b in rig.data.bones:
    m = (W @ b.matrix_local)
    bones[b.name] = dict(parent=b.parent.name if b.parent else None,
        head=[round(v,4) for v in W @ b.head_local], tail=[round(v,4) for v in W @ b.tail_local],
        x=[round(v,3) for v in m.col[0][:3]], y=[round(v,3) for v in m.col[1][:3]], z=[round(v,3) for v in m.col[2][:3]],
        roll_deg=None, deform=b.use_deform)
groups = {g.index: g.name for g in body.vertex_groups}
cnt = {}; maxinf = 0
for v in body.data.vertices:
    ws = [g for g in v.groups if g.weight > 0.001]; maxinf = max(maxinf, len(ws))
    for g in ws: cnt[groups[g.group]] = cnt.get(groups[g.group], 0) + 1
anchors = {o.name: dict(bone=o.parent_bone, loc=[round(v,4) for v in o.matrix_world.translation]) for o in bpy.data.objects if o.name.startswith("anchor_")}
json.dump(dict(rig_matrix=[list(r) for r in W], rig_scale=list(rig.scale), n_bones=len(bones), max_influences=maxinf,
  weighted_bones=len(cnt), weight_counts=cnt, anchors=anchors, bones=bones, dims=list(body.dimensions)), open(out, "w"), indent=1)

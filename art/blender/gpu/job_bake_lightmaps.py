"""
Web lightmaps: per room, the full light of the scene (direct + indirect, without surface colour) baked with Cycles
into one atlas, so three.js shows real light falloff, bounce and contact shadow with no runtime lights.
  blender -b blender/out/LAMOUR_GRAND_MUSEUM.blend --python gpu/job_bake_lightmaps.py -- [room ids] [--size 2048] [--samples 256] [--force]
Per room writes output/lightmaps/:
  room_<id>_lightmap.npy     the raw atlas (linear float light, -1 where nothing was baked); run lightmap_post.py to get the .png
  room_<id>_lm.glb           the room's static geometry joined into one mesh, with the atlas UVs as TEXCOORD_1
  room_<id>_lm.json          {"glb", "lightmap", "intensity", "uv": 1}
three.js: material.lightMap = texture (colorSpace NoColorSpace, channel 1), lightMapIntensity from the json.
The scene file is never saved: joins and UVs happen on copies inside this process.
"""
import bpy, bmesh, json, math, os, sys
import numpy as np
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gpu_common import ARGS, out_dir, done, mark, log, setup_gpu

SIZE = int(ARGS[ARGS.index("--size") + 1]) if "--size" in ARGS else 2048
SAMPLES = int(ARGS[ARGS.index("--samples") + 1]) if "--samples" in ARGS else 256
MAN = json.load(open(os.path.join(os.path.dirname(bpy.data.filepath), "world_manifest.json"), encoding="utf-8"))
ROOMS = [r for r in MAN["rooms"] if not r.get("open_air") and r["id"] != "00"]
wanted = [a for a in ARGS if a.isdigit() and len(a) == 2]
if wanted: ROOMS = [r for r in ROOMS if r["id"] in wanted]
sc = bpy.context.scene; setup_gpu(sc, SAMPLES)
D = out_dir("lightmaps")

def inside(r, p, margin=0.6):
    cx, cy = r["centre"][0], r["centre"][1]
    if r["shape"] == "round": return math.hypot(p.x - cx, p.y - cy) <= r["size"]["diameter"] / 2 + margin
    return abs(p.x - cx) <= r["size"][0] / 2 + margin and abs(p.y - cy) <= r["size"][1] / 2 + margin

def room_meshes(r):
    """static meshes of the room: shell, fit-out, trim, dressing (lights, probes, helpers and instanced library props excluded)"""
    out = []
    for o in sc.objects:
        if o.type != "MESH" or o.hide_render or not o.data.polygons: continue
        if o.name.startswith(("SCALE_Human", "Label_", "KIT_", "02_Light_Shaft")): continue
        bb = [o.matrix_world @ Vector(b) for b in o.bound_box]; c = sum(bb, Vector()) / 8
        if max(o.dimensions) > 45: continue                       # palace-wide pieces belong to no single room
        if inside(r, c) and c.z < r.get("ceiling", 6.0) + 0.5: out.append(o)        # not the roof and parapet above the room
    return out

ok = bad = 0
for r in ROOMS:
    rid = r["id"]
    if done("lightmaps", rid): log("skip (already baked)", rid); continue
    try:
        src = room_meshes(r)
        if not src: log("no meshes", rid); continue
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new(f"LM_{rid}"); bm = bmesh.new(); mats = []
        for o in src:                                              # evaluated, world-space copy of every mesh, materials remapped
            e = o.evaluated_get(dg); tmp = e.to_mesh(); tmp.transform(o.matrix_world)
            base = len(mats); mats += [s.material for s in o.material_slots] or [None]
            for p in tmp.polygons: p.material_index += base
            bm.from_mesh(tmp); e.to_mesh_clear()
        bm.to_mesh(me); bm.free()
        for m in mats: me.materials.append(m)
        lm = bpy.data.objects.new(f"LM_{rid}", me); sc.collection.objects.link(lm)
        uv = me.uv_layers.new(name="Lightmap")
        bpy.ops.object.select_all(action="DESELECT"); bpy.context.view_layer.objects.active = lm; lm.select_set(True)
        me.uv_layers.active = uv
        bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004, area_weight=0.0, correct_aspect=True, scale_to_bounds=True)
        bpy.ops.object.mode_set(mode="OBJECT")
        img = bpy.data.images.new(f"room_{rid}_lightmap", SIZE, SIZE, float_buffer=True)
        for m in {m for m in mats if m}:                           # every material bakes into the one atlas through an active image node
            m.use_nodes = True; n = m.node_tree.nodes.new("ShaderNodeTexImage"); n.image = img; n.name = "LM_target"; m.node_tree.nodes.active = n
            uvn = m.node_tree.nodes.new("ShaderNodeUVMap"); uvn.uv_map = "Lightmap"; m.node_tree.links.new(uvn.outputs["UV"], n.inputs["Vector"])
        for o in src: o.hide_render = True                         # the joined copy stands in for them; everything else still casts light and shadow
        bk = sc.render.bake; bk.use_pass_direct = bk.use_pass_indirect = True; bk.use_pass_color = False; bk.margin = 4; bk.use_clear = False
        img.pixels.foreach_set(np.full(SIZE * SIZE * 4, -1.0, np.float32))   # -1 marks texels no surface covers (mask for lightmap_post.py)
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, uv_layer="Lightmap", margin=4)
        for o in src: o.hide_render = False
        px = np.empty(SIZE * SIZE * 4, np.float32); img.pixels.foreach_get(px)
        np.save(os.path.join(D, f"room_{rid}_lightmap.npy"), px.reshape(SIZE, SIZE, 4))   # raw linear light; lightmap_post.py denoises and encodes it
        img.filepath_raw = os.path.join(D, f"room_{rid}_lightmap.png")
        for m in {m for m in mats if m}:                           # leave the materials as they were before exporting
            for nm in ("LM_target",):
                n = m.node_tree.nodes.get(nm)
                if n: m.node_tree.nodes.remove(n)
            for n in [n for n in m.node_tree.nodes if n.type == "UVMAP" and n.uv_map == "Lightmap"]: m.node_tree.nodes.remove(n)
        bpy.ops.object.select_all(action="DESELECT"); lm.select_set(True)
        glb = os.path.join(D, f"room_{rid}_lm.glb")
        bpy.ops.export_scene.gltf(filepath=glb, use_selection=True, export_format="GLB", export_yup=True, export_texcoords=True,
                                  export_draco_mesh_compression_enable=True, export_image_format="WEBP", export_image_quality=82)
        json.dump({"room": rid, "glb": os.path.basename(glb), "lightmap": os.path.basename(img.filepath_raw), "uv": 1, "intensity": 1.0, "size": SIZE, "samples": SAMPLES},
                  open(os.path.join(D, f"room_{rid}_lm.json"), "w"), indent=1)
        bpy.data.objects.remove(lm, do_unlink=True); bpy.data.meshes.remove(me); bpy.data.images.remove(img)
        mark("lightmaps", rid, {"objects": len(src), "size": SIZE}); ok += 1; log("baked", rid, len(src), "objects")
    except Exception as e:
        bad += 1; log("FAILED", rid, repr(e))
        try: bpy.ops.object.mode_set(mode="OBJECT")
        except Exception: pass
log("LIGHTMAPS done", ok, "failed", bad)
sys.exit(1 if bad else 0)

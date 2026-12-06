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
import bpy, bmesh, colorsys, json, math, os, re, sys
import numpy as np
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gpu_common import ARGS, out_dir, done, mark, log, setup_gpu
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import room_split as RS

SIZE = int(ARGS[ARGS.index("--size") + 1]) if "--size" in ARGS else 2048
ASIZE = int(ARGS[ARGS.index("--albedo") + 1]) if "--albedo" in ARGS else 2048   # colour atlas
SAMPLES = int(ARGS[ARGS.index("--samples") + 1]) if "--samples" in ARGS else 256
MAN = json.load(open(os.path.join(os.path.dirname(bpy.data.filepath), "world_manifest.json"), encoding="utf-8"))
ROOMS = [r for r in MAN["rooms"] if not r.get("open_air") and r["id"] != "00"]
wanted = [a for i, a in enumerate(ARGS) if a.isdigit() and len(a) == 2 and (i == 0 or not ARGS[i - 1].startswith("--"))]   # "--samples 64" is not room 64
if wanted: ROOMS = [r for r in ROOMS if r["id"] in wanted]
sc = bpy.context.scene; setup_gpu(sc, SAMPLES)
D = out_dir("lightmaps")
for n in RS.SPLIT:                                             # each room bakes its own cut instead (coincident copies would shadow each other)
    if n in bpy.data.objects: bpy.data.objects[n].hide_render = True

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
        mc = RS.CORR.match(o.name)
        if mc:                                                    # corridor shell lies between footprints: the far-end room owns it
            if RS.corridor_owner(MAN, *mc.group(1, 2)) == r["id"]: out.append(o)
            continue
        bb = [o.matrix_world @ Vector(b) for b in o.bound_box]; c = sum(bb, Vector()) / 8
        if max(o.dimensions) > 45: continue                       # palace-wide pieces belong to no single room
        if re.search(r"jacaranda|tree|shrub|_LOD\d", o.name, re.I) or len(o.data.polygons) > 50000: continue   # library foliage: instanced by the engine
        if o.name.startswith(r["id"] + "_") or inside(r, c) and min(b.z for b in bb) < r.get("ceiling", 6.0) + 0.5: out.append(o)   # named pieces belong to their room wherever their bbox centre falls (09_Letter_Lectern); roof and parapet above do not
    return out

def room_ribs(r):
    """the dome's gold ribs are CURVE objects above the ceiling line: the room under the dome owns them (02, 13)"""
    return [o for o in sc.objects if o.type == "CURVE" and o.name.startswith("Dome_Rib") and not o.hide_render
            and inside(r, sum((o.matrix_world @ Vector(b) for b in o.bound_box), Vector()) / 8)]

def area(o):
    s = o.matrix_world.to_scale(); return sum(p.area for p in o.data.polygons) * abs(s.x * s.y * s.z) ** (2 / 3)

def box_uv(me):
    """the shaders' BOX projection on Object coordinates as a UVMap: these meshes have no UVs, so every texture sampled one
    texel (flat floors and marble). The Mapping node still exports as KHR_texture_transform, which supplies the tiling."""
    uv = me.uv_layers.new(name="UVMap")
    for f in me.polygons:
        n = f.normal; a, b = ((1, 2), (0, 2), (0, 1))[max(range(3), key=lambda i: abs(n[i]))]
        for li in f.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co; uv.data[li].uv = (c[a], c[b])

_avg = {}
def img_avg(im):
    """mean linear colour of an image (8x8 copy)"""
    if im.name not in _avg:
        try:
            t = im.copy(); t.scale(8, 8); px = np.empty(256, np.float32); t.pixels.foreach_get(px); bpy.data.images.remove(t)
            c = px.reshape(64, 4)[:, :3].mean(0)
            if not im.is_float and im.colorspace_settings.name == "sRGB": c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
            _avg[im.name] = [float(x) for x in c]
        except Exception: _avg[im.name] = [0.8, 0.8, 0.8]          # missing file: neutral, logged below
    return _avg[im.name]

def rep(sock, d=0):
    """one representative linear colour for what feeds a socket: ramps, mixes, HSV and gamma do not exist in glTF"""
    if not sock.is_linked or d > 10:
        v = sock.default_value; return [float(v)] * 3 if isinstance(v, float) else [float(x) for x in v[:3]]
    n = sock.links[0].from_node; r = lambda s: rep(s, d + 1)
    if n.type == "TEX_IMAGE": return img_avg(n.image) if n.image else [0.8] * 3
    if n.type == "VALTORGB":                                       # noise drives these ramps around 0.5
        cs = [n.color_ramp.evaluate(0.3 + 0.05 * i) for i in range(9)]; return [sum(c[k] for c in cs) / 9 for k in range(3)]
    if n.type == "MIX":
        f = r(n.inputs[0])[0]; a, b = r(n.inputs[6]), r(n.inputs[7])
        return [x * (1 - f + f * y) for x, y in zip(a, b)] if n.blend_type == "MULTIPLY" else [x + (y - x) * f for x, y in zip(a, b)]
    if n.type == "HUE_SAT":
        c = r(n.inputs["Color"]); h, s, v = colorsys.rgb_to_hsv(*c); f = n.inputs["Fac"].default_value
        o = colorsys.hsv_to_rgb((h + n.inputs["Hue"].default_value - 0.5) % 1, min(1.0, s * n.inputs["Saturation"].default_value), v * n.inputs["Value"].default_value)
        return [x + (y - x) * f for x, y in zip(c, o)]
    if n.type == "GAMMA": g = n.inputs["Gamma"].default_value; return [max(x, 0.0) ** g for x in r(n.inputs["Color"])]
    return [0.5] * 3                                               # noise, wave, math: their mean

def upstream_img(sock, d=0):
    if not sock.is_linked or d > 10: return None
    n = sock.links[0].from_node
    if n.type == "TEX_IMAGE": return n
    return next((i for s in n.inputs if s.is_linked for i in [upstream_img(s, d + 1)] if i), None)

def flatten(mats):
    """glTF carries only image x constant: any other Base Color chain becomes a constant (procedural) or its image x a tint
    (filtered image); ramp-made roughness/metallic become constants. Returns the undo list for unflatten()."""
    undo = []
    for m in mats:
        p = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if m and m.use_nodes else None
        if not p: continue
        nt = m.node_tree
        for name in ("Base Color", "Roughness", "Metallic"):
            s = p.inputs[name]
            if not s.is_linked: continue
            n = s.links[0].from_node; img = upstream_img(s)
            if n.type in ("TEX_IMAGE", "SEPARATE_COLOR"): continue            # the exporter writes these itself
            if (n.type == "MIX" and n.blend_type == "MULTIPLY" and not n.inputs[0].is_linked and not n.inputs[7].is_linked
                    and n.inputs[6].is_linked and n.inputs[6].links[0].from_node.type == "TEX_IMAGE"): continue   # exported as texture x factor
            if name != "Base Color" and img: continue                         # image-driven roughness: left to the exporter
            c = rep(s); undo.append((m, s, s.links[0].from_socket, tuple(s.default_value) if name == "Base Color" else s.default_value))
            nt.links.remove(s.links[0])
            if name != "Base Color": s.default_value = min(1.0, 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2])
            elif not img: s.default_value = (*c, 1.0)
            else:
                ia = img_avg(img.image); mx = nt.nodes.new("ShaderNodeMix"); mx.name = "GLTF_flat"; mx.data_type = "RGBA"; mx.blend_type = "MULTIPLY"
                mx.inputs[0].default_value = 1.0; mx.inputs[7].default_value = (*[min(1.0, x / max(y, 1e-4)) for x, y in zip(c, ia)], 1.0)
                nt.links.new(img.outputs["Color"], mx.inputs[6]); nt.links.new(mx.outputs[2], s)
            log("flatten", m.name, name, [round(x, 3) for x in c], "x image" if img and name == "Base Color" else "")
    return undo

def unflatten(undo):
    for m, s, src, v in undo:
        for l in list(s.links): m.node_tree.links.remove(l)
        s.default_value = v; m.node_tree.links.new(src, s)
    for m in {u[0] for u in undo}:
        for n in [n for n in m.node_tree.nodes if n.name.startswith("GLTF_flat")]: m.node_tree.nodes.remove(n)

ok = bad = 0
for r in ROOMS:
    rid = r["id"]
    if done("lightmaps", rid): log("skip (already baked)", rid); continue
    cuts = []; ribs = []; temps = []; dense = []                  # temporary objects and hidden originals: cleaned up in finally, also when the room fails
    try:
        allm = room_meshes(r)                                      # before the cuts are linked, or room_meshes would pick them up a second time
        cuts = [t for n in RS.SPLIT if n in bpy.data.objects for t in RS.split_by_owner(bpy.data.objects[n], MAN, rid).values()]
        dg = bpy.context.evaluated_depsgraph_get(); ribs = room_ribs(r)
        for o in ribs:                                             # dome ribs are curves: a mesh copy joins the atlas, the curve sits out this room's bake
            m = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); m.transform(o.matrix_world)
            t = bpy.data.objects.new(o.name + "_mesh", m); sc.collection.objects.link(t); cuts.append(t); o.hide_render = True
        allm += cuts                                               # door arches and window frames of this room: big faces join the atlas, the rest go out as small pieces
        dg = bpy.context.evaluated_depsgraph_get(); dense = [o for o in allm if area(o) >= 2.0 and len(o.data.polygons) > 5000]
        for o in dense:                                            # dense dressing (books, piano): only its big faces (star dome, drapes) join the atlas; thousands of tiny ones would shatter it
            for big in (True, False):
                m = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
                if not m.uv_layers: box_uv(m)                      # object coordinates, before the move to world space
                m.transform(o.matrix_world)
                b = bmesh.new(); b.from_mesh(m); bmesh.ops.delete(b, geom=[f for f in b.faces if (f.calc_area() >= 0.05) != big], context="FACES"); b.to_mesh(m); b.free()
                t = bpy.data.objects.new(o.name + ("_big" if big else "_rest"), m); sc.collection.objects.link(t); temps.append(t)
                if m.polygons: allm.append(t)
            allm.remove(o); o.hide_render = True                   # the two halves stand in for it until this room is done
        bpy.context.view_layer.update()
        src = [o for o in allm if area(o) >= 2.0 and not o.name.endswith("_rest")]   # floors, walls, dome, columns: ~99% of the area in a few objects
        small = [o for o in allm if o not in src]                  # small props: thousands of tiny islands would only speckle the atlas; exported as-is, lit at runtime
        if not src: log("no meshes", rid); continue
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new(f"LM_{rid}"); bm = bmesh.new(); mats = []
        for o in src:                                              # evaluated, world-space copy of every mesh, materials remapped
            e = o.evaluated_get(dg); tmp = e.to_mesh()
            if not tmp.uv_layers: box_uv(tmp)                      # object coordinates, as the shaders projected them
            tmp.transform(o.matrix_world)
            base = len(mats); mats += [s.material for s in o.material_slots] or [None]
            for p in tmp.polygons: p.material_index += base
            if tmp.uv_layers:                                      # bmesh merges UV sets by name: give every object's texture UVs one name, or they export as zeros
                keep = next((u for u in tmp.uv_layers if u.active_render), tmp.uv_layers[0]).name
                for u in [u for u in tmp.uv_layers if u.name != keep]: tmp.uv_layers.remove(u)
                tmp.uv_layers[0].name = "UVMap"
            bm.from_mesh(tmp); e.to_mesh_clear()
        bm.to_mesh(me); bm.free()
        for m in mats: me.materials.append(m)
        lm = bpy.data.objects.new(f"LM_{rid}", me); sc.collection.objects.link(lm)
        if not me.uv_layers: me.uv_layers.new(name="UVMap")        # the atlas must be the second UV set (TEXCOORD_1) even when no piece has texture UVs
        uv = me.uv_layers.new(name="Lightmap")
        bpy.ops.object.select_all(action="DESELECT"); bpy.context.view_layer.objects.active = lm; lm.select_set(True)
        me.uv_layers.active = uv
        bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.003, area_weight=0.0, correct_aspect=True, scale_to_bounds=True)
        bpy.ops.object.mode_set(mode="OBJECT")
        img = bpy.data.images.new(f"room_{rid}_lightmap", SIZE, SIZE, float_buffer=True)
        for m in {m for m in mats if m}:                           # every material bakes into the one atlas through an active image node
            m.use_nodes = True; n = m.node_tree.nodes.new("ShaderNodeTexImage"); n.image = img; n.name = "LM_target"; m.node_tree.nodes.active = n
            uvn = m.node_tree.nodes.new("ShaderNodeUVMap"); uvn.uv_map = "Lightmap"; m.node_tree.links.new(uvn.outputs["UV"], n.inputs["Vector"])
        for o in src: o.hide_render = True                         # the joined copy stands in for them; everything else still casts light and shadow
        bk = sc.render.bake; bk.use_pass_direct = bk.use_pass_indirect = True; bk.use_pass_color = False; bk.margin = 4; bk.use_clear = False
        img.pixels.foreach_set(np.full(SIZE * SIZE * 4, -1.0, np.float32))   # -1 marks texels no surface covers (mask for lightmap_post.py)
        npy = os.path.join(D, f"room_{rid}_lightmap.npy")
        reuse = "--reuse" in ARGS and os.path.exists(npy)          # re-export only: smart_project is deterministic, so the saved atlas still fits
        if not reuse: bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, uv_layer="Lightmap", margin=4)
        for o in src: o.hide_render = False
        px = np.empty(SIZE * SIZE * 4, np.float32); img.pixels.foreach_get(px)
        if not reuse: np.save(npy, px.reshape(SIZE, SIZE, 4))   # raw linear light; lightmap_post.py denoises and encodes it
        # surface colour and glow, baked the same way: node-made colours (plaster, parquet, velvet, stars) do not survive glTF
        ms = {m for m in mats if m}; undo = []
        for m in ms:
            for n in m.node_tree.nodes:
                if n.type == "BSDF_PRINCIPLED":                    # metal has no diffuse colour: bake it as if it were paint
                    i = n.inputs["Metallic"]; undo.append((m, i, i.default_value, [l.from_socket for l in i.links]))
                    for l in list(i.links): m.node_tree.links.remove(l)
                    i.default_value = 0.0
        for o in src: o.hide_render = True
        sc.cycles.samples = 4
        for kind, flt in (("albedo", {"COLOR"}), ("emit", None)):
            im = bpy.data.images.new(f"room_{rid}_{kind}", ASIZE, ASIZE)
            for m in ms: m.node_tree.nodes["LM_target"].image = im
            if flt: bpy.ops.object.bake(type="DIFFUSE", pass_filter=flt, uv_layer="Lightmap", margin=8)
            else: bpy.ops.object.bake(type="EMIT", uv_layer="Lightmap", margin=8)
            im.filepath_raw = os.path.join(D, f"room_{rid}_{kind}.png"); im.file_format = "PNG"; im.save(); bpy.data.images.remove(im)
        sc.cycles.samples = SAMPLES
        for o in src: o.hide_render = False
        for m, i, v, froms in undo:
            i.default_value = v
            for f in froms: m.node_tree.links.new(f, i)
        for m in {m for m in mats if m}:                           # leave the materials as they were before exporting
            for nm in ("LM_target",):
                n = m.node_tree.nodes.get(nm)
                if n: m.node_tree.nodes.remove(n)
            for n in [n for n in m.node_tree.nodes if n.type == "UVMAP" and n.uv_map == "Lightmap"]: m.node_tree.nodes.remove(n)
        bpy.ops.object.select_all(action="DESELECT"); lm.select_set(True)
        vl = bpy.context.view_layer.objects
        exp = [lm] + [o for o in small if o.name in vl]           # hidden-collection helpers cannot be selected or exported
        for o in exp[1:]: o.select_set(True)
        uvs = {o.data for o in exp[1:] if o.type == "MESH" and not o.data.uv_layers}
        for me_ in uvs: box_uv(me_)
        undo = flatten({s.material for o in exp for s in o.material_slots if s.material})
        glb = os.path.join(D, f"room_{rid}_lm.glb")
        try:
            bpy.ops.export_scene.gltf(filepath=glb, use_selection=True, export_format="GLB", export_yup=True, export_texcoords=True,
                                      export_draco_mesh_compression_enable=True, export_image_format="WEBP", export_image_quality=82)
        finally:                                                   # the next room bakes the real shaders
            unflatten(undo)
            for me_ in uvs: me_.uv_layers.remove(me_.uv_layers["UVMap"])
        json.dump({"room": rid, "glb": os.path.basename(glb), "lightmap": f"room_{rid}_lightmap.webp", "uv": 1, "intensity": 1.0, "size": SIZE, "samples": SAMPLES},
                  open(os.path.join(D, f"room_{rid}_lm.json"), "w"), indent=1)
        bpy.data.objects.remove(lm, do_unlink=True); bpy.data.meshes.remove(me); bpy.data.images.remove(img)
        mark("lightmaps", rid, {"objects": len(src), "small": len(small), "size": SIZE}); ok += 1; log("baked", rid, len(src), "objects", len(small), "small")
    except Exception as e:
        bad += 1; log("FAILED", rid, repr(e))
        try: bpy.ops.object.mode_set(mode="OBJECT")
        except Exception: pass
    finally:                                                       # a failed room must not leave its cuts visible or its originals hidden for the next bake
        for o in dense + ribs: o.hide_render = False
        for t in temps + cuts: m = t.data; bpy.data.objects.remove(t, do_unlink=True); bpy.data.meshes.remove(m)
log("LIGHTMAPS done", ok, "failed", bad)
sys.exit(1 if bad else 0)

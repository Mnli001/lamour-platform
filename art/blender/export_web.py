"""
Web export of the saved master, separate from building and rendering. The .blend on disk is never written.

  blender -b out/LAMOUR_GRAND_MUSEUM.blend --python export_web.py -- [room ids...]   (default: every room + shell + props)

Writes art/blender/out/web/:
  room_<id>_lod0.glb, room_<id>_lod1.glb   one per room (walls, floor, fit-out, architecture inside the footprint)
  room_00_lod0/1.glb                        exterior shell: facades, corridors, roofs, domes, gardens near the palace
  props_shared.glb                          every CC0 library model once (node name = asset id)
  web_manifest.json                         per-room prop instances (asset, position_three, yaw, scale), file sizes,
                                            triangle counts, materials, textures, export times
Web materials: the master's procedural shaders do not exist in glTF, so each exported material becomes a plain
PBR material: its diffuse/normal images on a box-projected UV map, or a representative constant colour.
Geometry is Draco-compressed; LOD1 decimates foliage meshes above 750 faces to 35%. Corridor shells and the per-room cuts of
Door_Surrounds / Window_Surrounds_Glazing go to the room that owns them (room_split.py, shared with the lightmap bake).
"""
import bpy, bmesh, json, math, os, re, sys, time
from mathutils import Vector

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
BLEND_DIR = os.path.dirname(bpy.data.filepath)
WEB = os.path.join(BLEND_DIR, "web"); os.makedirs(WEB, exist_ok=True)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import room_split as RS
MAN = json.load(open(os.path.join(BLEND_DIR, "world_manifest.json"), encoding="utf-8"))
VERSION = MAN.get("version", "1.1")
ROOMS = {r["id"]: r for r in MAN["rooms"]}
SKIP_COLS = {"00_BLUEPRINT_REFERENCES", "11_CAMERAS", "09_INTERACTION_ANCHORS", "07_LIGHTING", "ASSET_LIBRARY", "13_CITY_ULAANBAATAR"}

def three(v): return [round(v[0], 3), round(v[2], 3), round(-v[1], 3)]

def in_room(p, r, margin=0.7):
    cx, cy = r["centre"][0], r["centre"][1]
    if r["shape"] == "rect":
        return abs(p.x - cx) <= r["size"][0] / 2 + margin and abs(p.y - cy) <= r["size"][1] / 2 + margin
    return math.hypot(p.x - cx, p.y - cy) <= r["size"]["diameter"] / 2 + margin

def collections_of(o): return {c.name for c in o.users_collection}

def lib_name(o):
    return o.instance_collection.name[4:] if o.type == "EMPTY" and o.instance_type == "COLLECTION" and o.instance_collection and o.instance_collection.name.startswith("LIB_") else None

# ---------------------------------------------------------------- web materials (done once, in memory)
def web_material(m):
    if m is None or m.get("web_ready"): return
    if m.name.startswith("PHOTO_SLOT_"):                   # slots keep their plain image material (unique, named after the slot)
        m["web_ready"] = True; return
    nt = m.node_tree if m.use_nodes else None
    p = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None) if nt else None
    imgs = [n for n in nt.nodes if n.type == "TEX_IMAGE" and n.image] if nt else []
    diff = next((n.image for n in imgs if "diff" in n.image.name.lower()), None) or next((n.image for n in imgs if n.image.colorspace_settings.name != "Non-Color"), None)   # rugs, screen, title cards
    norm = next((n.image for n in imgs if "nor" in n.image.name.lower()), None)
    scale = next((n.inputs["Scale"].default_value[0] for n in nt.nodes if n.type == "MAPPING"), 1.0) if nt else 1.0
    def val(name, default):
        s = p.inputs.get(name) if p else None
        if s is None or s.is_linked: return default
        v = s.default_value                                  # copy now: nodes.clear() below frees the socket this points into
        return float(v) if isinstance(v, float) else tuple(v)
    tint = next((tuple(n.inputs[7].default_value) for n in nt.nodes if n.type == "MIX" and n.blend_type == "MULTIPLY" and not n.inputs[7].is_linked), None) if nt and diff else None   # s6_tint: red sofas, gilt lamps, ivory marble
    base = val("Base Color", None)
    if base is None and nt:                                    # procedural: average the colour ramp
        ramps = [n for n in nt.nodes if n.type == "VALTORGB"]
        if ramps:
            els = ramps[0].color_ramp.elements; base = tuple(sum(e.color[i] for e in els) / len(els) for i in range(3)) + (1.0,)
    base = base or tuple(m.diffuse_color)              # paint/wood/stage-6 materials set their viewport colour to the intended one
    rough = val("Roughness", 0.45); metal = val("Metallic", 0.0); trans = val("Transmission Weight", 0.0)
    emis_c = val("Emission Color", (0, 0, 0, 1)); emis_s = val("Emission Strength", 0.0)
    if p and p.inputs["Emission Strength"].is_linked: emis_s = 1.0
    if p and p.inputs["Emission Color"].is_linked and nt:
        ramps = [n for n in nt.nodes if n.type == "VALTORGB"]
        if ramps: emis_c = tuple(ramps[0].color_ramp.elements[-1].color)
    nt.nodes.clear() if nt else None
    if not nt: m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); q = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(q.outputs["BSDF"], out.inputs["Surface"])
    q.inputs["Base Color"].default_value = base; q.inputs["Roughness"].default_value = min(1.0, max(0.05, rough if isinstance(rough, float) else 0.45))
    q.inputs["Metallic"].default_value = metal if isinstance(metal, float) else 0.0
    if isinstance(trans, float) and trans > 0: q.inputs["Transmission Weight"].default_value = trans
    if isinstance(emis_s, float) and emis_s > 0:
        q.inputs["Emission Color"].default_value = emis_c; q.inputs["Emission Strength"].default_value = min(emis_s, 10.0)
    if diff:
        t = nt.nodes.new("ShaderNodeTexImage"); t.image = diff; col = t.outputs["Color"]
        if tint:                                               # exported as baseColorFactor (image x MULTIPLY constant)
            mx = nt.nodes.new("ShaderNodeMix"); mx.data_type = "RGBA"; mx.blend_type = "MULTIPLY"; mx.inputs[0].default_value = 1.0
            mx.inputs[7].default_value = tint; nt.links.new(col, mx.inputs[6]); col = mx.outputs[2]
        nt.links.new(col, q.inputs["Base Color"])
    if norm:
        t = nt.nodes.new("ShaderNodeTexImage"); t.image = norm; t.image.colorspace_settings.name = "Non-Color"
        nm = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(t.outputs["Color"], nm.inputs["Color"]); nt.links.new(nm.outputs["Normal"], q.inputs["Normal"])
    m["web_ready"] = True; m["uv_scale"] = float(scale) if diff else 1.0

def box_uv(o):
    """box projection into a UV map (what the master's shaders did on object coordinates)"""
    me = o.data
    if me.get("uv_done"): return                          # already has a proper UV map (picture slots)
    scale = max((s.material.get("uv_scale", 1.0) for s in o.material_slots if s.material), default=1.0)
    bm = bmesh.new(); bm.from_mesh(me)
    uv = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        n = f.normal; ax = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            c = l.vert.co; u, v = ((c.y, c.z), (c.x, c.z), (c.x, c.y))[ax]
            l[uv].uv = (u * scale, v * scale)
    bm.to_mesh(me); bm.free(); me["uv_done"] = True

# ---------------------------------------------------------------- choose what goes where
def assign():
    groups = {rid: [] for rid in ROOMS}; groups["00"] = []; props = {rid: [] for rid in ROOMS}; props["00"] = []
    for o in list(bpy.data.objects):                          # split_by_owner adds objects while we walk
        if collections_of(o) & SKIP_COLS or not o.visible_get() and not o.hide_render is False: continue
        if o.type not in ("MESH", "EMPTY", "CURVE", "FONT"): continue
        if o.type == "FONT" or o.name.startswith(("SCALE_Human", "Label_", "KIT_", "02_Light_Shaft")): continue
        if o.name in ("Terrain", "Ground_Far", "Mountains", "Lake"): groups["00"].append(o); continue   # lawn, far ground, mountains, lake: 4 objects, ~2.4k tris
        if o.name in RS.SPLIT:                                   # palace-wide door/window trim: each room gets its own faces, the rest stays exterior
            for k, t in RS.split_by_owner(o, MAN).items(): groups[k].append(t)
            continue
        p = o.matrix_world.translation
        if o.type == "CURVE" or o.type == "MESH" and o.data.vertices:   # bbox centre: the dome ribs' origin sits on the dome axis inside the rotunda
            bb = [o.matrix_world @ Vector(c) for c in o.bound_box]; p = sum(bb, Vector()) / 8
            if max(v.x for v in bb) - min(v.x for v in bb) > 60 or max(v.y for v in bb) - min(v.y for v in bb) > 60:
                if math.hypot(p.x, p.y) > 120: continue        # far landscape: not part of the palace GLBs
        if math.hypot(p.x, p.y) > 110: continue                # far forest
        mc = RS.CORR.match(o.name) if o.type == "MESH" else None
        if mc: groups[RS.corridor_owner(MAN, *mc.group(1, 2))].append(o); continue   # corridor shell: drawn with the room that owns it, as in the bake (before the >40 m rule)
        if o.type == "MESH" and o.data.vertices and max(o.dimensions.x, o.dimensions.y) > 40:
            groups["00"].append(o); continue                   # palace-wide pieces (the base course) belong to the shell, not to whichever room holds their centre
        rid = o.name[:2] if o.name[:2] in ROOMS and o.name[2:3] == "_" else None
        if rid is None:
            rid = next((k for k, r in ROOMS.items() if not r["open_air"] and in_room(p, r) and p.z < r["ceiling"] + 0.5), None)
        rid = rid or "00"
        if rid == "00" and not (abs(p.x) <= 80 and -60 <= p.y <= 80): continue   # exterior GLB: the grounds only (160 x 140 m)
        name = lib_name(o)
        if name:
            props[rid].append({"asset": name, "node": o.name, "position_three": three(o.location), "yaw": round(o.rotation_euler.z, 4),
                               "scale": round(o.scale.x, 4), "offset_three": three(o.instance_collection.instance_offset), "version": VERSION})
        elif o.type != "EMPTY":
            groups[rid].append(o)
    return groups, props

def tris(objs):
    dg = bpy.context.evaluated_depsgraph_get(); n = 0
    for o in objs:
        if o.type == "MESH":
            e = o.evaluated_get(dg); me = e.to_mesh(); me.calc_loop_triangles(); n += len(me.loop_triangles); e.to_mesh_clear()
    return n

MAX_TEX = MAN["web_build"]["budget_mobile"]["max_texture"] // 2      # 1024: shared marble sets were 2K in every room file
def shrink_images():
    """every image at most MAX_TEX on its long side (in memory only; the .blend is never saved)"""
    for im in bpy.data.images:
        if im.source == "FILE" and im.size[0] and max(im.size) > MAX_TEX:
            k = MAX_TEX / max(im.size); im.scale(max(1, int(im.size[0] * k)), max(1, int(im.size[1] * k)))

def dense_decimate(objs, tri_cap=8000, ratio=0.3):
    """LOD0 too: small objects with far more triangles than they can show (bouquets, library trees) are decimated"""
    added = []
    for o in objs:
        if o.type != "MESH" or len(o.data.polygons) < tri_cap: continue
        diag = max(o.dimensions) if o.dimensions else 0
        r = 0.03 if len(o.data.polygons) > 500000 else ratio if diag < 3.0 or len(o.data.polygons) > 60000 else None
        if r: d = o.modifiers.new("lod0", "DECIMATE"); d.ratio = r; added.append((o, d))
    return added

def export(objs, path):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        try: o.select_set(True)
        except Exception: pass
    t = time.time()
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_apply=True, export_yup=True,
                              export_extras=True, export_lights=False, export_cameras=False, export_gpu_instances=True,
                              export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
                              export_image_format="WEBP", export_image_quality=82)
    sys.path.insert(0, os.path.dirname(BLEND_DIR)); import glb_fix; glb_fix.fix(path)   # drop textures whose image failed to write
    return round(time.time() - t, 1)

shrink_images()
report = {"version": VERSION, "generated": time.strftime("%Y-%m-%d %H:%M"), "rooms": {}, "props_shared": None}
_prev = os.path.join(WEB, "web_manifest.json")
if ARGS and os.path.exists(_prev):                             # a partial run updates the existing report instead of replacing it
    _old = json.load(open(_prev)); report["rooms"] = _old.get("rooms", {}); report["props_shared"] = _old.get("props_shared")
groups, props = assign()
wanted = [a for a in ARGS if a in groups] if ARGS else list(groups)       # "-- props" alone re-exports only the shared props
for rid in wanted:
    objs = [o for o in groups[rid] if o.type in ("MESH", "CURVE")]
    if not objs: continue
    for o in objs:                                             # authored UVs (paintings, rugs, cinema screen): an image read through UVs, not box-projected
        me = o.data if o.type == "MESH" else None
        if me is not None and me.uv_layers and not me.get("uv_done") and any(sl.material and sl.material.use_nodes and not sl.material.get("web_ready")
                and any(n.type == "TEX_IMAGE" for n in sl.material.node_tree.nodes) and not any(n.type == "MAPPING" for n in sl.material.node_tree.nodes) for sl in o.material_slots):
            me["uv_done"] = True
    for o in objs:
        for s in o.material_slots: web_material(s.material)
    for o in objs:
        if o.type == "MESH": box_uv(o)
    entry = {"objects": len(objs), "unique_meshes": len({o.data.name for o in objs}), "materials": len({s.material.name for o in objs for s in o.material_slots if s.material}),
             "props": props[rid]}
    lod0_mods = dense_decimate(objs)
    entry["lod0_triangles"] = tris(objs)
    f0 = os.path.join(WEB, f"room_{rid}_lod0.glb"); entry["lod0_seconds"] = export(objs, f0); entry["lod0_bytes"] = os.path.getsize(f0)
    added = []
    for o in objs:                                             # LOD1: decimate dense meshes (temporary modifiers)
        if o.type == "MESH" and len(o.data.polygons) > 750 and re.search(r"Flowers|Tree|Cypress|Bouquet|Roses|Gardens", o.name):   # foliage only: collapse-decimating arches and capitals made them crude
            d = o.modifiers.new("lod1", "DECIMATE"); d.ratio = 0.35; added.append((o, d))
    entry["lod1_triangles"] = tris(objs)
    f1 = os.path.join(WEB, f"room_{rid}_lod1.glb"); entry["lod1_seconds"] = export(objs, f1); entry["lod1_bytes"] = os.path.getsize(f1)
    for o, d in added + lod0_mods: o.modifiers.remove(d)
    entry["budget_ok"] = entry["lod0_triangles"] <= MAN["web_build"]["budget_mobile"]["lod0_max_triangles"]
    report["rooms"][rid] = entry
    print("WEB_ROOM", rid, json.dumps({k: v for k, v in entry.items() if k != "props"}), flush=True)
    json.dump(report, open(os.path.join(WEB, "web_manifest.json"), "w"), indent=1)

if not ARGS or "props" in ARGS:                                # every library asset once
    lib = bpy.data.collections.get("ASSET_LIBRARY")
    if lib:
        bpy.context.view_layer.layer_collection.children["ASSET_LIBRARY"].exclude = False
        objs = [o for c in lib.children for o in c.all_objects if o.type == "MESH"]
        for c in lib.children:
            for o in c.all_objects:
                if o.parent is None: o["asset_id"] = c.name[4:]
        pm = dense_decimate(objs, 60000, 0.25)
        for m in {sl.material for o in objs for sl in o.material_slots if sl.material and sl.material.use_nodes}:   # opacity masks failed to write and left a dangling texture in the GLB
            for n in [n for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image and "opacity" in n.image.name.lower()]: m.node_tree.nodes.remove(n)
        f = os.path.join(WEB, "props_shared.glb"); secs = export([o for c in lib.children for o in c.all_objects], f)
        report["props_shared"] = {"file": "props_shared.glb", "assets": [c.name[4:] for c in lib.children], "triangles": tris(objs), "bytes": os.path.getsize(f), "seconds": secs}
        for o, d in pm: o.modifiers.remove(d)
        print("WEB_PROPS", json.dumps({k: v for k, v in report["props_shared"].items() if k != "assets"}), flush=True)
json.dump(report, open(os.path.join(WEB, "web_manifest.json"), "w"), indent=1)
print("WEB_EXPORT_OK", len(report["rooms"]), "rooms", flush=True)

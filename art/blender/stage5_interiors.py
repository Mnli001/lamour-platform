"""
Interior architecture pass for every enclosed room and corridor, applied on top of the built master:
  blender -b out/LAMOUR_GRAND_MUSEUM.blend --python stage5_interiors.py            (saves the master in place)
  ... --python stage5_interiors.py --python render_qa.py -- CAM_G1 --no-save       (try it, render, do not save)
Idempotent: removes its own S5_* objects first and sets every value absolutely.

Why: the survey renders read as sandstone-block boxes. The one shared "marble" was a limestone-slab texture
on walls, columns and facade alike; rooms had no skirting, dado or cornice; windows were white slabs.
What it does:
  materials  veined polished marble (ambientCG, CC0) for stone; walls become painted plaster above a marble
             dado, one colour per room; checker floors from real marble tiles (make_textures.py)
  mouldings  skirting, dado rail and a stepped cornice, generated from each wall's own inner faces, so they
             follow curved rooms and stop at every door and window opening
  windows    evening glass (deep blue, faint glow) instead of white emissive slabs
  light      one soft shadowless ceiling fill per room as the base level; accent lights stay as built
"""
import bpy, bmesh, glob, math, os, sys
from mathutils import Vector

P = "S5_"
if "HERE" not in globals():
    HERE = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.path.dirname(os.path.dirname(bpy.data.filepath))
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
for o in [o for o in bpy.data.objects if o.name.startswith(P)]: bpy.data.objects.remove(o, do_unlink=True)

# ---------------------------------------------------------------- materials
def tex(tid, kind):
    hits = glob.glob(os.path.join(HERE, "assets", "*", "textures", tid, f"{tid}_{kind}_2k.*"))
    return hits[0] if hits else None

def fresh(name):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); p = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(p.outputs["BSDF"], out.inputs["Surface"])
    return m, nt, p

def pbr(name, tid, scale, rough=(0.12, 0.3), tint=None, coat=0.3, normal=0.6):
    """box-projected texture set on object coordinates; scale = repeats per metre"""
    if not (tex(tid, "diff") or (tint and tex(tid, "nor_gl"))): print("S5_TEXTURE_MISSING", tid, flush=True); return bpy.data.materials.get(name)
    m, nt, p = fresh(name)
    tc = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (scale,) * 3; nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    def image(kind, noncolor):
        n = nt.nodes.new("ShaderNodeTexImage"); n.image = bpy.data.images.load(tex(tid, kind), check_existing=True)
        n.projection = "BOX"; n.projection_blend = 0.2
        if noncolor: n.image.colorspace_settings.name = "Non-Color"
        nt.links.new(mp.outputs["Vector"], n.inputs["Vector"]); return n.outputs["Color"]
    col = image("diff", False) if tex(tid, "diff") else None     # a set without a colour map: the tint is the colour
    if col is None: p.inputs["Base Color"].default_value = (*tint, 1)
    elif tint:
        mx = nt.nodes.new("ShaderNodeMix"); mx.data_type = "RGBA"; mx.blend_type = "MULTIPLY"; mx.inputs[0].default_value = 1.0
        nt.links.new(col, mx.inputs[6]); mx.inputs[7].default_value = (*tint, 1); col = mx.outputs[2]
    if col is not None: nt.links.new(col, p.inputs["Base Color"])
    if tex(tid, "rough"):
        mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = rough
        nt.links.new(image("rough", True), mr.inputs["Value"]); nt.links.new(mr.outputs["Result"], p.inputs["Roughness"])
    else: p.inputs["Roughness"].default_value = sum(rough) / 2
    if tex(tid, "nor_gl"):
        nm = nt.nodes.new("ShaderNodeNormalMap"); nm.inputs["Strength"].default_value = normal
        nt.links.new(image("nor_gl", True), nm.inputs["Color"]); nt.links.new(nm.outputs["Normal"], p.inputs["Normal"])
    p.inputs["Coat Weight"].default_value = coat; p.inputs["Coat Roughness"].default_value = 0.06
    return m

def paint(name, colour, rough=0.55):
    """painted plaster: flat colour with a faint large-scale mottle so big walls are not a computer-flat fill"""
    m, nt, p = fresh(name)
    tc = nt.nodes.new("ShaderNodeTexCoord"); nz = nt.nodes.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value = 0.9; nz.inputs["Detail"].default_value = 4.0
    nt.links.new(tc.outputs["Object"], nz.inputs["Vector"])
    mx = nt.nodes.new("ShaderNodeMix"); mx.data_type = "RGBA"; nt.links.new(nz.outputs["Fac"], mx.inputs[0])
    mx.inputs[6].default_value = (*[c * 0.9 for c in colour], 1); mx.inputs[7].default_value = (*[min(1, c * 1.06) for c in colour], 1)
    nt.links.new(mx.outputs[2], p.inputs["Base Color"]); p.inputs["Roughness"].default_value = rough
    m.diffuse_color = (*colour, 1)                       # exporters and the viewport read this
    return m


def wood(name, dark, light, rough=0.38):
    """straight-grained timber: the parquet texture on beams and wainscot showed as diagonal herringbone stripes"""
    m, nt, p = fresh(name)
    tc = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (14, 14, 0.7)
    nz = nt.nodes.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 3.0; nz.inputs["Detail"].default_value = 6.0; nz.inputs["Distortion"].default_value = 0.6
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"]); nt.links.new(mp.outputs["Vector"], nz.inputs["Vector"])
    mx = nt.nodes.new("ShaderNodeMix"); mx.data_type = "RGBA"; nt.links.new(nz.outputs["Fac"], mx.inputs[0])
    mx.inputs[6].default_value = (*dark, 1); mx.inputs[7].default_value = (*light, 1)
    nt.links.new(mx.outputs[2], p.inputs["Base Color"]); p.inputs["Roughness"].default_value = rough
    p.inputs["Coat Weight"].default_value = 0.35; p.inputs["Coat Roughness"].default_value = 0.12
    m.diffuse_color = (*light, 1); return m
if bpy.data.materials.get("Dark_Walnut"): wood("Dark_Walnut", (0.075, 0.035, 0.018), (0.2, 0.1, 0.05))

pbr("leather_burgundy", "leather_red_02", 1.2, (0.3, 0.55), tint=(0.2, 0.035, 0.045), coat=0.15)   # was a pale pink-grey under light
pbr("Ivory_Marble", "Marble021", 0.30, (0.14, 0.3), tint=(1.0, 0.965, 0.9))        # every column, trim, plinth, facade
pbr("floor_rotunda", "Marble021", 0.22, (0.06, 0.2), tint=(1.0, 0.96, 0.9), coat=0.5)
pbr("floor_checker", "checker_ivory_rose", 1 / 1.6, (0.06, 0.22), coat=0.5)        # 0.8 m squares
pbr("floor_checker_bw", "checker_white_black", 1 / 1.6, (0.06, 0.22), coat=0.5)
pbr("marble_green", "Marble009", 0.5, (0.08, 0.22), coat=0.5)
pbr("marble_dark", "Marble016", 0.5, (0.08, 0.22), coat=0.5)
DADO = {"ivory": pbr(P + "dado_ivory", "Marble021", 0.45, (0.1, 0.25), tint=(1.0, 0.95, 0.87)),
        "rose": pbr(P + "dado_rose", "Marble020", 0.45, (0.1, 0.25)),
        "green": pbr(P + "dado_green", "Marble009", 0.45, (0.1, 0.25)),
        "black": pbr(P + "dado_black", "Marble016", 0.45, (0.1, 0.25))}
TRIM = paint(P + "trim_cream", (0.84, 0.79, 0.69), 0.38)
GOLD = bpy.data.materials["Champagne_Gold"]
STONE = bpy.data.materials["Ivory_Marble"]

wg = bpy.data.materials.get("Window_Glow")
if wg:                                                   # an evening sky in every pane (horizon glow to deep blue), not a lamp
    wg, nt, pw = fresh("Window_Glow")
    tc = nt.nodes.new("ShaderNodeTexCoord"); sp = nt.nodes.new("ShaderNodeSeparateXYZ"); cr = nt.nodes.new("ShaderNodeValToRGB")
    nt.links.new(tc.outputs["Generated"], sp.inputs[0]); nt.links.new(sp.outputs["Z"], cr.inputs["Fac"])
    stops = ((0.0, (0.95, 0.45, 0.25, 1)), (0.3, (0.55, 0.3, 0.42, 1)), (0.62, (0.12, 0.14, 0.38, 1)), (1.0, (0.02, 0.035, 0.13, 1)))
    el = cr.color_ramp.elements; el[0].position, el[0].color = stops[0]; el[1].position, el[1].color = stops[-1]
    for pos, colr in stops[1:-1]: e = el.new(pos); e.color = colr
    nt.links.new(cr.outputs["Color"], pw.inputs["Emission Color"])
    for k, v in (("Base Color", (0.02, 0.03, 0.06, 1)), ("Roughness", 0.05), ("Coat Weight", 1.0), ("Emission Strength", 0.9)):
        pw.inputs[k].default_value = v

# the sky outside is the same evening the windows show (Poly Haven moonrise, CC0), not the midday sky
env = next((n for n in scene.world.node_tree.nodes if n.type == "TEX_ENVIRONMENT"), None) if scene.world and scene.world.use_nodes else None
dusk = glob.glob(os.path.join(HERE, "assets", "polyhaven", "hdris", "qwantani_moonrise_puresky", "*.hdr"))
if env and dusk:
    env.image = bpy.data.images.load(dusk[0], check_existing=True)
    for n in scene.world.node_tree.nodes:
        if n.type == "HUE_SAT": n.inputs["Value"].default_value = 1.0; n.inputs["Saturation"].default_value = 1.05
    sky = min([n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND"], key=lambda n: n.inputs["Strength"].default_value)
    # Eevee does not occlude world light indoors until irradiance volumes are baked, so the sky is shown at full
    # strength to the camera but lights the scene at a fraction: rooms keep their own warm lighting
    wn = scene.world.node_tree
    for n in [n for n in wn.nodes if n.name.startswith(P)]: wn.nodes.remove(n)
    lp = wn.nodes.new("ShaderNodeLightPath"); lp.name = P + "lp"; mr = wn.nodes.new("ShaderNodeMapRange"); mr.name = P + "mr"
    mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = 0.22, 1.0
    wn.links.new(lp.outputs["Is Camera Ray"], mr.inputs["Value"]); wn.links.new(mr.outputs["Result"], sky.inputs["Strength"])
    print("S5_WORLD dusk", flush=True)
# outdoors the dimmed sky left lawns and mountains black: last sunlight low from the west, and a cool sky fill
# from above. Both cast shadows, so roofs keep them out of the rooms. ("Sun" prefix: render_qa keeps their shadows.)
sun = bpy.data.objects.get("Sun")
if sun: sun.data.energy, sun.data.color = 2.4, (1.0, 0.62, 0.4)
sf = bpy.data.objects.get("Sun_SkyFill") or bpy.data.objects.new("Sun_SkyFill", bpy.data.lights.new("Sun_SkyFill", "SUN"))
if sf.name not in bpy.data.collections["07_LIGHTING"].objects: bpy.data.collections["07_LIGHTING"].objects.link(sf)
sf.data.energy, sf.data.color, sf.data.angle, sf.rotation_euler = 0.7, (0.55, 0.65, 1.0), math.radians(40), (math.radians(8), 0, 0)
for o in bpy.data.objects:                               # a cinema is dark: the wall uplights were bleaching the seats
    if o.type == "LIGHT" and o.name.startswith("12_Uplight"): o.data.energy = 22

# ---------------------------------------------------------------- room table: wall colour, dado stone, fill light W/m2
ROOMS = {  # id: (wall paint, dado, fill, light colour)
    "01": ((0.80, 0.74, 0.62), "ivory", 3.5, (1.0, 0.9, 0.78)),
    "02": ((0.82, 0.76, 0.65), "rose", 0, (1.0, 0.9, 0.78)),         # the rotunda keeps its own lighting pass
    "03": ((0.27, 0.105, 0.115), "ivory", 4, (1.0, 0.92, 0.82)),       # dusty rose: paintings sit on colour, as in a picture gallery
    "04": ((0.10, 0.165, 0.125), "ivory", 4, (1.0, 0.92, 0.82)),       # sage green
    "07": ((0.84, 0.78, 0.64), "ivory", 1.8, (1.0, 0.88, 0.72)),
    "08": ((0.14, 0.028, 0.04), "black", 4.5, (1.0, 0.8, 0.6)),         # wine red, candle-warm
    "06": ((0.50, 0.45, 0.38), "ivory", 2.5, (1.0, 0.94, 0.86)),       # neutral greige: a painter's studio
    "13": ((0.035, 0.06, 0.15), "black", 4, (0.75, 0.84, 1.0)),      # midnight blue under the stars
    "09": (None, None, 1.2, (1.0, 0.72, 0.62)),                          # draped rooms: light only
    "12": (None, None, 0.8, (1.0, 0.8, 0.7)),
}
PAINT = {rid: paint(P + f"wall_{rid}", v[0]) for rid, v in ROOMS.items() if v[0]}
PAINT["corridor"] = paint(P + "wall_corridor", (0.80, 0.74, 0.62))
DADO_Z = 1.05

def bands_for(h, cornice=True):
    """(z0, z1, depth, material index) with 0 stone, 1 cream plaster, 2 gold; a classical profile in steps"""
    b = [(0.0, 0.22, 0.04, 0), (0.22, 0.27, 0.022, 0),
         (DADO_Z, DADO_Z + 0.03, 0.02, 0), (DADO_Z + 0.03, DADO_Z + 0.1, 0.05, 0), (DADO_Z + 0.1, DADO_Z + 0.13, 0.025, 0)]
    if cornice:
        k = max(0.85, min(1.6, h / 7))                   # taller rooms carry a deeper cornice
        b += [(h - 0.74 * k, h - 0.70 * k, 0.03, 2), (h - 0.56 * k, h - 0.38 * k, 0.07 * k, 1),
              (h - 0.38 * k, h - 0.34 * k, 0.1 * k, 2), (h - 0.34 * k, h - 0.14 * k, 0.17 * k, 1), (h - 0.14 * k, h, 0.27 * k, 1)]
    return b

def world_bm(ob):
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.transform(ob.matrix_world); bm.normal_update(); return bm

def cut(bm, z, clear_inner=False, clear_outer=False):
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, z), plane_no=(0, 0, 1),
                           clear_inner=clear_inner, clear_outer=clear_outer)

def treat(ob, test, h, paint_mat, dado_mat, cornice=True, tag=""):
    """dado + paint on the wall's inner faces, and a moulding object built from those same faces"""
    me = ob.data; inv = ob.matrix_world.inverted()
    bm = world_bm(ob)
    if not me.get("s5_cut"): cut(bm, DADO_Z)
    bm.normal_update()
    is_inner = lambda f: abs(f.normal.z) < 0.2 and test(f.calc_center_median(), f.normal)
    for f in bm.faces:
        f.material_index = (2 if f.calc_center_median().z < DADO_Z else 1) if is_inner(f) else 0
    src = bm.copy()
    bm.transform(inv); bm.to_mesh(me); bm.free(); me["s5_cut"] = 1
    while len(me.materials) < 3: me.materials.append(None)
    me.materials[0], me.materials[1], me.materials[2] = STONE, paint_mat, dado_mat
    for sl in ob.material_slots: sl.link = "DATA"
    out = bmesh.new()
    for z0, z1, depth, mi in bands_for(h, cornice):
        b = src.copy(); cut(b, z0, clear_inner=True); cut(b, z1, clear_outer=True); b.normal_update()
        for f in b.faces:
            if not is_inner(f): continue
            n = f.normal
            out.faces.new([out.verts.new(l.vert.co + n * depth) for l in f.loops]).material_index = mi
            for l in f.loops:                                # close the top, bottom and the ends at openings
                a, c = l.vert.co, l.link_loop_next.vert.co
                horizontal = abs(a.z - c.z) < 1e-4
                if horizontal or len([g for g in l.edge.link_faces if is_inner(g)]) < 2:
                    out.faces.new([out.verts.new(v) for v in (a, c, c + n * depth, a + n * depth)]).material_index = mi
        b.free()
    src.free()
    bmesh.ops.remove_doubles(out, verts=out.verts, dist=1e-4); bmesh.ops.recalc_face_normals(out, faces=out.faces)
    tm = bpy.data.meshes.new(P + tag + "_Trim"); out.to_mesh(tm); faces = len(out.faces); out.free()
    for m in (STONE, TRIM, GOLD): tm.materials.append(m)
    t = bpy.data.objects.new(P + tag + "_Trim", tm); (ob.users_collection[0] if ob.users_collection else scene.collection).objects.link(t)
    return faces

def fill_light(tag, centre, size, h, watts, colour):
    L = bpy.data.lights.new(P + tag + "_Fill", "AREA"); L.shape = "RECTANGLE"; L.size, L.size_y = size
    L.energy, L.color, L.use_shadow = watts, colour, False
    L.specular_factor = 0.0                               # base light level only: no glossy rectangle on the floor
    o = bpy.data.objects.new(P + tag + "_Fill", L); bpy.data.collections["07_LIGHTING"].objects.link(o)
    o.location = (centre[0], centre[1], h - 0.35)

T = 0.6                                                   # wall thickness used by build_blockout.py
total = 0
for o in list(bpy.data.objects):
    if not o.name.endswith("_Walls") or o.type != "MESH": continue
    rid = o.name[:2]
    if rid not in ROOMS: continue
    colour, dado, wpm, lcol = ROOMS[rid]
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    lo = Vector((min(v.x for v in bb), min(v.y for v in bb))); hi = Vector((max(v.x for v in bb), max(v.y for v in bb)))
    c = (lo + hi) / 2; hx, hy = (hi.x - lo.x) / 2, (hi.y - lo.y) / 2; h = max(v.z for v in bb)
    round_room = len(o.data.polygons) > 300 and abs(hx - hy) < 0.01
    if round_room:
        r_in = hx - T
        test = lambda p, n, c=c, r_in=r_in: abs(math.hypot(p.x - c.x, p.y - c.y) - r_in) < 0.2 and n.x * (c.x - p.x) + n.y * (c.y - p.y) > 0.5 * r_in
    else:
        # solidify without even-offset puts a box's inner faces 0.42 m in, not 0.6: accept the whole 0.3-0.7 range
        test = lambda p, n, c=c, hx=hx, hy=hy: ((0.3 < hx - abs(p.x - c.x) < 0.7 and n.x * (c.x - p.x) > 0.5) or
                                               (0.3 < hy - abs(p.y - c.y) < 0.7 and n.y * (c.y - p.y) > 0.5))
    if colour:
        n = treat(o, test, h, PAINT[rid], DADO[dado], cornice=(rid != "02"), tag=rid); total += n
        print("S5_ROOM", rid, "round" if round_room else "rect", "h", round(h, 1), "trim faces", n, flush=True)
    if wpm:
        fill_light(rid, c, (2 * hx * 0.7, 2 * hy * 0.7), h, wpm * 4 * hx * hy * max(1.0, h / 6), lcol)

for o in list(bpy.data.objects):                          # corridors: the two side walls of each
    if not (o.name.startswith("Corridor_") and "_Wall" in o.name): continue
    fl = bpy.data.objects.get(o.name.split("_Wall")[0] + "_Floor")
    if not fl: continue
    axis = Vector((math.cos(fl.rotation_euler.z), math.sin(fl.rotation_euler.z))); mid = fl.location.copy()
    test = lambda p, n, axis=axis, mid=mid: abs(n.x * axis.x + n.y * axis.y) < 0.5 and n.x * (mid.x - p.x) + n.y * (mid.y - p.y) > 0.5
    total += treat(o, test, 6.0, PAINT["corridor"], DADO["ivory"], cornice=False, tag=o.name.replace("Corridor_", "C").replace("_Wall", ""))
    if o.name.endswith("_Wall"):
        fill_light(o.name[:14], mid, (fl.dimensions.x * 0.8, 2.0), 5.6, 3.5 * fl.dimensions.x * 5, (1.0, 0.9, 0.78))
        bpy.data.objects[P + o.name[:14] + "_Fill"].rotation_euler.z = fl.rotation_euler.z


# ---------------------------------------------------------------- wall panels (boiserie) on clear stretches of wall
# A bay gets a moulded frame only where rays from inside the room reach bare wall at every probe point, so
# panels never cross a door, a window, a painting, a mirror or a drape, whatever a later pass adds.
bpy.context.view_layer.update(); DG = bpy.context.evaluated_depsgraph_get()
def clear_wall(pc, tg, n, pw, z0, z1):
    for dt in (-pw / 2 + 0.05, 0.0, pw / 2 - 0.05):
        for z in (z0 + 0.1, (z0 + z1) / 2, z1 - 0.1):
            o = Vector((pc.x, pc.y, z)) + tg * dt + n * 1.2
            ok, hit, _, _, ob, _ = scene.ray_cast(DG, o, -n, distance=1.7)
            if not ok or abs((hit - o).length - 1.2) > 0.03 or not (ob.name.endswith("_Walls") or ob.name.startswith("Corridor_")): return False
    return True

def bar_frame(bm, pc, tg, n, w, zc, hgt, t, d, mi):
    for cx, cz, sx, sz in ((0, zc + hgt / 2, w, t), (0, zc - hgt / 2, w, t), (-w / 2, zc, t, hgt), (w / 2, zc, t, hgt)):
        c = Vector((pc.x, pc.y, 0)) + tg * cx
        vs = [bm.verts.new(c + tg * (dx * sx / 2) + n * (dy * d) + Vector((0, 0, cz + dz * sz / 2))) for dx in (-1, 1) for dy in (0, 1) for dz in (-1, 1)]
        for f in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (1, 5, 7, 3)):     # no back face: it sits in the wall
            bm.faces.new([vs[i] for i in f]).material_index = mi

def panel_run(bm, A, B, n, z0, z1, bay=2.7):
    L = (B - A).length; tg = (B - A).normalized(); cnt = max(1, round(L / bay)); w = L / cnt; made = 0
    tiers = [(z0, z1)] if z1 - z0 < 5.2 else [(z0, z0 + (z1 - z0) * 0.62 - 0.15), (z0 + (z1 - z0) * 0.62 + 0.15, z1)]
    for i in range(cnt):
        pc = A + tg * (w * (i + 0.5)); pw = w - 0.55
        for a, b in tiers:
            if pw < 0.8 or not clear_wall(pc, tg, n, pw, a, b): continue
            bar_frame(bm, pc, tg, n, pw, (a + b) / 2, b - a, 0.075, 0.028, 0)
            bar_frame(bm, pc, tg, n, pw - 0.28, (a + b) / 2, b - a - 0.28, 0.022, 0.018, 1); made += 1
    return made

def panel_object(tag, runs, col):
    bm = bmesh.new(); made = sum(panel_run(bm, *r) for r in runs)
    if made:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(P + tag + "_Panels"); bm.to_mesh(me); me.materials.append(TRIM); me.materials.append(GOLD)
        col.objects.link(bpy.data.objects.new(P + tag + "_Panels", me))
    bm.free(); return made

PANELS = 0
for rid in ("01", "07", "08"):
    o = next((x for x in bpy.data.objects if x.name.startswith(rid) and x.name.endswith("_Walls")), None)
    if not o: continue
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    x0, x1 = min(v.x for v in bb) + 0.4243, max(v.x for v in bb) - 0.4243; y0, y1 = min(v.y for v in bb) + 0.4243, max(v.y for v in bb) - 0.4243
    h = max(v.z for v in bb); k = max(0.85, min(1.6, h / 7)); z0, z1 = DADO_Z + 0.38, h - 0.74 * k - 0.3
    V = lambda x, y: Vector((x, y, 0))
    runs = [(V(x0, y0), V(x1, y0), V(0, 1), z0, z1), (V(x0, y1), V(x1, y1), V(0, -1), z0, z1),
            (V(x0, y0), V(x0, y1), V(1, 0), z0, z1), (V(x1, y0), V(x1, y1), V(-1, 0), z0, z1)]
    PANELS += panel_object(rid, runs, o.users_collection[0])
for fl in [x for x in bpy.data.objects if x.name.startswith("Corridor_") and x.name.endswith("_Floor")]:
    ax = Vector((math.cos(fl.rotation_euler.z), math.sin(fl.rotation_euler.z), 0)); nr = Vector((-ax.y, ax.x, 0))
    mid = Vector((fl.location.x, fl.location.y, 0)); half = fl.dimensions.x / 2 - 0.9
    runs = [(mid - ax * half + nr * s * 2.5, mid + ax * half + nr * s * 2.5, -nr * s, DADO_Z + 0.38, 4.9) for s in (-1, 1)]
    PANELS += panel_object(fl.name[9:14], runs, fl.users_collection[0])
print("S5_PANELS", PANELS, flush=True)


# ---------------------------------------------------------------- private cinema: seats and screen
cf = bpy.data.objects.get("12_Cinema_Fitout")
if cf:
    leather = bpy.data.materials.get("leather_burgundy")
    for i, m in enumerate(cf.data.materials):           # ivory blocks read as packing foam; cinema seats are dark leather
        if m and m.name == "cushion_ivory" and leather: cf.data.materials[i] = leather
    print("S5_CINEMA_MATS", [m.name if m else None for m in cf.data.materials], flush=True)
    si_ = next((i for i, m in enumerate(cf.data.materials) if m and m.name in ("screen", P + "screen")), None)
    card = os.path.join(HERE, "assets", "generated", "screen_title.jpg")
    if si_ is not None and os.path.exists(card):
        me = cf.data; uv = me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")
        polys = [p for p in me.polygons if p.material_index == si_ and abs(p.normal.z) < 0.3]
        if polys:
            big = max(polys, key=lambda p: p.area); n = big.normal.copy(); tg = Vector((-n.y, n.x, 0)).normalized()
            pts = [(me.vertices[me.loops[li].vertex_index].co, li) for p in polys for li in p.loop_indices]
            us = [co.dot(tg) for co, _ in pts]; zs = [co.z for co, _ in pts]
            for (co, li), u in zip(pts, us):
                uu = (u - min(us)) / (max(us) - min(us)); uv.data[li].uv = (uu, (co.z - min(zs)) / (max(zs) - min(zs)))
            sm, nt, ps = fresh(P + "screen"); img = nt.nodes.new("ShaderNodeTexImage"); img.image = bpy.data.images.load(card, check_existing=True)
            nt.links.new(img.outputs["Color"], ps.inputs["Emission Color"]); nt.links.new(img.outputs["Color"], ps.inputs["Base Color"])
            ps.inputs["Emission Strength"].default_value = 1.6; ps.inputs["Roughness"].default_value = 0.6
            cf.data.materials[si_] = sm
            print("S5_SCREEN faces", len(polys), "aspect", round((max(us) - min(us)) / (max(zs) - min(zs)), 2), flush=True)

st = bpy.data.objects.get("06_Portrait Studio_Floor")      # a painter's studio stands on wood, not on a white marble sheet
if st and bpy.data.materials.get("parquet"): st.data.materials.clear(); st.data.materials.append(bpy.data.materials["parquet"])

for o in bpy.data.objects:                                # sphere lights mirrored as white discs on polished floors
    if o.type == "LIGHT" and o.data.type == "POINT" and not o.name.startswith(P): o.data.specular_factor = 0.35
print("S5_OK trim faces", total, "objects", sum(o.name.startswith(P) for o in bpy.data.objects), flush=True)
assert total > 500, "mouldings were not generated: the inner-face test matched nothing"
if bpy.data.filepath and "--no-save" not in sys.argv and __name__ != "lookdev":
    bpy.ops.wm.save_mainfile(); print("S5_SAVED", flush=True)

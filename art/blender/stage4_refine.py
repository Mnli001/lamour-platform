"""
Stage 4: PREMIUM REFINEMENT. Run by build_blockout.py after stages 1-3.
  - real PBR texture maps (Poly Haven, CC0) in place of the flat procedural colours; floors no longer mirrors
  - twilight HDRI sky, realistic window glass, calmer bloom, a lighting mood per room, light shaft in the rotunda
  - CC0 furniture and decor (chandeliers, sofas, chairs, mirrors, busts, vases, candleholders, lamps, trees)
    placed as collection instances (one copy in memory each, ready for GPU instancing in the web build)
  - rebuilt by hand where no good asset exists: grand piano, fluted Corinthian columns, roses under glass,
    gift boxes with bows, leather recliners, easels and painting kit, brass telescope, moulded picture frames
  - every customer picture surface is its own object named PHOTO_SLOT_<room>_<n>
  - window glazing bars and surrounds, rusticated base course, bevelled mouldings
  - Ulaanbaatar-style city lights in the valley beyond the lake, mountains moved back to frame it
  - QA renders: three angles per main room, close-ups, exterior, and a sheet of every imported asset
"""
import glob, json, time
T0 = time.time()
def tick(label): print(f"S4 {time.time() - T0:7.1f}s {label}", flush=True)

ASSET_DIR = os.path.join(HERE, "assets", "polyhaven")
QA = []   # (file, camera) beauty/QA renders

# =====================================================================================================
# textured PBR materials (box projection on object coordinates: no UVs needed in the master file)
# =====================================================================================================
def tex_file(tid, short):
    hits = glob.glob(os.path.join(ASSET_DIR, "textures", tid, f"{tid}_{short}_2k.*"))
    return hits[0] if hits else None

def sock(node, ident, out=False):
    for s in (node.outputs if out else node.inputs):
        if s.identifier == ident: return s
    return None

def img_node(nt, path, noncolor, vec, blend=0.25):
    n = nt.nodes.new("ShaderNodeTexImage"); n.image = bpy.data.images.load(path, check_existing=True)
    n.projection = "BOX"; n.projection_blend = blend
    if noncolor: n.image.colorspace_settings.name = "Non-Color"
    nt.links.new(vec, n.inputs["Vector"])
    return n

def make_pbr(m, tid, scale=1.0, rough=(0.25, 0.6), tint=None, sat=1.0, val=1.0, normal=1.0, coat=0.0, metal=0.0, sheen=0.0, emission=None):
    diff = tex_file(tid, "diff")
    if not diff:
        print("TEXTURE_MISSING", tid); return m
    nt, p = shader(m)
    mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (scale, scale, scale)
    nt.links.new(coords(nt), mp.inputs["Vector"]); vec = mp.outputs["Vector"]
    col = img_node(nt, diff, False, vec).outputs["Color"]
    if sat != 1.0 or val != 1.0:
        hs = nt.nodes.new("ShaderNodeHueSaturation"); si(hs, "Saturation", sat); si(hs, "Value", val)
        nt.links.new(col, hs.inputs["Color"]); col = hs.outputs["Color"]
    if tint is not None:
        mx = nt.nodes.new("ShaderNodeMix"); mx.data_type = "RGBA"; mx.blend_type = "MULTIPLY"
        f, a, b, o = sock(mx, "Factor_Float"), sock(mx, "A_Color"), sock(mx, "B_Color"), sock(mx, "Result_Color", True)
        if f and a and b and o:
            f.default_value = 1.0; nt.links.new(col, a); b.default_value = (*tint, 1); col = o
    nt.links.new(col, p.inputs["Base Color"])
    rf = tex_file(tid, "rough")
    if rf:
        mr = nt.nodes.new("ShaderNodeMapRange"); si(mr, "To Min", rough[0]); si(mr, "To Max", rough[1])
        nt.links.new(img_node(nt, rf, True, vec).outputs["Color"], mr.inputs["Value"]); nt.links.new(mr.outputs["Result"], p.inputs["Roughness"])
    else:
        si(p, "Roughness", sum(rough) / 2)
    nf = tex_file(tid, "nor_gl")
    if nf:
        nm = nt.nodes.new("ShaderNodeNormalMap"); si(nm, "Strength", normal)
        nt.links.new(img_node(nt, nf, True, vec).outputs["Color"], nm.inputs["Color"]); nt.links.new(nm.outputs["Normal"], p.inputs["Normal"])
    si(p, "Coat Weight", coat); si(p, "Coat Roughness", 0.12); si(p, "Metallic", metal); si(p, "Sheen Weight", sheen)
    if emission:
        si(p, "Emission Color", (*emission[0], 1)); si(p, "Emission Strength", emission[1])
    return m

make_pbr(M["marble"], "marble_01", 0.42, (0.22, 0.45), val=1.04, coat=0.15)                  # walls: soft-honed marble
make_pbr(M["floor_rotunda"], "marble_01", 0.22, (0.14, 0.32), coat=0.25)
make_pbr(M["floor_checker"], "marble_tiles", 0.45, (0.16, 0.38), coat=0.2)
make_pbr(M["floor_checker_bw"], "marble_tiles", 0.55, (0.16, 0.38), coat=0.2, val=0.95)
make_pbr(M["parquet"], "herringbone_parquet", 0.55, (0.28, 0.5), coat=0.25, sat=0.9)
make_pbr(M["parquet_dark"], "rectangular_parquet", 0.55, (0.3, 0.55), tint=(0.62, 0.5, 0.42), coat=0.25)
make_pbr(M["grass"], "leafy_grass", 0.22, (0.75, 1.0), val=0.75, normal=0.8)
make_pbr(M["path"], "patterned_paving", 0.42, (0.5, 0.85), val=0.9)
make_pbr(M["mountain"], "rock_face", 0.012, (0.7, 1.0), tint=(0.22, 0.22, 0.28), normal=1.5)
make_pbr(M["cushion_ivory"], "quatrefoil_jacquard_fabric", 1.6, (0.55, 0.8), tint=(1.0, 0.93, 0.8), sheen=0.6)
make_pbr(M["silk_green"], "quatrefoil_jacquard_fabric", 1.6, (0.45, 0.7), tint=(0.25, 0.55, 0.38), sheen=0.6)
LEATHER = newm("leather_burgundy", make_pbr, "leather_red_02", 1.2, (0.35, 0.6), tint=(0.75, 0.45, 0.45), coat=0.2)
PLASTER = newm("plaster_ivory", make_pbr, "plastered_wall_02", 0.4, (0.6, 0.85), tint=(1.0, 0.95, 0.86), val=1.1)
make_gold(M["gold"], (0.88, 0.73, 0.5), 0.3)                       # champagne gold, satin, less saturated
make_gold(M["brass"], (0.78, 0.58, 0.32), 0.35)
make_velvet(M["velvet"], (0.3, 0.025, 0.05))
PIANO_BLACK = newm("piano_lacquer", make_plain, (0.008, 0.008, 0.01), 0.08, 0.0, 1.0)
GLASS_CLEAR = newm("glass_clear", make_glass, (0.97, 0.98, 1.0), 0.02)
for m in (M["crystal"], GLASS_CLEAR, M["bottle_green"], M["bottle_amber"]):
    for attr in ("use_raytrace_refraction", "use_screen_refraction"):
        if hasattr(m, attr): setattr(m, attr, True)
    if hasattr(m, "thickness_mode"):
        try: m.thickness_mode = "SLAB"
        except Exception: pass

# windows: real glazing with a soft warm interior glow (no more white slabs)
nt_w, p_w = shader(M["glass"])
si(p_w, "Base Color", (0.9, 0.94, 1.0, 1)); si(p_w, "Roughness", 0.04); si(p_w, "Transmission Weight", 0.92); si(p_w, "IOR", 1.5)
si(p_w, "Emission Color", (1.0, 0.72, 0.42, 1)); si(p_w, "Emission Strength", 0.35)
nt_s, p_s = shader(M["skylight"]); si(p_s, "Emission Color", (1.0, 0.95, 0.88, 1)); si(p_s, "Emission Strength", 1.1); si(p_s, "Base Color", (0.95, 0.93, 0.9, 1))

# =====================================================================================================
# CC0 asset library: each model imported once into an excluded collection, placed as collection instances
# =====================================================================================================
LIBROOT = bpy.data.collections.new("ASSET_LIBRARY"); scene.collection.children.link(LIBROOT)
LIB = {}

def lib(aid):
    if aid in LIB: return LIB[aid]
    path = glob.glob(os.path.join(ASSET_DIR, "models", aid, f"{aid}_1k.gltf"))
    if not path:
        print("ASSET_MISSING", aid); LIB[aid] = None; return None
    col = bpy.data.collections.new("LIB_" + aid); LIBROOT.children.link(col)
    lc = bpy.context.view_layer.layer_collection.children["ASSET_LIBRARY"].children[col.name]
    bpy.context.view_layer.active_layer_collection = lc
    before = set(bpy.data.objects)
    try:
        bpy.ops.import_scene.gltf(filepath=path[0])
    except Exception as e:
        print("ASSET_IMPORT_FAILED", aid, e); LIB[aid] = None; return None
    new = [o for o in bpy.data.objects if o not in before]
    for o in new:
        for c in list(o.users_collection):
            if c is not col: c.objects.unlink(o)
        if o.name not in col.objects: col.objects.link(o)
    pts = [o.matrix_world @ Vector(c) for o in new if o.type == "MESH" for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    col.instance_offset = ((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z)
    LIB[aid] = (col, hi - lo)
    return LIB[aid]

def place(aid, x, y, z=0.0, rz=0.0, height=None, width=None, scale=None, col="06_DECORATIONS", name=None):
    entry = lib(aid)
    if not entry: return None
    c, size = entry
    s = scale or (height / max(size.z, 1e-6) if height else width / max(size.x, size.y, 1e-6) if width else 1.0)
    e = bpy.data.objects.new(name or f"{aid}_inst", None); e.instance_type = "COLLECTION"; e.instance_collection = c
    COL[col].objects.link(e); e.location = (x, y, z); e.rotation_euler.z = rz; e.scale = (s, s, s)
    return e

def size_of(aid):
    entry = lib(aid); return entry[1] if entry else Vector((1, 1, 1))

def remove_named(prefixes, contains=()):
    obs = [o for o in bpy.data.objects if any(o.name.startswith(p) for p in prefixes) or any(c in o.name for c in contains)]
    drop_objects(obs)
    return len(obs)

# =====================================================================================================
# architecture: fluted Corinthian columns (all columns share these meshes, so every instance updates)
# =====================================================================================================
def build_column_into(me, h, r):
    k = Kit([M["marble"], M["gold"]])
    s = r / 0.45
    k.lathe([(0, 0), (0.78 * s, 0), (0.78 * s, 0.2 * s), (0.7 * s, 0.24 * s), (0.66 * s, 0.32 * s), (0.6 * s, 0.38 * s),
             (0.58 * s, 0.44 * s), (0.62 * s, 0.5 * s), (0.5 * s, 0.56 * s), (r * 1.02, 0.6 * s)], steps=32)
    cap_h = 1.25 * s; shaft0, shaft1 = 0.6 * s, h - cap_h - 0.12 * s
    flutes, seg, rows = 20, 4, 10
    ring_n = flutes * seg; rings = []
    for j in range(rows + 1):
        t = j / rows; z = shaft0 + (shaft1 - shaft0) * t
        rr = r * (1.0 - 0.13 * max(0.0, t - 0.33) / 0.67)           # entasis: straight lower third, then taper
        ring = []
        for i in range(ring_n):
            a = i / ring_n * TAU; ph = (i % seg) / seg
            dip = 0.06 * r * math.sin(ph * math.pi) if 0.05 < t < 0.97 else 0.0
            ring.append(k.bm.verts.new((math.cos(a) * (rr - dip), math.sin(a) * (rr - dip), z)))
        rings.append(ring)
    for j in range(rows):
        for i in range(ring_n):
            f = k.bm.faces.new((rings[j][i], rings[j][(i + 1) % ring_n], rings[j + 1][(i + 1) % ring_n], rings[j + 1][i])); f.smooth = True
    top_r = r * 0.87
    k.torus(top_r + 0.03 * s, 0.035 * s, (0, 0, shaft1 + 0.02 * s), 0, 32, 6)
    bell0 = shaft1 + 0.06 * s
    k.lathe([(top_r, bell0), (top_r * 0.98, bell0 + 0.3 * s), (top_r * 1.08, bell0 + 0.75 * s), (top_r * 1.32, bell0 + cap_h - 0.1 * s), (0, bell0 + cap_h - 0.1 * s)], steps=32)
    # acanthus: two rows of eight curled leaves, each a bent, tapered surface with a midrib
    for row in range(2):
        n = 8; zb = bell0 + (0.02 if row == 0 else 0.3) * s; lh = (0.5 if row == 0 else 0.55) * s
        for i in range(n):
            a = (i + 0.5 * row) / n * TAU; ca, sa_ = math.cos(a), math.sin(a)
            grid = []
            for v in range(6):
                tv = v / 5; width = 0.2 * s * math.sin(math.pi * min(1.0, tv * 1.1 + 0.08)) * (1.0 - 0.3 * tv)
                out = top_r * (1.0 + 0.12 * tv) + 0.03 * s + 0.12 * s * (tv ** 3)   # curls outward at the tip
                zz = zb + lh * tv - 0.06 * s * (tv ** 4)
                rowv = []
                for u in range(5):
                    tu = (u / 4 - 0.5) * 2; rad = out - 0.025 * s * (1 - tu * tu)
                    px, py = ca * rad - sa_ * width * tu, sa_ * rad + ca * width * tu
                    rowv.append(k.bm.verts.new((px, py, zz)))
                grid.append(rowv)
            for v in range(5):
                for u in range(4):
                    f = k.bm.faces.new((grid[v][u], grid[v][u + 1], grid[v + 1][u + 1], grid[v + 1][u])); f.smooth = True
    for i in range(4):                                       # corner volutes under the abacus
        a = i / 4 * TAU + math.pi / 4
        c = Vector((math.cos(a) * top_r * 1.25, math.sin(a) * top_r * 1.25, bell0 + cap_h - 0.28 * s))
        tang = Vector((-math.sin(a), math.cos(a), 0))
        spiral = [c + Vector((math.cos(a), math.sin(a), 0)) * (0.11 * s * (1 - t / 2.4) * math.cos(t)) + Vector((0, 0, 0.11 * s * (1 - t / 2.4) * math.sin(t))) for t in [q * 0.35 for q in range(16)]]
        for side in (-1, 1):
            k.tube([p + tang * side * 0.08 * s for p in spiral], 0.025 * s, 0, 6)
    ab = h - 0.09 * s                                        # abacus with concave sides
    k.lathe([(0, ab - 0.09 * s), (r * 1.55, ab - 0.09 * s), (r * 1.6, ab + 0.09 * s), (0, ab + 0.09 * s)], steps=4, smooth=False, a0=math.pi / 4, a1=math.pi / 4 + TAU)
    k.sphere(0.06 * s, (0, 0, ab - 0.02 * s), 1, segs=(8, 6))
    for i in range(4):
        a = i / 4 * TAU; k.sphere(0.055 * s, (math.cos(a) * r * 1.28, math.sin(a) * r * 1.28, ab - 0.02 * s), 1, segs=(8, 6))
    k.bm.normal_update(); k.bm.to_mesh(me); k.bm.free()
    me.materials.clear()
    for m in k.mats: me.materials.append(m)

# the rotunda's inner colonnade (stage 1 plain cylinders) becomes fluted Corinthian too
old = [o for o in COL["Columns"].objects if o.name.startswith("Column") and o.data not in [m.data for m in COLUMN_MESHES.values()] and abs(o.dimensions.z - 12) < 0.5]
# location, not matrix_world: in a background build the stage-1 matrices were stale (identity), which
# stacked all 16 columns at the origin, inside the fountain (the "black pillar")
spots = [(13.5 * math.cos(a), 13.5 * math.sin(a)) for a in scene["rotunda_column_angles"]]   # same rhythm as stage 1
drop_objects(old)
for x, y in spots:
    linked(column_mesh(12.0, 0.6), "Rotunda_Column", (x, y, 0), 0, "Columns")
for (h_, r_), src in COLUMN_MESHES.items():     # every column mesh rebuilt once; all their instances follow
    build_column_into(src.data, h_, r_)

# =====================================================================================================
tick('# windows: glazing bars')
# windows: glazing bars and moulded exterior surround on every window
# =====================================================================================================
k = Kit([M["marble"], M["iron"]])
for g in [o for o in COL["Windows_Doors"].objects if o.name.startswith("Window_Glass")]:
    vs = [g.matrix_world @ v.co for v in g.data.vertices]
    if not vs: continue
    nrm = g.data.polygons[0].normal.copy() if g.data.polygons else Vector((1, 0, 0))
    nrm.z = 0
    if nrm.length < 1e-4: continue
    nrm.normalize()
    c = sum(vs, Vector()) / len(vs); u = Vector((-nrm.y, nrm.x, 0))
    w = max((v - c).dot(u) for v in vs) * 2; zmin, zmax = min(v.z for v in vs), max(v.z for v in vs)
    rect_top = zmax - w / 2
    for off in (0.02, -0.02):
        base = Vector((c.x, c.y, 0)) + nrm * off
        k.box((0.04, 0.045, rect_top - zmin), (base.x, base.y, (zmin + rect_top) / 2), math.atan2(nrm.y, nrm.x), 1)
        k.box((0.04, w, 0.045), (base.x, base.y, rect_top), math.atan2(nrm.y, nrm.x), 1)
        if rect_top - zmin > 2.0: k.box((0.04, w, 0.04), (base.x, base.y, zmin + (rect_top - zmin) / 2), math.atan2(nrm.y, nrm.x), 1)
        for t in (0.25, 0.5, 0.75):
            a = math.pi * t; k.tube([base + Vector((0, 0, rect_top)), base + u * (w / 2 * math.cos(a)) + Vector((0, 0, rect_top + w / 2 * math.sin(a)))], 0.018, 1, 4)
    # outside surround: a moulding that follows the arch, set out from the wall face
    out = Vector((c.x, c.y, 0)) + nrm * (WALL * 0.62 + 0.06)
    pts = [out + u * (w / 2 + 0.16) + Vector((0, 0, zmin - 0.05))]
    pts += [out + u * ((w / 2 + 0.16) * math.cos(math.pi * t / 16)) + Vector((0, 0, rect_top + (w / 2 + 0.16) * math.sin(math.pi * t / 16))) for t in range(17)]
    pts += [out - u * (w / 2 + 0.16) + Vector((0, 0, zmin - 0.05))]
    k.tube(pts, 0.09, 0, 8)
k.finish("Window_Surrounds_Glazing", "Windows_Doors")

tick('# rusticated base course')
# rusticated base course and string course round every closed room
k = Kit([M["marble"], M["path"]])
for rr in ROOMS:
    if rr[8]: continue
    rcx, rcy = rr[3]
    if rr[2] == "round":
        k.band(rr[4] / 2 - 0.05, rr[4] / 2 + 0.14, 0, 0.9, (rcx, rcy, 0), 1, 96); k.band(rr[4] / 2 - 0.05, rr[4] / 2 + 0.1, 0.9, 1.02, (rcx, rcy, 0), 0, 96)
    else:
        W_, D_ = rr[4]
        k.box((W_ + 0.28, D_ + 0.28, 0.9), (rcx, rcy, 0.45), 0, 1); k.box((W_ + 0.22, D_ + 0.22, 0.12), (rcx, rcy, 0.96), 0, 0)
base_course = k.finish("Base_Course", "Walls")

tick('# soft bevels')
# soft bevels on hard architecture and furniture made of boxes
for col_name in ("Roof_Domes", "Windows_Doors", "Stairs_Corridors", "Foundations"):
    for o in COL[col_name].objects:
        if o.type == "MESH" and o.data.users == 1 and len(o.data.polygons) < 20000 and not any(m.type == "BEVEL" for m in o.modifiers):
            b = o.modifiers.new("soft_edges", "BEVEL"); b.width = 0.015; b.segments = 2; b.limit_method = "ANGLE"; b.angle_limit = math.radians(40)

# =====================================================================================================
# hand-built hero assets
# =====================================================================================================
def grand_piano(x, y, rz, name="Grand_Piano"):
    """2.1 m grand: lacquered case, raised lid on its prop, gilded plate, 88 keys, music desk, lyre and pedals, bench"""
    k = Kit([PIANO_BLACK, M["gold"], M["porcelain"], M["brass"], M["walnut"], M["cushion_ivory"]])
    outline = [(-0.75, 0.0), (0.75, 0.0), (0.75, -0.42)]
    for i in range(1, 21):                                   # treble bentside: an S curve into the tail
        t = i / 20; outline.append((0.75 - 0.62 * (0.5 - 0.5 * math.cos(math.pi * t)) - 0.08 * t, -0.42 - 1.45 * t))
    for i in range(1, 13):                                   # rounded tail
        a = -math.pi / 2 * (1 - i / 12); outline.append((-0.38 + 0.37 * math.cos(a + math.pi), -1.95 + 0.17 * math.sin(a + math.pi / 2) * -1))
    outline.append((-0.75, -1.9))
    zc0, zc1 = 0.6, 0.98
    def slab(pts, z0, z1, mi):
        top = [k.bm.verts.new((px, py, z1)) for px, py in pts]; bot = [k.bm.verts.new((px, py, z0)) for px, py in pts]
        faces = [k.bm.faces.new(top), k.bm.faces.new(list(reversed(bot)))]
        for i in range(len(pts)):
            j = (i + 1) % len(pts); faces.append(k.bm.faces.new((bot[i], bot[j], top[j], top[i])))
        return k._tag(faces, mi, False)
    rim = slab(outline, zc0, zc1, 0)
    inner_pts = [(px * 0.9, py * 0.93 - 0.02) for px, py in outline]
    slab(inner_pts, zc1 - 0.02, zc1 - 0.005, 1)             # gilded plate seen under the lid
    for i in range(46):                                      # strings
        t = i / 45; xs = -0.62 + 1.2 * t; ylen = -1.75 + 1.1 * t
        k.box((0.004, -ylen - 0.15, 0.004), (xs, (ylen - 0.15) / 2 - 0.05, zc1 - 0.0), 0, 3)
    hinge_x = -0.75; lid = []
    lid_pts = outline
    lv_top = []; lv_bot = []
    for px, py in lid_pts:                                   # lid raised about the bass-side hinge (35 degrees)
        dx = px - hinge_x; ang = math.radians(35)
        lv_top.append((hinge_x + dx * math.cos(ang), py, zc1 + dx * math.sin(ang) + 0.025))
        lv_bot.append((hinge_x + dx * math.cos(ang), py, zc1 + dx * math.sin(ang)))
    vt = [k.bm.verts.new(p) for p in lv_top]; vb = [k.bm.verts.new(p) for p in lv_bot]
    fs = [k.bm.faces.new(vt), k.bm.faces.new(list(reversed(vb)))]
    for i in range(len(vt)):
        j = (i + 1) % len(vt); fs.append(k.bm.faces.new((vb[i], vb[j], vt[j], vt[i])))
    k._tag(fs, 0, False)
    k.tube([(0.55, -0.9, zc1), (hinge_x + 1.3 * math.cos(math.radians(35)), -0.9, zc1 + 1.3 * math.sin(math.radians(35)) - 0.01)], 0.012, 0, 6)
    k.box((1.5, 0.3, 0.06), (0, 0.15, 0.7), 0, 0)              # key bed and cheeks
    for sx in (-0.77, 0.77): k.box((0.06, 0.32, 0.2), (sx, 0.15, 0.76), 0, 0)
    for i in range(52):                                      # white keys
        k.box((0.0225, 0.15, 0.022), (-0.585 + i * 0.0229, 0.22, 0.742), 0, 2)
    for i in range(52):                                      # black keys in groups of two and three
        if i % 7 in (2, 6) or i == 51: continue
        k.box((0.012, 0.095, 0.02), (-0.585 + i * 0.0229 + 0.0115, 0.18, 0.762), 0, 0)
    k.box((1.48, 0.03, 0.09), (0, 0.075, 0.82), 0, 0)
    k.box((0.85, 0.02, 0.32), (0, -0.05, 1.1), 0, 0); k.box((0.86, 0.035, 0.02), (0, -0.04, 0.95), 0, 1)
    k.box((0.56, 0.005, 0.28), (0, -0.035, 1.1), 0, 2)          # sheet music
    for lx, ly in ((-0.65, 0.05), (0.65, 0.05), (-0.35, -1.7)):
        k.lathe([(0, 0), (0.05, 0), (0.06, 0.06), (0.045, 0.15), (0.07, 0.35), (0.06, 0.5), (0.085, zc0), (0, zc0)], (lx, ly, 0), 16, 0)
        k.torus(0.055, 0.012, (lx, ly, 0.06), 1, 16, 4)
    for sx in (-0.07, 0.07): k.box((0.025, 0.025, 0.55), (sx, -0.05, 0.32), 0, 0)    # lyre and pedals
    k.box((0.25, 0.12, 0.06), (0, -0.05, 0.05), 0, 0)
    for px in (-0.06, 0.0, 0.06): k.box((0.02, 0.1, 0.012), (px, 0.03, 0.07), 0, 3)
    k.box((0.85, 0.36, 0.08), (0, 0.72, 0.5), 0, 5); k.box((0.88, 0.38, 0.05), (0, 0.72, 0.44), 0, 0)   # bench
    for bx in (-0.38, 0.38):
        for by in (0.57, 0.87): k.lathe([(0, 0), (0.03, 0), (0.035, 0.2), (0.025, 0.42), (0, 0.42)], (bx, by, 0), 10, 0)
    ob = k.finish(name, "Ballroom", (x, y, 0), rz)
    sub = ob.modifiers.new("smooth", "BEVEL"); sub.width = 0.006; sub.segments = 2; sub.limit_method = "ANGLE"
    return ob

def rose(k, c, s=1.0, mi_petal=0, mi_leaf=1, open_=1.0, stem=0.0, seed=0):
    """layered rose: inner bud and three rings of cupped, curled petals; optional stem with two leaves"""
    rr = random.Random(seed); c = Vector(c)
    k.sphere(0.012 * s, c + Vector((0, 0, 0.018 * s)), mi_petal, (1, 1, 1.4), (8, 6))
    for layer, (n, rad, h, tilt) in enumerate(((3, 0.008, 0.03, 0.15), (5, 0.014, 0.034, 0.45 * open_), (6, 0.02, 0.036, 0.8 * open_), (7, 0.026, 0.034, 1.1 * open_))):
        for i in range(n):
            a = (i + 0.5 * layer + rr.uniform(-0.1, 0.1)) / n * TAU; ca, sa_ = math.cos(a), math.sin(a)
            grid = []
            for v in range(5):
                tv = v / 4; width = (0.012 + 0.007 * layer) * s * math.sin(math.pi * (0.15 + 0.85 * tv)) ** 0.6
                lift = h * s * tv; outward = rad * s + math.sin(tilt) * lift + 0.006 * s * tv * tv * layer
                zz = c.z + math.cos(tilt) * lift
                rowv = []
                for u in range(5):
                    tu = (u / 4 - 0.5) * 2; cup = 0.004 * s * (1 - tu * tu) * (1 + layer)
                    px = c.x + ca * (outward - cup) - sa_ * width * tu; py = c.y + sa_ * (outward - cup) + ca * width * tu
                    rowv.append(k.bm.verts.new((px, py, zz + 0.002 * s * tu * tu * layer)))
                grid.append(rowv)
            for v in range(4):
                for u in range(4):
                    f = k.bm.faces.new((grid[v][u], grid[v][u + 1], grid[v + 1][u + 1], grid[v + 1][u])); f.material_index = mi_petal; f.smooth = True
    if stem > 0:
        k.tube([c, c - Vector((0.005, 0, stem * 0.5)), c - Vector((0, 0.004, stem))], 0.0035 * s, mi_leaf, 6)
        for j, zf in enumerate((0.35, 0.6)):
            p = c - Vector((0, 0, stem * zf)); d = 1 if j else -1
            k.sphere(0.012 * s, p + Vector((d * 0.015 * s, 0, 0.004 * s)), mi_leaf, (1.8, 0.8, 0.25), (8, 6))

def gift_box(k, x, y, z, w, d, h, rz, mi_paper, mi_ribbon):
    k.box((w, d, h), (x, y, z + h / 2), rz, mi_paper)
    k.box((w + 0.006, d * 0.12, h + 0.004), (x, y, z + h / 2), rz, mi_ribbon); k.box((w * 0.12, d + 0.006, h + 0.004), (x, y, z + h / 2), rz, mi_ribbon)
    top = Vector((x, y, z + h + 0.01))
    for side in (-1, 1):                                     # bow: two loops and two tails
        c, s_ = math.cos(rz), math.sin(rz)
        loop = [top + Vector((c * side * w * 0.22 * math.sin(t) - 0, s_ * side * w * 0.22 * math.sin(t), w * 0.12 * (1 - math.cos(t)))) for t in [q / 10 * TAU for q in range(11)]]
        k.tube(loop, w * 0.025, mi_ribbon, 6)
        k.tube([top, top + Vector((c * side * w * 0.3, s_ * side * w * 0.3 - 0.02, -h * 0.25))], w * 0.022, mi_ribbon, 4)
    k.sphere(w * 0.04, top + Vector((0, 0, w * 0.02)), mi_ribbon, (1, 1, 0.8), (8, 6))

def recliner(k, x, y, rz, mi_leather, mi_wood, mi_led, z0=0.0):
    c, s_ = math.cos(rz), math.sin(rz)
    P = lambda lx, ly, lz: (x + lx * c - ly * s_, y + lx * s_ + ly * c, lz + z0)
    k.box((0.72, 0.85, 0.32), P(0, 0, 0.16), rz, mi_leather)                  # base
    k.box((0.56, 0.62, 0.16), P(0, 0.06, 0.4), rz, mi_leather)                # seat cushion
    for j in range(5):                                                         # reclined, curved back
        t = j / 4; k.box((0.6, 0.16, 0.18), P(0, -0.33 - 0.12 * t, 0.5 + 0.17 * j), rz + 0.0, mi_leather)
    for side in (-1, 1):                                                       # padded arms with walnut tops
        k.box((0.12, 0.8, 0.34), P(side * 0.32, 0.0, 0.48), rz, mi_leather); k.box((0.13, 0.82, 0.03), P(side * 0.32, 0.0, 0.66), rz, mi_wood)
    k.box((0.5, 0.06, 0.02), P(0, 0.44, 0.03), rz, mi_led)                     # aisle glow under the footrest

def easel(k, x, y, rz, mi_wood, mi_canvas, mi_metal, canvas_wh=(0.7, 0.9)):
    c, s_ = math.cos(rz), math.sin(rz)
    P = lambda lx, ly, lz: Vector((x + lx * c - ly * s_, y + lx * s_ + ly * c, lz))
    top = P(0, 0, 2.05)
    for lx, ly in ((-0.34, 0.12), (0.34, 0.12), (0, -0.55)):
        k.tube([top, P(lx, ly, 0)], 0.022, mi_wood, 6)
    k.tube([P(0, 0.06, 0.2), P(0, 0.06, 1.95)], 0.025, mi_wood, 6)            # mast
    k.box((0.78, 0.09, 0.03), tuple(P(0, 0.11, 0.8)), rz, mi_wood); k.box((0.8, 0.02, 0.05), tuple(P(0, 0.16, 0.83)), rz, mi_wood)
    k.box((0.2, 0.06, 0.04), tuple(P(0, 0.09, 0.85 + canvas_wh[1] + 0.03)), rz, mi_wood)
    k.box((canvas_wh[0], 0.025, canvas_wh[1]), tuple(P(0, 0.14, 0.85 + canvas_wh[1] / 2)), rz, mi_canvas)
    k.box((0.03, 0.03, 0.06), tuple(P(0, 0.07, 1.5)), rz, mi_metal)

ART_DIR = os.path.join(HERE, "assets", "artworks")
ART_CREDITS = {c["file"]: c for c in json.load(open(os.path.join(ART_DIR, "CREDITS.json"), encoding="utf-8"))} if os.path.exists(os.path.join(ART_DIR, "CREDITS.json")) else {}
ART_NEXT = {"landscape": 1, "portrait": 1}
def art_material(orientation):
    """the next public-domain painting of this orientation, as a lit canvas material (or None when not downloaded)"""
    key = "L" if orientation == "landscape" else "P"; i = ART_NEXT[orientation]; ART_NEXT[orientation] += 1
    f = f"art_{key}{i:02d}_diff.jpg"; path = os.path.join(ART_DIR, f)
    if not os.path.exists(path): return None, None
    m = bpy.data.materials.new(f"Art_{key}{i:02d}"); nt, p = shader(m)
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(path, check_existing=True)
    nt.links.new(t.outputs["Color"], p.inputs["Base Color"]); nt.links.new(t.outputs["Color"], p.inputs["Emission Color"])
    si(p, "Emission Strength", 0.12); si(p, "Roughness", 0.55)
    return m, ART_CREDITS.get(f, {"file": f})

def slot_uv(ob, W, H):
    """plain 0..1 UVs over the picture face, so a photo or video swapped in by the engine maps 1:1"""
    me = ob.data; bm = bmesh.new(); bm.from_mesh(me); uv = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for l in f.loops: l[uv].uv = (l.vert.co.x / W + 0.5, l.vert.co.z / H + 0.5)
    bm.to_mesh(me); bm.free(); me["uv_done"] = True

def crop_to(img, ratio, name):
    """the painting cropped (centred) to the slot's proportions and saved as its own JPEG"""
    w, h = img.size; r = w / h
    cw, ch = (int(h * ratio), h) if r > ratio else (w, int(w / ratio))
    x0, y0 = (w - cw) // 2, (h - ch) // 2
    px = list(img.pixels); out = []
    for y in range(y0, y0 + ch): out.extend(px[(y * w + x0) * 4:(y * w + x0 + cw) * 4])
    new = bpy.data.images.new(name, cw, ch); new.pixels = out
    folder = os.path.join(ART_DIR, "slots"); os.makedirs(folder, exist_ok=True)
    new.filepath_raw = os.path.join(folder, name + ".jpg"); new.file_format = "JPEG"; new.save()
    return new

def picture_frame(name, W, H, x, y, z, rz, slot_name, slot_mat, frame_mat, col):
    """moulded frame swept round the opening (separate object) and the picture surface (its own object)"""
    prof = [(0.0, 0.0), (0.012, 0.012), (0.025, 0.035), (0.045, 0.04), (0.06, 0.03), (0.075, 0.055), (0.1, 0.07), (0.125, 0.06), (0.14, 0.035), (0.15, 0.0)]
    corners = [(-W / 2, -H / 2), (W / 2, -H / 2), (W / 2, H / 2), (-W / 2, H / 2)]
    edge_n = [(0, -1), (1, 0), (0, 1), (-1, 0)]                               # outward normal of edge k (corner k -> k+1)
    k = Kit([frame_mat]); rings = []
    for ci, (cx_, cz_) in enumerate(corners):
        n1, n2 = edge_n[ci - 1], edge_n[ci]
        rings.append([k.bm.verts.new((cx_ + (n1[0] + n2[0]) * u, -v, cz_ + (n1[1] + n2[1]) * u)) for u, v in prof])
    for ci in range(4):
        A, B = rings[ci], rings[(ci + 1) % 4]
        for j in range(len(prof) - 1):
            f = k.bm.faces.new((A[j], B[j], B[j + 1], A[j + 1])); f.smooth = True
    fr = k.finish(name, col, (x, y, z), rz)
    art, credit = art_material("landscape" if W > H else "portrait")
    if art:                                                   # one material per slot, named after the slot
        art.name = slot_name
        tex = next(n for n in art.node_tree.nodes if n.type == "TEX_IMAGE")
        tex.image = crop_to(tex.image, W / H, slot_name)
    sk = Kit([art or slot_mat]); sk.box((W, 0.01, H), (0, 0.0, 0), 0, 0)
    slot = sk.finish(slot_name, col, (x, y, z), rz)
    slot["photo_slot"] = True; slot["aspect"] = round(W / H, 3); slot["face_w"] = W; slot["face_h"] = H
    slot_uv(slot, W, H)
    if art:
        for k_, v_ in credit.items(): slot[f"default_art_{k_}"] = str(v_)
    return fr, slot

# =====================================================================================================
# room by room
# =====================================================================================================
tick('removed = remove_named(')
removed = remove_named(("07_Ballroom_Fitout", "08_Restaurant_Fitout", "03_Gallery_Fitout", "04_Gallery_Fitout", "06_Studio_Fitout",
                        "09_Gift_Room_Fitout", "12_Cinema_Fitout", "13_Observatory_Fitout", "01_Entrance_Fitout"),
                       contains=("_Painting",))
chand_spots = []
for o in [o for o in bpy.data.objects if "_Chandelier" in o.name and o.type == "MESH"]:
    chand_spots.append((o.name[:2], o.location.x, o.location.y)); drop_objects([o])

def hang(aid, x, y, ceiling, height, col):
    sz = size_of(aid); s = height / max(sz.z, 1e-6)
    return place(aid, x, y, ceiling - sz.z * s, 0, scale=s, col=col)

CHAND = {"07": ("Chandelier_02", 2.6), "08": ("Chandelier_01", 1.5), "01": ("Chandelier_03", 1.9), "06": ("Chandelier_01", 1.2), "09": ("Chandelier_03", 1.1)}
CEIL = {"07": 11.0, "08": 6.0, "01": 7.0, "06": 6.0, "09": 5.0}
for rid, x, y in chand_spots:
    aid, hgt = CHAND.get(rid, ("Chandelier_01", 1.5))
    hang(aid, x, y, CEIL.get(rid, 6.0), hgt, "06_DECORATIONS")

tick('# ---------------- GALLERIES')
# ---------------- GALLERIES -------------------------------------------------------------------------
slot_n = 0
for o in [o for o in bpy.data.objects if o.name.startswith(("03_Skylight", "04_Skylight"))]:
    o.data.energy = 350
for rid in ("03", "04"):
    cx, cy, hx, hy = inner(rid)
    k = Kit([PLASTER, M["gold"], M["walnut"], M["skylight"], M["velvet"], GLASS_CLEAR, M["book_page"], M["marble_dark"], M["marble"]])
    coffered_ceiling(k, cx, cy, hx, hy, 7.0, 3.0, mi_beam=0, mi_trim=0)
    for j in range(1, 7):
        k.box((2.4, 1.6, 0.02), (cx - hx + 2 * hx * (j - 0.5) / 7 + 0.6, cy, 6.54), 0, 3)
    for side in (-1, 1):
        yy = cy + side * (hy - 0.03)
        k.box((2 * hx - 0.1, 0.05, 1.0), (cx, yy, 0.5), 0, 2); k.box((2 * hx, 0.09, 0.06), (cx, cy + side * (hy - 0.05), 1.03), 0, 1)
        k.box((2 * hx, 0.07, 0.05), (cx, cy + side * (hy - 0.04), 4.8), 0, 8); k.box((2 * hx, 0.06, 0.12), (cx, cy + side * (hy - 0.03), 0.06), 0, 2)
    k.box((2 * hx - 3.5, 2.4, 0.015), (cx, cy, 0.01), 0, 4)
    k.box((1.7, 1.0, 0.9), (cx, cy, 0.45), 0, 2); k.box((1.74, 1.04, 0.04), (cx, cy, 0.92), 0, 1)
    k.box((1.6, 0.9, 0.62), (cx, cy, 1.25), 0, 5)
    for dx in (-6.5, 6.5): plinth(k, cx + dx, cy, 1.05, 0.7, 7, 1)
    k.finish(f"{rid}_Gallery_Fitout", "Memory_Galleries")
    place("decorative_book_set_01", cx, cy, 0.95, 0.2, width=0.9, col="Memory_Galleries")
    for dx, aid in ((-6.5, "marble_bust_01" if rid == "03" else "horse_statue_01"), (6.5, "antique_ceramic_vase_01")):
        place(aid, cx + dx, cy, 1.05, math.pi / 2 if rid == "03" else -math.pi / 2, height=0.75 if "bust" in aid else 0.8 if "horse" in aid else 0.9, col="Memory_Galleries")
    for dx in (-3.2, 3.2):
        for sy_ in (-1, 1): place("Ottoman_01", cx + dx, cy + sy_ * 2.3, 0, 0, width=1.3, col="Memory_Galleries")
    for corner in ((cx - hx + 0.8, cy - hy + 0.8), (cx + hx - 0.8, cy + hy - 0.8), (cx - hx + 0.8, cy + hy - 0.8), (cx + hx - 0.8, cy - hy + 0.8)):
        place("potted_plant_01", corner[0], corner[1], 0, 0, height=1.6, col="Memory_Galleries")
    for side, rz in ((1, 0.0), (-1, math.pi)):
        for i, dx in enumerate((-8.4, -4.2, 0.0, 4.2, 8.4)):
            W, H = ((2.6, 1.9) if dx == 0 else (1.4, 1.9) if i % 2 else (1.9, 1.4))
            slot_n += 1; room_slot = i + 1 + (5 if side < 0 else 0)          # 01-05 north wall, 06-10 south wall, per room
            px, py, pz = cx + dx, cy + side * (hy - 0.005), 2.9
            fm = M["gold"] if (i + (side > 0)) % 2 else M["walnut"]
            picture_frame(f"{rid}_Frame_{room_slot:02d}", W, H, px, py, pz, rz, f"PHOTO_SLOT_{rid}_{room_slot:02d}", CANVAS[slot_n % len(CANVAS)], fm, "Memory_Galleries")
            s_, c_ = math.sin(rz), math.cos(rz)
            light("SPOT", f"{rid}_Picture_Light", (px + 0.95 * s_, py - 0.95 * c_, pz + H / 2 + 0.55), 95, (1.0, 0.86, 0.68), 0.04, True, (px, py, pz), 38, 0.75)

tick('# ---------------- BALLROOM')
# ---------------- BALLROOM ---------------------------------------------------------------------------
cx, cy, hx, hy = inner("07")
k = Kit([PLASTER, M["gold"], M["walnut"], M["velvet"], M["marble_dark"], M["marble"]])
coffered_ceiling(k, cx, cy, hx, hy, 11.0, 3.4, 0.4, 0.55, 0, 1)
k.ring(0, 3.2, 0.006, (cx, cy, 0), 4, 64); k.ring(3.2, 3.42, 0.007, (cx, cy, 0), 1, 96); k.ring(5.0, 5.15, 0.007, (cx, cy, 0), 1, 96)
for i in range(16):
    a = i / 16 * TAU; rr_ = 3.0 if i % 2 == 0 else 1.6
    k.poly([(cx, cy, 0.008), (cx + rr_ * math.cos(a - 0.12), cy + rr_ * math.sin(a - 0.12), 0.008), (cx + rr_ * math.cos(a + 0.12), cy + rr_ * math.sin(a + 0.12), 0.008)], 1)
sx0 = cx + hx - 5.0
k.box((5.0, 10.0, 0.6), (sx0 + 2.5, cy, 0.3), 0, 2); k.box((0.1, 10.0, 0.06), (sx0 + 0.05, cy, 0.6), 0, 1)
for s_ in range(3): k.box((0.35, 6.0, 0.2), (sx0 - 0.175 - 0.35 * s_, cy, 0.5 - 0.2 * s_ - 0.1), 0, 2)
drape(k, (cx + hx - 0.08, cy - 5.6), (cx + hx - 0.08, cy + 5.6), 0.6, 8.6, (-1, 0), 3, 0.12, 0.38, 6)
for side in (-1, 1):                                          # tied-back side curtains and a swagged valance
    drape(k, (cx + hx - 0.4, cy + side * 5.9), (cx + hx - 0.4, cy + side * 4.6), 0.6, 8.6, (-1, 0), 3, 0.18, 0.3, 6)
for i in range(5):
    t0 = -5.6 + i * 2.24
    k.tube([(cx + hx - 0.35, cy + t0 + 2.24 * q / 8, 8.6 - 0.6 * math.sin(math.pi * q / 8)) for q in range(9)], 0.16, 3, 10)
k.box((0.35, 12.0, 0.5), (cx + hx - 0.3, cy, 8.85), 0, 1)
for side in (-1, 1): k.box((2 * hx, 0.08, 0.14), (cx, cy + side * (hy - 0.04), 8.9), 0, 1)
k.finish("07_Ballroom_Fitout", "Ballroom")
grand_piano(sx0 - 3.2, cy + 3.2, math.radians(-60))
for side in (-1, 1):                                          # sofa groupings along the long walls, clear of the doors
    for dx in (-9.5, 6.5):
        yy = cy + side * (hy - 0.75)
        place("Sofa_01" if dx < 0 else "sofa_02", cx + dx, yy, 0, 0 if side < 0 else math.pi, width=2.1, col="Ballroom")
        place("ClassicConsole_01", cx + dx + (2.0 if dx < 0 else -2.0), cy + side * (hy - 0.35), 0, 0 if side < 0 else math.pi, width=1.2, col="Ballroom")
        place("brass_vase_01", cx + dx + (2.0 if dx < 0 else -2.0), cy + side * (hy - 0.35), 0.82, 0, height=0.45, col="Ballroom")
win = [o for o in COL["Windows_Doors"].objects if o.name.startswith("Window_Glass")]
def wall_windows(rid, axis_test):
    out = []
    rc = Vector(R[rid][3]); hx_, hy_ = R[rid][4][0] / 2, R[rid][4][1] / 2
    for g in win:
        vs = [g.matrix_world @ v.co for v in g.data.vertices]; c = sum(vs, Vector()) / max(1, len(vs))
        if abs(c.x - rc.x) <= hx_ + 0.5 and abs(c.y - rc.y) <= hy_ + 0.5 and axis_test(c - Vector((rc.x, rc.y, 0)), hx_, hy_): out.append(c)
    return out
for sign in (-1, 1):                                          # ornate mirrors between the windows of the west wall
    pass
wl = sorted(wall_windows("07", lambda d, hx_, hy_: d.x < -hx_ + 1.0), key=lambda c: c.y)
for a_, b_ in zip(wl, wl[1:]):
    m_ = (a_ + b_) / 2; place("ornate_mirror_01", cx - hx + 0.06, m_.y, 1.6, -math.pi / 2, height=2.4, col="Ballroom")

tick('# ---------------- RESTAURANT')
# ---------------- RESTAURANT -------------------------------------------------------------------------
cx, cy, hx, hy = inner("08")
k = Kit([M["walnut"], M["velvet"], M["gold"], M["linen"], M["porcelain"], GLASS_CLEAR, M["flame"], M["flower_red"], M["leaf"], M["brass"], PLASTER])
coffered_ceiling(k, cx, cy, hx, hy, 6.0, 2.6, 0.26, 0.3, 0, 2)
for side in (-1, 1): k.box((2 * hx, 0.06, 1.1), (cx, cy + side * (hy - 0.03), 0.55), 0, 0)
tables = [(cx + dx, cy + dy) for dx in (-5.5, 0.5, 6.5) for dy in (-3.8, 3.2)]
for ti, (tx, ty) in enumerate(tables):
    folds = []                                                    # tablecloth with soft folds
    for i in range(72):
        a = i / 72 * TAU; f = 1 + 0.035 * math.sin(a * 12 + ti) + 0.015 * math.sin(a * 29)
        folds.append(a)
    prof_n = 8; ringsv = []
    for i in range(72):
        a = i / 72 * TAU; wob = 0.03 * math.sin(a * 12 + ti) + 0.012 * math.sin(a * 29)
        ringsv.append([k.bm.verts.new((tx + (0.86 + (0.1 + wob) * (q / prof_n) ** 1.4) * math.cos(a) * (1 if q else 0.0) + (0 if q else 0),
                                         ty + (0.86 + (0.1 + wob) * (q / prof_n) ** 1.4) * math.sin(a) * (1 if q else 0.0),
                                         0.765 - 0.72 * (q / prof_n))) for q in range(prof_n + 1)])
    for i in range(72):
        A, B = ringsv[i], ringsv[(i + 1) % 72]
        for q in range(prof_n):
            if q == 0: continue
            f_ = k.bm.faces.new((A[q], B[q], B[q + 1], A[q + 1])); f_.material_index = 3; f_.smooth = True
    k.cyl(0.86, 0.86, 0.012, (tx, ty, 0.755), 3, 72)
    for i in range(4):
        a = i / 4 * TAU + math.pi / 4; px, py = tx + 0.56 * math.cos(a), ty + 0.56 * math.sin(a)
        k.lathe([(0, 0.768), (0.11, 0.768), (0.135, 0.775), (0.145, 0.785), (0.14, 0.786)], (px, py, 0), 32, 4)   # charger plate
        k.lathe([(0, 0.787), (0.1, 0.787), (0.11, 0.795)], (px, py, 0), 32, 4)
        k.torus(0.142, 0.004, (px, py, 0.786), 2, 32, 4)
        tang = Vector((-math.sin(a), math.cos(a), 0)); rad_ = Vector((math.cos(a), math.sin(a), 0))
        for sgn, ln, mi in ((-1, 0.19, 9), (1, 0.21, 9), (1.25, 0.17, 9)):     # fork, knife, spoon
            p = Vector((px, py, 0.772)) + tang * sgn * 0.18
            k.box((0.012, 0.012, 0.004), tuple(p), math.atan2(rad_.y, rad_.x), mi)
            k.box((ln, 0.012, 0.004), tuple(p), math.atan2(rad_.y, rad_.x) , mi)
        gp = Vector((px, py, 0)) + tang * 0.2 - rad_ * 0.12
        k.lathe([(0, 0.768), (0.035, 0.768), (0.004, 0.78), (0.004, 0.86), (0.03, 0.88), (0.042, 0.94), (0.038, 0.99), (0.036, 0.99)], (gp.x, gp.y, 0), 20, 5)
        place("dining_chair_02", tx + 1.25 * math.cos(a), ty + 1.25 * math.sin(a), 0, a + math.pi / 2, height=0.98, col="Restaurant")
    place("brass_candleholders", tx - 0.12, ty + 0.05, 0.768, 0, height=0.3, col="Restaurant")
    vx, vy = tx + 0.12, ty - 0.08
    k.lathe([(0, 0.768), (0.05, 0.768), (0.035, 0.8), (0.06, 0.9), (0.03, 0.98), (0.04, 1.0), (0, 1.0)], (vx, vy, 0), 20, 4)
    for j in range(7):
        a = j / 7 * TAU; rose(k, (vx + 0.045 * math.cos(a), vy + 0.045 * math.sin(a), 1.05 + 0.02 * (j % 2)), 1.2, 7, 8, 0.9, 0.0, ti * 10 + j)
    rose(k, (vx, vy, 1.08), 1.3, 7, 8, 0.8, 0.0, ti * 10 + 9)
    light("POINT", "08_Candle", (tx - 0.12, ty + 0.05, 1.1), 14, (1.0, 0.58, 0.28), 0.02)
bx = cx - hx + 1.4
k.box((0.8, 8.0, 1.06), (bx, cy, 0.53), 0, 0); k.box((0.95, 8.15, 0.06), (bx, cy, 1.09), 0, 9); k.box((0.06, 8.0, 0.9), (bx + 0.43, cy, 0.5), 0, 2)
k.finish("08_Restaurant_Fitout", "Restaurant")
for i in range(3): place("wine_bottles_01", bx - 0.15, cy - 2.5 + i * 2.5, 1.12, 0, height=0.33, col="Restaurant")
place("brass_goblets", bx - 0.1, cy + 3.3, 1.12, 0, height=0.2, col="Restaurant")
for i in range(5): place("bar_chair_round_01", bx + 0.9, cy - 3.0 + i * 1.5, 0, 0, height=0.8, col="Restaurant")
place("ClassicConsole_01", cx + hx - 0.35, cy, 0, math.pi / 2, width=1.3, col="Restaurant"); place("tea_set_01", cx + hx - 0.35, cy, 0.82, 0, width=0.5, col="Restaurant")
for o in [o for o in bpy.data.objects if o.name.startswith("08_") and o.type == "LIGHT" and "Chandelier" in o.name]:
    o.data.energy = 420; o.data.color = (1.0, 0.7, 0.45)

tick('# ---------------- ENTRANCE')
# ---------------- ENTRANCE ---------------------------------------------------------------------------
cx, cy, hx, hy = inner("01")
k = Kit([PLASTER, M["gold"], M["velvet"], M["marble_dark"], M["flower_red"], M["flower_white"], M["leaf"], M["marble"]])
coffered_ceiling(k, cx, cy, hx, hy, 7.0, 2.5, 0.3, 0.4, 0, 1)
k.box((2.8, 2 * hy + 2.4, 0.015), (cx, cy, 0.01), 0, 2)
for sx in (-1.43, 1.43): k.box((0.06, 2 * hy + 2.4, 0.02), (cx + sx, cy, 0.011), 0, 1)
for sx in (-1, 1):
    for sy in (-1, 1):
        x, y = cx + sx * (hx - 1.2), cy + sy * 2.2
        plinth(k, x, y, 0.9, 0.7, 3, 1)
        for j in range(16):
            a = j / 16 * TAU; rad_ = 0.08 + 0.1 * (j % 3)
            rose(k, (x + rad_ * math.cos(a), y + rad_ * math.sin(a), 1.55 + 0.05 * math.sin(j)), 2.2, 4 + (j % 2), 6, 0.9, 0.0, j + 50 * (sx + 2) + 7 * sy)
k.finish("01_Entrance_Fitout", "Walls")
for sx in (-1, 1):
    for sy in (-1, 1):
        place("antique_ceramic_vase_01", cx + sx * (hx - 1.2), cy + sy * 2.2, 0.9, 0, height=0.65, col="Walls")
place("vintage_grandfather_clock_01", cx - hx + 0.4, cy + hy - 1.0, 0, -math.pi / 2, height=2.2, col="Walls")

tick('# ---------------- PORTRAIT STUDIO')
# ---------------- PORTRAIT STUDIO --------------------------------------------------------------------
scx, scy = R["06"][3]
k = Kit([M["walnut"], M["velvet"], M["gold"], M["cushion_ivory"], M["brass"], M["porcelain"]] + CANVAS[18:22] + [M["flower_red"], M["leaf"], M["flower_white"]])
k.lathe([(0, 0.3), (2.0, 0.3), (2.0, 0.0)], (scx, scy, 0), 64, 1); k.torus(2.0, 0.045, (scx, scy, 0.3), 2, 96, 6)
for i, a in enumerate((math.radians(60), math.radians(130), math.radians(200))):
    ex, ey = scx + 5.0 * math.cos(a), scy + 5.0 * math.sin(a)
    face = math.atan2(scy - ey, scx - ex)
    easel(k, ex, ey, face - math.pi / 2, 0, 6 + i, 4)
    # artist's table: palette with paint, jar of brushes, paint tubes
    tx_, ty_ = ex + 0.9 * math.cos(face + 1.2), ey + 0.9 * math.sin(face + 1.2)
    k.box((0.7, 0.45, 0.04), (tx_, ty_, 0.75), face, 0)
    for lx in (-0.3, 0.3):
        for ly in (-0.18, 0.18): k.box((0.035, 0.035, 0.73), (tx_ + lx * math.cos(face) - ly * math.sin(face), ty_ + lx * math.sin(face) + ly * math.cos(face), 0.365), face, 0)
    k.lathe([(0, 0.77), (0.2, 0.77), (0.2, 0.78), (0, 0.78)], (tx_ - 0.1, ty_, 0), 24, 0, False, sx=1.0, sy=0.7)
    for j, mi in enumerate((10, 11, 12, 6, 7, 8)):
        b = j / 6 * math.pi + 0.3; k.sphere(0.018, (tx_ - 0.1 + 0.15 * math.cos(b), ty_ + 0.1 * math.sin(b), 0.785), mi, (1, 1, 0.4), (8, 6))
    k.lathe([(0, 0.77), (0.045, 0.77), (0.045, 0.9), (0.04, 0.9)], (tx_ + 0.22, ty_ + 0.1, 0), 16, 5)
    for j in range(6):
        b = j / 6 * TAU; k.tube([(tx_ + 0.22 + 0.015 * math.cos(b), ty_ + 0.1 + 0.015 * math.sin(b), 0.8), (tx_ + 0.22 + 0.05 * math.cos(b), ty_ + 0.1 + 0.05 * math.sin(b), 1.08)], 0.004, 0, 4)
    for j in range(4): k.cyl(0.012, 0.012, 0.09, (tx_ + 0.1 + 0.03 * j, ty_ - 0.12, 0.78), 4, 8)
for j in range(4):                                              # canvases leaning on the wall
    a = math.radians(250 + j * 12); r_ = 8.1
    k.box((0.9 - 0.1 * j, 0.03, 1.1 - 0.1 * j), (scx + r_ * math.cos(a), scy + r_ * math.sin(a), 0.55 - 0.05 * j), a + math.pi / 2, 6 + j)
k.finish("06_Studio_Fitout", "Portrait_Studio")
place("GreenChair_01", scx, scy, 0.3, math.pi, height=1.0, col="Portrait_Studio")
place("potted_plant_01", scx + 6.5, scy + 4.0, 0, 0, height=1.7, col="Portrait_Studio")
place("side_table_01" if lib("side_table_01") else "ClassicConsole_01", scx - 6.6, scy - 3.0, 0, 0.6, width=1.0, col="Portrait_Studio")

tick('# ---------------- PRIVATE CINEMA')
# ---------------- PRIVATE CINEMA ---------------------------------------------------------------------
ccx, ccy = R["12"][3]
LED = newm("aisle_led", make_emit, (1.0, 0.62, 0.32), 6.0)
k = Kit([M["velvet"], M["gold"], M["screen"], M["stars"], M["velvet_blue"], LEATHER, M["walnut"], LED])
n = 240; cols = []
for i in range(n + 1):
    a = i / n * TAU
    if not angle_clear(a, [door_a], math.radians(17)): cols.append(None); continue
    rr_ = 8.25 - 0.06 * (1 + math.sin(a * 80))
    cols.append([k.bm.verts.new((ccx + rr_ * math.cos(a), ccy + rr_ * math.sin(a), z)) for z in (0.0, 5.9)])
for i in range(n):
    if cols[i] and cols[i + 1]: k._tag([k.bm.faces.new((cols[i][0], cols[i + 1][0], cols[i + 1][1], cols[i][1]))], 0, True)
k.ring(0, 8.4, 5.95, (ccx, ccy, 0), 3, 96)
k.box((6.4, 0.08, 3.6), (S.x, S.y, 2.9), scr_a + math.pi / 2, 2)
uu = Vector((-math.sin(scr_a), math.cos(scr_a), 0))
for zz in (1.02, 4.78): k.box((6.9, 0.18, 0.2), (S.x + toward.x * 0.06, S.y + toward.y * 0.06, zz), scr_a + math.pi / 2, 6)
for side in (-1, 1):
    p_ = S + uu * side * 3.35
    k.box((0.2, 0.18, 3.96), (p_.x + toward.x * 0.06, p_.y + toward.y * 0.06, 2.9), scr_a + math.pi / 2, 6)
    drape(k, tuple((S + uu * side * 3.5 + toward * 0.3).xy), tuple((S + uu * side * 4.6 + toward * 0.3).xy), 0, 5.4, tuple(toward.xy), 0, 0.15, 0.25, 6)
for row, dist in enumerate((3.6, 5.2, 6.8)):
    zr = 0.32 * row
    if row:
        p_ = S + toward * dist
        k.lathe([(5.2 - 0.0, 0), (5.2, zr)], (0, 0, 0), 2, 4) if False else None
        k.box((7.6, 1.6, zr), (p_.x, p_.y, zr / 2), scr_a + math.pi / 2, 4)
        k.box((7.6, 0.04, 0.02), (p_.x + toward.x * -0.8, p_.y + toward.y * -0.8, zr + 0.01), scr_a + math.pi / 2, 7)
    for off in (-2.4, -0.8, 0.8, 2.4):
        p_ = S + toward * dist + uu * off * (1 + 0.06 * row)
        rz_ = math.atan2(toward.x, -toward.y) + math.pi
        recliner(k, p_.x, p_.y, rz_, 5, 6, 7, zr)   # standing on its tier
cin = k.finish("12_Cinema_Fitout", "Private_Cinema")
for o in [o for o in bpy.data.objects if o.name.startswith("12_") and o.type == "LIGHT"]: o.data.energy *= 0.6

tick('# ---------------- SECRET GIFT ROOM')
# ---------------- SECRET GIFT ROOM -------------------------------------------------------------------
cx, cy, hx, hy = inner("09")
PAPER_IVORY = newm("gift_paper_ivory", make_plain, (0.9, 0.86, 0.78), 0.45, 0.0, 0.3)
PAPER_RED = newm("gift_paper_red", make_plain, (0.45, 0.03, 0.06), 0.4, 0.0, 0.4)
PETAL = newm("rose_petal", make_plain, (0.55, 0.015, 0.04), 0.5, 0.0, 0.0, 0.7)
k = Kit([M["velvet"], M["gold"], GLASS_CLEAR, M["marble"], M["flame"], PAPER_IVORY, PETAL, M["leaf"], PAPER_RED, M["porcelain"]])
drape(k, (cx - hx + 0.1, cy + hy - 0.1), (cx + hx - 0.1, cy + hy - 0.1), 0, 4.95, (0, -1), 0, 0.09, 0.3, 4)
drape(k, (cx + hx - 0.1, cy + hy - 0.1), (cx + hx - 0.1, cy - hy + 0.1), 0, 4.95, (-1, 0), 0, 0.09, 0.3, 4)
drape(k, (cx + hx - 0.1, cy - hy + 0.1), (cx - hx + 0.1, cy - hy + 0.1), 0, 4.95, (0, 1), 0, 0.09, 0.3, 4)
k.lathe([(0, 0), (0.62, 0), (0.62, 0.1), (0.5, 0.14), (0.5, 0.2), (0.36, 0.28), (0.3, 0.85), (0.4, 0.92), (0.5, 0.98), (0.52, 1.05), (0, 1.05)], (cx, cy, 0), 48, 3)
for zz in (0.1, 0.92, 1.05): k.torus(0.52 if zz > 0.5 else 0.62, 0.018, (cx, cy, zz), 1, 64, 6)
k.lathe([(0.0, 1.06), (0.44, 1.06), (0.44, 1.1), (0, 1.1)], (cx, cy, 0), 48, 6 + 0 if False else 0)
rose(k, (cx, cy, 1.33), 2.6, 6, 7, 0.75, 0.22, 999)               # the single rose under the dome
for i in range(5):
    a = i / 5 * TAU; k.sphere(0.018, (cx + 0.25 * math.cos(a), cy + 0.25 * math.sin(a), 1.105), 6, (1.6, 1, 0.2), (8, 6))
k.lathe([(0.45, 1.1), (0.45, 1.5), (0.41, 1.72), (0.3, 1.9), (0.15, 1.98), (0, 2.0)], (cx, cy, 0), 48, 2)
k.torus(0.455, 0.02, (cx, cy, 1.11), 1, 64, 6); k.sphere(0.04, (cx, cy, 2.02), 1, segs=(10, 8))
for i in range(140):                                                  # heart of petals
    t = i / 140 * TAU
    hxp = 16 * math.sin(t) ** 3; hyp = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
    k.sphere(0.035, (cx + hxp * 0.1, cy + hyp * 0.1 + 0.3, 0.006), 6, (1.5, 1.0, 0.12), (8, 4))
boxes = [(cx + hx - 0.9, cy + hy - 0.9, 0, 0.6, 0.6, 0.45, 0.2, 8, 1), (cx + hx - 0.95, cy + hy - 0.85, 0.45, 0.4, 0.4, 0.3, 0.6, 5, 1),
         (cx + hx - 1.7, cy + hy - 0.7, 0, 0.45, 0.35, 0.35, -0.3, 5, 8), (cx + hx - 0.9, cy - hy + 0.9, 0, 0.55, 0.55, 0.5, 0.4, 5, 1),
         (cx + hx - 1.6, cy - hy + 0.8, 0, 0.35, 0.35, 0.28, 0.1, 8, 1), (cx - hx + 1.1, cy + hy - 0.8, 0, 0.5, 0.4, 0.4, 0.3, 8, 1)]
for b in boxes: gift_box(k, *b)
for i in range(3):
    for j in range(5):
        a = j / 5 * TAU; corner = [(cx + hx - 1.7, cy), (cx - hx + 1.6, cy - hy + 1.2), (cx, cy - hy + 1.0)][i]
        x, y = corner[0] + 0.3 * math.cos(a), corner[1] + 0.3 * math.sin(a); h_ = 0.18 + 0.07 * ((i + j) % 4)
        k.lathe([(0, 0), (0.035, 0), (0.035, h_), (0.03, h_ + 0.01), (0.004, h_ + 0.01)], (x, y, 0), 12, 9)
        k.sphere(0.012, (x, y, h_ + 0.035), 4, (1, 1, 2.3), (8, 6))
k.finish("09_Gift_Room_Fitout", "Secret_Chamber")
for corner in ((cx + hx - 1.7, cy), (cx - hx + 1.6, cy - hy + 1.2), (cx, cy - hy + 1.0)):
    place("brass_candleholders", corner[0] + 0.5, corner[1] + 0.2, 0, 0, height=0.45, col="Secret_Chamber")
for o in [o for o in bpy.data.objects if o.name.startswith("09_") and o.type == "LIGHT"]:
    if "Gift_Spot" in o.name: o.data.energy = 650; o.data.spot_size = math.radians(24)
    elif "Candles" in o.name: o.data.energy = 28
    else: o.data.energy = 60

tick('# ---------------- OBSERVATORY')
# ---------------- OBSERVATORY AND TERRACE ------------------------------------------------------------
ox, oy = R["13"][3]
k = Kit([M["brass"], M["walnut"], M["gold"], M["iron"], GLASS_CLEAR, M["velvet_blue"]])
k.lathe([(0, 0.4), (3.0, 0.4), (3.0, 0.0)], (ox, oy, 0), 64, 1); k.torus(3.0, 0.045, (ox, oy, 0.4), 2, 96, 6)
for rr_ in (4.4, 5.6, 6.8): k.ring(rr_, rr_ + 0.05, 0.006, (ox, oy, 0), 2, 128)
top = Vector((ox, oy, 1.55))
for i in range(3):                                                    # tripod with a spreader
    a = i / 3 * TAU; foot = Vector((ox + 0.85 * math.cos(a), oy + 0.85 * math.sin(a), 0.4))
    k.tube([top, foot], 0.03, 1, 8); k.tube([top.lerp(foot, 0.6), Vector((ox, oy, 0.95))], 0.012, 0, 6); k.sphere(0.04, foot, 0, segs=(8, 6))
k.lathe([(0, 1.5), (0.14, 1.5), (0.12, 1.7), (0, 1.75)], (ox, oy, 0), 16, 0)                    # equatorial head
d = Vector((0.45, 0.25, 0.86)).normalized(); pivot = Vector((ox, oy, 1.85))
k.tube([pivot - d * 1.3, pivot + d * 1.7], 0.15, 0, 20, 0.12)                                    # brass tube with rings
for t in (-1.2, -0.4, 0.5, 1.3, 1.68): k.tube([pivot + d * (t - 0.03), pivot + d * (t + 0.03)], 0.16 - 0.012 * t, 2, 20)
k.tube([pivot + d * 1.7, pivot + d * 1.85], 0.15, 4, 20)
k.tube([pivot - d * 1.3, pivot - d * 1.55], 0.05, 3, 10); k.tube([pivot - d * 1.55, pivot - d * 1.62], 0.07, 0, 10)
side = d.cross(Vector((0, 0, 1))).normalized() * 0.2
k.tube([pivot + side - d * 0.4, pivot + side + d * 0.5], 0.03, 0, 10)
k.tube([pivot - d * 0.2, pivot - d * 0.2 - Vector((0, 0, 0.35))], 0.02, 3, 8)
k.sphere(0.06, pivot - d * 0.2 - Vector((0, 0, 0.4)), 3, segs=(10, 8))
gx_, gy_ = ox - 4.2, oy - 2.2                                                                      # celestial globe on a stand
k.lathe([(0, 0), (0.25, 0), (0.08, 0.1), (0.05, 0.8), (0, 0.8)], (gx_, gy_, 0), 16, 1)
k.sphere(0.32, (gx_, gy_, 1.12), 5, segs=(24, 16)); k.torus(0.36, 0.012, (gx_, gy_, 1.12), 0, 48, 6)
k.finish("13_Observatory_Fitout", "Walls")
place("vintage_binocular", ox - 3.6, oy + 2.4, 0.75, 0.4, width=0.25, col="Walls")
place("round_wooden_table_01", ox - 3.6, oy + 2.4, 0, 0, height=0.74, col="Walls")
place("ArmChair_01", ox - 2.6, oy + 3.6, 0, math.radians(210), height=1.0, col="Walls")
for x in (-9, 9): place("vintage_day_bed", x, 60.5, 0, 0, width=2.0, col="04_GARDENS_LAKE")
for x in (-14, 14): place("potted_plant_01", x, 61.5, 0, 0, height=1.6, col="04_GARDENS_LAKE")

tick('# ---------------- ROTUNDA extras')
# ---------------- ROTUNDA extras: animated fountain water, a cool moonlight shaft ----------------------
fw = M["fountain_water"]; nt_f, p_f = shader(fw)
si(p_f, "Base Color", (0.55, 0.75, 0.85, 1)); si(p_f, "Roughness", 0.05); si(p_f, "Transmission Weight", 0.6)
si(p_f, "Emission Color", (0.45, 0.8, 1.0, 1)); si(p_f, "Emission Strength", 0.5)
nz = nt_f.nodes.new("ShaderNodeTexNoise"); si(nz, "Scale", 6.0); nz.noise_dimensions = "4D"
nt_f.links.new(coords(nt_f), nz.inputs["Vector"])
drv = nz.inputs["W"].driver_add("default_value").driver; drv.expression = "frame / 24"
bump(nt_f, p_f, nz.outputs["Fac"], 0.35, 0.05)
for o in bpy.data.objects:
    if o.name.startswith("02_Oculus_Light"):
        o.data.color = (0.75, 0.84, 1.0); o.data.energy = 6500
vol = bpy.data.materials.new("Rotunda_Haze"); vol.use_nodes = True; vt = vol.node_tree; vt.nodes.clear()
vo_ = vt.nodes.new("ShaderNodeOutputMaterial"); sc = vt.nodes.new("ShaderNodeVolumeScatter"); si(sc, "Density", 0.004); si(sc, "Anisotropy", 0.6)
vt.links.new(sc.outputs["Volume"], vo_.inputs["Volume"])
kv = Kit([vol]); kv.cyl(15.3, 15.3, 29.0, (0, 0, 0.05), 0, 48, False)
haze = kv.finish("02_Light_Shaft_Volume", "07_LIGHTING"); haze["preview_optional"] = True; PLAN_HIDE.append(haze); AERIAL_HIDE.append(haze)


# =====================================================================================================
# EXTERIOR: trees and lamps from the CC0 library, Ulaanbaatar valley lights, mountains moved back
# =====================================================================================================
jac = lib("jacaranda_tree")
if jac:                                                             # the jacaranda's blossom turned to cherry-blossom pink
    for o in jac[0].all_objects:
        for slot in getattr(o, "material_slots", []):
            m = slot.material
            if m and m.use_nodes and any(w in m.name.lower() for w in ("flower", "blossom", "petal", "leaves", "leaf")):
                p = m.node_tree.nodes.get("Principled BSDF")
                if p and "flower" in m.name.lower() or (p and "blossom" in m.name.lower()):
                    hs = m.node_tree.nodes.new("ShaderNodeHueSaturation"); si(hs, "Hue", 0.62); si(hs, "Saturation", 0.75); si(hs, "Value", 1.15)
                    src = p.inputs["Base Color"].links[0].from_socket if p.inputs["Base Color"].is_linked else None
                    if src: m.node_tree.links.new(src, hs.inputs["Color"]); m.node_tree.links.new(hs.outputs["Color"], p.inputs["Base Color"])
    print("JACARANDA_MATERIALS", sorted({s.material.name for o in jac[0].all_objects for s in getattr(o, "material_slots", []) if s.material}))
near = [o for o in bpy.data.objects if o.name.startswith("Tree") and o.type == "MESH" and math.hypot(o.location.x, o.location.y) < 95]
tree_spots = [(o.location.x, o.location.y, o.scale.x, o.data.name.startswith("KIT_Tree_sakura")) for o in near]
drop_objects(near)
for x, y, s, sak in tree_spots:
    if sak and jac: place("jacaranda_tree", x, y, 0, rng.uniform(0, TAU), height=7.5 * s, col="04_GARDENS_LAKE")
    else: place(rng.choice(("shrub_01", "shrub_02")), x, y, 0, rng.uniform(0, TAU), height=3.2 * s, col="04_GARDENS_LAKE")
tick('lamps = [o for o')
lamps = [o for o in bpy.data.objects if o.name.startswith("Lamp_Post") and o.type == "MESH"]
lamp_spots = [(o.location.x, o.location.y) for o in lamps]; drop_objects(lamps)
for x, y in lamp_spots:
    place("street_lamp_02", x, y, 0, 0, height=4.2, col="04_GARDENS_LAKE")
for o in [o for o in bpy.data.objects if o.name.startswith("Lamp_Light")]:
    o.location.z = 3.9; o.data.energy = 90; o.data.color = (1.0, 0.72, 0.45)

# (no city skyline: the concept is the palace in nature; stage 3 mountains, lake and ground are kept)
city_n = 0


# =====================================================================================================
# sky, exposure and bloom tuned down
# =====================================================================================================
tick('hdr = glob.glob')
hdr = glob.glob(os.path.join(ASSET_DIR, "hdris", "kloppenheim_02_puresky", "*.hdr"))
if hdr:
    wn = world.node_tree; env = wn.nodes.new("ShaderNodeTexEnvironment"); env.image = bpy.data.images.load(hdr[0], check_existing=True)
    mpw = wn.nodes.new("ShaderNodeMapping"); mpw.inputs["Rotation"].default_value = (0, 0, math.radians(200))
    tcw = wn.nodes.new("ShaderNodeTexCoord"); wn.links.new(tcw.outputs["Generated"], mpw.inputs["Vector"]); wn.links.new(mpw.outputs["Vector"], env.inputs["Vector"])
    hs = wn.nodes.new("ShaderNodeHueSaturation"); si(hs, "Value", 0.55); si(hs, "Saturation", 0.9)
    wn.links.new(env.outputs["Color"], hs.inputs["Color"])
    bg_sky = min([n for n in wn.nodes if n.type == "BACKGROUND"], key=lambda n: n.inputs["Strength"].default_value)   # the sky (stars are the brighter one)
    wn.links.new(hs.outputs["Color"], bg_sky.inputs["Color"]); bg_sky.inputs["Strength"].default_value = 0.6
sun.data.energy = 0.9
scene.view_settings.exposure = -0.25
for o in bpy.data.objects:
    if o.type == "LIGHT" and "Uplight" in o.name: o.data.energy = 180
try:
    ng = scene.compositing_node_group if hasattr(scene, "compositing_node_group") else scene.node_tree
    for g in [n for n in ng.nodes if n.bl_idname == "CompositorNodeGlare"]:
        for attr, val in (("threshold", 2.0), ("mix", -0.8), ("size", 6)):
            try: setattr(g, attr, val)
            except Exception: pass
        si(g, "Threshold", 2.0); si(g, "Strength", 0.22); si(g, "Size", 0.45)
except Exception as e:
    print("GLARE_TUNE_SKIPPED", e)
ee.taa_render_samples = 32
# (low-spec preview settings live in render_qa.py; the master keeps every light and effect)
try: ee.use_volumetric_shadows = True; ee.volumetric_tile_size = "8"
except Exception: pass

# hide the asset library and keep it out of renders (instances still render)
bpy.context.view_layer.layer_collection.children["ASSET_LIBRARY"].exclude = True

tick('# ---------------- LIGHTING: probes, rotunda cove light')
# Root causes of the dark interiors (Phase 1 diagnosis): no light probes at all, so sealed rooms got no
# indirect light; the rotunda's only strong source is the cool oculus, and nothing lit the dome.
# Fix the cause, not the exposure: one irradiance volume per interior room (baked by bake_lighting.py),
# a reflection sphere in the rotunda, a warm architectural cove ring on the drum cornice, and the
# coffered dome in a lit deep blue instead of near-black.
def probe(kind, name, loc, scale):
    pd = bpy.data.lightprobes.new(name, kind)
    o = bpy.data.objects.new(name, pd); COL["07_LIGHTING"].objects.link(o); o.location = loc; o.scale = scale
    return o
for rid, nm, shape, ctr, size, height, *_ in ROOMS:
    if height <= 0: continue                                   # open-air rooms are lit by the world
    sx, sy = (size, size) if shape == "round" else size
    gv = probe("VOLUME", f"{rid}_Irradiance", (ctr[0], ctr[1], height / 2), (sx / 2 - WALL, sy / 2 - WALL, height / 2 - 0.05))
    gv.data.resolution_x, gv.data.resolution_y, gv.data.resolution_z = (max(4, min(12, round(s_ / 2.5))) for s_ in (sx, sy, height))
probe("SPHERE", "02_Reflection", (0, 0, 2.2), (1, 1, 1)).data.influence_distance = 15.5
dm = M["dome_inner"]; _, p_d = shader(dm); si(p_d, "Base Color", (0.07, 0.12, 0.34, 1)); si(p_d, "Roughness", 0.45)
# cove ring between the columns, aimed at the coffers. Height comes from the real surface below (now the gallery
# floor): a fixed 12.4 m put every light 6 cm under the 02_Decor ledge, so none reached the dome (ray cast, Phase 1).
WALL_IN_02 = R["02"][4] / 2 - WALL
# upper gallery carried by the colonnade (Altes Museum logic): the crown band is its entablature, the slab spans
# to the wall, a balustrade guards its edge, and the cove lights hide behind that balustrade
kg = Kit([M["marble"], M["gold"]])
kg.band(12.85, WALL_IN_02, 12.5, 12.85, mi=0, steps=128)
kg.torus(12.86, 0.05, (0, 0, 12.5), 1, 128, 6)
kg.finish("02_Gallery_Slab", "Grand_Rotunda")
balustrade_ring((0, 0), 13.1, 12.85, (), "Grand_Rotunda")
_ang = list(scene["rotunda_column_angles"])
bpy.context.view_layer.update(); _dg = bpy.context.evaluated_depsgraph_get()
for i in range(len(_ang)):
    a_n = _ang[(i + 1) % len(_ang)] + (TAU if i == len(_ang) - 1 else 0.0)
    a = (_ang[i] + a_n) / 2; cx_, cy_ = 14.2 * math.cos(a), 14.2 * math.sin(a)
    ok_, top_, *_r = scene.ray_cast(_dg, Vector((cx_, cy_, 16.5)), Vector((0, 0, -1)), distance=10)
    z_ = (top_.z + 0.3) if ok_ and top_.z > 9 else 13.2
    light("SPOT", f"02_Cove_{i:02d}", (cx_, cy_, z_), 650, (1.0, 0.8, 0.58), 0.4,
          False, (4.0 * math.cos(a), 4.0 * math.sin(a), 17.5), 70, 0.9)
    if i == 0: print("COVE_HEIGHT", round(z_, 2), "ledge" if ok_ else "fallback", flush=True)
# blueprint kit, scale figures and labels never belong in a beauty render or an export
bpy.data.collections["00_BLUEPRINT_REFERENCES"].hide_render = True

# =====================================================================================================
# QA cameras: three angles per main room, close-ups, exterior; asset sheet
# =====================================================================================================
tick("anchors")
def anchor(name, loc, rz=0.0, kind="seat", room=None, **props):
    e = bpy.data.objects.new(name, None); e.empty_display_type = "ARROWS"; e.empty_display_size = 0.4
    COL["09_INTERACTION_ANCHORS"].objects.link(e); e.location = loc; e.rotation_euler.z = rz
    e["kind"] = kind; e["room"] = room or ""
    for k_, v_ in props.items(): e[k_] = v_
    return e
anchor("SPAWN_Main_Approach", (0, -46, 0), math.pi / 2, "spawn", "00", facing="north")
for rid_, r_ in R.items():
    anchor(f"SPAWN_{rid_}", (r_[3][0], r_[3][1] - (3.0 if rid_ == "02" else 0.0), 0), math.pi / 2, "spawn", rid_)
bcx, bcy = R["07"][3]
anchor("DANCE_Center", (bcx, bcy, 0), 0, "dance", "07"); anchor("DANCE_A", (bcx - 0.45, bcy, 0), 0, "dance", "07"); anchor("DANCE_B", (bcx + 0.45, bcy, 0), math.pi, "dance", "07")
_bx, _by, _bhx, _bhy = inner("07"); _px, _py, _pr = _bx + _bhx - 5.0 - 3.2, _by + 3.2, math.radians(-60)
_rot = lambda lx, ly: (lx * math.cos(_pr) - ly * math.sin(_pr), lx * math.sin(_pr) + ly * math.cos(_pr))
_b = _rot(0, 0.72); _k = _rot(0, 0.22)
anchor("PIANO_Bench", (_px + _b[0], _py + _b[1], 0.45), _pr - math.pi / 2, "seat", "07", seat="piano",
       contact_hands=str([round(_px + _k[0], 3), round(_py + _k[1], 3), 0.76]))
for ti_, (tx_, ty_) in enumerate(tables):
    anchor(f"DINE_Table_{ti_ + 1:02d}", (tx_, ty_, 0.77), 0, "dine_table", "08")
    for ci_ in range(4):
        a_ = ci_ / 4 * TAU + math.pi / 4
        anchor(f"SEAT_Dine_{ti_ + 1:02d}_{ci_ + 1}", (tx_ + 1.25 * math.cos(a_), ty_ + 1.25 * math.sin(a_), 0.47), a_ + math.pi, "seat", "08", table=f"DINE_Table_{ti_ + 1:02d}")
for row_, dist_ in enumerate((3.6, 5.2, 6.8)):
    for si_, off_ in enumerate((-2.4, -0.8, 0.8, 2.4)):
        p_ = S + toward * dist_ + uu * off_ * (1 + 0.06 * row_)
        anchor(f"SEAT_Cinema_R{row_ + 1}_{si_ + 1}", (p_.x, p_.y, 0.32 * row_ + 0.45), math.atan2(-toward.y, -toward.x), "seat", "12")
anchor("PORTRAIT_Dais", (scx, scy, 0.3), math.pi, "portrait", "06")
for i_, a_ in enumerate((math.radians(60), math.radians(130), math.radians(200))):
    anchor(f"PORTRAIT_Easel_{i_ + 1}", (scx + 5.0 * math.cos(a_), scy + 5.0 * math.sin(a_), 0), a_ + math.pi, "portrait_easel", "06")
anchor("GIFT_Pedestal", (R["09"][3][0], R["09"][3][1], 1.1), 0, "gift", "09")
k = Kit([M["marble"], M["gold"], M["marble_dark"], M["walnut"], M["book_page"], M["velvet"]])
for i_, deg in enumerate((70, 90, 110)):
    a_ = math.radians(deg); x_, y_ = 9.6 * math.cos(a_), 9.6 * math.sin(a_)
    plinth(k, x_, y_, 1.1, 0.8, 2, 1)
    anchor(f"SCULPTURE_{i_ + 1:02d}", (x_, y_, 1.1), a_ + math.pi, "sculpture", "02", top_size=0.8, max_height=1.6)
lx_, ly_ = R["09"][3][0] - 2.2, R["09"][3][1]
k.lathe([(0, 0), (0.28, 0), (0.28, 0.04), (0.06, 0.1), (0.05, 0.95), (0.1, 1.0), (0, 1.0)], (lx_, ly_, 0), 16, 3)
k.box((0.55, 0.42, 0.04), (lx_, ly_, 1.06), 0, 3); k.box((0.62, 0.05, 0.05), (lx_ - 0.21, ly_, 1.1), math.pi / 2, 1)
k.box((0.3, 0.21, 0.004), (lx_ + 0.02, ly_, 1.085), 0.08, 4)
k.finish("09_Letter_Lectern", "Secret_Chamber")
anchor("LOVE_LETTER", (lx_ + 0.02, ly_, 1.09), math.pi, "letter", "09", read_from="west")
anchor("LOVE_LETTER_Reader", (lx_ - 0.7, ly_, 0), 0, "letter_reader", "09")
anchor("TELESCOPE_Eyepiece", tuple(Vector((ox, oy, 1.85)) - Vector((0.45, 0.25, 0.86)).normalized() * 1.6), 0, "telescope", "13")
for x_ in (-9, 9): anchor(f"SEAT_Terrace_{'W' if x_ < 0 else 'E'}", (x_, 60.5, 0.45), math.pi / 2, "seat", "10")
for n_, (rid_, at_, d_, w_, H_) in enumerate(DOOR_INFO):
    anchor(f"DOOR_{rid_}_{n_ + 1:02d}", (at_.x, at_.y, 0), math.atan2(d_.y, d_.x), "doorway", rid_, width=round(w_, 2), height=round(H_, 2))
anchor("STAIRS_Front_Bottom", (0, -42.5, -0.81), math.pi / 2, "stairs", "00", top="STAIRS_Front_Top", steps=5)
anchor("STAIRS_Front_Top", (0, -37.5, 0.0), math.pi / 2, "stairs", "00")
for i_ in range(8):
    a_ = i_ / 8 * TAU
    anchor(f"FOUNTAIN_Rim_{i_ + 1}", (4.55 * math.cos(a_), 4.55 * math.sin(a_), 0.9), a_, "seat", "02", seat="fountain_rim")
for o_ in [o for o in bpy.data.objects if o.type == "EMPTY" and o.instance_collection and o.instance_collection.name in ("LIB_Sofa_01", "LIB_sofa_02", "LIB_Ottoman_01", "LIB_vintage_day_bed", "LIB_GreenChair_01", "LIB_ArmChair_01")]:
    if o_.location.z > 0.5 or abs(o_.location.y + 320) < 60: continue
    n_seats = 2 if "ofa" in o_.instance_collection.name or "day_bed" in o_.instance_collection.name else 1
    fwd = Vector((-math.sin(o_.rotation_euler.z), math.cos(o_.rotation_euler.z), 0)); side = Vector((math.cos(o_.rotation_euler.z), math.sin(o_.rotation_euler.z), 0))
    for k_ in range(n_seats):
        p_ = Vector(o_.location) + side * ((k_ - (n_seats - 1) / 2) * 0.62) + fwd * 0.08
        anchor(f"SEAT_{o_.instance_collection.name[4:]}_{o_.name[-3:]}_{k_ + 1}", (p_.x, p_.y, 0.45 + (0.3 if "GreenChair" in o_.instance_collection.name else 0)), math.atan2(fwd.y, fwd.x), "seat", "", furniture=o_.instance_collection.name[4:])
gx_, gy_ = R["11"][3]
for i_ in range(4):
    a_ = (i_ + 0.5) / 4 * TAU; p_ = Vector((gx_ + 6.0 * math.cos(a_), gy_ + 6.0 * math.sin(a_), 0.45))
    anchor(f"SEAT_Garden_Bench_{i_ + 1}", tuple(p_), a_ + math.pi, "seat", "11")
anchor("PORTRAIT_Model_Seat", (scx, scy, 0.75), math.pi, "portrait_model", "06", date="portrait")
for i_, a_ in enumerate((math.radians(60), math.radians(130), math.radians(200))):
    ex_, ey_ = scx + 5.0 * math.cos(a_), scy + 5.0 * math.sin(a_); face_ = math.atan2(scy - ey_, scx - ex_)
    pp_ = Vector((ex_, ey_, 0)) - Vector((math.cos(face_), math.sin(face_), 0)) * 0.75
    anchor(f"PORTRAIT_Painter_{i_ + 1}", tuple(pp_), face_, "portrait_painter", "06", easel=f"PORTRAIT_Easel_{i_ + 1}", date="portrait")

def L(name, pos, tgt, lens): return look(name, pos, tgt, lens)
def L(name, pos, tgt, lens): return look(name, pos, tgt, lens)
cams = [
    ("x_hero", L("CAM_X_Hero", (86, -98, 34), (0, 8, 6), 28)),
    ("x_front", L("CAM_X_Front", (0, -71, 1.7), (0, -36, 8.5), 22)),
    ("x_garden", L("CAM_X_Garden", (-52, -30, 2.0), (-20, 5, 6), 20)),
    ("x_lake_terrace", L("CAM_X_Lake", (2, 63.0, 1.7), (0, 200, 18), 24)),
    ("rotunda_1", L("CAM_R1", (0.6, -12.4, 1.7), (0, 4, 8.5), 15)),
    ("rotunda_2", L("CAM_R2", (9.5, 6.5, 1.7), (-4, -3, 4), 17)),
    ("rotunda_3", L("CAM_R3", (0, -6, 1.2), (0, 0, 24), 14)),
    ("gallery_1", L("CAM_G1", (-26.2, -3.6, 1.7), (-45, 1.8, 2.7), 16)),
    ("gallery_2", L("CAM_G2", (-46.5, 4.0, 1.7), (-30, -3, 2.2), 18)),
    ("gallery_3", L("CAM_G3", (-37, -2.0, 1.6), (-37, 6.4, 2.9), 24)),
    ("ballroom_1", L("CAM_B1", (-11.5, 26.6, 1.7), (6, 41, 4.5), 16)),
    ("ballroom_2", L("CAM_B2", (10.5, 43.0, 2.4), (-8, 30, 3.5), 17)),
    ("ballroom_3", L("CAM_B3", (3.5, 33.5, 1.3), (8.3, 38.2, 0.9), 28)),
    ("restaurant_1", L("CAM_D1", (-24.4, -37.6, 1.7), (-44, -24, 1.4), 16)),
    ("restaurant_2", L("CAM_D2", (-46.5, -23.5, 1.7), (-30, -34, 1.2), 18)),
    ("restaurant_3", L("CAM_D3", (-30.6, -32.4, 1.25), (-29.5, -33.8, 0.8), 30)),
    ("cinema_1", L("CAM_C1", tuple(S + toward * 8.0 + Vector((0, 0, 1.9))), (S.x, S.y, 2.6), 16)),
    ("cinema_2", L("CAM_C2", tuple(S + toward * 2.2 + uu * 3.0 + Vector((0, 0, 1.6))), tuple(S + toward * 6.5 + Vector((0, 0, 0.8))), 18)),
    ("gift_1", L("CAM_F1", (27.2, -31.5, 1.7), (37, -25.5, 1.0), 16)),
    ("gift_2", L("CAM_F2", (34 + 1.3, -28 - 1.0, 1.45), (34, -27.7, 1.35), 40)),
    ("gift_3", L("CAM_F3", (39.5, -24.5, 1.6), (31, -30, 0.8), 18)),
    ("studio_1", L("CAM_S1", (scx + 6.0, scy - 4.5, 1.7), (scx - 1, scy + 1, 1.3), 16)),
    ("studio_2", L("CAM_S2", (scx - 1.5, scy - 1.0, 1.4), (scx + 2.5 * math.cos(math.radians(60)) + 1.0, scy + 4.5, 1.2), 22)),
    ("observatory_1", L("CAM_O1", (ox - 5.5, oy - 4.5, 1.7), (ox, oy, 2.2), 18)),
    ("closeup_capital", L("CAM_K1", (11.2, -4.8, 9.5), (12.9, -5.3, 11.3), 35)),
    ("closeup_piano", L("CAM_K2", (sx0 - 5.4, cy + 4.6, 1.6), (sx0 - 3.2, cy + 3.2, 0.9), 35)),
    ("entrance_1", L("CAM_E1", (0, -32.8, 1.7), (0, -24, 4), 16)),
]
EXTRA_RENDERS.clear()
HIDE_ALL = list(LABELS) + FIGS
for name, c in cams:
    EXTRA_RENDERS.append((f"v2_{name}.png", c, 1280, 720, HIDE_ALL))

# asset sheet: one of every imported model in a row, for review
sheet_x = KIT_ORIGIN.x + 200; i_ = 0
for aid in sorted(k_ for k_, v in LIB.items() if v):
    sz = size_of(aid); s = 1.6 / max(sz.x, sz.y, sz.z, 1e-6) if max(sz.x, sz.y, sz.z) > 2.5 else 1.0
    place(aid, sheet_x + (i_ % 8) * 3.2, KIT_ORIGIN.y + (i_ // 8) * 3.2, 0, 0.5, scale=s, col="00_BLUEPRINT_REFERENCES"); i_ += 1
sheet_cam = L("CAM_Asset_Sheet", (sheet_x + 11, KIT_ORIGIN.y - 9, 9), (sheet_x + 11, KIT_ORIGIN.y + 6, 0), 24)
sheet_cam.data.clip_end = 60
light("SUN", "Sheet_Sun", (sheet_x, KIT_ORIGIN.y, 20), 0.0)
EXTRA_RENDERS.append(("v2_asset_sheet.png", sheet_cam, 1600, 900, HIDE_ALL))
print("STAGE4_OK removed", removed, "assets", sum(1 for v in LIB.values() if v), "missing", [k_ for k_, v in LIB.items() if not v], "city", city_n, "lights", len(LIGHTS))

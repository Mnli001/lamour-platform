"""
Stage 2: ARCHITECTURE. Run by build_blockout.py after the blockout (shares its scene and helpers).
Kit pieces: Corinthian column, baluster, stepped entablature, arched window. They are placed as linked
duplicates (one mesh, many objects), so the web version can later turn them into GPU instances.
Also: entrance portico with pediment, gold dome ribs and lantern, roof parapets, warm-lit windows, dusk light.
"""

M["glass"] = mat("Window_Glow", (0.9, 0.7, 0.4), 0.2, emit=(1.0, 0.72, 0.38))
M["glass"].node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 6.0
KIT_ORIGIN = Vector((0, -320, 0))          # kit sheet, far from the site
ROOF = []                                    # hidden in the plan view (it would cover the rooms)

def linked(src, name, loc, rot_z=0.0, col="Columns", scale=None):
    ob = bpy.data.objects.new(name, src.data); COL[col].objects.link(ob)
    ob.location = loc; ob.rotation_euler.z = rot_z
    if scale: ob.scale = scale
    return ob

def lathe(name, profile, steps=24, col="00_BLUEPRINT_REFERENCES", material=None):
    """solid of revolution from (radius, z) points around Z"""
    bm = bmesh.new()
    verts = [bm.verts.new((r, 0, z)) for r, z in profile]
    edges = [bm.edges.new((verts[i], verts[i + 1])) for i in range(len(verts) - 1)]
    bmesh.ops.spin(bm, geom=verts + edges, cent=(0, 0, 0), axis=(0, 0, 1), angle=math.tau, steps=steps, use_duplicate=False)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    return mesh_obj(name, bm, col, material or M["marble"])

def box(name, size, loc, material, col, rot_z=0.0):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    ob = mesh_obj(name, bm, col, material); ob.location = loc; ob.rotation_euler.z = rot_z
    return ob

# ---------------------------------------------------------------- kit: Corinthian column (any height)
COLUMN_MESHES = {}
def column_mesh(h, r=0.45):
    key = (round(h, 2), round(r, 2))
    if key in COLUMN_MESHES: return COLUMN_MESHES[key]
    k = r / 0.45
    base = [(0, 0), (0.75 * k, 0), (0.75 * k, 0.22 * k), (0.62 * k, 0.26 * k), (0.62 * k, 0.38 * k), (0.52 * k, 0.44 * k)]
    cap_h = 1.1 * k
    shaft_top = h - cap_h - 0.18 * k
    shaft = [(r, 0.5 * k), (r * 0.98, shaft_top * 0.35), (r * 0.86, shaft_top)]
    # bell of the capital, flaring out to the abacus
    bell = [(r * 0.92, shaft_top + 0.06 * k), (r * 0.9, shaft_top + 0.12 * k), (r * 1.05, shaft_top + 0.55 * k), (r * 1.35, shaft_top + cap_h), (0, shaft_top + cap_h)]
    ob = lathe(f"KIT_Column_Corinthian_{h:g}m", base + shaft + bell, 24)
    # acanthus leaves: two rows of curled lobes round the bell
    bm = bmesh.new(); bm.from_mesh(ob.data)
    for row, (zf, rad, n) in enumerate(((0.3, 1.02, 8), (0.62, 1.18, 8))):
        for i in range(n):
            a = (i + 0.5 * row) / n * math.tau
            leaf = bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=6, radius=0.22 * k)["verts"]
            bmesh.ops.scale(bm, vec=(0.55, 0.9, 1.25), verts=leaf)
            bmesh.ops.rotate(bm, verts=leaf, cent=(0, 0, 0), matrix=__import__("mathutils").Matrix.Rotation(a, 3, "Z"))
            bmesh.ops.translate(bm, vec=(math.cos(a) * r * rad, math.sin(a) * r * rad, shaft_top + cap_h * zf), verts=leaf)
    # abacus (square block on top) with a gold band below it
    ab = bmesh.ops.create_cube(bm, size=1.0)["verts"]
    bmesh.ops.scale(bm, vec=(2.9 * r, 2.9 * r, 0.18 * k), verts=ab); bmesh.ops.translate(bm, vec=(0, 0, h - 0.09 * k), verts=ab)
    bm.to_mesh(ob.data); bm.free()
    COLUMN_MESHES[key] = ob
    put(ob, "00_BLUEPRINT_REFERENCES")
    return ob

def place_column(x, y, h, r=0.45, rot=0.0, col="Columns"):
    return linked(column_mesh(h, r), "Column", (x, y, 0), rot, col)

# ---------------------------------------------------------------- kit: baluster and balustrade
BALUSTER = lathe("KIT_Baluster", [(0, 0), (0.09, 0), (0.09, 0.05), (0.06, 0.09), (0.11, 0.3), (0.13, 0.38), (0.07, 0.6),
                                  (0.05, 0.66), (0.08, 0.7), (0.08, 0.74), (0, 0.74)], 12)
RAIL_H, BAL_STEP = 0.95, 0.42

def balustrade(a, b, z, col="Roof_Domes"):
    """a run of balusters between plinth and rail, from point a to b (XY) at height z"""
    a, b = Vector(a), Vector(b); d = b - a; L = d.length
    if L < 0.8: return
    ang, mid = math.atan2(d.y, d.x), (a + b) / 2
    out = [box("Balustrade_Plinth", (L, 0.36, 0.12), (mid.x, mid.y, z + 0.06), M["marble"], col, ang),
           box("Balustrade_Rail", (L, 0.34, 0.11), (mid.x, mid.y, z + RAIL_H - 0.05), M["marble"], col, ang)]
    n = max(1, int(L / BAL_STEP))
    for i in range(n):
        p = a + d * ((i + 0.5) / n)
        out.append(linked(BALUSTER, "Baluster", (p.x, p.y, z + 0.12), 0, col, scale=(1, 1, 1.05)))
    ROOF.extend(out)

def balustrade_ring(c, radius, z, gaps=(), col="Roof_Domes"):
    segs = max(16, int(math.tau * radius / 2.5))
    for i in range(segs):
        a0, a1 = i / segs * math.tau, (i + 1) / segs * math.tau
        mid = (a0 + a1) / 2
        if any(abs(((mid - g + math.pi) % math.tau) - math.pi) < 0.18 for g in gaps): continue
        balustrade((c[0] + radius * math.cos(a0), c[1] + radius * math.sin(a0)), (c[0] + radius * math.cos(a1), c[1] + radius * math.sin(a1)), z, col)

# ---------------------------------------------------------------- kit: stepped entablature (architrave, frieze, cornice)
TIERS = [(0.15, 0.55, "marble"), (0.08, 0.6, "gold"), (0.55, 0.32, "marble"), (0.38, 0.22, "marble")]
ENT_H = sum(t[1] for t in TIERS)

def entablature(r, z0):
    """mouldings round the top of a room's walls; they also close the room as its ceiling"""
    rid, name, kind, (cx, cy), size, h = r[:6]
    z, out = z0, []
    for i, (proj, th, m) in enumerate(TIERS):
        if kind == "round":
            bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=64, radius1=size / 2 + proj, radius2=size / 2 + proj, depth=th)
            bmesh.ops.translate(bm, vec=(cx, cy, z + th / 2), verts=bm.verts)
            out.append(mesh_obj(f"{rid}_Entablature_{i}", bm, "Roof_Domes", M[m]))
        else:
            out.append(box(f"{rid}_Entablature_{i}", (size[0] + 2 * proj, size[1] + 2 * proj, th), (cx, cy, z + th / 2), M[m], "Roof_Domes"))
        z += th
    ROOF.extend(out)
    return z

# ---------------------------------------------------------------- kit: arched window (cutter, glass, keystone, sill)
def window_cutter_verts(bm, w, h_rect, depth):
    v = bmesh.ops.create_cube(bm, size=1.0)["verts"]
    bmesh.ops.scale(bm, vec=(depth, w, h_rect), verts=v); bmesh.ops.translate(bm, vec=(0, 0, h_rect / 2), verts=v)
    arch = bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=w / 2, radius2=w / 2, depth=depth)["verts"]
    bmesh.ops.rotate(bm, verts=arch, cent=(0, 0, 0), matrix=__import__("mathutils").Matrix.Rotation(math.pi / 2, 3, "Y"))
    bmesh.ops.translate(bm, vec=(0, 0, h_rect), verts=arch)
    return v + arch

def windows_for(r, wall_ob, sill, w, h_rect, spacing):
    """cut arched windows all round a room's outside wall (clear of doors), with glow panes, sills, keystones"""
    rid, name, kind, (cx, cy), size, h = r[:6]
    spots = []   # (point on the wall, outward normal)
    if rid == "02" and "rotunda_column_angles" in bpy.context.scene:
        ang = list(bpy.context.scene["rotunda_column_angles"])     # centred on the bays, so windows follow the columns
        for i, a0 in enumerate(ang):
            a1 = ang[(i + 1) % len(ang)] + (math.tau if i == len(ang) - 1 else 0.0); a = (a0 + a1) / 2
            nrm = Vector((math.cos(a), math.sin(a))); spots.append((Vector((cx, cy)) + nrm * (size / 2), nrm))
    elif kind == "round":
        n = max(6, int(math.pi * size / spacing))
        for i in range(n):
            a = (i + 0.5) / n * math.tau; nrm = Vector((math.cos(a), math.sin(a)))
            spots.append((Vector((cx, cy)) + nrm * (size / 2), nrm))
    else:
        hx, hy = size[0] / 2, size[1] / 2
        for nrm, half_len, along, off in ((Vector((0, 1)), hx, Vector((1, 0)), hy), (Vector((0, -1)), hx, Vector((1, 0)), hy),
                                          (Vector((1, 0)), hy, Vector((0, 1)), hx), (Vector((-1, 0)), hy, Vector((0, 1)), hx)):
            n = int((2 * half_len - 3) / spacing)
            for i in range(n):
                t = -half_len + 1.5 + spacing * (i + 0.5) + ((2 * half_len - 3) - n * spacing) / 2
                spots.append((Vector((cx, cy)) + nrm * off + along * t, nrm))
    if sill < 6.0:   # windows low enough to meet a door keep clear of it (a clerestory sits above every door)
        spots = [(p, nrm) for p, nrm in spots if all((p - d).length > 3.4 for d in DOORS[rid])]
    if not spots: return []
    bm = bmesh.new()
    for p, nrm in spots:
        v = window_cutter_verts(bm, w, h_rect, WALL * 4)
        bmesh.ops.rotate(bm, verts=v, cent=(0, 0, 0), matrix=__import__("mathutils").Matrix.Rotation(math.atan2(nrm.y, nrm.x), 3, "Z"))
        bmesh.ops.translate(bm, vec=(p.x, p.y, sill), verts=v)
    cutter_ob = mesh_obj(f"{rid}_WindowCutter", bm, "00_BLUEPRINT_REFERENCES", M["marble"])
    b = wall_ob.modifiers.new("windows", "BOOLEAN"); b.operation = "DIFFERENCE"; b.object = cutter_ob; b.solver = "EXACT"
    b.use_self = True   # each cutter is a box plus a half-cylinder that overlap
    apply_all(wall_ob); bpy.data.objects.remove(cutter_ob, do_unlink=True)
    for p, nrm in spots:
        ang = math.atan2(nrm.y, nrm.x); inset = p - nrm * (WALL * 0.6)
        bm = bmesh.new(); v = window_cutter_verts(bm, w * 0.98, h_rect, 0.06)
        bmesh.ops.rotate(bm, verts=v, cent=(0, 0, 0), matrix=__import__("mathutils").Matrix.Rotation(ang, 3, "Z"))
        bmesh.ops.translate(bm, vec=(inset.x, inset.y, sill), verts=v)
        mesh_obj("Window_Glass", bm, "Windows_Doors", M["glass"])
        o = p + nrm * 0.12
        box("Window_Sill", (0.3, w + 0.5, 0.14), (o.x, o.y, sill - 0.07), M["marble"], "Windows_Doors", ang)
        box("Window_Keystone", (0.3, 0.38, 0.55), (o.x, o.y, sill + h_rect + w / 2 + 0.1), M["gold"], "Windows_Doors", ang)
    return spots

def facade_columns(r, spots, h):
    """engaged columns between the windows on the outside of a room"""
    rid, name, kind, (cx, cy), size = r[:5]
    c = Vector((cx, cy))
    if kind == "round":
        n = len(spots)
        for i in range(n):
            a = i / n * math.tau; nrm = Vector((math.cos(a), math.sin(a))); p = c + nrm * (size / 2 + 0.5)
            if all((p - d).length > 3.6 for d in DOORS[rid]): place_column(p.x, p.y, h)
        return
    for i in range(len(spots) - 1):
        (p0, n0), (p1, n1) = spots[i], spots[i + 1]
        if n0 != n1 or (p1 - p0).length > 6.5: continue
        m = (p0 + p1) / 2 + n0 * 0.5
        if all((m - d).length > 3.6 for d in DOORS[rid]): place_column(m.x, m.y, h)

# ---------------------------------------------------------------- apply to every room
WINDOW_SPEC = {   # sill, width, straight height, spacing
    "02": (13.9, 1.7, 2.0, 6.5),   # rotunda: clerestory above the gallery (12.85), one per bay, below the 18 m wall head "01": (1.3, 1.8, 3.0, 4.5), "03": (5.0, 1.4, 0.7, 4.5), "04": (5.0, 1.4, 0.7, 4.5),   # galleries: high clerestory windows, walls kept for paintings
    "07": (1.5, 2.4, 5.0, 5.5), "08": (1.2, 1.8, 2.6, 4.5), "06": (1.2, 1.6, 2.4, 4.0), "12": (1.2, 1.2, 1.8, 6.0),
    "09": (1.4, 1.2, 1.8, 4.5), "13": (6.0, 1.4, 3.0, 5.0),
}
for rid, r in R.items():
    if r[8]: continue                              # open-air areas have no walls
    h = r[5]
    spots = windows_for(r, walls[rid], *WINDOW_SPEC[rid]) if rid in WINDOW_SPEC else []
    if rid != "13": facade_columns(r, spots, h)
    top = entablature(r, h)
    if r[2] == "rect":
        hx, hy = r[4][0] / 2 + 0.2, r[4][1] / 2 + 0.2; cx, cy = r[3]
        for a, b in (((-hx, -hy), (hx, -hy)), ((hx, -hy), (hx, hy)), ((hx, hy), (-hx, hy)), ((-hx, hy), (-hx, -hy))):
            balustrade((cx + a[0], cy + a[1]), (cx + b[0], cy + b[1]), top)

# corridor roofs with a small cornice
for ob in [o for o in COL["Stairs_Corridors"].objects if o.name.startswith("Corridor_") and o.name.endswith("_Floor")]:
    L = ob.dimensions.x
    roof = box(ob.name.replace("_Floor", "_Roof"), (L, CW + 2 * WALL + 0.5, 0.45), (ob.location.x, ob.location.y, CH + 0.22), M["marble"], "Roof_Domes", ob.rotation_euler.z)
    band = box(ob.name.replace("_Floor", "_Band"), (L, CW + 2 * WALL + 0.2, 0.3), (ob.location.x, ob.location.y, CH - 0.15), M["gold"], "Roof_Domes", ob.rotation_euler.z)
    ROOF.extend([roof, band])

# ---------------------------------------------------------------- entrance portico (6 columns, pediment)
PORTICO_Y, PORTICO_H = -37.5, 8.5
for x in (-7.5, -4.5, -1.5, 1.5, 4.5, 7.5):
    place_column(x, PORTICO_Y, PORTICO_H, 0.5)
box("Portico_Floor", (18, 6, 0.3), (0, -36.5, -0.15), M["marble"], "Foundations")
z = PORTICO_H
for proj, th, m in TIERS:
    ROOF.append(box("Portico_Entablature", (17.5 + 2 * proj, 5.5 + 2 * proj, th), (0, -36.6, z + th / 2), M[m], "Roof_Domes")); z += th
bm = bmesh.new()   # pediment: a low triangular prism
v = [bm.verts.new(p) for p in ((-9.4, 0, 0), (9.4, 0, 0), (0, 0, 3.2), (-9.4, -6.6, 0), (9.4, -6.6, 0), (0, -6.6, 3.2))]
for f in ((0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)): bm.faces.new([v[i] for i in f])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
ped = mesh_obj("Portico_Pediment", bm, "Roof_Domes", M["marble"]); ped.location = (0, -33.3, z); ROOF.append(ped)
ROOF.append(box("Pediment_Tympanum_Gold", (7, 0.2, 0.8), (0, -39.95, z + 1.0), M["gold"], "Roof_Domes"))   # inside the triangle

# ---------------------------------------------------------------- domes: gold ribs, drum ring, lantern
def ribs(centre, radius, base_z, squash, n, thick):
    for i in range(n):
        a = i / n * math.tau
        cu = bpy.data.curves.new("Rib", "CURVE"); cu.dimensions = "3D"; cu.bevel_depth = thick; cu.bevel_resolution = 2
        sp = cu.splines.new("POLY"); pts = 16; sp.points.add(pts - 1)
        for j in range(pts):
            t = j / (pts - 1) * (math.pi / 2) * 0.97
            rr, zz = (radius + thick) * math.cos(t), radius * squash * math.sin(t) + thick
            sp.points[j].co = (centre[0] + rr * math.cos(a), centre[1] + rr * math.sin(a), base_z + zz, 1)
        ob = bpy.data.objects.new("Dome_Rib", cu); COL["Roof_Domes"].objects.link(ob); cu.materials.append(M["gold"]); PLAN_HIDE.append(ob)

ribs((0, 0), 16.3, 18 + ENT_H, 0.62, 16, 0.18)
ribs((68, 0), 8.3, 15 + ENT_H, 1.0, 12, 0.1)
for ob in DOMES:          # domes sit on top of the entablature now
    ob.location.z += ENT_H if ob.name != "Rotunda_Lantern" else ENT_H
lantern = [box("Lantern_Drum", (0, 0, 0), (0, 0, 0), M["marble"], "Roof_Domes")]
bpy.data.objects.remove(lantern[0], do_unlink=True)
bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=2.4, radius2=2.4, depth=2.2)
bmesh.ops.translate(bm, vec=(0, 0, 18 + ENT_H + 16.3 * 0.62 + 0.9), verts=bm.verts)
drum = mesh_obj("Lantern_Drum", bm, "Roof_Domes", M["marble"]); PLAN_HIDE.append(drum)
for ob in DOMES:
    if ob.name == "Rotunda_Lantern": ob.location.z += 2.0
balustrade_ring((0, 0), 16.4, 18 + ENT_H)          # gallery round the foot of the main dome
PLAN_HIDE.extend(ROOF)

# ---------------------------------------------------------------- lake terrace balustrade, garden pavilion stays
balustrade((-16, 64), (16, 64), 0, "04_GARDENS_LAKE")
balustrade((-16, 52), (-16, 64), 0, "04_GARDENS_LAKE"); balustrade((16, 52), (16, 64), 0, "04_GARDENS_LAKE")

# ---------------------------------------------------------------- kit sheet (one of each piece, for review)
for i, (ob, label_txt) in enumerate(((column_mesh(7.0), "Corinthian column 7 m"), (BALUSTER, "Baluster"))):
    linked(ob, "KIT_Show", (KIT_ORIGIN.x + i * 4, KIT_ORIGIN.y, 0), 0, "00_BLUEPRINT_REFERENCES")
balustrade((KIT_ORIGIN.x + 7, KIT_ORIGIN.y), (KIT_ORIGIN.x + 12, KIT_ORIGIN.y), 0, "00_BLUEPRINT_REFERENCES")
kit_wall = box("KIT_Wall", (0.6, 5, 6), (KIT_ORIGIN.x + 16, KIT_ORIGIN.y, 3), M["marble"], "00_BLUEPRINT_REFERENCES")
bm = bmesh.new(); v = window_cutter_verts(bm, 1.8, 3.0, 2.4); bmesh.ops.translate(bm, vec=(KIT_ORIGIN.x + 16, KIT_ORIGIN.y, 1.3), verts=v)
kc = mesh_obj("kc", bm, "00_BLUEPRINT_REFERENCES", M["marble"])
b = kit_wall.modifiers.new("w", "BOOLEAN"); b.operation = "DIFFERENCE"; b.object = kc; b.solver = "EXACT"; b.use_self = True; apply_all(kit_wall)
bpy.data.objects.remove(kc, do_unlink=True)
kit_wall.rotation_euler.z = math.pi / 2
for i, (proj, th, m) in enumerate(TIERS):
    box("KIT_Entablature", (5 + 2 * proj, 1 + 2 * proj, th), (KIT_ORIGIN.x + 16, KIT_ORIGIN.y, 6 + sum(t[1] for t in TIERS[:i]) + th / 2), M[m], "00_BLUEPRINT_REFERENCES")

# ---------------------------------------------------------------- dusk light (as in the concept image)
bg = world.node_tree.nodes["Background"]; bg.inputs["Color"].default_value = (0.09, 0.08, 0.16, 1); bg.inputs["Strength"].default_value = 1.0
sun.data.energy = 2.2; sun.data.color = (1.0, 0.72, 0.5); sun.rotation_euler = (math.radians(74), 0, math.radians(-35))

# 1.7 m reference figures (red), so scale mistakes show at a glance
M["scale"] = mat("Scale_Figure_Red", (0.8, 0.05, 0.05), 0.6)
def scale_figure(x, y):
    bm = bmesh.new()
    body = bmesh.ops.create_cone(bm, cap_ends=True, segments=12, radius1=0.22, radius2=0.18, depth=1.45)["verts"]
    bmesh.ops.translate(bm, vec=(0, 0, 0.725), verts=body)
    head = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=0.12)["verts"]
    bmesh.ops.translate(bm, vec=(0, 0, 1.58), verts=head)
    ob = mesh_obj("SCALE_Human_1.7m", bm, "00_BLUEPRINT_REFERENCES", M["scale"]); ob.location = (x, y, 0)
for x, y in ((0, -44), (2, -37), (0, 0), (-37, 0), (0, 35), (-36, -30), (KIT_ORIGIN.x + 2, KIT_ORIGIN.y)):
    scale_figure(x, y)

front = cam("CAM_Front_Facade", (0, -70, 1.7), (math.radians(97), 0, 0)); front.data.lens = 22
eye_rotunda = cam("CAM_Eye_Rotunda", (0, -4, 1.7), (math.radians(104), 0, 0)); eye_rotunda.data.lens = 24

# review lighting: one warm light per closed room (real light design comes in the lighting stage)
for rid, r in R.items():
    if r[8]: continue
    area = (math.pi * (r[4] / 2) ** 2) if r[2] == "round" else r[4][0] * r[4][1]
    L = bpy.data.lights.new(f"{rid}_Fill", "POINT"); L.energy = area * 60; L.color = (1.0, 0.82, 0.62); L.shadow_soft_size = 3
    o = bpy.data.objects.new(f"{rid}_Fill", L); COL["07_LIGHTING"].objects.link(o); o.location = (r[3][0], r[3][1], r[5] * 0.75)
eye_gallery = cam("CAM_Eye_Gallery", (-27, 0, 1.7), (math.radians(92), 0, math.radians(90))); eye_gallery.data.lens = 20
kit_cam = cam("CAM_Kit_Sheet", (KIT_ORIGIN.x + 9, KIT_ORIGIN.y - 24, 4), (math.radians(88), 0, 0)); kit_cam.data.lens = 35
kit_cam.data.clip_end = 60   # the kit sheet only, not the palace behind it
EXTRA_RENDERS += [("front.png", front, 1600, 900), ("kit.png", kit_cam, 1400, 800),
                  ("eye_rotunda.png", eye_rotunda, 1400, 900), ("eye_gallery.png", eye_gallery, 1400, 900)]
print("STAGE2_OK", len(COLUMN_MESHES), "column sizes")

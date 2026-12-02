"""
Room-by-room set dressing and furniture pass, applied on top of the stage-5 master:
  blender -b out/LAMOUR_GRAND_MUSEUM.blend --python stage6_dressing.py                      (all rooms, saves in place)
  ... --python stage6_dressing.py --python render_qa.py -- 12 08 CAM_C1 --no-save           (only rooms 12 and 08, render, do not save)
Idempotent per room: removes its own S6_<room>_* objects first and sets every value absolutely.
Anchors, colliders and room shells are not moved; replaced blockout furniture is deleted from the fitout meshes.

Rooms: 02 rotunda, 12 cinema, 08 restaurant, 10 exterior, 13 observatory, 06 studio, 09 romantic gift room.
"""
import bpy, bmesh, glob, math, os, sys
from mathutils import Matrix, Vector

TAU = math.tau
SKY_TURN = 180.0            # degrees the sunset panorama is turned about Z
P = "S6_"
if "HERE" not in globals():
    HERE = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.path.dirname(os.path.dirname(bpy.data.filepath))
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ONLY = [a for i, a in enumerate(argv) if a.isdigit() and len(a) == 2 and not (i and argv[i - 1].startswith("--"))]   # "--samples 12" is not room 12
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
D = bpy.data
def want(room):
    """True when this room is selected; clears what an earlier run left in it"""
    if ONLY and room not in ONLY: return False
    for o in [o for o in D.objects if o.name.startswith(P + room + "_")]: D.objects.remove(o, do_unlink=True)
    return True

# ---------------------------------------------------------------- materials
def mat(name, colour, rough=0.5, metallic=0.0, emit=0.0, coat=0.0, sheen=0.0, alpha=1.0, trans=0.0):
    m = D.materials.get(name) or D.materials.new(name); m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    for k, v in (("Base Color", (*colour, 1)), ("Roughness", rough), ("Metallic", metallic), ("Coat Weight", coat), ("Sheen Weight", sheen),
                 ("Alpha", alpha), ("Transmission Weight", trans), ("Emission Color", (*colour, 1)), ("Emission Strength", emit)):
        if k in p.inputs and not p.inputs[k].is_linked: p.inputs[k].default_value = v
    if alpha < 1 and hasattr(m, "surface_render_method"): m.surface_render_method = "BLENDED"
    m.diffuse_color = (*colour, alpha); return m

def image_mat(name, path, rough=0.45, emit=0.0):
    m = D.materials.get(name) or D.materials.new(name); m.use_nodes = True; nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    t = nt.nodes.get("img") or nt.nodes.new("ShaderNodeTexImage"); t.name = "img"; t.image = D.images.load(path, check_existing=True)
    nt.links.new(t.outputs["Color"], p.inputs["Base Color"]); p.inputs["Roughness"].default_value = rough
    if emit: nt.links.new(t.outputs["Color"], p.inputs["Emission Color"]); p.inputs["Emission Strength"].default_value = emit
    return m

def M(name): return D.materials[name]
GOLD, MARBLE, WALNUT, VELVET = M("Champagne_Gold"), M("Ivory_Marble"), M("Dark_Walnut"), M("Burgundy_Velvet")
BRASS = mat(P + "brass", (0.78, 0.57, 0.28), 0.25, 1.0)
BLACK = mat(P + "black_lacquer", (0.012, 0.011, 0.012), 0.18, 0.0, coat=0.6)
WARM_GLOW = mat(P + "warm_glow", (1.0, 0.72, 0.42), 0.4, emit=9.0)
CANDLE = (1.0, 0.68, 0.42)

# ---------------------------------------------------------------- geometry kit
class Kit:
    """collects primitives into one mesh; each primitive is built at the origin, then placed"""
    def __init__(s, mats): s.bm = bmesh.new(); s.mats = mats
    def _put(s, bm, mi, mtx):
        for f in bm.faces: f.material_index = mi; f.smooth = True
        bm.transform(mtx); me = D.meshes.new("tmp"); bm.to_mesh(me); bm.free(); s.bm.from_mesh(me); D.meshes.remove(me)
    @staticmethod
    def place(loc, rz=0.0, rx=0.0, ry=0.0):
        return Matrix.Translation(loc) @ Matrix.Rotation(rz, 4, "Z") @ Matrix.Rotation(ry, 4, "Y") @ Matrix.Rotation(rx, 4, "X")
    def rbox(s, size, loc, mi=0, rz=0.0, r=0.02, seg=3, rx=0.0, ry=0.0):
        """box with rounded edges: real furniture has no razor corners"""
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bmesh.ops.scale(bm, vec=size, verts=bm.verts)
        r = min(r, min(size) * 0.49)
        if r > 0: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, segments=seg, affect="EDGES", profile=0.5)
        s._put(bm, mi, s.place(loc, rz, rx, ry))
    def cyl(s, r, h, loc, mi=0, seg=24, r2=None, rx=0.0, ry=0.0, rz=0.0):
        bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
        s._put(bm, mi, s.place(loc, rz, rx, ry))
    def ball(s, r, loc, mi=0, scale=(1, 1, 1), seg=12):
        bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg // 2), radius=r)
        s._put(bm, mi, s.place(loc) @ Matrix.Diagonal((*scale, 1)))
    def lathe(s, prof, loc, mi=0, seg=32, scale=(1, 1, 1), rz=0.0):
        """profile [(radius, z)] spun around Z"""
        bm = bmesh.new(); rings = []
        for r, z in prof:
            rings.append([bm.verts.new((r * math.cos(i / seg * TAU), r * math.sin(i / seg * TAU), z)) for i in range(seg)] if r > 1e-5 else [bm.verts.new((0, 0, z))])
        for a, b in zip(rings, rings[1:]):
            for i in range(seg):
                j = (i + 1) % seg
                vs = ([a[i], a[j]] if len(a) > 1 else [a[0]]) + ([b[j], b[i]] if len(b) > 1 else [b[0]])
                if len(vs) >= 3: bm.faces.new(vs)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        s._put(bm, mi, s.place(loc, rz) @ Matrix.Diagonal((*scale, 1)))
    def tube(s, pts, r, mi=0, seg=8):
        """round rod along a polyline"""
        bm = bmesh.new(); pts = [Vector(p) for p in pts]; rings = []
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            u = t.cross(Vector((0, 0, 1))); u = u.normalized() if u.length > 1e-4 else Vector((1, 0, 0)); v = t.cross(u)
            rings.append([bm.verts.new(p + (u * math.cos(k / seg * TAU) + v * math.sin(k / seg * TAU)) * r) for k in range(seg)])
        for a, b in zip(rings, rings[1:]):
            for k in range(seg): bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        s._put(bm, mi, Matrix())
    def sheet(s, grid, mi=0):
        """two-sided cloth from a grid of points [row][col]"""
        bm = bmesh.new(); vs = [[bm.verts.new(p) for p in row] for row in grid]
        for a, b in zip(vs, vs[1:]):
            for i in range(len(a) - 1): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
        s._put(bm, mi, Matrix())
    def curtain(s, p0, p1, z0, z1, out, mi=0, pleats=7, amp=0.07, gather=0.0, tie_z=None, cols=None):
        """pleated drape from p0 to p1 (xy), hanging z1 down to z0; gather pulls the cloth toward p0 at tie_z (a tie-back)"""
        p0, p1, out = Vector((*p0, 0)), Vector((*p1, 0)), Vector((*out, 0)).normalized(); cols = cols or pleats * 8; rows = 14; grid = []
        for j in range(rows + 1):
            v = j / rows; z = z1 + (z0 - z1) * v
            g = 0.0 if tie_z is None else gather * math.exp(-((z - tie_z) / (0.55 * (z1 - z0) * 0.5)) ** 2) if z > tie_z else gather * (1 - 0.35 * (tie_z - z) / max(tie_z - z0, 1e-3))
            row = []
            for i in range(cols + 1):
                u = i / cols; uu = u * (1 - g)
                row.append(p0 + (p1 - p0) * uu + out * (amp * (1 + 1.5 * g) * math.sin(u * pleats * TAU) + 0.02) + Vector((0, 0, z)))
            grid.append(row)
        s.sheet(grid, mi)
    def finish(s, name, col, loc=(0, 0, 0)):
        me = D.meshes.new(name); s.bm.to_mesh(me); s.bm.free()
        for m in s.mats: me.materials.append(m)
        if hasattr(me, "set_sharp_from_angle"): me.set_sharp_from_angle(angle=math.radians(42))
        o = D.objects.new(name, me); col.objects.link(o); o.location = loc; return o

def col_of(obj_name): return D.objects[obj_name].users_collection[0]
def instance(lib, name, loc, rz, scale, col):
    c = D.collections.get("LIB_" + lib)
    if not c: print("S6_NO_LIB", lib, flush=True); return None
    e = D.objects.new(name, None); e.instance_type = "COLLECTION"; e.instance_collection = c
    e.location, e.rotation_euler.z = loc, rz; e.scale = (scale,) * 3; col.objects.link(e); return e
def copy_of(src, name, loc, rz, col, scale=1.0):
    """linked duplicate: one mesh, many placements (stays instanced in the web export)"""
    o = D.objects.new(name, src.data); o.location, o.rotation_euler.z = loc, rz; o.scale = (scale,) * 3; col.objects.link(o); return o
LCOL = D.collections["07_LIGHTING"]
def light(kind, name, loc, energy, colour, size=0.2, aim=None, spot=60, blend=0.6, shadow=False, spec=0.4, shape=None):
    L = D.lights.new(name, kind); L.energy, L.color, L.use_shadow, L.specular_factor = energy, colour, shadow, spec
    if kind == "AREA": L.size = size; L.shape = "RECTANGLE" if shape else "SQUARE"; L.size_y = shape or size
    else: L.shadow_soft_size = size
    if kind == "SPOT": L.spot_size, L.spot_blend = math.radians(spot), blend
    o = D.objects.new(name, L); LCOL.objects.link(o); o.location = loc
    if aim is not None: o.rotation_mode = "QUATERNION"; o.rotation_quaternion = (Vector(aim) - Vector(loc)).to_track_quat("-Z", "Y")
    return o
def camera(name, pos, tgt, lens=20):
    cam = D.objects.get(name) or D.objects.new(name, D.cameras.new(name))
    if cam.name not in D.collections["11_CAMERAS"].objects: D.collections["11_CAMERAS"].objects.link(cam)
    cam.location = pos; cam.data.lens = lens; cam.data.clip_end = 400
    cam.rotation_mode = "QUATERNION"; cam.rotation_quaternion = (Vector(tgt) - Vector(pos)).to_track_quat("-Z", "Y")
def picture(name, path, centre, normal, w, h, col, frame=0.09, emit=0.0):
    """a framed canvas on a wall: image cropped to the frame's proportion, gilt moulding around it"""
    n = Vector(normal).normalized(); tg = Vector((-n.y, n.x, 0)); c = Vector(centre)
    img = D.images.load(path, check_existing=True); ia = img.size[0] / max(img.size[1], 1); fa = w / h
    du, dv = (fa / ia / 2, 0.5) if ia > fa else (0.5, ia / fa / 2)
    me = D.meshes.new(name); bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap")
    q = [bm.verts.new(c + tg * (sx * w / 2) + Vector((0, 0, sz * h / 2)) + n * 0.035) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    f = bm.faces.new(q)
    for lp, (u, v) in zip(f.loops, ((0.5 + du, 0.5 - dv), (0.5 - du, 0.5 - dv), (0.5 - du, 0.5 + dv), (0.5 + du, 0.5 + dv))): lp[uv].uv = (u, v)
    bm.to_mesh(me); bm.free(); me.materials.append(image_mat(P + "art_" + os.path.basename(path)[:-4], path, 0.42, emit))
    o = D.objects.new(name, me); col.objects.link(o)
    k = Kit([GOLD]); rz = math.atan2(tg.y, tg.x)
    for cx, cz, sx, sz in ((0, h / 2, w + 2 * frame, frame), (0, -h / 2, w + 2 * frame, frame), (-w / 2, 0, frame, h), (w / 2, 0, frame, h)):
        k.rbox((sx, 0.07, sz), c + tg * cx + Vector((0, 0, cz)) + n * 0.035, 0, rz, 0.02, 2)
    k.finish(name + "_Frame", col); return o

def rug(name, tex_name, centre, rz, width, col, length=None, radius=None):
    """antique carpet photographed flat (assets/rugs, CC0): a rectangle, or a disc cut from its centre medallion"""
    path = os.path.join(HERE, "assets", "rugs", f"rug_{tex_name}.jpg")
    if not os.path.exists(path): print("S6_NO_RUG", tex_name, flush=True); return None
    m = image_mat(P + "rug_" + tex_name, path, 0.95); nt = m.node_tree; p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    g = nt.nodes.get("deepen") or nt.nodes.new("ShaderNodeGamma"); g.name = "deepen"; g.inputs["Gamma"].default_value = 1.45      # antique dyes are faded
    nt.links.new(nt.nodes["img"].outputs["Color"], g.inputs["Color"]); nt.links.new(g.outputs["Color"], p.inputs["Base Color"])
    img = m.node_tree.nodes["img"].image; ia = img.size[0] / img.size[1]
    me = D.meshes.new(name); bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap")
    if radius:
        n = 48; f = bm.faces.new([bm.verts.new((radius * math.cos(i / n * TAU), radius * math.sin(i / n * TAU), 0)) for i in range(n)])
        for lp in f.loops: lp[uv].uv = (0.5 + lp.vert.co.x / radius * 0.5, 0.5 + lp.vert.co.y / radius * 0.5 * ia)
    else:
        length = length or width / ia
        f = bm.faces.new([bm.verts.new((sx * width / 2, sy * length / 2, 0)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        for lp, t in zip(f.loops, ((0.025, 0.02), (0.975, 0.02), (0.975, 0.98), (0.025, 0.98))): lp[uv].uv = t      # inside the museum photo's margin
    bm.to_mesh(me); bm.free(); me.materials.append(m)
    o = D.objects.new(name, me); col.objects.link(o); o.location = (centre[0], centre[1], centre[2] if len(centre) > 2 else 0.012); o.rotation_euler.z = rz; return o

WAX = mat(P + "wax", (0.93, 0.88, 0.78), 0.5)
SHADE = mat(P + "lamp_shade", (1.0, 0.74, 0.46), 0.6, emit=1.1)
def sconce(k, pos, n, mi_brass, mi_glow, mi_wax, name=None, watts=14):
    """two-candle wall bracket; adds its own small warm light when name is given"""
    pos = Vector(pos); n = Vector((n[0], n[1], 0)).normalized(); tg = Vector((-n.y, n.x, 0)); rz = math.atan2(tg.y, tg.x)
    k.rbox((0.15, 0.03, 0.36), pos + n * 0.015, mi_brass, rz, 0.012)
    k.ball(0.045, pos + n * 0.035 + Vector((0, 0, -0.06)), mi_brass, (1, 1, 1), 10)
    for s_ in (-1, 1):
        base = pos + n * 0.04 + Vector((0, 0, -0.06)); tip = pos + n * 0.21 + tg * (s_ * 0.15) + Vector((0, 0, 0.03))
        k.tube([base, base + n * 0.09 + tg * (s_ * 0.05) + Vector((0, 0, -0.08)), tip + Vector((0, 0, -0.07)), tip], 0.011, mi_brass, 6)
        k.cyl(0.038, 0.012, tip, mi_brass, 12); k.cyl(0.013, 0.13, tip + Vector((0, 0, 0.07)), mi_wax, 8)
        k.ball(0.019, tip + Vector((0, 0, 0.158)), mi_glow, (1, 1, 1.8), 8)
    if name: light("POINT", name, tuple(pos + n * 0.32 + Vector((0, 0, 0.2))), watts, CANDLE, 0.08, spec=0.2)
def table_lamp(k, x, y, z, mi_brass, mi_shade, name=None, watts=5, s=1.0):
    k.lathe([(0, 0), (0.075, 0), (0.08, 0.015), (0.03, 0.035), (0.02, 0.1), (0.05, 0.17), (0.022, 0.24), (0.012, 0.33)], (x, y, z), mi_brass, 20, (s, s, s))
    k.lathe([(0.15, 0.29), (0.09, 0.5)], (x, y, z), mi_shade, 24, (s, s, s))
    if name: light("POINT", name, (x, y, z + 0.42 * s), watts, CANDLE, 0.1, spec=0.1)

def strip_faces(obj_name, test, flag):
    """delete blockout faces from a merged fitout mesh once; test(face_centre_world, material_name) -> bool"""
    o = D.objects[obj_name]; me = o.data
    if me.get(flag): return 0
    bm = bmesh.new(); bm.from_mesh(me); names = [m.name if m else "" for m in me.materials]
    dead = [f for f in bm.faces if test(o.matrix_world @ f.calc_center_median(), names[f.material_index])]
    bmesh.ops.delete(bm, geom=dead, context="FACES"); bm.to_mesh(me); bm.free(); me[flag] = 1
    print("S6_STRIPPED", obj_name, len(dead), flush=True); return len(dead)

ART = sorted(glob.glob(os.path.join(HERE, "assets", "artworks", "art_*_diff.jpg")))
ART_P = [a for a in ART if "_P" in os.path.basename(a)]; ART_L = [a for a in ART if "_L" in os.path.basename(a)]
ROSES = [mat(P + "rose_blush", (0.93, 0.62, 0.64), 0.55, sheen=0.4), mat(P + "rose_pink", (0.78, 0.22, 0.34), 0.55, sheen=0.4),
         mat(P + "rose_cream", (0.95, 0.88, 0.76), 0.55, sheen=0.4), mat(P + "rose_deep", (0.42, 0.02, 0.07), 0.5, sheen=0.4), mat(P + "rose_leaf", (0.03, 0.12, 0.035), 0.5)]
def bouquet_mesh(variant):
    """a dome of garden roses, radius 1, origin at the bottom of the dome; variant picks the colour mix"""
    name = P + f"bouquet_{variant}"
    if name in D.meshes: return D.meshes[name]
    mix = ((0, 0, 1, 2, 2, 0, 1), (3, 3, 1, 3, 0, 3, 1), (2, 2, 0, 2, 2, 0, 2))[variant % 3]; k = Kit(ROSES); n = 30
    for i in range(n):
        z = 1 - (i + 0.5) / n * 1.15; ph = i * 2.39996; rr = math.sqrt(max(0.0, 1 - z * z))
        d = Vector((rr * math.cos(ph), rr * math.sin(ph), z)); b = 0.24 * (0.85 + 0.3 * ((i * 7919) % 10) / 10); c = d * 0.8 + Vector((0, 0, 0.35)); mi = mix[i % len(mix)]
        u = d.cross(Vector((0.3, 0.2, 1))).normalized(); v = d.cross(u)
        k.ball(b, c, mi, (1, 1, 1), 8)
        for q in range(4):
            a = q / 4 * TAU + i; k.ball(b * 0.66, c + (u * math.cos(a) + v * math.sin(a)) * b * 0.52 + d * b * 0.3, mi, (1, 1, 1), 8)
        k.ball(b * 0.42, c + d * b * 0.78, min(mi + 1, 3) if mi != 2 else 0, (1, 1, 1), 6)
    for i in range(9):
        a = i / 9 * TAU; k.ball(0.34, (0.92 * math.cos(a), 0.92 * math.sin(a), 0.12), 4, (1, 0.55, 0.16), 8)
    me = D.meshes.new(name); k.bm.to_mesh(me); k.bm.free()
    for m in ROSES: me.materials.append(m)
    for pl in me.polygons: pl.use_smooth = True
    return me
def bouquet(name, loc, radius, col, i=0):
    o = D.objects.new(name, bouquet_mesh(i)); o.location = loc; o.scale = (radius,) * 3; o.rotation_euler.z = i * 1.3; col.objects.link(o); return o

# ---------------------------------------------------------------- repair of the built shell (every run, idempotent)
bc = D.objects.get("Base_Course")
if bc:      # stage 4 built the base course of each rectangular room as a solid box: five rooms were filled with marble to 1.02 m
    bm = bmesh.new(); bm.from_mesh(bc.data); opened = 0; T = 0.3      # (the distance-isolated previews hid it: the object's centre is far from every room)
    for f in [f for f in bm.faces if abs(f.normal.z) > 0.99 and len(f.verts) == 4 and f.calc_area() > 30.0]:
        xs = [v.co.x for v in f.verts]; ys = [v.co.y for v in f.verts]; z = f.verts[0].co.z; mi = f.material_index; up = f.normal.z > 0
        x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys); bmesh.ops.delete(bm, geom=[f], context="FACES_ONLY")
        for q in (((x0, y0), (x1, y0), (x1, y0 + T), (x0, y0 + T)), ((x0, y1 - T), (x1, y1 - T), (x1, y1), (x0, y1)),
                  ((x0, y0 + T), (x0 + T, y0 + T), (x0 + T, y1 - T), (x0, y1 - T)), ((x1 - T, y0 + T), (x1, y0 + T), (x1, y1 - T), (x1 - T, y1 - T))):
            vs = [bm.verts.new((a, b, z)) for a, b in q]; nf = bm.faces.new(vs if up else vs[::-1]); nf.material_index = mi      # a ledge inside the wall thickness
        opened += 1
    bm.to_mesh(bc.data); bm.free(); print("S6_BASE_COURSE_OPENED", opened, flush=True)

def urn(k, x, y, mi=0, mi_band=1, s=1.0):
    """stone garden urn on a plinth; its rim is at 1.46 * s"""
    k.rbox((0.72 * s, 0.72 * s, 0.16 * s), (x, y, 0.08 * s), mi, 0, 0.02); k.rbox((0.56 * s, 0.56 * s, 0.62 * s), (x, y, 0.47 * s), mi, 0, 0.015); k.rbox((0.7 * s, 0.7 * s, 0.1 * s), (x, y, 0.83 * s), mi, 0, 0.02)
    k.lathe([(0, 0.88), (0.16, 0.88), (0.12, 0.93), (0.08, 1.0), (0.2, 1.12), (0.36, 1.32), (0.4, 1.46), (0.37, 1.5), (0.33, 1.47), (0.0, 1.45)], (x, y, 0), mi, 24, (s, s, s))
    k.lathe([(0.375, 1.44), (0.405, 1.46), (0.375, 1.49)], (x, y, 0), mi_band, 24, (s, s, s))
def candles(k, x, y, mi_wax, mi_glow, n=5, seed=0, z=0.0):
    """a cluster of pillar candles of different heights"""
    for i in range(n):
        a = i * 2.4 + seed; r = 0.07 + 0.09 * ((i * 37 + seed * 11) % 5) / 5 * (i > 0); h = 0.14 + 0.26 * ((i * 53 + seed * 7) % 7) / 7; w = 0.035 + 0.012 * (i % 3)
        k.cyl(w, h, (x + r * math.cos(a), y + r * math.sin(a), z + h / 2), mi_wax, 12); k.ball(0.014, (x + r * math.cos(a), y + r * math.sin(a), z + h + 0.03), mi_glow, (1, 1, 2.0), 8)
def star_mat(name, strength=1.0, scale=5.0):
    """night sky: violet haze with a field of stars (emission only, reads the same from any side)"""
    m = D.materials.get(name) or D.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); em = nt.nodes.new("ShaderNodeEmission"); nt.links.new(em.outputs[0], out.inputs["Surface"])
    tc = nt.nodes.new("ShaderNodeTexCoord"); nz = nt.nodes.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 0.35; nz.inputs["Detail"].default_value = 5.0
    cr = nt.nodes.new("ShaderNodeValToRGB"); cr.color_ramp.elements[0].position = 0.38; cr.color_ramp.elements[0].color = (0.006, 0.01, 0.045, 1); cr.color_ramp.elements[1].position = 0.75; cr.color_ramp.elements[1].color = (0.07, 0.085, 0.3, 1)      # blue-violet Milky Way, not purple
    vo = nt.nodes.new("ShaderNodeTexVoronoi"); vo.inputs["Scale"].default_value = scale
    lt = nt.nodes.new("ShaderNodeMapRange"); lt.inputs["From Min"].default_value = 0.0; lt.inputs["From Max"].default_value = 0.05; lt.inputs["To Min"].default_value = 1.0; lt.inputs["To Max"].default_value = 0.0
    pw = nt.nodes.new("ShaderNodeMath"); pw.operation = "POWER"; pw.inputs[1].default_value = 3.0
    ml = nt.nodes.new("ShaderNodeMath"); ml.operation = "MULTIPLY"; ml.inputs[1].default_value = 14.0
    ad = nt.nodes.new("ShaderNodeMix"); ad.data_type = "RGBA"; ad.blend_type = "ADD"; ad.inputs[0].default_value = 1.0
    for a, b in ((tc.outputs["Object"], nz.inputs["Vector"]), (nz.outputs["Fac"], cr.inputs["Fac"]), (tc.outputs["Object"], vo.inputs["Vector"]), (vo.outputs["Distance"], lt.inputs["Value"]),
                 (lt.outputs["Result"], pw.inputs[0]), (pw.outputs[0], ml.inputs[0]), (cr.outputs["Color"], ad.inputs[6]), (ml.outputs[0], ad.inputs[7]), (ad.outputs[2], em.inputs["Color"])): nt.links.new(a, b)
    em.inputs["Strength"].default_value = strength; m.diffuse_color = (0.02, 0.03, 0.12, 1); return m
def ring(k, r, centre, mi, rod=0.012, tilt=0.0, turn=0.0, seg=40):
    """a brass hoop: circle of radius r, tilted about X then turned about Z"""
    mtx = Matrix.Rotation(turn, 3, "Z") @ Matrix.Rotation(tilt, 3, "X"); c = Vector(centre)
    k.tube([c + mtx @ Vector((r * math.cos(i / seg * TAU), r * math.sin(i / seg * TAU), 0)) for i in range(seg + 1)], rod, mi, 6)
g = D.materials.get("glass_clear")                            # without ray-traced refraction, transmission showed the sky probe: blue goblets
if g:
    pg = next(n for n in g.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    for kk, vv in (("Base Color", (0.92, 0.96, 1.0, 1)), ("Transmission Weight", 0.0), ("Alpha", 0.3), ("Roughness", 0.03), ("Coat Weight", 1.0)): pg.inputs[kk].default_value = vv
    if hasattr(g, "surface_render_method"): g.surface_render_method = "BLENDED"

# ================================================================ 02 GRAND ROTUNDA
if want("02"):
    R = "02"; col = col_of("02_Fountain")
    ANG = list(scene["rotunda_column_angles"]); DOORS = list(scene["rotunda_door_angles"])
    def near_door(a, tol=9): return any(abs(((a - d + math.pi) % TAU) - math.pi) < math.radians(tol) for d in DOORS)
    bays = []
    for i, a0 in enumerate(ANG):
        a1 = ANG[(i + 1) % len(ANG)] + (TAU if i == len(ANG) - 1 else 0.0); c = (a0 + a1) / 2
        if not near_door(c): bays.append((c, a1 - a0))
    wide = [b for b in bays if b[1] > math.radians(15)]
    for i, (a, span) in enumerate(wide):
        n = Vector((-math.cos(a), -math.sin(a), 0)); c = -n * 15.32 + Vector((0, 0, 7.4))
        if ART_P:                                                # the empty boiserie frames get their paintings
            picture(f"{P}{R}_Painting_{i}", ART_P[i % len(ART_P)], c, n, 2.42, 3.82, col)
            light("SPOT", f"{P}{R}_Picture_Light_{i}", tuple(c + n * 2.6 + Vector((0, 0, 3.6))), 260, (1.0, 0.86, 0.7), 0.1, tuple(c), 38, 0.7, spec=0.0)
        bouquet(f"{P}{R}_Bouquet_{i}", (13.4 * math.cos(a), 13.4 * math.sin(a), 2.2), 0.55, col, i)      # stems inside the 2.3 m urn rim (verified)   # roses in the stone urn of every bay
        if any(abs(((a - q + math.pi) % TAU) - math.pi) < 0.1 for q in (math.radians(225), math.radians(315))):   # seating bays
            cc = Vector((10.6 * math.cos(a), 10.6 * math.sin(a), 0)); side = Vector((-math.sin(a), math.cos(a), 0))
            rug(f"{P}{R}_Rug_{i}", "persian", cc * 0.925, math.atan2(side.y, side.x) - math.pi / 2, 2.9, col)
    GILT = mat(P + "gold_leaf", (0.86, 0.62, 0.28), 0.42, 0.55)
    # gilded capitals on every Corinthian column (shared kit meshes: the facade gets them too)
    for me in D.meshes:
        if not me.name.startswith("KIT_Column_Corinthian"): continue
        if GILT.name not in [m.name for m in me.materials if m]: me.materials.append(GILT)
        gi = [i for i, m in enumerate(me.materials) if m and m.name == GILT.name]
        H = max(v.co.z for v in me.vertices); rb = max(math.hypot(v.co.x, v.co.y) for v in me.vertices if v.co.z < 0.05)
        z0 = H - 1.39 * rb / 0.78                                # the astragal under the acanthus
        for pl in me.polygons:
            if pl.center.z > z0: pl.material_index = gi[0]
    wm = D.materials.get("S5_wall_02")                           # ivory, not peach: the warm light does the warming
    if wm:
        for nd in wm.node_tree.nodes:
            if nd.type == "MIX": nd.inputs[6].default_value = (0.74, 0.70, 0.62, 1); nd.inputs[7].default_value = (0.86, 0.82, 0.74, 1)
    for o in D.objects:
        if o.type == "LIGHT" and o.name.startswith("02_Sconce"): o.data.color = (1.0, 0.78, 0.56)
    camera("CAM_R_S1", (1.2, -5.6, 1.55), (8.6, -8.4, 1.1), 22)
    camera("CAM_R_S2", (-6.5, -3.0, 1.6), (-12.5, -9.5, 4.2), 20)

# ================================================================ 12 PRIVATE CINEMA
if want("12"):
    R = "12"; col = col_of("12_Cinema_Fitout")
    A = {o.name: o for o in D.collections["09_INTERACTION_ANCHORS"].objects if o.name.startswith("SEAT_Cinema")}
    rows = [[A[f"SEAT_Cinema_R{r}_{i}"].matrix_world.translation.copy() for i in range(1, 5)] for r in range(1, 4)]
    mid = lambda pts: sum(pts, Vector()) / len(pts)
    toward = mid(rows[2]) - mid(rows[0]); toward.z = 0; toward.normalize()          # from the screen to the audience
    uu = rows[0][3] - rows[0][0]; uu.z = 0; uu.normalize()                           # along a row
    S = mid(rows[0]) - toward * 3.6; S.z = 0                                         # foot of the screen
    fl = D.objects["12_Private Cinema_Floor"]; cc = sum((fl.matrix_world @ Vector(b) for b in fl.bound_box), Vector()) / 8; cc.z = 0
    ru = math.atan2(uu.y, uu.x)                                                      # box X along the rows
    face = math.atan2(-toward.y, -toward.x) - math.pi / 2                            # seat local +Y looks at the screen
    th_s = math.atan2(S.y - cc.y, S.x - cc.x)
    cf = D.objects.get("Corridor_02_12_Floor")
    dv = (sum((cf.matrix_world @ Vector(b) for b in cf.bound_box), Vector()) / 8 - cc) if cf else -(S - cc)
    th_d = math.atan2(dv.y, dv.x)
    adiff = lambda a, b: abs(((a - b + math.pi) % TAU) - math.pi)

    seats = [p for r_ in rows for p in r_]
    strip_faces("12_Cinema_Fitout", lambda c, mn: mn == "leather_burgundy" or (mn in ("Dark_Walnut", "aisle_led") and min(math.hypot(c.x - p.x, c.y - p.y) for p in seats) < 0.62), "s6_seats")

    CARPET = mat(P + "12_carpet", (0.07, 0.008, 0.016), 1.0, sheen=0.08)      # sheen on a dark pile reads grey
    RUNNER = mat(P + "12_runner", (0.27, 0.022, 0.045), 0.95, sheen=0.1)
    EDGE = mat(P + "12_runner_edge", (0.55, 0.38, 0.16), 0.7)
    WALLP = mat(P + "12_wall", (0.15, 0.018, 0.034), 0.6)
    SEATV = mat(P + "12_seat_velvet", (0.19, 0.012, 0.03), 0.8, sheen=0.25)
    COVE = mat(P + "12_cove", (1.0, 0.62, 0.34), 0.5, emit=1.6)
    STEP = mat(P + "12_step_glow", (1.0, 0.68, 0.38), 0.5, emit=5.0)
    mat("aisle_led", (1.0, 0.62, 0.32), 0.5, emit=1.2)                             # the tier-edge strips were floodlights
    for on, mn in (("12_Private Cinema_Floor", "velvet_blue"), ("12_Cinema_Fitout", "velvet_blue")):     # carpet instead of blue velvet, this room only
        for sl in D.objects[on].material_slots:
            if sl.material and sl.material.name in (mn, CARPET.name): sl.link = "OBJECT"; sl.material = CARPET

    # --- velvet club chair, modelled once, placed at the twelve seat anchors
    k = Kit([SEATV, WALNUT, BRASS])
    for sx in (-1, 1):
        for sy in (-1, 1): k.cyl(0.045, 0.1, (sx * 0.37, sy * 0.36, 0.05), 1, 12, r2=0.032)
        k.rbox((0.22, 0.92, 0.42), (sx * 0.38, 0.0, 0.43), 0, 0, 0.1, 4)            # thick rolled arm
    k.rbox((0.92, 0.92, 0.2), (0, 0, 0.2), 0, 0, 0.05)                              # base
    k.rbox((0.56, 0.68, 0.2), (0, 0.1, 0.385), 0, 0, 0.085, 4)                      # seat cushion, top at 0.48
    k.rbox((0.96, 0.27, 0.82), (0, -0.37, 0.69), 0, 0, 0.12, 4, rx=0.16)            # raked back
    k.rbox((0.54, 0.17, 0.5), (0, -0.2, 0.77), 0, 0, 0.075, 4, rx=0.16)             # back cushion
    k.rbox((0.86, 0.014, 0.028), (0, 0.458, 0.125), 2, 0, 0.004, 1)                 # brass line on the kick
    src = k.finish(f"{P}{R}_Seat_00", col, (seats[0].x, seats[0].y, seats[0].z - 0.45)); src.rotation_euler.z = face
    for i, p in enumerate(seats[1:], 1): copy_of(src, f"{P}{R}_Seat_{i:02d}", (p.x, p.y, p.z - 0.45), face, col)

    # --- side tables with lamps between each pair, aisle runner, step lights
    k = Kit([WALNUT, BRASS, SHADE, RUNNER, EDGE, STEP, VELVET, GOLD, WALLP, COVE, WAX, WARM_GLOW])
    for ri, r_ in enumerate(rows):
        for a_, b_ in ((0, 1), (2, 3)):
            t = (r_[a_] + r_[b_]) / 2; z = t.z - 0.45
            k.rbox((0.42, 0.42, 0.5), (t.x, t.y, z + 0.25), 0, ru, 0.02); k.rbox((0.45, 0.45, 0.025), (t.x, t.y, z + 0.512), 1, ru, 0.008)
            k.rbox((0.3, 0.3, 0.3), (t.x, t.y, z + 0.27), 1, ru + math.pi / 4, 0.0, 1) if False else None
            if ri != 1: table_lamp(k, t.x, t.y, z + 0.525, 1, 2, f"{P}{R}_Lamp_{ri}_{a_}", 6)
            else:
                instance("wine_bottles_01", f"{P}{R}_Wine_{a_}", (t.x, t.y, z + 0.525), a_, 1.0, col)
        for s_ in (-1, 1):                                                           # glow at the aisle end of each row
            g = (r_[1] + r_[2]) / 2 + uu * (s_ * 0.74); k.rbox((0.05, 0.3, 0.035), (g.x, g.y, r_[0].z - 0.45 + 0.03), 5, ru, 0.01, 2)
    for d0, d1, z in ((0.95, 4.4, 0.0), (4.4, 6.0, 0.32), (6.0, 7.6, 0.64), (7.6, 14.9, 0.0)):   # runner follows the tiers
        c = S + toward * ((d0 + d1) / 2)
        k.rbox((1.5, d1 - d0, 0.016), (c.x, c.y, z + 0.008), 3, face, 0.0)
        for s_ in (-1, 1): e = c + uu * (s_ * 0.66); k.rbox((0.05, d1 - d0, 0.018), (e.x, e.y, z + 0.009), 4, face, 0.0)
    for d, z in ((4.4, 0.16), (6.0, 0.48)):                                          # carpeted risers with a light slot
        c = S + toward * (d - 0.006); k.rbox((1.5, 0.012, 0.32), (c.x, c.y, z), 3, ru, 0.0); k.rbox((1.3, 0.016, 0.025), (c.x, c.y, z + 0.11), 5, ru, 0.0)

    # --- proscenium: stage, gilt frame, pelmet and tie-back curtains
    c = S + toward * 0.6; k.rbox((7.9, 1.1, 0.45), (c.x, c.y, 0.225), 0, ru, 0.03); k.rbox((7.94, 1.14, 0.03), (c.x, c.y, 0.3), 7, ru, 0.008)
    f0 = S + toward * 0.12
    k.rbox((7.44, 0.16, 0.18), (f0.x, f0.y, 4.97), 7, ru, 0.04); k.rbox((7.44, 0.16, 0.1), (f0.x, f0.y, 0.86), 7, ru, 0.03)
    for s_ in (-1, 1): e = f0 + uu * (s_ * 3.63); k.rbox((0.18, 0.16, 4.2), (e.x, e.y, 2.9), 7, ru, 0.04)
    pa, pb = S - uu * 4.1 + toward * 0.5, S + uu * 4.1 + toward * 0.5
    k.curtain(pa.xy, pb.xy, 4.72, 5.8, toward.xy, 6, 26, 0.05)
    k.rbox((8.2, 0.05, 0.07), (S.x + toward.x * 0.52, S.y + toward.y * 0.52, 4.72), 7, ru, 0.015)
    for s_ in (-1, 1):
        p0, p1 = S + uu * (s_ * 4.05) + toward * 0.5, S + uu * (s_ * 2.8) + toward * 0.42
        k.curtain(p0.xy, p1.xy, 0.45, 4.9, toward.xy, 6, 6, 0.07, 0.52, 2.15)
        t = p0 + (p1 - p0) * 0.26 + toward * 0.03; k.rbox((0.7, 0.22, 0.07), (t.x, t.y, 2.15), 7, ru, 0.03)

    # --- panelled walls: sixteen bays, the three behind the screen and the door zone keep the pleated velvet
    pil = set()
    for i in range(16):
        a = th_s + i * TAU / 16
        if i in (0, 1, 15) or adiff(a, th_d) < math.radians(31): continue
        d = Vector((math.cos(a), math.sin(a), 0)); rz = a + math.pi / 2; at = lambda r, z: tuple(cc + d * r + Vector((0, 0, z)))
        k.rbox((3.2, 0.05, 5.94), at(7.99, 2.97), 8, rz, 0.0)
        k.rbox((3.2, 0.09, 0.95), at(7.95, 0.475), 0, rz, 0.01); k.rbox((3.2, 0.12, 0.05), at(7.94, 0.985), 7, rz, 0.012)
        for cz in (1.4, 4.7): k.rbox((2.3, 0.035, 0.045), at(7.95, cz), 7, rz, 0.01)
        tg = Vector((-d.y, d.x, 0))
        for s_ in (-1, 1): k.rbox((0.045, 0.035, 3.3), tuple(cc + d * 7.95 + tg * (s_ * 1.15) + Vector((0, 0, 3.05))), 7, rz, 0.01)
        k.rbox((3.2, 0.07, 0.07), at(7.95, 5.05), 7, rz, 0.012); k.rbox((3.0, 0.03, 0.035), at(7.93, 5.5), 9, rz, 0.0)
        pil.update((round(a - TAU / 32, 4), round(a + TAU / 32, 4)))
    for j, a in enumerate(sorted(pil)):
        d = Vector((math.cos(a), math.sin(a), 0)); rz = a + math.pi / 2; at = lambda r, z: tuple(cc + d * r + Vector((0, 0, z)))
        k.rbox((0.42, 0.18, 5.3), at(8.05, 2.65), 0, rz, 0.02); k.rbox((0.5, 0.22, 0.34), at(8.04, 0.17), 0, rz, 0.02); k.rbox((0.52, 0.24, 0.26), at(8.03, 5.22), 7, rz, 0.03)
        k.rbox((0.3, 0.02, 3.4), at(7.955, 2.9), 7, rz, 0.004, 1) if False else None
        sconce(k, at(7.95, 2.75), -d, 1, 11, 10, f"{P}{R}_Sconce_{j:02d}", 16)
    # --- the entrance: a draped portiere instead of a bare marble arch
    dd = Vector((math.cos(th_d), math.sin(th_d), 0)); dt = Vector((-dd.y, dd.x, 0)); dc = cc + dd * 7.85
    k.curtain((dc - dt * 2.9).xy, (dc + dt * 2.9).xy, 4.5, 5.9, (-dd).xy, 6, 18, 0.05)
    k.rbox((5.8, 0.05, 0.07), (dc.x - dd.x * 0.03, dc.y - dd.y * 0.03, 4.5), 7, th_d + math.pi / 2, 0.015)
    for s_ in (-1, 1):
        p0, p1 = dc + dt * (s_ * 2.9), dc + dt * (s_ * 1.2)
        k.curtain(p0.xy, p1.xy, 0.02, 4.6, (-dd).xy, 6, 7, 0.07, 0.58, 2.1)
        t = p0 + (p1 - p0) * 0.24 - dd * 0.03; k.rbox((0.75, 0.22, 0.07), (t.x, t.y, 2.1), 7, th_d + math.pi / 2, 0.03)
    k.finish(f"{P}{R}_Dressing", col)
    for s_ in (-1, 1):                                                               # warm wash on the stage curtains
        e = S + uu * (s_ * 3.4) + toward * 0.5
        light("SPOT", f"{P}{R}_Curtain_Wash_{0 if s_ < 0 else 1}", tuple(e + toward * 2.2 + Vector((0, 0, 5.6))), 380, (1.0, 0.7, 0.5), 0.2, (e.x, e.y, 2.4), 46, 0.8, spec=0.1)

    # --- back lounge behind the last row: consoles with lamps either side of the door
    k = Kit([BRASS, SHADE])
    for j, s_ in enumerate((-1, 1)):
        a = th_d + s_ * math.radians(52); d = Vector((math.cos(a), math.sin(a), 0)); p = cc + d * 7.45
        instance("ClassicConsole_01", f"{P}{R}_Console_{j}", (p.x, p.y, 0), a + math.pi / 2, 1.0, col)
        table_lamp(k, p.x, p.y, 0.95, 0, 1, f"{P}{R}_Console_Lamp_{j}", 9, 1.4)
        instance("brass_goblets", f"{P}{R}_Goblets_{j}", (p.x - d.y * 0.45, p.y + d.x * 0.45, 0.95), a, 1.0, col)
    L = S + toward * 11.3                                                            # champagne lounge on a carpet behind the tiers
    rug(f"{P}{R}_Lounge_Rug", "garlands", (L.x, L.y), 0, 0, col, radius=2.7)
    for j, s_ in enumerate((-1, 1)):
        p = L + uu * (s_ * 1.75); instance("Sofa_01", f"{P}{R}_Sofa_{j}", (p.x, p.y, 0), math.atan2(-s_ * uu.y, -s_ * uu.x) + math.pi / 2, 1.2, col)   # front toward the table
        q = L + uu * (s_ * 3.7) + toward * 1.3; instance("potted_plant_01", f"{P}{R}_Palm_{j}", (q.x, q.y, 0), s_, 1.7, col)
    instance("round_wooden_table_01", f"{P}{R}_Coffee_Table", (L.x, L.y, 0), 0, 0.5, col)
    instance("tea_set_01", f"{P}{R}_Tea_Set", (L.x, L.y, 0.505), 0.6, 1.0, col)
    table_lamp(k, L.x + toward.x * 2.2, L.y + toward.y * 2.2, 0.0, 0, 1, None, 0, 0.0) if False else None
    light("POINT", f"{P}{R}_Lounge_Light", (L.x, L.y, 3.2), 60, CANDLE, 0.8, spec=0.1)
    kb = Kit([WALNUT, GOLD]); bk = S + toward * 7.63                                  # the tiers end in a panelled balcony front, not a carpet block
    kb.rbox((7.66, 0.06, 0.66), (bk.x, bk.y, 0.33), 0, ru, 0.01); kb.rbox((7.7, 0.1, 0.04), (bk.x, bk.y, 0.665), 1, ru, 0.012)
    for q in range(6):
        e = bk + uu * (-3.15 + q * 1.26) + toward * 0.035
        for dz in (0.12, 0.54): kb.rbox((1.0, 0.012, 0.022), (e.x, e.y, dz), 1, ru, 0.0)
        for dx in (-0.5, 0.5): f_ = e + uu * dx; kb.rbox((0.022, 0.012, 0.44), (f_.x, f_.y, 0.33), 1, ru, 0.0)
    kb.finish(f"{P}{R}_Tier_Front", col)
    k.finish(f"{P}{R}_Lounge_Lamps", col)
    light("AREA", f"{P}{R}_Seat_Wash", tuple(mid(seats) + Vector((0, 0, 5.4))), 55, (1.0, 0.74, 0.55), 5.0, spec=0.0)
    back = S + toward * 13.6
    camera("CAM_C1", tuple(S + toward * 9.2 + Vector((0, 0, 2.45))), (S.x, S.y, 1.9), 17)
    camera("CAM_C2", tuple(S + toward * 2.0 + uu * 3.2 + Vector((0, 0, 1.5))), tuple(S + toward * 6.5 + Vector((0, 0, 0.9))), 18)
    camera("CAM_C3", tuple(back + uu * 2.5 + Vector((0, 0, 1.65))), tuple(S + toward * 3.0 + Vector((0, 0, 1.6))), 15)

def windows_in(x0, y0, x1, y1, round_room=0.0):               # round_room: inner wall radius
    """(centre, inward normal, width, z0, z1) of every window pane inside a room's bounds"""
    out = []; cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    for o in D.objects:
        if o.type != "MESH" or not o.name.startswith("Window_Glass"): continue
        pts = [o.matrix_world @ Vector(b) for b in o.bound_box]
        mn = Vector([min(p[i] for p in pts) for i in range(3)]); mx = Vector([max(p[i] for p in pts) for i in range(3)]); c = (mn + mx) / 2
        if not (x0 <= c.x <= x1 and y0 <= c.y <= y1): continue
        along_x = (mx.x - mn.x) > (mx.y - mn.y)
        n = Vector((0, 1 if cy > c.y else -1, 0)) if along_x else Vector((1 if cx > c.x else -1, 0, 0))
        w = max(mx.x - mn.x, mx.y - mn.y)
        if round_room:
            n = Vector((cx - c.x, cy - c.y, 0)).normalized(); w = max(o.dimensions.x, o.dimensions.y)
            c = Vector((cx, cy, c.z)) - n * round_room
        out.append((c, n, w, mn.z, mx.z))
    return out

def dress_window(k, c, n, w, z0, z1, mi_drape, mi_brass, mi_bar, reach=0.42, top=0.35):
    """glazing bars, a brass pole and a pair of tie-back drapes for one window"""
    tg = Vector((-n.y, n.x, 0)); rz = math.atan2(tg.y, tg.x); face = Vector((c.x, c.y, 0)) + n * 0.1
    g = Vector((c.x, c.y, 0)) + n * 0.05
    k.rbox((0.045, 0.04, z1 - z0), (g.x, g.y, (z0 + z1) / 2), mi_bar, rz, 0.0)
    for f in (0.27, 0.52, 0.76): k.rbox((w, 0.04, 0.04), (g.x, g.y, z0 + (z1 - z0) * f), mi_bar, rz, 0.0)
    zt = z1 + top; pole = face + n * 0.1
    k.cyl(0.022, w + 2 * reach + 0.3, (pole.x, pole.y, zt + 0.03), mi_brass, 10, ry=math.pi / 2, rz=rz)
    for s_ in (-1, 1):
        e = pole + tg * (s_ * (w / 2 + reach + 0.17)); k.ball(0.05, (e.x, e.y, zt + 0.03), mi_brass)
        p0 = face + tg * (s_ * (w / 2 + reach)) + n * 0.08; p1 = face + tg * (s_ * (w / 2 - 0.3)) + n * 0.08
        k.curtain(p0.xy, p1.xy, 0.06, zt, n.xy, mi_drape, 5, 0.055, 0.5, 1.95)
        t = p0 + (p1 - p0) * 0.27 + n * 0.02; k.rbox((0.4, 0.2, 0.06), (t.x, t.y, 1.95), mi_brass, rz, 0.025)

# ================================================================ 08 RESTAURANT
if want("08"):
    R = "08"; col = col_of("08_Restaurant_Fitout")
    fl = D.objects["08_Restaurant_Floor"]; pts = [fl.matrix_world @ Vector(b) for b in fl.bound_box]
    x0, x1 = min(p.x for p in pts) + 0.42, max(p.x for p in pts) - 0.42; y0, y1 = min(p.y for p in pts) + 0.42, max(p.y for p in pts) - 0.42
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    DRAPE = mat(P + "08_drape", (0.52, 0.36, 0.16), 0.5, sheen=0.7)
    CREAM = M("S5_trim_cream"); LINEN = M("linen"); PORC = M("porcelain"); GLASS = M("glass_clear")
    MIRROR = mat(P + "mirror", (0.06, 0.05, 0.045), 0.06, 0.0, coat=1.0)     # antique dark glass: a true mirror showed the blue sky probe
    k = Kit([DRAPE, BRASS, CREAM, WALNUT, GOLD, MIRROR, WARM_GLOW, WAX, MARBLE, SHADE])
    wins = windows_in(x0 - 0.3, y0 - 0.3, x1 + 0.3, y1 + 0.3)
    for c, n, w, z0, z1 in wins: dress_window(k, c, n, w, z0, z1, 0, 1, 2)
    # sconces and paintings alternate on the piers between the windows of the long walls
    for wall_y, n in ((y1, Vector((0, -1, 0))), (y0, Vector((0, 1, 0)))):
        xs = sorted(c.x for c, wn, *_ in wins if abs(c.y - wall_y) < 0.6)
        for j, (a_, b_) in enumerate(zip(xs, xs[1:])):
            p = Vector(((a_ + b_) / 2, wall_y, 0)) + n * 0.03
            if j % 2 == 0 and ART_L:
                picture(f"{P}{R}_Painting_{'N' if n.y < 0 else 'S'}{j}", ART_L[(j + (0 if n.y < 0 else 5)) % len(ART_L)], p + Vector((0, 0, 3.35)), n, 1.45, 1.05, col, 0.1)
                light("SPOT", f"{P}{R}_Picture_Light_{'N' if n.y < 0 else 'S'}{j}", tuple(p + n * 1.6 + Vector((0, 0, 5.3))), 120, (1.0, 0.86, 0.7), 0.1, tuple(p + Vector((0, 0, 3.3))), 40, 0.7, spec=0.0)
            else: sconce(k, p + Vector((0, 0, 3.0)), n, 1, 6, 7, f"{P}{R}_Sconce_{'N' if n.y < 0 else 'S'}{j}", 22)

    # --- back bar on the west wall: two mirrored shelf towers between the windows, pendants over the counter
    wy = sorted(c.y for c, wn, *_ in wins if abs(c.x - x0) < 0.6); bx = x0 + 0.54                  # the tower's back (bx - 0.21) on the wall face, bottles clear of it
    for j, (a_, b_) in enumerate(zip(wy, wy[1:])):
        ty = (a_ + b_) / 2; W, H = 2.1, 3.3
        k.rbox((0.44, W, 0.95), (bx, ty, 0.475), 3, 0, 0.015); k.rbox((0.5, W + 0.08, 0.05), (bx + 0.02, ty, 0.975), 8, 0, 0.012)
        k.rbox((0.04, W, H - 1.0), (bx - 0.19, ty, 1.0 + (H - 1.0) / 2), 5, 0, 0.0)                       # mirror back
        for s_ in (-1, 1): k.rbox((0.34, 0.07, H - 1.0), (bx - 0.04, ty + s_ * (W / 2 - 0.035), 1.0 + (H - 1.0) / 2), 3, 0, 0.01)
        for si, z in enumerate((1.62, 2.24, 2.86)):
            k.rbox((0.32, W - 0.14, 0.03), (bx - 0.04, ty, z), 3, 0, 0.006)
            k.rbox((0.012, W - 0.14, 0.012), (bx + 0.11, ty, z + 0.06), 1, 0, 0.0)                         # brass gallery rail
            for q in range(5): instance("wine_bottles_01", f"{P}{R}_Bottles_{j}_{si}_{q}", (bx - 0.05, ty - 0.72 + q * 0.36, z + 0.016), (q + si) * 1.7, 0.92, col)
        for q in range(5): instance("wine_bottles_01", f"{P}{R}_Bottles_{j}_c_{q}", (bx - 0.02, ty - 0.72 + q * 0.36, 1.0), q * 2.1, 0.92, col)
        k.rbox((0.5, W + 0.16, 0.16), (bx - 0.02, ty, H + 0.06), 3, 0, 0.03); k.rbox((0.54, W + 0.2, 0.04), (bx - 0.02, ty, H + 0.16), 4, 0, 0.012)
        k.rbox((0.03, W - 0.2, 0.02), (bx + 0.1, ty, H - 0.06), 6, 0, 0.0)                                  # warm strip under the cornice
        light("POINT", f"{P}{R}_Backbar_Light_{j}", (bx + 0.45, ty, 2.6), 26, CANDLE, 0.3, spec=0.2)
    barx = cx - (x1 - x0) / 2 + 1.4                                                                      # the stage-4 counter
    for q in range(6):                                                                                   # gilt panels on the counter front
        yy = cy - 3.3 + q * 1.32
        for dz, sz in ((0.2, (0.02, 1.0, 0.03)), (0.86, (0.02, 1.0, 0.03))): k.rbox(sz, (barx + 0.47, yy, dz), 4, 0, 0.0)
        for dy in (-0.5, 0.5): k.rbox((0.02, 0.03, 0.69), (barx + 0.47, yy + dy, 0.53), 4, 0, 0.0)
    k.tube([(barx + 0.62, cy - 3.9, 0.2), (barx + 0.62, cy + 3.9, 0.2)], 0.022, 1, 10)                  # foot rail
    for q in range(5): k.cyl(0.012, 0.2, (barx + 0.62, cy - 3.6 + q * 1.8, 0.1), 1, 8)
    for q in range(3):
        py = cy - 2.6 + q * 2.6; k.cyl(0.008, 2.3, (barx, py, 4.85), 1, 6); k.ball(0.16, (barx, py, 3.62), 9, (1, 1, 0.9), 16); k.cyl(0.05, 0.08, (barx, py, 3.78), 1, 12)
        light("POINT", f"{P}{R}_Bar_Pendant_{q}", (barx, py, 3.4), 30, CANDLE, 0.16, spec=0.3)
    k.finish(f"{P}{R}_Dressing", col)

    # --- the paper-flower centrepieces go; rose bouquets take their place
    strip_faces("08_Restaurant_Fitout", lambda c, mn: mn in ("flower_red", "leaf") and c.z < 2.0, "s6_flowers")
    A = [o for o in D.collections["09_INTERACTION_ANCHORS"].objects if o.name.startswith("SEAT_Dine_")]
    tables = {}
    for o in A: tables.setdefault(o.name[:12], []).append(o.matrix_world.translation.copy())
    for ti, (tn, ps) in enumerate(sorted(tables.items())):
        t = sum(ps, Vector()) / len(ps); bouquet(f"{P}{R}_Bouquet_{ti}", (t.x + 0.12, t.y - 0.08, 0.97), 0.17, col, ti)

    # --- window tables for two: one dressed table modelled once, eight placements
    k = Kit([LINEN, PORC, BRASS, GLASS, WAX, WARM_GLOW])
    prof = [(0.0, 0.765), (0.5, 0.765), (0.53, 0.75), (0.55, 0.6), (0.6, 0.35), (0.64, 0.005)]      # the cloth reaches the floor
    k.sheet([[Vector(((r + (0.035 * math.sin(i / 60 * TAU * 9) + 0.015 * math.sin(i / 60 * TAU * 23)) * max(0, 0.765 - z) / 0.66) * math.cos(i / 60 * TAU),
                      (r + (0.035 * math.sin(i / 60 * TAU * 9) + 0.015 * math.sin(i / 60 * TAU * 23)) * max(0, 0.765 - z) / 0.66) * math.sin(i / 60 * TAU), z)) for i in range(61)] for r, z in prof], 0)
    for s_ in (-1, 1):
        px = s_ * 0.3
        k.lathe([(0, 0.768), (0.11, 0.768), (0.14, 0.778), (0.145, 0.788)], (px, 0, 0), 1, 28); k.lathe([(0, 0.789), (0.095, 0.789), (0.108, 0.798)], (px, 0, 0), 1, 28)
        for dy, ln in ((-0.19, 0.2), (0.18, 0.21), (0.215, 0.17)): k.rbox((ln, 0.014, 0.004), (px, dy, 0.771), 2, 0, 0.0)
        for gy, sc in ((0.2, 1.0), (0.27, 0.85)):
            k.lathe([(0, 0.768), (0.035, 0.768), (0.005, 0.782), (0.005, 0.87), (0.032, 0.9), (0.042, 0.96), (0.037, 1.01)], (px + s_ * -0.12, gy * -s_, 0), 3, 16, (sc, sc, 1))
    k.lathe([(0, 0.768), (0.05, 0.768), (0.035, 0.79), (0.055, 0.86), (0.03, 0.92), (0.04, 0.94)], (0, 0.14, 0), 2, 16)       # brass bud vase
    for dx in (-0.08, 0.08):
        k.cyl(0.03, 0.01, (dx, -0.16, 0.773), 2, 12); k.cyl(0.022, 0.07, (dx, -0.16, 0.81), 4, 10); k.ball(0.01, (dx, -0.16, 0.86), 5, (1, 1, 1.9), 8)   # votive candles
    src = None; n2 = 0
    for wall_y, sgn in ((y1, -1), (y0, 1)):
        for c, wn, *_ in wins:
            if abs(c.y - wall_y) > 0.6 or abs(c.x - x0) < 3.6: continue          # the two windows nearest the bar stay clear for the stools
            tx, ty = c.x, wall_y + sgn * 1.75; nm = f"{P}{R}_Table2_{n2:02d}"
            if src is None: src = k.finish(nm, col, (tx, ty, 0))
            else: copy_of(src, nm, (tx, ty, 0), 0, col)
            for s_ in (-1, 1): instance("dining_chair_02", f"{P}{R}_Chair2_{n2:02d}_{0 if s_ < 0 else 1}", (tx + s_ * 0.95, ty, 0), math.pi / 2 * s_ + math.pi, 1.0, col)
            bouquet(f"{P}{R}_Bouquet2_{n2:02d}", (tx, ty + 0.14, 0.77), 0.1, col, n2); light("POINT", f"{P}{R}_Votive_{n2:02d}", (tx, ty - 0.16, 1.0), 5, (1.0, 0.6, 0.3), 0.03, spec=0.1); n2 += 1
    print("S6_TABLES2", n2, flush=True)
    for j, xx in enumerate((cx - 3.3, cx + 3.9)): rug(f"{P}{R}_Rug_{j}", "lahore", (xx, cy - 0.3), math.pi / 2, 2.5, col)
    f = D.objects.get("S5_08_Fill")
    if f: f.data.energy = f.data.energy * 0.5 if not f.get("s6") else f.data.energy; f["s6"] = 1          # candle-lit, not office-lit
    camera("CAM_D4", (cx - 2.0, cy + 1.0, 1.55), (x0 + 0.5, cy - 0.5, 1.7), 18)
    camera("CAM_D5", (cx + 5.5, y1 - 4.6, 1.5), (cx - 1.0, y1 - 0.3, 1.5), 20)

# ================================================================ 13 STAR OBSERVATORY
if want("13"):
    R = "13"; col = col_of("13_Observatory_Fitout")
    fl = D.objects["13_Star Observatory_Floor"]; cc = sum((fl.matrix_world @ Vector(b) for b in fl.bound_box), Vector()) / 8; cc.z = 0; RI = 7.4
    cf = D.objects.get("Corridor_04_13_Floor"); dv = (sum((cf.matrix_world @ Vector(b) for b in cf.bound_box), Vector()) / 8 - cc) if cf else Vector((-1, 0, 0))
    th_d = math.atan2(dv.y, dv.x); adiff = lambda a, b: abs(((a - b + math.pi) % TAU) - math.pi)
    GLOBE = Vector((63.8, -2.2, 0)); CASES = (math.pi / 4, 3 * math.pi / 4, 5 * math.pi / 4, 7 * math.pi / 4)
    strip_faces("13_Observatory_Fitout", lambda c, mn: mn in ("iron", "glass_clear", "velvet_blue") or (mn == "brass" and c.x > 66.4) or math.hypot(c.x - GLOBE.x, c.y - GLOBE.y) < 0.75, "s6_scope")
    dg = bpy.context.evaluated_depsgraph_get(); ok, hit, *_ = scene.ray_cast(dg, Vector((cc.x + 1.6, cc.y + 1.6, 2.0)), Vector((0, 0, -1)), distance=3.0); zp = hit.z if ok else 0.0   # top of the walnut platform
    NIGHT = star_mat(P + "13_star_window", 1.3, 9.0); DOME = star_mat(P + "13_star_dome", 0.55, 3.2)
    for o in D.objects:                                                              # the windows look out on the Milky Way
        if o.type == "MESH" and o.name.startswith("Window_Glass"):
            c = sum((o.matrix_world @ Vector(b) for b in o.bound_box), Vector()) / 8
            if math.hypot(c.x - cc.x, c.y - cc.y) < RI + 1.2 and o.material_slots: o.material_slots[0].link = "OBJECT"; o.material_slots[0].material = NIGHT
    LEATHER = [mat(P + f"book_{i}", c, 0.5) for i, c in enumerate(((0.16, 0.03, 0.03), (0.03, 0.08, 0.05), (0.03, 0.04, 0.12), (0.2, 0.12, 0.05), (0.07, 0.05, 0.04)))]
    CEL = mat(P + "13_celestial", (0.015, 0.03, 0.14), 0.25, coat=0.6); CREAMP = mat(P + "13_page", (0.8, 0.74, 0.6), 0.7)
    k = Kit([BRASS, WALNUT, GOLD, M("glass_clear"), CEL, WARM_GLOW, WAX, DOME, CREAMP] + LEATHER)

    # --- the great refractor: brass tube on a walnut tripod, eyepiece where the anchor expects it
    E = Vector((67.28, -0.4, zp + 1.45)); d = Vector((1.52, 0.85, 1.9)).normalized(); pv = E + d * 1.45
    k.tube([E + d * 0.32, E + d * 3.05], 0.105, 0, 20); k.tube([E + d * 2.75, E + d * 3.3], 0.128, 0, 20)          # main tube and dew shield
    k.tube([E + d * 0.06, E + d * 0.36], 0.05, 0, 14); k.tube([E - d * 0.02, E + d * 0.08], 0.032, 1, 12)          # drawtube, eyepiece
    for t in (0.34, 0.9, 1.45, 2.1, 2.74, 3.28): k.tube([E + d * (t - 0.02), E + d * (t + 0.02)], 0.118 if t < 2.7 else 0.14, 2, 20)
    k.tube([E + d * 3.26, E + d * 3.27], 0.118, 3, 20)
    side = d.cross(Vector((0, 0, 1))).normalized(); upv = side.cross(d)
    k.tube([E + d * 0.5 + upv * 0.17, E + d * 1.25 + upv * 0.17], 0.028, 0, 10)                                       # finder
    for t in (0.6, 1.15): k.tube([E + d * t + upv * 0.1, E + d * t + upv * 0.16], 0.012, 0, 6)
    k.ball(0.1, pv - Vector((0, 0, 0.16)), 0); k.tube([pv - Vector((0, 0, 0.16)), pv], 0.04, 0, 10)
    for i in range(3):
        a = i / 3 * TAU + 0.5; foot = Vector((pv.x + 0.95 * math.cos(a), pv.y + 0.95 * math.sin(a), zp))
        k.tube([pv - Vector((0, 0, 0.2)), foot], 0.032, 1, 8); k.ball(0.04, foot + Vector((0, 0, 0.03)), 0)
        k.tube([pv - Vector((0, 0, 0.2)) + (foot - pv) * 0.55, Vector((pv.x, pv.y, zp + 0.75))], 0.008, 0, 6)       # spreader chains
    k.ball(0.05, Vector((pv.x, pv.y, zp + 0.75)), 0)

    # --- celestial globe in a brass meridian on a walnut stand
    gc = Vector((GLOBE.x, GLOBE.y, 1.18)); zg = 0.0        # off the platform: on the floor; k.ball(0.5, gc, 4, (1, 1, 1), 32)
    ring(k, 0.54, gc, 0, 0.014, math.pi / 2, 0.4); ring(k, 0.58, gc, 0, 0.016); ring(k, 0.505, gc, 2, 0.006, math.radians(66.5), 1.2); ring(k, 0.505, gc, 2, 0.006, math.radians(40), 2.4)
    for i in range(46):                                                              # gilt stars on the sphere
        z = 1 - (i + 0.5) / 46 * 2; ph = i * 2.39996; rr = math.sqrt(1 - z * z); k.ball(0.011 + 0.008 * (i % 3 == 0), gc + Vector((rr * math.cos(ph), rr * math.sin(ph), z)) * 0.5, 2, (1, 1, 1), 6)
    for i in range(4):
        a = i / 4 * TAU + 0.4; top = gc + Vector((0.58 * math.cos(a), 0.58 * math.sin(a), 0)); foot = Vector((gc.x + 0.5 * math.cos(a), gc.y + 0.5 * math.sin(a), zg))
        k.tube([top, Vector((gc.x + 0.2 * math.cos(a), gc.y + 0.2 * math.sin(a), zg + 0.55)), foot], 0.028, 1, 8)
    k.cyl(0.18, 0.04, (gc.x, gc.y, zg + 0.3), 1, 20)
    # --- armillary sphere, books and an hourglass
    ac = Vector((cc.x + 2.3, cc.y - 1.7, zp)); k.rbox((0.46, 0.46, 0.9), ac + Vector((0, 0, 0.45)), 1, 0.5, 0.02); k.rbox((0.56, 0.56, 0.05), ac + Vector((0, 0, 0.92)), 1, 0.5, 0.015)
    k.lathe([(0, 0.94), (0.12, 0.94), (0.1, 0.97), (0.025, 1.0), (0.02, 1.2)], tuple(ac), 0, 16); am = ac + Vector((0, 0, 1.55))
    for tl, tu in ((0, 0), (math.pi / 2, 0), (math.pi / 2, math.pi / 2), (math.radians(23.5), 0.7), (math.radians(66.5), 0.7)): ring(k, 0.34, am, 0, 0.009, tl, tu, 32)
    k.tube([am + Vector((0, -0.14, -0.36)), am + Vector((0, 0.14, 0.36))], 0.006, 0, 6); k.ball(0.06, am, 2)
    bk = Vector((GLOBE.x + 1.3, GLOBE.y - 0.5, 0)); z = 0.0
    for i, (w, dpt, h, rz) in enumerate(((0.34, 0.25, 0.06, 0.2), (0.3, 0.22, 0.05, -0.15), (0.26, 0.2, 0.045, 0.5))):
        k.rbox((w, dpt, h), (bk.x, bk.y, z + h / 2), 9 + i, rz, 0.008); k.rbox((w - 0.02, dpt - 0.012, h - 0.016), (bk.x + 0.008 * math.cos(rz), bk.y + 0.008 * math.sin(rz), z + h / 2), 8, rz, 0.0); z += h
    hg = bk + Vector((0.45, 0.1, 0))
    k.lathe([(0, 0.02), (0.05, 0.03), (0.055, 0.07), (0.008, 0.125), (0.055, 0.18), (0.05, 0.22), (0, 0.23)], (hg.x, hg.y, 0), 3, 16)
    for z in (0.01, 0.24): k.cyl(0.07, 0.02, (hg.x, hg.y, z), 0, 16)
    for i in range(3): a = i / 3 * TAU; k.cyl(0.006, 0.23, (hg.x + 0.062 * math.cos(a), hg.y + 0.062 * math.sin(a), 0.125), 0, 6)

    # --- library wall: bookcases, gilt panels and sconces round the drum, a shallow star dome overhead
    for j, a in enumerate(CASES):
        if adiff(a, th_d) < math.radians(28): continue
        dr = Vector((math.cos(a), math.sin(a), 0)); tg = Vector((-dr.y, dr.x, 0)); rz = a + math.pi / 2; W, H = 2.3, 3.5; c = cc + dr * 7.08
        k.rbox((W, 0.42, 0.14), tuple(c + Vector((0, 0, 0.07))), 1, rz, 0.01); k.rbox((W + 0.1, 0.5, 0.14), tuple(c + Vector((0, 0, H + 0.07))), 1, rz, 0.03); k.rbox((W + 0.14, 0.54, 0.03), tuple(c + Vector((0, 0, H + 0.15))), 2, rz, 0.01)
        k.rbox((W, 0.03, H), tuple(c + dr * 0.19 + Vector((0, 0, H / 2))), 1, rz, 0.0)
        for s_ in (-1, 1): k.rbox((0.06, 0.42, H), tuple(c + tg * (s_ * (W / 2 - 0.03)) + Vector((0, 0, H / 2))), 1, rz, 0.008)
        for si in range(6):
            z = 0.14 + si * 0.56; k.rbox((W - 0.12, 0.38, 0.03), tuple(c + Vector((0, 0, z))), 1, rz, 0.0); x = -W / 2 + 0.1; bi = 0
            while x < W / 2 - 0.16:
                bw = 0.035 + 0.03 * ((bi * 31 + si * 17 + j * 5) % 7) / 7; bh = 0.3 + 0.17 * ((bi * 13 + si * 29 + j) % 9) / 9
                if (bi + si * 3 + j) % 11 != 10: k.rbox((bw, 0.2 + 0.05 * (bi % 3), bh), tuple(c + tg * (x + bw / 2) - dr * 0.03 + Vector((0, 0, z + 0.015 + bh / 2))), 9 + (bi * 7 + si + j) % 5, rz, 0.0)
                x += bw + 0.004; bi += 1
    nb = 24
    for i in range(nb):
        a = th_d + (i + 0.5) * TAU / nb; dr = Vector((math.cos(a), math.sin(a), 0)); tg = Vector((-dr.y, dr.x, 0)); rz = a + math.pi / 2
        if adiff(a, th_d) < math.radians(24) or min(adiff(a, q) for q in CASES) < math.radians(13): continue
        c = cc + dr * (RI - 0.035)
        for cz in (1.5, 5.3): k.rbox((1.34, 0.03, 0.04), tuple(c + Vector((0, 0, cz))), 2, rz, 0.008)
        for s_ in (-1, 1): k.rbox((0.04, 0.03, 3.8), tuple(c + tg * (s_ * 0.67) + Vector((0, 0, 3.4))), 2, rz, 0.008)
        if i % 2 == 0: sconce(k, tuple(c + Vector((0, 0, 3.2))), -dr, 0, 5, 6, f"{P}{R}_Sconce_{i:02d}", 18)
    k.lathe([(RI + 0.05, 12.4), (RI - 0.25, 13.2), (RI - 1.2, 13.95), (RI - 2.8, 14.5), (RI - 4.9, 14.8), (0.0, 14.88)], (cc.x, cc.y, 0), 7, 64)
    for i in range(12):                                                              # gilt ribs
        a = i / 12 * TAU; k.tube([Vector((cc.x + r * math.cos(a), cc.y + r * math.sin(a), z - 0.02)) for r, z in ((RI, 12.4), (RI - 0.3, 13.2), (RI - 1.25, 13.95), (RI - 2.85, 14.5), (RI - 4.95, 14.8), (0.6, 14.86))], 0.035, 2, 6)
    k.cyl(0.7, 0.06, (cc.x, cc.y, 14.82), 2, 32)
    k.finish(f"{P}{R}_Dressing", col)

    # --- a reading corner on a round carpet, a desk with a lamp opposite
    rug(f"{P}{R}_Rug", "garlands", (64.9, 3.0), 0, 0, col, radius=2.1)
    instance("ArmChair_01", f"{P}{R}_Armchair_2", (64.0, 4.6, 0), math.atan2(2.4 - 4.6, 64.4 - 64.0) - math.pi / 2, 0.94, col)
    a = 3 * math.pi / 2; dr = Vector((math.cos(a), math.sin(a), 0)); p = cc + dr * 6.95
    instance("ClassicConsole_01", f"{P}{R}_Desk", (p.x, p.y, 0), a + math.pi / 2, 1.15, col)
    kl = Kit([BRASS, SHADE]); table_lamp(kl, p.x - dr.y * 0.55, p.y + dr.x * 0.55, 1.09, 0, 1, f"{P}{R}_Desk_Lamp", 9, 1.3); kl.finish(f"{P}{R}_Desk_Lamp_Mesh", col)
    instance("vintage_binocular", f"{P}{R}_Binocular", (p.x + dr.y * 0.4, p.y - dr.x * 0.4, 1.1), a, 1.0, col)
    light("SPOT", f"{P}{R}_Scope_Spot", (cc.x - 2.5, cc.y - 3.0, 9.5), 1500, (1.0, 0.82, 0.62), 0.3, tuple(pv), 30, 0.6, spec=0.6)
    light("SPOT", f"{P}{R}_Globe_Spot", (gc.x + 1.0, gc.y - 1.5, 7.0), 520, (1.0, 0.82, 0.62), 0.2, tuple(gc), 22, 0.6, spec=0.5)
    light("SPOT", f"{P}{R}_Moon_Shaft", (cc.x, cc.y, 12.0), 2600, (0.6, 0.72, 1.0), 0.6, (cc.x, cc.y, 0), 52, 0.9, spec=0.2)
    f = D.objects.get("S5_13_Fill")
    if f and not f.get("s6"): f.data.energy *= 0.45; f["s6"] = 1
    camera("CAM_O1", (cc.x - 6.0, cc.y - 1.3, 1.65), (cc.x + 1.0, cc.y + 0.4, 2.3), 16)
    camera("CAM_O2", (cc.x + 4.6, cc.y - 3.4, 1.6), (GLOBE.x, GLOBE.y + 1.0, 2.2), 18)
    camera("CAM_O3", (cc.x - 5.6, cc.y + 0.6, 1.5), (cc.x + 2.0, cc.y - 0.5, 8.5), 14)

# ================================================================ 06 PORTRAIT STUDIO
if want("06"):
    R = "06"; col = col_of("06_Studio_Fitout"); RI = 8.4
    fl = D.objects["06_Portrait Studio_Floor"]; cc = sum((fl.matrix_world @ Vector(b) for b in fl.bound_box), Vector()) / 8; cc.z = 0
    AN = D.collections["09_INTERACTION_ANCHORS"].objects
    dais = AN["PORTRAIT_Dais"].matrix_world.translation.copy(); dais.z = 0
    easels = [AN[f"PORTRAIT_Easel_{i}"].matrix_world.translation.copy() for i in (1, 2, 3)]
    bd = math.radians(-100); back = Vector((math.cos(bd), math.sin(bd), 0)); toward = -back; side = Vector((-toward.y, toward.x, 0))   # backdrop south of the dais, clear of the door
    rf = math.atan2(toward.y, toward.x) - math.pi / 2                                # box local +Y = from the backdrop to the room
    BACKDROP = mat(P + "06_backdrop", (0.2, 0.17, 0.15), 0.92); LINEN = mat(P + "06_linen", (0.82, 0.76, 0.64), 0.85, sheen=0.3)
    CANVAS = mat(P + "06_canvas_back", (0.62, 0.55, 0.42), 0.9); GLASSJ = M("glass_clear")
    PAINTS = [mat(P + f"06_paint_{i}", c, 0.4) for i, c in enumerate(((0.55, 0.05, 0.06), (0.05, 0.12, 0.4), (0.7, 0.5, 0.08), (0.85, 0.82, 0.75), (0.08, 0.3, 0.12)))]
    k = Kit([WALNUT, BRASS, BACKDROP, BLACK, WARM_GLOW, LINEN, M("S5_trim_cream"), WAX, GOLD, CANVAS, GLASSJ] + PAINTS)

    # --- painted backdrop on its stand, sweeping onto the floor
    B = dais + back * 3.5; prof = [(0, 3.5), (0, 2.6), (0, 1.7), (0, 0.9), (0.03, 0.45), (0.12, 0.2), (0.3, 0.07), (0.6, 0.03), (1.0, 0.024), (1.35, 0.022)]
    k.sheet([[B + side * (-2.2 + 4.4 * i / 14) + toward * (fw + 0.03 * math.sin(i * 1.9) * (z > 0.5)) + Vector((0, 0, z)) for i in range(15)] for fw, z in prof], 2)
    for s_ in (-1, 1):
        u = B + side * (s_ * 2.35) - toward * 0.05; k.tube([u + Vector((0, 0, 0.02)), u + Vector((0, 0, 3.56))], 0.03, 0, 8)
        for q in (-1, 1): k.tube([u + Vector((0, 0, 0.5)), u + toward * (q * 0.55) + Vector((0, 0, 0.02))], 0.022, 0, 6)
    k.tube([B - side * 2.45 - toward * 0.05 + Vector((0, 0, 3.53)), B + side * 2.45 - toward * 0.05 + Vector((0, 0, 3.53))], 0.028, 1, 8)

    # --- plate camera on a walnut tripod, looking at the sitter
    C = dais + toward * 3.4 - side * 0.5; f = (dais - C).normalized(); rc = math.atan2(f.y, f.x) - math.pi / 2; hz = 1.42
    k.rbox((0.34, 0.2, 0.34), C + Vector((0, 0, hz)), 0, rc, 0.015); k.rbox((0.26, 0.3, 0.26), C + f * 0.25 + Vector((0, 0, hz)), 3, rc, 0.03, 2)
    for t in (0.14, 0.2, 0.26, 0.32, 0.38): k.rbox((0.275, 0.012, 0.275), C + f * t + Vector((0, 0, hz)), 3, rc, 0.0)                # bellows pleats
    k.rbox((0.3, 0.035, 0.3), C + f * 0.42 + Vector((0, 0, hz)), 0, rc, 0.012); k.tube([C + f * 0.43 + Vector((0, 0, hz)), C + f * 0.56 + Vector((0, 0, hz))], 0.055, 1, 16)
    k.tube([C + f * 0.555 + Vector((0, 0, hz)), C + f * 0.565 + Vector((0, 0, hz))], 0.045, 10, 16); k.rbox((0.4, 0.5, 0.03), C + f * 0.12 + Vector((0, 0, hz - 0.19)), 0, rc, 0.008)
    for i in range(3):
        a = i / 3 * TAU + rc; k.tube([C + Vector((0, 0, hz - 0.2)), C + Vector((0.6 * math.cos(a), 0.6 * math.sin(a), 0.02))], 0.022, 0, 8)
    k.sheet([[C - f * (0.08 + 0.3 * j / 5) + Vector((-f.y, f.x, 0)) * (0.24 * (i / 4 - 0.5) * 2) + Vector((0, 0, hz + 0.18 - 0.5 * (j / 5) ** 1.5 - 0.06 * abs(i - 2))) for i in range(5)] for j in range(6)], 3)   # focusing cloth

    # --- two studio lamps on stands, aimed at the dais
    for j, s_ in enumerate((-1, 1)):
        Lp = dais + toward * 2.7 + side * (s_ * 3.0); aim = (dais + Vector((0, 0, 1.3)) - (Lp + Vector((0, 0, 2.5)))).normalized(); head = Lp + Vector((0, 0, 2.5))
        k.tube([Lp + Vector((0, 0, 0.03)), head], 0.016, 1, 8)
        for i in range(3): a = i / 3 * TAU + j; k.tube([Lp + Vector((0, 0, 0.5)), Lp + Vector((0.45 * math.cos(a), 0.45 * math.sin(a), 0.02))], 0.012, 1, 6)
        k.tube([head - aim * 0.16, head + aim * 0.02, head + aim * 0.2], 0.2, 1, 20); k.ball(0.19, head + aim * 0.17, 4, (1, 1, 1), 12)
        light("SPOT", f"{P}{R}_Studio_Lamp_{j}", tuple(head + aim * 0.3), 300, (1.0, 0.86, 0.7), 0.25, tuple(dais + Vector((0, 0, 1.2))), 50, 0.7, spec=0.5)

    # --- two portrait stations face to face on the dais: each person sits on a stool and paints the other across a 3 m gap,
    #     the easel offset to one side so the canvas never blocks the sitter (audit: the old easels blocked the line of sight at 5.75 m)
    OLD_EASELS = (Vector((-33.5, 36.33, 0)), Vector((-39.21, 35.83, 0)))
    strip_faces("06_Studio_Fitout", lambda c, mn: any((c.xy - e.xy).length < 1.0 for e in OLD_EASELS) and (mn.startswith("canvas_") or mn in ("Dark_Walnut", "brass")), "s6_old_easels")
    zd = 0.31; STATIONS = []
    for j, sgn in enumerate((-1, 1)):
        seat = dais + Vector((sgn * 1.5, 0, 0)); look = Vector((-sgn, 0, 0)); off = Vector((0, -sgn * 0.45, 0)) * -1
        ez = dais + Vector((sgn * 0.8, sgn * 0.45, 0)); rz = math.atan2(look.y, look.x) - math.pi / 2
        STATIONS.append((seat, ez, look))
        k.lathe([(0, 0.5), (0.17, 0.5), (0.18, 0.47), (0.16, 0.44), (0, 0.44)], (seat.x, seat.y, zd), 0, 20)                     # stool, top 0.5 above the dais
        for i in range(3): a = i / 3 * TAU + j; k.tube([seat + Vector((0.08 * math.cos(a), 0.08 * math.sin(a), zd + 0.44)), seat + Vector((0.2 * math.cos(a), 0.2 * math.sin(a), zd + 0.01))], 0.015, 0, 6)
        feet = [ez + Vector((0, 0, zd)) - look * 0.28 + Vector((-look.y, look.x, 0)) * (q * 0.32) for q in (-1, 1)] + [ez + Vector((0, 0, zd)) + look * 0.42]
        top = ez + Vector((0, 0, zd + 1.95))
        for f_ in feet: k.tube([f_, top], 0.018, 0, 6)                                                                         # easel legs
        cz = zd + 1.15; cpos = ez - look * 0.18 + Vector((0, 0, cz))                                                       # canvas faces its painter (look is from painter to sitter)
        k.rbox((0.62, 0.025, 0.78), cpos, 9, rz, 0.004, 1, -0.12 * 0); k.rbox((0.7, 0.05, 0.03), cpos - Vector((0, 0, 0.42)), 0, rz, 0.005)
        k.rbox((0.56, 0.006, 0.7), cpos - look * 0.016, 11 + j * 3, rz, 0.0)                                                 # the portrait in progress
        t = seat + Vector((0, -sgn * 0.75, 0))                                                                               # taboret at the painter's side
        k.rbox((0.42, 0.34, 0.035), t + Vector((0, 0, zd + 0.62)), 0, 0, 0.006)
        for sx in (-1, 1):
            for sy in (-1, 1): k.rbox((0.03, 0.03, 0.62), t + Vector((sx * 0.18, sy * 0.14, zd + 0.31)), 0, 0, 0.005)
        for q in range(3):
            jp = t + Vector((-0.12 + q * 0.12, 0.05, zd + 0.64)); k.cyl(0.03, 0.09, jp + Vector((0, 0, 0.045)), 10, 12)
            for b in range(4): a = b * 1.7 + q; k.tube([jp + Vector((0, 0, 0.02)), jp + Vector((0.025 * math.cos(a), 0.025 * math.sin(a), 0.24 + 0.03 * b))], 0.004, 11 + (b + q) % 5, 5)
        for b in range(5): a = b * 1.2; k.ball(0.013, t + Vector((0.07 * math.cos(a), -0.06 + 0.05 * math.sin(a), zd + 0.665)), 11 + b, (1, 1, 0.4), 6)
    wins = windows_in(cc.x - 9.5, cc.y - 9.5, cc.x + 9.5, cc.y + 9.5, RI)
    for c, n, w, z0, z1 in wins: dress_window(k, c, n, w, z0, z1, 5, 1, 6, 0.36, 0.3)
    angs = sorted(math.atan2(c.y - cc.y, c.x - cc.x) for c, *_ in wins); npier = 0
    for a0, a1 in zip(angs, angs[1:]):
        if a1 - a0 > math.radians(36): continue                                      # the door bay
        a = (a0 + a1) / 2; dr = Vector((math.cos(a), math.sin(a), 0)); p = cc + dr * (RI - 0.03)
        if npier % 3 == 1: sconce(k, tuple(p + Vector((0, 0, 2.9))), -dr, 1, 4, 7, f"{P}{R}_Sconce_{npier:02d}", 20)
        elif ART:
            pth = (ART_L + ART_P)[(npier * 5 + 3) % len(ART)]; tall = "_P" in os.path.basename(pth)
            picture(f"{P}{R}_Painting_{npier:02d}", pth, p + Vector((0, 0, 2.75)), -dr, 0.85 if tall else 1.25, 1.15 if tall else 0.92, col, 0.09)
        if npier in (4, 9):                                                          # finished canvases stacked against the wall
            tgv = Vector((-dr.y, dr.x, 0)); rz = a + math.pi / 2
            for q, (wd, hd) in enumerate(((1.1, 1.4), (0.9, 1.1), (0.7, 0.9))):
                k.rbox((wd, 0.035, hd), tuple(cc + dr * (RI - 0.34 - q * 0.09) + tgv * (q * 0.22 - 0.2) + Vector((0, 0, hd / 2 * 0.97))), 9, rz, 0.004, 1, 0.22 if dr.y * math.cos(rz) - dr.x * math.sin(rz) < 0 else -0.22)
        npier += 1
    # ceiling rose over the chandelier
    for r_, w_ in ((0.5, 0.07), (1.5, 0.05), (3.2, 0.06)): k.lathe([(r_, 5.99), (r_ + w_ / 2, 5.94), (r_ + w_, 5.99)], (cc.x, cc.y, 0), 8, 64)
    k.lathe([(0, 5.9), (0.3, 5.93), (0.5, 5.99)], (cc.x, cc.y, 0), 8, 32)
    k.finish(f"{P}{R}_Dressing", col)

    rug(f"{P}{R}_Rug", "garlands", (dais.x, dais.y), rf, 5.0, col)
    ch = cc + Vector((6.5, 1.2, 0)); instance("vintage_day_bed", f"{P}{R}_Chaise", (ch.x, ch.y, 0), math.pi / 2, 1.0, col)
    instance("potted_plant_01", f"{P}{R}_Palm_0", (cc.x + 6.9, cc.y - 1.3, 0), 0.5, 1.7, col); instance("potted_plant_01", f"{P}{R}_Palm_1", (cc.x - 2.2, cc.y - 7.4, 0), 2.0, 1.5, col)
    pc = cc + Vector((math.cos(math.radians(-150)), math.sin(math.radians(-150)), 0)) * 7.2
    instance("ClassicConsole_01", f"{P}{R}_Console", (pc.x, pc.y, 0), math.radians(-150) + math.pi / 2, 1.0, col)
    instance("marble_bust_01", f"{P}{R}_Bust", (pc.x, pc.y, 0.95), math.radians(-150) + math.pi + math.pi / 2, 1.3, col)
    f_ = D.objects.get("S5_06_Fill")
    if f_ and not f_.get("s6"): f_.data.energy *= 0.6; f_["s6"] = 1
    camera("CAM_S1", (cc.x + 5.2, cc.y + 5.4, 1.65), (dais.x - 1.0, dais.y - 1.2, 1.3), 16)
    camera("CAM_S2", (cc.x - 5.5, cc.y - 1.5, 1.55), (dais.x + 0.5, dais.y + 0.5, 1.3), 18)
    camera("CAM_S3", tuple(dais + toward * 5.6 + side * 2.2 + Vector((0, 0, 1.6))), tuple(dais + Vector((0, 0, 1.4))), 22)

# ================================================================ 09 THE CRIMSON ROOM (secret gift room)
if want("09"):
    R = "09"; col = col_of("09_Gift_Room_Fitout")
    fl = D.objects["09_Secret Gift Room_Floor"]; pts = [fl.matrix_world @ Vector(b) for b in fl.bound_box]
    x0, x1 = min(p.x for p in pts) + 0.42, max(p.x for p in pts) - 0.42; y0, y1 = min(p.y for p in pts) + 0.42, max(p.y for p in pts) - 0.42
    pd = D.objects["GIFT_Pedestal"].matrix_world.translation.copy(); pd.z = 0
    CARPET = mat(P + "09_carpet", (0.085, 0.008, 0.018), 1.0, sheen=0.06); CEILM = mat(P + "09_ceiling", (0.05, 0.012, 0.02), 0.7)
    for sl in fl.material_slots:
        if sl.material and sl.material.name in ("Burgundy_Velvet", CARPET.name): sl.link = "OBJECT"; sl.material = CARPET
    ROSE_R = mat(P + "09_rose", (0.5, 0.01, 0.035), 0.45, sheen=0.5); STEM = mat(P + "09_stem", (0.03, 0.14, 0.04), 0.5)
    PAPER = [mat(P + "09_paper_ivory", (0.88, 0.83, 0.74), 0.45), mat(P + "09_paper_red", (0.4, 0.02, 0.05), 0.4), mat(P + "09_paper_gold", (0.7, 0.52, 0.24), 0.35, 0.6)]
    k = Kit([VELVET, GOLD, CEILM, WAX, WARM_GLOW, MARBLE, ROSE_R, STEM, BRASS] + PAPER)

    # the window surrounds of this room stand proud of the drapes that are meant to hide the windows; the old pale rose makes way for the red one
    strip_faces("Window_Surrounds_Glazing", lambda c, mn: x0 + 0.02 < c.x < x1 - 0.02 and y0 + 0.02 < c.y < y1 - 0.02 and c.z < 5.0, "s6_09_surrounds")
    strip_faces("09_Gift_Room_Fitout", lambda c, mn: mn in ("rose_petal", "leaf") and c.z > 1.2 and math.hypot(c.x - pd.x, c.y - pd.y) < 0.45, "s6_rose")
    DOMEG = mat(P + "09_dome_glass", (0.95, 0.98, 1.0), 0.02, alpha=0.07, coat=1.0)
    for sl in D.objects["09_Gift_Room_Fitout"].material_slots:
        if sl.material and sl.material.name in ("glass_clear", DOMEG.name): sl.link = "OBJECT"; sl.material = DOMEG
    # --- dark coffered ceiling with a gilt border and rose, a pleated pelmet over the wall drapes
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    k.rbox((x1 - x0, y1 - y0, 0.04), (cx, cy, 4.975), 2, 0, 0.0)
    for (sx, sy, px, py) in ((x1 - x0 - 1.6, 0.06, cx, y0 + 0.8), (x1 - x0 - 1.6, 0.06, cx, y1 - 0.8), (0.06, y1 - y0 - 1.6, x0 + 0.8, cy), (0.06, y1 - y0 - 1.6, x1 - 0.8, cy)): k.rbox((sx, sy, 0.05), (px, py, 4.945), 1, 0, 0.015)
    chn = D.objects.get("Chandelier_03_inst.001"); cz = chn.location if chn else Vector((pd.x, pd.y - 2.6, 0))
    for r_, w_ in ((0.35, 0.08), (0.9, 0.05), (1.6, 0.05)): k.lathe([(r_, 4.955), (r_ + w_ / 2, 4.9), (r_ + w_, 4.955)], (cz.x, cz.y, 0), 1, 48)
    for (a_, b_, nrm) in (((x0 + 0.5, y0 + 0.5), (x1 - 0.5, y0 + 0.5), (0, 1)), ((x1 - 0.5, y1 - 0.5), (x0 + 0.5, y1 - 0.5), (0, -1)), ((x0 + 0.5, y1 - 0.5), (x0 + 0.5, y0 + 0.5), (1, 0)), ((x1 - 0.5, y0 + 0.5), (x1 - 0.5, y1 - 0.5), (-1, 0))):
        ln = (Vector(b_) - Vector(a_)).length; k.curtain(a_, b_, 4.25, 4.96, nrm, 0, int(ln / 0.42), 0.05, cols=int(ln / 0.42) * 6)
        m_ = (Vector(a_) + Vector(b_)) / 2; k.rbox((ln, 0.04, 0.05), (m_.x + nrm[0] * 0.03, m_.y + nrm[1] * 0.03, 4.25), 1, math.atan2(b_[1] - a_[1], b_[0] - a_[0]), 0.012)

    # --- the enchanted rose itself: a full bloom on a stem under the glass, lit from its plinth
    rz_ = 1.36; k.tube([Vector((pd.x, pd.y, rz_)), Vector((pd.x + 0.02, pd.y, rz_ + 0.2)), Vector((pd.x - 0.01, pd.y + 0.01, rz_ + 0.36))], 0.008, 7, 6)
    hb = Vector((pd.x - 0.01, pd.y + 0.01, rz_ + 0.42)); k.ball(0.06, hb, 6, (1, 1, 1), 10)
    for q in range(6): a = q / 6 * TAU; k.ball(0.045, hb + Vector((0.04 * math.cos(a), 0.04 * math.sin(a), 0.012 * (q % 2))), 6, (1, 1, 1.15), 8)
    for q in range(3): a = q / 3 * TAU + 0.5; k.ball(0.03, hb + Vector((0.018 * math.cos(a), 0.018 * math.sin(a), 0.04)), 6, (1, 1, 1.2), 8)
    for q, zz in enumerate((0.12, 0.22)): a = q * 2.4; k.ball(0.05, Vector((pd.x + 0.05 * math.cos(a), pd.y + 0.05 * math.sin(a), rz_ + zz)), 7, (1, 0.5, 0.14), 8)
    light("POINT", f"{P}{R}_Rose_Glow", (pd.x, pd.y + 0.12, 1.62), 9, (1.0, 0.5, 0.4), 0.05, spec=0.6)

    # --- candles: clusters on the floor round the carpet and along the drapes
    spots = [(pd.x + 3.9 * math.cos(a), pd.y + 3.9 * math.sin(a)) for a in (0.5, 2.1, 3.6, 5.2)] + [(x0 + 1.1, y1 - 1.1), (x1 - 1.1, y0 + 1.1), (x1 - 1.0, cy + 0.2), (cx - 2.5, y0 + 0.9), (cx + 3.2, y1 - 0.9)]
    for j, (x, y) in enumerate(spots):
        if not (x0 + 0.7 < x < x1 - 0.7 and y0 + 0.7 < y < y1 - 0.7): continue
        candles(k, x, y, 3, 4, 6, j); light("POINT", f"{P}{R}_Candle_Light_{j}", (x, y, 0.55), 17, (1.0, 0.6, 0.3), 0.06, spec=0.2)
    # --- a pile of wrapped gifts, flower urns in the far corners
    gx, gy = x1 - 1.6, y0 + 1.5
    for j, (dx, dy, w, h, rz, mi) in enumerate(((0, 0, 0.7, 0.45, 0.2, 10), (0.75, 0.1, 0.5, 0.35, -0.3, 9), (0.3, 0.7, 0.55, 0.3, 0.6, 11), (0.05, 0.02, 0.42, 0.28, 0.5, 9), (-0.55, 0.45, 0.36, 0.5, 0.1, 10), (0.9, 0.75, 0.3, 0.22, 1.0, 11))):
        z = 0.45 if j == 3 else 0.0
        k.rbox((w, w * 0.8, h), (gx + dx, gy + dy, z + h / 2), mi, rz, 0.012); rb = 1 if mi != 11 else 10
        k.rbox((w + 0.006, 0.06, h + 0.006), (gx + dx, gy + dy, z + h / 2), rb, rz, 0.0); k.rbox((0.06, w * 0.8 + 0.006, h + 0.006), (gx + dx, gy + dy, z + h / 2), rb, rz, 0.0)
        for s_ in (-1, 1): k.ball(0.07, (gx + dx + s_ * 0.06 * math.cos(rz), gy + dy + s_ * 0.06 * math.sin(rz), z + h + 0.035), rb, (1.2, 0.7, 0.6), 8)
    for j, (x, y) in enumerate(((x1 - 1.3, y1 - 1.3), (x0 + 1.3, y1 - 1.3))):
        urn(k, x, y, 5, 1); bouquet(f"{P}{R}_Urn_Roses_{j}", (x, y, 1.42), 0.5, col, 1)
        light("SPOT", f"{P}{R}_Urn_Light_{j}", (x - 0.9 * (1 if x > cx else -1), y - 1.2, 3.8), 160, (1.0, 0.72, 0.56), 0.1, (x, y, 1.6), 36, 0.8, spec=0.0)
    k.finish(f"{P}{R}_Dressing", col)

    rug(f"{P}{R}_Rug", "persian", (pd.x, pd.y), 0, 0, col, radius=3.3)
    instance("vintage_day_bed", f"{P}{R}_Chaise", (x1 - 2.6, y1 - 2.2, 0), math.radians(200), 1.0, col)
    for j, (x, y, sc) in enumerate(((pd.x - 2.2, pd.y + 2.3, 1.9), (pd.x + 2.4, pd.y + 2.1, 1.9), (x1 - 3.9, y1 - 1.0, 1.5))):
        instance("brass_candleholders", f"{P}{R}_Candelabra_{j}", (x, y, 0), j * 1.1, sc, col); light("POINT", f"{P}{R}_Candelabra_Light_{j}", (x, y, 1.75 * sc / 1.9), 14, (1.0, 0.62, 0.32), 0.06, spec=0.2)
    cl = D.objects.get("09_Chandelier_Light")
    if cl: cl.data.energy, cl.data.color = 320, CANDLE
    nu = 0                                                                           # the drapes glow from their hems
    for (ax, ay, bx, by, n_) in ((x0, y0, x1, y0, 4), (x0, y1, x1, y1, 4), (x0, y0, x0, y1, 3), (x1, y0, x1, y1, 3)):
        for q in range(n_):
            t = (q + 0.5) / n_; wx, wy = ax + (bx - ax) * t, ay + (by - ay) * t; ix, iy = (cx - wx) * (ax == bx), (cy - wy) * (ay == by)
            ln_ = math.hypot(ix, iy) or 1.0; px, py = wx + ix / ln_ * 0.85, wy + iy / ln_ * 0.85
            light("SPOT", f"{P}{R}_Drape_Up_{nu:02d}", (px, py, 0.12), 85, (1.0, 0.4, 0.28), 0.1, (wx + ix / ln_ * 0.3, wy + iy / ln_ * 0.3, 4.4), 62, 0.9, spec=0.0); nu += 1
    camera("CAM_F1", (x0 + 0.9, y0 + 2.0, 1.65), (pd.x + 1.5, pd.y + 0.8, 1.25), 16)
    camera("CAM_F4", (pd.x - 3.4, pd.y - 2.6, 1.3), (pd.x + 0.4, pd.y + 0.4, 1.45), 26)

# ================================================================ 10 EXTERIOR AT DUSK
if want("10"):
    R = "10"; col = D.collections["04_GARDENS_LAKE"]
    from mathutils import noise
    # --- sky: sunset clouds (Poly Haven "the_sky_is_on_fire", CC0); the sun lamp only grazes, the palace is lit by its own lamps
    hdr = glob.glob(os.path.join(HERE, "assets", "polyhaven", "hdris", "the_sky_is_on_fire", "*.hdr")); wn = scene.world.node_tree.nodes
    if hdr:
        wn["Environment Texture"].image = D.images.load(hdr[0], check_existing=True); wn["Mapping"].inputs["Rotation"].default_value = (0, 0, math.radians(SKY_TURN))
        wn["Hue/Saturation/Value"].inputs["Saturation"].default_value = 1.15; wn["Hue/Saturation/Value"].inputs["Value"].default_value = 0.8
    sun = D.objects["Sun"]; sun.data.energy, sun.data.color = 0.9, (1.0, 0.55, 0.42)
    sf = D.objects.get("Sun_SkyFill")
    if sf: sf.data.energy, sf.data.color = 1.1, (0.72, 0.6, 0.95)
    # --- every lantern glows, the facade is washed warm from its base
    for mn in ("street_lamp_02_bulb", "street_lamp_02_glass", "lantern"):
        m = D.materials.get(mn)
        if m:
            p = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"); p.inputs["Emission Color"].default_value = (1.0, 0.66, 0.34, 1); p.inputs["Emission Strength"].default_value = 7.0 if "glass" not in mn else 2.2
    for o in D.objects:
        if o.type != "LIGHT": continue
        if o.name.startswith("Lamp_Light"): o.data.energy, o.data.color, o.data.shadow_soft_size = 520, (1.0, 0.7, 0.42), 0.25
        elif "_Uplight" in o.name and not o.name.startswith(("02LD", P)): o.data.energy, o.data.color = 560, (1.0, 0.72, 0.46)
    # --- lawn instead of leaf litter, wet paving, hazy blue mountains
    g = D.materials["Grass"]; nt = g.node_tree; p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"); bc = p.inputs["Base Color"]
    mx = nt.nodes.get("lawn") or nt.nodes.new("ShaderNodeMix"); mx.name = "lawn"; mx.data_type = "RGBA"; mx.inputs[0].default_value = 0.72; mx.inputs[7].default_value = (0.035, 0.11, 0.025, 1)
    if bc.links and bc.links[0].from_node != mx: nt.links.new(bc.links[0].from_socket, mx.inputs[6]); nt.links.new(mx.outputs[2], bc)
    for mn, lo, hi in (("Garden_Path", 0.12, 0.38),):
        for nd in D.materials[mn].node_tree.nodes:
            if nd.type == "MAP_RANGE": nd.inputs["To Min"].default_value, nd.inputs["To Max"].default_value = lo, hi
    pm = next(n for n in D.materials["mountain"].node_tree.nodes if n.type == "BSDF_PRINCIPLED"); pm.inputs["Emission Color"].default_value = (0.09, 0.1, 0.24, 1); pm.inputs["Emission Strength"].default_value = 0.5
    # --- Italian cypress: a clumped spindle, not a ten-sided cone (shared kit mesh, every tree updates)
    me = D.meshes.get("KIT_Tree_cypress_20")
    if me:
        k = Kit([None, None]); k.cyl(0.13, 1.2, (0, 0, 0.6), 0, 10, r2=0.09)
        prof = [(0.0, 0.75)] + [(0.95 * math.sin(math.pi * (t ** 0.62)) ** 0.8 * (1 - 0.25 * t), 0.75 + 6.85 * t) for t in [i / 16 for i in range(1, 16)]] + [(0.0, 7.6)]
        k.lathe(prof, (0, 0, 0), 1, 22)
        for v in k.bm.verts:
            if v.co.z > 0.8 and math.hypot(v.co.x, v.co.y) > 0.02:
                nz = noise.noise(v.co * 1.6) * 0.5 + noise.noise(v.co * 4.5) * 0.25; r = math.hypot(v.co.x, v.co.y); v.co.x *= 1 + nz * 0.55; v.co.y *= 1 + nz * 0.55
        k.bm.to_mesh(me); k.bm.free(); me.update()
        if hasattr(me, "set_sharp_from_angle"): me.set_sharp_from_angle(angle=math.radians(60))
    # --- windows seen from outside glow warm; from inside they stay evening sky
    WARMWIN = D.materials.get(P + "window_warm") or D.materials["Window_Glow"].copy(); WARMWIN.name = P + "window_warm"
    nt = WARMWIN.node_tree; nt.nodes.clear(); out = nt.nodes.new("ShaderNodeOutputMaterial"); em = nt.nodes.new("ShaderNodeEmission")
    tc = nt.nodes.new("ShaderNodeTexCoord"); sx = nt.nodes.new("ShaderNodeSeparateXYZ"); cr = nt.nodes.new("ShaderNodeValToRGB")
    cr.color_ramp.elements[0].color = (1.0, 0.5, 0.18, 1); cr.color_ramp.elements[1].color = (1.0, 0.78, 0.5, 1)
    nt.links.new(tc.outputs["Generated"], sx.inputs[0]); nt.links.new(sx.outputs["Z"], cr.inputs["Fac"]); nt.links.new(cr.outputs["Color"], em.inputs["Color"]); em.inputs["Strength"].default_value = 2.6
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    floors = [(sum((o.matrix_world @ Vector(b) for b in o.bound_box), Vector()) / 8) for o in D.objects if o.type == "MESH" and o.name.endswith("_Floor") and o.name[:2].isdigit()]
    nwin = 0
    for o in D.objects:
        if o.type != "MESH" or not o.name.startswith("Window_Glass") or not floors: continue
        c = sum((o.matrix_world @ Vector(b) for b in o.bound_box), Vector()) / 8; rc = min(floors, key=lambda f: (f.xy - c.xy).length); outward = (c - rc); outward.z = 0
        if outward.length < 1e-3: continue
        outward.normalize(); me = o.data
        if me.users > 1: me = o.data = me.copy()
        if WARMWIN.name not in [m.name for m in me.materials if m]: me.materials.append(WARMWIN)
        wi = [i for i, m in enumerate(me.materials) if m and m.name == WARMWIN.name][0]; rot = o.matrix_world.to_3x3()
        for pl in me.polygons: pl.material_index = wi if (rot @ pl.normal).normalized().dot(outward) > 0.4 else 0
        nwin += 1
    print("S6_WARM_WINDOWS", nwin, flush=True)
    # --- portico lanterns, plaza fountain lights, rose urns along the approach
    light("POINT", f"{P}{R}_Portico_Lantern_0", (-4.0, -36.5, 7.6), 600, (1.0, 0.72, 0.46), 0.5, spec=0.2)
    light("POINT", f"{P}{R}_Portico_Lantern_1", (4.0, -36.5, 7.6), 600, (1.0, 0.72, 0.46), 0.5, spec=0.2)
    light("SPOT", f"{P}{R}_Pediment_Wash", (0, -47.0, 0.4), 1300, (1.0, 0.76, 0.5), 0.3, (0, -39.8, 11.0), 50, 0.8, spec=0.0)
    dg = bpy.context.evaluated_depsgraph_get()
    k = Kit([MARBLE, GOLD])
    for j, (x, y) in enumerate([(sx_ * 3.4, yy) for yy in (-41.5, -46.0, -60.0, -66.0) for sx_ in (-1, 1)]):
        ok, hit, *_ = scene.ray_cast(dg, Vector((x, y, 6.0)), Vector((0, 0, -1)), distance=7.0)
        if ok and hit.z > 0.25: continue                                              # something already stands here
        urn(k, x, y)
        bouquet(f"{P}{R}_Urn_Roses_{j}", (x, y, 1.42), 0.5, col, j)
        light("SPOT", f"{P}{R}_Urn_Light_{j}", (x * 0.6, y - 1.2, 0.2), 220, (1.0, 0.78, 0.56), 0.1, (x, y, 1.6), 50, 0.8, spec=0.0)
    k.finish(f"{P}{R}_Urns", col)
    camera("CAM_X_Front", (0.0, -70.0, 1.75), (0.0, -38.0, 6.2), 24)

# ================================================================ POLISH (audit findings; runs with its room, never deletes)
def sel(room): return not ONLY or room in ONLY
def material_at(origin, direction, dist=20.0):
    """the material on the first surface hit, slot-aware; None if nothing"""
    dg = bpy.context.evaluated_depsgraph_get(); ok, _, _, fi, ob, _ = scene.ray_cast(dg, Vector(origin), Vector(direction), distance=dist)
    if not ok or ob.type != "MESH" or not ob.material_slots: return None, None
    mi = ob.data.polygons[fi].material_index if fi < len(ob.data.polygons) else 0
    return ob, ob.material_slots[min(mi, len(ob.material_slots) - 1)]
def tint(mname, colour, amount=1.0):
    """multiply a library material's colour by a tint (shared: every placement changes)"""
    m = D.materials.get(mname)
    if not m or not m.use_nodes: return
    nt = m.node_tree; p = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not p: return
    bc = p.inputs["Base Color"]; mx = nt.nodes.get("s6_tint")
    if not mx:
        mx = nt.nodes.new("ShaderNodeMix"); mx.name = "s6_tint"; mx.data_type = "RGBA"; mx.blend_type = "MULTIPLY"
        if bc.links: nt.links.new(bc.links[0].from_socket, mx.inputs[6])
        else: mx.inputs[6].default_value = bc.default_value[:]
        nt.links.new(mx.outputs[2], bc)
    mx.inputs[0].default_value = amount; mx.inputs[7].default_value = (*colour, 1)
# upholstery in one palette: burgundy velvet sofas and chairs, cognac dining chairs
for mn in ("Sofa_01", "Armchair_01", "sofa_02"): tint(mn, (0.85, 0.16, 0.2))
tint("dining_chair_02", (1.0, 0.62, 0.38))
BRASS.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.95, 0.68, 0.3, 1)
if sel("02"):
    for mn, c in (("02LD_marble_red", (0.62, 0.42, 0.38)), ("02LD_marble_green", (0.86, 0.8, 0.7))):     # medallion: cream and rose marble, not maroon and green
        m = D.materials.get(mn)
        if m:
            h = m.node_tree.nodes.get("LD_HSV")
            if h: h.inputs["Saturation"].default_value, h.inputs["Value"].default_value = 0.35, 1.25
            tint(mn, c)
    k = Kit([GOLD])
    for r_, z_ in ((4.25, 0.93), (2.3, 2.55), (1.25, 3.75)): ring(k, r_, (0, 0, z_), 0, 0.035, 0.0, 0.0, 72)
    k.finish(f"{P}02_Fountain_Gilt", col_of("02_Fountain"))
    light("POINT", f"{P}02_Fountain_Warm", (0, 0, 3.0), 120, (1.0, 0.75, 0.48), 0.6, spec=0.3)
    camera("CAM_R_S1", (0.6, -5.2, 1.55), (8.2, -9.2, 1.0), 20)
if sel("12"):
    for mn in ("S6_rug_garlands",): pass
    o = D.objects.get(f"{P}12_Lounge_Rug")
    if o: o.data.materials[0] = D.materials.get(P + "rug_persian") or o.data.materials[0]
if sel("08"):
    k = Kit([BRASS, WAX, WARM_GLOW])
    for o in D.collections["09_INTERACTION_ANCHORS"].objects:
        if o.name.startswith("DINE_Table_"):
            t = o.matrix_world.translation
            for dx, h in ((-0.16, 0.3), (0.0, 0.36), (0.16, 0.3)):
                x, y = t.x - 0.18 + dx * 0.0, t.y + dx
                k.lathe([(0, 0.768), (0.05, 0.768), (0.012, 0.79), (0.01, 0.9), (0.028, 0.91)], (x, y, 0), 0, 14)
                k.cyl(0.011, h - 0.13, (x, y, 0.91 + (h - 0.13) / 2), 1, 8); k.ball(0.012, (x, y, 0.91 + h - 0.13 + 0.02), 2, (1, 1, 2), 6)
            light("POINT", f"{P}08_Taper_{o.name[-2:]}", (t.x - 0.18, t.y, 1.25), 10, (1.0, 0.6, 0.3), 0.04, spec=0.2)
    k.finish(f"{P}08_Tapers", col_of("08_Restaurant_Fitout"))
    for o in D.objects:
        if o.type == "LIGHT" and o.name.startswith("08_Chandelier_Light"): o.data.energy, o.data.color = 450, (1.0, 0.72, 0.45)
if sel("13"):
    for nm, dx, dy in ((f"{P}13_Dressing", 0, 0),): pass
    camera("CAM_O2", (73.2, -3.6, 1.6), (63.8, -1.0, 2.2), 18)      # stands clear of the armillary
if sel("06"):
    ob, sl = material_at((-36.0, 29.0, 3.0), (0, 0, 1))
    if sl and sl.material and not sl.material.name.startswith(P):
        sl.link = "OBJECT"; sl.material = mat(P + "06_ceiling", (0.9, 0.85, 0.76), 0.75); print("S6_CEILING_06", ob.name, flush=True)
    for sl in D.objects["06_Studio_Fitout"].material_slots:          # the posing dais glowed pink like neon
        if sl.material and sl.material.name in ("Burgundy_Velvet", P + "06_podium"): sl.link = "OBJECT"; sl.material = mat(P + "06_podium", (0.3, 0.03, 0.06), 0.85, sheen=0.2)
if sel("09"):
    o = D.objects.get(f"{P}09_Dressing")
    if o:
        for i, m in enumerate(o.data.materials):
            if m and m.name == P + "09_ceiling": o.data.materials[i] = mat(P + "09_ceiling", (0.32, 0.12, 0.1), 0.7)
if sel("10"):
    g = D.materials["Grass"].node_tree.nodes.get("lawn")
    if g: g.inputs[0].default_value = 0.85; g.inputs[7].default_value = (0.03, 0.1, 0.025, 1)
    for nd in D.materials["Garden_Path"].node_tree.nodes:
        if nd.type == "HUE_SAT": nd.inputs["Value"].default_value = 1.45; nd.inputs["Saturation"].default_value = 0.5
    tint("street_lamp_02", (1.0, 0.72, 0.36))
    for i, x in enumerate((-7.2, -4.3, -1.45, 1.45, 4.3, 7.2)):          # warm up-light on each portico column
        light("SPOT", f"{P}10_Column_Up_{i}", (x, -39.6, 0.15), 220, (1.0, 0.72, 0.42), 0.08, (x, -39.4, 8.0), 24, 0.8, spec=0.0)
    light("AREA", f"{P}10_Portico_Ceiling", (0, -36.5, 8.3), 400, (1.0, 0.74, 0.48), 4.0, spec=0.1)

bpy.context.view_layer.update()        # new objects have no world matrix yet; the preview isolates by distance
print("S6_OBJECTS", sum(o.name.startswith(P) for o in D.objects), "rooms", ONLY or "all", flush=True)
if D.filepath and "--no-save" not in sys.argv and __name__ != "lookdev":
    bpy.ops.wm.save_mainfile(); print("S6_SAVED", flush=True)

"""
Stage 3: LUXURY. Run by build_blockout.py after stages 1 and 2 (shares their scene and helpers).
  - premium procedural materials: veined marble, inlaid marble floors, parquet, gold leaf, velvet, glass
  - every room furnished: rotunda (inlaid floor, three-tier fountain, coffered dome, oculus), galleries
    (framed paintings with picture lights, display case, urns), ballroom (chandeliers, stage, parquet),
    restaurant (dressed tables, chairs, bar), portrait studio, private cinema, secret gift room, entrance, observatory
  - arched door surrounds in gold, coffered ceilings, crystal chandeliers
  - landscape: sakura and green trees, cypress avenue, hedges, flower beds, lamp posts, plaza fountain,
    secret garden, lake with mountains behind
  - dusk sky with stars, facade uplights, bloom, beauty renders of every space
Everything here is the visual master. The web version is exported and baked separately later.
"""
import random
from mathutils import Matrix, noise

rng = random.Random(20261201)
TAU = math.tau

# =====================================================================================================
# materials
# =====================================================================================================
def shader(m):
    """empty a material and give it Principled -> Output; returns (node tree, principled)"""
    m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); p = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(p.outputs["BSDF"], out.inputs["Surface"])
    return nt, p

def si(n, name, val):
    s = n.inputs.get(name)
    if s is not None:
        try: s.default_value = val
        except Exception: pass

def ramp(nt, stops):
    r = nt.nodes.new("ShaderNodeValToRGB"); el = r.color_ramp.elements
    el[0].position, el[0].color = stops[0][0], (*stops[0][1], 1)
    el[1].position, el[1].color = stops[-1][0], (*stops[-1][1], 1)
    for pos, col in stops[1:-1]:
        e = el.new(pos); e.color = (*col, 1)
    return r

def coords(nt, kind="Object"):
    return nt.nodes.new("ShaderNodeTexCoord").outputs[kind]

def mathn(nt, op, a, b=None, c=None):
    n = nt.nodes.new("ShaderNodeMath"); n.operation = op
    for i, v in enumerate((a, b, c)):
        if v is None: continue
        if isinstance(v, (int, float)): n.inputs[i].default_value = v
        else: nt.links.new(v, n.inputs[i])
    return n.outputs[0]

def bump(nt, p, height, strength, distance=0.02):
    b = nt.nodes.new("ShaderNodeBump"); si(b, "Strength", strength); si(b, "Distance", distance)
    nt.links.new(height, b.inputs["Height"]); nt.links.new(b.outputs["Normal"], p.inputs["Normal"])

def wave(nt, scale, distortion=10.0, detail=6.0):
    w = nt.nodes.new("ShaderNodeTexWave"); w.wave_type = "BANDS"; w.bands_direction = "DIAGONAL"
    si(w, "Scale", scale); si(w, "Distortion", distortion); si(w, "Detail", detail); si(w, "Detail Scale", 1.2); si(w, "Detail Roughness", 0.6)
    nt.links.new(coords(nt), w.inputs["Vector"])
    return w.outputs["Fac"]

def noisef(nt, scale, detail=4.0, distortion=0.0, offset=None):
    n = nt.nodes.new("ShaderNodeTexNoise"); si(n, "Scale", scale); si(n, "Detail", detail); si(n, "Distortion", distortion)
    v = coords(nt)
    if offset is not None:
        mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Location"].default_value = offset
        nt.links.new(v, mp.inputs["Vector"]); v = mp.outputs["Vector"]
    nt.links.new(v, n.inputs["Vector"])
    return n.outputs["Fac"]

def lighten(c, k): return tuple(min(1.0, x * k) for x in c)

def make_marble(m, base, vein, scale=0.35, rough=0.14, coat=0.3):
    nt, p = shader(m)
    v = mathn(nt, "MULTIPLY_ADD", noisef(nt, 1.3), 0.15, mathn(nt, "MULTIPLY", wave(nt, scale), 0.85))
    r = ramp(nt, [(0.0, vein), (0.05, lighten(base, 0.9)), (0.45, base), (1.0, lighten(base, 1.04))])
    nt.links.new(v, r.inputs["Fac"]); nt.links.new(r.outputs["Color"], p.inputs["Base Color"])
    si(p, "Roughness", rough); si(p, "Coat Weight", coat); bump(nt, p, v, 0.04)
    return m

def make_marble_checker(m, light, dark, tile=1.2, rough=0.08):
    nt, p = shader(m)
    ch = nt.nodes.new("ShaderNodeTexChecker"); si(ch, "Scale", 1.0 / tile)
    nt.links.new(coords(nt), ch.inputs["Vector"])
    v = mathn(nt, "MULTIPLY_ADD", ch.outputs["Fac"], 0.7, mathn(nt, "MULTIPLY", wave(nt, 0.5), 0.3))
    r = ramp(nt, [(0.0, (0.55, 0.48, 0.36)), (0.03, dark), (0.3, lighten(dark, 1.5)), (0.7, (0.62, 0.6, 0.56)), (0.73, light), (1.0, lighten(light, 1.02))])
    nt.links.new(v, r.inputs["Fac"]); nt.links.new(r.outputs["Color"], p.inputs["Base Color"])
    si(p, "Roughness", rough); si(p, "Coat Weight", 0.6)
    return m

def make_parquet(m, c1, c2, plank=0.9, row=0.14):
    nt, p = shader(m)
    grain = mathn(nt, "MULTIPLY_ADD", noisef(nt, 40, 2), 0.2, mathn(nt, "MULTIPLY", wave(nt, 6, 3, 3), 0.8))
    ra = ramp(nt, [(0.0, lighten(c1, 0.75)), (0.5, c1), (1.0, lighten(c1, 1.15))]); nt.links.new(grain, ra.inputs["Fac"])
    rb = ramp(nt, [(0.0, lighten(c2, 0.75)), (0.5, c2), (1.0, lighten(c2, 1.15))]); nt.links.new(grain, rb.inputs["Fac"])
    br = nt.nodes.new("ShaderNodeTexBrick"); si(br, "Scale", 1.0); si(br, "Mortar Size", 0.004); si(br, "Brick Width", plank); si(br, "Row Height", row)
    si(br, "Mortar", (0.05, 0.03, 0.02, 1)); br.offset = 0.5
    nt.links.new(coords(nt), br.inputs["Vector"]); nt.links.new(ra.outputs["Color"], br.inputs["Color1"]); nt.links.new(rb.outputs["Color"], br.inputs["Color2"])
    nt.links.new(br.outputs["Color"], p.inputs["Base Color"])
    si(p, "Roughness", 0.3); si(p, "Coat Weight", 0.8); si(p, "Coat Roughness", 0.08)
    return m

def make_wood(m, c, scale=4.0, coat=0.6):
    nt, p = shader(m)
    g = wave(nt, scale, 4, 3)
    r = ramp(nt, [(0.0, lighten(c, 0.6)), (0.5, c), (1.0, lighten(c, 1.25))]); nt.links.new(g, r.inputs["Fac"])
    nt.links.new(r.outputs["Color"], p.inputs["Base Color"]); si(p, "Roughness", 0.35); si(p, "Coat Weight", coat)
    return m

def make_gold(m, color=(1.0, 0.74, 0.38), rough=0.22):
    nt, p = shader(m)
    si(p, "Base Color", (*color, 1)); si(p, "Metallic", 1.0)
    r = ramp(nt, [(0.0, (rough * 0.7,) * 3), (1.0, (rough * 1.5,) * 3)])
    nt.links.new(noisef(nt, 30, 3), r.inputs["Fac"]); nt.links.new(r.outputs["Color"], p.inputs["Roughness"])
    return m

def make_velvet(m, color):
    nt, p = shader(m)
    r = ramp(nt, [(0.0, lighten(color, 0.8)), (1.0, lighten(color, 1.1))]); nt.links.new(noisef(nt, 8, 6), r.inputs["Fac"])
    nt.links.new(r.outputs["Color"], p.inputs["Base Color"])
    si(p, "Roughness", 0.85); si(p, "Sheen Weight", 1.0); si(p, "Sheen Tint", (1.0, 0.75, 0.8, 1)); si(p, "Sheen Roughness", 0.35)
    return m

def make_plain(m, color, rough=0.5, metal=0.0, coat=0.0, sheen=0.0):
    nt, p = shader(m)
    si(p, "Base Color", (*color, 1)); si(p, "Roughness", rough); si(p, "Metallic", metal); si(p, "Coat Weight", coat); si(p, "Sheen Weight", sheen)
    return m

def make_glass(m, tint=(1, 1, 1), rough=0.02):
    nt, p = shader(m)
    si(p, "Base Color", (*tint, 1)); si(p, "Roughness", rough); si(p, "Transmission Weight", 1.0); si(p, "IOR", 1.5)
    if hasattr(m, "use_screen_refraction"): m.use_screen_refraction = True
    return m

def make_emit(m, color, strength, base=None):
    nt, p = shader(m)
    si(p, "Base Color", (*(base or color), 1)); si(p, "Emission Color", (*color, 1)); si(p, "Emission Strength", strength); si(p, "Roughness", 0.4)
    return m

def make_canvas(m, stops, seed):
    nt, p = shader(m)
    rr = random.Random(seed)
    f = noisef(nt, rr.uniform(1.6, 3.2), 12, rr.uniform(0.6, 1.8), offset=(rr.uniform(0, 50), rr.uniform(0, 50), rr.uniform(0, 50)))
    r = ramp(nt, stops); nt.links.new(f, r.inputs["Fac"])
    nt.links.new(r.outputs["Color"], p.inputs["Base Color"]); nt.links.new(r.outputs["Color"], p.inputs["Emission Color"])
    si(p, "Emission Strength", 0.18); si(p, "Roughness", 0.55); bump(nt, p, f, 0.15, 0.005)
    return m

def make_grass(m, a, b, scale=5.0):
    nt, p = shader(m)
    f = mathn(nt, "MULTIPLY_ADD", noisef(nt, scale, 8), 0.7, mathn(nt, "MULTIPLY", noisef(nt, scale * 12, 4), 0.3))
    r = ramp(nt, [(0.0, a), (1.0, b)]); nt.links.new(f, r.inputs["Fac"]); nt.links.new(r.outputs["Color"], p.inputs["Base Color"])
    si(p, "Roughness", 0.95); bump(nt, p, f, 0.3)
    return m

def make_pavers(m, c, tile=0.6):
    nt, p = shader(m)
    br = nt.nodes.new("ShaderNodeTexBrick"); si(br, "Scale", 1.0 / tile); si(br, "Mortar Size", 0.015); si(br, "Brick Width", 1.0); si(br, "Row Height", 0.5)
    si(br, "Color1", (*c, 1)); si(br, "Color2", (*lighten(c, 0.88), 1)); si(br, "Mortar", (*lighten(c, 0.5), 1))
    nt.links.new(coords(nt), br.inputs["Vector"]); nt.links.new(br.outputs["Color"], p.inputs["Base Color"])
    si(p, "Roughness", 0.75); bump(nt, p, br.outputs["Fac"], 0.25)
    return m

def make_water(m, deep=(0.008, 0.03, 0.07)):
    nt, p = shader(m)
    si(p, "Base Color", (*deep, 1)); si(p, "Roughness", 0.03); si(p, "Specular IOR Level", 0.8)
    bump(nt, p, noisef(nt, 0.6, 6), 0.12, 0.1)
    return m

def make_stars(m, sky=(0.005, 0.006, 0.02)):
    """dark ceiling with tiny glowing stars (voronoi points)"""
    nt, p = shader(m)
    vo = nt.nodes.new("ShaderNodeTexVoronoi"); si(vo, "Scale", 9.0); nt.links.new(coords(nt), vo.inputs["Vector"])
    r = ramp(nt, [(0.0, (1, 0.95, 0.85)), (0.045, (0, 0, 0)), (1.0, (0, 0, 0))]); nt.links.new(vo.outputs["Distance"], r.inputs["Fac"])
    si(p, "Base Color", (*sky, 1)); nt.links.new(r.outputs["Color"], p.inputs["Emission Color"]); si(p, "Emission Strength", 6.0)
    return m

# upgrade the stage 1-2 materials in place (every object using them changes with them)
make_marble(M["marble"], (0.9, 0.86, 0.79), (0.6, 0.56, 0.5))
make_gold(M["gold"])
make_velvet(M["velvet"], (0.38, 0.03, 0.07))
make_wood(M["walnut"], (0.22, 0.11, 0.05))
make_grass(M["grass"], (0.035, 0.09, 0.03), (0.09, 0.19, 0.06))
make_pavers(M["path"], (0.62, 0.56, 0.48))
make_water(M["water"])
nt_d, p_d = shader(M["dome"])
si(p_d, "Base Color", (0.03, 0.06, 0.22, 1)); si(p_d, "Metallic", 0.35); si(p_d, "Roughness", 0.28); si(p_d, "Coat Weight", 0.7)
_vo = nt_d.nodes.new("ShaderNodeTexVoronoi"); si(_vo, "Scale", 3.0); nt_d.links.new(coords(nt_d), _vo.inputs["Vector"])
bump(nt_d, p_d, _vo.outputs["Distance"], 0.25)
make_glass(M["glass"], (1.0, 0.86, 0.62), 0.25)
make_emit(M["glass"], (1.0, 0.7, 0.38), 5.0, base=(1.0, 0.86, 0.6))

def newm(name, fn, *a, **k):
    m = bpy.data.materials.new(name); fn(m, *a, **k); M[name] = m; return m

newm("floor_rotunda", make_marble, (0.92, 0.89, 0.83), (0.55, 0.5, 0.44), 0.25, 0.08, 0.8)
newm("floor_checker", make_marble_checker, (0.93, 0.9, 0.84), (0.03, 0.06, 0.05), 1.2)
newm("floor_checker_bw", make_marble_checker, (0.95, 0.93, 0.9), (0.02, 0.02, 0.025), 1.0)
newm("parquet", make_parquet, (0.42, 0.24, 0.11), (0.3, 0.16, 0.07))
newm("parquet_dark", make_parquet, (0.24, 0.12, 0.05), (0.17, 0.08, 0.035), 0.6, 0.12)
newm("marble_green", make_marble, (0.04, 0.14, 0.09), (0.5, 0.6, 0.5), 0.5, 0.08, 0.8)
newm("marble_red", make_marble, (0.33, 0.05, 0.06), (0.75, 0.6, 0.55), 0.5, 0.08, 0.8)
newm("marble_dark", make_marble, (0.03, 0.03, 0.035), (0.6, 0.55, 0.45), 0.4, 0.08, 0.8)
newm("dome_inner", make_plain, (0.02, 0.05, 0.2), 0.35, 0.2, 0.5)
newm("fountain_water", make_emit, (0.25, 0.75, 1.0), 1.6, (0.1, 0.35, 0.5))
newm("crystal", make_glass, (1.0, 0.97, 0.92), 0.0)
newm("bulb", make_emit, (1.0, 0.72, 0.42), 30.0)
newm("flame", make_emit, (1.0, 0.55, 0.2), 40.0)
newm("skylight", make_emit, (1.0, 0.93, 0.82), 3.0)
newm("linen", make_plain, (0.93, 0.91, 0.86), 0.7, 0.0, 0.0, 0.5)
newm("porcelain", make_plain, (0.96, 0.95, 0.93), 0.12, 0.0, 0.8)
newm("iron", make_plain, (0.02, 0.02, 0.025), 0.35, 0.8)
newm("brass", make_gold, (0.85, 0.6, 0.3), 0.3)
newm("silk_green", make_velvet, (0.03, 0.22, 0.13))
newm("velvet_blue", make_velvet, (0.03, 0.05, 0.25))
newm("cushion_ivory", make_velvet, (0.85, 0.8, 0.7))
newm("screen", make_canvas, [(0, (0.02, 0.03, 0.1)), (0.4, (0.2, 0.25, 0.55)), (0.7, (0.95, 0.55, 0.4)), (1, (1, 0.9, 0.75))], 77)
_sp = M["screen"].node_tree.nodes.get("Principled BSDF")
si(_sp, "Emission Strength", 1.1)
newm("stars", make_stars)
newm("sakura", make_grass, (0.95, 0.52, 0.68), (1.0, 0.85, 0.9), 3.0)
newm("leaf", make_grass, (0.02, 0.07, 0.02), (0.07, 0.17, 0.05), 3.0)
newm("cypress", make_grass, (0.01, 0.05, 0.02), (0.04, 0.1, 0.04), 6.0)
newm("hedge", make_grass, (0.015, 0.06, 0.02), (0.05, 0.13, 0.04), 8.0)
newm("bark", make_wood, (0.12, 0.07, 0.05), 8.0, 0.0)
newm("mountain", make_grass, (0.025, 0.025, 0.045), (0.07, 0.065, 0.1), 0.08)
newm("soil", make_plain, (0.06, 0.035, 0.02), 0.95)
newm("flower_pink", make_plain, (1.0, 0.45, 0.65), 0.6, 0.0, 0.0, 0.6)
newm("flower_white", make_plain, (0.97, 0.95, 0.9), 0.6, 0.0, 0.0, 0.6)
newm("flower_red", make_plain, (0.7, 0.02, 0.06), 0.6, 0.0, 0.0, 0.6)
newm("lantern", make_emit, (1.0, 0.75, 0.45), 18.0, (1.0, 0.9, 0.7))
newm("book_page", make_plain, (0.93, 0.88, 0.76), 0.8)
newm("bottle_green", make_glass, (0.2, 0.5, 0.25), 0.05)
newm("bottle_amber", make_glass, (0.9, 0.5, 0.15), 0.05)
PALETTES = [
    [(0, (0.05, 0.08, 0.2)), (0.35, (0.25, 0.35, 0.6)), (0.62, (0.95, 0.6, 0.35)), (1, (1, 0.9, 0.7))],
    [(0, (0.05, 0.12, 0.05)), (0.4, (0.2, 0.4, 0.15)), (0.7, (0.6, 0.7, 0.4)), (1, (0.95, 0.95, 0.8))],
    [(0, (0.3, 0.05, 0.1)), (0.45, (0.8, 0.3, 0.4)), (0.75, (1, 0.75, 0.8)), (1, (1, 0.95, 0.95))],
    [(0, (0.02, 0.02, 0.06)), (0.5, (0.1, 0.12, 0.35)), (0.8, (0.8, 0.75, 0.5)), (1, (1, 1, 0.9))],
    [(0, (0.25, 0.15, 0.05)), (0.4, (0.6, 0.4, 0.15)), (0.7, (0.9, 0.75, 0.4)), (1, (1, 0.95, 0.8))],
    [(0, (0.05, 0.2, 0.3)), (0.5, (0.3, 0.6, 0.7)), (0.8, (0.85, 0.9, 0.95)), (1, (1, 1, 1))],
]
CANVAS = [newm(f"canvas_{i}", make_canvas, PALETTES[i % len(PALETTES)], 100 + i) for i in range(24)]

# floors by room
FLOOR_MAT = {"02": "floor_rotunda", "01": "floor_checker_bw", "03": "floor_checker", "04": "floor_checker", "07": "parquet",
             "08": "parquet_dark", "06": "floor_rotunda", "12": "velvet_blue", "09": "velvet", "13": "marble_dark"}
for ob in list(COL["Foundations"].objects):
    rid = ob.name[:2]
    if ob.name.endswith("_Floor") and rid in FLOOR_MAT:
        ob.data.materials.clear(); ob.data.materials.append(M[FLOOR_MAT[rid]])
for ob in COL["Stairs_Corridors"].objects:
    if ob.name.endswith("_Floor"):
        ob.data.materials.clear(); ob.data.materials.append(M["floor_checker"])

# =====================================================================================================
# multi-part mesh builder: many parts, several materials, one object
# =====================================================================================================
class Kit:
    def __init__(self, mats):
        self.bm = bmesh.new(); self.mats = mats

    def _tag(self, faces, mi, smooth):
        for f in faces: f.material_index = mi; f.smooth = smooth
        return faces

    def lathe(self, prof, c=(0, 0, 0), steps=24, mi=0, smooth=True, a0=0.0, a1=TAU, sx=1.0, sy=1.0):
        full = abs(a1 - a0 - TAU) < 1e-6
        n = steps if full else steps + 1
        rings = []
        for i in range(n):
            a = a0 + (a1 - a0) * i / steps; ca, sa = math.cos(a), math.sin(a)
            rings.append([self.bm.verts.new((c[0] + r * ca * sx, c[1] + r * sa * sy, c[2] + z)) for r, z in prof])
        faces = []
        for i in range(steps):
            A = rings[i]; B = rings[(i + 1) % n] if full else rings[i + 1]
            for j in range(len(prof) - 1):
                if prof[j][0] < 1e-9 and prof[j + 1][0] < 1e-9: continue
                try: faces.append(self.bm.faces.new((A[j], B[j], B[j + 1], A[j + 1])))
                except ValueError: pass
        return self._tag(faces, mi, smooth)

    def ring(self, rin, rout, z, c=(0, 0, 0), mi=0, steps=96, a0=0.0, a1=TAU):
        return self.lathe([(rin, z), (rout, z)], c, steps, mi, False, a0, a1)

    def band(self, rin, rout, z0, z1, c=(0, 0, 0), mi=0, steps=96, a0=0.0, a1=TAU):
        return self.lathe([(rin, z0), (rout, z0), (rout, z1), (rin, z1), (rin, z0)], c, steps, mi, False, a0, a1)

    def torus(self, R, r, c=(0, 0, 0), mi=0, steps=48, rs=8, a0=0.0, a1=TAU):
        prof = [(R + r * math.cos(t / rs * TAU), r * math.sin(t / rs * TAU)) for t in range(rs + 1)]
        return self.lathe(prof, c, steps, mi, True, a0, a1)

    def box(self, size, c, rz=0.0, mi=0):
        v = bmesh.ops.create_cube(self.bm, size=1.0)["verts"]
        bmesh.ops.scale(self.bm, vec=size, verts=v)
        if rz: bmesh.ops.rotate(self.bm, verts=v, cent=(0, 0, 0), matrix=Matrix.Rotation(rz, 3, "Z"))
        bmesh.ops.translate(self.bm, vec=c, verts=v)
        return self._tag({f for x in v for f in x.link_faces}, mi, False)

    def cyl(self, r1, r2, h, c, mi=0, segs=16, smooth=True):
        v = bmesh.ops.create_cone(self.bm, cap_ends=True, segments=segs, radius1=r1, radius2=r2, depth=h)["verts"]
        bmesh.ops.translate(self.bm, vec=(c[0], c[1], c[2] + h / 2), verts=v)
        return self._tag({f for x in v for f in x.link_faces}, mi, smooth)

    def sphere(self, r, c, mi=0, scale=(1, 1, 1), segs=(12, 8), smooth=True):
        v = bmesh.ops.create_uvsphere(self.bm, u_segments=segs[0], v_segments=segs[1], radius=r)["verts"]
        bmesh.ops.scale(self.bm, vec=scale, verts=v); bmesh.ops.translate(self.bm, vec=c, verts=v)
        return self._tag({f for x in v for f in x.link_faces}, mi, smooth)

    def ico(self, r, c, mi=0, sub=1, scale=(1, 1, 1), jitter=0.0, seed=0):
        v = bmesh.ops.create_icosphere(self.bm, subdivisions=sub, radius=r)["verts"]
        if jitter:
            jr = random.Random(seed)
            for x in v: x.co += x.co.normalized() * jr.uniform(-jitter, jitter) * r
        bmesh.ops.scale(self.bm, vec=scale, verts=v); bmesh.ops.translate(self.bm, vec=c, verts=v)
        return self._tag({f for x in v for f in x.link_faces}, mi, True)

    def tube(self, pts, r, mi=0, rs=8, r_end=None, smooth=True):
        pts = [Vector(p) for p in pts]; rings = []
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            ref = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
            n1 = t.cross(ref).normalized(); n2 = t.cross(n1)
            rr = r if r_end is None else r + (r_end - r) * i / max(1, len(pts) - 1)
            rings.append([self.bm.verts.new(p + rr * (math.cos(a / rs * TAU) * n1 + math.sin(a / rs * TAU) * n2)) for a in range(rs)])
        faces = []
        for i in range(len(rings) - 1):
            A, B = rings[i], rings[i + 1]
            for j in range(rs):
                try: faces.append(self.bm.faces.new((A[j], A[(j + 1) % rs], B[(j + 1) % rs], B[j])))
                except ValueError: pass
        return self._tag(faces, mi, smooth)

    def poly(self, pts, mi=0):
        try: f = self.bm.faces.new([self.bm.verts.new(p) for p in pts])
        except ValueError: return []
        return self._tag([f], mi, False)

    def finish(self, name, col, loc=(0, 0, 0), rz=0.0):
        me = bpy.data.meshes.new(name); self.bm.normal_update(); self.bm.to_mesh(me); self.bm.free()
        for m in self.mats: me.materials.append(m)
        ob = bpy.data.objects.new(name, me); COL[col].objects.link(ob); ob.location = loc; ob.rotation_euler.z = rz
        return ob

LIGHTS = []
def light(kind, name, loc, energy, color=(1.0, 0.78, 0.52), size=0.2, shadow=False, aim=None, spot_deg=50, blend=0.5):
    L = bpy.data.lights.new(name, kind); L.energy = energy; L.color = color
    if hasattr(L, "shadow_soft_size"): L.shadow_soft_size = size
    L.use_shadow = shadow
    if kind == "SPOT": L.spot_size = math.radians(spot_deg); L.spot_blend = blend
    o = bpy.data.objects.new(name, L); COL["07_LIGHTING"].objects.link(o); o.location = loc
    if aim is not None:
        d = Vector(aim) - Vector(loc); o.rotation_mode = "QUATERNION"; o.rotation_quaternion = d.to_track_quat("-Z", "Y")
    LIGHTS.append(o)
    return o

def inner(rid):
    """inside half-extents of a rectangular room (walls are WALL thick, inward)"""
    r = R[rid]; return r[3][0], r[3][1], r[4][0] / 2 - WALL, r[4][1] / 2 - WALL

def door_angles(rid):
    c = Vector(R[rid][3]); return [math.atan2(at.y - c.y, at.x - c.x) for (d_rid, at, d, w, H) in DOOR_INFO if d_rid == rid]

def angle_clear(a, avoid, margin):
    return all(abs(((a - b + math.pi) % TAU) - math.pi) > margin for b in avoid)

# the kit's source meshes were built at the origin (the middle of the rotunda): park them on the kit sheet
for i, o in enumerate([o for o in bpy.data.objects if o.name.startswith("KIT_Column_") or o.name == "KIT_Baluster"]):
    o.location = (KIT_ORIGIN.x - 40 - 3 * i, KIT_ORIGIN.y, 0)

# remove the stage 2 review lights; real lighting below
for o in [o for o in COL["07_LIGHTING"].objects if o.name.endswith("_Fill")]:
    bpy.data.objects.remove(o, do_unlink=True)

def drop_objects(obs):
    for ob in obs:
        for lst in (PLAN_HIDE, AERIAL_HIDE, ROOF, LABELS):
            while ob in lst: lst.remove(ob)
        bpy.data.objects.remove(ob, do_unlink=True)

# =====================================================================================================
# shared furniture pieces
# =====================================================================================================
def chandelier(name, x, y, z_top, drop, s=1.0, energy=600, col="06_DECORATIONS"):
    """gold frame, two tiers of candle bulbs, crystal drops and bead strands; hangs from (x, y, z_top)"""
    k = Kit([M["gold"], M["bulb"], M["crystal"]])
    zc = z_top - drop
    k.tube([(0, 0, z_top), (0, 0, zc + 1.0 * s)], 0.025 * s)
    k.lathe([(0, 1.0 * s), (0.12 * s, 0.95 * s), (0.18 * s, 0.6 * s), (0.12 * s, 0.3 * s), (0.3 * s, 0.1 * s), (0.36 * s, 0),
             (0.2 * s, -0.2 * s), (0.08 * s, -0.5 * s), (0.15 * s, -0.7 * s), (0, -0.85 * s)], (0, 0, zc), 20)
    for R_, zt, n in ((1.15 * s, 0.0, 12), (0.72 * s, 0.6 * s, 8)):
        k.torus(R_, 0.035 * s, (0, 0, zc + zt), steps=48, rs=6)
        for i in range(n):
            a = i / n * TAU; p = Vector((math.cos(a) * R_, math.sin(a) * R_, zc + zt))
            k.tube([(math.cos(a) * 0.15 * s, math.sin(a) * 0.15 * s, zc + zt - 0.15 * s), (p.x * 0.6, p.y * 0.6, zc + zt - 0.12 * s), p], 0.02 * s)
            k.cyl(0.05 * s, 0.035 * s, 0.07 * s, p, 0, 10)
            k.sphere(0.045 * s, (p.x, p.y, p.z + 0.14 * s), 1, (1, 1, 1.5), (10, 6))
            for j in range(3):
                b = a + (j - 1) * (TAU / n) / 3
                k.ico(0.03 * s, (math.cos(b) * R_, math.sin(b) * R_, zc + zt - 0.12 * s - 0.05 * s * (j % 2)), 2, 1, (1, 1, 2.4))
    for i in range(24):   # bead strands sweeping from the lower ring to the bottom finial
        a = i / 24 * TAU
        for j in range(1, 7):
            t = j / 7; rr = 1.15 * s * (1 - t) + 0.12 * s * t
            k.ico(0.022 * s, (math.cos(a) * rr, math.sin(a) * rr, zc - 0.05 * s - 0.55 * s * math.sin(t * math.pi * 0.9)), 2, 1)
    ob = k.finish(name, col, (x, y, 0))
    light("POINT", name + "_Light", (x, y, zc + 0.1 * s), energy, size=0.6 * s, shadow=True)
    return ob

def chair(k, x, y, rz, wood=0, cushion=1, trim=2, s=1.0):
    """dining chair, facing +Y before rotation by rz"""
    def P(lx, ly, lz):
        c, sn = math.cos(rz), math.sin(rz); return (x + lx * c - ly * sn, y + lx * sn + ly * c, lz)
    for lx in (-0.21, 0.21):
        for ly in (-0.21, 0.21):
            k.box((0.045 * s, 0.045 * s, 0.44 * s), P(lx * s, ly * s, 0.22 * s), rz, wood)
    k.box((0.5 * s, 0.5 * s, 0.08 * s), P(0, 0, 0.48 * s), rz, cushion)
    k.box((0.05 * s, 0.05 * s, 0.62 * s), P(-0.22 * s, -0.23 * s, 0.82 * s), rz, wood)
    k.box((0.05 * s, 0.05 * s, 0.62 * s), P(0.22 * s, -0.23 * s, 0.82 * s), rz, wood)
    k.box((0.4 * s, 0.05 * s, 0.42 * s), P(0, -0.23 * s, 0.82 * s), rz, cushion)
    k.box((0.5 * s, 0.07 * s, 0.05 * s), P(0, -0.23 * s, 1.14 * s), rz, trim)

def urn(k, x, y, z=0.0, s=1.0, body=0, trim=1):
    k.lathe([(0, 0), (0.35 * s, 0), (0.35 * s, 0.08 * s), (0.18 * s, 0.15 * s), (0.16 * s, 0.3 * s), (0.32 * s, 0.6 * s), (0.38 * s, 0.85 * s),
             (0.3 * s, 1.05 * s), (0.18 * s, 1.15 * s), (0.22 * s, 1.25 * s), (0.24 * s, 1.3 * s), (0, 1.3 * s)], (x, y, z), 24, body)
    k.torus(0.37 * s, 0.025 * s, (x, y, z + 0.85 * s), trim, 32, 6)

def plinth(k, x, y, h=1.0, w=0.7, body=0, trim=1):
    k.box((w + 0.12, w + 0.12, 0.1), (x, y, 0.05), 0, body)
    k.box((w, w, h - 0.2), (x, y, 0.1 + (h - 0.2) / 2), 0, body)
    k.box((w + 0.14, w + 0.14, 0.1), (x, y, h - 0.05), 0, body)
    k.box((w + 0.02, w + 0.02, 0.04), (x, y, h - 0.16), 0, trim)

def bench(k, x, y, rz, wood=0, cushion=1, trim=2, length=1.6):
    c, sn = math.cos(rz), math.sin(rz)
    P = lambda lx, ly, lz: (x + lx * c - ly * sn, y + lx * sn + ly * c, lz)
    for lx in (-length / 2 + 0.1, length / 2 - 0.1):
        for ly in (-0.18, 0.18):
            k.cyl(0.035, 0.025, 0.38, P(lx, ly, 0), wood, 8)
    k.box((length, 0.5, 0.12), P(0, 0, 0.44), rz, cushion)
    k.box((length + 0.04, 0.52, 0.03), P(0, 0, 0.38), rz, trim)

def drape(k, p0, p1, z0, z1, inward, mi=0, amp=0.07, pleat=0.32, rows=2):
    """pleated curtain along a wall from p0 to p1 (XY), folds pushed `inward`"""
    p0, p1, inward = Vector((*p0, 0)), Vector((*p1, 0)), Vector((*inward, 0)).normalized()
    L = (p1 - p0).length; n = max(4, int(L / pleat * 6))
    cols = []
    for i in range(n + 1):
        t = i / n; off = inward * (amp * (1 + math.sin(t * L / pleat * TAU)))
        base = p0 + (p1 - p0) * t + off
        cols.append([k.bm.verts.new((base.x, base.y, z0 + (z1 - z0) * j / (rows - 1))) for j in range(rows)])
    faces = []
    for i in range(n):
        for j in range(rows - 1):
            faces.append(k.bm.faces.new((cols[i][j], cols[i + 1][j], cols[i + 1][j + 1], cols[i][j + 1])))
    return k._tag(faces, mi, True)

def coffered_ceiling(k, cx, cy, hx, hy, z, spacing, beam=0.32, depth=0.42, mi_beam=0, mi_trim=1, mi_panel=None):
    nx, ny = max(1, round(2 * hx / spacing)), max(1, round(2 * hy / spacing))
    for i in range(1, nx):
        x = cx - hx + 2 * hx * i / nx
        k.box((beam, 2 * hy, depth), (x, cy, z - depth / 2), 0, mi_beam); k.box((beam + 0.06, 2 * hy, 0.03), (x, cy, z - depth - 0.015), 0, mi_trim)
    for j in range(1, ny):
        y = cy - hy + 2 * hy * j / ny
        k.box((2 * hx, beam, depth), (cx, y, z - depth / 2), 0, mi_beam); k.box((2 * hx, beam + 0.06, 0.03), (cx, y, z - depth - 0.015), 0, mi_trim)
    k.box((2 * hx, 2 * hy, 0.05), (cx, cy, z - 0.025), 0, mi_beam)
    if mi_panel is not None:
        for i in range(nx):
            for j in range(ny):
                px = cx - hx + 2 * hx * (i + 0.5) / nx; py = cy - hy + 2 * hy * (j + 0.5) / ny
                k.box((2 * hx / nx - beam - 0.5, 2 * hy / ny - beam - 0.5, 0.02), (px, py, z - 0.06), 0, mi_panel)

def lamp_post_mesh():
    k = Kit([M["iron"], M["lantern"], M["gold"]])
    k.cyl(0.22, 0.16, 0.35, (0, 0, 0), 0, 12); k.cyl(0.07, 0.055, 3.0, (0, 0, 0.35), 0, 10)
    k.torus(0.09, 0.025, (0, 0, 1.2), 2, 16, 6); k.torus(0.08, 0.02, (0, 0, 3.2), 2, 16, 6)
    k.lathe([(0.12, 3.3), (0.2, 3.35), (0.2, 3.38)], (0, 0, 0), 4, 0, False)
    k.lathe([(0.15, 3.38), (0.2, 3.85), (0, 3.85)], (0, 0, 0), 4, 1, False, math.pi / 4, math.pi / 4 + TAU)
    k.lathe([(0.25, 3.85), (0.25, 3.9), (0.05, 4.15), (0.0, 4.15)], (0, 0, 0), 4, 0, False, math.pi / 4, math.pi / 4 + TAU)
    k.sphere(0.05, (0, 0, 4.2), 2, segs=(8, 6))
    ob = k.finish("KIT_Lamp_Post", "00_BLUEPRINT_REFERENCES", (KIT_ORIGIN.x - 6, KIT_ORIGIN.y, 0))
    return ob
LAMP = lamp_post_mesh()
def lamp_post(x, y, lit=True, col="04_GARDENS_LAKE"):
    linked(LAMP, "Lamp_Post", (x, y, 0), 0, col)
    if lit: light("POINT", "Lamp_Light", (x, y, 3.6), 120, size=0.15)

# =====================================================================================================
# door surrounds: gold archivolt and marble pilasters on both faces of every opening
# =====================================================================================================
k = Kit([M["marble"], M["gold"]])
for rid, at, d, w, H in DOOR_INFO:
    rect = H - w / 2
    u = Vector((-d.y, d.x, 0)); n3 = Vector((d.x, d.y, 0))
    for face_off in (0.12, -(WALL + 0.12)):          # outside face, inside face
        c = Vector((at.x, at.y, 0)) + n3 * face_off
        for side in (-1, 1):
            p = c + u * side * (w / 2 + 0.28)
            k.box((0.5, 0.26, rect), (p.x, p.y, rect / 2), math.atan2(u.y, u.x), 0)
            k.box((0.62, 0.32, 0.16), (p.x, p.y, rect + 0.08), math.atan2(u.y, u.x), 1)
        pts = [c + u * ((w / 2 + 0.28) * math.cos(t / 20 * math.pi)) + Vector((0, 0, rect + (w / 2 + 0.28) * math.sin(t / 20 * math.pi))) for t in range(21)]
        k.tube(pts, 0.14, 1, 10)
        top = c + Vector((0, 0, rect + w / 2 + 0.28))
        k.box((0.45, 0.34, 0.6), (top.x, top.y, top.z), math.atan2(u.y, u.x), 1)
k.finish("Door_Surrounds", "Windows_Doors")

# =====================================================================================================
# GRAND ROTUNDA
# =====================================================================================================
DOME_BASE = 18 + ENT_H
drop_objects([o for o in bpy.data.objects if o.name.startswith("02_Entablature_")])
k = Kit([M["marble"], M["gold"]])
z = 18.0
for proj, th, m in TIERS:          # entablature as rings, so the dome is open above the room
    k.band(16 - WALL - 0.9, 16 + proj, z, z + th, (0, 0, 0), 1 if m == "gold" else 0, 128); z += th
ring_top = k.finish("02_Entablature_Ring", "Roof_Domes")
ROOF.append(ring_top); PLAN_HIDE.append(ring_top)

# coffered inner dome with gold rosettes, open oculus
bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=26, radius=15.55)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.01 or (v.co.z > 0 and math.hypot(v.co.x, v.co.y) < 2.7)], context="VERTS")
bmesh.ops.scale(bm, vec=(1, 1, 0.62), verts=bm.verts); bmesh.ops.translate(bm, vec=(0, 0, DOME_BASE), verts=bm.verts)
bm.normal_update()
coffer_faces = [f for f in bm.faces if f.calc_center_median().z > DOME_BASE + 0.8]
for f in bm.faces: f.material_index = 0
for f in coffer_faces: f.material_index = 1
rosettes = [(f.calc_center_median(), f.normal.copy()) for f in coffer_faces]
sides = bmesh.ops.inset_individual(bm, faces=coffer_faces, thickness=0.2, depth=0.32, use_even_offset=True)["faces"]
for f in sides: f.material_index = 0
for c, nrm in rosettes:
    v = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.13)["verts"]
    bmesh.ops.translate(bm, vec=c + nrm * 0.25, verts=v)
    for f in {f for x in v for f in x.link_faces}: f.material_index = 2
me = bpy.data.meshes.new("02_Inner_Dome"); bm.to_mesh(me); bm.free()
for m in (M["marble"], M["dome_inner"], M["gold"]): me.materials.append(m)
inner_dome = bpy.data.objects.new("02_Inner_Dome", me); COL["Grand_Rotunda"].objects.link(inner_dome); PLAN_HIDE.append(inner_dome)
k = Kit([M["skylight"], M["gold"]])
oc_z = DOME_BASE + 0.62 * math.sqrt(15.55 ** 2 - 2.7 ** 2)
k.ring(0, 2.75, oc_z + 0.3, steps=48, mi=0); k.torus(2.75, 0.12, (0, 0, oc_z), 1, 64, 8)
PLAN_HIDE.append(k.finish("02_Oculus", "Grand_Rotunda"))
light("SPOT", "02_Oculus_Light", (0, 0, oc_z), 9000, (1.0, 0.9, 0.78), 1.5, True, (0, 0, 0), 55, 0.8)

# inlaid floor: gold rings, burgundy band, sixteen green rays, compass star under the fountain
k = Kit([M["gold"], M["marble_red"], M["marble_green"], M["marble_dark"]])
for rin, rout, mi in ((4.4, 4.75, 0), (4.75, 7.5, 1), (7.5, 7.8, 0), (12.5, 12.8, 0), (14.9, 15.15, 0)):
    k.ring(rin, rout, 0.006, mi=mi, steps=128)
for i in range(16):
    a = i / 16 * TAU; da = TAU / 16 * 0.32
    k.poly([(8.0 * math.cos(a - da * 0.15), 8.0 * math.sin(a - da * 0.15), 0.005), (12.4 * math.cos(a - da), 12.4 * math.sin(a - da), 0.005),
            (12.4 * math.cos(a + da), 12.4 * math.sin(a + da), 0.005), (8.0 * math.cos(a + da * 0.15), 8.0 * math.sin(a + da * 0.15), 0.005)], 2)
    for rr in (9.4, 11.0):
        k.ico(0.12, (rr * math.cos(a + TAU / 32), rr * math.sin(a + TAU / 32), 0.0), 0, 1, (1, 1, 0.15))
k.finish("02_Floor_Inlay", "Grand_Rotunda")

# three-tier fountain with arcing water
k = Kit([M["marble"], M["gold"], M["fountain_water"], M["marble_green"]])
k.lathe([(0, 0.0), (4.2, 0), (4.2, 0.12), (4.0, 0.18), (4.05, 0.7), (4.3, 0.78), (4.3, 0.92), (3.85, 0.92), (3.75, 0.25), (0, 0.25)], steps=64, mi=0)
k.torus(4.1, 0.06, (0, 0, 0.92), 1, 96, 6); k.torus(4.22, 0.05, (0, 0, 0.12), 1, 96, 6)
k.lathe([(0, 0.62), (3.78, 0.62)], steps=64, mi=2, smooth=False)
k.lathe([(0, 0.25), (0.9, 0.25), (0.9, 0.4), (0.55, 0.55), (0.4, 1.2), (0.33, 2.0), (0.55, 2.25), (0, 2.25)], steps=32, mi=3)
k.lathe([(0, 2.2), (0.4, 2.2), (1.2, 2.35), (1.9, 2.6), (2.0, 2.78), (1.85, 2.78), (1.1, 2.5), (0, 2.45)], steps=48, mi=0)
k.torus(1.95, 0.04, (0, 0, 2.78), 1, 64, 6)
k.lathe([(0, 2.62), (1.84, 2.62)], steps=48, mi=2, smooth=False)
k.lathe([(0, 2.45), (0.3, 2.45), (0.2, 3.3), (0.32, 3.5), (0, 3.5)], steps=24, mi=3)
k.lathe([(0, 3.45), (0.25, 3.45), (0.8, 3.6), (1.0, 3.82), (0.92, 3.86), (0.5, 3.7), (0, 3.68)], steps=32, mi=0)
k.lathe([(0, 3.78), (0.9, 3.78)], steps=32, mi=2, smooth=False)
k.lathe([(0, 3.7), (0.12, 3.75), (0.18, 3.95), (0.08, 4.15), (0.14, 4.35), (0, 4.62)], steps=16, mi=1)
for i in range(12):
    a = i / 12 * TAU
    k.tube([((1.95 + 1.3 * t) * math.cos(a), (1.95 + 1.3 * t) * math.sin(a), 2.78 + 1.0 * t - 3.15 * t * t) for t in [j / 10 for j in range(11)]], 0.045, 2, 6)
for i in range(8):
    a = (i + 0.5) / 8 * TAU
    k.tube([((0.1 + 0.85 * t) * math.cos(a), (0.1 + 0.85 * t) * math.sin(a), 4.45 + 0.5 * t - 1.1 * t * t) for t in [j / 8 for j in range(9)]], 0.03, 2, 6)
k.finish("02_Fountain", "Grand_Rotunda")
light("POINT", "02_Fountain_Glow", (0, 0, 1.1), 250, (0.4, 0.8, 1.0), 2.0)

# colonnade crown ring, sconces on the columns, urns between them, carpet to the fountain
k = Kit([M["marble"], M["gold"], M["bulb"], M["marble_green"]])
k.band(12.85, 14.15, 12.0, 12.85, mi=0, steps=128); k.torus(13.5, 0.07, (0, 0, 12.0), 1, 128, 6); k.torus(14.18, 0.06, (0, 0, 12.85), 1, 128, 6)
avoid = door_angles("02")
COL_ANG = list(scene["rotunda_column_angles"]) if "rotunda_column_angles" in scene else [i / 16 * TAU for i in range(16)]
for i, a in enumerate(COL_ANG):
    cpos = Vector((13.5 * math.cos(a), 13.5 * math.sin(a), 0)); inward = -cpos.normalized()
    p = cpos + inward * 0.72
    k.lathe([(0, 0), (0.12, 0.02), (0.16, 0.18), (0.1, 0.24), (0, 0.24)], (p.x, p.y, 4.9), 12, 1)
    k.tube([(cpos.x + inward.x * 0.45, cpos.y + inward.y * 0.45, 4.95), (p.x, p.y, 4.95)], 0.025, 1, 6)
    k.sphere(0.09, (p.x, p.y, 5.25), 2, (1, 1, 1.5), (10, 6))
    light("POINT", "02_Sconce", (p.x, p.y, 5.3), 45, size=0.1)
    a_n = COL_ANG[(i + 1) % len(COL_ANG)] + (TAU if i == len(COL_ANG) - 1 else 0.0); b = (a + a_n) / 2
    if angle_clear(b, avoid, math.radians(13)) and (a_n - a) > math.radians(14):   # urn in a closed bay, on the colonnade
        x, y = 13.5 * math.cos(b), 13.5 * math.sin(b)       # line (not in the 1.9 m ambulatory, where it blocked the way)
        plinth(k, x, y, 1.0, 0.7, 3, 1); urn(k, x, y, 1.0, 1.0, 0, 1)
k.box((2.6, 10.8, 0.02), (0, -10.0, 0.012), 0, 3); k.box((0.08, 10.8, 0.025), (-1.34, -10.0, 0.013), 0, 1); k.box((0.08, 10.8, 0.025), (1.34, -10.0, 0.013), 0, 1)
k.finish("02_Decor", "Grand_Rotunda")

# =====================================================================================================
# GALLERIES (First Memories, Our Journey): paintings with picture lights, display case, urns, benches
# =====================================================================================================
canvas_i = 0
def painting(name, x, y, z, rz, W, H):
    global canvas_i
    cm = CANVAS[canvas_i % len(CANVAS)]; canvas_i += 1
    k = Kit([M["gold"], cm, M["brass"]]); f, d = 0.16, 0.1
    k.box((W + 2 * f, d, f), (0, -d / 2, H / 2 + f / 2)); k.box((W + 2 * f, d, f), (0, -d / 2, -H / 2 - f / 2))
    k.box((f, d, H), (-W / 2 - f / 2, -d / 2, 0)); k.box((f, d, H), (W / 2 + f / 2, -d / 2, 0))
    k.box((W + 0.06, 0.03, 0.04), (0, -d - 0.005, H / 2 - 0.02)); k.box((W + 0.06, 0.03, 0.04), (0, -d - 0.005, -H / 2 + 0.02))
    for sx in (-1, 1):
        for sz in (-1, 1):
            k.sphere(0.07, (sx * (W / 2 + f / 2), -d - 0.02, sz * (H / 2 + f / 2)), 0, segs=(8, 6))
    k.box((W, 0.02, H), (0, -0.03, 0), 0, 1)
    k.box((0.7, 0.07, 0.06), (0, -0.28, H / 2 + f + 0.22), 0, 2); k.tube([(0, -0.02, H / 2 + f + 0.3), (0, -0.25, H / 2 + f + 0.25)], 0.015, 2, 6)
    ob = k.finish(name, "Memory_Galleries", (x, y, z), rz)
    c, s = math.cos(rz), math.sin(rz)
    lp = Vector((x + 0.9 * s, y - 0.9 * c, z + H / 2 + 0.45))
    light("SPOT", name + "_Light", lp, 140, (1.0, 0.88, 0.7), 0.05, False, (x, y, z), 42, 0.6)
    return ob

for rid in ("03", "04"):
    cx, cy, hx, hy = inner(rid)
    k = Kit([M["marble"], M["gold"], M["walnut"], M["skylight"], M["velvet"], M["crystal"], M["book_page"], M["marble_dark"]])
    coffered_ceiling(k, cx, cy, hx, hy, 7.0, 3.0, mi_beam=0, mi_trim=1, mi_panel=None)
    for j in range(1, 7):            # long skylight strip down the middle of the ceiling
        k.box((2.4, 1.6, 0.02), (cx - hx + 2 * hx * (j - 0.5) / 7 + 0.6, cy, 6.54), 0, 3)
    for side in (-1, 1):            # wainscot, chair rail, picture rail on the long walls
        yy = cy + side * (hy - 0.03)
        k.box((2 * hx - 0.1, 0.05, 1.0), (cx, yy, 0.5), 0, 2); k.box((2 * hx, 0.09, 0.06), (cx, cy + side * (hy - 0.05), 1.03), 0, 1)
        k.box((2 * hx, 0.07, 0.05), (cx, cy + side * (hy - 0.04), 4.8), 0, 1); k.box((2 * hx, 0.06, 0.12), (cx, cy + side * (hy - 0.03), 0.06), 0, 1)
    k.box((2 * hx - 3.5, 2.6, 0.02), (cx, cy, 0.012), 0, 4)
    k.box((2 * hx - 3.5, 0.08, 0.025), (cx, cy - 1.34, 0.013), 0, 1); k.box((2 * hx - 3.5, 0.08, 0.025), (cx, cy + 1.34, 0.013), 0, 1)
    k.box((1.7, 1.0, 0.9), (cx, cy, 0.45), 0, 2); k.box((1.74, 1.04, 0.05), (cx, cy, 0.92), 0, 1)
    k.box((1.6, 0.9, 0.62), (cx, cy, 1.26), 0, 5)
    k.box((0.5, 0.36, 0.03), (cx - 0.25, cy, 1.0), 0.08, 6); k.box((0.5, 0.36, 0.03), (cx + 0.25, cy, 1.0), -0.08, 6)
    k.box((1.06, 0.4, 0.015), (cx, cy, 0.975), 0, 4)
    for dx in (-6.5, 6.5):
        plinth(k, cx + dx, cy, 1.0, 0.7, 7, 1); urn(k, cx + dx, cy, 1.0, 1.0, 0, 1)
    for dx in (-3.2, 3.2):
        bench(k, cx + dx, cy + 2.3, 0, 2, 4, 1); bench(k, cx + dx, cy - 2.3, math.pi, 2, 4, 1)
    k.finish(f"{rid}_Gallery_Fitout", "Memory_Galleries")
    for side, rz in ((1, 0.0), (-1, math.pi)):
        for i, dx in enumerate((-8.4, -4.2, 0.0, 4.2, 8.4)):
            W, H = ((2.8, 2.0) if dx == 0 else (1.5, 2.0) if i % 2 else (2.0, 1.5))
            painting(f"{rid}_Painting", cx + dx, cy + side * (hy - 0.005), 2.9, rz, W, H)
    light("AREA", f"{rid}_Skylight", (cx, cy, 6.3), 900, (1.0, 0.93, 0.84), 1.0, True, (cx, cy, 0)).data.size = 10

# =====================================================================================================
# GRAND BALLROOM: parquet, medallion, coffered gold ceiling, three chandeliers, stage, gilt chairs
# =====================================================================================================
cx, cy, hx, hy = inner("07")
k = Kit([M["marble"], M["gold"], M["walnut"], M["velvet"], M["marble_dark"]])
coffered_ceiling(k, cx, cy, hx, hy, 11.0, 3.4, 0.4, 0.55, 0, 1)
k.ring(0, 3.2, 0.006, (cx, cy, 0), 4, 64); k.ring(3.2, 3.5, 0.007, (cx, cy, 0), 1, 96); k.ring(5.0, 5.2, 0.007, (cx, cy, 0), 1, 96)
for i in range(16):
    a = i / 16 * TAU; rr = 3.0 if i % 2 == 0 else 1.6
    k.poly([(cx, cy, 0.008), (cx + rr * math.cos(a - 0.12), cy + rr * math.sin(a - 0.12), 0.008), (cx + rr * math.cos(a + 0.12), cy + rr * math.sin(a + 0.12), 0.008)], 1)
sx0 = cx + hx - 5.0                                   # stage at the east end
k.box((5.0, 10.0, 0.6), (sx0 + 2.5, cy, 0.3), 0, 2); k.box((0.1, 10.0, 0.08), (sx0 + 0.05, cy, 0.6), 0, 1)
for s_ in range(3): k.box((0.35, 6.0, 0.2), (sx0 - 0.175 - 0.35 * s_, cy, 0.5 - 0.2 * s_ - 0.1), 0, 2)
drape(k, (cx + hx - 0.08, cy - 5.6), (cx + hx - 0.08, cy + 5.6), 0.6, 8.0, (-1, 0), 3, 0.1, 0.4)
k.box((0.3, 11.6, 0.6), (cx + hx - 0.3, cy, 8.2), 0, 1)
for x in [cx - hx + 1.5 + 2.0 * i for i in range(12)]:
    if abs(x - cx) < 4.5 or x > sx0 - 0.8: continue
    chair(k, x, cy - hy + 0.7, 0, 2, 3, 1); chair(k, x, cy + hy - 0.7, math.pi, 2, 3, 1)
for side in (-1, 1): k.box((2 * hx, 0.08, 0.16), (cx, cy + side * (hy - 0.04), 8.8), 0, 1)
k.finish("07_Ballroom_Fitout", "Ballroom")
for x in (cx - 8, cx, cx + 8):
    chandelier("07_Chandelier", x, cy, 11.0, 3.4, 1.55, 1400)
light("SPOT", "07_Stage_Light", (sx0 - 3, cy, 9), 2500, (1.0, 0.85, 0.7), 0.3, True, (sx0 + 2.5, cy, 1), 45)

# =====================================================================================================
# RESTAURANT: dressed round tables, chairs, candles, flowers, bar, chandeliers, walnut panelling
# =====================================================================================================
cx, cy, hx, hy = inner("08")
k = Kit([M["walnut"], M["velvet"], M["gold"], M["linen"], M["porcelain"], M["crystal"], M["flame"], M["flower_pink"], M["leaf"], M["bottle_green"], M["bottle_amber"]])
coffered_ceiling(k, cx, cy, hx, hy, 6.0, 2.6, 0.26, 0.3, 0, 2)
for side in (-1, 1): k.box((2 * hx, 0.06, 1.1), (cx, cy + side * (hy - 0.03), 0.55), 0, 0)
tables = [(cx + dx, cy + dy) for dx in (-5.5, 0.5, 6.5) for dy in (-3.8, 3.2)]
for tx, ty in tables:
    k.lathe([(0, 0), (0.35, 0), (0.35, 0.04), (0.1, 0.1), (0.07, 0.6), (0.12, 0.7), (0, 0.7)], (tx, ty, 0), 16, 0)
    k.lathe([(0, 0.77), (0.82, 0.77), (0.88, 0.72), (0.9, 0.45), (0.96, 0.05), (0.96, 0.04)], (tx, ty, 0), 40, 3)
    for i in range(4):
        a = i / 4 * TAU + math.pi / 4; px, py = tx + 0.55 * math.cos(a), ty + 0.55 * math.sin(a)
        k.cyl(0.14, 0.12, 0.015, (px, py, 0.775), 4, 24); k.torus(0.13, 0.008, (px, py, 0.79), 2, 24, 4)
        gx, gy = tx + 0.62 * math.cos(a + 0.35), ty + 0.62 * math.sin(a + 0.35)
        k.lathe([(0, 0.775), (0.035, 0.775), (0.006, 0.79), (0.006, 0.88), (0.04, 0.95), (0.045, 1.0), (0.04, 1.0)], (gx, gy, 0), 12, 5)
        cpx, cpy = tx + 1.35 * math.cos(a), ty + 1.35 * math.sin(a)
        chair(k, cpx, cpy, math.atan2(-(tx - cpx), (ty - cpy)), 0, 1, 2)   # local +Y turned to face the table
    k.lathe([(0, 0.775), (0.07, 0.775), (0.05, 0.8), (0.09, 0.95), (0.04, 1.02), (0.05, 1.06), (0, 1.06)], (tx, ty, 0), 16, 4)
    for j in range(7):
        a = j / 7 * TAU; k.ico(0.055, (tx + 0.07 * math.cos(a), ty + 0.07 * math.sin(a), 1.12 + 0.03 * (j % 2)), 7, 1)
    for dx_ in (-0.18, 0.18):
        k.cyl(0.04, 0.04, 0.02, (tx + dx_, ty + 0.18, 0.775), 2, 12); k.cyl(0.018, 0.018, 0.2, (tx + dx_, ty + 0.18, 0.795), 3, 10)
        k.sphere(0.012, (tx + dx_, ty + 0.18, 1.01), 6, (1, 1, 2.2), (8, 6))
    light("POINT", "08_Candle", (tx, ty + 0.18, 1.08), 9, (1.0, 0.6, 0.3), 0.02)
bx = cx - hx + 1.4                                     # bar along the west wall
k.box((0.8, 8.0, 1.06), (bx, cy, 0.53), 0, 0); k.box((0.95, 8.15, 0.06), (bx, cy, 1.09), 0, 2)
k.box((0.06, 8.0, 0.9), (bx + 0.43, cy, 0.5), 0, 1)
for i in range(14):
    k.lathe([(0, 1.12), (0.04, 1.12), (0.04, 1.36), (0.014, 1.42), (0.014, 1.5), (0, 1.5)], (bx - 0.2, cy - 3.6 + i * 0.55, 0), 12, 9 + (i % 2))
for i in range(5):
    sy_ = cy - 3.0 + i * 1.5
    k.cyl(0.03, 0.03, 0.72, (bx + 0.85, sy_, 0), 2, 8); k.cyl(0.2, 0.2, 0.08, (bx + 0.85, sy_, 0.72), 1, 16); k.cyl(0.2, 0.18, 0.02, (bx + 0.85, sy_, 0.0), 2, 16)
k.finish("08_Restaurant_Fitout", "Restaurant")
for x in (cx - 2.5, cx + 3.5):
    chandelier("08_Chandelier", x, cy - 0.3, 6.0, 1.7, 1.0, 700)

# =====================================================================================================
# ENTRANCE HALL: black-and-white marble, red carpet with gold borders, chandelier, urns with flowers
# =====================================================================================================
cx, cy, hx, hy = inner("01")
k = Kit([M["marble"], M["gold"], M["velvet"], M["marble_dark"], M["flower_pink"], M["flower_white"], M["leaf"]])
coffered_ceiling(k, cx, cy, hx, hy, 7.0, 2.5, 0.3, 0.4, 0, 1)
k.box((3.0, 2 * hy + 2.4, 0.02), (cx, cy, 0.012), 0, 2)
for sx in (-1.53, 1.53): k.box((0.08, 2 * hy + 2.4, 0.025), (cx + sx, cy, 0.013), 0, 1)
for sx in (-1, 1):
    for sy in (-1, 1):
        x, y = cx + sx * (hx - 1.2), cy + sy * 2.2
        plinth(k, x, y, 0.9, 0.7, 3, 1); urn(k, x, y, 0.9, 0.9, 0, 1)
        for j in range(14):
            a = j / 14 * TAU; rr = 0.18 + 0.12 * (j % 3)
            k.ico(0.11, (x + rr * math.cos(a), y + rr * math.sin(a), 2.15 + 0.15 * math.sin(j)), 4 + (j % 2), 1)
        k.ico(0.35, (x, y, 2.05), 6, 2, (1, 1, 0.6), 0.2, j)
k.finish("01_Entrance_Fitout", "Walls")
chandelier("01_Chandelier", cx, cy, 7.0, 2.0, 1.2, 900)

# =====================================================================================================
# PORTRAIT STUDIO: velvet dais, armchair, three easels with canvases, studio spots
# =====================================================================================================
scx, scy = R["06"][3]
k = Kit([M["walnut"], M["velvet"], M["gold"], M["cushion_ivory"]] + CANVAS[18:21])
k.lathe([(0, 0.3), (2.0, 0.3), (2.0, 0.0)], (scx, scy, 0), 64, 1); k.torus(2.0, 0.05, (scx, scy, 0.3), 2, 96, 6)
chair(k, scx, scy + 0.3, math.pi, 0, 3, 2, 1.25)
avoid = door_angles("06")
for i, a in enumerate((math.radians(60), math.radians(130), math.radians(200))):
    ex, ey = scx + 5.2 * math.cos(a), scy + 5.2 * math.sin(a)
    face = math.atan2(scy - ey, scx - ex); u = Vector((-math.sin(face), math.cos(face), 0)); f = Vector((math.cos(face), math.sin(face), 0))
    top = Vector((ex, ey, 2.0))
    for leg in (u * 0.45 - f * 0.1, -u * 0.45 - f * 0.1, -f * 0.6):
        k.tube([top, Vector((ex, ey, 0)) + leg], 0.025, 0, 6)
    k.box((1.2, 0.05, 0.05), (ex, ey, 0.95), face + math.pi / 2, 0)
    k.box((1.05, 0.03, 0.8), (ex + f.x * 0.12, ey + f.y * 0.12, 1.45), face + math.pi / 2, 4 + i)
    k.box((1.12, 0.06, 0.05), (ex + f.x * 0.12, ey + f.y * 0.12, 1.03), face + math.pi / 2, 2)
k.finish("06_Studio_Fitout", "Portrait_Studio")
light("SPOT", "06_Key_Light", (scx - 3, scy - 2, 5.5), 1500, (1.0, 0.92, 0.82), 0.4, True, (scx, scy, 0.8), 40)
chandelier("06_Chandelier", scx, scy, 6.0, 1.4, 0.8, 300)

# =====================================================================================================
# PRIVATE CINEMA: pleated velvet walls, starry ceiling, glowing screen in a gold frame, loveseats
# =====================================================================================================
ccx, ccy = R["12"][3]
door_a = door_angles("12")[0]; scr_a = door_a + math.pi
S = Vector((ccx + 7.6 * math.cos(scr_a), ccy + 7.6 * math.sin(scr_a), 0)); toward = Vector((-math.cos(scr_a), -math.sin(scr_a), 0))
k = Kit([M["velvet"], M["gold"], M["screen"], M["stars"], M["velvet_blue"]])
pts, n = [], 220
for i in range(n + 1):
    a = i / n * TAU
    if not angle_clear(a, [door_a], math.radians(17)): pts.append(None); continue
    pts.append(a)
cols = []
for a in pts:
    if a is None: cols.append(None); continue
    rr = 8.25 - 0.07 * (1 + math.sin(a * 70))
    cols.append([k.bm.verts.new((ccx + rr * math.cos(a), ccy + rr * math.sin(a), z)) for z in (0.0, 5.9)])
for i in range(n):
    if cols[i] and cols[i + 1]:
        k._tag([k.bm.faces.new((cols[i][0], cols[i + 1][0], cols[i + 1][1], cols[i][1]))], 0, True)
k.ring(0, 8.4, 5.95, (ccx, ccy, 0), 3, 96)
k.box((6.6, 0.1, 3.7), (S.x, S.y, 2.95), scr_a + math.pi / 2, 2)
for zz in (1.05, 4.85): k.box((7.0, 0.16, 0.18), (S.x + toward.x * 0.05, S.y + toward.y * 0.05, zz), scr_a + math.pi / 2, 1)
for side in (-1, 1):
    u = Vector((-math.sin(scr_a), math.cos(scr_a), 0)) * side * 3.45
    k.box((0.18, 0.16, 3.98), (S.x + u.x + toward.x * 0.05, S.y + u.y + toward.y * 0.05, 2.95), scr_a + math.pi / 2, 1)
face = math.atan2(-toward.x, -toward.y) + math.pi
v = Vector((-toward.y, toward.x, 0))
for row, dist in enumerate((4.0, 5.6, 7.2)):
    for off in (-2.6, -0.9, 0.9, 2.6):
        p = S + toward * dist + v * off * (1 + 0.08 * row)
        rz = math.atan2(toward.x, -toward.y)
        bench(k, p.x, p.y, rz, 1, 0, 1, 1.5)
        k.box((1.5, 0.15, 0.55), (p.x + toward.x * 0.28, p.y + toward.y * 0.28, 0.78), rz, 0)
k.finish("12_Cinema_Fitout", "Private_Cinema")
light("AREA", "12_Screen_Spill", (S.x + toward.x * 0.6, S.y + toward.y * 0.6, 3.0), 300, (0.75, 0.82, 1.0), 2.0, False, (ccx, ccy, 1.0)).data.size = 5

# =====================================================================================================
# SECRET GIFT ROOM: velvet drapes, glass dome over a gift on a pedestal, heart of petals, candles, boxes
# =====================================================================================================
cx, cy, hx, hy = inner("09")
k = Kit([M["velvet"], M["gold"], M["crystal"], M["marble"], M["flame"], M["cushion_ivory"], M["flower_red"], M["velvet_blue"]])
drape(k, (cx - hx + 0.1, cy + hy - 0.1), (cx + hx - 0.1, cy + hy - 0.1), 0, 4.95, (0, -1), 0)
drape(k, (cx + hx - 0.1, cy + hy - 0.1), (cx + hx - 0.1, cy - hy + 0.1), 0, 4.95, (-1, 0), 0)
drape(k, (cx + hx - 0.1, cy - hy + 0.1), (cx - hx + 0.1, cy - hy + 0.1), 0, 4.95, (0, 1), 0)
k.lathe([(0, 0), (0.6, 0), (0.6, 0.1), (0.42, 0.18), (0.32, 0.9), (0.45, 1.0), (0.5, 1.1), (0, 1.1)], (cx, cy, 0), 32, 3)
k.torus(0.48, 0.03, (cx, cy, 1.1), 1, 48, 6)
k.box((0.42, 0.42, 0.32), (cx, cy, 1.27), 0.3, 0); k.box((0.44, 0.07, 0.33), (cx, cy, 1.27), 0.3, 1); k.box((0.07, 0.44, 0.33), (cx, cy, 1.27), 0.3, 1)
k.torus(0.08, 0.03, (cx - 0.04, cy, 1.46), 1, 16, 6); k.torus(0.08, 0.03, (cx + 0.04, cy, 1.46), 1, 16, 6)
k.lathe([(0.5, 1.1), (0.5, 1.6), (0.42, 1.85), (0.22, 2.0), (0, 2.04)], (cx, cy, 0), 40, 2)
for i in range(90):                                    # heart of rose petals round the pedestal
    t = i / 90 * TAU
    hxp = 16 * math.sin(t) ** 3; hyp = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
    k.ico(0.07, (cx + hxp * 0.11, cy + hyp * 0.11 + 0.3, 0.012), 6, 1, (1, 1, 0.25), 0.3, i)
for (gx, gy, sz, mi) in ((cx + hx - 0.8, cy + hy - 0.8, 0.6, 0), (cx + hx - 1.4, cy + hy - 0.7, 0.4, 5), (cx + hx - 0.8, cy + hy - 0.8, 0.35, 7),
                         (cx + hx - 0.8, cy - hy + 0.8, 0.55, 7), (cx + hx - 1.35, cy - hy + 0.75, 0.38, 0), (cx - hx + 1.0, cy + hy - 0.8, 0.5, 5)):
    zb = 0.6 if (gx, gy) == (cx + hx - 0.8, cy + hy - 0.8) and sz < 0.4 else 0
    k.box((sz, sz, sz), (gx, gy, zb + sz / 2), 0.2, mi); k.box((sz + 0.02, 0.06, sz + 0.01), (gx, gy, zb + sz / 2), 0.2, 1); k.box((0.06, sz + 0.02, sz + 0.01), (gx, gy, zb + sz / 2), 0.2, 1)
for i in range(18):                                    # candle clusters
    a = rng.uniform(0, TAU); corner = [(cx + hx - 1.6, cy), (cx - hx + 1.6, cy - hy + 1.2), (cx, cy - hy + 1.0)][i % 3]
    x, y = corner[0] + 0.35 * math.cos(a), corner[1] + 0.35 * math.sin(a); h = rng.uniform(0.15, 0.45)
    k.cyl(0.04, 0.04, h, (x, y, 0), 5, 10); k.sphere(0.014, (x, y, h + 0.03), 4, (1, 1, 2.2), (8, 6))
k.finish("09_Gift_Room_Fitout", "Secret_Chamber")
light("SPOT", "09_Gift_Spot", (cx, cy, 4.9), 900, (1.0, 0.85, 0.75), 0.2, True, (cx, cy, 1.2), 30, 0.7)
for corner in ((cx + hx - 1.6, cy), (cx - hx + 1.6, cy - hy + 1.2), (cx, cy - hy + 1.0)):
    light("POINT", "09_Candles", (corner[0], corner[1], 0.6), 35, (1.0, 0.55, 0.25), 0.3)
chandelier("09_Chandelier", cx, cy - 2.6, 5.0, 1.2, 0.7, 150)

# =====================================================================================================
# STAR OBSERVATORY: brass telescope on a walnut platform, star map floor
# =====================================================================================================
ox, oy = R["13"][3]
k = Kit([M["brass"], M["walnut"], M["gold"], M["iron"]])
k.lathe([(0, 0.4), (3.0, 0.4), (3.0, 0.0)], (ox, oy, 0), 64, 1); k.torus(3.0, 0.05, (ox, oy, 0.4), 2, 96, 6)
for rr in (4.4, 5.6, 6.8): k.ring(rr, rr + 0.06, 0.006, (ox, oy, 0), 2, 128)
for i in range(12):
    a = i / 12 * TAU; k.box((2.6, 0.04, 0.01), (ox + 5.6 * math.cos(a), oy + 5.6 * math.sin(a), 0.006), a, 2)
top = Vector((ox, oy, 1.9))
for i in range(3):
    a = i / 3 * TAU; k.tube([top, Vector((ox + 0.9 * math.cos(a), oy + 0.9 * math.sin(a), 0.4))], 0.04, 1, 8)
d = Vector((0.45, 0.25, 0.86)).normalized()
k.tube([top - d * 1.4, top + d * 1.9], 0.18, 0, 16, 0.14); k.tube([top + d * 1.9, top + d * 2.3], 0.2, 2, 16)
k.tube([top - d * 1.4, top - d * 1.75], 0.07, 2, 10)
k.finish("13_Observatory_Fitout", "Walls")
light("POINT", "13_Lamp", (ox - 2, oy, 3.0), 300, size=0.5)

# =====================================================================================================
# LANDSCAPE
# =====================================================================================================
drop_objects([o for o in bpy.data.objects if o.name in ("Lake",)])
bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5)
bmesh.ops.scale(bm, vec=(900, 900, 1), verts=bm.verts); bmesh.ops.translate(bm, vec=(0, 0, -0.45), verts=bm.verts)
mesh_obj("Ground_Far", bm, "01_TERRAIN", M["grass"])
bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5)
bmesh.ops.scale(bm, vec=(330, 150, 1), verts=bm.verts); bmesh.ops.translate(bm, vec=(0, 139.5, -0.3), verts=bm.verts)
mesh_obj("Lake", bm, "04_GARDENS_LAKE", M["water"])

bm = bmesh.new(); A = 240; radii = [270, 300, 335, 375, 420, 470]   # mountains all round, highest behind the lake
rows = []
for j, rad in enumerate(radii):
    row = []
    for i in range(A):
        a = i / A * TAU; x, y = rad * math.cos(a), rad * math.sin(a)
        lift = 1.0 + 0.8 * max(0.0, math.sin(a))
        peak = (0, 30, 55, 70, 45, 0)[j] * lift
        n1 = noise.noise(Vector((x / 110, y / 110, 0.3))); n2 = noise.noise(Vector((x / 35, y / 35, 1.7)))
        zz = max(-0.4, peak * (0.55 + 0.6 * n1) + 10 * n2) if 0 < j < len(radii) - 1 else -0.4
        row.append(bm.verts.new((x, y, zz)))
    rows.append(row)
for j in range(len(radii) - 1):
    for i in range(A):
        bm.faces.new((rows[j][i], rows[j][(i + 1) % A], rows[j + 1][(i + 1) % A], rows[j + 1][i]))
for f in bm.faces: f.smooth = True
mesh_obj("Mountains", bm, "01_TERRAIN", M["mountain"])

def blocked(x, y, margin):
    for rr in ROOMS:
        rcx, rcy = rr[3]
        if rr[2] == "round":
            if math.hypot(x - rcx, y - rcy) < rr[4] / 2 + margin: return True
        elif abs(x - rcx) < rr[4][0] / 2 + margin and abs(y - rcy) < rr[4][1] / 2 + margin: return True
    p = Vector((x, y))
    for a_, b_ in LINKS:
        pa, pb = Vector(R[a_][3]), Vector(R[b_][3]); t = max(0.0, min(1.0, (p - pa).dot(pb - pa) / (pb - pa).length_squared))
        if (p - (pa + (pb - pa) * t)).length < CW / 2 + WALL + margin: return True
    if abs(x) < 6 + margin and y < -33: return True            # portico, approach path, plaza
    if math.hypot(x, y + 50) < 10.5 + margin: return True
    if y > 64.5 - margin and abs(x) < 165 and y < 215: return True   # lake
    return False

def tree_mesh(kind, seed):
    rr = random.Random(seed)
    k = Kit([M["bark"], M[{"sakura": "sakura", "green": "leaf", "cypress": "cypress"}[kind]]])
    if kind == "cypress":
        k.tube([(0, 0, 0), (0, 0, 1.2)], 0.2, 0, 8, 0.16)
        k.lathe([(0, 0.8), (0.75, 1.5), (0.98, 2.8), (0.88, 4.2), (0.58, 5.8), (0.22, 7.0), (0, 7.6)], (0, 0, 0), 14, 1)
    else:
        h = rr.uniform(2.3, 3.0); top = Vector((rr.uniform(-0.25, 0.25), rr.uniform(-0.25, 0.25), h))
        k.tube([(0, 0, 0), (top.x * 0.4, top.y * 0.4, h * 0.5), top], 0.26, 0, 8, 0.13)
        for b in range(4):
            a = rr.uniform(0, TAU); end = top + Vector((math.cos(a) * 1.3, math.sin(a) * 1.3, rr.uniform(0.4, 1.0)))
            k.tube([top - Vector((0, 0, 0.4)), end], 0.1, 0, 6, 0.04)
        for i in range(rr.randint(8, 11)):
            a = rr.uniform(0, TAU); rad = rr.uniform(0.2, 1.6)
            k.ico(rr.uniform(0.85, 1.4), (top.x + math.cos(a) * rad, top.y + math.sin(a) * rad, h + rr.uniform(0.3, 1.9)), 1, 2, (1, 1, 0.82), 0.14, seed * 31 + i)
    return k.finish(f"KIT_Tree_{kind}_{seed}", "00_BLUEPRINT_REFERENCES", (KIT_ORIGIN.x + 30 + seed % 7 * 5, KIT_ORIGIN.y, 0))

SAKURA = [tree_mesh("sakura", s) for s in range(3)]
GREEN = [tree_mesh("green", 10 + s) for s in range(2)]
CYPRESS = tree_mesh("cypress", 20)

def plant(src, x, y, s):
    linked(src, "Tree", (x, y, 0), rng.uniform(0, TAU), "04_GARDENS_LAKE", (s, s, s * rng.uniform(0.9, 1.1)))

placed = 0
for _ in range(900):                                   # inside the grounds
    x, y = rng.uniform(-78, 78), rng.uniform(-58, 62)
    if blocked(x, y, 4.5): continue
    plant(rng.choice(SAKURA) if rng.random() < 0.6 else rng.choice(GREEN), x, y, rng.uniform(0.85, 1.3)); placed += 1
    if placed >= 120: break
for _ in range(420):                                   # the forest beyond
    a = rng.uniform(0, TAU); rad = rng.uniform(88, 250); x, y = rad * math.cos(a), rad * math.sin(a)
    if blocked(x, y, 3) or (abs(x) < 9 and y < -60): continue
    plant(rng.choice(SAKURA) if rng.random() < 0.3 else rng.choice(GREEN), x, y, rng.uniform(1.0, 1.7))

for y in [-40 - 6 * i for i in range(4)] + [-66 - 8 * i for i in range(6)]:    # avenue: cypresses, lamps, hedges
    for sx in (-1, 1):
        linked(CYPRESS, "Cypress", (sx * 8.8, y, 0), 0, "04_GARDENS_LAKE")
        lamp_post(sx * 4.7, y + 3, lit=True)
k = Kit([M["hedge"], M["path"], M["marble"], M["gold"], M["fountain_water"], M["soil"], M["flower_pink"], M["flower_white"], M["flower_red"], M["leaf"]])
for sx in (-1, 1):
    k.box((0.9, 20.0, 1.1), (sx * 3.6, -49.5 + (-1 if sx else 1) * 0, 0.1), 0, 0)
k.box((6.0, 60.0, 0.1), (0, -90.0, -0.3), 0, 1)
k.ring(0, 10.0, -0.26, (0, -50, 0), 1, 96)            # plaza and its fountain
k.lathe([(0, -0.26), (3.2, -0.26), (3.2, 0.5), (3.0, 0.55), (2.95, 0.0), (0, 0.0)], (0, -50, 0), 64, 2)
k.torus(3.1, 0.05, (0, -50, 0.55), 3, 96, 6); k.lathe([(0, 0.38), (2.95, 0.38)], (0, -50, 0), 64, 4, False)
k.lathe([(0, 0), (0.5, 0), (0.3, 0.6), (0.25, 1.7), (1.3, 2.0), (1.35, 2.15), (0.25, 2.1), (0.15, 2.8), (0.25, 3.0), (0, 3.3)], (0, -50, 0), 32, 2)
k.lathe([(0, 2.05), (1.25, 2.05)], (0, -50, 0), 32, 4, False)
for i in range(10):
    a = i / 10 * TAU
    k.tube([((1.3 + 1.6 * t) * math.cos(a), -50 + (1.3 + 1.6 * t) * math.sin(a), 2.12 + 0.6 * t - 2.3 * t * t) for t in [j / 10 for j in range(11)]], 0.04, 4, 6)
for a0 in (math.radians(20), math.radians(200)):     # crescent flower beds, open to the path
    k.band(6.6, 8.4, -0.26, 0.1, (0, -50, 0), 5, 48, a0, a0 + math.radians(140))
    for i in range(70):
        a = a0 + rng.uniform(0.05, math.radians(135)); rad = rng.uniform(6.8, 8.2)
        k.ico(0.12, (rad * math.cos(a), -50 + rad * math.sin(a), 0.22 + rng.uniform(0, 0.12)), rng.choice((6, 7, 8, 6)), 1)
        k.ico(0.16, (rad * math.cos(a), -50 + rad * math.sin(a), 0.12), 9, 1, (1, 1, 0.7))
# secret garden: hedge ring open towards the gallery, roses, benches, lamps
gx, gy = R["11"][3]
k.band(9.6, 10.4, 0, 1.3, (gx, gy, 0), 0, 96, math.radians(16), math.radians(344))
for i in range(60):
    a = rng.uniform(0, TAU); rad = rng.uniform(7.0, 9.2)
    if not angle_clear(a, [0.0], math.radians(14)): continue
    x, y = gx + rad * math.cos(a), gy + rad * math.sin(a)
    k.ico(0.35, (x, y, 0.3), 9, 1, (1, 1, 0.8), 0.2, i)
    for j in range(4): k.ico(0.08, (x + rng.uniform(-0.25, 0.25), y + rng.uniform(-0.25, 0.25), 0.55 + rng.uniform(0, 0.1)), rng.choice((6, 8, 8)), 1)
for i in range(4):
    a = (i + 0.5) / 4 * TAU; bench(k, gx + 6.0 * math.cos(a), gy + 6.0 * math.sin(a), a + math.pi / 2, 3, 2, 3, 1.8)
k.finish("Gardens", "04_GARDENS_LAKE")
for i in range(4):
    a = i / 4 * TAU + math.pi / 4; lamp_post(gx + 8.6 * math.cos(a), gy + 8.6 * math.sin(a))
for x in (-15, -9, -3, 3, 9, 15): lamp_post(x, 63.2)
for a in (math.radians(45), math.radians(135), math.radians(225), math.radians(315)): lamp_post(10.5 * math.cos(a), -50 + 10.5 * math.sin(a))

# flower clumps along the facades
FLOWER = []
for v_ in range(4):
    k = Kit([M["leaf"], M[("flower_pink", "flower_white", "flower_red", "flower_pink")[v_]]])
    for j in range(5): k.ico(0.22, (rng.uniform(-0.3, 0.3), rng.uniform(-0.3, 0.3), 0.15), 0, 1, (1, 1, 0.7), 0.25, j)
    for j in range(9): k.ico(0.07, (rng.uniform(-0.35, 0.35), rng.uniform(-0.35, 0.35), 0.32 + rng.uniform(0, 0.1)), 1, 1)
    FLOWER.append(k.finish(f"KIT_Flowers_{v_}", "00_BLUEPRINT_REFERENCES", (KIT_ORIGIN.x - 10 - v_, KIT_ORIGIN.y, 0)))
count = 0
for _ in range(4000):
    x, y = rng.uniform(-78, 78), rng.uniform(-58, 62)
    if blocked(x, y, 0.6) or not blocked(x, y, 2.6): continue
    linked(rng.choice(FLOWER), "Flowers", (x, y, 0), rng.uniform(0, TAU), "04_GARDENS_LAKE"); count += 1
    if count > 420: break

# facade uplights
for rr in ROOMS:
    rid = rr[0]
    if rr[8]: continue
    rcx, rcy = rr[3]
    if rr[2] == "round":
        for i in range(14):
            a = i / 14 * TAU; p = Vector((rcx + (rr[4] / 2 + 1.4) * math.cos(a), rcy + (rr[4] / 2 + 1.4) * math.sin(a)))
            if blocked(p.x, p.y, 0.3): continue
            light("SPOT", f"{rid}_Uplight", (p.x, p.y, 0.25), 450, (1.0, 0.8, 0.55), 0.1, False, (rcx + rr[4] / 2 * math.cos(a), rcy + rr[4] / 2 * math.sin(a), rr[5] * 0.8), 35)
    else:
        hx_, hy_ = rr[4][0] / 2, rr[4][1] / 2
        for nrm, half, along, off in ((Vector((0, 1)), hx_, Vector((1, 0)), hy_), (Vector((0, -1)), hx_, Vector((1, 0)), hy_),
                                      (Vector((1, 0)), hy_, Vector((0, 1)), hx_), (Vector((-1, 0)), hy_, Vector((0, 1)), hx_)):
            for t in [-half + 2.5 + 5.0 * i for i in range(int((2 * half - 2.5) / 5.0) + 1)]:
                w = Vector((rcx, rcy)) + nrm * off + along * t; p = w + nrm * 1.4
                if blocked(p.x, p.y, 0.3): continue
                light("SPOT", f"{rid}_Uplight", (p.x, p.y, 0.25), 300, (1.0, 0.8, 0.55), 0.1, False, (w.x, w.y, rr[5] * 0.85), 35)

# =====================================================================================================
# sky, sun, render quality, bloom
# =====================================================================================================
wn = world.node_tree; wn.nodes.clear()
wout = wn.nodes.new("ShaderNodeOutputWorld"); add = wn.nodes.new("ShaderNodeAddShader")
bg_sky = wn.nodes.new("ShaderNodeBackground"); bg_st = wn.nodes.new("ShaderNodeBackground")
tc = wn.nodes.new("ShaderNodeTexCoord"); sep = wn.nodes.new("ShaderNodeSeparateXYZ")
wn.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
sky = ramp(wn, [(0.0, (0.9, 0.42, 0.25)), (0.06, (0.55, 0.22, 0.35)), (0.18, (0.12, 0.08, 0.28)), (0.45, (0.02, 0.025, 0.09)), (1.0, (0.005, 0.006, 0.025))])
wn.links.new(sep.outputs["Z"], sky.inputs["Fac"]); wn.links.new(sky.outputs["Color"], bg_sky.inputs["Color"]); bg_sky.inputs["Strength"].default_value = 1.0
vo = wn.nodes.new("ShaderNodeTexVoronoi"); si(vo, "Scale", 260.0); wn.links.new(tc.outputs["Generated"], vo.inputs["Vector"])
st = ramp(wn, [(0.0, (1, 1, 1)), (0.035, (0, 0, 0)), (1.0, (0, 0, 0))]); wn.links.new(vo.outputs["Distance"], st.inputs["Fac"])
mask = ramp(wn, [(0.0, (0, 0, 0)), (0.15, (0, 0, 0)), (0.4, (1, 1, 1)), (1.0, (1, 1, 1))]); wn.links.new(sep.outputs["Z"], mask.inputs["Fac"])
mul = wn.nodes.new("ShaderNodeVectorMath"); mul.operation = "MULTIPLY"
wn.links.new(st.outputs["Color"], mul.inputs[0]); wn.links.new(mask.outputs["Color"], mul.inputs[1])
wn.links.new(mul.outputs["Vector"], bg_st.inputs["Color"]); bg_st.inputs["Strength"].default_value = 3.0
wn.links.new(bg_sky.outputs["Background"], add.inputs[0]); wn.links.new(bg_st.outputs["Background"], add.inputs[1]); wn.links.new(add.outputs["Shader"], wout.inputs["Surface"])

sun.data.energy = 2.6; sun.data.color = (1.0, 0.55, 0.32); sun.data.angle = math.radians(2.0)
sun.rotation_mode = "QUATERNION"; sun.rotation_quaternion = Vector((0.85, 0.35, -0.2)).to_track_quat("Z", "Y")

ee = scene.eevee
for attr, val in (("use_raytracing", True), ("taa_render_samples", 40), ("use_shadows", True), ("shadow_ray_count", 2), ("use_fast_gi", True), ("fast_gi_distance", 6.0)):
    try: setattr(ee, attr, val)
    except Exception: pass
try:
    ee.ray_tracing_options.screen_trace_quality = 0.5
except Exception: pass
for look in ("AgX - Medium High Contrast", "AgX - Punchy", "Medium High Contrast"):
    try: scene.view_settings.look = look; break
    except Exception: continue

def setup_bloom():
    try:
        if hasattr(scene, "compositing_node_group"):
            ng = bpy.data.node_groups.new("Bloom", "CompositorNodeTree")
            ng.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
            scene.compositing_node_group = ng; nodes, links = ng.nodes, ng.links
            rl = nodes.new("CompositorNodeRLayers"); out = nodes.new("NodeGroupOutput")
        else:
            scene.use_nodes = True; nodes, links = scene.node_tree.nodes, scene.node_tree.links
            nodes.clear(); rl = nodes.new("CompositorNodeRLayers"); out = nodes.new("CompositorNodeComposite")
        g = nodes.new("CompositorNodeGlare"); ok = False
        if hasattr(g, "glare_type"):
            try: g.glare_type = "BLOOM"; ok = g.glare_type == "BLOOM"
            except Exception: ok = False
        if not ok and g.inputs.get("Type") is not None:
            for val in ("Bloom", "BLOOM"):
                try: g.inputs["Type"].default_value = val; ok = True; break
                except Exception: continue
        for attr, val in (("quality", "HIGH"), ("threshold", 1.2), ("size", 7), ("mix", -0.55)):
            try: setattr(g, attr, val)
            except Exception: pass
        for name, val in (("Threshold", 1.2), ("Strength", 0.55), ("Size", 0.55), ("Saturation", 1.0)):
            si(g, name, val)
        img_in = g.inputs.get("Image") or g.inputs[0]
        if ok:
            links.new(rl.outputs["Image"], img_in); links.new(g.outputs["Image"] if g.outputs.get("Image") else g.outputs[0], out.inputs[0])
            print("BLOOM_OK")
        else:
            nodes.remove(g); links.new(rl.outputs["Image"], out.inputs[0]); print("BLOOM_SKIPPED: no bloom type")
    except Exception as e:
        print("BLOOM_SKIPPED", e)
setup_bloom()

# =====================================================================================================
# beauty cameras
# =====================================================================================================
def look(name, pos, target, lens):
    c = bpy.data.objects.new(name, bpy.data.cameras.new(name)); COL["11_CAMERAS"].objects.link(c)
    c.location = pos; c.rotation_mode = "QUATERNION"; c.rotation_quaternion = (Vector(target) - Vector(pos)).to_track_quat("-Z", "Y")
    c.data.lens = lens; c.data.clip_start = 0.05; c.data.clip_end = 1500
    return c

FIGS = [o for o in bpy.data.objects if o.name.startswith("SCALE_Human")]
HIDE_ALL = list(LABELS) + FIGS
AERIAL_HIDE.extend(FIGS)
EXTRA_RENDERS.clear()
EXTRA_RENDERS += [
    ("hero.png", look("CAM_Hero", (82, -96, 30), (0, 6, 6), 28), 1600, 900, HIDE_ALL),
    ("front.png", look("CAM_Front", (0, -71, 1.7), (0, -36, 8.5), 22), 1600, 900, HIDE_ALL),
    ("lake_terrace.png", look("CAM_Lake", (-12, 62.5, 1.7), (2, 30, 9), 20), 1600, 900, HIDE_ALL),
    ("rotunda.png", look("CAM_Rotunda", (0.6, -12.4, 1.7), (0, 4, 8.5), 15), 1500, 900, HIDE_ALL),
    ("gallery.png", look("CAM_Gallery", (-26.2, -3.6, 1.7), (-45, 1.8, 2.7), 16), 1500, 900, list(LABELS)),
    ("ballroom.png", look("CAM_Ballroom", (-11.5, 26.6, 1.7), (6, 41, 4.5), 16), 1500, 900, HIDE_ALL),
    ("restaurant.png", look("CAM_Restaurant", (-24.4, -37.6, 1.7), (-44, -24, 1.4), 16), 1500, 900, HIDE_ALL),
    ("cinema.png", look("CAM_Cinema", tuple(S + toward * 8.0 + Vector((0, 0, 1.6))), (S.x, S.y, 2.6), 16), 1500, 900, HIDE_ALL),
    ("gift_room.png", look("CAM_Gift", (27.2, -31.5, 1.7), (37, -25.5, 1.0), 16), 1500, 900, HIDE_ALL),
    ("studio.png", look("CAM_Studio", (scx + 6.0, scy - 4.5, 1.7), (scx - 1, scy + 1, 1.3), 16), 1500, 900, HIDE_ALL),
]
print("STAGE3_OK", len(LIGHTS), "lights", placed, "trees in grounds", count, "flower clumps")

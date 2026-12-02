"""
World integration contract, written next to the .blend at the end of every build: <out>/world_manifest.json.
Blender frame: Z up, metres. glTF / three.js frame: Y up, three = (x, z, -y); a Blender yaw rz about +Z is
the same yaw about three's +Y. Every position is given in both frames; collision and nav data in three's frame.
Requested by the Game Engine session (v1.1): versions, per-room collision boxes, nav floor heights,
approach/facing/contact for seats and dance anchors, web GLB naming and mobile budgets.
"""
import json

MANIFEST_VERSION = "1.2"
G = globals()
def _inner(rid):
    r = R[rid]; return r[3][0], r[3][1], r[4][0] / 2 - WALL, r[4][1] / 2 - WALL

def _v(v): return [round(float(c), 3) for c in v]
def _three(v): return [round(float(v[0]), 3), round(float(v[2]), 3), round(float(-v[1]), 3)]

def obb(room, kind, center, size, yaw=0.0, name=""):
    """oriented box in Blender coords -> entry with three-frame AABB (min/max) and the OBB itself"""
    cx_, cy_, cz_ = center; sx_, sy_, sz_ = size; c, s_ = math.cos(yaw), math.sin(yaw)
    corners = []
    for dx in (-sx_ / 2, sx_ / 2):
        for dy in (-sy_ / 2, sy_ / 2):
            for dz in (-sz_ / 2, sz_ / 2):
                corners.append(_three((cx_ + dx * c - dy * s_, cy_ + dx * s_ + dy * c, cz_ + dz)))
    mn = [round(min(p[i] for p in corners), 3) for i in range(3)]; mx = [round(max(p[i] for p in corners), 3) for i in range(3)]
    return {"room": room, "kind": kind, "name": name, "min": mn, "max": mx,
            "obb": {"center": _three(center), "half_extents": [round(sx_ / 2, 3), round(sz_ / 2, 3), round(sy_ / 2, 3)], "yaw": round(yaw, 4)}}

def room_at(x, y):
    for rid, r in R.items():
        (cx_, cy_) = r[3]
        if r[2] == "rect" and abs(x - cx_) <= r[4][0] / 2 and abs(y - cy_) <= r[4][1] / 2: return rid
        if r[2] == "round" and math.hypot(x - cx_, y - cy_) <= r[4] / 2: return rid
    return "00"

collision = {rid: [] for rid in R}
nav = {}
GROUND = -0.35   # lawns; paths -0.30, plaza -0.26; every room floor is 0.0

# ---- walls: rectangular rooms as four wall boxes split at the doors; round rooms as short chord boxes
doors_by_room = {}
for rid, at, d, w, H in DOOR_INFO: doors_by_room.setdefault(rid, []).append((Vector((at.x, at.y)), w))
for rid, r in R.items():
    if r[8]: continue
    (cx_, cy_), h = r[3], r[5]
    if r[2] == "rect":
        hx, hy = r[4][0] / 2, r[4][1] / 2
        sides = [((cx_ - hx, cy_ - hy), (cx_ + hx, cy_ - hy), (0, 1)), ((cx_ - hx, cy_ + hy), (cx_ + hx, cy_ + hy), (0, -1)),
                 ((cx_ - hx, cy_ - hy), (cx_ - hx, cy_ + hy), (1, 0)), ((cx_ + hx, cy_ - hy), (cx_ + hx, cy_ + hy), (-1, 0))]
        for p0, p1, inward in sides:
            p0, p1, inw = Vector(p0), Vector(p1), Vector(inward)
            L_ = (p1 - p0).length; u = (p1 - p0).normalized()
            cuts = sorted(((dp - p0).dot(u) - dw / 2, (dp - p0).dot(u) + dw / 2) for dp, dw in doors_by_room.get(rid, []) if abs((dp - p0).dot(inw)) < 0.8)
            t, segs = 0.0, []
            for a_, b_ in cuts:
                if a_ > t: segs.append((t, a_))
                t = max(t, b_)
            if t < L_: segs.append((t, L_))
            for a_, b_ in segs:
                if b_ - a_ < 0.05: continue
                mid = p0 + u * ((a_ + b_) / 2) + inw * (WALL / 2)
                collision[rid].append(obb(rid, "wall", (mid.x, mid.y, h / 2), (b_ - a_, WALL, h), math.atan2(u.y, u.x)))
    else:
        rad = r[4] / 2; n = 48
        for i in range(n):
            a0, a1 = i / n * math.tau, (i + 1) / n * math.tau; am = (a0 + a1) / 2
            p = Vector((cx_ + (rad - WALL / 2) * math.cos(am), cy_ + (rad - WALL / 2) * math.sin(am)))
            if any((p - dp).length < dw / 2 + 0.3 for dp, dw in doors_by_room.get(rid, [])): continue
            collision[rid].append(obb(rid, "wall", (p.x, p.y, h / 2), (2 * rad * math.sin(math.pi / n) + 0.05, WALL, h), am + math.pi / 2))

# ---- fixed furniture (built as part of room fit-outs)
def solid(rid, name, center_xy, size, z0=0.0, yaw=0.0):
    collision[rid].append(obb(rid, "furniture", (center_xy[0], center_xy[1], z0 + size[2] / 2), size, yaw, name))
if "LIB" in G:   # furniture exists only after stages 3-4
    solid("02", "fountain", (0, 0), (8.6, 8.6, 1.0))
    if "tables" in G:
        for i, (tx, ty) in enumerate(tables): solid("08", f"DINE_Table_{i + 1:02d}", (tx, ty), (1.9, 1.9, 0.78))
        rcx, rcy, rhx, rhy = _inner("08"); solid("08", "bar_counter", (rcx - rhx + 1.4, rcy), (0.95, 8.15, 1.12))
    bx_, by_, bhx_, bhy_ = _inner("07"); st_x = bx_ + bhx_ - 5.0
    solid("07", "piano", (st_x - 3.2 - 0.6 * math.sin(math.radians(-60)), by_ + 3.2 - 0.6 * math.cos(math.radians(-60))), (1.6, 2.3, 1.0), 0, math.radians(-60))
    for rid in ("03", "04"):
        gx_, gy_, _, _ = inner(rid)
        solid(rid, "display_case", (gx_, gy_), (1.74, 1.04, 1.56))
        for dx in (-6.5, 6.5): solid(rid, "plinth", (gx_ + dx, gy_), (0.82, 0.82, 1.9))
    ecx, ecy, ehx, ehy = _inner("01")
    for sx in (-1, 1):
        for sy in (-1, 1): solid("01", "plinth_urn", (ecx + sx * (ehx - 1.2), ecy + sy * 2.2), (0.82, 0.82, 1.6))
    solid("09", "gift_pedestal", R["09"][3], (1.24, 1.24, 2.05))
    for i, a_ in enumerate((math.radians(60), math.radians(130), math.radians(200))):
        sx_, sy_ = R["06"][3]
        solid("06", f"easel_{i + 1}", (sx_ + 5.0 * math.cos(a_), sy_ + 5.0 * math.sin(a_)), (0.9, 0.9, 2.1))
    ox_, oy_ = R["13"][3]; solid("13", "telescope", (ox_, oy_), (1.9, 1.9, 2.4), 0.4); solid("13", "globe", (ox_ - 4.2, oy_ - 2.2), (0.8, 0.8, 1.5))
    # library props placed as instances (sofas, chairs, consoles, plants, ottomans, clocks, day beds...)
    lib_size = {v[0].name: v[1] for v in G.get("LIB", {}).values() if v}
    def room_of(x, y):
        for rid, r in R.items():
            (cx_, cy_) = r[3]
            if r[2] == "rect" and abs(x - cx_) <= r[4][0] / 2 and abs(y - cy_) <= r[4][1] / 2: return rid
            if r[2] == "round" and math.hypot(x - cx_, y - cy_) <= r[4] / 2: return rid
        return None
    for o in bpy.data.objects:
        if o.type == "EMPTY" and o.instance_type == "COLLECTION" and o.instance_collection and o.instance_collection.name in lib_size:
            if o.location.z > 0.2 or "00_BLUEPRINT_REFERENCES" in [c.name for c in o.users_collection]: continue
            rid = room_of(o.location.x, o.location.y)
            if not rid: continue
            sz = lib_size[o.instance_collection.name] * o.scale.x
            if sz.z < 0.3: continue
            solid(rid, o.instance_collection.name[4:], (o.location.x, o.location.y), (sz.x, sz.y, sz.z), 0, o.rotation_euler.z)

# ---- nav floor heights: base floor plus raised walkable areas (steps included)
for rid, r in R.items(): nav[rid] = {"floor": 0.0, "raised": []}
nav["10"]["floor"] = 0.0; nav["11"]["floor"] = GROUND
bx_, by_, bhx_, bhy_ = _inner("07"); st_x = bx_ + bhx_ - 5.0; ox_, oy_ = R["13"][3]
nav["07"]["raised"] = [{"shape": "box", **{k: v for k, v in obb("07", "stage", (st_x + 2.5, by_, 0.3), (5.0, 10.0, 0.6)).items() if k in ("min", "max")}, "height": 0.6}]
for s_ in range(3):
    x_ = st_x - 0.175 - 0.35 * s_
    nav["07"]["raised"].append({"shape": "box", **{k: v for k, v in obb("07", "step", (x_, by_, 0.2), (0.35, 6.0, 0.4)).items() if k in ("min", "max")}, "height": round(0.5 - 0.2 * s_, 2)})   # stage steps: tops at 0.5, 0.3, 0.1
nav["06"]["raised"] = [{"shape": "circle", "center_three": _three((R["06"][3][0], R["06"][3][1], 0)), "radius": 2.0, "height": 0.3}]
nav["13"]["raised"] = [{"shape": "circle", "center_three": _three((ox_, oy_, 0)), "radius": 3.0, "height": 0.4}]
if "S" in G:
    for row, dist in ((1, 5.2), (2, 6.8)):
        p_ = S + toward * dist
        nav["12"]["raised"].append({"shape": "obb", **obb("12", "tier", (p_.x, p_.y, 0.16 * row), (7.6, 1.6, 0.32 * row), scr_a + math.pi / 2)["obb"], "height": round(0.32 * row, 2)})
nav["00_exterior"] = {"floor": GROUND, "raised": [{"shape": "box", **{k: v for k, v in obb("00", "portico", (0, -36.5, -0.15), (18, 6, 0.3)).items() if k in ("min", "max")}, "height": 0.0}]
                      + [{"shape": "box", **{k: v for k, v in obb("00", "front_step", (0, -38 - i, -0.09 - i * 0.18), (14 - i, 1.0, 0.18)).items() if k in ("min", "max")}, "height": round(-0.09 * 0 - i * 0.18 - 0.0, 2)} for i in range(5)],
                      "paths": -0.30, "plaza": -0.26}

# ---- anchors with approach, facing and contact targets
anchors = []
for o in COL["09_INTERACTION_ANCHORS"].objects:
    yaw = o.rotation_euler.z; face = Vector((math.cos(yaw), math.sin(yaw), 0)); pos = Vector(o.location)
    e = {"id": o.name, "version": MANIFEST_VERSION, "kind": o.get("kind", ""), "room": o.get("room", "") or room_at(pos.x, pos.y),
         "position": _v(pos), "position_three": _three(pos), "yaw": round(yaw, 4), "facing_three": _three(face)}
    kind = e["kind"]
    if kind == "seat":
        floor_z = 0.32 * round((pos.z - 0.45) / 0.32) if e["room"] == "12" else 0.0
        e["approach_three"] = _three(pos + face * 0.65 - Vector((0, 0, pos.z - floor_z)))
        e["contact"] = {"hips_three": _three(pos)}
        if o.get("table"):
            t = bpy.data.objects.get(o["table"])
            if t: e["contact"]["hands_three"] = _three(pos + (Vector(t.location) - pos).normalized() * 0.45 + Vector((0, 0, 0.77 - pos.z)))
        if o.get("contact_hands"): e["contact"]["hands_three"] = _three(json.loads(o["contact_hands"]))
    elif kind == "dance":
        e["approach_three"] = _three(pos - face * 0.5); e["contact"] = {"hands_three": _three(pos + face * 0.22 + Vector((0, 0, 1.1)))}
    elif kind == "dine_table":
        e["contact"] = {"surface_height": 0.77}
    for k_ in o.keys():
        if k_ not in ("kind", "room", "contact_hands") and isinstance(o[k_], (str, int, float)): e[k_] = o[k_]
    anchors.append(e)

# ---- corridors: floor, nav and both side walls (they sit between rooms, outside every footprint)
corridors = []
for a_, b_ in LINKS:
    ra, rb = R[a_], R[b_]; pa, pb = Vector(ra[3]), Vector(rb[3]); d = (pb - pa).normalized()
    sa, sb = pa + d * boundary(ra, d), pb - d * boundary(rb, d); L_ = (sb - sa).length
    if L_ < 0.5: continue
    mid = (sa + sb) / 2; yaw = math.atan2(d.y, d.x); perp = Vector((-d.y, d.x))
    walls = [obb(f"{a_}-{b_}", "wall", (mid.x + perp.x * s_ * (CW / 2 + WALL / 2), mid.y + perp.y * s_ * (CW / 2 + WALL / 2), CH / 2), (L_, WALL, CH), yaw) for s_ in (-1, 1)]
    corridors.append({"id": f"CORRIDOR_{a_}_{b_}", "version": MANIFEST_VERSION, "from": a_, "to": b_, "start_three": _three((sa.x, sa.y, 0)), "end_three": _three((sb.x, sb.y, 0)),
                      "width": CW, "height": CH, "nav": {"floor": 0.0, "area": obb(f"{a_}-{b_}", "floor", (mid.x, mid.y, -0.15), (L_ + 0.6, CW, 0.3), yaw)["obb"]},
                      "collision": walls})

# ---- lighting presets (the master's lights per room, reduced to what a web engine can afford)
PRESETS = {"02": ("moonlit_marble", "cool moonlight from the oculus, warm sconces, glowing fountain"), "01": ("warm_welcome", "chandelier over the red carpet"),
           "03": ("museum_warm", "soft skylight strip, picture spotlights at 3000K"), "04": ("museum_warm", "soft skylight strip, picture spotlights at 3000K"),
           "07": ("chandelier_gala", "three crystal chandeliers, stage spot"), "08": ("candlelit_dinner", "dim chandeliers, a candle on every table"),
           "06": ("north_light_atelier", "neutral key light on the dais, small chandelier"), "12": ("dark_screen_glow", "screen spill, aisle LEDs, star ceiling"),
           "09": ("romantic_spot", "narrow warm spot on the rose under glass, candle clusters"), "13": ("starlit", "single warm lamp, star map floor"),
           "10": ("twilight_terrace", "lamp posts, twilight sky"), "11": ("twilight_garden", "lamp posts, twilight sky")}
lighting = {}
for rid, r in R.items():
    lights = []
    for o in bpy.data.objects:
        if o.type != "LIGHT" or o.data.type == "SUN": continue
        p_ = o.matrix_world.translation
        if not (o.name[:2] == rid or (r[2] == "rect" and abs(p_.x - r[3][0]) <= r[4][0] / 2 and abs(p_.y - r[3][1]) <= r[4][1] / 2) or (r[2] == "round" and math.hypot(p_.x - r[3][0], p_.y - r[3][1]) <= r[4] / 2)): continue
        lights.append({"name": o.name, "type": o.data.type.lower(), "position_three": _three(p_), "color": _v(o.data.color), "blender_watts": round(o.data.energy, 1),
                       "three_intensity_candela": round(o.data.energy * 683 / (4 * math.pi) / 100, 2), "cast_shadow": bool(o.data.use_shadow)})
    lights.sort(key=lambda e: -e["blender_watts"])
    name, desc = PRESETS.get(rid, ("neutral", ""))
    lighting[rid] = {"preset": name, "description": desc, "dynamic_lights_web": lights[:4], "baked_or_emissive": len(lights) - min(4, len(lights)),
                     "note": "use the 4 strongest as real-time lights; the rest are emissive meshes or baked"}

ext = []
def ext_box(name, center_xy, size, z0=GROUND, yaw=0.0):
    ext.append(obb("00", "exterior", (center_xy[0], center_xy[1], z0 + size[2] / 2), size, yaw, name))
for sx in (-1, 1): ext_box("approach_hedge", (sx * 3.6, -49.5), (0.9, 20.0, 1.2))
ext_box("plaza_fountain", (0, -50), (6.5, 6.5, 3.3), -0.26)
for a0 in (math.radians(20), math.radians(200)):                       # plaza flower beds (crescents)
    for i in range(6):
        a = a0 + math.radians(140) * (i + 0.5) / 6; p = Vector((7.5 * math.cos(a), -50 + 7.5 * math.sin(a)))
        ext_box("plaza_flower_bed", (p.x, p.y), (2.1, 1.8, 0.45), -0.26, a + math.pi / 2)
gx_, gy_ = R["11"][3]
for i in range(32):                                                    # secret-garden hedge ring, open to the gallery
    a = (i + 0.5) / 32 * math.tau
    if abs(((a + math.pi) % math.tau) - math.pi) < math.radians(16): continue
    p = Vector((gx_ + 10.0 * math.cos(a), gy_ + 10.0 * math.sin(a))); ext_box("garden_hedge", (p.x, p.y), (2.05, 0.8, 1.3), GROUND, a + math.pi / 2)
for i in range(8):
    a = i / 8 * math.tau; ext_box("pavilion_column", (gx_ + 3.2 * math.cos(a), gy_ + 3.2 * math.sin(a)), (0.45, 0.45, 4.0))
ext_box("terrace_balustrade_north", (0, 64.0), (32.4, 0.4, 1.0), 0.0)
for sx in (-1, 1): ext_box("terrace_balustrade_side", (sx * 16.0, 58.0), (0.4, 12.0, 1.0), 0.0)
ext_box("lake", (0, 140.0), (330.0, 150.5, 0.6), -0.6)
for o in bpy.data.objects:                                             # columns, lamps, trees, cypresses outside the rooms
    p = o.matrix_world.translation
    if math.hypot(p.x, p.y) > 110 or room_at(p.x, p.y) != "00" or (o.users_collection and o.users_collection[0].name == "00_BLUEPRINT_REFERENCES"): continue
    lib_ = o.instance_collection.name if (o.type == "EMPTY" and o.instance_collection) else ""
    if o.type == "MESH" and o.name.startswith(("Column", "Rotunda_Column")): ext_box("column", (p.x, p.y), (1.0, 1.0, 9.0), 0.0)
    elif lib_.startswith("LIB_street_lamp"): ext_box("lamp_post", (p.x, p.y), (0.45, 0.45, 4.2))
    elif lib_.startswith(("LIB_jacaranda", "LIB_shrub")): ext_box("tree", (p.x, p.y), (0.8 if "jacaranda" in lib_ else 1.8, 0.8 if "jacaranda" in lib_ else 1.8, 3.0))
    elif o.type == "MESH" and o.name.startswith("Cypress"): ext_box("cypress", (p.x, p.y), (1.4, 1.4, 6.0))
    elif lib_.startswith(("LIB_vintage_day_bed", "LIB_potted_plant")) and room_at(p.x, p.y) == "00": ext_box(lib_[4:], (p.x, p.y), (1.0, 1.0, 1.0), 0.0)

rooms = [{"id": "00", "version": MANIFEST_VERSION, "name": "Exterior grounds", "shape": "rect", "centre": [0.0, 10.0, 0.0], "centre_three": _three((0, 10, 0)),
          "size": [160, 140], "ceiling": 0, "open_air": True, "collection": "01_TERRAIN",
          "nav": nav["00_exterior"], "collision": ext, "lighting": {"preset": "twilight_exterior", "description": "twilight HDRI sky, lamp posts, facade uplights", "dynamic_lights_web": [], "note": "sun/hemisphere + emissive lamps"},
          "web": {"lod0": "art/blender/out/web/room_00_lod0.glb", "lod1": "art/blender/out/web/room_00_lod1.glb", "status": "planned"}}]
for rid, r in R.items():
    rooms.append({"id": rid, "version": MANIFEST_VERSION, "name": r[1], "shape": r[2], "centre": _v((r[3][0], r[3][1], 0)), "centre_three": _three((r[3][0], r[3][1], 0)),
                  "size": ([r[4][0], r[4][1]] if r[2] == "rect" else {"diameter": r[4]}), "ceiling": r[5], "open_air": bool(r[8]), "collection": r[6] or "",
                  "nav": nav.get(rid, {"floor": 0.0, "raised": []}), "collision": collision.get(rid, []), "lighting": lighting.get(rid),
                  "web": {"lod0": f"art/blender/out/web/room_{rid}_lod0.glb", "lod1": f"art/blender/out/web/room_{rid}_lod1.glb", "status": "planned"}})

manifest = {
    "version": MANIFEST_VERSION,
    "units": "metre", "world_scale": 1.0, "up_axis_blender": "Z",
    "to_threejs": "three = (x, z, -y); yaw_three = yaw_blender (about +Y)",
    "ground_level": GROUND, "exterior_nav": nav["00_exterior"],
    "rooms": rooms,
    "doorways": [{"room": rid, "version": MANIFEST_VERSION, "position": _v((at.x, at.y, 0)), "position_three": _three((at.x, at.y, 0)),
                  "outward": _v((d.x, d.y, 0)), "outward_three": _three((d.x, d.y, 0)), "width": round(w, 2), "height": round(H, 2)} for rid, at, d, w, H in DOOR_INFO],
    "links": [{"from": a, "to": b, "corridor_width": CW, "corridor_height": CH} for a, b in LINKS],
    "corridors": corridors,
    "photo_slot_plan": {"memory_slots": 12, "extra_slots": 8, "mapping": "memory i (0-11): i<6 -> PHOTO_SLOT_03_0(i+1), i>=6 -> PHOTO_SLOT_04_0(i-5); extra: PHOTO_SLOT_03_07..10, PHOTO_SLOT_04_07..10",
                        "empty_slot": "keeps its default public-domain painting", "schema_change": "none: Studio/backend keep 12 memories; extras are optional future slots"},
    "conventions": {"photo_slot_numbering": "per room, starting at 01: PHOTO_SLOT_03_01..10, PHOTO_SLOT_04_01..10 (01-05 north wall west->east, 06-10 south wall)",
                    "facing_three": "unit direction vector in three coordinates", "yaw": "radians about +Y (three) == about +Z (Blender)"},
    "anchors": anchors,
    "photo_slots": [], "cameras": [],
    "web_build": {"dir": "art/blender/out/web/", "rooms": "room_<id>_lod<0|1>.glb", "shared": "props_shared.glb",
                  "budget_mobile": {"lod0_max_triangles": 150000, "max_texture": 2048}, "compression": "meshopt + KTX2 (planned)", "status": "planned"},
    "exports": {"master_blend": "art/blender/out/LAMOUR_GRAND_MUSEUM.blend"},
}
for o in bpy.data.objects:
    if o.name.startswith("PHOTO_SLOT_"):
        rm, num = o.name.split("_")[2], int(o.name.split("_")[3])
        core = num <= 6                                  # 12 memory slots: 03_01-06 -> memories 0-5, 04_01-06 -> memories 6-11
        entry = {"id": o.name, "version": MANIFEST_VERSION, "room": rm, "position": _v(o.location), "position_three": _three(o.location),
                 "yaw": round(o.rotation_euler.z, 4), "width": round(o.dimensions.x, 3), "height": round(o.dimensions.z, 3),
                 "aspect": o.get("aspect", None), "face_size": [o.get("face_w"), o.get("face_h")], "facing": "-Y local (into the room)",
                 "material": o.name, "uv": "0..1 over the face, no KHR_texture_transform; replace baseColorTexture to show a photo or video",
                 "role": "memory" if core else "extra",
                 "memory_index": ((num - 1) + (0 if rm == "03" else 6)) if core else None,
                 "when_empty": "show default_art (a public-domain painting baked into the GLB on this node)"}
        art = {k[len("default_art_"):]: o[k] for k in o.keys() if k.startswith("default_art_")}
        if art: entry["default_art"] = art
        manifest["photo_slots"].append(entry)
    elif o.type == "CAMERA" and o.name.startswith("CAM_"):
        manifest["cameras"].append({"id": o.name, "position": _v(o.matrix_world.translation), "position_three": _three(o.matrix_world.translation), "lens_mm": round(o.data.lens, 1)})
manifest["photo_slots"].sort(key=lambda e: e["id"])
os.makedirs(OUT, exist_ok=True)
with open(os.path.join(OUT, "world_manifest.json"), "w", encoding="utf-8") as f:
    json.dump(manifest, f, ensure_ascii=False, indent=1)
print("MANIFEST_OK", MANIFEST_VERSION, len(rooms), "rooms", sum(len(c) for c in collision.values()), "colliders", len(anchors), "anchors", len(manifest["photo_slots"]), "photo slots", flush=True)

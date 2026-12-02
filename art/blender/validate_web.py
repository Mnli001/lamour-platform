"""
Checks the web export against the world manifest, without Blender:  python validate_web.py
  - every room GLB exists (lod0 and lod1), parses, and stays within the mobile budget (triangles, texture size)
  - every PHOTO_SLOT in the manifest is a named node in its gallery GLB
  - every room GLB's geometry lies within its room footprint (three coords, tolerance)
  - every anchor lies inside its room, and walkable anchors are not inside furniture colliders
  - doorways sit on their room's wall line
Writes out/web/validation.json; exit code 1 when anything fails.
"""
import json, math, os, struct, sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out"); WEB = os.path.join(OUT, "web")
man = json.load(open(os.path.join(OUT, "world_manifest.json"), encoding="utf-8"))
rooms = {r["id"]: r for r in man["rooms"]}
budget = man["web_build"]["budget_mobile"]
problems, checks = [], []

def fail(msg): problems.append(msg)

def read_glb(path):
    data = open(path, "rb").read()
    magic, ver, length = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67, "not a GLB"
    clen, ctype = struct.unpack_from("<II", data, 12)
    js = json.loads(data[20:20 + clen])
    binary = b""
    if len(data) > 20 + clen:
        blen, btype = struct.unpack_from("<II", data, 20 + clen); binary = data[28 + clen:28 + clen + blen]
    return js, binary

def image_size(b):
    if b[:8] == b"\x89PNG\r\n\x1a\n": return struct.unpack(">II", b[16:24])
    if b[:2] == b"\xff\xd8":
        i = 2
        while i < len(b) - 9:
            if b[i] != 0xFF: return None
            mk = b[i + 1]; ln = struct.unpack(">H", b[i + 2:i + 4])[0]
            if 0xC0 <= mk <= 0xCF and mk not in (0xC4, 0xC8, 0xCC): return struct.unpack(">HH", b[i + 5:i + 9])[::-1]
            i += 2 + ln
    if b[:4] == b"RIFF" and b[8:12] == b"WEBP":
        if b[12:16] == b"VP8 ": return (struct.unpack("<H", b[26:28])[0] & 0x3FFF, struct.unpack("<H", b[28:30])[0] & 0x3FFF)
        if b[12:16] == b"VP8L": v = struct.unpack("<I", b[21:25])[0]; return ((v & 0x3FFF) + 1, ((v >> 14) & 0x3FFF) + 1)
        if b[12:16] == b"VP8X": return (int.from_bytes(b[24:27], "little") + 1, int.from_bytes(b[27:30], "little") + 1)
    return None

def mat_mul(a, b): return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]
def node_matrix(n):
    if "matrix" in n: m = n["matrix"]; return [[m[c * 4 + r] for c in range(4)] for r in range(4)]
    t = n.get("translation", [0, 0, 0]); x, y, z, w = n.get("rotation", [0, 0, 0, 1]); s = n.get("scale", [1, 1, 1])
    r = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
    return [[r[i][0] * s[0], r[i][1] * s[1], r[i][2] * s[2], t[i]] for i in range(3)] + [[0, 0, 0, 1]]

def glb_stats(path):
    js, binary = read_glb(path)
    tri = 0
    for mesh in js.get("meshes", []):
        for p in mesh["primitives"]:
            if "indices" in p: tri += js["accessors"][p["indices"]]["count"] // 3
            else: tri += js["accessors"][p["attributes"]["POSITION"]]["count"] // 3
    sizes = []
    for img in js.get("images", []):
        if "bufferView" in img:
            bv = js["bufferViews"][img["bufferView"]]; sz = image_size(binary[bv.get("byteOffset", 0):bv.get("byteOffset", 0) + bv["byteLength"]])
            if sz: sizes.append(sz)
    lo, hi = [1e9] * 3, [-1e9] * 3
    def walk(i, M):
        n = js["nodes"][i]; Mi = mat_mul(M, node_matrix(n))
        if "mesh" in n:
            for p in js["meshes"][n["mesh"]]["primitives"]:
                a = js["accessors"][p["attributes"]["POSITION"]]
                if "min" in a:
                    for cx in (a["min"][0], a["max"][0]):
                        for cy in (a["min"][1], a["max"][1]):
                            for cz in (a["min"][2], a["max"][2]):
                                w = [sum(Mi[r][c] * v for c, v in enumerate((cx, cy, cz, 1))) for r in range(3)]
                                for k in range(3): lo[k] = min(lo[k], w[k]); hi[k] = max(hi[k], w[k])
        for c in n.get("children", []): walk(c, Mi)
    I = [[1 if r == c else 0 for c in range(4)] for r in range(4)]
    for s in js.get("scenes", [{}])[js.get("scene", 0)].get("nodes", []): walk(s, I)
    names = {n.get("name", "") for n in js.get("nodes", [])}
    return {"triangles": tri, "textures": sizes, "bounds_min": [round(v, 2) for v in lo], "bounds_max": [round(v, 2) for v in hi], "names": names,
            "materials": len(js.get("materials", [])), "meshes": len(js.get("meshes", []))}

def footprint_three(r, margin):
    cx, cz = r["centre_three"][0], r["centre_three"][2]
    hx, hz = ((r["size"][0] / 2, r["size"][1] / 2) if r["shape"] == "rect" else (r["size"]["diameter"] / 2,) * 2)
    return cx - hx - margin, cx + hx + margin, cz - hz - margin, cz + hz + margin

report = {"version": man["version"], "rooms": {}}
for rid, r in rooms.items():
    entry = {}
    for lod in (0, 1):
        f = os.path.join(WEB, f"room_{rid}_lod{lod}.glb")
        if not os.path.exists(f):
            if not r["open_air"]: fail(f"room {rid}: missing {os.path.basename(f)}")
            continue
        st = glb_stats(f); entry[f"lod{lod}"] = {k: v for k, v in st.items() if k != "names"} | {"bytes": os.path.getsize(f)}
        if lod == 0:
            checks.append(f"room {rid} lod0 parses: {st['triangles']} triangles, {st['meshes']} meshes, {st['materials']} materials")
            if st["triangles"] > budget["lod0_max_triangles"]: fail(f"room {rid}: lod0 {st['triangles']} triangles > {budget['lod0_max_triangles']}")
            big = [s for s in st["textures"] if max(s) > budget["max_texture"]]
            if big: fail(f"room {rid}: textures over {budget['max_texture']}: {big}")
            x0, x1, z0, z1 = footprint_three(r, 2.5)
            b0, b1 = st["bounds_min"], st["bounds_max"]
            if b0[0] < x0 or b1[0] > x1 or b0[2] < z0 or b1[2] > z1:
                fail(f"room {rid}: GLB bounds x[{b0[0]},{b1[0]}] z[{b0[2]},{b1[2]}] outside footprint x[{x0:.1f},{x1:.1f}] z[{z0:.1f},{z1:.1f}]")
            slots = [s["id"] for s in man["photo_slots"] if s["room"] == rid]
            missing = [s for s in slots if s not in st["names"]]
            if missing: fail(f"room {rid}: photo slots not in GLB: {missing}")
            elif slots: checks.append(f"room {rid}: all {len(slots)} photo slots present as named nodes")
    report["rooms"][rid] = entry

def inside_obb(p, c):
    o = c["obb"]; dx, dy, dz = p[0] - o["center"][0], p[1] - o["center"][1], p[2] - o["center"][2]
    cs, sn = math.cos(-o["yaw"]), math.sin(-o["yaw"])
    lx, lz = dx * cs - dz * sn, dx * sn + dz * cs
    h = o["half_extents"]; return abs(lx) < h[0] - 0.05 and abs(dy) < h[1] and abs(lz) < h[2] - 0.05

WALKABLE = {"spawn", "dance", "doorway", "stairs", "portrait_painter"}
for a in man["anchors"]:
    rid = a["room"]
    if rid in rooms:
        x0, x1, z0, z1 = footprint_three(rooms[rid], 0.8)
        p = a["position_three"]
        if not (x0 <= p[0] <= x1 and z0 <= p[2] <= z1): fail(f"anchor {a['id']} at {p} outside room {rid}")
        if a["kind"] in WALKABLE:
            hit = [c.get("name") or c["kind"] for c in rooms[rid]["collision"] if c["kind"] == "furniture" and inside_obb(p, c)]
            if hit: fail(f"anchor {a['id']} stands inside furniture {hit}")
checks.append(f"{len(man['anchors'])} anchors checked against room footprints and furniture")
for d in man["doorways"]:
    r = rooms[d["room"]]; cx, cz = r["centre_three"][0], r["centre_three"][2]; p = d["position_three"]
    if r["shape"] == "round":
        off = abs(math.hypot(p[0] - cx, p[2] - cz) - r["size"]["diameter"] / 2)
    else:
        hx, hz = r["size"][0] / 2, r["size"][1] / 2; off = min(abs(abs(p[0] - cx) - hx), abs(abs(p[2] - cz) - hz))
    if off > 0.3: fail(f"doorway of room {d['room']} at {p} is {off:.2f} m off the wall line")
checks.append(f"{len(man['doorways'])} doorways on their wall lines")
report["checks"] = checks; report["problems"] = problems; report["ok"] = not problems
json.dump(report, open(os.path.join(WEB, "validation.json"), "w"), indent=1, default=list)
print("\n".join(checks)); print(f"PROBLEMS: {len(problems)}"); print("\n".join(problems[:40]))
sys.exit(1 if problems else 0)

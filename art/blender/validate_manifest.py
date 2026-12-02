"""
Structural check of the world manifest, without Blender or GLBs:  python validate_manifest.py [manifest.json]
  - unique ids; every number finite; every room reference exists ("00" = exterior)
  - anchors (seats included) lie inside the room they name (round: radius, rect: half extents; corridors count)
  - every link has a corridor with nav coverage; exterior room 00 has nav
  - photo slots numbered PHOTO_SLOT_<room>_<01..>, and the 12 memory slots of MEMORY_SLOT_MAP all exist
Exit code 1 on any problem; prints one line per problem.
"""
import json, math, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "out", "world_manifest.json")
man = json.load(open(path, encoding="utf-8"))
rooms = {r["id"]: r for r in man["rooms"]}
problems = []

def walk(v, where):
    if isinstance(v, float) and not math.isfinite(v): problems.append(f"non-finite number at {where}")
    elif isinstance(v, dict):
        for k, x in v.items(): walk(x, f"{where}.{k}")
    elif isinstance(v, list):
        for i, x in enumerate(v): walk(x, f"{where}[{i}]")
walk(man, "manifest")

ids = [x["id"] for key in ("anchors", "photo_slots", "corridors", "cameras") for x in man.get(key, []) if "id" in x]
dups = {i for i in ids if ids.count(i) > 1}
if dups: problems.append(f"duplicate ids: {sorted(dups)[:10]}")

def inside_room(rid, p, tol=0.6):
    r = rooms[rid]; cx, cz = r["centre_three"][0], r["centre_three"][2]
    if r["shape"] == "round": return math.hypot(p[0] - cx, p[2] - cz) <= r["size"]["diameter"] / 2 + tol
    w, d = r["size"]              # [x, y] in Blender = [x, z] in three
    return abs(p[0] - cx) <= w / 2 + tol and abs(p[2] - cz) <= d / 2 + tol

def in_corridor(p):
    for c in man.get("corridors", []):
        a, b = c["start_three"], c["end_three"]; hw = c["width"] / 2 + 0.3
        ax, az, bx, bz = a[0], a[2], b[0], b[2]; L = math.hypot(bx - ax, bz - az) or 1
        t = max(0, min(1, ((p[0] - ax) * (bx - ax) + (p[2] - az) * (bz - az)) / L ** 2))
        if math.hypot(p[0] - (ax + t * (bx - ax)), p[2] - (az + t * (bz - az))) <= hw: return True
    return False

for a in man["anchors"]:
    rid, p = a.get("room"), a.get("position_three")
    if rid not in rooms and rid != "00": problems.append(f"anchor {a['id']}: unknown room {rid}"); continue
    if p is None: problems.append(f"anchor {a['id']}: no position_three"); continue
    if rid != "00" and not inside_room(rid, p) and not in_corridor(p):
        problems.append(f"anchor {a['id']} ({a.get('kind')}): outside room {rid} at {[round(v, 2) for v in p]}")

pairs = {(c["from"], c["to"]) for c in man.get("corridors", [])} | {(c["to"], c["from"]) for c in man.get("corridors", [])}
for l in man.get("links", []):
    if (l["from"], l["to"]) not in pairs: problems.append(f"link {l['from']}-{l['to']}: no corridor")
for c in man.get("corridors", []):
    if not c.get("nav"): problems.append(f"corridor {c['id']}: no nav")
if not man.get("exterior_nav"): problems.append("exterior room 00: no nav")

slot = re.compile(r"^PHOTO_SLOT_(\d{2})_(\d{2})$")
names = {s["id"] for s in man["photo_slots"]}
for s in man["photo_slots"]:
    m = slot.match(s["id"])
    if not m or m.group(1) != s["room"]: problems.append(f"photo slot {s['id']}: bad id or room {s['room']}")
memory = [f"PHOTO_SLOT_{'03' if i < 6 else '04'}_{i % 6 + 1:02d}" for i in range(12)]   # MEMORY_SLOT_MAP
missing = [m for m in memory if m not in names]
if missing: problems.append(f"memory slots missing: {missing}")

for p in problems: print("PROBLEM", p)
print(f"MANIFEST v{man['version']}: {len(rooms)} rooms, {len(man['anchors'])} anchors, {len(man['photo_slots'])} photo slots,"
      f" {len(man.get('corridors', []))} corridors -> {'OK' if not problems else f'{len(problems)} problems'}")
sys.exit(1 if problems else 0)

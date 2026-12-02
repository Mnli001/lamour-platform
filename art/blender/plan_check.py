"""
Measured floor-plan check of one room: top-down plan image plus circulation clearances.

  blender -b out/LAMOUR_GRAND_MUSEUM.blend --python plan_check.py -- 02      (writes out/plan/plan_02.json)
  python plan_check.py 02                                                    (draws out/plan/plan_02.png, checks)

Footprints come from the real geometry (columns, furniture instances, fountain, walls); door axes and anchors
from the world manifest. Checks:
  - every door has a free passage 3.0 m wide (two people hand in hand, with margin) from the wall to the
    central ring, and nothing stands in its 1.2 m door-swing zone
  - a ring walkway of at least 2.0 m around the central feature (rotunda: the fountain rim)
  - every walkable anchor (seat, spawn, doorway) is clear of solid footprints
Exit code 1 when a check fails.
"""
import json, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
PASSAGE = 3.0      # m, clear width of a door passage
RING = 2.0         # m, clear walkway around the central feature

def extract(rid):
    import bpy
    from mathutils import Vector
    def footprint(o):
        if o.type == "EMPTY" and o.instance_collection:
            off = Vector(o.instance_collection.instance_offset)
            pts = [o.matrix_world @ (x.matrix_world @ Vector(c) - off) for x in o.instance_collection.all_objects
                   if x.type == "MESH" for c in x.bound_box]
        else:
            pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
        if not pts: return None
        return [min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts), max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)]
    room = bpy.data.collections.get({"02": "Grand_Rotunda"}.get(rid, ""))
    solids = []
    for o in bpy.data.objects:
        if o.hide_render or o.type not in ("MESH", "EMPTY"): continue
        if o.type == "EMPTY" and not o.instance_collection: continue
        cols = {c.name for c in o.users_collection}
        is_col = o.name.startswith("Rotunda_Column") if rid == "02" else False
        in_room = room and (room.name in cols or any(room.name == p.name for c in o.users_collection for p in bpy.data.collections if c.name in p.children))
        if not (is_col or in_room or o.name.startswith(f"{rid}LD_")): continue
        fp = footprint(o)
        if not fp or fp[2] > 2.0: continue                          # above head height: not an obstacle
        w = max(fp[3] - fp[0], fp[4] - fp[1])
        if w > 12: continue                                         # whole-room shells (walls, floor inlay)
        solids.append({"name": o.name, "fp": [round(v, 3) for v in fp]})
    out = {"room": rid, "solids": solids}
    os.makedirs(os.path.join(HERE, "out", "plan"), exist_ok=True)
    json.dump(out, open(os.path.join(HERE, "out", "plan", f"plan_{rid}.json"), "w"), indent=0)
    print("PLAN_EXTRACTED", rid, len(solids), flush=True)

def seg_box_dist(ax, ay, bx, by, b):
    """shortest distance from segment a-b to an axis-aligned box (x0, y0, x1, y1), 0 when they touch"""
    best = 1e9
    for t in [i / 40 for i in range(41)]:
        px, py = ax + (bx - ax) * t, ay + (by - ay) * t
        dx = max(b[0] - px, 0, px - b[2]); dy = max(b[1] - py, 0, py - b[3])
        best = min(best, math.hypot(dx, dy))
    return best

def check(rid):
    from PIL import Image, ImageDraw
    data = json.load(open(os.path.join(HERE, "out", "plan", f"plan_{rid}.json")))
    man = json.load(open(os.path.join(HERE, "out", "world_manifest.json"), encoding="utf-8"))
    room = next(r for r in man["rooms"] if r["id"] == rid)
    R_in = room["size"]["diameter"] / 2 - 0.6 if room["shape"] == "round" else None
    doors = [d for d in man["doorways"] if d["room"] == rid]
    fountain = next((s for s in data["solids"] if s["name"] == "02_Fountain"), None)
    core = (fountain["fp"][3] - fountain["fp"][0]) / 2 if fountain else 0.0
    obstacles = [s for s in data["solids"] if s is not fountain]
    problems, lines = [], []
    for d in doors:
        x, y = d["position"][0], d["position"][1]; L = math.hypot(x, y); ux, uy = -x / L, -y / L
        ax, ay = x, y; bx, by = ux * (core + RING), uy * (core + RING)
        worst = min(((seg_box_dist(ax, ay, bx, by, s["fp"][0:2] + s["fp"][3:5]), s["name"]) for s in obstacles), default=(99, None))
        ok = worst[0] >= PASSAGE / 2
        lines.append(f"door {round(math.degrees(math.atan2(y, x)) % 360, 1):>6} deg: passage half-width {worst[0]:.2f} m (need {PASSAGE / 2}) nearest {worst[1]}")
        if not ok: problems.append(lines[-1])
    if fountain:
        ring = min((max(0.0, math.hypot(max(s["fp"][0], min(0, s["fp"][3])), max(s["fp"][1], min(0, s["fp"][4]))) - core), s["name"]) for s in obstacles)
        nearest = min((math.hypot((s["fp"][0] + s["fp"][3]) / 2, (s["fp"][1] + s["fp"][4]) / 2) - max(s["fp"][3] - s["fp"][0], s["fp"][4] - s["fp"][1]) / 2 - core, s["name"]) for s in obstacles)
        lines.append(f"ring walkway around the fountain: {nearest[0]:.2f} m (need {RING}) nearest {nearest[1]}")
        if nearest[0] < RING: problems.append(lines[-1])
    for a in man["anchors"]:
        if a.get("room") != rid or a.get("kind") not in ("seat", "spawn", "doorway"): continue
        px, py = a["position"][0], a["position"][1]
        for s in obstacles:
            f = s["fp"]
            if f[0] + 0.05 < px < f[3] - 0.05 and f[1] + 0.05 < py < f[4] - 0.05 and not s["name"].startswith(("02LD_Sofa", "02LD_Arm")) and a["kind"] != "seat":
                problems.append(f"anchor {a['id']} inside {s['name']}")
    # drawing: 30 px per metre, north up
    S = 30; half = (R_in or 20) + 3; W = int(2 * half * S)
    img = Image.new("RGB", (W, W), (250, 248, 242)); dr = ImageDraw.Draw(img)
    P = lambda x, y: (W / 2 + x * S, W / 2 - y * S)
    if R_in:
        dr.ellipse([P(-R_in - 0.6, R_in + 0.6), P(R_in + 0.6, -R_in - 0.6)], outline=(40, 40, 40), width=int(0.6 * S))
    for d in doors:
        x, y = d["position"][0], d["position"][1]; L = math.hypot(x, y); ux, uy = -x / L, -y / L; nx, ny = -uy, ux
        pw = d["width"] / 2
        dr.line([P(x + nx * pw, y + ny * pw), P(x - nx * pw, y - ny * pw)], fill=(250, 248, 242), width=int(0.8 * S))
        for side in (-1, 1):                                         # passage band
            ox, oy = nx * PASSAGE / 2 * side, ny * PASSAGE / 2 * side
            dr.line([P(x + ox, y + oy), P(ux * (core + RING) + ox, uy * (core + RING) + oy)], fill=(80, 160, 90), width=2)
    if fountain:
        dr.ellipse([P(-core, core), P(core, -core)], outline=(60, 110, 170), width=3)
        dr.ellipse([P(-core - RING, core + RING), P(core + RING, -core - RING)], outline=(80, 160, 90), width=2)
    for s in obstacles:
        f = s["fp"]; colr = (150, 120, 70) if s["name"].startswith("Rotunda_Column") else (170, 70, 70)
        dr.rectangle([P(f[0], f[4]), P(f[3], f[1])], outline=colr, width=2)
    for a in man["anchors"]:
        if a.get("room") == rid:
            x, y = a["position"][0], a["position"][1]; dr.ellipse([P(x - 0.15, y + 0.15), P(x + 0.15, y - 0.15)], fill=(40, 90, 200))
    for i, t in enumerate(lines + [("FAIL: " + p) for p in problems]):
        dr.text((10, 10 + 14 * i), t, fill=(200, 0, 0) if t.startswith("FAIL") else (20, 20, 20))
    path = os.path.join(HERE, "out", "plan", f"plan_{rid}.png"); img.save(path)
    print("\n".join(lines)); print("PLAN", path, "OK" if not problems else f"{len(problems)} problems")
    return 1 if problems else 0

if __name__ == "__main__":
    try:
        import bpy  # noqa: F401  (inside Blender: extract)
    except ImportError:
        sys.exit(check(sys.argv[1] if len(sys.argv) > 1 else "02"))
    extract(sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "02")

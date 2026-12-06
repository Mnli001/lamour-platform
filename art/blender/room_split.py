"""
Which room draws a piece of the palace on the web. Shared by export_web.py and gpu/job_bake_lightmaps.py so every piece
lands in exactly one room group (the engine shows a room group only from inside it or its door neighbours).
  python room_split.py <pack>/out/world_manifest.json     self-check
"""
import math, re

CORR = re.compile(r"^(?:Corridor_|S5_C?)(\d\d)_(\d\d)(?:\.\d+)?_(Floor|Wall|Band|Trim|Panels)(?:\.\d+)?$")   # corridor shell; its _Roof stays exterior
SPLIT = ("Door_Surrounds", "Window_Surrounds_Glazing")   # one joined 110 x 80 m object each: cut per room, face by face

def _inside(r, x, y, margin):
    cx, cy = r["centre"][0], r["centre"][1]
    if r["shape"] == "round": return math.hypot(x - cx, y - cy) <= r["size"]["diameter"] / 2 + margin
    return abs(x - cx) <= r["size"][0] / 2 + margin and abs(y - cy) <= r["size"][1] / 2 + margin

def _baked(man): return [r for r in man["rooms"] if not r.get("open_air") and r["id"] != "00"]

def corridor_owner(man, a, b):
    ids = {r["id"] for r in _baked(man)}
    return b if b in ids else a if a in ids else "00"   # far end owns it; the rotunda neighbours every such room, so it stays in view

def owner_of_point(man, x, y, z):
    for r in _baked(man):
        if _inside(r, x, y, 1.5) and z < r.get("ceiling", 6.0) + 0.5: return r["id"]   # 1.5: trim stands proud of the wall; rooms are >= 8 m apart
    for c in man.get("corridors", []):
        ax, ay, bx, by = c["start_three"][0], -c["start_three"][2], c["end_three"][0], -c["end_three"][2]
        dx, dy = bx - ax, by - ay; t = ((x - ax) * dx + (y - ay) * dy) / ((dx * dx + dy * dy) or 1)
        if -0.05 <= t <= 1.05 and math.hypot(x - ax - t * dx, y - ay - t * dy) <= c["width"] / 2 + 0.8:
            return corridor_owner(man, c["from"], c["to"])
    return "00"

def split_by_owner(o, man, only=None):
    """{owner id: new world-space object with the faces of o's evaluated mesh that owner_of_point gives that owner}"""
    import bpy, bmesh
    dg = bpy.context.evaluated_depsgraph_get()
    src = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); src.transform(o.matrix_world)
    own = [owner_of_point(man, *p.center) for p in src.polygons]
    out = {}
    for k in sorted(set(own)):
        if only and k != only: continue
        m = src.copy(); b = bmesh.new(); b.from_mesh(m); b.faces.ensure_lookup_table()
        bmesh.ops.delete(b, geom=[f for f, w in zip(b.faces, own) if w != k], context="FACES"); b.to_mesh(m); b.free()
        t = bpy.data.objects.new(f"{o.name}_{k}", m); bpy.context.scene.collection.objects.link(t); out[k] = t
    bpy.data.meshes.remove(src)
    return out

if __name__ == "__main__":
    import json, sys
    man = json.load(open(sys.argv[1], encoding="utf-8"))
    assert owner_of_point(man, 0, 45.2, 3) == "07"      # ballroom -> lake arch
    assert owner_of_point(man, 0, 48.5, 3) == "07"      # corridor 07_10
    assert owner_of_point(man, 0, -20, 5.9) == "01"     # corridor 02_01 gold vault
    assert owner_of_point(man, 0, -16.3, 3) == "02"     # its rotunda end
    assert owner_of_point(man, -54, 0, 3) == "03"       # corridor to the secret garden
    assert owner_of_point(man, 0, -70, 1) == "00"
    assert CORR.match("S5_C02_01.001_Trim").groups()[:2] == ("02", "01") and not CORR.match("Corridor_02_01_Roof") and not CORR.match("S5_02_Trim")
    print("room_split ok")

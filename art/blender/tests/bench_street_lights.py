"""
Benchmark: old street-light method (one bmesh operator call per light: every call walks the whole mesh)
against the new one (vertices and faces written directly). Run:
  blender -b --factory-startup --python tests/bench_street_lights.py
Prints seconds per size; the new method must grow linearly (time ratio ~= size ratio), the old one faster.
"""
import bmesh, time

def old(n):
    bm = bmesh.new()
    for i in range(n):
        v = bmesh.ops.create_uvsphere(bm, u_segments=6, v_segments=4, radius=0.6)["verts"]
        bmesh.ops.translate(bm, vec=(i * 2.0, 0, 4), verts=v)
        for f in {f for x in v for f in x.link_faces}: f.material_index = 0
    bm.free()

CUBE = [(-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]
QUADS = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
def new(n):
    bm = bmesh.new()
    for i in range(n):
        vs = [bm.verts.new((i * 2.0 + 0.5 * a, 0.5 * b, 4 + 0.5 * c)) for a, b, c in CUBE]
        for f in QUADS: bm.faces.new([vs[j] for j in f])
    bm.free()

rows = []
for n in (100, 200, 400):                      # old method: small sizes only (it is quadratic)
    t = time.time(); old(n); print(f"BENCH old n={n:5d}  {time.time() - t:7.3f}s", flush=True)
for n in (500, 1000, 2000, 4000):
    t = time.time(); new(n); tn = time.time() - t
    rows.append((n, tn)); print(f"BENCH new n={n:5d}  {tn:6.3f}s", flush=True)
r = rows[-1][1] / rows[0][1]
print(f"BENCH new 8x size -> {r:.1f}x time ({'linear' if r < 12 else 'NOT linear'})")
print("BENCH_OK" if r < 12 else "BENCH_FAIL")

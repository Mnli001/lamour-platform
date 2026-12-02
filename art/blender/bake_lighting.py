"""
Bake EEVEE irradiance volumes into the saved master, as its own stage, so a lighting change never needs a
full rebuild.

  blender -b out/LAMOUR_GRAND_MUSEUM.blend --python bake_lighting.py -- [02 07 ...]   (default: every volume)
  sh bake_all.sh                                                                     (one process per volume)

Why one process per volume: on the 1 GB integrated GPU one failed bake ("Shadow buffer full") left the GPU
state broken and every later bake in the same process asked for nonsense memory (915711 MB).
During the bake only key lights cast shadows (the shadow pool overflowed otherwise); every light's own
setting is restored before saving, so the master keeps the full design.
Defaults (surfel density 20/m, capture distance 20 m) asked for 223 GB in this 3,600-object scene.
"""
import bpy, sys, time

SURFEL_DENSITY = 4        # surfels per metre; memory grows with its square
CAPTURE_DISTANCE = 2.0    # metres outside the volume whose geometry is captured (walls, doorways)
BAKE_SAMPLES = 512
KEY = ("Sun", "02_Oculus_Light", "09_Gift_Spot", "07_Stage_Light", "06_Key_Light")

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if "--density" in argv: SURFEL_DENSITY = float(argv[argv.index("--density") + 1])   # an 8 GB RTX takes 10-12
if "--samples" in argv: BAKE_SAMPLES = int(argv[argv.index("--samples") + 1])
argv = [a for i, a in enumerate(argv) if not a.startswith("--") and not (i and argv[i - 1] in ("--density", "--samples"))]
bpy.context.preferences.filepaths.save_version = 0
vols = sorted((o for o in bpy.data.objects if o.type == "LIGHT_PROBE" and o.data.type == "VOLUME"), key=lambda o: o.name)
if argv: vols = [o for o in vols if o.name.split("_")[0] in argv]
print("BAKE_VOLUMES", [o.name for o in vols], flush=True)
if not vols:
    raise SystemExit("no matching irradiance volumes (run the stage-4 LIGHTING section first)")

shadows = {o.name: o.data.use_shadow for o in bpy.data.objects if o.type == "LIGHT"}
for o in bpy.data.objects:
    if o.type == "LIGHT": o.data.use_shadow = shadows[o.name] and o.name.startswith(KEY)
vl = bpy.context.view_layer
failed, t0 = [], time.time()
for o in vols:
    o.data.surfel_density, o.data.capture_distance, o.data.bake_samples = SURFEL_DENSITY, CAPTURE_DISTANCE, BAKE_SAMPLES
    for x in vl.objects: x.select_set(False)
    o.select_set(True); vl.objects.active = o
    t = time.time()
    try:
        bpy.ops.object.lightprobe_cache_bake(subset="ACTIVE")
        print("BAKE_VOLUME_OK", o.name, round(time.time() - t, 1), "s", flush=True)
    except RuntimeError as e:
        failed.append(o.name); print("BAKE_VOLUME_FAILED", o.name, str(e).strip(), flush=True)
for o in bpy.data.objects:
    if o.type == "LIGHT": o.data.use_shadow = shadows[o.name]
print("BAKE_DONE", round(time.time() - t0, 1), "s", "failed:", failed, flush=True)
if len(failed) < len(vols):
    bpy.ops.wm.save_mainfile(); print("BAKE_SAVED", bpy.data.filepath, flush=True)
sys.exit(1 if failed else 0)

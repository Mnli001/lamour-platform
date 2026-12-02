"""
Final Cycles renders of the palace cameras.
  blender -b blender/out/LAMOUR_GRAND_MUSEUM.blend --python gpu/job_render_final.py -- [CAM_x ...] [--res 1920] [--samples 384] [--force]
Output: output/renders/<camera>.png. A camera that already has its file is skipped (resume after a crash).
"""
import bpy, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gpu_common import ARGS, out_dir, done, mark, log, setup_gpu

CAMS = [a for a in ARGS if a.startswith("CAM_")] or ["CAM_X_Front", "CAM_X_Hero", "CAM_R1", "CAM_R_S1", "CAM_R_S2", "CAM_C1", "CAM_C2", "CAM_C3",
        "CAM_D1", "CAM_D4", "CAM_D5", "CAM_O2", "CAM_O3", "CAM_S1", "CAM_S3", "CAM_F1", "CAM_F4", "CAM_E1", "CAM_G1", "CAM_B1"]
res = int(ARGS[ARGS.index("--res") + 1]) if "--res" in ARGS else 1920
samples = int(ARGS[ARGS.index("--samples") + 1]) if "--samples" in ARGS else 384
sc = bpy.context.scene; setup_gpu(sc, samples)
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = res, res * 9 // 16, 100
sc.render.image_settings.file_format = "PNG"; sc.render.film_transparent = False
for o in bpy.data.objects:                                   # helpers never appear in beauty frames
    if o.name.startswith(("Label_", "SCALE_Human")): o.hide_render = True
d = out_dir("renders"); ok = bad = 0
for cam in CAMS:
    if cam not in bpy.data.objects: log("no camera", cam); continue
    if done("renders", cam): log("skip (already rendered)", cam); continue
    try:
        sc.camera = bpy.data.objects[cam]; sc.render.filepath = os.path.join(d, cam + ".png")
        bpy.ops.render.render(write_still=True); mark("renders", cam, {"res": res, "samples": samples}); ok += 1; log("rendered", cam)
    except Exception as e: bad += 1; log("FAILED", cam, e)
log("RENDER_FINAL done", ok, "failed", bad)
sys.exit(1 if bad else 0)

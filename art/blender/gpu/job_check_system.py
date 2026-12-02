"""
blender -b --factory-startup --python gpu/job_check_system.py
Prints the Blender version, every Cycles device Blender can see, and a 64-sample GPU test render time.
Writes output/system_check.json. Run first on a new machine; every other job assumes this passes.
"""
import bpy, json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gpu_common import OUT, log, setup_gpu

info = {"blender": bpy.app.version_string, "devices": {}}
prefs = bpy.context.preferences.addons["cycles"].preferences
for kind in ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL"):
    try:
        prefs.compute_device_type = kind; prefs.refresh_devices()
        info["devices"][kind] = [d.name for d in prefs.devices if d.type == kind]
    except Exception: info["devices"][kind] = []
sc = bpy.context.scene; info["used"] = setup_gpu(sc, 64)
bpy.ops.mesh.primitive_monkey_add(); bpy.ops.object.light_add(type="SUN")
cam = bpy.data.objects.new("C", bpy.data.cameras.new("C")); sc.collection.objects.link(cam); sc.camera = cam; cam.location = (0, -4, 0.5); cam.rotation_euler = (1.5, 0, 0)
sc.render.resolution_x = sc.render.resolution_y = 512; sc.render.filepath = os.path.join(OUT, "system_check.png")
t = time.time(); bpy.ops.render.render(write_still=True); info["test_render_seconds"] = round(time.time() - t, 2)
info["ok"] = info["used"] in ("OPTIX", "CUDA") and bpy.app.version >= (5, 3, 0)
os.makedirs(OUT, exist_ok=True); json.dump(info, open(os.path.join(OUT, "system_check.json"), "w"), indent=1)
log("SYSTEM", json.dumps(info))
sys.exit(0 if info["ok"] else 1)

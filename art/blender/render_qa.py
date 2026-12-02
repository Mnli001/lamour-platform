"""
QA render of the saved master, one or more cameras per process, without rebuilding anything.
The low-spec profile is applied in memory only; the .blend on disk keeps the full design.

  blender -b out/LAMOUR_GRAND_MUSEUM.blend --gpu-backend opengl --python render_qa.py -- CAM_R1 CAM_G1 [--cycles] [--res 960]
      [--samples 8] [--crop x0 y0 x1 y1]   (quick light check: --res 480 --samples 8; crop in 0..1 of the frame)

Each output is checked: a frame that is empty (transparent), flat black or flat white counts as failed,
and is retried once with Cycles on the CPU. Results go to out/qa/<camera>.png and out/qa/report.json.
"""
import bpy, json, os, sys, time

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
force_cycles = "--cycles" in argv or "--gpu" in argv
res = int(argv[argv.index("--res") + 1]) if "--res" in argv else 960
samples = int(argv[argv.index("--samples") + 1]) if "--samples" in argv else 24      # 8 is enough to judge light
isolate = float(argv[argv.index("--isolate") + 1]) if "--isolate" in argv else None   # hide objects > N m from camera
crop = [float(v) for v in argv[argv.index("--crop") + 1:argv.index("--crop") + 5]] if "--crop" in argv else None  # x0 y0 x1 y1, 0..1
cams = [a for a in argv if a.startswith("CAM_")]
OUT = os.path.join(os.path.dirname(bpy.data.filepath), "qa"); os.makedirs(OUT, exist_ok=True)
scene = bpy.context.scene

def low_spec():
    """preview budget for an integrated GPU: key shadows only, no volumes, cheaper ray tracing"""
    key = ("Sun", "02_Oculus_Light", "09_Gift_Spot", "07_Stage_Light", "06_Key_Light")
    for o in bpy.data.objects:
        if o.type == "LIGHT" and "--gpu" not in argv: o.data.use_shadow = o.name.startswith(key)
        if o.get("preview_optional"): o.hide_render = True
    ee = scene.eevee
    for attr, val in (("taa_render_samples", samples), ("shadow_pool_size", "512"), ("shadow_resolution_scale", 0.5), ("use_volumetric_shadows", False)):
        try: setattr(ee, attr, val)
        except Exception: pass
    try:
        ee.ray_tracing_options.resolution_scale = "4"; ee.ray_tracing_options.trace_max_roughness = 0.35
    except Exception: pass
    for o in bpy.data.objects:                       # labels and scale figures stay out of beauty frames
        if o.name.startswith(("Label_", "SCALE_Human")): o.hide_render = True

def check(path):
    """mean alpha, mean and spread of brightness on a 64x36 sample: rejects empty, black and white frames"""
    img = bpy.data.images.load(path, check_existing=False)
    img.scale(64, 36); px = list(img.pixels); bpy.data.images.remove(img)
    lum = [0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2] for i in range(0, len(px), 4)]
    alpha = sum(px[i + 3] for i in range(0, len(px), 4)) / (len(px) / 4)
    mean = sum(lum) / len(lum); spread = (sum((l - mean) ** 2 for l in lum) / len(lum)) ** 0.5
    ok = alpha > 0.95 and 0.02 < mean < 0.97 and spread > 0.02
    return ok, {"alpha": round(alpha, 3), "mean": round(mean, 3), "spread": round(spread, 3)}

def isolate_around(cam_obj, radius):
    """preview only: far geometry is hidden so far fewer shaders compile (a whole-world frame took 15-26 min)"""
    from mathutils import Vector
    c = cam_obj.matrix_world.translation; hidden = []
    for o in bpy.data.objects:
        if o.type in ("CAMERA", "LIGHT_PROBE") or o.hide_render: continue
        if any(c.name.startswith(("LIB_", "01_TERRAIN")) for c in o.users_collection): continue   # library sources (hiding one hides all its instances); mountains and ground hide the sky panorama's own horizon
        if o.type in ("MESH", "CURVE"):
            p = sum((o.matrix_world @ Vector(b) for b in o.bound_box), Vector()) / 8
        else:
            p = o.matrix_world.translation
        if (p - c).length > radius and o.name not in ("Sun",): o.hide_render = True; hidden.append(o)
    print("ISOLATE hidden", len(hidden), flush=True)
    return hidden

def render(cam, engine):
    scene.camera = bpy.data.objects[cam]
    hidden = isolate_around(scene.camera, isolate) if isolate else []
    scene.render.engine = engine
    scene.render.resolution_x, scene.render.resolution_y = res, res * 9 // 16
    scene.render.film_transparent = False
    scene.render.use_border = scene.render.use_crop_to_border = bool(crop)
    if crop: scene.render.border_min_x, scene.render.border_min_y, scene.render.border_max_x, scene.render.border_max_y = crop
    if engine == "CYCLES":
        scene.cycles.device = "CPU"; scene.cycles.samples = 48; scene.cycles.use_denoising = True
        if "--gpu" in argv:                                    # NVIDIA RTX: OptiX, more samples, full resolution
            cp = bpy.context.preferences.addons["cycles"].preferences
            for kind in ("OPTIX", "CUDA"):
                try:
                    cp.compute_device_type = kind; cp.get_devices()
                    if any(d.type == kind for d in cp.devices): break
                except Exception: pass
            for d in cp.devices: d.use = d.type != "CPU"
            scene.cycles.device = "GPU"; scene.cycles.samples = 256
    path = os.path.join(OUT, f"{cam}{'_cycles' if engine == 'CYCLES' else ''}.png")
    scene.render.filepath = path
    t = time.time(); bpy.ops.render.render(write_still=True)
    for o in hidden: o.hide_render = False       # the next camera in this process starts from the full scene
    return path, round(time.time() - t, 1)

low_spec()
report_path = os.path.join(OUT, "report.json")
report = json.load(open(report_path)) if os.path.exists(report_path) else {}
eevee = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
for cam in cams:
    if cam not in bpy.data.objects:
        print("QA_NO_CAMERA", cam, flush=True); continue
    entry = {}
    if not force_cycles:
        try:
            path, secs = render(cam, eevee); ok, stats = check(path)
            entry = {"engine": "eevee", "file": os.path.basename(path), "seconds": secs, "ok": ok, **stats}
        except Exception as e:
            entry = {"engine": "eevee", "ok": False, "error": str(e)}
    if force_cycles or not entry.get("ok"):
        path, secs = render(cam, "CYCLES"); ok, stats = check(path)
        entry = {"engine": "cycles_cpu", "file": os.path.basename(path), "seconds": secs, "ok": ok, **stats, "eevee_failed": not force_cycles}
    report[cam] = entry
    print("QA", cam, json.dumps(entry), flush=True)
    json.dump(report, open(report_path, "w"), indent=1)

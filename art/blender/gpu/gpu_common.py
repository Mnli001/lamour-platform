"""
Shared setup for the GPU workstation jobs (imported by every job_*.py).
Pack layout (paths relative to the pack root):
  blender/out/LAMOUR_GRAND_MUSEUM.blend   scene (read-only for every job: results are written to output/)
  characters/*.blend                      character builds
  output/<job>/...                        results, one folder per job; output/<job>/_done/<item> marks finished items
  logs/                                   one log per job run
"""
import bpy, os, sys, json, time

PACK = os.environ.get("LAMOUR_PACK") or os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT = os.path.join(PACK, "output")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
FORCE = "--force" in ARGS

def out_dir(job, *sub):
    d = os.path.join(OUT, job, *sub); os.makedirs(d, exist_ok=True); return d

def done(job, item):
    """True when this item finished in an earlier run (resume): delete output/<job>/_done/<item> or pass --force to redo it"""
    return not FORCE and os.path.exists(os.path.join(out_dir(job, "_done"), item))

def mark(job, item, info=None):
    with open(os.path.join(out_dir(job, "_done"), item), "w", encoding="utf-8") as f: json.dump({"time": time.strftime("%Y-%m-%d %H:%M:%S"), **(info or {})}, f)

def log(*a): print("GPU_JOB", *a, flush=True)

def setup_gpu(scene, samples=256, max_texture=4096):
    """Cycles on the NVIDIA card: OptiX first, CUDA second, CPU last. Limits sized for an 8 GB card with 8 GB system RAM."""
    scene.render.engine = "CYCLES"; cy = scene.cycles; prefs = bpy.context.preferences.addons["cycles"].preferences; used = "CPU"
    for kind in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = kind; prefs.refresh_devices()
            gpus = [d for d in prefs.devices if d.type == kind]
            if gpus:
                for d in prefs.devices: d.use = d.type == kind            # GPU only: the CPU would share the 8 GB RAM with the scene
                used = kind; break
        except Exception as e: log("device", kind, "unavailable:", e)
    cy.device = "GPU" if used != "CPU" else "CPU"
    cy.samples = samples; cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.02
    cy.use_denoising = True
    try: cy.denoiser = "OPTIX" if used == "OPTIX" else "OPENIMAGEDENOISE"
    except Exception: pass
    cy.texture_limit_render = {1024: "1024", 2048: "2048", 4096: "4096"}.get(max_texture, "4096")   # keeps VRAM under 8 GB
    try: scene.render.use_persistent_data = False                          # frees VRAM and RAM between frames
    except Exception: pass
    cy.max_bounces = 8; cy.diffuse_bounces = 3; cy.glossy_bounces = 3; cy.transmission_bounces = 6
    log("device", used, "samples", samples, "texture_limit", max_texture)
    return used

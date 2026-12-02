"""
Builds the art handoff pack for the RTX workstation (ChatGPT side). Run on the main computer:
  blender -b art/blender/out/LAMOUR_GRAND_MUSEUM.blend --python art/blender/tools/make_handoff_pack.py -- <dest folder>
Copies an allowlist only (no .git, no .env, no node_modules, no backups, no logs), rewrites the scene's image paths to be
relative to the pack (they held this computer's user folder), scans text files for secrets and personal data, writes the
one-click GPU jobs and PACK_MANIFEST.json (sha256 per file, origin and owner) for tools/merge_from_pack.py.
The master .blend on disk is not modified: the scene is saved as a copy.
"""
import bpy, hashlib, json, os, re, shutil, sys, time

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
BLENDER_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))          # art/blender
PLATFORM = os.path.dirname(os.path.dirname(BLENDER_DIR))                           # repo root
DESKTOP = os.path.dirname(PLATFORM)
ROOTS = {"platform": PLATFORM, "chars": os.path.join(DESKTOP, "lamour-chars"),
         "anim": os.path.join(PLATFORM, ".claude", "worktrees", "animation-cd58db")}
DEST = os.path.abspath(ARGS[0]) if ARGS else os.path.join(DESKTOP, "LAMOUR_HANDOFF")
SKIP_DIRS = {".git", "node_modules", "__pycache__", "backup", "qa", ".claude", "checkpoints"}
SKIP_EXT = {".blend1", ".log", ".crash.txt", ".pyc"}
entries = []

def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""): h.update(chunk)
    return h.hexdigest()

def add(root_key, rel_src, pack_rel, owner):
    """copy one file and record where it came from; rel_src is relative to ROOTS[root_key]"""
    if BATS_ONLY: return
    src = os.path.join(ROOTS[root_key], rel_src); dst = os.path.join(DEST, pack_rel)
    if not os.path.isfile(src): print("PACK_MISSING", root_key, rel_src, flush=True); return
    os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copy2(src, dst)
    entries.append({"pack": pack_rel.replace("\\", "/"), "origin": root_key, "path": rel_src.replace("\\", "/"), "owner": owner, "sha256": sha(dst)})

def add_tree(root_key, rel_dir, pack_dir, owner, exts=None):
    if BATS_ONLY: return
    base = os.path.join(ROOTS[root_key], rel_dir)
    for dp, dns, fns in os.walk(base):
        dns[:] = [d for d in dns if d not in SKIP_DIRS]
        for fn in fns:
            if any(fn.endswith(e) for e in SKIP_EXT) or fn.startswith(".env") or (exts and not fn.lower().endswith(exts)): continue
            rel = os.path.relpath(os.path.join(dp, fn), ROOTS[root_key])
            add(root_key, rel, os.path.join(pack_dir, os.path.relpath(os.path.join(dp, fn), base)), owner)

BATS_ONLY = "--bats-only" in ARGS                   # just the launchers, to send fixes without repacking the whole pack
if BATS_ONLY: DEST = os.path.abspath(next(a for a in ARGS if not a.startswith("--")))
if not BATS_ONLY and os.path.exists(DEST) and os.listdir(DEST):
    raise SystemExit(f"PACK_REFUSED: {DEST} is not empty (pack into a new folder)")
os.makedirs(DEST, exist_ok=True)

# ---------------------------------------------------------------- blender: scripts, assets, manifest, web build (the .blend is added below)
B = "art/blender"
for fn in sorted(os.listdir(BLENDER_DIR)):
    if os.path.isfile(os.path.join(BLENDER_DIR, fn)) and fn.lower().endswith((".py", ".md", ".sh", ".json", ".bat", ".txt")) and not fn.startswith("_"):
        add("platform", f"{B}/{fn}", f"blender/{fn}", "chatgpt")
for sub in ("gpu", "tools", "reference", "assets"): add_tree("platform", f"{B}/{sub}", f"blender/{sub}", "chatgpt")
add("platform", f"{B}/out/world_manifest.json", "blender/out/world_manifest.json", "chatgpt")
add_tree("platform", f"{B}/out/web", "blender/out/web", "chatgpt")
for o in entries:
    if o["pack"].endswith("out/web/walk.html") or o["pack"].startswith("blender/tools/"): o["owner"] = "claude"   # the merge tools stay with the main computer
for fn in ("findings.txt", "check7.py"): add("platform", f"{B}/out/audit/{fn}", f"blender/out/audit/{fn}", "chatgpt")
# ---------------------------------------------------------------- characters and animation sources
add_tree("chars", "art-src/characters", "characters", "chatgpt")
add_tree("anim", "art-src/animations", "animations", "chatgpt")
add_tree("anim", "public/assets/anim", "animations/export", "chatgpt")
# ---------------------------------------------------------------- docs and read-only engine references
for fn, owner in (("3D-REQUIREMENTS.md", "owner"), ("3D-STATE.md", "chatgpt"), ("3D-CONTRACTS.md", "claude"), ("GLB-CONTRACT.md", "claude"),
                  ("HANDOFF.md", "chatgpt"), ("CHANGE-REQUESTS-ART.md", "chatgpt"), ("CHANGE-REQUESTS-ENGINE.md", "claude"), ("PERF-3D.md", "claude")):
    add("platform", f"docs/{fn}", f"docs/{fn}", owner)
add("platform", "docs/HANDOFF.md", "START_HERE.md", "chatgpt")
for root, rel in (("chars", "public/templates/engine/contracts/blender-world.js"), ("chars", "src/lib/museum-contract.mjs"),
                  ("chars", "docs/CHARACTER_RTM.md"), ("anim", "public/templates/engine/animation/retarget.js")):
    add(root, rel, f"reference_readonly/{os.path.basename(rel)}", "claude")

# ---------------------------------------------------------------- the scene: image paths relative to the pack, saved as a copy
moved = packed = 0
for im in ([] if BATS_ONLY else bpy.data.images):
    if im.source != "FILE" or im.packed_file or not im.filepath: continue
    p = os.path.normpath(bpy.path.abspath(im.filepath))
    if p.lower().startswith(BLENDER_DIR.lower() + os.sep):
        im.filepath = "//../" + os.path.relpath(p, BLENDER_DIR).replace("\\", "/"); moved += 1      # the pack has the same tree under blender/
    elif os.path.exists(p): im.pack(); packed += 1
blend_rel = "blender/out/LAMOUR_GRAND_MUSEUM.blend"; blend_dst = os.path.join(DEST, blend_rel)
os.makedirs(os.path.dirname(blend_dst), exist_ok=True)
for sc in bpy.data.scenes:                                                     # output paths held this computer's user folder
    if not sc.render.filepath.startswith("//"): sc.render.filepath = "//render/"
for t in list(bpy.data.texts):
    if re.search(r"C:[\/]Users[\/]", t.as_string(), re.I): bpy.data.texts.remove(t)
if not BATS_ONLY:
    bpy.ops.wm.save_as_mainfile(filepath=blend_dst, copy=True, relative_remap=False, compress=True)
    entries.append({"pack": blend_rel, "origin": "platform", "path": f"{B}/out/LAMOUR_GRAND_MUSEUM.blend", "owner": "chatgpt", "sha256": sha(blend_dst)})
print("PACK_SCENE images relative", moved, "packed", packed, flush=True)

# ---------------------------------------------------------------- one-click GPU jobs
BAT_HEAD = r"""@echo off
setlocal
set "PACK=%~dp0.."
set "LAMOUR_PACK=%PACK%"
if "%BLENDER%"=="" set "BLENDER=C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"
if not exist "%BLENDER%" ( echo Blender 5.3 not found. Install it from blender.org or set BLENDER to blender.exe & exit /b 2 )
if not exist "%PACK%\logs" mkdir "%PACK%\logs"
set "SCENE=%PACK%\blender\out\LAMOUR_GRAND_MUSEUM.blend"
"""
BATS = {
 "00_CHECK_SYSTEM.bat": r"""echo == system ==
powershell -NoProfile -Command "$o=Get-CimInstance Win32_OperatingSystem; 'RAM total {0:N1} GB, free {1:N1} GB' -f ($o.TotalVisibleMemorySize/1MB),($o.FreePhysicalMemory/1MB)"
where nvidia-smi >nul 2>&1 && nvidia-smi --query-gpu=name,driver_version,memory.total,memory.used --format=csv || echo nvidia-smi not found: install the NVIDIA driver
if exist "%PACK%\output\system_check.json" del "%PACK%\output\system_check.json"
"%BLENDER%" -b --factory-startup --python-exit-code 1 --python "%PACK%\blender\gpu\job_check_system.py" > "%PACK%\logs\00_check_system.log" 2>&1
set RC=%ERRORLEVEL%
rem "if errorlevel 1" misses negative codes such as 0xC0000022: judge by the result file instead
if "%RC%"=="-1073741790" ( echo FAILED: Windows refused to start Blender ^(0xC0000022, access denied^). Unblock the Blender folder in PowerShell: Get-ChildItem BLENDER_FOLDER -Recurse ^| Unblock-File, allow blender.exe in Windows Security, or double-click this .bat outside the AI tool. & exit /b 1 )
if not exist "%PACK%\output\system_check.json" ( echo FAILED: Blender wrote no output\system_check.json ^(exit code %RC%^). See logs\00_check_system.log & exit /b 1 )
type "%PACK%\output\system_check.json"
findstr /c:"\"ok\": true" "%PACK%\output\system_check.json" >nul || ( echo FAILED: no OptiX or CUDA device, or Blender older than 5.3 & exit /b 1 )
echo OK""",
 "01_RENDER_FINAL.bat": r""""%BLENDER%" -b "%SCENE%" --python-exit-code 1 --python "%PACK%\blender\gpu\job_render_final.py" -- --res 1920 --samples 384 %* > "%PACK%\logs\01_render_final.log" 2>&1 || ( echo FAILED for some cameras: see logs\01_render_final.log. Run again to retry only those. & exit /b 1 )
echo OK: output\renders""",
 "02_BAKE_PROBES.bat": r"""if not exist "%PACK%\output\lighting" mkdir "%PACK%\output\lighting"
if not exist "%PACK%\output\lighting\LAMOUR_lit.blend" copy /y "%SCENE%" "%PACK%\output\lighting\LAMOUR_lit.blend" >nul
if not exist "%PACK%\output\lighting\_done" mkdir "%PACK%\output\lighting\_done"
set FAILED=
for %%R in (01 02 03 04 06 07 08 09 12 13) do (
  if exist "%PACK%\output\lighting\_done\%%R" ( echo skip %%R ) else (
    "%BLENDER%" -b "%PACK%\output\lighting\LAMOUR_lit.blend" --python-exit-code 1 --python "%PACK%\blender\bake_lighting.py" -- %%R --density 10 --samples 1024 > "%PACK%\logs\02_probe_%%R.log" 2>&1
    findstr /c:"BAKE_VOLUME_OK" "%PACK%\logs\02_probe_%%R.log" >nul && ( echo done > "%PACK%\output\lighting\_done\%%R" & echo baked %%R ) || ( echo FAILED %%R & set FAILED=1 )
  )
)
if defined FAILED ( echo Some rooms failed: run again to retry only those. & exit /b 1 )
echo OK: output\lighting\LAMOUR_lit.blend""",
 "03_BAKE_LIGHTMAPS.bat": r"""rem one process per room, so a failed room never stops the others
set FAILED=
for %%R in (09 01 02 03 04 06 07 08 12 13) do (
  "%BLENDER%" -b "%SCENE%" --python-exit-code 1 --python "%PACK%\blender\gpu\job_bake_lightmaps.py" -- %%R --size 2048 --samples 256 > "%PACK%\logs\03_lightmap_%%R.log" 2>&1 || ( echo FAILED %%R & set FAILED=1 )
)
if defined FAILED ( echo Some rooms failed: run again to retry only those. & exit /b 1 )
echo OK: output\lightmaps""",
 "04_RENDER_CHARACTERS.bat": r"""set FAILED=
for %%C in (male_m1:male female_f1:female) do for /f "tokens=1,2 delims=:" %%A in ("%%C") do (
  "%BLENDER%" -b "%PACK%\characters\build\%%A.blend" --python-exit-code 1 --python "%PACK%\blender\gpu\job_render_characters.py" -- %%B --samples 512 > "%PACK%\logs\04_character_%%B.log" 2>&1 || ( echo FAILED %%B & set FAILED=1 )
)
if defined FAILED exit /b 1
echo OK: output\characters""",
 "05_EXPORT_WEB.bat": r"""pushd "%PACK%\blender"
"%BLENDER%" -b "%SCENE%" --python-exit-code 1 --python export_web.py > "%PACK%\logs\05_export_web.log" 2>&1 || ( echo FAILED: see logs\05_export_web.log & popd & exit /b 1 )
python validate_web.py > "%PACK%\output\web_validation.txt" 2>&1
popd
type "%PACK%\output\web_validation.txt"
echo Done: blender\out\web""",
 "RUN_ALL.bat": r"""rem Runs every job; one failure does not stop the next. Re-run to retry: finished items are skipped.
for %%J in (00_CHECK_SYSTEM 01_RENDER_FINAL 02_BAKE_PROBES 03_BAKE_LIGHTMAPS 04_RENDER_CHARACTERS 05_EXPORT_WEB) do (
  echo ==== %%J
  call "%~dp0%%J.bat" && ( echo %%J OK >> "%PACK%\logs\RUN_ALL_summary.txt" ) || ( echo %%J FAILED >> "%PACK%\logs\RUN_ALL_summary.txt" )
)
type "%PACK%\logs\RUN_ALL_summary.txt"
pause""",
 "WALK_IN_BROWSER.bat": r"""rem Needs Python. three.js loads from unpkg the first time (internet).
start "" "http://localhost:8123/web/walk.html?lod=0"
python -m http.server 8123 --directory "%PACK%\blender\out"
"""}
os.makedirs(os.path.join(DEST, "gpu_tools"), exist_ok=True)
for name, body in BATS.items():
    with open(os.path.join(DEST, "gpu_tools", name), "w", newline="\r\n") as f: f.write(BAT_HEAD + body + "\n")
if BATS_ONLY: print("PACK_BATS", DEST, flush=True); raise SystemExit(0)
for d in ("output", "logs"): os.makedirs(os.path.join(DEST, d), exist_ok=True)

# ---------------------------------------------------------------- secret and personal-data scan of every text file in the pack
pat = re.compile(r"(sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|SUPABASE_SERVICE|service_role|DATABASE_URL|R2_SECRET|api[_-]?key\s*[:=]\s*['\"][^'\"]{12,}|password\s*[:=]\s*['\"][^'\"]+['\"]|@gmail\.com|C:\\\\Users\\\\[a-z]+|C:/Users/[a-z]+)", re.I)
hits = []
for e in entries:
    p = os.path.join(DEST, e["pack"])
    if not p.lower().endswith((".py", ".md", ".json", ".txt", ".js", ".mjs", ".html", ".sh", ".bat", ".csv")): continue
    if e["pack"].endswith("tools/make_handoff_pack.py"): continue             # its own pattern list
    try: txt = open(p, encoding="utf-8", errors="ignore").read()
    except Exception: continue
    for m in pat.finditer(txt): hits.append((e["pack"], m.group(0)[:40]))
PACK_INFO = {"created": time.strftime("%Y-%m-%d %H:%M"), "roots": {k: os.path.basename(v) for k, v in ROOTS.items()}, "files": entries}
json.dump(PACK_INFO, open(os.path.join(DEST, "PACK_MANIFEST.json"), "w", encoding="utf-8"), indent=1)
TRUSTED = os.path.join(BLENDER_DIR, "out", "handoff"); os.makedirs(TRUSTED, exist_ok=True)       # the merge trusts only this copy, never the one that comes back
json.dump(PACK_INFO, open(os.path.join(TRUSTED, "PACK_MANIFEST.json"), "w", encoding="utf-8"), indent=1)
size = sum(os.path.getsize(os.path.join(DEST, e["pack"])) for e in entries)
print("PACK_OK", DEST, len(entries), "files", round(size / 1e6), "MB", flush=True)
print("PACK_SCAN", len(hits), "matches", json.dumps(hits[:30]), flush=True)

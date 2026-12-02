"""
Brings the art workstation's results back into the repositories, safely.
  python art/blender/tools/merge_from_pack.py <pack folder>            dry run: lists what would happen
  python art/blender/tools/merge_from_pack.py <pack folder> --apply    copies

For every file in the pack, compared with PACK_MANIFEST.json (the sha256 at packing time):
  unchanged in the pack                              -> nothing to do
  changed in the pack, owner chatgpt, repo unchanged -> copied into the repo (UPDATE)
  changed in the pack, but the repo also changed     -> CONFLICT: listed, not copied (resolve by hand)
  changed in the pack, owner claude / owner          -> REFUSED: not the art side's file (use a change request)
  new file in the pack under blender/ characters/ animations/ -> copied to the matching repo folder (NEW)
  new file under output/                             -> copied to art/blender/gpu_results/ (RESULT)
Ownership, origin and paths come from the trusted copy written at packing time (art/blender/out/handoff/PACK_MANIFEST.json),
never from the manifest inside the returning pack; every destination must stay inside its repository; symlinks are skipped.
Nothing is ever deleted in the repo. Commit afterwards on the development branch as usual.
"""
import hashlib, json, os, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__)); PLATFORM = os.path.dirname(os.path.dirname(os.path.dirname(HERE))); DESKTOP = os.path.dirname(PLATFORM)
ROOTS = {"platform": PLATFORM, "chars": os.path.join(DESKTOP, "lamour-chars"), "anim": os.path.join(PLATFORM, ".claude", "worktrees", "animation-cd58db")}
NEW_DIRS = {"blender/": ("platform", "art/blender/"), "characters/": ("chars", "art-src/characters/"),
            "animations/export/": ("anim", "public/assets/anim/"), "animations/": ("anim", "art-src/animations/"), "output/": ("platform", "art/blender/gpu_results/")}

def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for c in iter(lambda: f.read(1 << 20), b""): h.update(c)
    return h.hexdigest()

TRUSTED = os.path.join(PLATFORM, "art", "blender", "out", "handoff", "PACK_MANIFEST.json")

def inside(root, rel):
    """destination for rel under root, or None when rel is absolute or escapes root"""
    if not rel or os.path.isabs(rel) or ":" in rel: return None
    r = os.path.realpath(root); d = os.path.realpath(os.path.join(r, rel))
    return d if os.path.commonpath([r, d]) == r else None

def main():
    if len(sys.argv) < 2: print(__doc__); return 2
    pack = os.path.abspath(sys.argv[1]); apply = "--apply" in sys.argv
    if not os.path.exists(TRUSTED): print("no trusted manifest at", TRUSTED, "- build the pack with tools/make_handoff_pack.py first"); return 2
    man = json.load(open(TRUSTED, encoding="utf-8")); known = {e["pack"]: e for e in man["files"]}
    plan = {"UPDATE": [], "NEW": [], "RESULT": [], "CONFLICT": [], "REFUSED": []}
    for e in man["files"]:
        p = inside(pack, e["pack"])
        if not p or os.path.islink(p) or not os.path.isfile(p) or sha(p) == e["sha256"]: continue
        repo = inside(ROOTS[e["origin"]], e["path"])
        if not repo: plan["REFUSED"].append((e["pack"], e["path"])); continue
        if e["owner"] != "chatgpt": plan["REFUSED"].append((e["pack"], repo)); continue
        if os.path.exists(repo) and sha(repo) != e["sha256"]: plan["CONFLICT"].append((e["pack"], repo)); continue
        plan["UPDATE"].append((e["pack"], repo))
    for dp, dns, fns in os.walk(pack):
        dns[:] = [d for d in dns if d not in ("_done", "__pycache__", ".git")]
        dns[:] = [d for d in dns if not os.path.islink(os.path.join(dp, d))]
        for fn in fns:
            if os.path.islink(os.path.join(dp, fn)): continue
            rel = os.path.relpath(os.path.join(dp, fn), pack).replace("\\", "/")
            if rel in known or rel == "PACK_MANIFEST.json" or rel.startswith(("logs/", "gpu_tools/", "reference_readonly/", "docs/")): continue
            pre = next((k for k in sorted(NEW_DIRS, key=len, reverse=True) if rel.startswith(k)), None)
            if not pre: continue
            root, base = NEW_DIRS[pre]; repo = inside(ROOTS[root], base + rel[len(pre):])
            if not repo: plan["REFUSED"].append((rel, rel)); continue
            kind = "RESULT" if pre == "output/" else "NEW"
            if os.path.exists(repo) and kind == "NEW": plan["CONFLICT"].append((rel, repo)); continue
            plan[kind].append((rel, repo))
    for k, items in plan.items():
        print(f"{k}: {len(items)}")
        for a, b in items[:200]: print(f"  {a}  ->  {os.path.relpath(b, DESKTOP) if os.path.isabs(b) else b}")
    if apply:
        for k in ("UPDATE", "NEW", "RESULT"):
            for a, b in plan[k]:
                os.makedirs(os.path.dirname(b), exist_ok=True); shutil.copy2(inside(pack, a), b)
        print("APPLIED", sum(len(plan[k]) for k in ("UPDATE", "NEW", "RESULT")), "files; conflicts left:", len(plan["CONFLICT"]), "refused:", len(plan["REFUSED"]))
    else: print("dry run: add --apply to copy")
    return 1 if plan["CONFLICT"] or plan["REFUSED"] else 0

if __name__ == "__main__": sys.exit(main())

"""
Brings the art workstation's results back into the repositories, safely.
  python art/blender/tools/merge_from_pack.py <pack folder>            dry run: lists every change, writes nothing
  python art/blender/tools/merge_from_pack.py <pack folder> --apply    copies (only when nothing is INVALID)

For every file in the pack, compared with the trusted PACK_MANIFEST.json (the sha256 at packing time):
  unchanged in the pack                              -> nothing to do
  changed in the pack, owner chatgpt, repo unchanged -> copied into the repo (UPDATE)
  changed in the pack, but the repo also changed     -> CONFLICT: listed, not copied (resolve by hand)
  changed in the pack, owner claude / owner          -> REFUSED: not the art side's file (use a change request)
  new file in the pack under blender/ characters/ animations/ -> copied to the matching repo folder (NEW)
  new file under output/                             -> copied to art/blender/gpu_results/ (RESULT)
  any unsafe path, link, junction or bad manifest     -> INVALID: listed; --apply then writes nothing at all

Trust: ownership, origin and paths come only from the copy written at packing time
(art/blender/out/handoff/PACK_MANIFEST.json), never from the manifest inside the returning pack.
Every destination must be a plain relative path inside an allowlisted folder of its repository (WRITABLE), with no
'..', '.git', '.env', absolute path, drive or stream, and no symlink or junction anywhere on the way. The merge tools
themselves (art/blender/tools/) are never overwritten from a pack. Paths are checked when planning and again right
before each copy. Nothing is ever deleted in the repo. Commit afterwards on the development branch as usual.
"""
import hashlib, json, os, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__)); PLATFORM = os.path.dirname(os.path.dirname(os.path.dirname(HERE))); DESKTOP = os.path.dirname(PLATFORM)
ROOTS = {"platform": PLATFORM, "chars": os.path.join(DESKTOP, "lamour-chars"), "anim": os.path.join(PLATFORM, ".claude", "worktrees", "animation-cd58db")}
NEW_DIRS = {"blender/": ("platform", "art/blender/"), "characters/": ("chars", "art-src/characters/"),
            "animations/export/": ("anim", "public/assets/anim/"), "animations/": ("anim", "art-src/animations/"), "output/": ("platform", "art/blender/gpu_results/")}
# the only repository folders a pack may write into, per repository
WRITABLE = {"platform": ("art/blender/", "docs/3D-STATE.md", "docs/HANDOFF.md", "docs/CHANGE-REQUESTS-ART.md"),   # the art side's three docs, by exact name
             "chars": ("art-src/characters/",), "anim": ("art-src/animations/", "public/assets/anim/")}
NEVER = ("art/blender/tools/",)                     # the pack/merge tools: change them by hand, never from a pack
BAD_PARTS = {"..", ".", ".git", ".claude", "node_modules"}
TRUSTED = os.path.join(PLATFORM, "art", "blender", "out", "handoff", "PACK_MANIFEST.json")
OWNERS = {"chatgpt", "claude", "owner"}

def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for c in iter(lambda: f.read(1 << 20), b""): h.update(c)
    return h.hexdigest()

def is_link(p):
    """symlink or Windows junction (a junction is not a symlink to os.path.islink)"""
    return os.path.islink(p) or (hasattr(os.path, "isjunction") and os.path.isjunction(p))

def clean_rel(rel):
    """a safe forward-slash relative path, or None"""
    if not isinstance(rel, str) or not rel or len(rel) > 400 or "\x00" in rel: return None
    rel = rel.replace("\\", "/")
    if rel.startswith("/") or ":" in rel: return None              # absolute, drive letter, NTFS stream
    parts = rel.split("/")
    if any(not p or p in BAD_PARTS or p.lower().startswith(".env") or p.endswith((" ", ".")) for p in parts): return None
    return rel

def inside(root, rel):
    """real destination for rel under root, or None when it is unsafe, escapes root, or passes a link or junction"""
    rel = clean_rel(rel)
    if not rel: return None
    r = os.path.realpath(root); cur = r
    for part in rel.split("/"):
        cur = os.path.join(cur, part)
        if is_link(cur): return None
    d = os.path.realpath(os.path.join(r, rel))
    return d if os.path.commonpath([r, d]) == r else None

def writable(origin, rel):
    rel = clean_rel(rel)
    if not rel or origin not in WRITABLE: return False
    if origin == "platform" and rel.startswith(NEVER): return False
    return any(rel.startswith(w) if w.endswith("/") else rel == w for w in WRITABLE[origin])   # folders by prefix, files by exact name

def load_trusted():
    """the trusted manifest, fully checked before anything else happens; raises ValueError on any problem"""
    man = json.load(open(TRUSTED, encoding="utf-8"))
    files = man.get("files") if isinstance(man, dict) else None
    if not isinstance(files, list): raise ValueError("manifest has no files list")
    seen = set()
    for e in files:
        if not isinstance(e, dict) or set(e) - {"pack", "origin", "path", "owner", "sha256"}: raise ValueError(f"bad entry {e!r}")
        if e.get("origin") not in ROOTS or e.get("owner") not in OWNERS: raise ValueError(f"bad origin/owner {e!r}")
        if not clean_rel(e.get("pack")) or not clean_rel(e.get("path")): raise ValueError(f"unsafe path {e!r}")
        if not (isinstance(e.get("sha256"), str) and len(e["sha256"]) == 64): raise ValueError(f"bad sha256 {e!r}")
        if e["pack"] in seen: raise ValueError(f"duplicate pack path {e['pack']}")
        seen.add(e["pack"])
    return files

def plan_merge(pack):
    files = load_trusted(); known = {e["pack"] for e in files}
    plan = {"UPDATE": [], "NEW": [], "RESULT": [], "CONFLICT": [], "REFUSED": [], "INVALID": []}
    for e in files:
        p = inside(pack, e["pack"])
        if not p: plan["INVALID"].append((e["pack"], "unsafe source path")); continue
        if not os.path.exists(p) or sha(p) == e["sha256"]: continue
        if not os.path.isfile(p): plan["INVALID"].append((e["pack"], "not a regular file")); continue
        if e["owner"] != "chatgpt": plan["REFUSED"].append((e["pack"], e["path"])); continue
        if not writable(e["origin"], e["path"]): plan["REFUSED"].append((e["pack"], e["path"] + " (outside the writable folders)")); continue
        repo = inside(ROOTS[e["origin"]], e["path"])
        if not repo: plan["INVALID"].append((e["pack"], "unsafe destination " + e["path"])); continue
        if os.path.exists(repo) and sha(repo) != e["sha256"]: plan["CONFLICT"].append((e["pack"], repo)); continue
        plan["UPDATE"].append((e["pack"], repo, e["origin"], e["path"]))
    real_pack = os.path.realpath(pack)
    for dp, dns, fns in os.walk(pack):
        bad = [d for d in dns if is_link(os.path.join(dp, d))]
        for d in bad: plan["INVALID"].append((os.path.relpath(os.path.join(dp, d), pack), "link or junction in the pack"))
        dns[:] = [d for d in dns if d not in ("_done", "__pycache__", ".git") and d not in bad]
        for fn in fns:
            full = os.path.join(dp, fn); rel = os.path.relpath(full, pack).replace("\\", "/")
            if is_link(full) or os.path.commonpath([real_pack, os.path.realpath(full)]) != real_pack:
                plan["INVALID"].append((rel, "link or junction in the pack")); continue
            if rel in known or rel == "PACK_MANIFEST.json" or rel.startswith(("logs/", "gpu_tools/", "reference_readonly/", "docs/")): continue
            pre = next((k for k in sorted(NEW_DIRS, key=len, reverse=True) if rel.startswith(k)), None)
            if not pre: continue
            origin, base = NEW_DIRS[pre]; target = base + rel[len(pre):]
            if not clean_rel(rel) or not clean_rel(target): plan["INVALID"].append((rel, "unsafe name")); continue
            if not writable(origin, target): plan["REFUSED"].append((rel, target + " (outside the writable folders)")); continue
            repo = inside(ROOTS[origin], target)
            if not repo: plan["INVALID"].append((rel, "unsafe destination " + target)); continue
            kind = "RESULT" if pre == "output/" else "NEW"
            if os.path.exists(repo) and kind == "NEW": plan["CONFLICT"].append((rel, repo)); continue
            plan[kind].append((rel, repo, origin, target))
    return plan

def apply_plan(pack, plan):
    for k in ("UPDATE", "NEW", "RESULT"):
        for a, _, origin, target in plan[k]:
            src, dst = inside(pack, a), inside(ROOTS[origin], target)    # re-check right before writing
            if not src or not dst or is_link(src) or not os.path.isfile(src) or not writable(origin, target):
                raise RuntimeError(f"path changed during merge, stopped at {a}")
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            if inside(ROOTS[origin], target) != dst: raise RuntimeError(f"destination changed during merge, stopped at {a}")
            shutil.copy2(src, dst)

def main():
    if len(sys.argv) < 2: print(__doc__); return 2
    pack = os.path.abspath(sys.argv[1]); do_apply = "--apply" in sys.argv
    if not os.path.isdir(pack): print("no pack folder at", pack); return 2
    if not os.path.exists(TRUSTED): print("no trusted manifest at", TRUSTED, "- build the pack with tools/make_handoff_pack.py first"); return 2
    try: plan = plan_merge(pack)
    except (ValueError, OSError, json.JSONDecodeError) as e: print("INVALID trusted manifest:", e, "- nothing written"); return 3
    for k, items in plan.items():
        print(f"{k}: {len(items)}")
        for it in items[:200]: print(f"  {it[0]}  ->  {os.path.relpath(it[1], DESKTOP) if os.path.isabs(it[1]) else it[1]}")
    if not do_apply: print("dry run: nothing written; add --apply to copy the UPDATE/NEW/RESULT files above"); return 1 if any(plan[k] for k in ("CONFLICT", "REFUSED", "INVALID")) else 0
    if plan["INVALID"]: print("NOT APPLIED: the pack has INVALID entries; nothing written"); return 3
    apply_plan(pack, plan)
    print("APPLIED", sum(len(plan[k]) for k in ("UPDATE", "NEW", "RESULT")), "files; conflicts left:", len(plan["CONFLICT"]), "refused:", len(plan["REFUSED"]))
    return 1 if plan["CONFLICT"] or plan["REFUSED"] else 0

if __name__ == "__main__": sys.exit(main())

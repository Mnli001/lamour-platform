"""
glb_fix.py <file.glb>...   Removes textures that point at no image (Blender's exporter leaves one behind when an image
fails to write) and every material slot that used them, so three.js does not abort the whole file. Rewrites in place.
"""
import json, struct, sys

def fix(path):
    b = open(path, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; j = json.loads(b[20:20 + n]); rest = b[20 + n:]
    tex = j.get("textures", []); nimg = len(j.get("images", []))
    def ok(t):
        s = t.get("source", (t.get("extensions", {}).get("EXT_texture_webp") or {}).get("source"))
        return s is not None and s < nimg
    bad = {i for i, t in enumerate(tex) if not ok(t)}
    if not bad: return 0
    remap = {}; keep = []
    for i, t in enumerate(tex):
        if i not in bad: remap[i] = len(keep); keep.append(t)
    j["textures"] = keep
    def walk(o):
        if isinstance(o, dict):
            for k in list(o):
                v = o[k]
                if isinstance(v, dict) and "index" in v and k.lower().endswith("texture"):
                    if v["index"] in bad: del o[k]; continue
                    v["index"] = remap[v["index"]]
                walk(o[k]) if k in o else None
        elif isinstance(o, list):
            for v in o: walk(v)
    walk(j.get("materials", []))
    s = json.dumps(j, separators=(",", ":")).encode(); s += b" " * (-len(s) % 4)
    out = b[:12] + struct.pack("<I", len(s)) + b"JSON" + s + rest
    out = out[:8] + struct.pack("<I", len(out)) + out[12:]
    open(path, "wb").write(out); return len(bad)

if __name__ == "__main__":
    for p in sys.argv[1:]: print("GLB_FIX", p, "removed", fix(p), "textures without an image")

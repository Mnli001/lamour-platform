"""
Downloads CC0 PBR materials from ambientCG (https://ambientcg.com, every asset is CC0 1.0: free for commercial
use, no attribution required; credited anyway in assets/ambientcg/CREDITS.md). Poly Haven has no veined
polished marble, which a palace interior needs. Re-running skips materials already present.

  python fetch_ambientcg.py [--res 2K] Marble021 Marble009 ...

Files are renamed to the Poly Haven pattern (<id>_diff_2k.jpg, _rough_, _nor_gl_) so stage4_refine.tex_file()
finds them without a second code path.
"""
import io, os, sys, urllib.request, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
DEST = os.path.join(HERE, "assets", "ambientcg")
args = sys.argv[1:]
res = args[args.index("--res") + 1] if "--res" in args else "2K"
ids = [a for a in args if a[0].isupper()]
MAPS = {"Color": "diff", "Roughness": "rough", "NormalGL": "nor_gl", "AmbientOcclusion": "ao", "Displacement": "disp"}

os.makedirs(DEST, exist_ok=True)
for aid in ids:
    out = os.path.join(DEST, "textures", aid)
    if os.path.isdir(out) and any("_diff_" in f for f in os.listdir(out)): print("have", aid); continue
    url = f"https://ambientcg.com/get?file={aid}_{res}-JPG.zip"
    data = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "asset-fetch/1.0"}), timeout=300).read()
    os.makedirs(out, exist_ok=True)
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        for n in z.namelist():
            base = os.path.basename(n)                      # never trust a path from an archive
            kind = next((v for k, v in MAPS.items() if base.endswith(f"_{k}.jpg")), None)
            if kind: open(os.path.join(out, f"{aid}_{kind}_{res.lower()}.jpg"), "wb").write(z.read(n))
    print("ok", aid, sorted(os.listdir(out)), flush=True)
    with open(os.path.join(DEST, "CREDITS.md"), "a", encoding="utf-8") as f:
        f.write(f"- {aid} ({res}), CC0 1.0, https://ambientcg.com/view?id={aid}\n")

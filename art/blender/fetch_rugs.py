"""
Antique carpets as rug textures: public-domain works from the Art Institute of Chicago open API (CC0 images),
photographed flat from above, cropped to the carpet itself.  python fetch_rugs.py
Writes assets/rugs/rug_<name>.jpg and assets/rugs/CREDITS.md. Re-running skips files already present.
"""
import io, os, urllib.request
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__)); DEST = os.path.join(HERE, "assets", "rugs"); os.makedirs(DEST, exist_ok=True)
UA = {"AIC-User-Agent": "art-fetch", "User-Agent": "art-fetch/1.0"}
RUGS = {   # name: (AIC artwork id, IIIF image id, crop box as fractions of the photo, title)
    "persian":  (6761, "8449e74a-c486-ef0a-481c-41e55c0adede", (0.07, 0.035, 0.93, 0.97), "Carpet, Persia, early 17th century"),
    "lahore":   (17171, "9a9313c6-538e-ccc2-73e2-fc7310082b24", (0.09, 0.035, 0.91, 0.97), "Carpet, Lahore, late 17th century"),
    "garlands": (26006, "3f8f002f-3b65-f56d-213c-d04581b0ff39", (0.035, 0.025, 0.95, 0.97), "Table Carpet with Garlands of Flowers and Rinceaux, Flanders, 1650/75"),
}
for name, (aid, iid, box, title) in RUGS.items():
    out = os.path.join(DEST, f"rug_{name}.jpg")
    if os.path.exists(out): print("have", name); continue
    data = urllib.request.urlopen(urllib.request.Request(f"https://www.artic.edu/iiif/2/{iid}/full/1686,/0/default.jpg", headers=UA), timeout=120).read()
    im = Image.open(io.BytesIO(data)).convert("RGB"); w, h = im.size
    im.crop((int(box[0] * w), int(box[1] * h), int(box[2] * w), int(box[3] * h))).save(out, quality=90)
    with open(os.path.join(DEST, "CREDITS.md"), "a", encoding="utf-8") as f:
        f.write(f"- rug_{name}.jpg: {title}. Art Institute of Chicago, CC0 public domain, https://www.artic.edu/artworks/{aid}\n")
    print("ok", name, Image.open(out).size, flush=True)

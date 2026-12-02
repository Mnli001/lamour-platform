"""
Default paintings for picture slots that have no customer photo: public-domain works from the Art Institute of
Chicago open API (images of public-domain works are released CC0). 12 landscape + 8 portrait, romantic and
impressionist. Writes assets/artworks/art_L01_diff.jpg.. art_P08_diff.jpg and assets/artworks/CREDITS.json.
"""
import json, os, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__)); DEST = os.path.join(HERE, "assets", "artworks"); os.makedirs(DEST, exist_ok=True)
UA = {"AIC-User-Agent": "lamour-art-fetch", "User-Agent": "lamour-art-fetch/1.0"}
def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r: return r.read()

QUERIES = ["Monet garden", "Renoir", "Monet water lilies", "Caillebotte", "Morisot", "Pissarro", "Sisley", "Cassatt",
           "Monet poppies", "Renoir girl", "Seurat", "Fantin-Latour flowers", "Corot", "Boudin beach"]
seen, land, port = set(), [], []
for q in QUERIES:
    url = ("https://api.artic.edu/api/v1/artworks/search?q=" + urllib.parse.quote(q) +
           "&query[term][is_public_domain]=true&fields=id,title,artist_title,image_id,is_public_domain,thumbnail,date_display&limit=25")
    for a in json.loads(get(url))["data"]:
        th = a.get("thumbnail") or {}
        if not (a.get("is_public_domain") and a.get("image_id") and th.get("width") and th.get("height")) or a["id"] in seen: continue
        seen.add(a["id"]); r = th["width"] / th["height"]
        (land if r > 1.15 else port if r < 0.87 else []).append(a)
    if len(land) >= 12 and len(port) >= 8: break

credits = []
for kind, picks in (("L", land[:12]), ("P", port[:8])):
    for i, a in enumerate(picks, 1):
        name = f"art_{kind}{i:02d}_diff.jpg"
        data = get(f"https://www.artic.edu/iiif/2/{a['image_id']}/full/843,/0/default.jpg")
        open(os.path.join(DEST, name), "wb").write(data)
        credits.append({"file": name, "orientation": "landscape" if kind == "L" else "portrait", "title": a["title"], "artist": a.get("artist_title"),
                        "date": a.get("date_display"), "aic_id": a["id"], "license": "CC0 (public-domain work, Art Institute of Chicago open access)",
                        "source": f"https://www.artic.edu/artworks/{a['id']}"})
        print("ok", name, "|", a.get("artist_title"), "|", a["title"][:60], flush=True)
json.dump(credits, open(os.path.join(DEST, "CREDITS.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("ARTWORKS", len([c for c in credits if c["orientation"] == "landscape"]), "landscape", len([c for c in credits if c["orientation"] == "portrait"]), "portrait")

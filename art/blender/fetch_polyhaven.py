"""
Downloads the CC0 assets the master scene uses from Poly Haven (https://polyhaven.com, all assets CC0:
free for commercial use, no attribution required; credited anyway in assets/polyhaven/CREDITS.md).
Re-running skips files already present. Usage: python fetch_polyhaven.py
"""
import json, os, sys, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
DEST = os.path.join(HERE, "assets", "polyhaven")
UA = {"User-Agent": "lamour-asset-fetch/1.0"}

MODELS = ["Chandelier_01", "Chandelier_02", "Chandelier_03", "ornate_mirror_01", "fancy_picture_frame_01", "fancy_picture_frame_02",
          "marble_bust_01", "horse_statue_01", "antique_ceramic_vase_01", "brass_candleholders", "brass_vase_01", "brass_vase_03",
          "Sofa_01", "sofa_02", "vintage_day_bed", "ArmChair_01", "GreenChair_01", "dining_chair_02", "round_wooden_table_01",
          "tea_set_01", "brass_goblets", "wine_bottles_01", "street_lamp_01", "street_lamp_02", "jacaranda_tree", "shrub_01",
          "shrub_02", "fern_02", "potted_plant_01", "wooden_candlestick", "vintage_grandfather_clock_01", "decorative_book_set_01",
          "throw_pillows_01", "Ottoman_01", "ClassicConsole_01", "mantel_clock_01", "vintage_binocular",
          "bar_chair_round_01", "side_table_01"]
TEXTURES = ["marble_01", "marble_tiles", "herringbone_parquet", "rectangular_parquet", "quatrefoil_jacquard_fabric",
            "fabric_pattern_05", "leather_red_02", "plastered_wall_02", "patterned_paving", "leafy_grass", "rock_face", "forest_ground_04"]
HDRIS = ["kloppenheim_02_puresky", "qwantani_moonrise_puresky", "the_sky_is_on_fire"]
TEX_MAPS = {"Diffuse": "diff", "nor_gl": "nor_gl", "Rough": "rough", "AO": "ao", "arm": "arm", "Displacement": "disp", "Metal": "metal"}

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
        return r.read()

def save(url, path):
    if os.path.exists(path) and os.path.getsize(path) > 0: return 0
    os.makedirs(os.path.dirname(path), exist_ok=True)
    data = get(url); open(path, "wb").write(data); return len(data)

total, credits = 0, []
for kind, ids in (("models", MODELS), ("textures", TEXTURES), ("hdris", HDRIS)):
    for aid in ids:
        try:
            info = json.loads(get(f"https://api.polyhaven.com/info/{aid}"))
            files = json.loads(get(f"https://api.polyhaven.com/files/{aid}"))
            folder = os.path.join(DEST, kind, aid)
            if kind == "models":
                g = files["gltf"]["1k"]["gltf"]
                total += save(g["url"], os.path.join(folder, os.path.basename(g["url"])))
                for rel, f in g.get("include", {}).items():
                    total += save(f["url"], os.path.join(folder, rel))
            elif kind == "textures":
                for key, short in TEX_MAPS.items():
                    if key in files and "2k" in files[key]:
                        fmt = "jpg" if "jpg" in files[key]["2k"] else "png"
                        u = files[key]["2k"][fmt]["url"]
                        total += save(u, os.path.join(folder, f"{aid}_{short}_2k.{fmt}"))
            else:
                u = files["hdri"]["2k"]["hdr"]["url"]
                total += save(u, os.path.join(folder, f"{aid}_2k.hdr"))
            authors = ", ".join(info.get("authors", {}).keys())
            credits.append(f"| {aid} | {kind[:-1]} | {authors} | CC0 | https://polyhaven.com/a/{aid} |")
            print(f"ok {kind} {aid}", flush=True)
        except Exception as e:
            print(f"FAILED {kind} {aid}: {e}", flush=True)

with open(os.path.join(DEST, "CREDITS.md"), "w", encoding="utf-8") as f:
    f.write("# Poly Haven assets used in the L'AMOUR master scene\n\nAll assets are CC0 (public domain): commercial use allowed, attribution not required.\n\n"
            "| Asset | Type | Author(s) | License | Source |\n|---|---|---|---|---|\n" + "\n".join(credits) + "\n")
print(f"DONE downloaded {total / 1e6:.1f} MB")

"""
Composes tileable checker-floor texture sets from two CC0 marbles (plain Python + Pillow, no Blender):
  python make_textures.py
Real image textures instead of a procedural checker, so the same floor exports to glTF unchanged.
Output: assets/generated/textures/<id>/<id>_{diff,rough,nor_gl}_2k.jpg  (2x2 squares per tile).
"""
import glob, os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
def src(tid, kind):
    hits = glob.glob(os.path.join(HERE, "assets", "*", "textures", tid, f"{tid}_{kind}_2k.*"))
    assert hits, f"missing {tid} {kind}"
    return Image.open(hits[0]).convert("RGB")

def checker(name, a, b, grout=(60, 54, 48)):
    out = os.path.join(HERE, "assets", "generated", "textures", name); os.makedirs(out, exist_ok=True)
    for kind in ("diff", "rough", "nor_gl"):
        A, B = src(a, kind), src(b, kind)
        tile = Image.new("RGB", (2048, 2048))
        # different crops of the same slab for the two squares of one colour, so the pair does not read as a stamp
        tile.paste(A.crop((0, 0, 1024, 1024)), (0, 0)); tile.paste(A.crop((1024, 1024, 2048, 2048)), (1024, 1024))
        tile.paste(B.crop((1024, 0, 2048, 1024)), (1024, 0)); tile.paste(B.crop((0, 1024, 1024, 2048)), (0, 1024))
        d = ImageDraw.Draw(tile)
        line = {"diff": grout, "rough": (200, 200, 200), "nor_gl": (128, 128, 255)}[kind]
        for p in (0, 1023, 2046):                       # 2 px joints, also on the tile edge so repeats line up
            d.rectangle((p, 0, p + 1, 2047), fill=line); d.rectangle((0, p, 2047, p + 1), fill=line)
        tile.save(os.path.join(out, f"{name}_{kind}_2k.jpg"), quality=90)
    print("ok", name)

checker("checker_ivory_rose", "Marble021", "Marble020")
checker("checker_white_black", "Marble005", "Marble016")

def title_card():
    """default picture for the cinema screen until the site swaps in the couple's own video"""
    from PIL import ImageFilter, ImageFont
    W, H = 1280, 720; im = Image.new("RGB", (W, H), (10, 6, 10)); d = ImageDraw.Draw(im)
    for r in range(520, 0, -8):                         # warm glow in the centre, falling off to near black
        t = 1 - r / 520; d.ellipse((W / 2 - r * 1.5, H / 2 - r, W / 2 + r * 1.5, H / 2 + r), fill=(int(10 + 95 * t), int(6 + 38 * t), int(10 + 34 * t)))
    im = im.filter(ImageFilter.GaussianBlur(24)); d = ImageDraw.Draw(im)
    def font(names, size):
        for n in names:
            try: return ImageFont.truetype(os.path.join("C:/Windows/Fonts", n), size)
            except OSError: pass
        return ImageFont.load_default()
    big, small = font(["georgiai.ttf", "timesi.ttf"], 150), font(["georgia.ttf", "times.ttf"], 34)
    for text, f, y, col in (("L'Amour", big, 230, (244, 214, 160)), ("O U R   S T O R Y", small, 430, (214, 176, 130))):
        w = d.textlength(text, font=f); d.text(((W - w) / 2, y), text, font=f, fill=col)
    d.line((W / 2 - 150, 415, W / 2 + 150, 415), fill=(170, 130, 90), width=2)
    out = os.path.join(HERE, "assets", "generated"); im.save(os.path.join(out, "screen_title.jpg"), quality=92); print("ok screen_title")
title_card()

"""
Lightmap post step (system Python, no Blender): output/lightmaps/room_<id>_lightmap.npy -> a small web lightmap.
  python gpu/lightmap_post.py [room ids]        (default: every .npy in output/lightmaps)
Per room writes output/lightmaps/:
  room_<id>_lightmap.webp   denoised light, divided by `intensity`, sRGB-encoded 8-bit (three.js: colorSpace SRGB, channel 1)
  room_<id>_lm.json         updated with lightmap, intensity, colorspace "srgb"
Steps: fill uncovered texels from their neighbours (so filtering never pulls in black), edge-aware denoise, encode.
"""
import json, os, sys
import numpy as np, cv2

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.join(os.environ.get("LAMOUR_PACK") or os.path.abspath(os.path.join(HERE, "..")), "output", "lightmaps")

GAIN = 1.35   # app.js lmgain default

def fill_holes(rgb, mask, rounds=12):
    """grow covered texels into uncovered ones (push-pull light), so blur and mipmaps never mix in black"""
    rgb = rgb.copy(); m = mask.astype(np.float32)
    k = np.ones((3, 3), np.float32)
    for _ in range(rounds):
        if m.min() > 0: break
        s = cv2.filter2D(rgb * m[..., None], -1, k, borderType=cv2.BORDER_REPLICATE)
        c = cv2.filter2D(m, -1, k, borderType=cv2.BORDER_REPLICATE)
        new = (c > 0) & (m == 0)
        rgb[new] = s[new] / c[new][:, None]; m[new] = 1
    return rgb

SMOOTH = float(os.environ.get("LM_SMOOTH", 4))   # px sigma; 64-sample bakes leave ~0.5 m blotches on big flat walls

def smooth_islands(rgb, mask, sigma=SMOOTH, min_area=400):
    """blur light inside each big UV island only (normalised by the island mask), so no light bleeds between islands"""
    if sigma <= 0: return rgb
    out = rgb.copy(); n, lab, st, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8), connectivity=4)
    pad = int(3 * sigma) + 1; H, W = mask.shape
    for i in range(1, n):
        x, y, w, h, a = st[i]
        if a < min_area: continue
        x0, y0, x1, y1 = max(0, x - pad), max(0, y - pad), min(W, x + w + pad), min(H, y + h + pad)
        m = (lab[y0:y1, x0:x1] == i).astype(np.float32)
        num = cv2.GaussianBlur(rgb[y0:y1, x0:x1] * m[..., None], (0, 0), sigma)
        den = cv2.GaussianBlur(m, (0, 0), sigma)[..., None]
        sel = m > 0; out[y0:y1, x0:x1][sel] = (num / np.maximum(den, 1e-6))[sel]
    return out

def post(rid):
    raw = np.load(os.path.join(D, f"room_{rid}_lightmap.npy"))[::-1]        # Blender pixels start at the bottom row
    rgb, mask = np.maximum(raw[..., :3], 0), raw[..., 0] >= 0
    rgb = smooth_islands(rgb, mask)
    rgb = fill_holes(rgb, mask)
    lum = rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    scale = float(np.percentile(lum[mask], 99.5)) or 1.0                      # brightest 0.5% (lamp hot spots) clip
    enc = np.clip(rgb / scale, 0, 1) ** (1 / 2.2)
    u8 = (enc * 255 + 0.5).astype(np.uint8)
    bgr = cv2.cvtColor(u8, cv2.COLOR_RGB2BGR)
    bgr = cv2.fastNlMeansDenoisingColored(bgr, None, h=6, hColor=5, templateWindowSize=7, searchWindowSize=21)
    bgr = cv2.bilateralFilter(bgr, 7, 20, 3)   # one light pass: 3x(15,28,9) smeared ~1.7 m of light at 5 texels/m and bled across islands 2-3 px apart
    extra = {}
    ap, ep = (os.path.join(D, f"room_{rid}_{k}.png") for k in ("albedo", "emit"))
    if os.path.exists(ap):                                                    # colour atlas: glow replaces paint where a surface shines by itself
        alb = cv2.imread(ap, cv2.IMREAD_COLOR)
        if os.path.exists(ep):
            em = cv2.imread(ep, cv2.IMREAD_COLOR); glow = em.max(axis=2) > 12
            alb[glow] = em[glow]
            g = cv2.resize(glow.astype(np.uint8), bgr.shape[1::-1], interpolation=cv2.INTER_NEAREST) > 0
            bgr[g] = int(np.clip((1 / (scale * GAIN)) ** (1 / 2.2), 0, 1) * 255 + 0.5)   # light = 1 after the engine's gain: glow shows as baked
        cv2.imwrite(os.path.join(D, f"room_{rid}_albedo.webp"), alb, [cv2.IMWRITE_WEBP_QUALITY, 86])
        extra = {"albedo": f"room_{rid}_albedo.webp"}
    out = os.path.join(D, f"room_{rid}_lightmap.webp")
    cv2.imwrite(out, bgr, [cv2.IMWRITE_WEBP_QUALITY, 92])
    jp = os.path.join(D, f"room_{rid}_lm.json")
    meta = json.load(open(jp)) if os.path.exists(jp) else {"room": rid, "glb": f"room_{rid}_lm.glb", "uv": 1}
    meta.update({"lightmap": os.path.basename(out), "intensity": round(scale, 4), "colorspace": "srgb", "coverage": round(float(mask.mean()), 3), **extra})
    json.dump(meta, open(jp, "w"), indent=1)
    print("LM_POST", rid, "scale", round(scale, 3), "coverage", meta["coverage"], os.path.getsize(out) // 1024, "KB")
    assert os.path.getsize(out) > 1000 and 0 < scale < 1e4

if __name__ == "__main__":
    ids = [a for a in sys.argv[1:] if a.isdigit()] or sorted(f[5:7] for f in os.listdir(D) if f.endswith("_lightmap.npy"))
    for rid in ids: post(rid)

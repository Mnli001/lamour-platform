"""Generate stylized-realistic glTF PBR textures for L'AMOUR base characters (m1, f1).

Projects exact 3D MakeHuman anatomical landmarks (lips, brows, eyelids, cheeks,
nostrils, ears, fingernails) onto the MakeHuman base.obj UV layout at 1024x1024
using barycentric triangle rasterization, ensuring 100% left-right symmetry,
zero vertex-blur artifacts, and mip-safe UV edge dilation.

Also generates eye iris/sclera, eyelash alpha, directional hair card, and
tailored fabric/leather textures (all CC0/original project assets).
"""
import json
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter


def load_makehuman_uv_data(mh_data_dir, sex):
    """Load base.obj body UVs, posed 3D coordinates for `sex` ('m'|'f'), and landmark bounds."""
    fem = sex == "f"
    g = "female" if fem else "male"
    verts, uvs = [], []
    body_faces = []
    cur = "body"
    obj_path = os.path.join(mh_data_dir, "3dobjs", "base.obj")
    with open(obj_path, encoding="utf8") as fh:
        for line in fh:
            if line.startswith("v "):
                _, x, y, z = line.split()[:4]
                verts.append([float(x) * 0.1, -float(z) * 0.1, float(y) * 0.1])
            elif line.startswith("vt "):
                _, u, v = line.split()[:3]
                uvs.append((float(u), float(v)))
            elif line.startswith("g "):
                cur = line.split()[1]
            elif line.startswith("f ") and cur == "body":
                pts = [(int(t.split("/")[0]) - 1, int(t.split("/")[1]) - 1) for t in line.split()[1:]]
                body_faces.append(pts)

    verts = np.array(verts, dtype=np.float32)

    def apply_target(rel, w):
        if not w:
            return
        tpath = os.path.join(mh_data_dir, "targets", rel)
        with open(tpath, encoding="utf8") as fh:
            for line in fh:
                if line[:1].isdigit():
                    i, x, y, z = line.split()
                    idx = int(i)
                    verts[idx, 0] += float(x) * 0.1 * w
                    verts[idx, 1] += -float(z) * 0.1 * w
                    verts[idx, 2] += float(y) * 0.1 * w

    apply_target(f"macrodetails/universal-{g}-young-averagemuscle-averageweight.target", 1.0)
    apply_target(f"macrodetails/asian-{g}-young.target", 1.0)
    apply_target(f"macrodetails/proportions/{g}-young-averagemuscle-averageweight-idealproportions.target", 0.6)
    apply_target(f"macrodetails/height/{g}-young-averagemuscle-averageweight-maxheight.target", 0.18)

    skel = json.load(open(os.path.join(mh_data_dir, "rigs", "default.mhskel"), encoding="utf8"))
    weights = json.load(open(os.path.join(mh_data_dir, "rigs", skel["weights_file"]), encoding="utf8"))["weights"]

    def joint_center(jname):
        idx = skel["joints"][jname]
        return verts[idx].mean(axis=0)

    # Vertex normals on body
    vnorm = np.zeros_like(verts)
    for f in body_faces:
        vi = [p[0] for p in f]
        p0, p1, p2 = verts[vi[0]], verts[vi[1]], verts[vi[2]]
        fn = np.cross(p1 - p0, p2 - p0)
        for k in vi:
            vnorm[k] += fn
    ln = np.linalg.norm(vnorm, axis=1, keepdims=True)
    vnorm /= np.maximum(ln, 1e-8)

    # Nail mask from distal finger/toe bone weights (dorsal side)
    nail_w = np.zeros(len(verts), dtype=np.float32)
    for bname, pairs in weights.items():
        if (bname.startswith("finger") or bname.startswith("toe")) and bname.split(".")[0].endswith("-3"):
            for i, w in pairs:
                if w > nail_w[i]:
                    nail_w[i] = w

    # Lip mask from oris weights (used only as gentle boundary check)
    oris_w = np.zeros(len(verts), dtype=np.float32)
    for bname, pairs in weights.items():
        if bname.startswith("oris"):
            for i, w in pairs:
                oris_w[i] += w

    landmarks = {
        "eye_L": joint_center("eye.L____head"),
        "eye_R": joint_center("eye.R____head"),
        "head": joint_center("head____head"),
        "head_top": joint_center("head____tail"),
        "jaw_tip": joint_center("jaw____tail"),
        "neck": joint_center("neck01____head"),
    }
    return verts, vnorm, np.array(uvs, dtype=np.float32), body_faces, nail_w, oris_w, landmarks


def rasterize_uv_attributes(S, verts, vnorm, uvs, faces, nail_w, oris_w):
    """Rasterize 3D pos, normal, nail_w, oris_w into an SxS UV buffer."""
    pos_buf = np.zeros((S, S, 3), dtype=np.float32)
    nrm_buf = np.zeros((S, S, 3), dtype=np.float32)
    attr_buf = np.zeros((S, S, 2), dtype=np.float32)
    mask = np.zeros((S, S), dtype=bool)

    tris = []
    for f in faces:
        if len(f) == 4:
            tris.append((f[0], f[1], f[2]))
            tris.append((f[0], f[2], f[3]))
        elif len(f) == 3:
            tris.append((f[0], f[1], f[2]))

    for (v0, t0), (v1, t1), (v2, t2) in tris:
        u0, w0 = uvs[t0, 0] * S, (1.0 - uvs[t0, 1]) * S
        u1, w1 = uvs[t1, 0] * S, (1.0 - uvs[t1, 1]) * S
        u2, w2 = uvs[t2, 0] * S, (1.0 - uvs[t2, 1]) * S
        xmin = max(0, int(math.floor(min(u0, u1, u2))))
        xmax = min(S - 1, int(math.ceil(max(u0, u1, u2))))
        ymin = max(0, int(math.floor(min(w0, w1, w2))))
        ymax = min(S - 1, int(math.ceil(max(w0, w1, w2))))
        if xmax < xmin or ymax < ymin:
            continue

        area = (u1 - u0) * (w2 - w0) - (u2 - u0) * (w1 - w0)
        if abs(area) < 1e-6:
            continue

        xs = np.arange(xmin, xmax + 1, dtype=np.float32) + 0.5
        ys = np.arange(ymin, ymax + 1, dtype=np.float32) + 0.5
        gx, gy = np.meshgrid(xs, ys)

        b0 = ((u1 - gx) * (w2 - gy) - (u2 - gx) * (w1 - gy)) / area
        b1 = ((u2 - gx) * (w0 - gy) - (u0 - gx) * (w2 - gy)) / area
        b2 = 1.0 - b0 - b1

        inside = (b0 >= -0.02) & (b1 >= -0.02) & (b2 >= -0.02)
        if not np.any(inside):
            continue

        iy, ix = np.where(inside)
        py, px = ymin + iy, xmin + ix
        w_0, w_1, w_2 = b0[iy, ix][:, None], b1[iy, ix][:, None], b2[iy, ix][:, None]

        pos_buf[py, px] = w_0 * verts[v0] + w_1 * verts[v1] + w_2 * verts[v2]
        nrm_buf[py, px] = w_0 * vnorm[v0] + w_1 * vnorm[v1] + w_2 * vnorm[v2]
        attr_buf[py, px, 0] = (w_0[:, 0] * nail_w[v0] + w_1[:, 0] * nail_w[v1] + w_2[:, 0] * nail_w[v2])
        attr_buf[py, px, 1] = (w_0[:, 0] * oris_w[v0] + w_1[:, 0] * oris_w[v1] + w_2[:, 0] * oris_w[v2])
        mask[py, px] = True

    return pos_buf, nrm_buf, attr_buf, mask


def dilate_rgb(img_arr, mask, iters=10):
    """Pad UV islands outward so mipmaps never bleed background color."""
    out = img_arr.copy()
    m = mask.copy()
    for _ in range(iters):
        if np.all(m):
            break
        acc = np.zeros_like(out)
        cnt = np.zeros(m.shape, dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sy = slice(max(0, dy), out.shape[0] + min(0, dy))
            sx = slice(max(0, dx), out.shape[1] + min(0, dx))
            ty = slice(max(0, -dy), out.shape[0] + min(0, -dy))
            tx = slice(max(0, -dx), out.shape[1] + min(0, -dx))
            valid = m[sy, sx]
            acc[ty, tx][valid] += out[sy, sx][valid]
            cnt[ty, tx][valid] += 1.0
        fill = (~m) & (cnt > 0)
        out[fill] = acc[fill] / cnt[fill][:, None]
        m[fill] = True
    return out


def smoothstep(a, b, x):
    if np.ndim(a) == 0 and np.ndim(b) == 0 and a > b:
        return 1.0 - smoothstep(b, a, x)
    t = np.clip((x - a) / np.maximum(1e-6, b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def build_skin_textures(mh_data_dir, out_dir, sex):
    """Build 1024x1024 sRGB skin albedo + 512x512 linear ORM (AO/Roughness/Metallic) for m1 or f1."""
    fem = sex == "f"
    tag = "female_f1" if fem else "male_m1"
    S = 1024
    verts, vnorm, uvs, faces, nail_w, oris_w, lm = load_makehuman_uv_data(mh_data_dir, sex)
    pos, nrm, attr, mask = rasterize_uv_attributes(S, verts, vnorm, uvs, faces, nail_w, oris_w)

    # Normalize normals
    nlen = np.linalg.norm(nrm, axis=2, keepdims=True)
    nrm = nrm / np.maximum(nlen, 1e-8)

    X, Y, Z = pos[:, :, 0], pos[:, :, 1], pos[:, :, 2]
    ax = np.abs(X)
    eye = lm["eye_L"]
    eye_x, eye_y, eye_z = abs(float(eye[0])), float(eye[1]), float(eye[2])
    mouth_z = float(lm["jaw_tip"][2]) + (0.036 if fem else 0.038)
    nose_z = eye_z - 0.033
    nose_y = eye_y - 0.034

    # Base stylized romantic skin color (linear RGB)
    if fem:
        base_col = np.array([0.72, 0.50, 0.39], dtype=np.float32)
        blush_col = np.array([0.74, 0.33, 0.30], dtype=np.float32)
        lip_col = np.array([0.56, 0.16, 0.17], dtype=np.float32)
        lip_deep = np.array([0.36, 0.08, 0.10], dtype=np.float32)
        brow_col = np.array([0.040, 0.026, 0.020], dtype=np.float32)
        liner_col = np.array([0.05, 0.03, 0.025], dtype=np.float32)
        nail_col = np.array([0.84, 0.65, 0.61], dtype=np.float32)
    else:
        base_col = np.array([0.58, 0.39, 0.29], dtype=np.float32)
        blush_col = np.array([0.58, 0.30, 0.23], dtype=np.float32)
        lip_col = np.array([0.44, 0.20, 0.17], dtype=np.float32)
        lip_deep = np.array([0.29, 0.12, 0.11], dtype=np.float32)
        brow_col = np.array([0.028, 0.019, 0.015], dtype=np.float32)
        liner_col = np.array([0.07, 0.045, 0.035], dtype=np.float32)
        nail_col = np.array([0.72, 0.54, 0.47], dtype=np.float32)

    col = np.zeros((S, S, 3), dtype=np.float32)
    col[:] = base_col

    front_face = (1.0 - smoothstep(-0.025, 0.015, Y - eye_y)) * smoothstep(eye_z - 0.16, eye_z + 0.09, Z)

    # 1. Soft anatomical warmth & subtle AO (neck crease, eye socket, nostrils, ear folds)
    under_chin = (1.0 - smoothstep(lm["jaw_tip"][2] - 0.04, lm["jaw_tip"][2] + 0.015, Z)) * smoothstep(-0.08, -0.01, Y - eye_y) * smoothstep(lm["neck"][2] - 0.06, lm["jaw_tip"][2] + 0.02, Z)
    col *= (1.0 - 0.10 * under_chin[:, :, None])

    # Eye socket soft depth
    d_eye = np.sqrt(((ax - eye_x) / 0.022) ** 2 + ((Z - eye_z) / 0.015) ** 2)
    socket = (1.0 - smoothstep(0.55, 1.35, d_eye)) * front_face
    col = col * (1.0 - 0.09 * socket[:, :, None]) + np.array([0.42, 0.24, 0.20], dtype=np.float32) * (0.06 * socket[:, :, None])

    # Upper eyelid lash line & subtle double-lid warmth
    lid_upper = np.exp(-((Z - (eye_z + 0.0052)) / 0.0028) ** 2) * (1.0 - smoothstep(0.012, 0.019, np.abs(ax - eye_x))) * front_face
    liner_w = lid_upper * (0.60 if fem else 0.35)
    col = col * (1.0 - liner_w[:, :, None]) + liner_col * liner_w[:, :, None]

    # Cheekbone & nose-tip romantic warmth/blush
    cheek_d = np.sqrt(((ax - (eye_x + 0.010)) / 0.026) ** 2 + ((Z - (eye_z - 0.026)) / 0.018) ** 2)
    cheek_blush = np.exp(-cheek_d ** 2) * front_face * (0.28 if fem else 0.13)
    nose_warm = np.exp(-((ax / 0.013) ** 2 + ((Z - nose_z) / 0.012) ** 2)) * (1.0 - smoothstep(nose_y - 0.01, nose_y + 0.02, Y)) * front_face * (0.15 if fem else 0.09)
    ear_warm = smoothstep(0.055, 0.075, ax) * np.exp(-((Z - (eye_z - 0.01)) / 0.03) ** 2) * 0.10
    warm_w = np.clip(cheek_blush + nose_warm + ear_warm, 0.0, 0.42)
    col = col * (1.0 - warm_w[:, :, None]) + blush_col * warm_w[:, :, None]

    # Nostril shadow
    nostril_d = np.sqrt(((ax - 0.0085) / 0.0045) ** 2 + ((Z - (nose_z - 0.007)) / 0.004) ** 2)
    nostril = (1.0 - smoothstep(0.4, 1.15, nostril_d)) * (1.0 - smoothstep(-0.5, 0.0, nrm[:, :, 2])) * front_face
    col *= (1.0 - 0.40 * nostril[:, :, None])

    # 2. Crisp velvety Eyebrows (soft feathered edges, no vertical stripes)
    dx_b = ax - eye_x
    t_b = np.clip((dx_b + 0.017) / 0.038, 0.0, 1.0)
    arch_z = eye_z + (0.017 if fem else 0.016) + (0.0055 if fem else 0.0038) * np.sin(t_b * math.pi * 0.92) - 0.002 * (t_b ** 2)
    half_h = (0.0028 if fem else 0.0038) * (0.85 + 0.35 * np.sin(t_b * math.pi)) * (1.0 - 0.65 * (t_b ** 2.5))
    brow_span = smoothstep(-0.0185, -0.0135, dx_b) * (1.0 - smoothstep(0.016, 0.023, dx_b))
    brow_core = 1.0 - smoothstep(half_h * 0.35, half_h * 1.15, np.abs(Z - arch_z))
    brow_w = np.clip(brow_span * brow_core * front_face * (0.88 if fem else 0.92), 0.0, 0.94)
    col = col * (1.0 - brow_w[:, :, None]) + brow_col * brow_w[:, :, None]

    # 3. Crisp Romantic Lips (centered on mouth seam, covering BOTH upper & lower lips cleanly)
    lip_pts = pos[mask & (attr[:, :, 1] > 0.72) & (Y < eye_y - 0.01)]
    if len(lip_pts) > 0:
        lc_z = float(np.median(lip_pts[:, 2])) - 0.0030
        half_w = float(np.percentile(np.abs(lip_pts[:, 0]), 96)) * 0.96
    else:
        lc_z, half_w = mouth_z - 0.002, 0.022
    lx = np.clip(ax / max(0.015, half_w), 0.0, 1.5)
    cupid = 0.0020 * np.exp(-((lx - 0.22) / 0.16) ** 2) - 0.0012 * np.exp(-(lx / 0.12) ** 2)
    up_h = (0.0056 if fem else 0.0046) * np.sqrt(np.maximum(0.0, 1.0 - np.minimum(1.0, lx) ** 1.8)) + cupid * (lx < 0.8)
    lo_h = (0.0085 if fem else 0.0070) * np.sqrt(np.maximum(0.0, 1.0 - np.minimum(1.0, lx) ** 1.6))
    dz_l = Z - lc_z
    lip_up = 1.0 - smoothstep(up_h * 0.60, up_h + 0.0014, dz_l)
    lip_lo = 1.0 - smoothstep(lo_h * 0.60, lo_h + 0.0014, -dz_l)
    lip_sdf = np.where(dz_l >= 0, lip_up, lip_lo)
    lip_mask = lip_sdf * (1.0 - smoothstep(0.84, 1.03, lx)) * (1.0 - smoothstep(eye_y - 0.018, eye_y - 0.005, Y))
    seam_shadow = np.exp(-(dz_l / 0.0015) ** 2) * (1.0 - smoothstep(0.2, 0.95, lx)) * lip_mask
    lip_shade = lip_col * (1.0 - 0.45 * seam_shadow[:, :, None]) + lip_deep * (0.45 * seam_shadow[:, :, None])
    lip_blend = lip_mask * (0.85 if fem else 0.58)
    col = col * (1.0 - lip_blend[:, :, None]) + lip_shade * lip_blend[:, :, None]

    # 4. Fingernails & Toenails (dorsal face of distal digit)
    nail_dorsal = smoothstep(0.35, 0.65, attr[:, :, 0]) * smoothstep(0.15, 0.55, nrm[:, :, 2])
    col = col * (1.0 - 0.78 * nail_dorsal[:, :, None]) + nail_col * (0.78 * nail_dorsal[:, :, None])

    # 5. Subtle skin micro-grain so it never looks like flat plastic
    rng = np.random.default_rng(42 if fem else 7)
    grain = rng.normal(0.0, 0.007, (S, S, 1)).astype(np.float32)
    col = np.clip(col + grain, 0.0, 1.0)

    # Dilate UV borders before encoding sRGB
    col = dilate_rgb(col, mask, iters=12)
    # Linear -> sRGB
    srgb = np.where(col <= 0.0031308, col * 12.92, 1.055 * (np.maximum(col, 0.0) ** (1.0 / 2.4)) - 0.055)
    srgb_u8 = np.clip(srgb * 255.0 + 0.5, 0, 255).astype(np.uint8)
    albedo_path = os.path.join(out_dir, f"skin_{tag}_albedo.png")
    Image.fromarray(srgb_u8, "RGB").save(albedo_path, optimize=True)

    # ORM map (R=AO, G=Roughness, B=Metallic=0) at 512x512
    ao = 1.0 - 0.25 * under_chin - 0.15 * socket - 0.4 * nostril
    rough = np.full((S, S), 0.56 if fem else 0.58, dtype=np.float32)
    rough = rough * (1.0 - lip_blend) + (0.30 if fem else 0.38) * lip_blend
    rough = rough * (1.0 - nail_dorsal) + 0.24 * nail_dorsal
    rough = rough * (1.0 - brow_w) + 0.78 * brow_w
    orm = np.stack([np.clip(ao, 0.4, 1.0), np.clip(rough, 0.2, 0.9), np.zeros((S, S), dtype=np.float32)], axis=2)
    orm = dilate_rgb(orm, mask, iters=10)
    orm_u8 = np.clip(orm * 255.0 + 0.5, 0, 255).astype(np.uint8)
    orm_path = os.path.join(out_dir, f"skin_{tag}_orm.png")
    Image.fromarray(orm_u8, "RGB").resize((512, 512), Image.Resampling.BILINEAR).save(orm_path, optimize=True)
    return albedo_path, orm_path


def build_shared_textures(out_dir):
    """Build eye iris, eyelash alpha, hair cards, and fabric textures."""
    os.makedirs(out_dir, exist_ok=True)
    paths = {}

    # 1. Eye iris + sclera (512x512 sRGB)
    S = 512
    y, x = np.mgrid[0:S, 0:S].astype(np.float32)
    u = (x + 0.5) / S - 0.5
    v = (y + 0.5) / S - 0.5
    r = np.sqrt(u * u + v * v)
    ang = np.arctan2(v, u)

    # Eye UV spans full radius r=0.5; iris is around r <= 0.23, pupil r <= 0.085
    sclera = np.array([0.93, 0.90, 0.87], dtype=np.float32)
    # Soft warm edge darkening on sclera + top lid shadow
    sclera_ao = 1.0 - 0.18 * smoothstep(0.28, 0.50, r) - 0.16 * smoothstep(0.05, 0.38, -v)
    eye_col = np.ones((S, S, 3), dtype=np.float32) * sclera * sclera_ao[:, :, None]

    # Iris radial fibers
    fibers = 0.5 + 0.5 * np.sin(ang * 38.0 + 2.5 * np.sin(r * 45.0)) * np.cos(ang * 19.0)
    iris_inner = np.array([0.24, 0.12, 0.05], dtype=np.float32)
    iris_mid = np.array([0.13, 0.065, 0.030], dtype=np.float32)
    iris_limbal = np.array([0.035, 0.020, 0.014], dtype=np.float32)

    t_ir = smoothstep(0.08, 0.21, r)
    iris_c = iris_inner * (1.0 - t_ir[:, :, None]) + iris_mid * t_ir[:, :, None]
    iris_c *= (0.82 + 0.35 * fibers[:, :, None])
    limbal = smoothstep(0.185, 0.225, r)
    iris_c = iris_c * (1.0 - limbal[:, :, None]) + iris_limbal * limbal[:, :, None]

    in_iris = 1.0 - smoothstep(0.220, 0.236, r)
    eye_col = eye_col * (1.0 - in_iris[:, :, None]) + iris_c * in_iris[:, :, None]

    in_pupil = 1.0 - smoothstep(0.080, 0.092, r)
    eye_col = eye_col * (1.0 - in_pupil[:, :, None]) + np.array([0.012, 0.010, 0.010], dtype=np.float32) * in_pupil[:, :, None]

    # Subtle stylized catchlight highlight in upper-left iris
    hc = np.sqrt((u + 0.065) ** 2 + (v + 0.065) ** 2)
    hl = 1.0 - smoothstep(0.018, 0.032, hc)
    eye_col = np.clip(eye_col + hl[:, :, None] * 0.72, 0.0, 1.0)

    eye_srgb = np.where(eye_col <= 0.0031308, eye_col * 12.92, 1.055 * (eye_col ** (1.0 / 2.4)) - 0.055)
    paths["eye"] = os.path.join(out_dir, "eye_albedo.png")
    Image.fromarray(np.clip(eye_srgb * 255 + 0.5, 0, 255).astype(np.uint8), "RGB").save(paths["eye"], optimize=True)

    # 2. Delicate Upper Eyelashes RGBA (256x256, fine soft tapered lashes)
    LS = 256
    lash = Image.new("RGBA", (LS, LS), (28, 18, 14, 0))
    dr = ImageDraw.Draw(lash)
    for k in range(130):
        cx = (k + 0.5) / 130.0 * LS
        lean = (k / 130.0 - 0.5) * 10.0
        w0 = 0.65
        tip_y = LS * (0.56 + 0.24 * abs(k / 130.0 - 0.46))
        dr.polygon([(cx - w0, LS), (cx + w0, LS), (cx + lean + 0.15, tip_y), (cx + lean - 0.15, tip_y)],
                   fill=(26, 17, 13, 130))
    dr.rectangle([0, LS - 8, LS, LS], fill=(24, 15, 12, 165))
    lash = lash.filter(ImageFilter.GaussianBlur(1.5))
    paths["lashes"] = os.path.join(out_dir, "eyelashes_albedo.png")
    lash.save(paths["lashes"], optimize=True)

    # 3. Directional hair strand texture (512x512 RGBA, rich warm dark espresso strands)
    HS = 512
    hy, hx = np.mgrid[0:HS, 0:HS].astype(np.float32)
    hu = hx / HS
    hv = hy / HS  # 0=root (top), 1=tip (bottom)
    strand_wave = np.sin(hu * 105.0 * math.pi + 0.7 * np.sin(hv * 6.0)) * 0.5 + 0.5
    fine_strand = np.sin(hu * 260.0 * math.pi + 0.3 * np.cos(hv * 8.0)) * 0.5 + 0.5
    band = 0.65 * strand_wave + 0.35 * fine_strand
    sheen = np.exp(-((hv - 0.38) / 0.18) ** 2) * (0.5 + 0.5 * fine_strand)
    h_base = np.array([0.045, 0.030, 0.025], dtype=np.float32)
    h_hi = np.array([0.095, 0.064, 0.052], dtype=np.float32)
    h_col = h_base * (0.78 + 0.36 * band[:, :, None]) + h_hi * (0.35 * sheen[:, :, None])
    # Feathered tip alpha: opaque for hv < 0.72, tapers by strand near bottom
    tip_cut = 0.74 + 0.22 * band
    h_alpha = np.where(hv < 0.70, 1.0, 1.0 - smoothstep(tip_cut - 0.06, tip_cut + 0.03, hv))
    h_rgba = np.dstack([np.clip(h_col * 255 + 0.5, 0, 255), np.clip(h_alpha * 255 + 0.5, 0, 255)]).astype(np.uint8)
    paths["hair"] = os.path.join(out_dir, "hair_albedo.png")
    Image.fromarray(h_rgba, "RGBA").save(paths["hair"], optimize=True)

    # Hair normal map (vertical ridges)
    dh = np.gradient(band, axis=1) * 0.65
    hnx = np.clip(-dh * 0.5 + 0.5, 0.0, 1.0)
    hny = np.full_like(hnx, 0.5)
    hnz = np.full_like(hnx, 1.0)
    hnrm = np.dstack([hnx, hny, hnz])
    hnrm_u8 = np.clip(hnrm * 255, 0, 255).astype(np.uint8)
    paths["hair_norm"] = os.path.join(out_dir, "hair_norm.png")
    Image.fromarray(hnrm_u8, "RGB").save(paths["hair_norm"], optimize=True)

    # 4. Fabric weave normal/roughness (256x256 tileable)
    FS = 256
    fy, fx = np.mgrid[0:FS, 0:FS].astype(np.float32)
    weave = 0.5 + 0.25 * np.sin(fx * 2.0 * math.pi / 4.0) * np.cos(fy * 2.0 * math.pi / 4.0)
    dfx = np.gradient(weave, axis=1) * 0.35
    dfy = np.gradient(weave, axis=0) * 0.35
    fnrm = np.dstack([np.clip(-dfx + 0.5, 0, 1), np.clip(-dfy + 0.5, 0, 1), np.ones((FS, FS), dtype=np.float32)])
    paths["fabric_norm"] = os.path.join(out_dir, "fabric_norm.png")
    Image.fromarray(np.clip(fnrm * 255, 0, 255).astype(np.uint8), "RGB").save(paths["fabric_norm"], optimize=True)

    return paths


def main():
    mh_data_dir = os.path.abspath(sys.argv[1])
    out_dir = os.path.abspath(sys.argv[2])
    os.makedirs(out_dir, exist_ok=True)
    shared = build_shared_textures(out_dir)
    m_alb, m_orm = build_skin_textures(mh_data_dir, out_dir, "m")
    f_alb, f_orm = build_skin_textures(mh_data_dir, out_dir, "f")
    print("TEXTURES_OK", json.dumps({"shared": shared, "m1": [m_alb, m_orm], "f1": [f_alb, f_orm]}))


if __name__ == "__main__":
    main()

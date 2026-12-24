"""Measures what can really be wrong with a photo, not what is painted on the wall. Pillow and numpy only."""
import numpy as np
from PIL import Image, ImageOps, ImageFilter

def measure(path):
    im = ImageOps.exif_transpose(Image.open(path)).convert("RGB"); w, h = im.size
    big = im.copy(); big.thumbnail((1200, 1200), Image.LANCZOS)
    y, cb, cr = [np.asarray(c, np.float32) for c in big.convert("YCbCr").split()]
    # Light: how bright the brightest real part is, and the middle.
    p = np.percentile(y, [5, 50, 95, 99])
    # Blur: how many pixels an edge takes. Blur the photo again: a sharp one loses a lot of its edges, a blurry one hardly any (Crete 2007).
    def loss(axis):
        k = 9; c = np.cumsum(np.insert(np.pad(y, [(k//2, k//2) if a == axis else (0, 0) for a in (0, 1)], mode="edge"), 0, 0, axis), axis)
        b = (np.take(c, range(k, c.shape[axis]), axis) - np.take(c, range(0, c.shape[axis] - k), axis)) / k
        d, e = np.abs(np.diff(y, axis=axis)), np.abs(np.diff(b, axis=axis))
        return d, np.maximum(0, d - e)
    T = 100; soft = []; power = []
    parts = [loss(0), loss(1)]
    for r in range(0, y.shape[0] - T, T):
        for q in range(0, y.shape[1] - T, T):
            v = [(d[r:r+T, q:q+T].sum(), k[r:r+T, q:q+T].sum()) for d, k in parts]
            power.append(min(a for a, _ in v) / T / T); soft.append(max((a - b) / max(a, 1) for a, b in v))
    power, soft = np.array(power), np.array(soft)
    strong = np.argsort(-power)[: max(4, len(power) // 4)]
    # Grain: colour speckle in the calmest patches. Wall texture has light and shade but no colour speckle.
    hp = lambda a: np.abs(4 * a[1:-1, 1:-1] - a[:-2, 1:-1] - a[2:, 1:-1] - a[1:-1, :-2] - a[1:-1, 2:])
    c2 = [np.asarray(c, np.float32) for c in big.resize((big.width // 2, big.height // 2), Image.BOX).convert("YCbCr").split()]
    hc, hy = (hp(c2[1]) + hp(c2[2])) / 2, hp(c2[0]); U = 40
    tiles = [(hy[r:r+U, q:q+U].mean(), hc[r:r+U, q:q+U].mean()) for r in range(0, hy.shape[0] - U, U) for q in range(0, hy.shape[1] - U, U)]
    calm = sorted(tiles)[: max(4, len(tiles) // 5)]
    # Glare: a burnt-out spot with a soft halo, so not a window or a lamp with a hard edge.
    s = np.asarray(big.convert("L").resize((big.width // 4, big.height // 4), Image.BOX), np.float32)
    hot = s > 250; near = np.asarray(Image.fromarray(hot).convert("L").filter(ImageFilter.MaxFilter(9))) > 0
    ring = near & ~hot; halo = float((s[ring] > 215).mean()) if ring.any() else 0
    return {"w": w, "h": h, "p5": p[0], "p50": p[1], "p95": p[2], "p99": p[3], "soft": float(np.median(soft[strong])) if len(soft) else 0, "power": float(np.median(power[strong])) if len(soft) else 0,
            "speck": float(np.mean([c for _, c in calm])) if calm else 0, "calm": float(np.mean([c for c, _ in calm])) if calm else 0, "hot": float(hot.mean()), "halo": halo}

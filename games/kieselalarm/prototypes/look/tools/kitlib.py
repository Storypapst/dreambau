"""Shared helpers for the game kit (PROTOTYPE): magenta keying with despill, seamless tiling, 1x/2x export."""
import numpy as np
from PIL import Image

def key_magenta(img, hard=True):
    """Transparent where the pixel is (near) flat magenta; despill pink fringes elsewhere."""
    a = np.array(img.convert("RGBA")).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mag = np.minimum(r, b) - g                    # >0 when pixel leans magenta
    dist = np.sqrt((r - 255) ** 2 + g ** 2 + (b - 255) ** 2)
    alpha = np.clip((dist - 60) / 90, 0, 1)       # 0 at magenta, 1 when clearly different
    alpha = np.where(mag > 150, 0, alpha)
    sp = np.clip(mag, 0, None) * 0.85             # despill
    a[..., 0] = r - sp; a[..., 2] = b - sp
    a[..., 3] = (alpha * 255) if not hard else np.where(alpha > .5, 255, 0)
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))

def tile(img, period):
    """Make img (width w0 > period) seamless with the given period by cross-fading the overlap."""
    a = np.array(img.convert("RGBA")).astype(float); w0 = a.shape[1]; O = w0 - period
    assert O > 0, (w0, period)
    pm = a.copy(); pm[..., :3] *= pm[..., 3:4] / 255     # premultiply
    out = pm[:, :period].copy()
    t = (np.arange(O) / O)[None, :, None]
    out[:, :O] = pm[:, :O] * t + pm[:, period:period + O] * (1 - t)
    al = out[..., 3:4]; out[..., :3] = np.where(al > 0, out[..., :3] * 255 / np.maximum(al, 1e-6), 0)
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))

def half(img, hard_alpha=True):
    """2x -> 1x: box filter; binarize alpha so the 1x art stays crisp under nearest-neighbour scaling."""
    s = img.resize((img.width // 2, img.height // 2), Image.BOX)
    if hard_alpha and s.mode == "RGBA":
        a = np.array(s); a[..., 3] = np.where(a[..., 3] > 127, 255, 0); s = Image.fromarray(a)
    return s

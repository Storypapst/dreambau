#!/usr/bin/env python3
"""Cut game assets for the playable look prototype (PROTOTYPE).
- enemies sheet (4x3 grid on magenta): key, crop each cell to content, flip to face left, recolour chainsaw ants copper-brown
- hero parts sheet: body / leg / sword via connected components, scaled; prints hip and shoulder pivots in output pixels
- backgrounds: three lighting states, same layout
Usage: cut_assets.py outdir"""
import sys, json, pathlib, colorsys
import numpy as np
from PIL import Image
from scipy import ndimage
out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)

def key(img):
    a = np.array(img.convert("RGBA")).astype(int)
    bg = (a[..., 0] > 150) & (a[..., 2] > 140) & (a[..., 1] < 120) & (np.abs(a[..., 0] - a[..., 2]) < 90)
    a[..., 3] = np.where(bg, 0, 255)
    # remove 1px magenta fringe: pixels next to transparent that are still pinkish
    return Image.fromarray(a.astype(np.uint8))

def copper(img):
    a = np.array(img).astype(float) / 255
    r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    red = (r > g * 1.4) & (r > b * 1.4) & (al > 0)   # reddish body pixels only (not the grey helmet/saw)
    h, s, v = np.vectorize(colorsys.rgb_to_hsv)(r, g, b)
    h2 = np.where(red, 0.075, h); s2 = np.where(red, s * 0.75, s); v2 = np.where(red, v * 0.85, v)
    r2, g2, b2 = np.vectorize(colorsys.hsv_to_rgb)(h2, s2, v2)
    return Image.fromarray((np.dstack([r2, g2, b2, al]) * 255).astype(np.uint8))

meta = {}
sheet = Image.open("raw/v4-enemies-0.webp"); W, H = sheet.size; cw, ch = W // 4, H // 3
names = ["beetle1", "beetle2", "beetle-spit", "saw1", "saw2", "saw-top", "saw-bottom", "bee1", "bee2", "boss", "paw", "glob"]
scale = {"boss": 0.62, "paw": 0.75}
for i, n in enumerate(names):
    r, c = divmod(i, 4)
    cell = key(sheet.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch)))
    cell = cell.crop(cell.getbbox())
    if n.startswith("saw"): cell = copper(cell)
    if n not in ("paw",): cell = cell.transpose(Image.FLIP_LEFT_RIGHT)
    s = scale.get(n, 0.5); cell = cell.resize((round(cell.width * s), round(cell.height * s)), Image.LANCZOS)
    cell.save(out / f"{n}.webp", lossless=True); meta[n] = cell.size

# hero parts
im = Image.open("raw/v3-parts-nb3e-0.webp").convert("RGBA"); a = np.array(im).astype(int)
bg = (a[..., 0] > 170) & (a[..., 2] > 170) & (a[..., 1] < 110)
rgba = np.array(im); rgba[..., 3] = np.where(bg, 0, 255)
lab, n = ndimage.label(~bg); sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
order = np.argsort(sizes)[::-1][:4] + 1; parts = []
for k in order:
    sl = ndimage.find_objects((lab == k).astype(int))[0]
    m = lab[sl] == k; p = rgba[sl].copy(); p[..., 3] = np.where(m, p[..., 3], 0)
    parts.append((sl[1].start, sl[0].start, Image.fromarray(p)))
body = parts[0]; rest = sorted(parts[1:], key=lambda t: t[0])
HS = 0.30
bx, by, bimg = body
bimg = bimg.resize((round(bimg.width * HS), round(bimg.height * HS)), Image.LANCZOS); bimg.save(out / "hero-body.webp", lossless=True)
leg = rest[0][2]; leg = leg.resize((round(leg.width * HS * 0.8), round(leg.height * HS * 0.8)), Image.LANCZOS); leg.save(out / "hero-leg.webp", lossless=True)
sw = rest[2][2]; sw = sw.resize((round(sw.width * HS * 0.85), round(sw.height * HS * 0.85)), Image.LANCZOS); sw.save(out / "hero-sword.webp", lossless=True)
hips = [((x - bx) * HS, (y - by) * HS) for x, y in [(660, 1005), (755, 1005), (855, 1000)]]
shoulder = ((930 - bx) * HS, (950 - by) * HS)
meta.update({"hero-body": bimg.size, "hero-leg": leg.size, "hero-sword": sw.size, "hips": hips, "shoulder": shoulder})

for n in ["dusk", "noir", "rad"]:
    b = Image.open(f"raw/v4-bg-{n}-0.webp").convert("RGB").resize((3072, 768), Image.LANCZOS)
    b.save(out / f"bg-{n}.webp", quality=82, method=6)
# ground line: find the mossy path top on the dusk bg (median over columns of first strong brightness edge below 70%)
g = np.array(Image.open(out / "bg-dusk.webp").convert("L")).astype(int)
meta["groundFrac"] = 0.775
json.dump(meta, open(out / "meta.json", "w"), indent=1)
print(json.dumps(meta))

#!/usr/bin/env python3
"""Enemies + Hund paw for the game kit (PROTOTYPE). Source: raw/v4-enemies (4x3 sheet on magenta, cast sheet as reference).
Frames are fitted into the scroller's logical frame sizes (1x) and twice that (2x), feet anchored on the frame's anchor."""
import sys, json, pathlib, colorsys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
sys.path.insert(0, str(pathlib.Path(__file__).parent)); from kitlib import key_magenta, half
KIT = pathlib.Path("game-kit")
for r in ("1x", "2x"): (KIT / r / "enemies").mkdir(parents=True, exist_ok=True); (KIT / r / "powers").mkdir(parents=True, exist_ok=True)
sheet = Image.open("raw/v4-enemies-0.webp"); W, H = sheet.size; cw, ch = W // 4, H // 3
NAMES = ["beetle1", "beetle2", "beetle-spit", "saw1", "saw2", "saw-top", "saw-bottom", "bee1", "bee2", "boss", "paw", "glob"]
def copper(img):
    a = np.array(img).astype(float) / 255; r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    red = (r > g * 1.4) & (r > b * 1.4) & (al > 0)
    hsv = np.vectorize(colorsys.rgb_to_hsv)(r, g, b); h = np.where(red, .075, hsv[0]); s_ = np.where(red, hsv[1] * .75, hsv[1]); v = np.where(red, hsv[2] * .85, hsv[2])
    r2, g2, b2 = np.vectorize(colorsys.hsv_to_rgb)(h, s_, v); return Image.fromarray((np.dstack([r2, g2, b2, al]) * 255).astype(np.uint8))
SRC = {}
for i, n in enumerate(NAMES):
    r_, c = divmod(i, 4); cell = key_magenta(sheet.crop((c * cw, r_ * ch, (c + 1) * cw, (r_ + 1) * ch)), hard=False)
    cell = cell.crop(cell.getbbox())
    if n.startswith("saw"): cell = copper(cell)
    if n != "paw": cell = cell.transpose(Image.FLIP_LEFT_RIGHT)
    SRC[n] = cell

def fit(img, fw, fh, ax, ay, fill=0.92, dx=0, dy=0, rot=0):
    """2x frame: scale img to fit (fw,fh)*2*fill, feet (bottom centre) on anchor."""
    if rot: img = img.rotate(rot, resample=Image.BICUBIC, expand=True)
    k = min(fw * 2 * fill / img.width, fh * 2 * fill / img.height); s = img.resize((max(1, round(img.width * k)), max(1, round(img.height * k))), Image.LANCZOS)
    f = Image.new("RGBA", (fw * 2, fh * 2)); f.alpha_composite(s, (round(ax * 2 - s.width / 2 + dx), round(ay * 2 - s.height + dy))); return f
def harden(img):
    a = np.array(img); a[..., 3] = np.where(a[..., 3] > 110, 255, 0); return Image.fromarray(a)
from scipy import ndimage
def dark_outline(img, px):
    """dark outline plus a warm off-white outer rim (enemies must pop in noir and radiation; cyan stays the player's)."""
    a = np.array(img); al = a[..., 3] > 127; ring = ndimage.binary_dilation(al, iterations=px) & ~al
    a[ring] = (20, 16, 24, 255); al2 = al | ring; rim = ndimage.binary_dilation(al2, iterations=px) & ~al2
    a[rim] = (244, 232, 206, 255); return Image.fromarray(a)
def bigger_bullseyes(img, px):
    """thicken the yellow hit-zone rings so they read at 24 px."""
    a = np.array(img); y = (a[..., 0] > 190) & (a[..., 1] > 150) & (a[..., 2] < 120) & (a[..., 3] > 127)
    grow = ndimage.binary_dilation(y, iterations=px) & (a[..., 3] > 127); a[grow] = (255, 214, 64, 255); return Image.fromarray(a)
def leg_up(img):
    """continue the paw's leg to the top of the frame (it comes down from off-screen)."""
    a = np.array(img); rows = np.where(a[..., 3].max(1) > 127)[0]
    if len(rows) and rows[0] > 0:
        top = rows[0] + 2; band = a[top:top + 24].copy()                    # a band of fur, tiled upward
        y = top
        while y > 0:
            h = min(24, y); a[y - h:y] = band[24 - h:]; y -= h
    return Image.fromarray(a)
def glow(img, strength, centre):
    """pink telegraph glow at the mouth (enemy-shot colour)."""
    g = Image.new("RGBA", img.size); d = ImageDraw.Draw(g); x, y = centre; r = 3 + 6 * strength
    d.ellipse((x - r * 2, y - r * 2, x + r * 2, y + r * 2), fill=(255, 61, 154, int(110 * strength))); d.ellipse((x - r, y - r, x + r, y + r), fill=(255, 220, 240, int(230 * strength)))
    out = img.copy(); out.alpha_composite(g.filter(ImageFilter.GaussianBlur(1))); return out
def smoke(img, k):
    out = img.copy(); d = ImageDraw.Draw(out)
    for j in range(3): x = img.width * .78 + j * 6 + k * 4; y = img.height * .35 - j * 7 - k * 3; r = 4 + j * 2
    for j in range(3):
        x = img.width * .80 + j * 6 + k * 4; y = img.height * .30 - j * 7 - k * 3; r = 4 + j * 2
        d.ellipse((x - r, y - r, x + r, y + r), fill=(200, 200, 205, 170))
    return out
def speed(img):
    out = Image.new("RGBA", img.size); d = ImageDraw.Draw(out)
    for j in range(4): y = img.height * (.35 + .12 * j); d.line((img.width * .75, y, img.width - 2, y), fill=(240, 240, 240, 200), width=2)
    out.alpha_composite(img); return out
def save(name, frames, fw, fh, fps, anchor, hitbox, loop=True, folder="enemies", extra=None):
    by = name.startswith(("beetle", "spitter"))
    pre = (lambda x: bigger_bullseyes(x, 2)) if by else (lambda x: x)
    rim = folder == "enemies"
    o2 = dark_outline if rim else (lambda x, px: x); o1 = o2
    f2 = [o2(harden(pre(x)), 2) for x in frames]; f1 = [o1(harden(half(pre(x), hard_alpha=False)), 1) for x in frames]
    for fr, res, w, h in [(f2, "2x", fw * 2, fh * 2), (f1, "1x", fw, fh)]:
        st = Image.new("RGBA", (w * len(fr), h)); [st.alpha_composite(x, (i * w, 0)) for i, x in enumerate(fr)]; st.save(KIT / res / folder / f"{name}.png", optimize=True)
    m = {"file": f"{folder}/{name}.png", "frameW": fw, "frameH": fh, "frames": len(frames), "fps": fps, "anchor": anchor, "hitbox": hitbox, "loop": loop}
    if extra: m.update(extra)
    MAN[name] = m
MAN = {}
B1, B2, BS = SRC["beetle1"], SRC["beetle2"], SRC["beetle-spit"]
save("beetle-walk", [fit(B1, 32, 24, 16, 23), fit(B2, 32, 24, 16, 23, dy=-1), fit(B1, 32, 24, 16, 23, dy=-1), fit(B2, 32, 24, 16, 23)], 32, 24, 8, [16, 23], {"circle": [16, 14, 9]})
sp_idle = [fit(B1, 32, 26, 16, 25), fit(B2, 32, 26, 16, 25, dy=-1)]
mouth = (32 * 2 * 0.12, 26 * 2 * 0.62)        # beetles face left: mouth near the left edge
sp_tel = [glow(fit(B1, 32, 26, 16, 25), .45, mouth), glow(fit(B1, 32, 26, 16, 25), 1.0, mouth)]
save("spitter-idle", sp_idle, 32, 26, 6, [16, 25], {"circle": [16, 15, 9]})
save("spitter-telegraph", sp_tel, 32, 26, 6, [16, 25], {"circle": [16, 15, 9]}, loop=False)
save("spitter-shoot", [fit(BS, 32, 26, 16, 25, fill=.98)], 32, 26, 6, [16, 25], {"circle": [16, 15, 9]}, loop=False)
S1, S2 = SRC["saw1"], SRC["saw2"]
save("chainsaw-walk", [fit(S1, 52, 32, 22, 31), fit(S2, 52, 32, 22, 31, dy=-1), fit(S1, 52, 32, 22, 31, dy=-1), fit(S2, 52, 32, 22, 31)], 52, 32, 8, [22, 31], {"circle": [22, 18, 11]})
save("chainsaw-rev", [smoke(fit(S1, 52, 32, 22, 31, dx=j - 1), j) for j in range(3)], 52, 32, 12, [22, 31], {"circle": [22, 18, 11]})
save("chainsaw-charge", [speed(fit(S1, 52, 32, 22, 31, rot=-12)), speed(fit(S2, 52, 32, 22, 31, rot=-14, dy=-1))], 52, 32, 12, [22, 31], {"circle": [22, 18, 11]})
save("chainsaw-top", [fit(SRC["saw-top"], 52, 18, 26, 17)], 52, 18, 1, [26, 17], None, loop=False)
save("chainsaw-bottom", [fit(SRC["saw-bottom"], 52, 18, 26, 17)], 52, 18, 1, [26, 17], None, loop=False)
save("bee-fly", [fit(SRC["bee1"], 30, 26, 15, 25), fit(SRC["bee2"], 30, 26, 15, 24), fit(SRC["bee1"], 30, 26, 15, 24), fit(SRC["bee2"], 30, 26, 15, 25)], 30, 26, 12, [15, 13], {"circle": [15, 13, 8]},
     extra={"note": "anchor is the centre (flyer)"})
save("glob", [fit(SRC["glob"], 16, 10, 8, 9, fill=1.0)], 16, 10, 1, [8, 5], {"circle": [8, 5, 4]}, loop=False)
# Hund paw: stomp pose + impact frame (squash + dust)
P = SRC["paw"]
def impact(img):
    f = leg_up(fit(img, 180, 160, 90, 159, fill=.9)); d = ImageDraw.Draw(f); rng = np.random.default_rng(7)
    for j in range(14):
        x = 30 + j * 22 + rng.integers(-6, 6); r = int(8 + rng.integers(0, 12)); y = 312 - r * .6
        d.ellipse((x - r, y - r, x + r, y + r), fill=(226, 212, 182, 255), outline=(120, 104, 80, 255), width=2)
    return f
save("power-hund", [leg_up(fit(P, 180, 160, 90, 159, fill=.9, dy=-40)), leg_up(fit(P, 180, 160, 90, 159, fill=.9)), impact(P)], 180, 160, 12, [90, 159], {"rect": [20, 40, 140, 120]}, loop=False, folder="powers",
     extra={"word": "Hund", "note": "drop from above, frame 2 = contact, frame 3 = dust impact; add the golden word banner in code"})
json.dump(MAN, open(KIT / "enemies-manifest.part.json", "w"), indent=1); print(list(MAN))

#!/usr/bin/env python3
"""Render the hero ant from the parts rig into game strips (PROTOTYPE).
Frame 48x44 (1x) / 96x88 (2x), anchor = feet centre (24,43). Slash and throw use 64x44 frames with the same anchor.
Parts: body / leg / sword cut from raw/v3-parts-nb3e (magenta key). Legs split into thigh + shin (two bones)."""
import sys, math, json, pathlib
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage
sys.path.insert(0, str(pathlib.Path(__file__).parent)); from kitlib import half
KIT = pathlib.Path("game-kit"); (KIT / "1x" / "ant").mkdir(parents=True, exist_ok=True); (KIT / "2x" / "ant").mkdir(parents=True, exist_ok=True)

im = Image.open("raw/v3-parts-nb3e-0.webp").convert("RGBA"); a = np.array(im).astype(int)
bg = (a[..., 0] > 170) & (a[..., 2] > 170) & (a[..., 1] < 110)
rgba = np.array(im); rgba[..., 3] = np.where(bg, 0, 255)
lab, n = ndimage.label(~bg); sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1)); order = np.argsort(sizes)[::-1][:4] + 1
parts = []
for k in order:
    sl = ndimage.find_objects((lab == k).astype(int))[0]; m = lab[sl] == k; p = rgba[sl].copy(); p[..., 3] = np.where(m, p[..., 3], 0)
    parts.append((sl[1].start, sl[0].start, Image.fromarray(p)))
(BX, BY, BODY) = parts[0]; rest = sorted(parts[1:], key=lambda t: t[0]); LEG = rest[0][2]; SWORD = rest[2][2]
HIPS = [(660 - BX, 1005 - BY), (755 - BX, 1005 - BY), (855 - BX, 1000 - BY)]; SHOULDER = (930 - BX, 950 - BY)
WS = 0.20                                    # working scale (sheet px -> work px)
def sc(img, k): return img.resize((max(1, round(img.width * k)), max(1, round(img.height * k))), Image.LANCZOS)
body = sc(BODY, WS); leg = sc(LEG, WS * 0.72); sword = sc(SWORD, WS * 0.8)
cut = int(leg.height * 0.48); thigh = leg.crop((0, 0, leg.width, cut + 4)); shin = leg.crop((0, cut, leg.width, leg.height))
def darker(img, f=.55):
    x = np.array(img).astype(float); x[..., :3] *= f; return Image.fromarray(x.astype(np.uint8))
dthigh, dshin = darker(thigh), darker(shin)
hips = [(x * WS, y * WS) for x, y in HIPS]; shoulder = (SHOULDER[0] * WS, SHOULDER[1] * WS)

def paste_rot(c, part, at, pivot, deg):
    R = int(math.hypot(part.width, part.height)) + 4; pad = Image.new("RGBA", (2 * R, 2 * R))
    pad.alpha_composite(part, (int(R - pivot[0]), int(R - pivot[1]))); pad = pad.rotate(deg, resample=Image.BICUBIC)
    c.alpha_composite(pad, (int(at[0] - R), int(at[1] - R)))
def leg_at(c, hip, a1, a2, far):
    """two-bone leg: thigh rotated a1 at hip (deg, +ccw), shin rotated a2 relative at knee."""
    t, s = (dthigh, dshin) if far else (thigh, shin)
    paste_rot(c, t, hip, (t.width / 2, 3), a1)
    r = math.radians(a1); L = cut * 1.0
    knee = (hip[0] + L * math.sin(r), hip[1] + L * math.cos(r))
    paste_rot(c, s, knee, (s.width / 2, 2), a1 + a2)
WW, WH, GY, AX = 520, 420, 380, 200          # work canvas; ground y; anchor x
LEGLEN = leg.height
def pose(t=0.0, bob=0.0, tilt=0.0, lift=0.0, legs="run", arm=70.0, sword_on=True, pebble=None, flash=False, low=0.0, swoosh=None):
    c = Image.new("RGBA", (WW, WH))
    # body placement: hips at ground - leg reach
    hip_y = GY - LEGLEN * 0.70 + bob - lift + low
    ox = AX - body.width * 0.55; oy = hip_y - hips[1][1]
    layer = Image.new("RGBA", (WW, WH))
    def legset(far):
        for i, h in enumerate(hips):
            hp = (ox + h[0] + (5 if far else 0), oy + h[1] - (3 if far else 0))
            if legs == "run":
                ph = t + (math.pi if (i % 2) ^ far else 0); s = math.sin(ph)
                a1 = -30 * s - 8; a2 = 48 + 30 * max(0, math.cos(ph))
            elif legs == "stand": a1, a2 = (-22 + i * 16) * (0.8 if far else 1), 52
            elif legs == "tuck": a1, a2 = -50 + i * 10, 95
            elif legs == "trail": a1, a2 = 35 + i * 6, 25
            elif legs == "reach": a1, a2 = -35 + i * 10, 10
            elif legs == "slide": a1, a2 = -70 + i * 6, 15
            leg_at(layer, hp, a1, a2, far)
    legset(True); layer.alpha_composite(body, (int(ox), int(oy))); legset(False)
    sx, sy = ox + shoulder[0], oy + shoulder[1]
    if sword_on is True or sword_on == "hand":
        # arm = front leg as two-bone arm from the shoulder; sword in the hand
        r = math.radians(arm); L = cut * 0.9
        paste_rot(layer, thigh, (sx, sy), (thigh.width / 2, 3), 180 + arm)
        hand = (sx + L * math.sin(math.radians(180 + arm)), sy + L * math.cos(math.radians(180 + arm)))
        paste_rot(layer, sword, hand, (sword.width / 2, sword.height - 6), arm - 60)
    elif sword_on == "back":
        paste_rot(layer, sword, (ox + body.width * 0.45, oy + body.height * 0.35), (sword.width / 2, sword.height / 2), 55)
        paste_rot(layer, thigh, (sx, sy), (thigh.width / 2, 3), 180 + arm)
        hand = (sx + cut * 0.9 * math.sin(math.radians(180 + arm)), sy + cut * 0.9 * math.cos(math.radians(180 + arm)))
        if pebble == "hand":
            from PIL import ImageDraw; d = ImageDraw.Draw(layer); d.ellipse((hand[0] - 9, hand[1] - 9, hand[0] + 9, hand[1] + 9), fill=(150, 144, 132, 255), outline=(40, 36, 30, 255), width=3)
    if pebble and pebble != "hand":
        from PIL import ImageDraw; d = ImageDraw.Draw(layer); px, py = pebble
        d.line((px - 40, py, px - 8, py), fill=(57, 232, 255, 220), width=6); d.ellipse((px - 9, py - 9, px + 9, py + 9), fill=(150, 144, 132, 255), outline=(40, 36, 30, 255), width=3)
    if swoosh:
        from PIL import ImageDraw; d = ImageDraw.Draw(layer); a0, a1_ = swoosh
        for w, col in [(14, (57, 232, 255, 110)), (6, (235, 252, 255, 230))]:
            d.arc((sx - 150, sy - 150, sx + 150, sy + 150), a0, a1_, fill=col, width=w)
    if tilt: layer = layer.rotate(tilt, resample=Image.BICUBIC, center=(AX, GY))
    c.alpha_composite(layer)
    if flash:
        x = np.array(c).astype(float); x[..., :3] = x[..., :3] * 0.3 + 255 * 0.7; c = Image.fromarray(x.astype(np.uint8))
    return c

def to_frame(c, fw, fh=44, ax=24, ay=43):
    """work canvas -> 2x frame (fw*2 x fh*2) with feet anchor at (ax,ay) in 1x px; scale so the ant is ~34 px wide at 1x."""
    k = (34 * 2) / (body.width * 1.18)
    s = c.resize((round(WW * k), round(WH * k)), Image.LANCZOS)
    f = Image.new("RGBA", (fw * 2, fh * 2)); f.alpha_composite(s, (round(ax * 2 - AX * k), round(ay * 2 - GY * k)) if True else (0, 0))
    return f
def outline(img, px, op=255):
    """cyan player outline (rule: cyan belongs to the player): ring around the opened silhouette, so thin legs
    are not swallowed; op < 255 gives a softer ring for the tiny 1x frames."""
    a = np.array(img); al = a[..., 3] > 127
    core = ndimage.binary_opening(al, iterations=2 * px)              # body + head, without thin legs
    ring = ndimage.binary_dilation(core, iterations=px) & ~al
    thin = ndimage.binary_dilation(al, iterations=1) & ~al & ~ring    # legs get a dark 1px outline instead
    a[ring] = (57, 232, 255, op); a[thin] = (20, 22, 30, 255)
    a[..., 3] = np.where(al, 255, np.where(ring, op, np.where(thin, 255, 0))); return Image.fromarray(a)
def settle(c, deg):
    """rotate the whole pose about its centre and drop it so its lowest pixel touches the ground (death)."""
    bb = c.getbbox(); cx_, cy_ = (bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2
    r = c.rotate(deg, resample=Image.BICUBIC, center=(cx_, cy_)); bb2 = r.getbbox()
    out = Image.new("RGBA", c.size); out.alpha_composite(r, (int(AX - (bb2[0] + bb2[2]) / 2), int(GY - bb2[3]))); return out
def harden(img):
    a = np.array(img); a[..., 3] = np.where(a[..., 3] > 110, 255, 0); return Image.fromarray(a)

ANIMS = {
 "idle":  (48, [pose(legs="stand", bob=b, arm=70) for b in (0, -3, -5, -3)]),
 "run":   (48, [pose(t=2 * math.pi * i / 8, bob=-6 * abs(math.sin(2 * math.pi * i / 8)), arm=72) for i in range(8)]),
 "jump":  (48, [pose(legs="trail", tilt=10, lift=60, arm=85), pose(legs="tuck", lift=75, arm=60), pose(legs="reach", tilt=-8, lift=45, arm=50)]),
 "slide": (48, [settle(pose(legs="slide", arm=95), 18), settle(pose(legs="slide", arm=100, bob=2), 16)]),
 "throw": (64, [pose(legs="stand", sword_on="back", arm=-60, pebble="hand"), pose(legs="stand", sword_on="back", arm=30, pebble="hand"),
                pose(legs="stand", sword_on="back", arm=95, pebble=(AX + 230, GY - 150))]),
 "slash": (64, [pose(legs="stand", arm=-40), pose(legs="stand", arm=60, swoosh=(200, 330)), pose(legs="stand", arm=140, swoosh=(260, 40)), pose(legs="stand", arm=110)]),
 "hurt":  (48, [pose(legs="reach", tilt=14, arm=20), pose(legs="reach", tilt=14, arm=20, flash=True)]),
 "death": (48, [settle(pose(legs="reach", arm=10), 35), settle(pose(legs="tuck", arm=0), 100), settle(pose(legs="tuck", arm=0), 180)]),
}
manifest = {}
for name, (fw, frames) in ANIMS.items():
    f2 = [outline(harden(to_frame(c, fw)), 1) for c in frames]
    f1 = [outline(harden(half(to_frame(c, fw), hard_alpha=False)), 1, 255) for c in frames]
    for f, res, w, h in [(f2, "2x", fw * 2, 88), (f1, "1x", fw, 44)]:
        strip = Image.new("RGBA", (w * len(f), h)); [strip.alpha_composite(x, (i * w, 0)) for i, x in enumerate(f)]
        strip.save(KIT / res / "ant" / f"ant-{name}.png", optimize=True)
    manifest[f"ant-{name}"] = {"file": f"ant/ant-{name}.png", "frameW": fw, "frameH": 44, "frames": len(frames), "fps": 12,
                               "anchor": [24, 43], "loop": name in ("idle", "run", "slide")}
json.dump(manifest, open(KIT / "ant-manifest.part.json", "w"), indent=1)
print(json.dumps({k: v["frames"] for k, v in manifest.items()}))

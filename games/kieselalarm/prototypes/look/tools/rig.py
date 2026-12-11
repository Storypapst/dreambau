#!/usr/bin/env python3
"""PROTOTYPE cut-out rig: cut the ant's body, a leg and the sword out of an AI parts sheet (magenta key),
then animate procedurally: 6 legs in an ant tripod gait, body bob, a front leg as 'arm' that swings the sword.
Writes sprites/rig-run.gif and sprites/rig-run-swing.gif (pixel-snapped) plus a strip PNG of each.
Usage: rig.py parts_sheet.png outdir"""
import sys, math, pathlib
import numpy as np
from PIL import Image
from scipy import ndimage

src, out = sys.argv[1], pathlib.Path(sys.argv[2]); out.mkdir(exist_ok=True)
im = Image.open(src).convert("RGBA"); a = np.array(im).astype(int)
bg = (a[..., 0] > 170) & (a[..., 2] > 170) & (a[..., 1] < 110)
alpha = np.where(bg, 0, 255).astype(np.uint8); rgba = np.array(im); rgba[..., 3] = alpha
lab, n = ndimage.label(~bg)
sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1)); order = np.argsort(sizes)[::-1][:4] + 1
parts = []
for k in order:
    sl = ndimage.find_objects((lab == k).astype(int))[0]
    m = (lab[sl] == k); p = rgba[sl].copy(); p[..., 3] = np.where(m, p[..., 3], 0)
    parts.append((sl[1].start, sl[0].start, Image.fromarray(p)))
body = parts[0]                                   # largest
rest = sorted(parts[1:], key=lambda t: t[0])      # by x: leg, leg, sword
leg = rest[0][2]; sword = rest[2][2]
bx, by, bimg = body
SCALE_LEG = 0.78
leg = leg.resize((round(leg.width * SCALE_LEG), round(leg.height * SCALE_LEG)), Image.LANCZOS)
far_leg = Image.fromarray(np.array(leg)); fa = np.array(far_leg).astype(float); fa[..., :3] *= 0.6; far_leg = Image.fromarray(fa.astype(np.uint8))
# hip sockets measured on the sheet (full-res coords), converted to body-local
HIPS = [(660, 1005), (755, 1005), (855, 1000)]
SHOULDER = (930, 950)

def place_rot(canvas, part, pivot_xy, pivot_in_part, deg, sy=1.0):
    """Paste part rotated by deg (counter-clockwise) about pivot_in_part, landing on pivot_xy."""
    if sy != 1.0: part = part.resize((part.width, max(1, round(part.height * sy))), Image.LANCZOS); pivot_in_part = (pivot_in_part[0], pivot_in_part[1] * sy)
    R = int(math.hypot(part.width, part.height)) + 4
    pad = Image.new("RGBA", (2 * R, 2 * R), (0, 0, 0, 0))
    pad.alpha_composite(part, (int(R - pivot_in_part[0]), int(R - pivot_in_part[1])))
    pad = pad.rotate(deg, resample=Image.BICUBIC)
    canvas.alpha_composite(pad, (int(pivot_xy[0] - R), int(pivot_xy[1] - R)))

W, H = 2700, 1800; OX, OY = 300, 100   # where the body's sheet origin lands on the canvas
def frame(t, arm_deg):
    c = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    bob = -14 * abs(math.sin(t))                      # body rises twice per cycle
    hip = lambda h, dx=0, dy=0: (h[0] - bx + OX + bx + dx, h[1] + OY + bob + dy)
    def legs(img, phases, dx, dy):
        for h, ph in zip(HIPS, phases):
            s = math.sin(t + ph); swing = 30 * s
            lift = 0.86 if math.cos(t + ph) > 0 else 1.0   # forward-swinging legs are lifted
            place_rot(c, img, hip(h, dx, dy), (img.width / 2, 8), swing, lift)
    legs(far_leg, [math.pi, 0, math.pi], 22, -18)         # far side, behind the body
    c.alpha_composite(bimg, (OX + bx - bx + bx - bx + bx, int(OY + by + bob)))  # body at its sheet position
    legs(leg, [0, math.pi, 0], 0, 0)                      # near side: tripod L1 R2 L3
    # arm = a near leg from the shoulder, sword at its foot
    sh = (SHOULDER[0] + OX, SHOULDER[1] + OY + bob)
    L = leg.height * 0.75
    rad = math.radians(arm_deg)
    hand = (sh[0] + L * math.sin(rad), sh[1] + L * math.cos(rad) * -1 * -1)
    hand = (sh[0] + L * math.sin(rad), sh[1] + L * math.cos(rad))
    place_rot(c, sword, hand, (sword.width / 2, sword.height - 30), -arm_deg + 180 - 150)
    place_rot(c, leg, sh, (leg.width / 2, 8), arm_deg, 0.75)
    return c

def snap(img, h=190):
    bb = img.getbbox()
    crop = img.crop((0, 0, W, H))
    small = crop.resize((round(W * h / H), h), Image.BOX)
    al = small.split()[3].point(lambda v: 255 if v > 110 else 0); small.putalpha(al)
    big = small.resize((small.width * 3, small.height * 3), Image.NEAREST)
    bgc = Image.new("RGBA", big.size, (60, 60, 70, 255)); bgc.alpha_composite(big)
    # ground line
    return bgc.convert("RGB")

def save(name, frames, ms):
    fr = [snap(f) for f in frames]
    # crop all frames to the union bbox of content
    fr[0].save(out / f"{name}.gif", save_all=True, append_images=fr[1:], duration=ms, loop=0)
    strip = Image.new("RGB", (fr[0].width * min(len(fr), 8), fr[0].height))
    for i, f in enumerate(fr[:8]): strip.paste(f, (i * f.width, 0))
    strip.save(out / f"{name}-strip.png")

N = 8
run = [frame(2 * math.pi * i / N, 40) for i in range(N)]
save("rig-run", run, 80)
swing_arm = [40, 40, 10, -40, -70, 60, 120, 140, 110, 80, 60, 40]   # idle, wind-up, strike, follow-through
swing = [frame(2 * math.pi * i / N, d) for i, d in enumerate(swing_arm)]
save("rig-run-swing", swing, 80)
print("ok", bimg.size, leg.size, sword.size)

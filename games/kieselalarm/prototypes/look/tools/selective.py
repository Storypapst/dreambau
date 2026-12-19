#!/usr/bin/env python3
"""Selective colour in code: grey everything, keep colour only inside soft ellipses (fractions of the frame), boost it there.
Usage: selective.py in out cx,cy,rx,ry [more ellipses]"""
import sys
import numpy as np
from PIL import Image, ImageFilter
src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGB"); a = np.array(im).astype(float); H, W = a.shape[:2]
lum = (a @ np.array([.3, .59, .11]))[..., None]
grey = np.clip((lum - 128) * 1.15 + 128, 0, 255).repeat(3, 2)
mask = Image.new("L", (W, H))
from PIL import ImageDraw
d = ImageDraw.Draw(mask)
for e in sys.argv[3:]:
    cx, cy, rx, ry = map(float, e.split(",")); d.ellipse(((cx - rx) * W, (cy - ry) * H, (cx + rx) * W, (cy + ry) * H), fill=255)
m = np.array(mask.filter(ImageFilter.GaussianBlur(8))).astype(float)[..., None] / 255
sat = lum + (a - lum) * 1.35
Image.fromarray(np.clip(grey * (1 - m) + sat * m, 0, 255).astype(np.uint8)).save(dst)

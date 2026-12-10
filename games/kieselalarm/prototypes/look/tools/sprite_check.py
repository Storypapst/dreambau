#!/usr/bin/env python3
"""Quantify a 4x6 sprite sheet: per row, mean pixel change between consecutive frames (motion) and sprite
bounding-box size spread (scale drift). Keys out the magenta-ish background. Usage: sprite_check.py sheet.png"""
import sys
from PIL import Image, ImageChops, ImageStat
im = Image.open(sys.argv[1]).convert("RGB"); W, H = im.size; cw, ch = W // 4, H // 6
def mask(c):
    px = c.load(); m = Image.new("L", c.size)
    mp = m.load()
    for y in range(c.height):
        for x in range(c.width):
            r, g, b = px[x, y]; mp[x, y] = 0 if (r > 150 and b > 120 and g < 90) else 255
    return m
names = ["ant down", "ant up", "ant left", "ant right", "beetle down", "beetle right"]
for r in range(6):
    cells = [im.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch)) for c in range(4)]
    ms = [mask(c) for c in cells]; boxes = [m.getbbox() for m in ms]
    sizes = [(b[2] - b[0], b[3] - b[1]) if b else (0, 0) for b in boxes]
    diffs = [ImageStat.Stat(ImageChops.difference(ms[i], ms[i + 1])).mean[0] / 255 * 100 for i in range(3)]
    print(f"{names[r]:13s} silhouette change between frames: {', '.join(f'{d:4.1f}%' for d in diffs)} | sprite sizes {sizes}")

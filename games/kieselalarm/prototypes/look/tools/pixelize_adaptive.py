#!/usr/bin/env python3
"""HD-pixel snap: optional median denoise, downscale to N px wide, adaptive K-colour palette PLUS protected gameplay
accents (player cyan, enemy pink, splatter red, pickup gold, outline dark) so small sprites keep their signal colours,
then nearest-neighbour upscale. Usage: pixelize_adaptive.py in.png out.png <native_width> <colours> [median]"""
import sys
from PIL import Image, ImageFilter
ACCENTS = ["0aa6c9", "39e8ff", "aef6ff", "ff3d9a", "ffa3d0", "7a0f16", "c41a24", "ff4a3a", "f5c21b", "fff07a", "7a44b0", "a674e0", "0d0b14"]
src, dst, w, k = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); m = int(sys.argv[5]) if len(sys.argv) > 5 else 0
im = Image.open(src).convert("RGB")
if m: im = im.filter(ImageFilter.MedianFilter(m))
h = round(im.height * w / im.width); small = im.resize((w, h), Image.BOX)
base = small.quantize(colors=k, method=Image.Quantize.MEDIANCUT).getpalette()[: k * 3]
flat = base + [int(a[i:i+2], 16) for a in ACCENTS for i in (0, 2, 4)]
pal = Image.new("P", (1, 1)); pal.putpalette(flat + flat[:3] * (256 - len(flat) // 3))
small = small.quantize(palette=pal, dither=Image.Dither.NONE).convert("RGB")
sc = max(1, round(1080 / w)); small.resize((w * sc, h * sc), Image.NEAREST).save(dst)

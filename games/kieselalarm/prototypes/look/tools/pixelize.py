#!/usr/bin/env python3
"""Snap an AI frame to a true pixel grid: downscale to N px wide, lock to the fixed 32-colour palette (tools/palette.py),
nearest-neighbour upscale. Usage: pixelize.py in.png out.png <native_width> [dither 0/1] [scale]"""
import sys, pathlib
from PIL import Image
sys.path.insert(0, str(pathlib.Path(__file__).parent)); from palette import PALETTE
src, dst, w = sys.argv[1], sys.argv[2], int(sys.argv[3]); dith = len(sys.argv) > 4 and sys.argv[4] == "1"
sc = int(sys.argv[5]) if len(sys.argv) > 5 else 0
pal = Image.new("P", (1, 1)); flat = [int(h[i:i+2], 16) for h in PALETTE for i in (0, 2, 4)]
pal.putpalette(flat + flat[:3] * (256 - len(PALETTE)))
im = Image.open(src).convert("RGB"); h = round(im.height * w / im.width)
small = im.resize((w, h), Image.BOX)
small = small.quantize(palette=pal, dither=Image.Dither.FLOYDSTEINBERG if dith else Image.Dither.NONE).convert("RGB")
sc = sc or max(1, round(1080 / w))
small.resize((w * sc, h * sc), Image.NEAREST).save(dst)

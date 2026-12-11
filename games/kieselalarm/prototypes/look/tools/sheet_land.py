#!/usr/bin/env python3
"""Landscape contact sheet: each image at landscape-phone width (844 px = iPhone 14 held sideways), stacked. Usage: sheet_land.py out img..."""
import sys
from PIL import Image, ImageDraw
out, files = sys.argv[1], sys.argv[2:]; W = 844
ims = [(f.split('/')[-1], Image.open(f).convert('RGB')) for f in files]
ims = [(n, i.resize((W, round(i.height * W / i.width)), Image.LANCZOS)) for n, i in ims]
H = sum(i.height + 22 for _, i in ims); s = Image.new('RGB', (W, H), 'white'); d = ImageDraw.Draw(s); y = 0
for n, i in ims: d.text((4, y + 4), n, fill='black'); s.paste(i, (0, y + 22)); y += i.height + 22
s.save(out)

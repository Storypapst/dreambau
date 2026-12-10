#!/usr/bin/env python3
"""Contact sheet: each image shown at phone width (390 px), side by side, with labels. Usage: sheet.py out.png img..."""
import sys
from PIL import Image, ImageDraw
out, files = sys.argv[1], sys.argv[2:]
W = 390; ims = []
for f in files:
    im = Image.open(f).convert("RGB"); h = round(im.height * W / im.width)
    ims.append((f.split("/")[-1], im.resize((W, h), Image.LANCZOS)))
H = max(i.height for _, i in ims) + 24
sheet = Image.new("RGB", (len(ims) * (W + 10), H), "white"); d = ImageDraw.Draw(sheet)
for k, (n, im) in enumerate(ims):
    sheet.paste(im, (k * (W + 10), 24)); d.text((k * (W + 10) + 4, 4), n, fill="black")
sheet.save(out)

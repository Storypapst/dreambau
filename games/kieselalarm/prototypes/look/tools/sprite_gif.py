#!/usr/bin/env python3
"""Cut a 4x6 sheet into frames, key out magenta, register each frame on its bounding-box centre/bottom,
snap to a small native pixel size and write one animated GIF per row (8 fps) plus a 'raw' unregistered strip.
Usage: sprite_gif.py sheet.png outdir native_px"""
import sys, pathlib
from PIL import Image
src, out, n = sys.argv[1], pathlib.Path(sys.argv[2]), int(sys.argv[3]); out.mkdir(exist_ok=True)
im = Image.open(src).convert("RGBA"); W, H = im.size; cw, ch = W // 4, H // 6
names = ["ant-down", "ant-up", "ant-left", "ant-right", "beetle-down", "beetle-right"]
def key(c):
    px = c.load()
    for y in range(c.height):
        for x in range(c.width):
            r, g, b, a = px[x, y]
            if r > 150 and b > 120 and g < 90: px[x, y] = (0, 0, 0, 0)
    return c
for r, name in enumerate(names):
    frames = []
    for c in range(4):
        cell = key(im.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch)))
        bb = cell.getbbox(); spr = cell.crop(bb)
        canvas = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
        canvas.paste(spr, ((cw - spr.width) // 2, ch - 10 - spr.height), spr)   # register bottom-centre
        small = canvas.resize((n, round(n * ch / cw)), Image.BOX)
        small = small.point(lambda v: v)  # keep
        a = small.split()[3].point(lambda v: 255 if v > 128 else 0); small.putalpha(a)
        big = small.resize((n * 4, small.height * 4), Image.NEAREST)
        bg = Image.new("RGBA", big.size, (60, 60, 70, 255)); bg.alpha_composite(big); frames.append(bg.convert("RGB"))
    frames[0].save(out / f"{name}.gif", save_all=True, append_images=frames[1:], duration=125, loop=0)
    strip = Image.new("RGB", (frames[0].width * 4, frames[0].height)); [strip.paste(f, (i * f.width, 0)) for i, f in enumerate(frames)]
    strip.save(out / f"{name}-strip.png")
print("ok")

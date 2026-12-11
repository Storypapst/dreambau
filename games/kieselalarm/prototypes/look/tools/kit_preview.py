#!/usr/bin/env python3
"""Composite kit layers at in-game size (iPhone 15 landscape, 640x288 logical) for review; scroll offset puts tile seams on screen."""
import sys, pathlib
from PIL import Image, ImageDraw
KIT = pathlib.Path("game-kit/1x")
def zone_frame(zone, cam, sprites=()):
    W, H = 640, 288; f = Image.new("RGBA", (W, H))
    f.alpha_composite(Image.open(KIT / "bg" / f"{zone}-sky.png").convert("RGBA"))
    for layer, par, y in [("far", .2, 0), ("mid", .5, 0), ("ground", 1.0, 232)]:
        im = Image.open(KIT / "bg" / f"{zone}-{layer}.png").convert("RGBA"); off = int(cam * par) % im.width
        x = -off
        while x < W: f.alpha_composite(im, (x, y)) if x >= 0 else f.alpha_composite(im.crop((-x, 0, im.width, im.height)), (0, y)); x += im.width
    for name, x, frame_i in sprites:
        sh = Image.open(KIT / name).convert("RGBA"); fw = sh.height if False else None
        f.alpha_composite(sh, (x, 0))
    return f
if __name__ == "__main__":
    out = sys.argv[1]; cams = [0, 1024 * 2 - 300]   # second camera puts the mid/ground seams in view
    rows = [zone_frame(z, c) for z in ["dusk", "noir", "rad"] for c in cams]
    s = Image.new("RGB", (640 * 2 + 8, 288 * 3 + 16), "white")
    for i, r in enumerate(rows): s.paste(r.convert("RGB"), ((i % 2) * 648, (i // 2) * 296))
    s.resize((s.width * 2, s.height * 2), Image.NEAREST).save(out)

#!/usr/bin/env python3
"""Composite kit v2 at in-game size (iPhone 15 landscape, 640x288 logical, drawn @2x) with the world desaturated like the app shader."""
import sys, json, pathlib
import numpy as np
from PIL import Image
K = pathlib.Path("game-kit-v2"); M = json.load(open(K / "manifest.json")); S = 2
def grey(im):
    a = np.array(im).astype(float); l = a[..., :3] @ np.array([.3, .59, .11]); a[..., :3] = np.clip((l[..., None] - 128) * 1.1 + 128, 0, 255); return Image.fromarray(a.astype(np.uint8))
def frame(cam, sprites, desat=True):
    f = Image.new("RGBA", (640 * S, 288 * S))
    for n in ["bg_sky", "bg_far", "bg_mid", "bg_ground"]:
        b = M["backgrounds"][n]; im = Image.open(K / n / f"{n}_00@{S}x.png").convert("RGBA")
        if desat: im = grey(im)
        off = int(cam * b["parallax"] * S) % im.width if b["tile"] else 0; x = -off
        while x < 640 * S:
            f.alpha_composite(im.crop((max(0, -x), 0, im.width, im.height)), (max(0, x), b["y"] * S)); x += im.width - max(0, -x) if x < 0 else im.width
    for name, i, x, y in sprites:
        m = M["sprites"][name]; im = Image.open(K / name / f"{name}_{i:02d}@{S}x.png").convert("RGBA")
        f.alpha_composite(im, ((x - m["anchor"][0]) * S, (y - m["anchor"][1]) * S))
    return f
if __name__ == "__main__":
    a = frame(300, [("ant_run", 2, 128, 248), ("enemy_crumb_walk", 0, 230, 248), ("enemy_roach_walk", 0, 280, 248), ("enemy_roach_attack", 0, 320, 248),
                    ("enemy_dung_walk", 0, 380, 248), ("enemy_grandpa_throw", 0, 440, 248), ("enemy_grandpa_ball", 0, 410, 215), ("enemy_wasp_walk", 0, 200, 110),
                    ("enemy_crumb_death", 0, 500, 248)])
    b = frame(900, [("ant_slash", 1, 150, 248), ("boss_king_idle", 0, 470, 248), ("enemy_wasp_attack", 0, 300, 140), ("ant_trip", 1, 60, 248)])
    c = frame(900, [("ant_slash", 1, 150, 248), ("boss_king_idle", 0, 470, 248), ("enemy_wasp_attack", 0, 300, 140), ("ant_trip", 1, 60, 248)], desat=False)
    s = Image.new("RGB", (640 * S, 288 * S * 3 + 20), "white")
    for i, im in enumerate([a, b, c]): s.paste(im.convert("RGB"), (0, i * (288 * S + 10)))
    s.save(sys.argv[1])

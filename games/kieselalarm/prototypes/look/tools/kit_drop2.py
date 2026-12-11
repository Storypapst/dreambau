#!/usr/bin/env python3
"""Game kit drop 2 (PROTOTYPE): boss states, obstacles, campfire, word powers, FX and letter/pebble bases.
Sources: raw/kit-boss, raw/kit-obstacles, raw/kit-powers-{a,b,c} (sheets on magenta). FX are drawn in code."""
import sys, json, math, pathlib, colorsys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage
sys.path.insert(0, str(pathlib.Path(__file__).parent)); from kitlib import key_magenta, half
KIT = pathlib.Path("game-kit")
for r in ("1x", "2x"):
    for d in ("boss", "obstacles", "powers", "fx"): (KIT / r / d).mkdir(parents=True, exist_ok=True)
def raw(n):
    p = pathlib.Path(f"raw/{n}-0.png"); return Image.open(p if p.exists() else pathlib.Path(f"raw/{n}-0.webp"))
def cells(name, cols, rows):
    s = raw(name); W, H = s.size; cw, ch = W // cols, H // rows; out = []
    for i in range(cols * rows):
        r, c = divmod(i, cols); x = key_magenta(s.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch)), hard=False); out.append(x.crop(x.getbbox()))
    return out
def harden(img):
    a = np.array(img); a[..., 3] = np.where(a[..., 3] > 110, 255, 0); return Image.fromarray(a)
def dark_outline(img, px):
    a = np.array(img); al = a[..., 3] > 127; ring = ndimage.binary_dilation(al, iterations=px) & ~al; a[ring] = (20, 16, 24, 255); return Image.fromarray(a)
def derust_red(img):
    """deep red armour -> rusty copper-brown (red is reserved for splatter); orange weak spots stay."""
    a = np.array(img).astype(float) / 255; r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    red = (r > 2.2 * g) & (r > 2.2 * b) & (al > 0) & (r > .25)
    hsv = np.vectorize(colorsys.rgb_to_hsv)(r, g, b)
    h = np.where(red, .055, hsv[0]); s_ = np.where(red, hsv[1] * .6, hsv[1]); v = np.where(red, hsv[2] * .8, hsv[2])
    r2, g2, b2 = np.vectorize(colorsys.hsv_to_rgb)(h, s_, v); return Image.fromarray((np.dstack([r2, g2, b2, al]) * 255).astype(np.uint8))
def place(img, fw, fh, ax, ay, k, mode="feet", dx=0, dy=0):
    s = img.resize((max(1, round(img.width * k)), max(1, round(img.height * k))), Image.LANCZOS); f = Image.new("RGBA", (fw * 2, fh * 2))
    if mode == "feet": pos = (round(ax * 2 - s.width / 2 + dx), round(ay * 2 - s.height + dy))
    elif mode == "top": pos = (round(ax * 2 - s.width / 2 + dx), round(ay * 2 + dy))
    else: pos = (round(ax * 2 - s.width / 2 + dx), round(ay * 2 - s.height / 2 + dy))
    f.alpha_composite(s, pos); return f
def fitk(img, fw, fh, fill=.94): return min(fw * 2 * fill / img.width, fh * 2 * fill / img.height)
def hazard_outline(img, px):
    """obstacles get a dark outline plus a pale outer rim so they read on brown ground and busy houses."""
    a = np.array(dark_outline(img, px)); al = a[..., 3] > 127; ring = ndimage.binary_dilation(al, iterations=px) & ~al
    a[ring] = (236, 228, 208, 255); return Image.fromarray(a)
MAN = {}
def save(name, folder, frames, fw, fh, fps, anchor, hitbox=None, loop=True, outline=True, extra=None):
    ol = hazard_outline if outline == "hazard" else dark_outline
    f2 = [ol(harden(x), 2) if outline else harden(x) for x in frames]
    f1 = [ol(harden(half(x, hard_alpha=False)), 1) if outline else harden(half(x, hard_alpha=False)) for x in frames]
    for fr, res, w, h in [(f2, "2x", fw * 2, fh * 2), (f1, "1x", fw, fh)]:
        st = Image.new("RGBA", (w * len(fr), h)); [st.alpha_composite(x, (i * w, 0)) for i, x in enumerate(fr)]; st.save(KIT / res / folder / f"{name}.png", optimize=True)
    m = {"file": f"{folder}/{name}.png", "frameW": fw, "frameH": fh, "frames": len(frames), "fps": fps, "anchor": anchor, "loop": loop}
    if hitbox: m["hitbox"] = hitbox
    if extra: m.update(extra)
    MAN[name] = m

# ---- boss (160x120, anchor 80,119), one common scale so all states match ----
B = [derust_red(c).transpose(Image.FLIP_LEFT_RIGHT) if False else derust_red(c) for c in cells("kit-boss", 3, 3)]   # sheet already faces left
k = fitk(B[0], 160, 120, .92)
bf = lambda i, **kw: place(B[i], 160, 120, 80, 119, k, **kw)
hb = {"rect": [15, 40, 130, 80]}
save("boss-idle", "boss", [bf(0), bf(1)], 160, 120, 4, [80, 119], hb)
save("boss-telegraph", "boss", [bf(2)], 160, 120, 1, [80, 119], hb, loop=False)
save("boss-slam", "boss", [bf(3)], 160, 120, 1, [80, 119], hb, loop=False)
save("boss-stunned", "boss", [bf(4)], 160, 120, 1, [80, 119], hb, loop=False, extra={"note": "open / stunned: weak spots exposed"})
save("boss-plates", "boss", [bf(0), bf(5), bf(6), bf(7)], 160, 120, 0, [80, 119], hb, loop=False,
     extra={"note": "state index = plates broken (0 intact, 1, 2, 3 all broken); use as idle pose for that state"})
save("boss-defeated", "boss", [bf(8)], 160, 120, 1, [80, 119], None, loop=False)

# ---- obstacles + campfire ----
O = cells("kit-obstacles", 3, 2)
save("bottlecap", "obstacles", [place(O[0], 16, 14, 8, 12, fitk(O[0], 16, 14, .86))], 16, 14, 1, [8, 13], {"rect": [1, 3, 14, 11]}, loop=False, outline="hazard")
save("thornwire", "obstacles", [place(O[1].resize((round(O[1].width * 1.6), O[1].height), Image.LANCZOS), 28, 40, 14, 0, fitk(O[1].resize((round(O[1].width * 1.6), O[1].height)), 28, 40, .92), mode="top")], 28, 40, 1, [14, 0], {"rect": [6, 0, 16, 40]}, loop=False, outline="hazard",
     extra={"note": "hangs from above: anchor is the top centre; slide under it"})
kc = min(fitk(o, 64, 48, .96) for o in O[2:6])
save("campfire", "obstacles", [place(o, 64, 48, 32, 47, kc) for o in O[2:6]], 64, 48, 8, [32, 47], None)

# ---- word powers ----
PA, PB, PC = cells("kit-powers-a", 3, 2), cells("kit-powers-b", 3, 2), cells("kit-powers-c", 3, 2)
def snap(img, colours=28):
    """pixel-snap a smooth power to the world's look: flat colour steps (adaptive palette, no dither)."""
    al = img.split()[3]; rgb = img.convert("RGB").quantize(colors=colours, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")
    out = rgb.convert("RGBA"); out.putalpha(al); return out
def power(word, imgs, fw=180, fh=160, mode="feet", motion="stomp", fps=8, note=None):
    imgs = [snap(i) for i in imgs]
    kk = min(fitk(i, fw, fh, .96) for i in imgs); ay = fh - 1 if mode == "feet" else fh // 2
    ex = {"word": word, "motion": motion}
    if note: ex["note"] = note
    save(f"power-{word.lower().replace('ä', 'ae').replace('ß', 'ss').replace('ö', 'oe')}", "powers", [place(i, fw, fh, fw // 2, ay, kk, mode=mode) for i in imgs], fw, fh, fps, [fw // 2, ay],
         {"rect": [0, 0, fw, fh]}, loop=len(imgs) > 1, extra=ex)
power("Rad", [PA[0]], 120, 120, motion="roll", note="rotate in code while rolling left to right")
power("Bäume", [PA[1]], motion="grow")
power("Vogel", [PA[2], PA[3]], mode="centre", motion="swoop")
power("Fuß", [PA[4]], motion="stomp")
def ragged_left(img, frac=.22, seed=5):
    """the dust cloud was clipped by the sheet edge: give it a ragged, puffy left edge."""
    a = np.array(img).astype(float); h, w = a.shape[:2]; r = np.random.default_rng(seed)
    off = np.convolve(r.random(h) * w * frac, np.ones(9) / 9, mode="same")[:, None]
    x = np.arange(w)[None, :]; a[..., 3] *= np.clip((x - off) / (w * .04), 0, 1); return Image.fromarray(a.astype(np.uint8))
MICE = [ragged_left(c, seed=5) for c in cells("kit-mice", 1, 2)]
power("Mäuse", MICE, 240, 90, motion="roll", fps=10, note="dense stampede wave, 2 run frames; move left to right across the screen")
power("Hände", [PB[0]], mode="centre", motion="swoop")
power("Hand", [PB[1]], mode="centre", motion="swoop")
power("Wald", [PB[2]], motion="grow")
power("Kind", [PB[3]], mode="centre", motion="flash", note="soap bubbles: kind, never a person hurting someone")
power("Brot", [PB[4]], mode="centre", motion="stomp")
power("Berg", [PB[5]], motion="roll")
power("Tag", [PC[0]], mode="centre", motion="flash")
power("Weg", [PC[1]], motion="roll")
power("Korb", [PC[2]], mode="centre", motion="stomp")
power("gelb", [PC[3]], mode="centre", motion="flash")
power("Vater", [PC[4]], motion="stomp", note="comic slipper, never cruel")
power("Gruß", [PC[5]], mode="centre", motion="flash")

# ---- FX drawn in code (2x, then halved) ----
rng = np.random.default_rng(3)
def blob(d, cx, cy, r, col):
    pts = [(cx + r * (0.75 + 0.35 * rng.random()) * math.cos(a), cy + r * 0.55 * (0.75 + 0.35 * rng.random()) * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 14, endpoint=False)]
    d.polygon(pts, fill=col)
def decals(col, dark):
    fr = []
    for v in range(6):
        im = Image.new("RGBA", (48, 20)); d = ImageDraw.Draw(im); blob(d, 24, 12, 10 + v * 2, dark); blob(d, 24, 11, 8 + v * 2, col)
        for j in range(3): x = 6 + rng.integers(0, 36); blob(d, x, 14, 3, col)
        fr.append(im)
    return fr
def burst(col, light, frames=3):
    fr = []
    for t in range(frames):
        im = Image.new("RGBA", (64, 64)); d = ImageDraw.Draw(im); R = 12 + t * 9
        pts = [(32 + (R if i % 2 == 0 else R * .45) * math.cos(a), 32 + (R if i % 2 == 0 else R * .45) * math.sin(a)) for i, a in enumerate(np.linspace(0, 2 * math.pi, 16, endpoint=False))]
        d.polygon(pts, fill=col); d.ellipse((32 - R * .35, 32 - R * .35, 32 + R * .35, 32 + R * .35), fill=light)
        for j in range(6 + t * 3):
            a = rng.random() * 2 * math.pi; rr = R + rng.random() * 10; s_ = 2 + rng.random() * 3; x, y = 32 + rr * math.cos(a), 32 + rr * math.sin(a); d.ellipse((x - s_, y - s_, x + s_, y + s_), fill=col)
        fr.append(im)
    return fr
for name, col, dark, light, note in [("splat", (232, 32, 44, 255), (150, 14, 24, 255), (255, 110, 90, 255), "default"),
                                     ("goo", (120, 220, 60, 255), (50, 120, 30, 255), (200, 255, 150, 255), "green mode (no blood)"),
                                     ("dust", (226, 212, 182, 255), (150, 132, 104, 255), (250, 244, 228, 255), "blood off")]:
    save(f"fx-{name}-decal", "fx", decals(col, dark), 24, 10, 0, [12, 9], None, loop=False, outline=False, extra={"note": f"{note}: 6 variants, pick one at random; stays on the road"})
    save(f"fx-{name}-burst", "fx", burst(col, light), 32, 32, 18, [16, 16], None, loop=False, outline=False, extra={"note": f"{note}: hit burst, centre anchor"})
def flash():
    fr = []
    for t in range(2):
        im = Image.new("RGBA", (32, 32)); d = ImageDraw.Draw(im); R = 10 + t * 5
        pts = [(16 + (R if i % 2 == 0 else R * .35) * math.cos(a), 16 + (R if i % 2 == 0 else R * .35) * math.sin(a)) for i, a in enumerate(np.linspace(0, 2 * math.pi, 8, endpoint=False))]
        d.polygon(pts, fill=(255, 255, 255, 255)); fr.append(im)
    return fr
save("fx-hitflash", "fx", flash(), 16, 16, 18, [8, 8], None, loop=False, outline=False)
# letter bases: pebble (thrown, readable in all lights) and hex tile (pickup); the letter itself is drawn by the game
def pebble():
    im = Image.new("RGBA", (40, 40)); d = ImageDraw.Draw(im)
    d.ellipse((3, 5, 37, 37), fill=(20, 16, 24, 255)); d.ellipse((5, 7, 35, 35), fill=(242, 208, 96, 255)); d.ellipse((8, 9, 33, 33), fill=(176, 170, 158, 255))
    d.ellipse((11, 11, 22, 18), fill=(214, 208, 196, 255)); return im
def hextile():
    im = Image.new("RGBA", (56, 56)); d = ImageDraw.Draw(im)
    def hexp(r): return [(28 + r * math.cos(math.pi / 3 * i + math.pi / 6), 28 + r * math.sin(math.pi / 3 * i + math.pi / 6)) for i in range(6)]
    d.polygon(hexp(27), fill=(20, 16, 24, 255)); d.polygon(hexp(24), fill=(242, 208, 96, 255)); d.polygon(hexp(19), fill=(14, 92, 92, 255)); return im
save("letter-pebble", "fx", [pebble()], 20, 20, 0, [10, 10], {"circle": [10, 10, 9]}, loop=False, outline=False,
     extra={"note": "grey stone with gold rim and dark outline; draw the letter in white with a dark 1px outline on top"})
save("letter-tile", "fx", [hextile()], 28, 28, 0, [14, 14], {"circle": [14, 14, 13]}, loop=False, outline=False,
     extra={"note": "teal hex with gold rim; white letter with dark outline on top"})
json.dump(MAN, open(KIT / "drop2.part.json", "w"), indent=1); print(len(MAN), list(MAN))

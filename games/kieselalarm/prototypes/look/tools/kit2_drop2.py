#!/usr/bin/env python3
"""Game kit v2, drop 2: weapons (+ _shot), fx, kart, operating room, cyborg parts, menu. Extends game-kit-v2/manifest.json."""
import sys, json, pathlib
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import kit2_build as K            # re-runs drop 1 (deterministic) and gives emit/cells/MAN
from kit2_build import cells, emit, MAN, OUT, raw, SCALES
def fit_emit(name, img, fw, fh, fill=.92, mode="centre", anchor=None, fps=1, hitbox=None, extra=None):
    k = min(fw * fill / img.width, fh * fill / img.height); ax, ay = anchor or ((fw // 2, fh // 2) if mode == "centre" else (fw // 2, fh - 1))
    emit(name, [img], fw, fh, ax, ay, k, fps, hitbox, loop=False, mode=mode, extra=extra)
WA, WB = cells("kit2-weapons-a", 4, 4), cells("kit2-weapons-b-fix", 4, 4)
W = [("pebble", 24, 20), ("capShot", 28, 20), ("headRocket", 40, 28), ("gumMine", 28, 20), ("capBoomerang", 28, 20), ("canCannon", 40, 28),
     ("seekerRocket", 32, 24), ("slingBomb", 28, 24), ("sockCloud", 32, 24), ("springHedgehog", 32, 24), ("paperLasso", 32, 24), ("feelerLaser", 28, 16),
     ("fireflyChain", 28, 28), ("craterMortar", 32, 28), ("ketchupMortar", 32, 28)]
src = WA + WB
for i, (wid, fw, fh) in enumerate(W):
    fit_emit(f"weapon_{wid}", src[2 * i], fw, fh, extra={"note": "mounted on the ant; anchor = mount point (centre)"})
    sw, sh = (48, 12) if wid == "feelerLaser" else (36, 24) if wid in ("sockCloud", "fireflyChain", "ketchupMortar") else (16, 16)
    fit_emit(f"weapon_{wid}_shot", src[2 * i + 1], sw, sh, hitbox={"circle": [sw // 2, sh // 2, min(sw, sh) // 2 - 1]})
FX = cells("kit2-fx", 4, 3)
for i, (n, fw, fh, mode) in enumerate([("fx_splatter", 48, 40, "centre"), ("fx_splatter_decal", 36, 12, "feet"), ("fx_poop", 32, 24, "feet"), ("fx_mould", 40, 36, "centre"),
                                      ("fx_chain", 40, 36, "centre"), ("fx_crater", 48, 28, "feet"), ("fx_paper", 44, 40, "centre"), ("fx_skidmark", 56, 16, "feet"),
                                      ("fx_dust", 36, 28, "feet"), ("fx_impact", 32, 32, "centre"), ("fx_sparks", 32, 32, "centre"), ("fx_smoke", 36, 32, "centre")]):
    fit_emit(n, FX[i], fw, fh, fill=.96, mode=mode)
KO = cells("kit2-kart-or", 3, 3)
fit_emit("kart_top", KO[0], 48, 72, mode="centre", hitbox={"rect": [8, 6, 32, 60]})
ck = KO[1]; kc = 640 / ck.width; fh_c = min(288, round(ck.height * kc))
emit("kart_cockpit", [ck], 640, fh_c, 320, fh_c - 1, kc, 1, None, loop=False, mode="feet", extra={"note": "first person: draw at the bottom of the screen, full width; steering wheel separate (kart_wheel_fur)"})
fit_emit("kart_wheel_fur", KO[2], 200, 200, mode="centre", extra={"note": "rotate with the gyro steering"})
fit_emit("or_table", KO[3], 200, 120, mode="feet", extra={"note": "close-up scene: draw the ant at about 2.5x its scroller size on this table"})
fit_emit("or_arm", KO[4], 120, 140, mode="feet", extra={"note": "single pose; rotate the whole arm about its base in code"})
fit_emit("or_monitor", KO[5], 120, 100, mode="feet", extra={"note": "screen area is empty: draw the spelling task on it in code"})
fit_emit("or_dna_jar", KO[8], 48, 64, mode="feet")
CY = cells("kit2-cyborg", 3, 2)
for i, n in enumerate(["dosenbein", "kronkorkenKiefer", "fahrradkettenArm", "gluehbirnenAuge", "drahtbuegelFuehler", "sprungfederBauch"]):
    fit_emit(f"cyborg_{n}", CY[i], 32, 32, extra={"note": "overlay on the ant; anchor = attachment point (centre); position per ant frame in code"})
# menu: background from the v6 rust-menu frame (no text), button and logo plates, logo lettering added in code
FONT = str(pathlib.Path(__file__).parent / "atkinson-bold.ttf")
def worn(img, text, size):
    lay = Image.new("RGBA", img.size); d = ImageDraw.Draw(lay); f = ImageFont.truetype(FONT, size)
    c = (img.width // 2, img.height // 2); d.text((c[0] + size // 18, c[1] + size // 18), text, font=f, fill=(30, 18, 10, 200), anchor="mm"); d.text(c, text, font=f, fill=(236, 228, 204, 255), anchor="mm")
    a = np.array(lay); rng = np.random.default_rng(4)
    nz = np.array(Image.fromarray((rng.random(a.shape[:2]) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(max(1, size / 50)))).astype(float)
    a[..., 3] = (a[..., 3] * np.clip((nz - 92) / 40, .15, 1)).astype(np.uint8); out = img.copy(); out.alpha_composite(Image.fromarray(a)); return out
mb = raw("v6-c-menu-nb3e").convert("RGBA"); k = 640 / mb.width; mb = mb.resize((640 * 3, round(mb.height * k * 3)), Image.LANCZOS)
mbg = mb.resize((640 * 3, 360 * 3), Image.LANCZOS)
d = OUT / "menu_bg_rust"; d.mkdir(parents=True, exist_ok=True)
for s in SCALES: mbg.resize((640 * s, 360 * s), Image.LANCZOS).save(d / f"menu_bg_rust_00@{s}x.png", optimize=True)
MAN["backgrounds"]["menu_bg_rust"] = {"folder": "menu_bg_rust", "w": 640, "h": 360, "y": 0, "parallax": 0, "tile": False,
                                      "note": "16:9, scale to cover the screen; panels are empty: title panel centre (258,97), button panels centre x 258, y 198/254/311"}
fit_emit("menu_button", KO[6], 168, 44, fill=1.0, extra={"note": "empty; draw the label in code (Atkinson Hyperlegible, worn stencil look)"})
logo = KO[7].resize((KO[7].width, KO[7].height), Image.LANCZOS); logo = worn(logo.copy(), "Kieselalarm", int(logo.height * .52))
fit_emit("menu_logo", logo, 320, 84, fill=1.0)
json.dump(MAN, open(OUT / "manifest.json", "w"), indent=1, ensure_ascii=False)
print(len(MAN["sprites"]), "sprites,", len(MAN["backgrounds"]), "bg"); print("\n".join(K.WARN) or "no clipping")

#!/usr/bin/env python3
"""v6 mockups: worn stencil text on the rust menu, German labels, the code-made selective-colour frame. PROTOTYPE."""
import pathlib, sys
import numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from mock_text import raw, label, pill, F
from PIL import Image, ImageDraw, ImageFilter
OUT = pathlib.Path("mockups/v6"); OUT.mkdir(parents=True, exist_ok=True)
def P(im, fx, fy): return (round(fx * im.width), round(fy * im.height))
def save(im, n): im.convert("RGB").save(OUT / f"{n}.jpg", quality=88, optimize=True, progressive=True); print(n, im.size)
def worn(im, xy, s, size, col=(236, 228, 204)):
    """painted-on, worn stencil text: speckled alpha so the rust shows through."""
    lay = Image.new("RGBA", im.size); d = ImageDraw.Draw(lay)
    d.text((xy[0] + 3, xy[1] + 3), s, font=F(size), fill=(30, 18, 10, 200), anchor="mm")
    d.text(xy, s, font=F(size), fill=col + (255,), anchor="mm")
    a = np.array(lay); rng = np.random.default_rng(4)
    noise = np.array(Image.fromarray((rng.random(a.shape[:2]) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.6))).astype(float)
    a[..., 3] = (a[..., 3] * np.clip((noise - 92) / 40, 0.15, 1)).astype(np.uint8); im.alpha_composite(Image.fromarray(a))
im = raw("v6-a-wide-sel"); d = ImageDraw.Draw(im, "RGBA")
pill(d, P(im, .5, .07), "Weitwinkel: nur der Held hat Farbe", 30); save(im, "a-wide-selective")
im = raw("v6-b-slam-fix"); d = ImageDraw.Draw(im, "RGBA")
pill(d, P(im, .5, .94), "Ranzoomen: Ausrutscher, drei Käfer auf einmal", 30); save(im, "b-closeup-slam")
im = raw("v6-c-menu-nb3e")
worn(im, P(im, .403, .27), "Kieselalarm", 92)
for y, s in [(.55, "Spielen"), (.705, "Werkstatt"), (.863, "Einstellungen")]: worn(im, P(im, .403, y), s, 46)
save(im, "c-menu-rust")
im = raw("v6-d-cockpit-nb3e"); d = ImageDraw.Draw(im, "RGBA")
pill(d, P(im, .14, .06), "Kippen = lenken", 26); pill(d, P(im, .84, .06), "Nur richtige Wörter treffen", 26); save(im, "d-cockpit-fur")
im = raw("v6-e-revive-nb3e"); d = ImageDraw.Draw(im, "RGBA")
pill(d, P(im, .25, .08), "„Nicht schon wieder …“", 34, bg=(14, 92, 92, 235)); pill(d, P(im, .5, .94), "Wiederbelebung 4: Roboterbein, Kieferplatte, neue Naht", 28)
save(im, "e-revived-again")
c = Image.open("raw/v6-cast-nb3-0.png" if pathlib.Path("raw/v6-cast-nb3-0.png").exists() else "raw/v6-cast-nb3-0.webp").convert("RGB"); c.thumbnail((1500, 1500)); c.save(OUT / "cast.jpg", quality=86)

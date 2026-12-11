#!/usr/bin/env python3
"""Build the zone backgrounds for the game kit: sky 640x288, far 1024x288, mid 1024x288, ground 1024x56 (1x) plus 2x."""
import sys, pathlib, numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from PIL import Image
from kitlib import key_magenta, tile, half
KIT = pathlib.Path("game-kit"); (KIT / "1x" / "bg").mkdir(parents=True, exist_ok=True); (KIT / "2x" / "bg").mkdir(parents=True, exist_ok=True)
SRC = {"dusk": {"sky": "kit-sky-dusk", "far": "kit-far-dusk", "mid": "kit-mid-dusk2", "ground": "kit-ground-dusk"},
       "noir": {l: f"kit-{l}-noir" for l in ["sky", "far", "mid", "ground"]},
       "rad": {l: f"kit-{l}-rad" for l in ["sky", "far", "mid", "ground"]}}
def raw(n):
    p = pathlib.Path(f"raw/{n}-0.webp"); p = p if p.exists() else pathlib.Path(f"raw/{n}-0.webp"); return Image.open(p)
def no_pink(img):
    """Lantern glass and glows came out pinkish (magenta spill): push pink/magenta hues to warm amber."""
    a = np.array(img).astype(float); r, g, b = a[..., 0], a[..., 1], a[..., 2]
    pink = (r > 140) & (b > g + 15) & (r > g + 40)
    lum = (r + g + b) / 3
    a[..., 0] = np.where(pink, np.clip(lum * 1.35, 0, 255), r); a[..., 1] = np.where(pink, lum * 0.95, g); a[..., 2] = np.where(pink, lum * 0.45, b)
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
def noirify(img):
    """Grade the noir mid layer: cold, dark, desaturated; keep bright warm windows and lanterns."""
    a = np.array(img).astype(float); r, g, b = a[..., 0], a[..., 1], a[..., 2]
    lum = 0.3 * r + 0.59 * g + 0.11 * b
    warm = (lum > 150) & (r > b + 40)
    cold = np.dstack([lum * 0.55, lum * 0.62, lum * 0.78])
    out = a.copy(); k = np.where(warm, 0.0, 0.8)[..., None]
    out[..., :3] = a[..., :3] * (1 - k) + cold * k
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))
def clear_white_top(img):
    """The ground source has a white background above the grass tips: make it transparent."""
    a = np.array(img).astype(int); white = (a[..., 0] > 225) & (a[..., 1] > 225) & (a[..., 2] > 225)
    rows = np.arange(a.shape[0])[:, None] < a.shape[0] * 0.4
    a[..., 3] = np.where(white & rows, 0, a[..., 3]); return Image.fromarray(a.astype(np.uint8))
def calm(img, contrast=0.78, bright=0.88, sat=0.85):
    """Background layers must not compete with the small sprites: lower contrast, brightness and saturation."""
    a = np.array(img).astype(float); rgb = a[..., :3]; lum = rgb @ np.array([.3, .59, .11])
    rgb = lum[..., None] + (rgb - lum[..., None]) * sat; m = rgb.mean(axis=(0, 1)); rgb = (m + (rgb - m) * contrast) * bright
    a[..., :3] = rgb; return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
def save(img, zone, layer):
    img.save(KIT / "2x" / "bg" / f"{zone}-{layer}.webp", quality=86, method=6)
    half(img).save(KIT / "1x" / "bg" / f"{zone}-{layer}.png", optimize=True)
for zone, s in SRC.items():
    # sky 1280x576 (2x): cover-fit, centred crop
    im = raw(s["sky"]).convert("RGB"); k = 576 / im.height; im = im.resize((round(im.width * k), 576), Image.LANCZOS)
    x0 = (im.width - 1280) // 2; save(im.crop((x0, 0, x0 + 1280, 576)).convert("RGBA"), zone, "sky")
    # far 2048x576: keyed skyline, height 576, tiled to period 2048
    im = key_magenta(raw(s["far"]), hard=False); k = 576 / im.height; im = im.resize((round(im.width * k), 576), Image.LANCZOS)
    save(tile(im, 2048), zone, "far")
    # mid 2048x576: keyed objects scaled to width 2048+gap, baseline (soil top, ~88.5% of source) placed at y=480 (1x 240)
    im = no_pink(key_magenta(raw(s["mid"]), hard=False))
    if zone == "noir": im = noirify(im)
    im = calm(im)
    MW = 1600; k = MW / im.width; im = im.resize((MW, round(im.height * k)), Image.LANCZOS)   # 75% scale: houses ~3.5x the ant
    canvas = Image.new("RGBA", (2048, 576), (0, 0, 0, 0)); top = 480 - round(im.height * 0.885)
    canvas.alpha_composite(im, (224, top))   # 1600 px of houses centred, 448 px open lot at the seam (far layer shows through)
    save(canvas, zone, "mid")
    # ground 2048x112: height 112, seamless tile of period 2048/3, repeated 3x
    im = clear_white_top(raw(s["ground"]).convert("RGBA")); k = 112 / im.height; im = im.resize((round(im.width * k), 112), Image.LANCZOS)
    P = 512; t = tile(im, P); strip = Image.new("RGBA", (2048, 112))
    for i in range(4): strip.alpha_composite(t, (i * P, 0))
    save(strip, zone, "ground")
print("ok")

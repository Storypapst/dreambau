#!/usr/bin/env python3
"""Game kit v2 (look v6) for the native app, drop 1: ant, Level-1 enemies, boss, backgrounds. PROTOTYPE tooling.
Asset contract: logical height 288, ground y=248, anchor = feet centre, @2x and @3x PNG with alpha,
one folder per animation: <name>/<name>_<NN>.png, manifest.json with frame size, count, fps, anchor, hitbox, parallax."""
import sys, json, pathlib
import numpy as np
from PIL import Image
sys.path.insert(0, str(pathlib.Path(__file__).parent)); from kitlib import key_magenta, tile
OUT = pathlib.Path("game-kit-v2"); SCALES = (2, 3)  # rebuild with: rm -rf game-kit-v2/*/ && python3 tools/kit2_drop2.py (keeps README.md)
def raw(n):
    p = pathlib.Path(f"raw/{n}-0.png"); return Image.open(p if p.exists() else f"raw/{n}-0.webp")
def kill_shadow(img):
    """remove the dark magenta drop shadows the model paints under figures (min(r,b)-g > 80, r~b)."""
    a = np.array(img).astype(int); r, g, b = a[..., 0], a[..., 1], a[..., 2]
    sh = (np.minimum(r, b) - g > 80) & (np.abs(r - b) < 70)
    a[..., 3] = np.where(sh, 0, a[..., 3]); return Image.fromarray(a.astype(np.uint8))
def cells(name, cols, rows):
    s = raw(name).convert("RGB"); W, H = s.size; cw, ch = W // cols, H // rows; out = []
    for i in range(cols * rows):
        r, c = divmod(i, cols); x = kill_shadow(key_magenta(s.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch)), hard=False))
        bb = x.getbbox(); out.append(x.crop(bb) if bb else x)
    return out
def harden(img):
    a = np.array(img); a[..., 3] = np.where(a[..., 3] > 100, 255, 0); return Image.fromarray(a)
MAN = {"contract": {"logicalHeight": 288, "groundY": 248, "anchor": "feet centre (flyers: body centre), in logical px from the frame's top-left",
                    "scales": ["@2x", "@3x"], "layout": "<name>/<name>_<NN>@2x.png and @3x.png; group per folder into a SpriteKit .atlas",
                    "hitbox": "logical px: rect [x,y,w,h] or circle [cx,cy,r]", "colour": "sprites in full colour; desaturate world layers in the app"},
       "sprites": {}, "backgrounds": {}}
WARN = []
def emit(name, frames, fw, fh, ax, ay, k, fps, hitbox=None, loop=True, mode="feet", extra=None):
    """frames: keyed source images; k: source px -> logical px. Writes @2x/@3x per frame."""
    d = OUT / name; d.mkdir(parents=True, exist_ok=True)
    for i, f in enumerate(frames):
        for s in SCALES:
            kk = k * s; img = f.resize((max(1, round(f.width * kk)), max(1, round(f.height * kk))), Image.LANCZOS)
            can = Image.new("RGBA", (fw * s, fh * s))
            x = round(ax * s - img.width / 2); y = round(ay * s - img.height) if mode == "feet" else round(ay * s - img.height / 2)
            if x < 0 or y < 0 or x + img.width > fw * s or y + img.height > fh * s: WARN.append(f"{name}_{i:02d} clipped at @{s}x")
            can.alpha_composite(img, (x, y)) if x >= 0 and y >= 0 else can.paste(img, (x, y), img)
            harden(can).save(d / f"{name}_{i:02d}@{s}x.png", optimize=True)
    m = {"folder": name, "frameW": fw, "frameH": fh, "frames": len(frames), "fps": fps, "anchor": [ax, ay], "loop": loop}
    if hitbox: m["hitbox"] = hitbox
    if extra: m.update(extra)
    MAN["sprites"][name] = m

# ---------------- ant ----------------
R, A, S = cells("kit2-ant-run", 4, 2), cells("kit2-ant-actions", 4, 3), cells("kit2-ant-special", 3, 3)
ANT_H = 54                                      # standing height in logical px (about a fifth of the screen)
kR, kA, kS = ANT_H / R[0].height, ANT_H / A[0].height, ANT_H / S[0].height
AW, AH, AX, AY = 80, 64, 40, 63
HB = {"rect": [32, 18, 16, 45]}
def ant(name, frames_k, fps, loop=True, hitbox=HB):
    # all frames of one animation share the first frame's scale source; mixed sheets are normalised per sheet
    d = OUT / name; d.mkdir(parents=True, exist_ok=True); n = 0
    for f, k in frames_k:
        for s in SCALES:
            kk = k * s; img = f.resize((max(1, round(f.width * kk)), max(1, round(f.height * kk))), Image.LANCZOS)
            can = Image.new("RGBA", (AW * s, AH * s)); x = round(AX * s - img.width / 2); y = round(AY * s - img.height)
            if x < 0 or y < 0 or x + img.width > AW * s: WARN.append(f"{name}_{n:02d} clipped at @{s}x ({img.size})")
            can.paste(img, (x, y), img); harden(can).save(d / f"{name}_{n:02d}@{s}x.png", optimize=True)
        n += 1
    MAN["sprites"][name] = {"folder": name, "frameW": AW, "frameH": AH, "frames": n, "fps": fps, "anchor": [AX, AY], "loop": loop, "hitbox": hitbox}
ant("ant_idle", [(R[0], kR), (A[0], kA), (A[1], kA), (R[7], kR)], 4)
ant("ant_run", [(R[i], kR) for i in range(1, 7)], 12)
ant("ant_jump", [(A[i], kA) for i in (2, 3, 4)], 10, loop=False)
ant("ant_duck", [(A[5], kA)], 1, loop=False, hitbox={"rect": [26, 40, 28, 23]})
ant("ant_slash", [(A[i], kA) for i in (6, 7, 8)], 14, loop=False)
ant("ant_hurt", [(A[9], kA)], 1, loop=False)
ant("ant_trip", [(A[10], kA), (A[11], kA)], 8, loop=False)
ant("ant_death", [(S[1], kS), (S[2], kS)], 6, loop=False, hitbox=None)
ant("ant_spin", [(S[3], kS), (S[4], kS)], 14)
ant("ant_berserk", [(S[5], kS), (S[6], kS)], 14)
ant("ant_decay", [(S[7], kS), (S[8], kS)], 4, loop=False)

# ---------------- enemies (sheet rows) ----------------
EA, EB = cells("kit2-enemies-a", 4, 3), cells("kit2-enemies-b", 4, 3)
def enemy(base, row, h, fw, fh, anchor, hit, fps=8, flyer=False, anims=("walk", "attack", "death"), idx=None):
    k = h / row[0].height; ax, ay = anchor; mode = "centre" if flyer else "feet"
    idx = idx or {"walk": [0, 1], "attack": [2], "death": [3]}
    for a in anims:
        emit(f"{base}_{a}", [row[i] for i in idx[a]], fw, fh, ax, ay, k, fps if a == "walk" else 10, hit if a != "death" else None,
             loop=(a == "walk"), mode=mode)
enemy("enemy_crumb", EA[0:4], 22, 48, 32, (24, 31), {"circle": [24, 20, 10]})
enemy("enemy_roach", EA[4:8], 36, 48, 44, (24, 43), {"rect": [16, 10, 16, 33]})
TW = cells("kit2-ticketwasp", 3, 2)   # Knöllchenwespe (EnemyKind.ticketWasp), replaces the riot-helmet police wasp; same names
enemy("enemy_wasp", TW[0:4], 32, 56, 48, (28, 24), {"circle": [28, 24, 12]}, fps=14, flyer=True)
emit("enemy_wasp_ticket", [TW[4]], 20, 16, 10, 8, 12 / TW[4].height, 1, {"circle": [10, 8, 7]}, loop=False, mode="centre",
     extra={"note": "flying parking ticket (projectile)"})
emit("enemy_wasp_ticket_stuck", [TW[5]], 16, 16, 8, 8, 12 / TW[5].height, 1, None, loop=False, mode="centre",
     extra={"note": "overlay stuck on the ant while it is slowed"})
enemy("enemy_dung", EB[0:4], 34, 52, 44, (26, 43), {"rect": [14, 12, 24, 31]})
GP = cells("kit2-grandpa2", 4, 2)   # v2: real beetle faces (Frank's son found the human faces weird)
enemy("enemy_grandpa", GP, 40, 56, 48, (28, 47), {"rect": [16, 10, 20, 37]}, anims=("walk", "attack", "throw", "death"),
      idx={"walk": [0, 1], "attack": [2], "throw": [3], "death": [4]})
emit("enemy_grandpa_ball", [GP[5]], 12, 12, 6, 6, 10 / GP[5].height, 1, {"circle": [6, 6, 5]}, loop=False, mode="centre")
kg = 40 / GP[0].height
emit("enemy_grandpa_alt_walk", [GP[6]], 56, 48, 28, 47, kg, 1, {"rect": [16, 10, 20, 37]}, extra={"note": "beret variant, single frame; pair with enemy_grandpa_walk timing"})
emit("enemy_grandpa_alt_throw", [GP[7]], 56, 48, 28, 47, kg, 1, {"rect": [16, 10, 20, 37]}, loop=False)

# ---------------- boss ----------------
def floor_shadow(img, band=.12):
    a = np.array(img).astype(int); h = a.shape[0]; r, g, b = a[..., 0], a[..., 1], a[..., 2]
    low = np.arange(h)[:, None] > h * (1 - band); lum = (r + g + b) / 3
    sh = low & (b > g + 15) & (r > g + 10) & (lum < 120)
    a[..., 3] = np.where(sh, 0, a[..., 3]); im = Image.fromarray(a.astype(np.uint8)); return im.crop(im.getbbox())
B = [floor_shadow(x) for x in cells("kit2-boss", 3, 2)]; kb = 120 / B[0].height
BH = {"rect": [70, 30, 100, 100]}
emit("boss_king_idle", [B[0], B[1]], 220, 150, 110, 149, kb, 3, BH)
emit("boss_king_roll", [B[2]], 220, 150, 110, 149, kb, 1, BH, loop=False)
emit("boss_king_stunned", [B[3]], 220, 150, 110, 149, kb, 1, BH, loop=False, extra={"note": "weak spots exposed"})
emit("boss_king_defeated", [B[4]], 220, 150, 110, 149, kb, 1, None, loop=False)
emit("boss_ball", [B[5]], 96, 96, 48, 95, 92 / B[5].height, 1, {"circle": [48, 48, 44]}, loop=False,
     extra={"note": "rotate in code while it rolls; the king art already includes a ball for idle/roll poses"})

# ---------------- backgrounds ----------------
def bg(name, img, w, h, y=0, par=0.0, tile_=False):
    d = OUT / name; d.mkdir(parents=True, exist_ok=True)
    for s in SCALES:
        im = img.resize((w * s, h * s), Image.LANCZOS) if img.size != (w * s, h * s) else img
        im.save(d / f"{name}_00@{s}x.png", optimize=True)
    MAN["backgrounds"][name] = {"folder": name, "w": w, "h": h, "y": y, "parallax": par, "tile": tile_}
sky = raw("kit2-bg-sky").convert("RGBA"); k = 288 / sky.height; sky = sky.resize((round(sky.width * k), 288), Image.LANCZOS); x0 = (sky.width - 640) // 2
bg("bg_sky", sky.crop((x0, 0, x0 + 640, 288)), 640, 288, par=0.0)
far = key_magenta(raw("kit2-bg-far"), hard=False); k = 288 * 3 / far.height; far = far.resize((round(far.width * k), 288 * 3), Image.LANCZOS)
bg("bg_far", tile(far, 1024 * 3), 1024, 288, par=0.2, tile_=True)
mid = key_magenta(raw("kit2-bg-mid"), hard=False); mid = mid.crop(mid.getbbox())
k = 150 * 3 / mid.height; mid = mid.resize((round(mid.width * k), 150 * 3), Image.LANCZOS)   # houses ~2.8x the ant
P = 1024 * 3; mt = tile(mid, P) if mid.width > P + 60 else tile(mid, mid.width - 150)
can = Image.new("RGBA", (2048 * 3, 288 * 3)); x = 0
while x < 2048 * 3: can.alpha_composite(mt, (x, 242 * 3 - mt.height)); x += mt.width
can = can.crop((0, 0, 2048 * 3, 288 * 3))
bg("bg_mid", can, 2048, 288, par=0.5, tile_=True)
gr = key_magenta(raw("kit2-bg-ground"), hard=False); gr = gr.crop(gr.getbbox()); k = 56 * 3 / gr.height; gr = gr.resize((round(gr.width * k), 56 * 3), Image.LANCZOS)
P = 1024 * 3 // 2; t = tile(gr.crop((0, 0, P + 120, gr.height)) if gr.width >= P + 120 else gr, P if gr.width >= P + 120 else gr.width - 120)
strip = Image.new("RGBA", (1024 * 3, 56 * 3)); x = 0
while x < 1024 * 3: strip.alpha_composite(t, (x, 0)); x += t.width
bg("bg_ground", strip, 1024, 56, y=232, par=1.0, tile_=True)
MAN["backgrounds"]["bg_ground"]["note"] = "draw at y=232; the walkable top of the pipe/asphalt is about y=246-248"
json.dump(MAN, open(OUT / "manifest.json", "w"), indent=1, ensure_ascii=False)
print(len(MAN["sprites"]), "sprites,", len(MAN["backgrounds"]), "bg layers"); print("\n".join(WARN[:30]) or "no clipping")

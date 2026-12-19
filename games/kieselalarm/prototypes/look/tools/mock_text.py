#!/usr/bin/env python3
"""Add German UI text to the mockup frames in Atkinson Hyperlegible Bold (OFL). PROTOTYPE."""
import pathlib
from PIL import Image, ImageDraw, ImageFont
T = pathlib.Path(__file__).parent; OUT = pathlib.Path("mockups"); OUT.mkdir(exist_ok=True)
F = lambda s: ImageFont.truetype(str(T / "atkinson-bold.ttf"), s)
def raw(n):
    p = pathlib.Path(f"raw/{n}-0.png"); return Image.open(p if p.exists() else f"raw/{n}-0.webp").convert("RGBA")
def label(d, xy, s, size, fill=(255, 255, 255), stroke=(20, 16, 24), sw=None, anchor="mm"):
    d.text(xy, s, font=F(size), fill=fill, stroke_width=sw or max(2, size // 9), stroke_fill=stroke, anchor=anchor)
def pill(d, xy, s, size, bg=(20, 16, 24, 215), fg=(244, 241, 234), anchor="mm"):
    f = F(size); x0, y0, x1, y1 = d.textbbox(xy, s, font=f, anchor=anchor); p = size // 3
    d.rounded_rectangle((x0 - p, y0 - p, x1 + p, y1 + p), radius=size // 2, fill=bg); d.text(xy, s, font=f, fill=fg, anchor=anchor)
def callout(d, pt, txt, xy, size=26):
    d.line((pt, xy), fill=(244, 241, 234, 255), width=3); d.ellipse((pt[0] - 6, pt[1] - 6, pt[0] + 6, pt[1] + 6), fill=(244, 241, 234, 255))
    pill(d, xy, txt, size)
def save(img, name):
    img.convert("RGB").save(OUT / f"{name}.jpg", quality=88, optimize=True, progressive=True); print(name, img.size)

# 153a arsenal with invented weapon names
im = raw("mock-153a-f31e"); d = ImageDraw.Draw(im, "RGBA")
callout(d, (560, 320), "Kopf-Kanone", (700, 150))
callout(d, (385, 455), "Such-Raketen", (170, 560))
callout(d, (717, 440), "Kern-Schleuder", (860, 360))
callout(d, (770, 508), "Fühler-Laser", (900, 610))
label(d, (110, 52), "Hund", 44, fill=(242, 208, 96))
save(im, "153a-arsenal")
# 153b multi-touch
im = raw("mock-153b-fix"); d = ImageDraw.Draw(im, "RGBA")
for i, (x, y) in enumerate([(651, 210), (570, 520), (920, 620)], 1): label(d, (x, y), str(i), 40, fill=(255, 255, 255))
pill(d, (672, 712), "Drei Finger, drei Waffen, drei Ziele", 34)
label(d, (140, 90), "Wald", 40, fill=(242, 208, 96))
save(im, "153b-multitouch")
# 153c unlock
im = raw("mock-153c-fix"); d = ImageDraw.Draw(im, "RGBA")
label(d, (672, 108), "Such-Raketen!", 44, fill=(59, 38, 6), stroke=(255, 236, 170), sw=3)
pill(d, (672, 712), "Wort gelöst: neue Waffe", 30)
save(im, "153c-unlock")
# 154a operating room: spelling task on the monitor
im = raw("mock-154a-nb3e"); d = ImageDraw.Draw(im, "RGBA")
cx, cy = 1062, 370
label(d, (cx, cy - 70), "Schreib den Satz:", 30, fill=(180, 255, 150), stroke=(10, 30, 12), sw=2)
label(d, (cx, cy - 12), "Der Hun_ bellt", 40, fill=(255, 255, 255), stroke=(10, 30, 12), sw=3)
label(d, (cx, cy + 40), "laut.", 40, fill=(255, 255, 255), stroke=(10, 30, 12), sw=3)
pill(d, (cx - 60, cy + 100), "d", 34, bg=(14, 92, 92, 255)); pill(d, (cx + 60, cy + 100), "t", 34, bg=(14, 92, 92, 255))
pill(d, (330, 712), "Wiederbelebung 2 von 3", 28)
save(im, "154a-operating-room")
# 154b revived cyborg ant
im = raw("mock-154b-nb3e"); d = ImageDraw.Draw(im, "RGBA")
callout(d, (720, 545), "Roboterbein", (960, 640))
callout(d, (665, 215), "Metallkiefer", (900, 170))
pill(d, (330, 70), "Wieder da!", 38, bg=(14, 92, 92, 230))
save(im, "154b-revived")
# 156a turn the phone
im = raw("mock-156a-nb3e"); d = ImageDraw.Draw(im, "RGBA")
label(d, (378, 812), "Dreh dein Handy!", 54, fill=(59, 38, 6), stroke=(255, 240, 200), sw=3)
save(im, "156a-turn-phone")
# 156b portrait kart: letter gates spell "Rad", HUD word slot
im = raw("mock-156b-fix"); d = ImageDraw.Draw(im, "RGBA")
for (x, y, s), ch in zip([(445, 118, 60), (362, 322, 64), (445, 558, 70)], ["d", "a", "R"]): label(d, (x, y), ch, s, fill=(255, 255, 255))
pill(d, (378, 52), "Fahr durch: R · a · d", 34)
save(im, "156b-portrait-kart")
# 157 first-person drive: words on signs, tilt hint
im = raw("mock-157-nb3e"); d = ImageDraw.Draw(im, "RGBA")
for (x, y, s), w in zip([(262, 396, 46), (549, 314, 30), (805, 318, 30), (1068, 334, 40)], ["Hund", "Walt", "Wald", "Hunt"]):
    label(d, (x, y), w, s, fill=(40, 26, 12), stroke=(236, 214, 170), sw=2)
pill(d, (190, 712), "Kippen = lenken", 28); pill(d, (1150, 712), "Nur richtige Wörter treffen", 28)
save(im, "157-first-person")

#!/usr/bin/env python3
"""German text for the gritty v5 mockups (Atkinson Hyperlegible Bold). Positions are fractions of the frame. PROTOTYPE."""
import pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from mock_text import raw, label, pill, F
from PIL import Image, ImageDraw
OUT = pathlib.Path("mockups/v5"); OUT.mkdir(parents=True, exist_ok=True)
def P(im, fx, fy): return (round(fx * im.width), round(fy * im.height))
def call(d, im, pt, txt, at, size=26):
    a, b = P(im, *pt), P(im, *at); d.line((a, b), fill=(240, 232, 214, 255), width=3); d.ellipse((a[0]-6, a[1]-6, a[0]+6, a[1]+6), fill=(240, 232, 214, 255)); pill(d, b, txt, size)
def ring(d, im, c, n):
    x, y = P(im, *c); r = 46; d.ellipse((x-r, y-r, x+r, y+r), outline=(255, 255, 255, 230), width=5); d.ellipse((x-r-8, y-r-8, x+r+8, y+r+8), outline=(255, 255, 255, 90), width=3)
    label(d, (x + r, y - r), str(n), 34)
def save(im, n): im.convert("RGB").save(OUT / f"{n}.jpg", quality=88, optimize=True, progressive=True); print(n, im.size)

im = raw("v5-153a-clean"); d = ImageDraw.Draw(im, "RGBA")
call(d, im, (.39, .29), "Kopf-Kanone", (.56, .30)); call(d, im, (.21, .44), "Such-Raketen", (.15, .86))
call(d, im, (.62, .40), "Kern-Schleuder", (.72, .14)); call(d, im, (.41, .13), "Fühler-Laser", (.30, .07))
label(d, P(im, .07, .07), "Hund", 40, fill=(242, 208, 96)); save(im, "153a-arsenal")
im = raw("v5-153b-clean"); d = ImageDraw.Draw(im, "RGBA")
for i, c in enumerate([(.658, .165), (.52, .68), (.715, .43)], 1): ring(d, im, c, i)
pill(d, P(im, .5, .94), "Drei Finger, drei Waffen, drei Ziele", 32); save(im, "153b-multitouch")
im = raw("v5-153c-clean"); d = ImageDraw.Draw(im, "RGBA")
label(d, P(im, .5, .148), "Hund", 40, fill=(40, 26, 12), stroke=(236, 214, 170), sw=2)
pill(d, P(im, .5, .94), "Wort gelöst: Such-Raketen angeschraubt", 30); save(im, "153c-unlock")
im = raw("v5-154a-clean"); d = ImageDraw.Draw(im, "RGBA"); cx, cy = P(im, .79, .275)
label(d, (cx, cy - 44), "Schreib den Satz:", 21, fill=(180, 255, 150), stroke=(10, 30, 12), sw=2)
label(d, (cx, cy - 6), "Der Hun_ bellt", 27, fill=(255, 255, 255), stroke=(10, 30, 12), sw=3)
label(d, (cx, cy + 28), "laut.", 27, fill=(255, 255, 255), stroke=(10, 30, 12), sw=3)
pill(d, (cx - 50, cy + 175), "d", 32, bg=(14, 92, 92, 255)); pill(d, (cx + 50, cy + 175), "t", 32, bg=(14, 92, 92, 255))
pill(d, P(im, .2, .94), "Wiederbelebung 2 von 3", 28); save(im, "154a-operating-room")
im = raw("v5-154b-clean"); d = ImageDraw.Draw(im, "RGBA")
call(d, im, (.40, .68), "Roboterbein", (.17, .90)); call(d, im, (.535, .385), "Metallkiefer", (.76, .10))
pill(d, P(im, .14, .08), "Wieder da!", 36, bg=(14, 92, 92, 235)); save(im, "154b-revived")
im = raw("v5-156a-clean"); d = ImageDraw.Draw(im, "RGBA")
label(d, P(im, .5, .162), "Dreh dein Handy!", 42, fill=(40, 26, 12), stroke=(236, 214, 170), sw=2); save(im, "156a-turn-phone")
im = raw("v5-156b-clean"); d = ImageDraw.Draw(im, "RGBA")
for c, ch, s in [((.462, .355), "R", 56), ((.595, .21), "a", 44), ((.508, .121), "d", 50)]: label(d, P(im, *c), ch, s, fill=(40, 26, 12), stroke=(236, 214, 170), sw=2)
pill(d, P(im, .5, .03), "Fahr durch: R · a · d", 32); save(im, "156b-portrait-kart")
im = raw("v5-157-clean"); d = ImageDraw.Draw(im, "RGBA")
for c, w, s in [((.118, .47), "Hund", 46), ((.338, .435), "Walt", 30), ((.664, .34), "Wald", 32), ((.889, .19), "Hunt", 40)]:
    label(d, P(im, *c), w, s, fill=(40, 26, 12), stroke=(236, 214, 170), sw=2)
pill(d, P(im, .14, .94), "Kippen = lenken", 26); pill(d, P(im, .84, .94), "Nur richtige Wörter treffen", 26); save(im, "157-first-person")

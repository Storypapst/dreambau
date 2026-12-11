# v3: the scroller level in the real look (dreambau-docs#132)

Same level and learning mechanics as v2 (correction flow, retry, return after 2 words, campfire,
three boss plates); new renderer and the look session's game kit (`kit-look/`, copied from
`prototype/kieselalarm-look` commit 13ef0cd, drops 1 and 2). Throwaway, never merged.

Build: `python3 build.py` (src.html + art.js + render.js + shared helpers + voice clips + font +
kit 1x, backgrounds re-encoded as WebP) gives `index.html`, 2.5 MB. `KIT_RES=2 python3 build.py`
builds the 2x HD variant if `kit-look/2x/` is copied in (see "Rejected" below).

## How it is built

- Logical screen height about 288 px (integer scale per device); the world keeps v2 units and is
  drawn ×1.26, so every bot-tuned gameplay number from v2 still holds. Kit art is drawn 1:1.
- The canvas is the logical size; CSS scales it with `image-rendering: pixelated`. Sub-pixel
  scrolling and screen shake are a CSS transform. Letters, power titles and hearts are drawn crisp on a
  second canvas at device resolution, which only clears the rectangles it drew last frame.
- Zones follow word progress: dusk (words 1–3), rainy noir (4–6), radiation (7–9 and boss), with a
  2.5 s crossfade. Parallax from the kit manifest (sky 0, far 0.2, mid 0.5, ground 1.0).
- Blood setting (⚙): red (default), green goo, off (dust), using the kit's decals and bursts.
  Chainsaw ants split into top and bottom halves (sword kill always, otherwise half of the time).
- Letters use the embedded Atkinson Hyperlegible font (l/I fix kept), white with a dark outline on the
  kit's letter pebble (quick choice) and letter tile (whole word).

## Round 1 (before the official kit: placeholders, then the look session's play assets)

Built the loader and renderer against code placeholders with the agreed sizes, then imported the
look session's high-resolution play assets (backgrounds split into far and ground, ant rig baked
in the browser with the same leg and arm maths) to test integration early.

Self-review (contact sheets on iPhone 15, iPhone SE, iPad, landscape), three worst problems:
1. The ant disappeared in the dark zones. Fix: cyan rim (cyan stays the player's colour).
2. In the boss fight the floating letters sat on top of the boss, and on narrow screens (iPad,
   393 px logical) they piled into one unreadable stack. Fix: letters stay left of the boss in a
   grid sized to the free width.
3. Hearts too small to read on a phone. Fix: twice the size.
Also found: a capital "I" appeared as a random distractor next to the "l" of "Vogel", exactly the
pair the font fix was meant to separate. Fix: random distractors are lowercase and never i or l.

Bots (placeholder-era build): speller 2:38, ignorer never breaks the boss (0 deaths), guesser
2:32 (lucky: only 2 wrong) and 5:52.

## Round 2 (official kit, drops 1 and 2)

Integrated the kit manifest as delivered: four background layers per zone, ant (idle, run, jump,
slide, throw, slash, hurt, death), beetle, spitter (idle, telegraph, shoot), bee, chainsaw ant
(walk, rev, charge, halves), boss (plates 0–3, telegraph, slam, stunned), bottle cap, thorn wire,
campfire, all 18 word powers, splatter / goo / dust decals and bursts, hit flash, letter bases.

Performance first (Playwright iPhone 15 landscape, CDP CPU throttling ×4, speller plays the whole
level; desktop headless Chromium is a proxy):

| Build | Load to playable | Frame work p50 / p95 / max | Long tasks > 50 ms |
|---|---|---|---|
| Placeholders, full-resolution blit | 1.4 s | 4.3 / 7.4 / 33 ms | 74 |
| Low-res canvas scaled by CSS, text overlay | 1.1 s | 2.2 / 4.3 / 19 ms | 1 |
| Kit 2x (HD) | **4.5 s** | 2.9 / 5.0 / 19 ms | **> 100**, clustered on zone crossfades |
| Kit 1x, WebP backgrounds | 2.1 s | 2.8 / 4.8 / 65 ms | 2 |
| + art pre-warmed on the title screen, voices decoded on the title screen (offline audio context), flat overlay backgrounds (final) | 1.7–1.9 s | 2.2 / 3.9 / 21 ms | 1, 1 and 2 in three runs (51–58 ms) |

Rejected: the 2x HD kit. It looks sharper, but load time (4.5 s) and long tasks fail the bar.
The remaining long tasks are 1–8 ms over the limit, not tied to a game action (two at the start
tap, the others at random moments, most likely garbage collection); the acceptance point "no long
task > 50 ms" is therefore **not fully met**.

Self-review with the kit, three worst problems:
1. My placeholder zone tint and radiation glow were still drawn on top of the kit's already-lit
   backgrounds; the radiation zone turned green mush. Fix: no extra tint or glow over kit backgrounds.
2. The spitter and the walker look alike at this size; the shot warning was lost. Fix: a pulsing pink
   ring and "!" above a spitter about to shoot (pink = enemy harm only).
3. Quick-choice letter pebbles overlapped tall ground enemies (chainsaw ant). Fix: pebbles float higher.

## Final check (this build)

| Bot | Result | Time | Boss | Deaths (before boss) |
|---|---|---|---|---|
| speller | won | 2:38 | 24 s | 0 |
| ignorer | boss not beaten (stopped at 7:00) | – | – | 1 (1) |
| guesser | won | 5:15 | 3:06 | 1 (0) |
| guesser | won | 3:02 | 39 s | 0 |

Missed words returned after 2 other words 21 times, after 1 once. No console errors in any bot,
perf or contact-sheet run. Contact sheets (dusk, noir, radiation, boss, correction):
`shots/contact-iphone15.png`, `shots/contact-iphoneSE.png`, `shots/contact-ipad.png`
(the `-round2-before` sheets show the state before the round 2 fixes).

Not verifiable here: safe areas under a real notch or home bar (Playwright does not emulate
`env(safe-area-inset-*)`; the HUD and buttons use them), Safari audio, touch feel.

## Round 3: camera zoom (map session review of drop 1)

Request: at 288 logical px the ant is 15 % of the screen height and a beetle 8 %; in the frames
Frank chose the ant was about a quarter of the height. Try a zoom of 1.3–1.5×.

Built three variants (logical height is now a build parameter, `LH`):

| Variant | Look | Load | Frame work p95 | Long tasks |
|---|---|---|---|---|
| 288, kit 1x (round 2) | ant 15 % of height, beetles tiny | 1.7–1.9 s | 3.9 ms | 1–2 (51–58 ms) |
| 210, kit 2x (WebP) | sharpest, ant ~21 % | **3.7 s** | 4.3 ms | 1 (75 ms), frames dropped |
| **210, kit 1x (chosen)** | ant ~21 %, art pixels 1.37× larger | 1.8 s | 4.0–4.6 ms | 1 (54–60 ms) |

Before/after: `shots/zoom-before-288.png`, `shots/zoom-after-210.png`; all three side by side:
`shots/zoom-compare-288-210x1-210x2.png`. 2x stays rejected on load time.

The zoom shows less of the road ahead (logical width ~446 instead of ~640 on an iPhone 15), which
made the level harder: spit hits rose from about 10 to 13–21 per run and one guesser could not
beat the boss. Re-tuned for the smaller view:
- spitters only start their shot once they are fully on screen;
- the boss shockwave travels slower in proportion to the visible width (it reached the ant in 1.1 s);
- in the boss fight the whole-word tiles are drawn at their native 28 px size in an even grid
  that starts at the left edge, stays under the word lock and left of the boss, and does not drift
  (on iPhone SE and iPad the tiles had overlapped or slid under the hearts).

Bots on the zoomed build:

| Bot | Result | Time | Boss | Deaths |
|---|---|---|---|---|
| speller | won | 2:39 | 24 s | 0 |
| ignorer | boss not beaten (7:00) | – | – | 1 (0 before the boss) |
| guesser (run A) | won | 3:11 | 60 s | 0 |
| guesser (run A) | won | 6:19 | 4:01 | 1 |
| guesser (run B) | won | 4:30 | 2:24 | 1 |
| guesser (run B) | boss not beaten in 7:00 | – | – | 3 (only 1 of 7 attempts right) |

Returns (last two bot runs): 36 after 2 words, none after 1. No console errors. Contact sheets updated:
`shots/contact-iphone15.png`, `shots/contact-iphoneSE.png`, `shots/contact-ipad.png`.

Still open: one long task of 54–60 ms per throttled run, at the start tap (the "no long task
> 50 ms" point is not strictly met).

## Round 4: stronger zoom and the map session's review (35f537c)

Map session decision: the long task at the start tap is accepted; performance work stops here.
Measured from the map session's screenshots, the ant was still only ~9 % of the screen height at 288
and the action a thin strip at the bottom. Target: ant ≥ 16–18 %, beetles ≥ 10 %, boss ≥ 35 %,
ground near 85 % of the height, at least 1.5 s of visible run-ahead.

Changes:
- Logical height 180 (was 210; 288 originally), ground line at 85 % of the screen, ant at 14 %
  from the left edge (run-ahead about 5 s at run speed). Kit 1x drawn nearest-neighbour.
- Boss stands partly off the right edge on narrow screens; boss-fight letters use a grid of free
  cells (left of and above the boss, under the word lock) with room for their bobbing, shrinking
  the tiles until all fit; on very narrow screens they may cover the boss but never each other.
  Boss-fight letters no longer drift. A boss-fight word now times out after 25 s (it is skipped and
  comes back), because without drift a stuck child would otherwise never get past it.
- Hurt flash is an edge vignette on the outer 15 % bands only; the inner 70 % stays untinted
  (measured: centre colour unchanged), plus the ant's white blink.
- All floating words and banners ("DER MÜLLKÖNIG!", "WISCH HOCH: SPRINGEN!", "AUA", comic words)
  are drawn crisp in Atkinson Hyperlegible on the overlay. Banners share one slot under the word
  lock and wait while a word-power title is shown.
- World letters are not drawn while the correction screen is open.

New bot assertions (every poll): pairwise distance of live letter tiles ≥ tile size; banner and
power-title boxes never overlap; no world letter drawn during the correction; red-tinted pixels
≤ 40 % of the frame (sampled about once a second from the game canvas).

The first run with the assertions found 1–2 % of polls with touching boss-fight tiles (bobbing
inside cells of exactly tile size) and 30–50 banner overlaps (a banner already showing when a power
started). Both fixed; then the guessers got stuck at the boss because a word without drift never
timed out, hence the 25 s timeout.

| Bot | Result | Time | Boss | Deaths (before boss) | Tile overlaps | Banner overlaps | Letters in correction | Red max |
|---|---|---|---|---|---|---|---|---|
| speller | won | 2:38 | 24 s | 0 | 0 / 4208 | 0 | 0 | 15 % |
| ignorer | boss not beaten (7:00) | – | – | 2 (0) | 0 / 61484 | 0 | 0 | 17 % |
| guesser | won | 3:08 | 65 s | 0 | 0 / 5113 | 0 | 0 | 14 % |
| guesser | won | 5:12 | 94 s | 1 (1) | 0 / 3731 | 0 | 0 | 16 % |

Returns: 24 after 2 words, 1 after 1. No console errors. Perf (iPhone 15 landscape, CPU ×4):
load 1.9 s, page 2.5 MB, frame work p50 2.3 ms, p95 4.7 ms; long tasks 50 and 69 ms (accepted).
Contact sheets: `shots/contact-iphone15.png`, `shots/contact-iphoneSE.png`, `shots/contact-ipad.png`.

## Round 5: polish after the map session's check of Version 3

1. "AUA" (and every small floating word) could pop up exactly over a floating letter. Small words
   now move below any letter they would cover; new bot assertion: no small text box intersects a
   live letter box.
2. The last power title showed through behind the end screen. Power titles, banners and letters
   are cleared when the end screen opens.
3. On tablets the start screen, word lock, correction, campfire panel, settings and buttons now
   scale with `zoom: min(vw,vh)/420`, clamped to 1–1.4 (iPad 11-inch: 1.4; phones unchanged).
   The canvas HUD already scales with the screen height. Screenshot: `shots/ipad-ui-scale.png`.

No gameplay numbers changed.

| Bot | Result | Time | Boss | Deaths | Tile overlaps | Banner overlaps | Text on letters | Letters in fix | Red max |
|---|---|---|---|---|---|---|---|---|---|
| speller | won | 2:41 | 24 s | 0 | 0 / 4547 | 0 | 0 | 0 | 16 % |
| ignorer | boss not beaten (7:00) | – | – | 2 | 0 / 59083 | 0 | 0 | 0 | 13 % |
| guesser | won | 5:10 | 51 s | 1 | 0 / 1798 | 0 | 0 | 0 | 15 % |
| guesser | won | 5:07 | 65 s | 1 | 0 / 3242 | 0 | 0 | 0 | 13 % |

Returns: 28 of 28 after 2 words. No console errors.

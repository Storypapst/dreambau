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

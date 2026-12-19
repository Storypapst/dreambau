# Kieselalarm look — iteration log (PROTOTYPE, throwaway)

Question (dreambau-docs#131): what does the Asphalt direction look like as a top-down pixel city mixing steampunk, a GTA-like street and art nouveau, with over-the-top, funny red splatter, and does it read at phone size?

Every image call is in `calls.jsonl` (model, prompt, settings, reference files, cost). Prompts are in `prompts/`.
Review sheets in `review/` show every candidate side by side at 390 px wide (iPhone width in points).

Review checklist used on every round, at 390 px wide:

1. Can you find the ant in under a second?
2. Can you tell enemies, the player's bullets, enemy bullets and pickups (crumbs, letters) apart?
3. Does the boss read as "armoured, barely scratched"?
4. Does the splatter read as slapstick, not gore?
5. Is the take clearly different from the other two?

## Round 0: model shootout (take 1 prompt, one image each)

| Candidate | Verdict |
|---|---|
| Flux 3.1 (`r0-flux31`) | Strongest pixel texture, dense city, good splats. Ant small. |
| Nano Banana 3 (`r0-nb3`) | Cleanest composition and readable road, but reads as a smooth mobile cartoon. |
| Seedream 5.5 (`r0-sd55`) | Richest light and detail, painterly, not pixel. Slow (27 s) and pricier. |

Finding: **none of the three models produce true pixel art.** They make "pixel-flavoured illustration": soft edges, no pixel grid, hundreds of colours.

## Round 1: three takes × four candidates (Flux ×2, NB3, Seedream)

Prompt change: road runs vertically through the frame; style text asks for a native resolution plus a nearest-neighbour upscale.

- Take 1 best: `r1-t1-flux31b`. Strong horde, readable D/T pickups. Still not on a grid.
- Take 2 best: `r1-t2-sd55` (dusk light) and `r1-t2-flux31b`. Seedream is painterly, Flux is pixel-ish.
- Take 3 best: `r1-t3-flux31a`. The stained-glass frame works, but the frame eats about 8% of the width on each side.
- Problem across takes: **the ant, beetles and bee look different in every image.** That fails "same cast".
- Phone-size issues: the ant is too small in NB3 frames; the cyan "tink" sparks on the boss can be mistaken for player bullets.

## Round 2: one cast, used as the reference for every frame

- Generated a character sheet (`r2-cast-nb3`, `r2-cast-flux31`). The NB3 sheet won: friendlier for children, bullseye hit zones read clearly, and the four ant directions are already consistent.
- Every frame was then made with an edit model using the cast sheet as image 1 (NB3 edit and Flux 3.1 edit, two each per take).
- Result: **the cast is now the same in all frames.** Flux 3.1 edit keeps the ant biggest and the composition clearest; NB3 edit is cleaner but makes the ant smaller.
- Fixes in the prompt: white "tink" sparks (cyan is reserved for the player); hero about 13% of the screen width with empty asphalt around it.
- Picks: take 1 `r2-t1-f31e-b`, take 2 `r2-t2-f31e-b`, take 3 `r2-t3-nb3e-b`.
- Pixel test: snapping `r2-t1-f31e-b` to 216 px wide with an adaptive 32-colour palette **lost the purple, cyan and pink.** Greys dominate the frame, so the median-cut palette spends its colours on asphalt. A **fixed 32-colour palette** (`tools/palette.py`) with ramps reserved for the gameplay colours fixed it. That is real 16-bit pixel art: one colour per pixel, on a grid.

## Round 3: splatter over the top, differentiate the takes

- Splatter prompt (all takes): a beetle chainsawed in two, a cartoon fountain of ketchup-red ink, stars, "SPLAT!", X-eyes and tongues out, red drips on the blade, smears on the barrier. Every model drew it as slapstick. None refused.
- Take 1: `r3-t1-nb3e` is the funniest (two shell halves, tongues out, a fountain). Snapped to 216 px with the fixed palette → `frames/take1-16bit.png`.
- Take 2: rainy night. The light pools, reflections and siren glow make it the "lighting" take. Pick `r3-t2-f31e-b`.
  - Phone-size problem: pink and red reflection streaks on the road compete with the hot pink enemy orbs.
- Take 3: stronger art nouveau in the world: a Paris-metro arch over the SPRAY garage, mosaic pavement, an enamel HUD cartouche. Pick `r3-t3-f31e-b`.
  - Phone-size problems: small D/T pickups, crumbs that vanish on ochre paving, the ant too small.

## Round 4: readability fixes

- Take 2 (`r4-t2-f31e-b`): road reflections limited to amber and blue. Hot pink is now reserved for enemy shots, which got a white core. The enemy shots now pop.
- Take 3 (`r4-t3-f31e-b`): D/T pickups twice as big (teal hexagons with gold rims), crumbs golden-white with a sparkle, ant +20%, grunts +20%, pavement muted, and no blood on the boss (the standard gun only goes "tink").
  - Side effect: the two lying beetles lost most of their red puddles. Worth restoring if this take wins.
- Snapping test: an adaptive palette plus protected accents works for take 2 (432 px, 96 colours) → `frames/take2-hdpixel.png`.
  - The same method turned the purple beetles brown in take 3. The beetle purple is muted there, so it maps to brown before it maps to the protected purple. Take 3 is therefore shown unsnapped.
  - Lesson for production: **every take needs a palette designed by hand that protects the gameplay colours.** Automatic palettes break on small sprites.

## Final frames

| Take | File | Native pixels | Palette | Source |
|---|---|---|---|---|
| 1 Crisp 16-bit | `frames/take1-16bit.png` | 216 × 384, ×5 | fixed 32 colours | NB3 edit, snapped |
| 2 HD pixel, rainy night | `frames/take2-hdpixel.png` | 432 × 765, ×2 | 96 adaptive + 13 protected | Flux 3.1 edit, snapped |
| 3 Art-nouveau pixel | `frames/take3-nouveau.png` | 768 × 1360 (model output) | model's own | Flux 3.1 edit |

Self-critique at 390 px:

| | Ant found < 1 s | Bullets vs pickups | Boss armoured | Splatter funny | Distinct |
|---|---|---|---|---|---|
| 1 | yes (cyan outline, empty lane) | yes; gold D/T are the biggest shapes | yes, "tink" | yes, strongest gag | yes, flat daylight, grid |
| 2 | yes (cyan glow) | yes after round 4; rain noise is busy | yes | yes | yes, night and light |
| 3 | yes after round 4 | yes after round 4 | yes | weaker after round 4 | yes, warm poster palette, ornament |

## Production check: a consistent sprite (round 5)

Same cast sheet as reference. Asked for a 4 × 6 sheet: the ant walking down, up, left and right (4 frames each), then the beetle walking down and right, on a magenta key background.

| | Nano Banana 3 edit (2K) | Flux 3.1 edit (2K) |
|---|---|---|
| Identity across 24 cells | very consistent (goggles, backpack, saw, stripes, cyan outline) | consistent |
| Correct direction per row | 4/4 rows correct | wrong: a back view in the "down" row, a front view in the "up" row, left/right mixed within rows |
| Walk cycle | weak: legs barely move; changes are mostly steam and saw wobble | almost static (1–6% silhouette change) |
| Scale drift | small (height ±2%) | one cell 20% bigger |
| Background | clean #FF00FF, keyable | pink with grid lines, needs manual keying |
| True pixel grid | no (soft edges; a dotted outline after snapping to 64 px) | no |

`tools/sprite_check.py` measures silhouette change and size per frame. `tools/sprite_gif.py` keys the background, registers each frame on its bottom centre, snaps it to 64 px and writes the GIFs in `sprites/`.

Verdict: **an edit model with a reference sheet gives a consistent character, not a usable animation.** Production would need one of these:

1. A pipeline from reference to keyframe. Generate one clean master pose per direction with NB3 edit, then hand-animate the walk (4–6 frames) in Aseprite on a fixed 32 × 32 or 48 × 48 grid with the locked palette. About 0.5–1 day per character for four directions.
2. Or a paper-doll rig: a body, 6 legs, a saw and a backpack as separate parts, animated in SpriteKit with procedural leg swings. Cheaper for 6-legged insects, and it keeps the art consistent by construction.
3. In both cases, hand clean-up of outlines and palette after any AI step, and one palette file per take that the snap tool enforces.

## Cost

See `calls.jsonl`: 46 image calls, about **1.82 USD** in total (budget: 5 USD).

---

# Round 2 of the review: Frank's mix (11 Dec 2026)

Frank's feedback on the three takes:

- Take 3 (art-nouveau pixel) is the base.
- The lighting is too flat. Combine it with the rainy night from take 2 and try a noir version. A day-night cycle can come later.
- Bring back the funnier splatter from takes 1 and 2.
- Animate the chainsaw.
- The ant gets fat cannons.

## Round 6: the mix, with four references

- References: image 1 cast sheet, image 2 take 3 (composition and world), image 3 take 2 (lighting), image 4 take 1 round 3 (splatter).
- Prompts: `prompts/mix6_common.txt` plus `mix6_rain.txt` or `mix6_noir.txt`. Candidates: Flux 3.1 edit ×2 and NB3 edit ×1 for each.
- Finding: with four references, both models drift toward the composition of images 3 and 4. Only `r6-rain-f31e-b` kept the art-nouveau layout (metro arch, mosaic, teal hexagon letters) and took the rain light and the splatter. It is the mix.
- Not one noir candidate turned out noir: the world stayed colourful.

## Round 7: noir and dusk as single-image edits of the mix

- One reference keeps the composition. `prompts/noir7.txt`, `prompts/dusk7.txt`.
- Noir: Flux made the scene only slightly darker. NB3 (`r7-noir-nb3e`) drew a nearly monochrome blue-grey world in which only the gameplay sprites keep their colour.
  - At phone size this is the most readable frame of all. Selective colour enforces the colour rule by construction.
- Dusk (`r7-dusk-f31e`): golden hour on dry asphalt. It is the "day" end of a day-night cycle.
  - Weakness: the golden crumbs stand out less from the warm ground.
- Proposal for the spec: a run goes from dusk to rainy night, and the boss comes in noir. That is one tileset with three lighting states, not three sets of art.

## Round 8: chainsaw animation and weapon sheet (2K, cast sheet as reference)

Chainsaw sheet (`prompts/saw8.txt`), 3 × 2 cells: idle rev ×2, wind-up, swing, impact (a beetle cut in half with an ink fountain), follow-through.

- Flux 3.1 edit stays in one view, so the six poses read as an animation (`sprites/saw-flux.gif`). It faces the camera, though, not up the road.
- NB3 edit starts in the requested back view, then turns sideways mid-swing, so the animation jumps (`sprites/saw-nb3.gif`).
- Lesson: attack animations made of clearly different key poses work much better than walk cycles. Production needs:
  - AI key poses in back view;
  - in-betweens by hand;
  - the chain rattle as a two-frame loop in the engine.

Weapon sheet (`prompts/guns8.txt`), 2 × 2 cells: brass pea-shooter, steam gatling, oversized art-nouveau cannon, rocket launcher with a grinning rocket.

- NB3 keeps the ant identical, with its cyan outline.
- Flux draws richer ornament, but the ant shrinks and loses its outline.
- Production: weapons as separate sprites attached to a hand point.

## Round 9: the fat cannon in the scene

`prompts/cannon9.txt` edits the mix with the weapon sheet as the second reference. The ant fires the art-nouveau cannon, the boss loses an armour plate, "KA-BOOM!", swirly eyes and a health bar down by a third.

- `r9-cannon-nb3e`: the ant clearly holds the cannon. Pick.
- `r9-cannon-f31e-b`: kept the chainsaw and floated the cannon beside it.
- `r9-cannon-f31e-a`: correct, but the boss hit is less clear.

## Round 2 finals (`frames/round2/`)

| File | What |
|---|---|
| `mix-dusk.png` | dusk / day end of the cycle |
| `mix-rain.png` | the mix: art-nouveau world, rainy-night light, take 1 splatter |
| `mix-noir.png` | noir with selective colour (proposed for boss fights) |
| `mix-cannon.png` | the fat cannon knocks an armour plate off the boss |

Open issues for the spec:

- Style frames show far more at once than a wave should: at most two letters and two puddles on screen at a time.
- A hand-made palette that protects the beetle purple is still needed before the true pixel snap.

Cost after round 9: 63 calls, about 2.66 USD.

---

# Round 3: the overgrown trash city as a side-scroller (11 Dec 2026)

The new brief from Frank came through the map session and is recorded in the #131 description under "Frank's direction, second round".

- World: an overgrown trash city at ant scale (matchbox and cola-can houses), with art-nouveau ornament from wire and bottle glass, nature, and green radiation deeper in.
- Format: a side-scroller in landscape.
- Weapons: nature weapons (pebbles, a thorn sword, kicks); chainsaw ants become enemies.
- Word power: a giant dog paw stomps the horde when "HUND" is spelled right.

Prompts are in `prompts/v3/`; images are `raw/v3-*`.

## v3 cast (side view)

`v3-cast-nb3` (NB3, 2K) beat `v3-cast-flux`: correct ant scale and a real stomping paw. Flux drew the ant like a person walking upright, and its paw is seen from below.

## v3 rounds

| Round | What | Finding |
|---|---|---|
| r1 | 3 takes (dusk / rainy noir / radiation) × NB3 edit + 2 Flux edits, cast as reference | Flux drew human cottages and a fantasy castle, missing "trash city at ant scale". NB3 got the scale (giant cans, matchboxes, cardboard) and a huge paw. Picked NB3 for every take. |
| r2 | single-image edits: wire/bottle-glass art nouveau, clear platform, bigger splatter | Edits were too timid. Flux added bottle-glass arches to dusk and the radiation zone; the splatter stayed tame. |
| r3 | cast + r2 frame as references, stronger brief | Chainsaw ants changed from red to orange-brown: red ants merged with the red splatter, so the slice gag did not read. The tall ink fountain and the flying chainsaw came back. NB3 kept the horde and paw; Flux dropped the horde. |
| r4 | noir push (b), ant recolour (c) | NB3 gave real selective-colour noir: a grey world, with the gameplay sprites in full colour. |

Finals in `frames/round3/`: `trash-dusk.png` (v3-r3-a-nb3e), `trash-noir.png` (v3-r4-b-nb3e), `trash-radiation.png` (v3-r4-c-nb3e).

Checked at 844 px wide (an iPhone held sideways):

- The ant reads in under a second in all three frames.
- The paw and the "HUND" banner read instantly.
- In the radiation zone, green light and the yellow crumbs and letters sit close together, so pickups there need a stronger outline.
- In the dusk frame the platform is the least clear.
- Colour rule addition: green is for radiation light only.

## Production test: a parts rig vs. an AI run cycle

- `v3-parts-nb3e`: NB3 drew a clean cut-out sheet: a body without legs (with visible leg sockets), two legs and the thorn sword, on #FF00FF.
- `tools/rig.py`:
  - cuts out the parts with connected components after keying out the magenta;
  - animates six legs in an ant tripod gait with a body bob;
  - uses a front leg as the arm and swings the sword through wind-up, strike and follow-through;
  - snaps the result to pixels.
- Output: `sprites/rig-run.gif` and `sprites/rig-run-swing.gif`.
- `v3-run-nb3e` is an AI-drawn 6-frame side-view run, turned into `sprites/ai-run.gif`.

Verdict:

- **The rig solves the stiff walk cycle.** Every frame shows the identical character, the motion is smooth and has any number of frames, and an ant-correct six-leg gait is possible. New actions (pebble throw, kick, other weapons) only need a new part.
- Gaps before production:
  - the legs are single rigid bones (they need a knee);
  - there is no visible arm, so the sword floats;
  - the pivots need hand tuning once.
- In SpriteKit this becomes an SKNode hierarchy with SKActions, or a Spine/DragonBones-style rig.
- The AI side-view run is much better than the top-down walk in round 1: identity holds and the legs alternate. But the ant runs like a two-legged human, and in the last frame its expression changes.
- Recommendation: the rig for locomotion and weapons; AI single poses for expressive moments (hit, victory, the paw).

Cost: 91 calls in total, about 3.99 USD. Round 3 cost 1.33 USD of the extra 5 USD allowed.

## Rule: no real brands (added 11 Dec 2026)

The first dusk frame showed a readable real cola logo on a can. That is an App Store and trademark risk. Rule for every further frame and asset:

- No real brand names, logos or trademark lettering anywhere.
- Cans and boxes carry invented labels ("KIESEL-KOLA", "SPRITZ") or are plain rust.

The rule is now part of `prompts/v3/scene.txt` and `prompts/v3/cast.txt`. The dusk frame was fixed with one NB3 edit (`prompts/v3/nobrand.txt` → `v3-r5-a-nobrand-nb3e`, 0.06 USD); `frames/round3/trash-dusk.png` is the fixed version. The noir and radiation frames were checked and show no legible brand.

Cost: 92 calls, about 4.05 USD in total.

---

# Round 4: playable look prototype (11 Dec 2026)

Frank accepted the proposal (dusk → rainy noir → radiation zone with the boss; the rig for locomotion and weapons, AI single poses for expressive moments). He asked for something he can run, because he "could not find an executable file".

**Play it:** https://claude.ai/artifact/6qHFCdmTZNK73nNg5sLfed. The source is `play/index.html` with `play/assets/`; it is one HTML canvas file.

Assets, 4 calls for 0.32 USD:

- `v4-bg-dusk`: a 4:1 panorama with no characters and a flat running path. `v4-bg-noir` and `v4-bg-rad` are single-ref NB3 edits of it. They stay pixel-aligned, so the game crossfades between the three lighting states.
- `v4-enemies`: a 4 × 3 sprite sheet on magenta, with the cast sheet as the reference.
  - NB3 drew the enemies facing right; `tools/cut_assets.py` flips them.
  - It also drew the chainsaw ants red again; the script recolours them to copper-brown (hue shift on reddish pixels only).
- The hero comes from the round 3 parts sheet. In the browser rig, each leg is split at 48% into a thigh and a shin, which gives two-bone legs with a knee. The far legs are pre-darkened, and a front leg serves as the arm that holds the sword.

What the slice shows:

- auto-run; tap the left half to jump, tap the right half to swing the sword, or throw a pebble when nothing is in reach;
- beetles spit pink globs (jump over them or deflect them with the sword); chainsaw ants split in two halves with an ink fountain;
- red decals stay on the road; the police bee follows with a flashing siren;
- the lighting goes dusk (0–40 s) → rainy noir with rain (40–80 s) → radiation zone with green motes (from 80 s) and the boss; the phase pills jump straight to a light;
- the word mechanic: two tiles carry the missing final letter.
  - The right one calls the dog paw, which flattens every enemy on screen; the banner shows the word.
  - The wrong one pauses the game: the wrong form small and crossed out, the right form large with the letter in gold, and the Verlängern hint ("Hun·de"). This follows the #149 research.
- The boss takes "tink" from the sword and pebbles; only the paw hurts it. Three words win the round. Hearts run out → "Erwischt!" and a restart.

This is a look-and-feel slice, not the wave design (#132), the weapon crate (#133) or the word bombs (#136).

Total cost: 96 calls, about 4.38 USD.

---

# Game kit, drop 1 (11 Dec 2026)

The map session asked for one game, not two. The scroller session (#132, `prototype/kieselalarm-wave`) owns the game; this branch delivers the look as a game-ready kit in `game-kit/`. The scroller's spec: logical height 288, ground line at y=248, the ant at 20% of the width, given frame sizes and anchors, nearest-neighbour scaling.

Every asset ships at 1× (exact logical size) and at 2× (the same layout at twice the pixels, for the HD-pixel look), with a `manifest.json`.

## Backgrounds (`tools/kit_bg.py`)

- Dusk layers were generated separately with NB3:
  - sky (21:9);
  - far skyline on magenta (4:1);
  - mid street on magenta (4:1);
  - ground strip (8:1).
- The first mid attempt drew human-scale cottages. The second prompt (`prompts/kit/mid-dusk-2.txt`) named the buildings ("a standing matchbox with a little door, a cola can lying on its side…") and got the trash city: matchbox, KIESEL-KOLA can, cardboard boxes, jar, tin tower, milk carton, boot.
- Noir and radiation are single-ref NB3 edits of each dusk layer (`prompts/kit/edit-*.txt`). The layers stay aligned and the magenta background survives.
- Pipeline:
  1. magenta key with despill;
  2. far: seamless tile by cross-fading the overlap;
  3. mid: houses centred with an open lot at the seam;
  4. ground: a 512-px seamless tile repeated four times.

Composite check: in-game size, 640×288, three zones, cameras placed so the tile seams are on screen (`tools/kit_preview.py`). Worst problems and fixes:

| # | Problem | Fix |
|---|---|---|
| 1 | A white line between the mid layer and the ground: the ground source had a white background above the grass tips | Key out near-white pixels in the top 40% of the ground strip |
| 2 | Lantern glass and glows came out pink (magenta spill), against the "no pink in backgrounds" rule | Hue-shift pink pixels to warm amber |
| 3 | The noir mid layer stayed lit like dusk, and the houses were too big and busy | Grade the noir mid layer cold, keeping warm windows; scale houses to 75%; lower background contrast, brightness and saturation (`calm()`) so small sprites read |

A duplicated can and matchbox appeared at the mid seam; that was fixed by leaving an open lot at the seam instead of repeating the start of the strip.

## Ant (`tools/kit_ant.py`)

- Rendered from the parts rig: two-bone legs (thigh and shin), a front leg as the visible arm holding the sword, hand-placed hip and shoulder pivots.
- Strips: idle 4, run 8 (tripod gait), jump 3, slide 2, throw 3, slash 4 (with swoosh), hurt 2 (with flash), death 3.
- Frames are 48×44 with the anchor at (24,43). Slash and throw use 64×44 frames so the sword and pebble are not clipped.

| # | Problem | Fix |
|---|---|---|
| 1 | The full cyan outline swallowed the thin legs: the ant looked like cyan tubes | Cyan ring only around the opened silhouette (body and head); legs get a dark 1-px outline |
| 2 | The ant stood on stilts like a horse | Shorter legs, deeper knee bend, lower hips: a crouched ant stance |
| 3 | Death and slide frames were rotated out of the frame | `settle()` rotates the whole pose about its centre and drops it onto the ground line |

## Enemies and the Hund paw (`tools/kit_enemies.py`)

- Source: `v4-enemies` (4×3 sheet). The cells are flipped to face left and the chainsaw ants recoloured copper-brown.
- Strips: beetle-walk 4, spitter idle 2 / telegraph 2 (pink glow building) / shoot 1, chainsaw walk 4 / rev 3 (smoke and jitter) / charge 2 (lean and speed lines) / top and bottom halves, bee-fly 4, glob, Hund paw 3 (drop, contact, dust impact).

| # | Problem | Fix |
|---|---|---|
| 1 | At the spec sizes (beetle 32×24, chainsaw ant 52×32) the enemies vanished against busy houses, especially the brown chainsaw ant on cardboard | A 1-logical-px near-black outline on every enemy, plus the calmer backgrounds above |
| 2 | The paw's leg was cut flat at the top, so it read as a stump | Tile a band of fur upward to the top of the frame (the paw comes down from off-screen) |
| 3 | The dust puffs were flat beige discs | Varied sizes with a darker outline |

Open note for the scroller: at 288-px logical height the ant is small next to the scenery (houses are about 4–5× its height). That suits "ant scale", but if the ant reads too small on a phone, draw the 2× ant at 1.25× or scale the mid layer down.

Cost of drop 1: 13 calls, about 0.85 USD. Project total: 109 calls, about 5.22 USD.

## Game kit, drop 2

Sources: 5 NB3 edit calls (2K) with the cast sheet or the enemy sheet as the reference:

- `kit-boss` (3×3 states);
- `kit-powers-a/b/c` (3×2 word powers each);
- `kit-obstacles` (bottle cap, thorn wire, campfire ×4).

Prompts are in `prompts/kit/`. All 17 remaining word powers came out kind and comic; Vater is a checked slipper, Kind is a bubble wand.

The build is `tools/kit_drop2.py`:

- The boss uses one common scale for every state, so they line up.
- Its deep-red bottle-cap plates are recoloured rusty copper, because red is reserved for splatter; the orange weak spots are untouched.
- FX are drawn in code: splatter, goo and dust decals (6 variants) and bursts, a hit flash, and the letter-pebble and letter-tile bases.

Composite check: 640×288, three zones, plus the boss in each plate state and samples of the powers. Worst problems and fixes:

| # | Problem | Fix |
|---|---|---|
| 1 | The thorn wire (a thin dark line) was almost invisible against the houses | 1.6× thicker, dark outline plus a pale outer hazard rim |
| 2 | The bottle cap vanished on the brown path | Pale hazard rim, slightly smaller so the rim fits the 16×14 frame |
| 3 | The boss's red bottle-cap plates broke the "red only for splatter" rule | Recolour deep red to rusty copper |

Cost of drop 2: 5 calls, about 0.46 USD. Project total: 114 calls, about 5.69 USD.

## Map-session review of drop 1, fixed

| # | Finding | Fix |
|---|---|---|
| 1 | `manifest.json` pointed to `bg/*.png`, but the 2× backgrounds are `.webp`, so the integrator would get 404s at 2× | Every entry now has `file` (under `1x/`) and `file2x` (under `2x/`); all listed files are verified to exist |
| 2 | Purple beetles were low-contrast on noir blue-grey; the bullseyes were tiny at 24 px | Enemies get a warm off-white outer rim around the dark outline (cyan stays the player's); the yellow hit-zone rings are thickened by 2 px at 2× |
| 3 | The scroller camera may zoom 1.3–1.5× | Checked the 2× paw and boss drawn at 1.5× logical size: sharp, no blur |

The look demo (`play/`) is renamed "Kieselalarm Look-Demo"; the scroller keeps "Kieselalarm Müllstadt". Its letters now show their real case ("Hun_", d/t, "Hunt" → "Hund") in Atkinson Hyperlegible Bold, the scroller's font, instead of the ambiguous pixel font.

## Map-session review of drop 2, fixed

| # | Finding | Fix |
|---|---|---|
| 1 | The drop-1 points were not in 1f1c6cb | They crossed in the mail; they are in e9c08bf |
| 2 | Mäuse was the weakest power: three small mice don't read as a stampede | New source `kit-mice` (NB3 edit, cast and power sheet as references): a dense wave of about ten mice in two run phases at 240×90 (`power-maeuse`, 2 frames, 10 fps). The dust cloud was clipped by the sheet edge, so it got a ragged left edge. |
| 3 | Sun and hands looked smoother than the HD-pixel world | Every power except the paw is now pixel-snapped: an adaptive 28-colour palette without dithering, giving flat colour steps, plus the same dark outline weight as the boss |

Cost: 1 call, 0.08 USD. Project total: 115 calls, about 5.77 USD.

---

# Mockups for the 19 Dec round (#153, #154, #156, #157)

Frank's new tickets, briefed by the map session: still frames in the trash-city HD-pixel look with the same cast, invented weapon names only, and German text in the frames. Prompts are in `prompts/mock/`. Each frame was generated with NB3 edit and Flux 3.1 edit, with the cast sheet and a round-3 frame as references; the best one was picked. Text was added afterwards in Atkinson Hyperlegible Bold (`tools/mock_text.py`; the font is OFL, in `tools/`).

| Frame | Pick | Why | Fix pass |
|---|---|---|---|
| 153a arsenal | Flux | The launcher sits above the head, plus the missile pack with faces, the seed-pod sling and the antenna laser; NB3 put the launcher in its hands | callouts: Kopf-Kanone, Such-Raketen, Kern-Schleuder, Fühler-Laser |
| 153b multi-touch | NB3 | exactly three touch circles on three targets, a bigger wave | chainsaw ants recoloured copper (NB3 edit); numbers 1–3 |
| 153c unlock | NB3 | crate, wrenches and bolts; the missile pack is mounted on the ant | the crate read "HUND" → "Hund" (real case) and the ant copper (NB3 edit); banner "Such-Raketen!" |
| 154a operating room | NB3 | matchbox operating table, DNA syringe, chains and KLONK, an empty monitor | sentence gap task on the monitor, d/t choices |
| 154b revived | NB3 | robot leg, metal jaw, chain arm; Flux added pseudo-text ("ANI DNA") | callouts |
| 156a turn the phone | NB3 | big rotation icon, empty banner | "Dreh dein Handy!" |
| 156b portrait kart | Flux | clearest upward road through three bottle-glass gates | chainsaw ant copper (NB3 edit); the gates spell R · a · d |
| 157 first person | NB3 | bottle-cap steering wheel, ant hands, four empty signs, crosshair | Hund / Walt / Wald / Hunt on the signs, tilt hint |

Finals are in `mockups/*.jpg`. Cost: 20 calls, about 0.95 USD. Project total: 135 calls, about 6.72 USD.

## Grittier pass (v5) after Frank's feedback (19 Dec 2026)

Frank's feedback: "a notch too childish", aimed at three- to five-year-olds. He wants it punkier, run-down and more realistic, still comic. Some enemies should be mutated ("ate something wrong"), and the ant should not glow.

What changed in `prompts/v5/style.txt` (appended to every frame):

- target is teens: underground comic, grime, rust, duct tape, chipped paint, a muted dirty palette;
- attitude instead of cute: squints, scars, chipped teeth;
- **no glow, no neon outline**. The ant's player colour is now a torn turquoise bandana instead of a cyan glow outline.

New cast `v5-cast-flux` (Flux 3.1, 2K) beat NB3, whose version was still too round and cute:

- a lean punk ant with a taped antenna, cracked goggles and sneakers;
- mutated beetles (three eyes, boils, green drool, extra legs);
- a grinning chainsaw ant;
- a wasp cop with a riot helmet, sunglasses and a baton;
- a tumour-covered boss leaking goo.

The 8 frames were regenerated with the Flux cast plus a round-3 frame as references (Flux and NB3 each). The pick per frame: 153a/153b/153c/154b Flux, 154a/156b/157 NB3, 156a Flux (the ant at the wheel of a wrecked car).

A clean-up pass for the age group (NB3 edit, `prompts/v5/clean*.txt`):

- **The gritty prompts produced cigarette butts and blood-like stains on furniture; both were removed.**
- Pseudo-lettering ("PAAK", fake posters) became scribbles; banner and sign faces were left blank for real text.

Text is set in Atkinson Hyperlegible (`tools/mock_text_v5.py`); 153b's touch rings are drawn in code. Finals are in `mockups/v5/`.

Cost: 26 calls, about 1.30 USD. Project total: 161 calls, about 8.02 USD.

## v6: clarity, selective colour, zoom, rust menu, a clumsy hero (19 Dec 2026)

Frank's feedback on v5:

- The style is right, but most frames feel "matschig" (muddy). The operating room's density reads best.
- He wants a grey filter: the world in black and white, only the hero (and enemies in action) in colour, with red splatter.
- Zoom: wide shots where the ant is tiny, then dramatic close-ups that slam onto the action.
- The menu should be run-down punk with realistic, elegant old rust textures, not ornate.
- The car: a grungy fur-covered steering wheel; words on the signs in real perspective.
- **The hero must be a clumsy, good-natured klutz, not aggro**: he trips over bananas, takes out 20 enemies by accident and apologises, and is tired of being revived. The enemies are nasty crooks.

What changed:

- `prompts/v6/style.txt` asks for clarity: few large shapes, calm backgrounds, strong silhouettes, no clutter.
- New cast `v6-cast-nb3` (NB3 edit of the v5 cast): the lanky hero has big worried eyes, crooked goggles, plasters and an untied lace, in four poses (tripping, slipping on a banana, apologising, slumped "not again"). The enemies stay mean crooks.
- Frames (NB3 picked every time, because it reads clearer than Flux):
  - **a, wide shot:** the ant is tiny on a rusty pipe in a huge grey city. Selective colour by prompt was not fully reliable (the pipes stayed brown), so it is done in code with `tools/selective.py` (grey everywhere, colour in a soft ellipse around the hero). **In the game this is a shader, not art: draw the world desaturated and the sprites in colour.**
  - **b, close-up slam:** a banana slip; the flying sword and pebbles take out three beetles at once; red splats, "'tschuldigung!". A grey world, with the hero, the three beetles and the red in colour.
  - **c, rust menu:** a realistic rust plate with turquoise paint residue, rivets and moss. Worn stencil text (Kieselalarm / Spielen / Werkstatt / Einstellungen) is added in code with a speckled alpha.
  - **d, cockpit:** a matted fur steering wheel; the angled signs carry Hund / Walt / Wald / Hunt, rendered by NB3 in perspective and spelled correctly.
  - **e, revived again:** the ant slumps on the matchbox table ("Nicht schon wieder …"); one robot arm hands him the sword, another pushes him toward the door.

Finals are in `mockups/v6/`. Cost: 12 calls, about 0.65 USD. Project total about 8.66 USD.

---

# Game kit v2 for the native app (19 Dec 2026)

Frank rated the v6 look 5 out of 5 ("genau dieses zufällige und dann trotzdem abgerundete Mega"). The map session sent the asset contract from Storypapst/kieselalarm `docs/SPEC-LEVEL1.md`:

- logical height 288, ground line at y=248, feet anchor;
- `@2x` and `@3x` PNG, one folder per animation, `manifest.json`;
- a 3 USD cap.

Output is in `game-kit-v2/`, built by `tools/kit2_build.py` and `tools/kit2_drop2.py`.

All sheets are NB3 edits with the v6 cast as the reference (the operating-room and kart props use the v6 frames as references):

- 3 ant sheets;
- 2 enemy sheets;
- the boss;
- 4 background layers;
- 2 weapon sheets;
- FX;
- kart and operating room;
- cyborg parts.

The menu background is the v6 rust-menu frame; the logo lettering is added in code. Each ant sheet is normalised on its own standing reference pose, so every sheet gives the same ant height (54 logical px).

Composite check at in-game size, with the world desaturated the way the app's shader will do it. Problems found and fixed:

| # | Problem | Fix |
|---|---|---|
| 1 | The mid-layer houses filled the whole screen; the ant was tiny next to them | Mid layer scaled to 150 logical px tall (houses about 2.8× the ant) and tiled with a cross-fade, so it has no hard seam |
| 2 | The model painted dark magenta drop shadows under figures; the boss stood on a purple ellipse | Shadow key: `min(r,b)-g > 80` everywhere, plus a dark-purple key in the bottom band of the boss cells |
| 3 | The second weapon sheet had English text labels under every item, and the "paper lasso" looked like a noose | One NB3 edit: labels removed; the lasso is now an open cowboy loop |
| 4 | The menu crop cut off the bottom button | `menu_bg_rust` ships as 16:9 (640×360); the manifest gives the panel centres |

Open points:

- The Boule-Opas first had human-like old-man faces. Frank approved them, then his son found them weird ("auf einmal so menschlich"). They are redrawn as real grandpa beetles (insect head, mandibles, curled antennae as eyebrows, flat cap or beret) in `raw/kit2-grandpa2`; same file names and frame sizes in the kit, 0.07 USD.
- The OR props are for a close-up scene (draw the ant at about 2.5×).
- The cockpit source shows mostly the footwell, not a windscreen view.

Cost of kit v2: 17 calls, about 1.31 USD of the 3 USD cap. Project total: 192 calls, about 10.01 USD.

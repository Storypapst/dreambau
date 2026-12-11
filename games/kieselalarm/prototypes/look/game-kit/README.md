# Kieselalarm game kit (look), drops 1 and 2

These are the game-ready art assets in the look Frank chose in dreambau-docs#131: an overgrown trash city, HD pixel art, and three lighting zones. The scroller session (#132, branch `prototype/kieselalarm-wave`) integrates them.

- `manifest.json` lists every file: frame size, frame count, fps, anchor (feet centre), hitbox and parallax.
- `1x/` holds the exact logical sizes (logical height 288, ground line at y=248). `2x/` has the same layout at twice the pixels, for the HD-pixel look.
- Drop 1 contains:
  - backgrounds `bg/{dusk,noir,rad}-{sky,far,mid,ground}`;
  - the ant, rendered from the rig: idle, run, jump, slide, throw, slash, hurt and death;
  - the beetle walker and the spitter (idle, telegraph, shoot);
  - the chainsaw ant (walk, rev, charge, top and bottom halves);
  - the police bee, the pink glob and the Hund paw.
- Drop 2 adds:
  - boss states (idle, telegraph, slam, stunned, plates 0–3 broken, defeated);
  - the bottle cap and thorn wire, with pale hazard rims;
  - the campfire (4 frames);
  - all 18 word powers;
  - FX: splatter, green goo and dust, each as decals and bursts, plus a hit flash;
  - the letter-pebble and letter-tile bases.
- Build scripts live in `../tools/`: `kit_bg.py`, `kit_ant.py`, `kit_enemies.py`, `kit_drop2.py` and `kitlib.py`. Sources are in `../raw/` (all fal.ai calls are logged in `../calls.jsonl`).

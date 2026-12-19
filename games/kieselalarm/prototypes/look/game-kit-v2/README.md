# Kieselalarm game kit v2 (look v6), drop 1

These are the game-ready assets in the look Frank confirmed on 19 Dec 2026: a run-down punk comic, a clumsy hero and mean crooks. The world is drawn in colour; the app desaturates the world layers with a shader and keeps the sprites in colour (selective colour).

- **Contract:** logical height 288, ground line at y=248, anchor at the feet centre (flyers: body centre), `@2x` and `@3x` PNG with alpha. Each animation sits in its own folder, `<name>/<name>_<NN>@2x.png`, so each folder becomes a SpriteKit `.atlas`. `manifest.json` gives frame size, count, fps, anchor, hitbox and parallax.
- **Drop 1:**
  - `ant_{idle,run,jump,duck,slash,hurt,trip,death,spin,berserk,decay}`;
  - `enemy_{crumb,roach,wasp,dung,grandpa}_{walk,attack,death}`, plus `enemy_grandpa_throw`, `enemy_grandpa_ball` and a beret variant;
  - `boss_king_{idle,roll,stunned,defeated}` and `boss_ball`;
  - `bg_{sky,far,mid,ground}`.
- **Drop 2:** weapons, FX, kart, operating room, cyborg parts, menu.
- **Build:** `../tools/kit2_build.py` turns the sources in `../raw/kit2-*` into this kit (all fal calls are logged in `../calls.jsonl`). `../tools/kit2_preview.py` composites the kit at in-game size.

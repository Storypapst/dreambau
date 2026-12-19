# Kieselalarm game kit v2 (look v6)

These are the game-ready assets in the look Frank confirmed on 19 Dec 2026: a run-down punk comic, a clumsy hero and mean crooks. Every sprite is in colour; the app desaturates the world layers with a shader (selective colour).

**Contract** (Storypapst/kieselalarm `docs/SPEC-LEVEL1.md`):

- logical height 288, ground line at y=248, anchor at the feet centre (flyers: body centre);
- `@2x` and `@3x` PNG with alpha;
- one folder per animation, `<name>/<name>_<NN>@2x.png`, so each folder becomes a SpriteKit `.atlas`;
- `manifest.json` gives frame size, count, fps, anchor, hitbox and parallax.

**Contents:**

- Ant: `ant_{idle,run,jump,duck,slash,hurt,trip,death,spin,berserk,decay}`.
- Enemies:
  - `enemy_{crumb,roach,wasp,dung,grandpa}_{walk,attack,death}`;
  - `enemy_grandpa_{throw,ball,alt_walk,alt_throw}`.
- Boss: `boss_king_{idle,roll,stunned,defeated}` and `boss_ball`.
- Backgrounds: `bg_{sky,far,mid,ground}`.
- Weapons: `weapon_<id>` and `weapon_<id>_shot` for pebble, capShot, headRocket, gumMine, capBoomerang, canCannon, seekerRocket, slingBomb, sockCloud, springHedgehog, paperLasso, feelerLaser, fireflyChain, craterMortar and ketchupMortar.
- FX: `fx_{splatter,splatter_decal,poop,mould,chain,crater,paper,skidmark,dust,impact,sparks,smoke}`.
- Kart: `kart_{top,cockpit,wheel_fur}`.
- Operating room: `or_{table,arm,monitor,dna_jar}`.
- Cyborg parts: `cyborg_{dosenbein,kronkorkenKiefer,fahrradkettenArm,gluehbirnenAuge,drahtbuegelFuehler,sprungfederBauch}`.
- Menu: `menu_bg_rust` (16:9), `menu_button` and `menu_logo`.

**Build:** `../tools/kit2_drop2.py` rebuilds the whole kit from `../raw/kit2-*` (it runs `kit2_build.py` first). `../tools/kit2_preview.py` composites the kit at in-game size. Every fal call is logged in `../calls.jsonl`.

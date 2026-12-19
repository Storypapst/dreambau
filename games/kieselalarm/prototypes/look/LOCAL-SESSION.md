# Handover: generate more Kieselalarm assets in a local session on Frank's Mac

**For Frank:** open Claude Code in the terminal on the Mac, in your `kieselalarm` checkout, and paste the prompt in the box below. The session fetches this branch itself, reads the style rules and generates new assets with ChatGPT (or fal), in the same look and to the same contract as `art/kit-v2`.

**For the local session: start prompt (copy everything inside the box):**

```text
You generate game art for Kieselalarm (a German spelling game; iPhone side-scroller in SpriteKit) in a local session on Frank's Mac.
Talk to Frank in German; write GitHub text in English.

1. Sources (read first):
   git fetch https://github.com/Storypapst/dreambau prototype/kieselalarm-look
   Folder games/kieselalarm/prototypes/look/:
   - ITERATIONS.md, the "v6" and "Game kit v2" sections: look rules, what went wrong and why
   - prompts/v6/style.txt and prompts/kit2/*.txt: proven prompts (sheet layout, style lines)
   - raw/v6-cast-nb3-0.webp: CAST SHEET. Always pass it to the image model as the first reference image.
   - tools/kitlib.py, tools/kit2_build.py, tools/kit2_drop2.py, tools/kit2_preview.py: keying, scaling, export, composite check
   In the kieselalarm repo: art/kit-v2/ (current kit) and docs/SPEC-LEVEL1.md, section "Asset contract".

2. Look rules (Frank, Dec 2026):
   - Run-down punk comic for teens, hi-bit HD pixel, bold ink outlines; clear large shapes, no muddy detail.
   - Hero: a clumsy, good-natured ant (big worried eyes, crooked goggles, taped antenna, plasters,
     torn turquoise bandana, untied shoelace). Never aggressive; he wins by accident and apologises.
   - Enemies: mean crooks, mutated insects. Every enemy is a real insect with an insect head, no human faces.
   - Every sprite in full colour; the app makes the world grey with a shader.
   - Splatter comic red, never gory. No cigarettes, no blood stains on objects, no nooses,
     no real brands, no readable text in the art (text is added in code in Atkinson Hyperlegible),
     no characters or designs copied from existing games or films.

3. Production per asset:
   - Sheet on flat magenta #FF00FF, strict grid, one pose per cell, same size and ground line, enemies face left.
   - Key it with tools/kitlib.key_magenta plus the shadow key from kit2_build.py (kill_shadow).
   - Contract: logical height 288, ground y=248, anchor = feet centre (flyers: centre), @2x and @3x PNG,
     <name>/<name>_<NN>@2x.png, entry in manifest.json (frameW/H, frames, fps, anchor, hitbox).
   - Composite check: place each asset at game size on the grey world (kit2_preview.py),
     name the three worst problems, fix them, then show Frank.
   - Log every image call (model, prompt, cost) in calls.jsonl.

4. Delivery: commit to a branch in Storypapst/kieselalarm under art/kit-v2/, update the manifest,
   open a PR (draft). Do not change existing file names, frame sizes or anchors (the code relies on them).
```

**Existing prompts as templates** (in `prompts/kit2/`):

| File | For |
|---|---|
| `sheet.txt` | common head part of every sheet (grid, magenta, style) |
| `ant-run.txt`, `ant-actions.txt`, `ant-special.txt` | ant animations |
| `enemies-a.txt`, `enemies-b.txt`, `grandpa2.txt`, `ticketwasp.txt` | enemies |
| `boss.txt` | Mistkäfer-König |
| `weapons-a.txt`, `weapons-b.txt` | weapons with their projectiles |
| `fx.txt`, `kart-or.txt`, `cyborg.txt` | effects, kart, operating room, cyborg parts |
| `bg-*.txt` | background layers |

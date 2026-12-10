# PROTOTYPE: Kieselalarm look (throwaway, never merged)

Answers dreambau-docs#131: three style frames of the Asphalt pixel city (steampunk, GTA-like street, art nouveau, comic splatter) with the same cast, plus a sprite consistency test.

- `frames/`: the three final frames (take 1 crisp 16-bit, take 2 HD pixel at night, take 3 art-nouveau pixel).
- `ITERATIONS.md`: every round, the phone-size critique, the sprite test and the production verdict.
- `calls.jsonl`: every fal.ai call (model, prompt, settings, reference files, cost in USD).
- `prompts/`: prompt texts. `raw/`: every generated image (WebP). `review/`: 390 px comparison sheets.
- `sprites/`: walk-cycle GIFs cut from the sprite sheet. `page.html` with `page-img/`: the review page as published.
- `tools/`: `gen.py` (fal call and log; the proxy injects auth, no key in files), `pixelize.py` (fixed 32-colour palette snap),
  `pixelize_adaptive.py`, `palette.py`, `sheet.py`, `sprite_check.py`, `sprite_gif.py`.

Rerun a call: `python3 tools/gen.py <tag> <model> prompts/<file>.txt '{"aspect_ratio":"9:16","resolution":"1K"}'`

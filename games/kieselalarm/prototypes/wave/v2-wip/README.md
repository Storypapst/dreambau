# v2 work in progress (on hold)

Started after Frank's feedback on the first version (words must be the only source of big guns,
goodies and health; wrong pick shows the crossed-out form with the correct form underneath;
breather after 3 to 4 words). Put on hold on 2026-12-11 because Frank changed direction again
(scroller, tap to throw, nature weapons, a city built from trash). A new brief will follow.

What exists so far:

- `voice/words.json`: 18 words, each with one gap position, one realistic wrong letter
  (final devoicing, V/F, ä/e, ß/s) and a short hint. Unrealistic traps from vocabulary.mjs
  (Sonee, Wisse, Zann) were left out on purpose.
- `voice/*.mp3`: MiniMax Speech 2.6 HD (voice Patient_Man, German) via fal, normal speed and slow
  (speed 0.7). All checked by duration; none was read letter by letter. "Bäume" slow was
  regenerated once because the first take contained a doubled word.

No game code was changed for v2.

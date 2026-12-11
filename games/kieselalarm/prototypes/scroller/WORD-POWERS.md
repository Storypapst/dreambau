# Word powers: each word becomes what it means (input for dreambau-docs#133)

A whole word spelled from memory turns into what it means and clears the screen; against the boss it
breaks one of three shell plates. A quick choice (gap plus two letters) only gives a small reward
(one heart, or eight pebbles when hearts are full). Pebbles and the thorn sword never hurt the boss.

The prototype draws each power with one of five motion archetypes (stomp, roll, swoop, grow, flash)
and a simple per-word icon. The "dedicated power" column is the intended final version.

| Word | Rule | Gap and realistic trap | Dedicated power (target) | Prototype archetype | Fallback if the image does not work |
|---|---|---|---|---|---|
| Hund | final devoicing d/t | Hun_ : d / t (Hunt) | A giant dog paw stomps the screen; enemies stick to the paw pads | stomp, paw | Dog bark shockwave knocks everything back |
| Hand | final devoicing d/t | Han_ : d / t (Hant) | A giant hand flicks every enemy off the screen | swoop, hand | Hand slams flat (stomp) |
| Wald | final devoicing d/t | Wal_ : d / t (Walt) | Roots and saplings burst from the ground and fling enemies up | grow, tree | Falling leaves bury enemies |
| Kind | final devoicing d/t | Kin_ : d / t (Kint) | A child blows soap bubbles that trap enemies and float them away | flash, bubbles | Paper planes swoop through |
| Rad | final devoicing d/t | Ra_ : d / t (Rat) | A giant wheel rolls through left to right | roll, wheel | Bicycle bell stun (flash) |
| Brot | final devoicing t/d | Bro_ : t / d (Brod) | A loaf drops and squashes; crumbs lure the rest away | stomp, loaf | Bread crumbs distract enemies for 5 s |
| Berg | final devoicing g/k | Ber_ : g / k (Berk) | A rockslide rolls down across the path | roll, rocks | Ground quake (stomp) |
| Tag | final devoicing g/k | Ta_ : g / k (Tak) | Sunrise: a blinding sunbeam burns slime and dazzles | flash, sun | Rooster crow stun |
| Weg | final devoicing g/k | We_ : g / k (Wek) | A giant broom sweeps the path clean | roll, broom | Signpost slams down |
| Korb | final devoicing b/p | Kor_ : b / p (Korp) | A basket drops over enemies and carries them off | stomp, basket | Basket of apples rolls through |
| gelb | final devoicing b/p | gel_ : b / p (gelp) | A yellow paint bucket tips; enemies slip and slide off | flash, paint | Yellow light flash |
| Vogel | V/F at the start | _ogel : V / F (Fogel) | A big bird swoops, picks enemies up and drops them far away | swoop, bird | Feathers rain and tickle enemies away |
| Vater | V/F at the start | _ater : V / F (Fater) | Dad's slipper slams down (comic, never cruel) | stomp, slipper | Big umbrella sweeps |
| Hände | umlaut ä/e | H_nde : ä / e (Hende) | Two giant hands clap; everything in between goes splat | swoop, hands | High five shockwave |
| Bäume | umlaut äu/eu | B_ume : ä / e (Beume) | A row of trees falls forward like dominoes | grow, trees | Roots (as Wald) |
| Mäuse | umlaut äu/eu | M_use : ä / e (Meuse) | A mouse stampede runs through | roll, mice | Cheese bait lures enemies off screen |
| Fuß | ß after a long vowel | Fu_ : ß / s (Fus) | A giant foot stomps | stomp, foot | Kick wave from the left |
| Gruß | ß after a long vowel | Gru_ : ß / s (Grus) | Everyone waves; enemies freeze waving for 3 s | flash, wave | Postcard storm |

Design notes for #133:

- Traps are only real children's errors: final devoicing (Hunt, Berk, Korp), V/F (Fogel), ä/e (Hende),
  ß/s (Fus). Unrealistic traps in `vocabulary.mjs` (Sonee, Wisse, Zann) are not used.
- Words with a strong, drawable meaning (Hund, Rad, Vogel, Fuß, Bäume, Mäuse) work best as whole words.
  Adjectives (gelb) and abstract words (Tag, Gruß, Weg) only work as a flash or effect.
- "Vater" and "Kind" need care: the power must be comic and kind (slipper, soap bubbles), never a
  person hurting someone.
- In the prototype the boss needs three whole-word powers; quick choices never hurt it.

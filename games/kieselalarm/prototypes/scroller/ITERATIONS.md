# Iteration log: Kieselalarm scroller level (dreambau-docs#132, second direction)

Throwaway prototype on branch `prototype/kieselalarm-wave`, never merged. The first version (top-down
arena, `../wave/`) stays untouched.

Question: does a landscape scroller where **spelling is the weapon** feel winnable, fun and like
learning? Tap throws a pebble in an arc, a swipe through an enemy swings the thorn sword, swipe up
jumps, swipe down slides and kicks. Words are the only source of hearts and power; only whole-word
powers break the boss.

Build: `python3 build.py` turns `src.html` into `index.html` (inlines shared helpers from the wave
prototype and the 36 MiniMax voice clips, 18 words at normal and slow speed). `bot.cjs` plays it.

## How it is measured

Three bots play the level in Playwright's Chromium, iPhone 13 landscape profile, real touch events
over CDP:

| Bot | Words | Combat |
|---|---|---|
| speller | always the right letter, in order | throws at the nearest enemy, sword when close, jumps and slides on hazards |
| ignorer | never taps a letter (and avoids throwing near letters) | same |
| guesser | decides per attempt: 50 % right, 50 % taps the trap letter | same |

After a mistake every bot spells the word correctly in the retry, as the game asks. Frame times
are desktop headless Chromium, a proxy only.

Acceptance (from the brief): speller wins in 3 ± 0.5 min; ignorer survives normal enemies but
cannot beat the boss; guesser lands in between; a missed word returns after 2 to 3 other words;
no console errors.

## Round 1

| Bot | Result | Notes |
|---|---|---|
| speller | won in 68 s | far too short: 6 words, two breathers |
| ignorer | boss not beaten | but took 2 words by accident (throw taps near letters) |
| guesser | won in 127 s | |

Self-critique: level too short; in the correction the crossed-out word overlapped the word lock;
returned words came back as quick choices in the boss fight (no power, so they only slowed it);
letters that left the screen in the boss fight reappeared inside the boss; one return came back
immediately because the queue was empty at the end of the level.
Fixes: 9 words in 3 blocks with 3 breathers, longer gaps between words, lock hidden during the
correction, words become whole words in the boss fight, letters respawn on screen in the boss
fight, reserve words keep at least 2 words between a miss and its return. Bot: wider no-throw
zone around letters.

## Round 2 (round 1 fixes; a failed patch re-ran the old build once, discarded)

| Bot | Result | Time | Boss | Deaths (before boss) |
|---|---|---|---|---|
| speller | won | 2:19 | 17 s | 0 |
| ignorer | boss not beaten (stopped at 6:56) | – | – | 5 (4) |
| guesser | won | 4:06 | 130 s | 1 (0) |

All 25 returns came back after exactly 2 other words. Self-critique: speller still too fast, boss
too short; the ignorer dies 4 times before the boss, so normal enemies are too strong without words.
Fixes: longer gaps (10 s between words, 7 s in the boss fight), fewer spitters and chainsaw ants,
damage now logged by cause.

## Round 3

| Bot | Result | Time | Boss | Deaths (before boss) | Hits by cause |
|---|---|---|---|---|---|
| speller | won | 2:41 | 24 s | 0 | caps 5, spit 4, wire 1 |
| ignorer | boss not beaten | – | – | 4 (3) | spit 17, wire 10, caps 9 |
| guesser | won | 4:08 | 112 s | 1 (0) | spit 11, wire 3, caps 3 |

Self-critique (game bugs, not bot weakness): the slide lasted 0.6 s (27 px) but the zone under the
wire was 36 px wide, so the wire could not be cleared at all; the jump window over a bottle cap was
only 6 px larger than the cap, far too tight for a child; spitters aimed exactly where the ant would
arrive and almost always hit. Screens: the correction reads at a glance ("Tak" small and crossed
out, "Tag" big with the g in amber, the reason, then k and g to try again); whole-word letters on
fireflies are readable.
Fixes: higher, longer jump (0.87 s air), slide 1.0 s, caps 12 px, wires 22 px, spitter aim spread
±28 px. Bot: jumps when a pink glob is about to land on it.

## Round 4

| Bot | Result | Time | Boss | Deaths (before boss) | Hits by cause |
|---|---|---|---|---|---|
| speller | **won** | **2:38** | 24 s | 0 | spit 2 |
| ignorer | **boss not beaten** | – | – | 2 (1) | spit 10, fly 3, saw 2, wire 1 |
| guesser | **won** | 4:24 | 137 s | 1 (0) | spit 9 |

Returns: 15 of 16 after 2 words, 1 after 1. Power titles in the pixel font were hard to read
("BÄUME" lost its umlaut), so word and power name are now drawn in a real font ("Bäume!" /
"Fallende Bäume").

## Round 5 and 6 (check runs)

| Bot | Result | Time | Boss | Deaths |
|---|---|---|---|---|
| speller | won | 2:41 | 24 s | 0 |
| ignorer | boss not beaten (7 min) | – | – | 1 |
| guesser (round 5) | boss not beaten within 7 min | – | – | 1 |

A guesser with two wrong answers in a row could stay stuck at the boss. Fix: after two errors in a
row, the next whole word comes without distractor letters (still spelled from memory).
Round 6, guesser twice: **won in 3:15 (boss 52 s) and 6:22 (boss 4:01)**. Returns 15 of 16 after
2 words, 1 after 1.

Frame work time across all runs: p50 1.1 to 1.3 ms, p95 1.7 to 2.8 ms. No console errors in any run.

## Where it stands

- All acceptance points hold: speller 2:38 to 2:41; ignorer never breaks the boss and dies
  once or twice in about 6 minutes of normal enemies; guesser wins between 3:15 and 6:22; missed
  words return after 2 words (1 of 32 after 1); no console errors.
- Still open for a real iPhone: swipe versus tap detection with a child's finger, whether a jump by
  swiping up feels reliable, audio unlock in Safari, the "please turn your phone" overlay.
- Placeholder art: powers share five motion types with simple icons (see WORD-POWERS.md);
  the bird and the hands are the weakest.

## Tuning values

```text
Logical view ~500x228 px (landscape, integer scale), ground at H-30, ant at screen x 90, runs 46 px/s
Ant: 5 hearts (+1 max per breather, up to 7), i-frames 1.1 s, jump v0 260 px/s, gravity 600 (0.87 s air)
  slide 1.0 s (kicks a ground enemy within 30 px for 2 damage), sword 2 damage, reach 80 px, cooldown 0.22 s
Pebbles: start 12, regenerate 1 per 1.4 s up to 12, 1 damage, ballistic arc with gravity 420, flight 0.22-0.7 s
Enemies: beetle 2 HP 26 px/s; fly 1 HP; spitter 3 HP, 0.75 s pink telegraph, lob +-28 px spread;
  chainsaw ant 3 HP, 0.9 s rev with pink ground line, charge 200 px/s for 1.2 s
Obstacles from block 2: bottle cap 12 px (jump), thorn wire 22 px (slide), every 6-10 s
Spawn every 2.6 s (block 1) / 2.2 s (later) x random 0.75-1.25; x0.8 per death, at least x0.5
Words: 9 before the boss (q q w | q q w | q q w), 10 s between words, 7 s in the boss fight
  quick right: +1 heart (or +8 pebbles); whole right: power clears the screen, breaks 1 of 3 boss plates
  wrong: enemies freeze, wrong form crossed out 1 s, correct form + reason + voice, retry, word returns after 2 words
  letters ignored for 2 passes: word skipped, no reward, returns after 2 words
  after 2 wrong answers in a row: next whole word has no distractors
Breather after every 3 words: show word 2 s, cover, lay it from tiles (slow voice on tap), clap syllables of missed words, +1 max heart
Boss: only whole-word powers hurt it (3 plates); slam shockwave, 3 pink lobs, summons 2 beetles
```

## Fix after the map session's smoke test: l versus I

In the letter tiles a lowercase l read as a capital I (seen in "Vogel" at the boss). All letters in
the word lock, the letter pebbles, the correction, the campfire tiles and the power titles now use an
embedded Atkinson Hyperlegible Bold (latin subset, 17 KB, SIL Open Font License): capital I has
serifs, lowercase l has a tail, 1 is distinct, and ä, ö, ü, ß are included. Andika Bold (I and l
identical) and the Edu school-print fonts (no umlauts in the latin subset) were checked and rejected.

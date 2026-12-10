# Iteration log: Kieselalarm "one wave" prototype

Ticket: Storypapst/dreambau-docs#132. Throwaway prototype on branch `prototype/kieselalarm-wave`, never merged.

Question: does one wave feel like an arcade survival game on the iPhone (Brotato-like), in the Asphalt
pixel city, with funny red splatter, semi-automatic aiming, jumps, hordes that shoot back, and a boss
the standard gun barely scratches?

## How each round is measured

`bot.cjs` drives the game in Playwright's Chromium with the iPhone 13 profile (portrait, touch,
deviceScaleFactor 2). It sends real touch events through CDP: one finger is the floating joystick,
a second finger (or the jump button) jumps. The bot circles the arena (or the boss), steers away
from enemies and bullets, and jumps when a chainsaw charge, rolling can, shockwave, acid drop or
crack is close. It takes the first upgrade card. Console errors and page errors are collected.

Scenarios per round:

| Scenario | What it shows |
|---|---|
| survivalB | Normal play from wave 1, aim mode B, jump with second finger. Runs alone so the frame times are clean. |
| stress | 180 enemies at once (god mode), frame times under load. Runs alone. |
| bossPeb / bossCrate | Boss wave straight away, god mode, standard gun versus crate shotgun: time to kill. |
| bossB | Boss with aim mode B, to check the cone mode can fight the boss at all. (From round 2.) |
| aimA / aimC | Normal play with aim mode A (jump button) and C (both jump inputs). |
| idleDeath | Bot stands still, to capture the death sequence. |

Frame times come from desktop headless Chromium. They are a proxy only; the real check is
Frank's iPhone. "work" is the CPU time of one frame (update plus render); "frame" is the rAF interval.

---

## Round 1

### Numbers

| Run | Result | Survived | Damage taken | Kills | Notes |
|---|---|---|---|---|---|
| survivalB | died in wave 2 | 125 s | 141 | 281 | wave 1: 0 damage, 93 kills. Wave 2: 129 damage in 65 s, killed by bullets |
| aimA | died in wave 1 | 48 s | 100 | 93 | killed by swarm contact |
| aimC | died in wave 2 | 107 s | 128 | 240 | wave 1: 8 damage |
| idleDeath | died in wave 1 | 24 s | 104 | 33 | as intended |
| bossPeb (god) | boss alive after 200 s | – | – | – | boss still at 99 %, 0 % of damage on weak spots |
| bossCrate (god) | boss alive after 200 s | – | – | – | boss still at 98 % |

Frame times: survival work p50 1.4 ms, p95 3.8 ms, max 12.7 ms. Stress (195 entities) work p50 2.3 ms,
p95 5.1 ms, max 29.7 ms (single spike). Frame interval p95 16.8 ms. No console errors in any run.

### Screens looked at

Horde, upgrade cards, dying, death screen, boss, stress.

### Self-critique against the checklist

- **Bug: the boss could not be hurt.** Hit zones sat 6 px below the drawn sprite, so bullets aimed at
  glowing spots flew past them. On top of that, aim mode B only looks along the walking direction, so
  while circling the boss it never counted as a target.
- **Bug in the bot, not the game:** the second finger was never lifted, so only 2 of 17 jump attempts
  arrived. Damage numbers in round 1 are inflated by missed jumps (stumbling over cracks).
- **Swarm beetles merge into one green carpet.** Separation was smaller than the sprites, so a horde
  read as a blob, not as individual beetles you can count and dodge.
- **Splatter turns to mud in wave 2.** Too many small droplets; the whole screen goes red-brown and
  enemy bullets get harder to see. Decals never faded.
- **Difficulty curve:** wave 1 cost the bot 0 damage (boring), wave 2 killed it (spitter fans).
- **Boss reads as a brown ball with two eyes.** Too small, and the open weak spots looked like eyes.
- Smaller: the player's gun was invisible, the crosswalk looked like TV static, the death title
  "Zerquetscht." ran off the screen.

### Fixes for round 2 (top three plus the bugs)

1. Boss hit zones moved to match the sprite; aim mode B treats the boss as a wide target (cone ±100°)
   so circling still shoots. Boss redrawn 1.4× larger as a stag beetle with antler mandibles; when it
   slams, the shell lifts and two glowing sacs on the pink belly are the weak spots.
2. Swarm separation set to the sprite size, so hordes read as individual beetles.
3. Gore: fewer, chunkier droplets, decals fade slowly (about 4.5 % every 2.5 s).
4. Difficulty: wave 1 brings spitters at 6 s and chainsaw ants at 18 s; wave 2 has fewer spitter
   volleys and a lower enemy cap (70 instead of 85).
5. Gun drawn larger in the accent colour, solid crosswalk, title size fixed.
6. Bot: second finger is really lifted; in the boss wave it circles the boss; boss TTK runs use aim A
   so they measure the weapon, not the aim mode.

---

## Round 2

### Numbers

| Run | Result | Survived | Damage taken | Kills | Notes |
|---|---|---|---|---|---|
| survivalB | died in wave 2 | 120 s | 124 | 212 | wave 1: 8 damage. Wave 2: 98 damage in 60 s. 40 of 40 jumps arrived |
| aimA | died in wave 1 | 55 s | 102 | 113 | killed by bullets |
| aimC | died in wave 2 | 109 s | 135 | 162 | wave 1: 43 damage |
| bossPeb (god, aim A) | boss at 66 % after 195 s | – | – | – | 78 % of damage on weak spots; extrapolated time to kill about 9.5 min |
| bossCrate (god, aim A) | **boss killed in 113 s** | – | – | – | 15 % on weak spots, the shotgun works through the shell |
| bossB (god, aim B) | boss at 84 % after 118 s | – | – | – | aim B now fights the boss (69 % on weak spots) |

Frame times: survival work p50 1.6 ms, p95 4.2 ms, max 14.6 ms. Stress (237 entities) work p50 3.1 ms,
p95 6.2 ms, max 15.4 ms. Parallel runs show single spikes up to 55 ms from CPU sharing between six
browsers, not from the game. No console errors.

### Self-critique

- The boss fix worked, but the standard gun now needs about 9.5 minutes. "Too weak, I need the crate"
  should take about 4 minutes, not feel like a chore. Crate at 113 s is also too long for a payoff.
- Swarm beetles still form a clump in wave 1: one relaxation pass per frame loses against twenty
  beetles walking to the same point.
- Wave 2 still ends in red mud: every landing droplet left a decal.
- Comic words at the screen edge were cut off ("AUT", "STRI", "PANZER BRICH").
- Good: pink enemy bullets stay readable on asphalt and on blood; the cracked phase-2 boss with glowing
  cracks reads well; jumps over shockwaves now happen (19 in the standard-gun boss run).

### Fixes for round 3

1. Boss: 2000 HP (was 3000), weak spots ×3.2 (was ×2.6), shell open 3.8 s in phase 1 (was 3.2 s).
   Crate shotgun damage ×1.6 per pellet, armour factor 0.64, slightly longer range.
2. Swarm: separation becomes a steering force from neighbours within 16 px (boids style) on top of the
   overlap fix, and each beetle has its own wobble phase.
3. Gore: only about a third of landing droplets leave a decal; decals fade faster (7 % every 2.5 s).
4. Comic words are clamped inside the screen.
5. Metrics: damage taken is now split by cause, to see what actually kills.

---

## Round 3

### Numbers

| Run | Result | Survived | Damage taken (by cause) | Kills | Notes |
|---|---|---|---|---|---|
| survivalB | died in wave 2 | 100 s | 136 (swarm 80, can 30, bullets 12, crack 9, puddle 5) | 160 | wave 1: 23 damage. Wave 2: dead after 40 s |
| aimA | died in wave 2 | 106 s | 173 (swarm 88, bullets 36, chainsaw 28, crack 21) | 250 | wave 1: 28 damage |
| aimC | died in wave 2 | 88 s | 134 (swarm 64, bullets 36, chainsaw 28) | 103 | wave 1: 44 damage |
| bossPeb (god, aim A) | boss at 52 % after 196 s | – | 635 (shockwave 418) | – | 77 % on weak spots; extrapolated about 6.5 min |
| bossCrate (god, aim A) | **boss killed in 38 s** | – | 122 | – | 29 % on weak spots |
| bossB (god, aim B) | boss at 63 % after 117 s | – | 349 | – | 81 % on weak spots |

Frame times: survival work p50 1.4 ms, p95 4.1 ms. Stress (246 entities) work p50 3.3 ms, p95 6.6 ms.
No console errors.

### Self-critique

- Crate weapon now feels like a payoff (38 s). The standard gun at about 6.5 min is still a slog:
  Frank should feel "too weak" within a minute, but a test run should not take longer than 4 min.
- Wave 1 is now a real warm-up (23 to 44 damage). Wave 2 kills every bot run after 28 to 46 s;
  the main cause is swarm contact, not bullets. Too steep for a first wave pair.
- The shockwave is the boss's main damage source (418 in the standard-gun run). That is the jump
  check doing its job, but it also means the slam telegraph must stay very clear.
- Comic words now stack ("RATZ! RATZ! FLATSCH! STRIKE") when a chainsaw ant ploughs through a swarm.
- Hordes now read as individual beetles; the floor stays readable after a full wave.
- The start screen hid the game behind text.

### Fixes for round 4

1. Boss: weak spots ×4, phase 1 slams twice as often as it spits, shell open 4.2 s.
2. Wave 2: swarm HP ×1.1 (was ×1.25), smaller groups, slower spawn ramp, cap 65, contact damage 7.
3. At most two big comic words on screen; "RATZ!" once per chainsaw charge.
4. Start screen split into a top text block and bottom buttons, with a posed fight scene in between
   (swarm, spitter mid-shot, chainsaw ant, splats, crumbs).

---

## Round 4 (check run, version shown to Frank)

### Numbers

| Run | Result | Survived | Damage taken (by cause) | Kills | Notes |
|---|---|---|---|---|---|
| survivalB | died in wave 2 | 118 s | 116 (swarm 84, crack 15, chainsaw 12) | 215 | wave 1: 7 damage. Wave 2: lasted 58 of 75 s |
| aimA | died in wave 2 | 110 s | 138 (bullets 84, crack 33, swarm 21) | 292 | wave 1: 38 damage |
| aimC | died in wave 2 | 99 s | 127 (bullets 60, swarm 42) | 110 | wave 1: 21 damage; aim C kills far less (shoots where you walk) |
| bossPeb (god, aim A) | boss at 40 % after 195 s | – | 672 (shockwave 440) | – | 85 % on weak spots; extrapolated **about 5.4 min** |
| bossB (god, aim B) | boss at 57 % after 117 s | – | 332 | – | extrapolated **about 4.5 min** |
| bossCrate (god, aim A) | **killed in 49 s** | – | 142 | – | 19 % on weak spots |
| stress | 233 entities | – | – | – | work p50 2.7 ms, p95 5.4 ms |

Survival run frame times: work p50 1.4 ms, p95 4.0 ms, max 14.1 ms; frame interval p95 16.7 ms
(60 fps). No console errors in any of the 8 runs.

### Where it stands

- The standard gun against the boss takes 4.5 to 5.5 minutes, the crate shotgun under a minute.
  The gap (about ×6) is the point: the shell soaks pebbles ("TINK", grey 0.5 numbers), the shotgun
  cracks it. Whether 5 minutes is already too long a test is a question for Frank.
- The bot never survives wave 2 (39 to 58 s of 75). It takes the first upgrade card and has
  100 to 200 ms reaction time, so a human should do better; if Frank also dies early in wave 2,
  lower the wave 2 swarm ramp next.
- Aim mode C clearly kills less than A and B (110 versus 215 to 292 kills), as expected for
  "shoot where you walk".
- Still open, needs a real iPhone: touch latency, whether the second-finger jump collides with the
  thumb, Safari audio unlock, 60 fps on the device, safe areas on a phone with a Dynamic Island.

## Tuning values in this version

```text
World 360x640 px, view ~195x422 logical px (iPhone 13), integer scale, camera lead 14 px move + 6 px aim
Player: 100 HP, speed 68 px/s, i-frames 0.85 s, jump v0 132 px/s, gravity 500 -> 0.53 s airtime, jump cooldown 0.3 s, buffer 0.14 s
Gun (Kieselschleuder): 4.6 shots/s, 6 dmg, 280 px/s, 0.5 s life, range 125 px, knockback 38, armour factor 0.08
Crate (Kisten-Schrot): 1.38 shots/s, 7 pellets x 9.6 dmg, spread +-0.32 rad, armour factor 0.64, knockback 120
Aim: A nearest in range; B cone +-49 deg (boss +-100 deg), soft lock keeps target within +-80 deg (boss +-126 deg); C walk direction, magnet +-18 deg
Turn rate: 18 rad/s (A/B), 26 rad/s (C); fires when within 0.3 rad of the target
Swarm: 12 HP (wave 2 x1.1), 36 px/s, contact 7; Spitter: 24 HP, keeps 78 px, 0.7 s telegraph, 3 bullets (wave 2: 5) at 72-82 px/s, 12 dmg
Chainsaw ant: 42 HP, rev 0.85 s telegraph, charge 200 px/s for 0.6 s, 28 dmg, saws through swarm beetles, then dizzy 0.9 s
Hazards: crack stumble 0.55 s + 3 dmg; can 155 px/s, 15 dmg, 1.1 s edge warning; acid drop 1 s telegraph, 10 dmg + 5 per 0.45 s, 6 s puddle
Boss: 2000 HP, phase 2 at 50 %, enrage at 20 %; shell takes x armour factor, weak spots x4
  phase 1 cycle slam, spit, slam; slam telegraph 0.9 s, shockwave 22 dmg to 100 px, shell open 4.2 s (2 belly spots r 4.5)
  phase 2 adds ring volleys (2x16), charge (0.9 s telegraph, 175 px/s), summon 6 swarm; 3 permanent crack spots r 3
Waves: 1 = 60 s cap 45; 2 = 75 s cap 65; 3 = boss. +30 % HP heal between waves, 3 upgrade cards, reroll 15 crumbs
Feel: hit-stop 35 ms crit / 60 ms chainsaw kill / 70 ms player hit / 180 ms boss phase / 300 ms boss death
  shake = trauma^2 x 6 logical px, decay 1.7/s; death slow motion x0.22 easing back over 1.8 s
```

---

## Round 5 (after Frank's first feedback)

Frank: "Boss mit Schleuder ist zu zäh, Welle 2 zu hart." He also asked where the letters and the
can kart are: they are out of scope for this ticket on purpose (weapon crate and word bombs are
separate tickets; the kart belonged to the lane-switching prototype that felt wooden).

Changes:

- Boss 1100 HP (was 2000), weak spots ×5 (was ×4).
- Wave 2: enemy cap 50 (was 65), swarm groups 3 to 5, slower spawn ramp (2.0 s down to 1.2 s),
  spitter volleys every 5 s down to 3.2 s with 4 bullets (was 5), no extra swarm HP.
- Heal between waves +50 % (was +30 %).

| Run | Result |
|---|---|
| survivalB | first bot run that reaches the boss: waves 1 and 2 survived (47 and 106 damage), died 55 s into the boss wave with the boss at 36 % (boss still at 1400 HP in this run) |
| aimA | died at 59 of 75 s in wave 2 |
| bossB (god, aim B) | boss at 37 % after 118 s, extrapolated about 3.1 min |
| bossPeb (god, aim A) | boss at 13 % after 196 s, extrapolated about 3.75 min |
| bossCrate (god) | killed in 35 s |

No console errors.

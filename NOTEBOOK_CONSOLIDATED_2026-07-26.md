# Sentai Smash — Consolidated Update (2026-07-26)

A single-day pass over Don Momotaro / Robotaro, a roster balance sweep, and two
sprite-sheet reslices (ShiShiRed, ShinkenRed). This note reflects the **final state**
after all iterations. Engine is `game.js`; assets are re-embedded into the single-file
`SENTAI-SMASH.html` by `build.py`.

## 1. Crash fix — duplicate no-alt-skin CPUs froze the whole page
Selecting two fighters of a character with **zero alternate skins** hung the tab at
match start (and blocked restart). Root cause: `assignSkins()`'s colour-dedup `while`
loop — when a fighter has no alts, `skinsFor(id).length - 1` is `-1`, so the bumped
skin index pins at `-1` forever and the "identical colour" condition never clears, a
synchronous infinite loop inside `startFight()`. Don is the only fighter with
`alts: []`, so "two Don CPUs" tripped it, but it was general. **Fix:** only enter the
bump loop when `nAlts > 0`, and cap it with a `guard` counter (≤ one full cycle through
the alts) so it can never spin. Two/four Don now start instantly; alt-having fighters
still auto-recolour.

## 2. Companion-cameo specials (Don Momotaro AND Robotaro)
Don's four specials are two-person beats: a teammate teleports in as its **own figure**,
acts, and teleports out, while Don keeps fighting. Cameos are drawn from raw `fxSprites`
(NOT the palette-tinted path) so each keeps its real colour.
- Engine: a `CAMEOS` table (frames, scale, fps, x-offset, drop, teleport-smoke colour),
  a `cameos[]` list, and `spawnCameo / updateCameos / drawCameos`. Spawn is hooked once
  in `startAttack` (`if (def.cameo) spawnCameo`), so all four specials route through it.
  Cameos fade in/out, Oni Sister drops from above onto the mark, each pops a teleport
  burst; reset alongside `projectiles/particles`; drawn between fighters and projectiles.
- **Momotaro form**: Inu Brother (black dog), Saru Brother (blue ape), Oni Sister
  (yellow) — sliced from `refsheets/momo_v1.png` rows 6–9 → `inubro*/sarubro*/onisis*`.
- **Robotaro form**: the same team, **mecha-upgraded** (robotic Inu, armored blue Saru,
  gold mecha Oni) — sliced from `refsheets/robo_v1.png` → `rinu*/rsaru*/roni*`, wired as
  `inuR/saruR/oniR`. So transforming visibly upgrades the whole team, not just Don.
- Kiji's up-special stays a **carry** (his wings live on Don's own `kiji` frames — no
  separate figure). Biggest visible fix: the down special used to be Don spinning with
  nobody there; Oni Sister now drops in and slams.

## 3. CPU Avataro Change
`cpuThink` had no `avataro` branch, so CPU Dons never transformed. Added
`wantAvataro = mech==='avataro' && meter>=100 && (!avataroTop || adx<150)`: a CPU
transforms Momotaro→Robotaro at full gauge (roll 0.4), and only fires the top-form
Gattai nova when a foe is in range (roll 0.12). Same `I.tapMech` path as every mechanic.

## 4. Balance — Avataro gauge and ShiShi Lucky Star
Every meter mech charges through `feedInstall` (0.30× damage dealt / 0.22× taken).
Damage-dealt to first payoff, before/after:

| Mech | Fighter | Threshold | ~dmg to payoff | Character |
|---|---|---|---|---|
| Beast Howl | Geki | 25 | ~83 | repeatable, spend |
| Kanji action | Shinken | 50 | ~167 | repeatable |
| Lucky super | ShiShi | 40 (2★, was 60/3★) | ~130 | one-off move |
| Judgement burst | Deka | 100 | ~333 | repeatable, temporary |
| Avataro | Don | 100 ×1.7 (was ×1.0) | ~196 | one-time, permanent |

- **Avataro**: added `const AVATARO_CHARGE = 1.7`. Was gated as hard as Judgement (~333
  dmg) but pays off far less often (a permanent, once-per-life transform), so Robotaro
  almost never appeared. At 1.7× it needs ~196 dmg. Empirically (8 CPU matches each) Don
  now reaches Robotaro in 5–8/8 matches, ~47–56 s in, vs essentially never before.
- **ShiShi Lucky Star**: was the roster's weakest fighter (win-rate sweep: Don 67%,
  gozyu/deka 59%, ryusoul 42%, mega 40%, geki 23%, **shishi 21%**, gored 21%). Two
  on-identity buffs: star-scaling `dmgMul` 0.02→**0.04** per star (max +20% at 5★), and
  ALL-STAR PEGASUS IMPACT `starCost` 60→**40** (3★→2★) so the signature super actually
  comes out. Result: **21% → 34%** over 104 games — out of the basement into the
  Mega/Ryusoul mid-tier without overshooting. (Geki and GoRed, also ~21%, left for a
  future pass.)

## 5. Sprite reslice — ShiShiRed (`reslice_shishi.py`)
Two problems fixed. (a) Several attacks were cropped to **bare sword-arc cells with no
fighter** (fair/uair/pegasus were pure arcs; heavy/impact mixed arc-only frames), so
they animated as a floating sword; and `taunt` had the "YOSSHA LUCKY!" caption baked in.
(b) After the first recrop, seven moves all reused the same 2–3 Kyu-Sword cells, so every
attack looked identical.
- `is_figure()` rejects thin-arc cells (needs a solid torso column-run); `clean_figure()`
  keeps the ranger + attached sword and **drops detached arcs, caption text and
  sparkles**, with **saturation weighting** so a wide white label loses to the small red
  ranger beside it.
- Each move now maps to its natural row for variety: light combo / `nair` / `bair` →
  punches & kicks; `heavy` and sword aerials → Kyu Sword (spread across distinct cells);
  `crush` (neutral) → Seiza Blaster — a clear gun pose; `impact` (side) → Regulus Impact
  sword slash; `pegasus` (up) → the All-Star super's clean raised-weapon "rise" pose.
- FX (`reguorb/starmeteor/pegwing/crashburst`) were already correct and untouched.

## 6. Sprite reslice — ShinkenRed (`reslice_shinken.py`)
- **Cut-off attack frames**: the old slicer (`slice_new2.py`) carved attack rows into
  fixed equal-width x-windows, clipping any sword that crossed a boundary (and it read a
  dead container path, so it couldn't be re-run). New slicer works off
  `refsheets/shinken2.png` (a clean 16-column grid on black) with **whole-figure
  connected-component capture** — each frame is the complete ranger + full sword, never
  clipped. `key_dark_bg` keys the sheet; 10 row-bands auto-detected; **`dilate=1`** keeps
  the wrapped "DOWN SPECIAL" label ("ECIAL") from bridging into the sheath figure; a
  saturation filter drops white margin labels.
- **Idle bob**: the idle frames must be the same height or the bottom-aligned ranger
  grows/shrinks. Band 0 has two stance-height clusters — a relaxed ready stance (~67px)
  and an upright stance (~87px). Idle now uses the two **upright h87** empty-handed frames
  (same height → no bob), which also keeps `base_h`≈87 so the fighter's scale stays
  correct (0.9885) instead of ballooning ~28%.
- `shinken` added to `fix_anchors.py` (it was missing) so extended-sword frames get
  per-frame `ax` and don't jitter horizontally.

## 7. Testing / build
`don_test`, `shishi_test`, `smoke_test`, `roster_test` all pass, plus a new
`don_mech_test.js` (two/four-Don no-hang, each special spawning its correct untinted
cameo incl. the previously-missing Oni Sister, Robotaro's mecha cameos, and an unaided
CPU transform). `roster_test` reports no sliver/degenerate frames and 196 matchups clean.
Its two long-standing failures are roster-size-only and unrelated: it hardcodes
`ROSTER.length===12` (there are 14) and the character-select grid overflows vertically at
14 cards. `SENTAI-SMASH.html` rebuilt after every change.

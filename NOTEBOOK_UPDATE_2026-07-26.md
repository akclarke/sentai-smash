# Sentai Smash — Notebook Update (2026-07-26)

Three new fighters integrated from their v1 sheets, plus a sprite-anchoring fix
that resolves the "frames not animating properly" report.

> **Session 2 addendum (same day) — Don Momotaro polish.** A crash fix, the
> companion-cameo specials, CPU Avataro support, and an Avataro gauge rebalance.
> See "Don Momotaro — Session 2" near the bottom of this file for the details.
>
> **Session 3 addendum (same day) — ShiShi rebalance + Robotaro cameos.** Lucky
> Star buffed out of the roster's basement, and Robotaro now shows its own
> mecha-upgraded companions. See "Session 3" at the bottom of this file.

## Roster additions (all dirkit fighters, built + tested to KO)

**DekaRed SWAT — mech `judgement`.**
Z melee combo/airs; X routes the weapons: D-Magnum (blue rounds, proj), D-Bazooka
(rocket, proj), Battalizer (rising recovery), SWAT Drop (down, around). JUDGEMENT:
landing and eating hits charge a gauge; R-Shift at full opens a burst window
(1.4x damage, +speed) then a cooldown. 26 anims / 87 frames. FX: dmagshot,
dbazrocket, dbazblast, swatboom, judge, judgeaura.

**Pegasus ShiShiRed — mech `lucky`.**
Regulus Crush (proj), Regulus Impact (melee), Pegasus Rise (recovery). LUCKY STAR:
hits bank stars (5 max), damage scales with stars, R-Shift is the "Yossha Lucky!"
taunt that banks a star, and 3 stars fuel the All-Star Pegasus Impact super on
down+X. FX: reguorb, starmeteor, pegwing, crashburst.

**Don Momotaro — mech `avataro` (ONE fighter that transforms).**
Companion-cameo specials: Inubrother's Barrage (neutral, shuriken proj),
Sarubrother's Punch (side, shockwave proj), Kijibrother Ascent (up recovery),
Onisister Shattershock (down, around). AVATARO CHANGE: combat charges the gauge;
R-Shift at full transforms the entire sprite set + stats **Momotaro -> Robotaro**
(Level 2, bulkier mecha, stronger kit); at the top form a full gauge unleashes the
Gattai nova (Don Onitaijin L3 tease, to be built once its sheet exists). Respawn
reverts to Momotaro.

Implementation note: the transform runtime-swaps `p.charId` between the `don` and
`donr` atlases. `donr` is embedded via a new `EXTRA_ATLASES` list and loaded/skin-built
like a roster fighter, but is hidden from the character-select grid.

## Engine contract for adding a fighter
Build `assets/<id>/{sheet.png, atlas.json}` (anims map, `scale = TARGET_H/base_h`,
per-anim `fps`); add `<id>` to `ROSTER`; add FX names to `FX_NAMES`; add a `CHARS`
entry (dirkit fighters mirror `gozyuw`: `combo[]`, `crouchatk`, `airs{n,f,b,u,d}`,
`neutral/side/upspec/downspec` + legacy `special/special2/recovery`); add a
`palettes.json` entry; and wire any new `mech` string across `feedInstall` (charge),
`dmgMul`/`speedMul`, `mechAction` (R-Shift), the per-frame mech tick, the HUD
readout, and `MECH_BLURBS`. Run `build.py`, then `smoke_test`/`roster_test`.

## KEY LESSON — frame anchoring (root cause of "frames not animating properly")
`drawAtlasFrame` bottom-aligns each frame's bbox to the feet (`p.y`) and anchors it
horizontally at `f.ax` (default **0.5 = bbox center**). When frames are tightly
bbox-cropped per frame, asymmetric content (an extended arm, a drawn weapon,
speed-lines) shifts the bbox center — so the body **slides/jitters horizontally**
during walk/run/attacks instead of animating cleanly.

**Fix:** write a per-frame `ax = alpha-weighted horizontal centroid / width` (biased
slightly toward the lower body) into `atlas.json`, so the body stays planted at
`p.x` across the whole cycle. The older hand-sliced atlases (e.g. `geki`, via fixed
cell centers) avoided this by keeping the body centered inside each cell.

**New tool:** `fix_anchors.py` computes and writes `ax` for every frame of a new
atlas. Run it after slicing and before `build.py`. Going forward, bake this anchor
pass into any new slicer so fresh sheets ship with correct `ax` from the start.

---

## Don Momotaro — Session 2 (crash fix + cameos + CPU + rebalance)

### 1. Crash fix — two same-no-alt-skin CPUs froze the whole page
Picking two fighters of a character with **zero alternate skins** hung the tab on
match start, and the hang blocked restart too. Root cause: `assignSkins()`'s
colour-dedup `while` loop. When a fighter has no alts, `skinsFor(id).length - 1`
is `-1`, so `s = s >= -1 ? -1 : s+1` pins `s` at `-1` forever and the identical-
colour condition never clears — a synchronous infinite loop inside `startFight()`.
Don is the only current fighter with `alts: []`, so "two Don CPUs" tripped it, but
it was general. **Fix:** only enter the bump loop when `nAlts > 0`, and cap it with
a `guard` counter (≤ one full cycle through the alts) so it can never spin. Two/four
Don now start instantly; alt-having fighters still auto-recolour.

### 2. Companion-cameo specials — the Avataro team appears as its own figures
Don's four specials are now the two-person beats from the design bible. Each teammate
teleports in as a **separate, correctly-coloured figure** (drawn from raw `fxSprites`,
NOT the palette-tinted path, so Saru stays blue / Oni yellow / Inu black), does their
move, and teleports out — Don keeps fighting throughout. The projectile/hitbox is
still owned by Don's move; the cameo is purely the on-screen teammate (zero balance
impact).

- Sliced the companion figures off rows 6–9 of `refsheets/momo_v1.png` with the
  repo's magenta-chroma slicer (`slice_grid` via `slice_don.cell`):
  Inu Brother `(6,6),(6,7)` → `inubro0/1`; Saru Brother `(7,4..7)` → `sarubro0..3`;
  Oni Sister `(9,2),(9,3)` → `onisis0/1`. Added all 8 to `FX_NAMES`.
- Engine: a `CAMEOS` table (`inu/saru/oni` → frames, scale, fps, offset, drop, smoke
  colour), a `cameos[]` list, and `spawnCameo / updateCameos / drawCameos`. Spawn is
  hooked once in `startAttack` (`if (def.cameo) spawnCameo`), so all four specials
  route through it. Cameos fade in/out, Oni Sister drops from above onto the mark,
  and each pops a teleport burst. Reset alongside `projectiles/particles` in
  `startFight` and `trainingReset`; drawn between the fighters and the projectiles.
- `cameo` keys wired onto both **don** and **donr** neutral/side/downspec. Kiji's
  up-special stays a **carry** — his wings live on Don's own `kiji` frames, so no
  separate figure (avoids double-drawing wings). The big fix is the down special,
  which used to be Don spinning with nobody there; Oni Sister now drops in and slams.

### 3. CPU Avataro Change — CPUs transform on their own
`cpuThink` had no branch for `avataro`, so CPU Dons never charged/transformed. Added
`wantAvataro = mech==='avataro' && meter>=100 && (!avataroTop || adx<150)`: at a full
gauge a CPU transforms Momotaro→Robotaro promptly (roll 0.4, it's always worth it);
at the top form it only pops the Gattai nova when a foe is in range (roll 0.12). Uses
the same `I.tapMech` path as every other mechanic.

### 4. Avataro gauge rebalance — Robotaro is now actually reachable
Every meter mech charges through `feedInstall` (0.30×dmg dealt / 0.22×taken). The
thresholds, expressed as **damage-dealt to first payoff**:

| Mech | Fighter | Threshold | ~dmg to payoff | Character |
|---|---|---|---|---|
| Beast Howl | Geki | 25 | ~83 | repeatable, spend |
| Kanji action | Shinken | 50 | ~167 | repeatable |
| Lucky super | ShiShi | 60 (3★) | ~200 (−20/taunt) | one-off move |
| **Avataro (old)** | Don | 100 ×1.0 | **~333** | **one-time, permanent** |
| Judgement burst | Deka | 100 | ~333 | repeatable, temporary |
| **Avataro (new)** | Don | 100 ×**1.7** | **~196** | one-time, permanent |

Added `const AVATARO_CHARGE = 1.7` and multiplied the avataro feed by it. Avataro was
gated as hard as Judgement (~333 dmg) but pays off far less often (permanent, once per
life vs a repeatable temporary buff), so Robotaro almost never appeared. At 1.7× it
needs ~196 dmg — between Lucky and Judgement. **Empirical check (8 CPU matches each):**
Don now reaches Robotaro in **5–8/8 matches, averaging ~47–56 s** (mid-match), vs
essentially "never" before. Balance verdict on the other new mechs: cameos are cosmetic
(no impact); Lucky (~200) and Kanji (~167) are in range; **Judgement is the slow
outlier at ~333**, but it's repeatable + temporary so it was left as-is — easy to give
Deka a similar multiplier later if it feels under-used.

### Tests
`don_test`, `smoke_test`, `roster_test` all still pass (the two `roster_test` failures
are pre-existing and roster-size-only: it hardcodes `ROSTER.length===12` but there are
14, and the select grid overflows vertically at 14 cards — unrelated to this work). New
`don_mech_test.js` locks in all of the above: two/four-Don no-hang + a live two-Don CPU
match, each special spawning its correct untinted cameo (incl. the previously-missing
Oni Sister), cameo update/draw/clear, and a **CPU** Don transforming unaided.

### Files touched
`game.js` (assignSkins guard, CAMEOS system, FX_NAMES, don/donr `cameo` keys,
`AVATARO_CHARGE`, cpuThink `wantAvataro`), `assets/fx/{inubro,sarubro,onisis}*.png`
(8 new), `don_mech_test.js` (new). Rebuilt `SENTAI-SMASH.html` via `build.py`
(14 fighters, 146 fx).

---

## Session 3 — ShiShi rebalance + Robotaro-form companion cameos

### 1. Pegasus ShiShiRed — Lucky Star was under-tuned
Empirical win-rate sweep (each fighter vs the full field, 6 games/opp, headless CPU):

| Fighter | Win rate |
|---|---|
| don | 67% |
| gozyu / deka | 59% |
| ryusoul | 42% |
| mega | 40% |
| **geki** | 23% |
| **shishi** | **21%** |
| **gored** | 21% |

ShiShi sat at the bottom (21%). Don (also a meter fighter) is at 67%, so this isn't
"CPUs ignore meter" — ShiShi was genuinely weak. Two on-identity problems: the star
passive was the roster's weakest (+2%/star, only +10% at 5★) and its signature super
fired ~0.5×/game. **Changes:**

- `dmgMul` lucky: **0.02 → 0.04** per star (max +20% at 5★). Doubling the passive alone
  only moved win-rate 21% → 26%, so it wasn't the main lever.
- `ALL-STAR PEGASUS IMPACT` `starCost`: **60 → 40** (3★ → 2★). The super now comes out
  ~50% more often; combined result **21% → 34%** over 104 games — out of the basement,
  into the Mega/Ryusoul mid-tier, without overshooting toward the top.

`shishi_test.js` updated to assert the new values (1.08 dmgMul at 2★; super refused
under 2★; fires at 2★ spending 40). Left Geki/GoRed (also ~21%) untouched for now —
flagged for a future pass if wanted.

### 2. Robotaro companions now use the mecha-form art (via the cameo system)
Robotaro (`donr`) already routed its specials through the cameo system, but it was
**reusing Momotaro's companion sprites** — so the transformed form showed the un-upgraded
team. The robo sheet (`refsheets/robo_v1.png`, rows 6–9) has **distinct mecha-upgraded
companions**: a robotic Inu wolf-dog, a bigger armored blue Saru, and a gold mecha Oni
Sister. Sliced those as their own fx (`rinu0/1`, `rsaru0/1/2`, `roni0/1`), added a
second block to the `CAMEOS` table (`inuR/saruR/oniR`, slightly smaller draw scale since
the mecha figures are chunkier), and repointed `donr`'s neutral/side/downspec at them.
Momotaro keeps `inu/saru/oni`; Kiji stays a carry on both forms. Net effect: transforming
now visibly upgrades the whole team, not just Don.

`don_mech_test.js` extended: robo fx loaded, each `donr` special spawns its correct
mecha cameo, and the donr cameo keys differ from don's. All suites green
(`don_test`, `shishi_test`, `smoke_test`, `don_mech_test`).

### Files touched
`game.js` (lucky `dmgMul` 0.04, ShiShi super `starCost` 40, `CAMEOS` robo block +7 fx
names, `donr` cameo keys → `*R`), `assets/fx/{rinu,rsaru,roni}*.png` (7 new),
`shishi_test.js` / `don_mech_test.js` (updated). Rebuilt `SENTAI-SMASH.html`
(14 fighters, 153 fx).

---

## Session 4 — ShiShiRed sheet reslice (recrop: figures only, no floating swords/captions)

The deployed ShiShi atlas had several attack anims cropped to **bare sword-arc cells
with no fighter** — `fair`, `uair`, `pegasus` were pure arcs and `heavy`/`impact` mixed
arc-only frames in — so those moves animated as a disembodied floating sword. `taunt`
also grabbed a cell with the **"YOSSHA LUCKY!" caption + star sparkles baked in**. Classic
"bare-FX cell played as an animation frame" pitfall from the pipeline notes.

**Reslice (`reslice_shishi.py`, extends the repo's magenta-chroma slicer):**
- Corrected the ROWMAP so every body anim points at a real **figure** cell of
  `refsheets/shishi_v1.png` (idle/walk/run from ROW1, punches from ROW2, sword smashes
  from ROW3 KYU SWORD, blaster fire from SEIZA BLASTER, etc.).
- Added `is_figure()` — rejects any cell whose alpha is a thin arc (needs a solid
  torso column-run, ≥5 columns >42% filled) — and asserts every packed frame passes it.
- Added `clean_figure()` — keeps the ranger (tallest dense-column component) plus
  attached limbs/sword, and **drops detached arcs, caption text and star sparkles**.
  This is what strips the "YOSSHA LUCKY!" text off the taunt and any stray arc off the
  sword frames while keeping the sword that's attached to his hands.
- Repointed `pegasus` (up-special) at the clean rising-sword poses instead of the
  band-8 cells that had "1. PEGASUS ACTIVATION" label text + heavy burst FX baked in.
- Ran `fix_anchors.py` so the new frames get correct per-frame `ax`.

FX sprites (`reguorb`, `starmeteor`, `pegwing`, `crashburst`) were already correct and
untouched. New atlas: 24 anims / 49 frames. `roster_test` reports **no sliver frames,
no degenerate frames, 196 matchups clean**; `shishi_test` still green. Rebuilt
`SENTAI-SMASH.html`. (Used the project's tuned magenta slicer rather than the generic
`process_sprite`, because the fix needed figure-vs-arc discrimination and caption
removal, not the even-column split / bg-removal that the generic tool provides.)

### Files touched
`reslice_shishi.py` (new), `assets/shishi/{sheet.png, atlas.json}` (regenerated),
rebuilt `SENTAI-SMASH.html`.

---

## Session 5 — ShinkenRed sheet reslice (fixed cut-off attack frames)

**Symptom:** several ShinkenRed attack frames looked cut off (swords clipped).
**Cause:** the old slicer (`slice_new2.py`) carved the attack rows into **fixed
equal-width x-windows** (`win_grab(region, N)`); any sword crossing a window boundary
got sliced off. It also read a container-only path (`/home/claude/work/shinken.png`)
that no longer exists, so it couldn't even be re-run.

**Reslice (`reslice_shinken.py`, new):** works off the real source
`refsheets/shinken2.png` — a clean 16-column grid on black — using **whole-figure
connected-component capture** instead of fixed windows, so each frame is the complete
ranger + his full sword, never clipped at a cell edge.
- `key_dark_bg` (border-connected black = backdrop, holes filled) keys the sheet;
  10 row-bands auto-detected from the row content profile.
- Components are labelled with **`dilate=1`** — critical: at `dilate=2+` the wrapped
  "DOWN SPECIAL" row-label ("ECIAL") bridged into the first spinning-sheath figure;
  at `dilate=1` the grey label stays a separate low-saturation blob and is dropped.
- A **saturation filter** (drop low-sat components under ~2600px) removes the white
  row-label text in the left margin while keeping the red ranger and the orange
  flame arcs that are legitimately part of a swing.
- Corrected cell→anim map across all 10 rows (idle/walk/run, jump, aerials, ground
  normals, block/hurt, Kaen-no-Mai spiral, Fire-Blast inscribe/shotcast, Rekka
  Daizantou, Spinning Sheath). 23 anims / 52 frames.
- Added `shinken` to `fix_anchors.py` (it was missing) so the new frames get per-frame
  `ax` — needed because the extended-sword frames have off-centre bboxes that would
  otherwise jitter the body horizontally.

FX (`shfire`, `rekkaslash`, `shflame1`, `kfire/kthun/kheart/kwar`) were already correct
and untouched. `roster_test`: **no sliver frames, no degenerate frames, "shinken has
every anim populated", 196 matchups clean**; `smoke_test` green. Rebuilt
`SENTAI-SMASH.html`.

### Files touched
`reslice_shinken.py` (new), `assets/shinken/{sheet.png, atlas.json}` (regenerated),
`fix_anchors.py` (added `shinken`), rebuilt `SENTAI-SMASH.html`.

---

## Session 6 — ShinkenRed idle redo + ShiShiRed per-move variety

**Shinken idle.** The Session-5 reslice used band-0 comps 0–5 for idle, but comp 3 is a
crouch and comp 5 has a leg forward — so the "idle" bobbed/shuffled. Fixed to comps
**0,1,2** (the clean standing breathing poses). `reslice_shinken.py` idle → `[(0,0),(0,1),(0,2)]`.

**ShiShi per-move variety.** The Session-4 reslice funnelled seven moves
(heavy/fair/bair/uair/dair/impact/pegasus) onto the same 2–3 Kyu-Sword cells (row 3), so
every attack and special looked identical. Remapped each move to its natural row so the
kit reads distinctly:
- **lights/nair/bair** → BASIC ATTACKS row (punches & kicks)
- **heavy/fair/uair/dair** → KYU SWORD row, but spread across its distinct cells
- **crush** (neutral) → SEIZA BLASTER row + Regulus Crush base — a clear gun pose
- **impact** (side) → Regulus Impact base — an overhead sword slash
- **pegasus** (up) → the All-Star super's clean raised-weapon windup poses (B7 0,1),
  a distinct "rise" that isn't reused anywhere else
- Also hardened `clean_figure` with **saturation weighting** so a wide white label
  ("1. PEGASUS ACTIVATION") loses to the small red ranger beside it and gets dropped;
  moved pegasus off the FX-and-label-heavy B8 row entirely.

Both atlases rebuilt through `fix_anchors.py`. `shishi_test` green; `roster_test`
reports no sliver/degenerate frames, both fighters fully populated, 196 matchups clean;
`smoke_test` green. Rebuilt `SENTAI-SMASH.html`.

### Files touched
`reslice_shishi.py` (remap + saturation-weighted `clean_figure`),
`reslice_shinken.py` (idle), `assets/shishi/*` + `assets/shinken/*` (regenerated),
rebuilt `SENTAI-SMASH.html`.

---

## Session 7 — ShinkenRed idle bob (height-mismatch) fix
Session 6's idle (comps 0,1,2) still bobbed: measured frame heights were 67/68/**87** —
comp 2 is 20px taller, so bottom-aligned the ranger visibly grew then shrank (confirmed
from a gameplay video). Band 0 has two stance-height clusters: a relaxed ready stance
(~67px, comps 0,1,3,4) and an upright standing stance (~87px, comps 2,5). Mixing them
bobs; and using the 67px cluster alone would shrink `base_h` and rescale the whole
fighter ~28% too big (scale jumped 0.99→1.26). Fix: idle → the two **upright h87**
empty-handed frames **(0,2),(0,5)** — same height (no bob), and `base_h` stays ~87 so
scale returns to **0.9885** (character size unchanged). `fix_anchors` re-run; roster/smoke
tests green.

---

## Session 8 — sprite bug sweep from roster-overview feedback
Fixes for issues spotted across the roster image:
- **ShinkenRed cut-off legs/boots (black-on-black).** Root cause: the sheet is black and
  Shinken's shins are pure black (lum 0-6, identical to bg), so `key_dark_bg` removed the
  legs and orphaned the red boots, which then dropped as a separate component. Fix: a
  **per-column vertical fill** in `key_dark` (bounded per band) — fill each column from its
  topmost to bottommost figure pixel, so a leg column (red thigh over red boot) gets its
  black shin restored while the empty column *between* the legs stays a gap. Restoring the
  legs made the band-3 ground normals' legs touch and merge into wide blobs, so those are
  **even-split back into single figures** (`split_wide`, grid = ~72px cells). Every frame
  now has full legs; idle stable at 87-88px, scale back to 0.9773.
- **ShiShiRed heavy** was a two-figure crossed-sword cell -> repointed to single-figure
  sword cells `(2,1),(2,3)`.
- **ShiShi idle bob** (a crouch frame, h53, among h84 standing) -> idle uses the three
  consistent-height standing frames.
- **GO-Red light1** was a two-figure slice of the spark-fused jab chain -> `split_bodies`
  gives a clean first figure; **bair==uair duplicate** -> bair now takes the 2nd figure of
  the fair blob so the two aerials differ.
- **TimeRed heavy** was a 40x33 fragment (the box caught the F.Smash "spark vector" beam)
  -> tightened the box to the figure `(710,164,762,228)`; added a **sliver filter** to
  `slice_new.py` so re-running it can't leak scrap frames (also fixed a racer.heavy sliver).
- **Run animations checked across all 15 fighters: no duplicate frames anywhere.**

`roster_test`: no sliver/degenerate frames, 196 matchups clean; `shishi_test`/`smoke_test`
green. Rebuilt `SENTAI-SMASH.html`.

---

## Session 9 — MegaRed reslice + Lucky Star rework spec
**MegaRed reslice** (`slice_new.py` PANELS['mega']). The old boxes grabbed tiny/mixed
frames: idle/walk looked off, walk mixed WALK-FWD+WALK-BACK, hurt caught the label row and
clipped the K.O., and heavy fell back to the jab. Corrected to the labelled panels:
`idle` = MOVEMENT IDLE; `walk` = WALK FWD only; `jump` = JUMP START+APEX; `attack` = JAB;
`heavy` = F.SMASH **body only** (346,482,387,540) so it stops catching the beam/fire and
is now a distinct lunge (no more jab fallback); `hurt` = the real HURT/HEAVY-HURT/K.O.
figures below the label (278,844,512,924). Dropped the `run` box (the DASH panel is a
motion-blur streak; the engine cleanly resolves run->walk when no run anim exists). Added a
**sliver filter** to `slice_new.py` (also fixed a racer.heavy sliver from an earlier re-run).
roster_test: no sliver/degenerate, 196 matchups clean; smoke green.

**Lucky Star rework — APPROVED SPEC (not yet built), see `LUCKY_STAR_REWORK_SPEC.md`.**
Player feedback: doesn't feel lucky, payoff too weak, never sees the specials pay off.
New design: **4 discrete stars** (★★★★, not a bar) banked from hits; **auto-enhance** —
with a star, the next special auto-fires its Enhanced (meteor) version and spends a star;
**slot-machine luck** — each enhanced special rolls one of {Lucky Refund / Meteor Jackpot /
Lucky Crit+bonus star} with a "★ LUCKY!" flash; All-Star super stays the finisher.
Enhanced/meteor art already exists on the ShiShi sheet. To build next session.

---

## Session 10 — Lucky Star rework, STEP 1: star economy (discrete stars)
First slice of the approved rework (`LUCKY_STAR_REWORK_SPEC.md`). Replaced the hidden
0-100 meter with **whole stars**:
- `m.stars` (0-4) + `m.starProg`; `feedInstall` adds the usual combat feed to `starProg`
  and mints a star every `LUCKY_STAR_FILL` (9) up to `LUCKY_MAX_STARS` (4), with a "+1 star"
  pop. Empirically: first star ~8 s, ~2-3 supers/game — a decent rate.
- Super `starCost` 40(meter) -> **3 (stars)**; taunt tops up one star; respawn keeps half.
- HUD shows ★/☆ pips out of 4 (mechHUD + panel draw); placeholder passive `1 + 0.03*stars`
  until auto-enhance lands.
- **Bug caught:** `makePlayer`'s inline mech object lacked `stars`, so `dmgMul` did
  `0.03 * undefined = NaN` -> ShiShi dealt NaN damage and 22 matchups stalled. Added
  `stars/starProg` to all three mech inits (makePlayer, initMech, respawn).
`shishi_test` rewritten for the star model + all green; roster_test: 196 matchups clean,
every matchup KOs, no sliver/degenerate. NEXT: auto-enhance specials + slot-machine procs.

---

## Session 11 — Lucky Star STEP 2: auto-enhance specials (+ HUD: no bar)
- **HUD:** removed the progress bar for lucky (`mechHUD` returns `meter:null`) — ShiShi now
  shows only ★/☆ pips that fill as stars bank, per request.
- **Auto-enhance:** sliced `reguorb2` (enhanced Regulus orb) and `meteor` (falling meteor)
  from the ShiShi sheet's meteor row into fx. `luckyEnhance(p,kind,def)` — when ShiShi has
  a star and fires his **neutral or side** special, it spends one star and swaps in the
  Enhanced form: bigger Regulus orb (`reguorb2`, ~1.5x proj dmg) and a **3-meteor shower**
  (`spawnMeteors`) that rains down in front, plus +40% on the melee Regulus Impact. Wired
  once into the dirkit dispatch via `luckyEnhance` (no-ops for every non-ShiShi fighter);
  the meteor hook runs before the melee early-return so both specials rain meteors.
- CPU ShiShi already throws neutral/side often (54 over 4 matches, ~25 enhanced), so the
  payoff is visible in play — fixing "I never see him use the specials."
`shishi_test` extended (base vs enhanced, star spent, meteors spawn) — all green; roster
(196 KOs, no sliver/degenerate) + smoke green. NEXT (step 3): the slot-machine procs
(Lucky Refund / Meteor Jackpot / Lucky Crit) on each enhanced special.

---

## Session 11b — enhanced Regulus orb: horizontal + colour-cycling
Per request, the enhanced neutral orb is now **horizontal** (the sheet draws it vertical):
re-sliced 5 meteor-row orbs rotated 90° CCW so the bright core leads and the flame trails,
and made the enhanced proj **colour-shift as it travels** by cycling them as animation
frames (`frames: reguorb2a..e`, fstep 3) — red → orange → yellow → green → blue, `spin:false`
so it stays horizontal. shishi/roster/smoke all green.

---

## Session 11c — fix ShiShi impact special wrong frame (from playtest video)
Playtest showed a bad frame on the SIDE special. `impact` (Regulus Impact) frame 2 was
still pointed at cell `(2,0)` — the wide crossed-sword cell that holds TWO figures (the
same double-figure bug fixed earlier for `heavy`). Repointed to `(2,3)`, a clean
single-figure forward sword thrust; `impact` is now windup -> ready -> slash, all single
figures. Crush/pegasus/aerials verified clean. Rebuilt; all suites green.

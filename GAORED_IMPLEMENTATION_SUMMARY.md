# GaoRed (Kakeru Shishi) — Implementation Summary

Registered as `CHARS['gaored']`, mechanic `poweranimal`, 23rd entry on `ROSTER`, drawn from
**three** atlases (`gaored`, `gaored_muscle`, `gaored_guardian`). Build and every suite
green: `build.py`, `smoke_test.js`, `roster_test.js`, `zenkaiser_test.js`, `toq1_test.js`,
plus a new `gaored_test.js` (110 checks) covering the mechanic itself.

---

## 1. Grid-slice parameters and frame mappings

### The wiring guide's slicer does not fit any of the three sheets

§4 of the consolidated guide specifies all three stances as `rows:24, cols:16, cellW:64,
cellH:128` on `assets/gaored/{king,muscle,guardian}.png` with a pure `#FF00FF` key. **None
of that is true of any of the delivered art.** Measured with `probe_gaored.py`,
`probe_gaored_rules.py` and `probe_gaored_cols.py`:

| Guide says | King | Muscle | Guardian |
| :--- | :--- | :--- | :--- |
| one file per stance under `assets/gaored/` | `gaored v1-4.png` | `gaored muscle v1-1.png` | `gaored guardian v1.jpg` |
| 1024 × 3072 | **1024 × 1536** | **916 × 1717** | **338 × 1024** |
| 24 uniform rows | **13 + 5 + 4 panels** | 24 rows, **56–130px uneven** | 24 rows, **40–45px** |
| 16 columns of 64px | 16 of **51.63** | 16 of **49.43** | **no usable lattice** |
| `#FF00FF` | `rgb(232,0,240)` | `rgb(240,0,240)` | **`rgb(128,104,160)`**, violet |
| cells 64 × 128 | ~36 × 61 | ~35 × 53 | ~24 × 36 |

Each sheet is also ruled a different way — the king in near-black, the muscle in a dimmed
magenta (`rgb(174,0,188)`), the guardian in a dark violet the JPEG half-erases — so
`slice_grid.py`'s band detector reads each of them as one band. `slice_gaored.py` was
written against what the three sheets actually are.

### The king sheet is three stacked sections, not one grid

Only the top 13 rows are a plain grid. Below them sit a two-panel GROUND / AERIAL SPECIALS
block and a three-panel OTHER SPECIALS | AERIAL RECOVERY | PROJECTILES block, each panel
with its own black label gutter. What holds it together is that **the whole sheet sits on
one lattice**: the header numbers 0–15 are centred at `116 + 51.63k`, so the cell edges are
`90.2 + 51.63k`, and every vertical rule found by `probe_gaored_cols.py` lands within 2px of
that. The side panels are just column ranges of it, with the gutters falling on the columns
between — GROUND SPECIALS is columns 0–7 and AERIAL SPECIALS columns 10–16.

The AERIAL RECOVERY panel is the one exception: its four poses run diagonally down a single
tall panel and share their x span, so they are split on the four gaps in the panel's own ink
profile rather than on any column.

### The guardian sheet's header lies about its own lattice

The guardian header numbers sixteen columns; **the artist drew on every second boundary**,
so the cells are 37.6px, not 18.8. That was not visible in a thumbnail — a 16-column cut
looks plausible until you draw it, at which point every idle frame comes out with half its
neighbour attached. Three independent measurements agree:

* a magnified crop of ROW 0 holds **four** idle poses across the span the header calls eight
  columns;
* the dark lattice rules, read off the near-empty rows, fall at `37.5 + 37.66k`;
* an 8-column cut renders single clean poses where the 16-column cut renders doubles.

An 8-column cut is not the answer either, because some of those cells hold **two or three
poses** — the jab chain's first cell holds three. So the guardian is sliced from its
figures' own gutters, with a `neck` split (1.55× the band median, cut at the emptiest
interior column carrying under 55% of the run's mean ink) breaking up the packed cells. Its
lattice is still passed in as `rulecols` purely so the rule mask knows where it is.

### Removing the rules without eating the figure

The rules are a **dimmed key** — `rgb(100,0,108)` or `rgb(174,0,188)` against a
`rgb(232,0,240)` key — so they sit *further* from the key than a red suit does and slice as
2px-wide "figures", one per column edge, if nothing removes them.

Colour alone cannot remove them: the darkest shadow pixels of the suit are dim purple too,
and keying those out ate the figure's own outline (measured: the idle pose lost 11 of its 66
rows). `rule_mask()` therefore tests colour **and position** — a rule pixel is a dimmed-key
pixel within 4px of a band edge or a measured column edge. 4 rather than 2 because the
fitted lattice reproduces the measured rules to 2px over the king's top section but drifts to
4px by the aerial panel at the sheet's right edge, and a rule missed by one pixel draws as a
black bar down the middle of the frame.

The guardian keys **twice**: the drawn cells sit on the violet, and every cell the artist
left unused is filled with ordinary bright magenta. Without the second key those blanks slice
as solid 19×43 "frames".

### Two cell-alignment defects that made the animations look chopped

Both were found after the first pass, by scoring every frame the rowmaps actually reference
rather than eyeballing contact sheets. `check_clipped.py` was no use here -- it counts any
solid border pixel, which fires on every tight-cropped limb and reports 722 hits across a
roster that mostly looks fine. `check_gaored_cuts.py` scores the two signatures that really
read as broken:

* **CUT** -- a border row/column with a long *contiguous* opaque run. A limb touches the
  bounding box in a few short runs; a straight slice through a torso leaves one long one.
* **DOUBLE** -- two separated ink masses in one frame, each big enough to be a body. That is
  a cell holding its neighbour's pose as well as its own.

**1. The muscle sheet's column origin was 22px too far right.** Its lattice was fitted to the
eight vertical rules the LOWER rows draw (568..914, pitch 49.43) -- and those rules are not
the lattice, they belong to the FX rows' own sub-grid. Extrapolated back they put column 0 at
x=123 when the artwork on every character row starts at x=101, so the first pose of half the
sheet was sliced down the middle: `idle[0]` lost 52% of its left border to a straight cut,
and `light1`, `grab`, `stance`, `block`, `musclebomber`, `bearcharge`, `majiroshoot` and
`taunt` all lost their first frame the same way. The pitch is the header's (50.67); the
origin (107) was fitted by minimising CUT + 2·DOUBLE + 5·MISSING across the whole rowmap.

**2. The overhang allowance was doing both jobs badly.** The roster default 0.22/0.06 let
five king cells reach far enough sideways to keep the neighbour's pose (`run`, `light2` and
`light3` all came out as 74px doubles -- exactly the width of a fully grown cell) while still
being too tight vertically for a pose that overflows its row rule. 0.26 horizontally with a
tighter 0.04 vertical window fixed both. Growing the vertical window *further* makes it much
worse, not better: at 0.25 the labelling bridges across the row rule and doubles jump from 4
to 20, because one blob then spans two rows and its centroid still lands in the cell.

Three narrower mechanisms clean up what is left:

* `autobands` drops a row back to gutter-cutting. THROW and KNOCKDOWN & GETUP are drawn lying
  down, **wider than the cell they sit in**, so no lattice cut can avoid slicing them.
* `solobands` keeps only the largest blob. The run cycles pack their poses closer than any
  other row, so the overhang that keeps a raised sword elsewhere reaches the next runner --
  and a run cycle has no detached props to lose.
* A handful of rowmap entries were simply pointing at the wrong cells: `gaolion` had the
  **fire-lion projectile itself** (B13 f5/f6) in his casting animation, so a 78px lion head
  was being clipped into a 51px cell every time he threw it. The lion belongs to the FX
  extractor, and the cast pose is f0/f1 alone.

| | CUT before | CUT after | DOUBLE before | DOUBLE after |
| :--- | ---: | ---: | ---: | ---: |
| `gaored` | 17 | **8** | 5 | **0** |
| `gaored_muscle` | 26 | **10** | 4 | **1** |
| `gaored_guardian` | 4 | **5** | 3 | **3** |

For scale, the same metric gives ShinkenRed 0, RyusoulRed 1, ToQ 1gou 3, GokaiRed 6 and
Zenkaizer 24. Every survivor on the three GaoRed sheets was checked frame by frame and is a
**full-bleed effect, not a slice** -- the dash-attack flame, the Beast Awakening aura, the
Hyakujuu Gattai flare and the Guardian's rainbow burst all reach their frame edge by design,
which is exactly what the metric cannot tell from a cut.

### Five animations were mapped to the wrong frames

Slicing cleanly is not the same as mapping correctly: a cell can be a perfect cut of the
wrong pose. Auditing each stance's atlas against its own printed row labels found five
animations that were reading as nothing happening.

| Anim | Was | Now | What was wrong |
| :--- | :--- | :--- | :--- |
| `muscle/heavy` | `8:0,1,2,3,5,6` | `8:0,3,6,7` | ran out of frames before **f7, the thrust** -- all wind-up, no swing |
| `muscle/musclebomber` | `12:0..5` | `12:0,2,4,6,7` | same: **f7 is the release**, where the blast leaves his fists |
| `muscle/muscleimpact` | `17:0..5` | `17:0,1,3,5` | f4 is the eruption **without him in it**, so he vanished mid-dive |
| `muscle/musclefinish` | `16:0..5` | `16:0,3,5,6,7` | those six are the standing frames **before** the kick; f6/f7 are the kick |
| `guardian/guardianfinish` | `19:2,3 20:0,1,2` | `20:0,1 19:2 20:2` | out of order, and carried GaoGuardian's face plate as a pose |

`guardian/joeyshoot` was dropped outright: band 15 is **all wallaby and holds no pose of him
at all**, so it was three frames of the fighter disappearing. KoWallaby ships as the
`gaojoey` FX instead. The Divine Beam moved the same way -- B20 f3 is 220px of rainbow, so
it flies as the projectile rather than being clipped into one of his poses.

The lesson generalises: on these sheets **the last frame of a row is usually the payoff**
(the release, the thrust, the impact), and a rowmap that takes the first N cells of a row
gets the wind-up and throws the move away.

### Final parameters (`slice_gaored.py`)

```
king      ../gaored v1-4.png       key rgb(232,0,240)  gap 4  grow 0.26/0.04
          rows   23,88,154,219,273,326,391,455,520,573,634,695,748,801
          spec   816,881,943,1006,1067,1131      cols 90.2 + 51.63k
          panels ground k0..8 · aerial k10..17 · other k0..6 · recovery/fx off-lattice
          auto   bands 9, 11   solo band 1
muscle    ../gaored muscle v1-1.png key rgb(240,0,240) gap 4  grow 0.26/0.04
          rows   24,84,140,196,251,308,366,422,479,545,609,667,734,805,871,936,
                 1000,1067,1140,1221,1290,1381,1471,1586,1716
          cols   107 + 50.67k -- the HEADER's pitch, origin fitted to the artwork. The
                 lower rows' rules belong to the FX sub-grid, not the lattice.
          solo   bands 2, 22
guardian  ../gaored guardian v1.jpg key rgb(128,104,160) + magenta  gap 2  grow 0.06/0.02
          rows   14,58,103,147,192,236,280,325,369,413,458,502,543,585,627,667,707,
                 747,787,827,867,906,945,984,1023      (747 and 787 interpolated — the
                 artwork covers them, the pitch either side is exact)
          cells  found from their own gutters, neck 1.55; rulecols 37.5 + 37.66k
indexing  [band, figure] -- the Nth cell in a band, NOT a printed row/column number,
          because the king stacks side-by-side panels and the guardian is off-lattice
```

### Frame maps — `rowmaps/gaored{,_muscle,_guardian}.json`

Written by `make_gaored_rowmaps.py` rather than by hand, because the three stances share one
base animation set and only differ in their specials — keeping that set in one place is what
stops a stance quietly missing a `jumpfall` and falling back to the placeholder box mid-match.

| Sheet | anims | frames | source cell | scale | drawn idle |
| :--- | ---: | ---: | :--- | ---: | ---: |
| `gaored` (GaoKing) | 44 | 130 | 36 × 61 | 1.4098 | **86.0px** |
| `gaored_muscle` | 37 | 116 | 35 × 53 | 1.6226 | **86.0px** |
| `gaored_guardian` | 36 | 99 | 24 × 36 | 2.3889 | **86.0px** |

All three normalise to 86px — identical to RyusoulRed, MegaRed, TimeRed, ShinkenRed and
ToQ 1gou — so a reconfigure does not make him visibly grow and shrink. `gaored_test.js`
asserts that directly, because it is the one thing a three-sheet fighter can get wrong that
no other fighter can.

`roster_test.js` rejects any atlas frame under 12×14 and reports **no sliver frames** on any
of the three; `gokaired_test.js`'s roster-wide padding and edge-sliver sweeps clear all three
as well. (Its two standing failures are `patren` at 83.9px and `boukenred`'s `blight*` /
`castside` frames — both pre-existing, in atlases this work did not touch.)

### Standalone FX

67 sprites via `extract_gaored_fx.py`, all `gao`-prefixed (`FX_NAMES` is one flat namespace
and `claw`, `ring`, `slash`, `feral` and `pack` are already GekiViolet's, RyusoulRed's and
MegaRed's art):

```
gaolion/2/big  gaoeagle/2  gaoshark/2  gaosharkfoam  gaobison/2  gaotiger/2  gaoclawarc
gaofalcon/2  gaogorilla/2  gaoemblem/2  gaoflame/2  gaospark
gaohit/2/3  gaoburst                                      the impact strip
gaogorillahead/2  gaobearfire  gaobearice/2               Muscle Bomber, Bear Charge
gaomajiro/2/3  gaorhino  gaorubble  gaogeyser/2           Majiro, the eruption
gaomuscletorso  gaosword  gaogauntlet  gaoclaws           overlays + in-hand art
gaofeather/2  gaoturtle  gaotornado  gaojoey              the Guardian set
gaowallabykick  gaobarrierring/2  gaobeam/2
gaojewel{gorilla,bear,polar,rhino,majiro}                 the HUD Gao Jewels
gaojewel{peacock,turtle,walrus,wallaby}
gaomedal{red,green,blue,gold,green2,bronze}
```

Each is hard-alpha cut at 128 and rim-repaired, the same treatment `dehalo.py` gives sheets,
so no part-transparent key pixel survives onto a bright stage.

---

## 2. BEAST SOUL — the mechanic

`R-SHIFT + direction` reconfigures him outright, on the guide's 15-frame lockout. It is the
third mechanic keyed to a direction rather than a cycle, so like the Norikae Transfer and the
Kikainoid Gear swap it takes the input (`mechAction(p, inp)`) rather than toggling. **DOWN is
the guide's failsafe back to GaoKing**, and R-SHIFT with no direction does the same, so there
are two one-input ways home.

| | Input | Sheet | Speed | Weight | Jump | Passive |
| :--- | :--- | :--- | ---: | ---: | ---: | :--- |
| 🦁 GaoKing | `R-SHIFT` / `▶` / `▼` | `gaored` | **1.10×** | 1.00× | **1.05×** | minimal normal recovery (rc 5/6/11) |
| 🦍 GaoMuscle | `◀` | `gaored_muscle` | 0.90× | **1.25×** | 0.85× | **+15% melee**, Super Armour on the heavies, `shieldMul` on the jabs |
| 🦚 GaoGuardian | `▲` | `gaored_guardian` | 1.00× | 1.15× | 1.00× | **+15% reach**, **−15% damage taken** |

The gauge fills off the shared combat economy — `applyHit` already feeds 30% of damage dealt
and 22% of damage taken through `feedInstall`, which is exactly the split the guide asks for,
so it charges without a second call site — plus `GAO_BUILD` 0.05/frame in neutral (a full bar
in ~33s of pure spacing, so combat is much the faster route). A successful parry banks the
guide's **+15**. It stops charging entirely while the Beast Awakening runs: the seven seconds
are the payout.

### Fifteen specials, five per configuration

| | X | X→ | X↑ | X↓ | Z+X |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 🦁 | GAOLION FIRE-DASH · 12 dmg, `lunge 12`, **burn 120f** | GAOEAGLE FEATHER PIERCE · 3 feathers, `salvo` on three lines, 4 dmg each | GAOSHARK SPIRAL · recovery, `rehit 4` multi-hit | GAOBISON / GAOTIGER PARRY · 20f brace | GAOKING — ANIMAL HEART · **46 dmg** piercing beam |
| 🦍 | MUSCLE BOMBER · 14 dmg gorilla head, `hitstunAdd 10` | BEAR CHARGE · 13 dmg, **burn + slow together**, `armor` | RHINO BICYCLE KICK · recovery, `shieldMul 2.4` | GAOMUSCLE IMPACT · 14 dmg dive-bomb, **`bury`** | STRONG-SHACK RHINO SHOT · **48 dmg** |
| 🦚 | PEACOCK SHIELD-SLASH · **5 feathers**, `salvo` on five lines, pierce | TOPPY TURTLE STRIKE · 11 dmg, **`bulldoze`** eats shots | WALLABY POCKET VAULT · recovery | GUARDIAN BARRIER · 20f brace, crowd dizzy | GAOGUARDIAN — DIVINE BEAM · **45 dmg** piercing |

The two parries share the engine's existing absorb window (the one Secchan Alert runs on) but
pay out differently: **GaoTiger counters from behind** — Kakeru is put on the attacker's far
side, facing their back, and lands an 11-damage counter-slash, which continues the punish from
the other side. **The Guardian Barrier dizzies everyone within 150×120px** for 40 frames rather
than countering one of them, which is what makes it the crowd answer of the two. Both bank
+15 Beast Soul.

`Z+X` at a full gauge fires the active configuration's own finisher, spends the whole gauge,
and installs **BEAST AWAKENING** for 7 seconds: +20% on everything (melee *and* projectiles,
unlike GaoMuscle's melee-only gauntlets), an aura in the live configuration's tint, and a
gauge that will not refill until it lapses.

---

## 3. Test suite outputs

| Suite | Result |
| :--- | :--- |
| `python build.py` | `atlases.js` — 23 fighters, 437 fx (67 `gao*`), 3 GaoRed atlases |
| `node smoke_test.js` | **ALL CHECKS PASSED** |
| `node roster_test.js` | **ALL CHECKS PASSED** — 529 matchups, all reached a KO |
| `node zenkaiser_test.js` | **ALL CHECKS PASSED** |
| `node toq1_test.js` | **ALL CHECKS PASSED** |
| `node gaored_test.js` (new) | **ALL CHECKS PASSED** — 110 checks |

`roster_test.js` runs `ROSTER.length²`, so adding him took the sweep from 484 to **529**. Its
hard-coded `ROSTER.length===22` and `zenkaiser_test.js`'s matching assert were updated; those
two lines are the only test edits.

**Browser verification** (in-app preview at `localhost:8123`, `drawFightScreen` + `drawHUD`,
zero console errors and no 404s beyond the probe request this session made itself):

* all three atlases decode; all 67 `gao*` FX load
* every configuration draws from its own sheet and all three measure **86px** on the stage
* the HUD panel reads `GAOGUARDIAN ●●●●● 100% Z+X` with the bronze medal as its icon
* a 2,500-frame CPU-vs-CPU match reached **all three configurations**, threw specials from
  all three (Feather Pierce, GaoShark Spiral, Bear Charge, Peacock Shield-Slash, Toppy Turtle
  Strike, Wallaby Pocket Vault), banked a **full Beast Soul** and fired **GAOKING — ANIMAL
  HEART**

### The CPU had to be taught the swap outright

Like the other two direction-keyed mechanics, GaoRed could not ride the AI's shared want-list:
that block fires `tapMech` on whatever direction the approach code already set, which would
have made every reconfigure read as GaoKing. `cpuThink` now picks the configuration for the
situation — Guardian out of reach, Muscle into a shield or a softened opponent, King otherwise
— and states the direction. The finisher needed its own branch too, because Z+X wants both
buttons on one frame and every other AI branch returns a single button.

---

## 4. Engine additions

Kept minimal and default-inert for everyone else:

* `isGao` / `gaoStance` / `gaoKit` / `gaoNeutral|Side|Up|Down|Finish` — the same reader-plus-
  merged-kit shape `zenGear`/`zenKit` uses, so every normal and every X input answers the live
  configuration without a branch at each call site
* `gaoSetStance(p, idx, quiet)` — the only writer of `stanceState`/`stanceIdx`, so the id the
  movelist reads and the index the tables use cannot drift
* `jumpMul(p)` — jump-height scaling, 1.0 for every other fighter
* `hitboxRect` grows the box **about its own centre and pushes the centre out to match**, so
  GaoGuardian's extra 15% lands in front of him rather than handing him a rear hitbox
* `zenTakenMul` now also answers GaoGuardian's −15%; it stays where it is because damage taken
  is a property of the fighter being **hit**, and moving it to `dmgMul` would have made him hit
  softer instead of take less
* `p.secchanAnim` — the brace's own pose, held on the player rather than derived from
  `secchanKind`. There are now four braces (Secchan Alert, the Magine cape, GaoTiger and the
  feather dome) and each is on a different sheet
* `gaoParryCatch()` and `tryGaoFinish()`, beside `zenSecchanCatch()` and `tryZenkaiKick()`
* `atlasIdFor()` gained a Power Animal branch alongside the Mojikara one — GaoKing has no
  `atlas` entry because the base sheet *is* his GaoKing sheet, so he falls straight through

---

## 5. The suit does not change — the moveset does

Worth stating plainly, because the sheets invite the opposite assumption: **Kakeru wears the
same red suit in all three configurations.** GaoKing, GaoMuscle and GaoGuardian are the
Power Animal formations he commands, not three costumes, and the delivered art reflects
that -- measured across `idle`, `walk`, `light1` and `block`, all three atlases share one
palette (`rgb(64,0,0)` / `rgb(96,0,0)` / `rgb(128,0,0)`).

What each sheet carries that the others do not is the **moveset**: its own jab chain, its
own heavy, its own aerials, its own five specials and its own finisher, plus the FX that
belong to them -- the gorilla head and Majiro ball on the muscle sheet, the peacock fan and
the rainbow beam on the guardian one. That is what a reconfigure changes, and it is why each
stance needs its own atlas rather than a palette swap of one.

## 6. Known limitation — the GaoGuardian art

`gaored guardian v1.jpg` is **338 × 1024** — roughly a third the linear resolution of the
other two sheets, and JPEG-compressed. Its frames come out ~24 × 36 and draw at **2.39×**
against GaoKing's 1.41× and GaoMuscle's 1.62×, so GaoGuardian is visibly chunkier on the
stage even though he is exactly the same height. He reads clearly and animates correctly; he
just does not match the other two for detail.

Nothing in the pipeline needs to change to fix this — drop a full-resolution guardian sheet
in beside the other two, point `SHEETS['guardian']['src']` at it and re-measure its rows with
`probe_gaored_rules.py`. The rowmap is written against band/figure indices, so it survives a
re-slice at a different scale as long as the band order holds.

There is one cosmetic residue at the current resolution: `guardianbarrier`'s third frame
carries a 2 × 31px remnant of a lattice rule at the edge of the dome, because that frame spans
a rule the band mask does not reach. It reads as part of the dome's own edge.

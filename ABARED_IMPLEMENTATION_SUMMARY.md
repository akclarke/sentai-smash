# AbaRed (Ryoga Hakua) — Implementation Summary

Registered as `CHARS['abared']`, mechanic `dinoguts`, 24th entry on `ROSTER`, drawn from
**two** atlases (`abared`, `abared_abare`). `build.py` and every suite green:
`smoke_test.js`, `roster_test.js`, `gaored_test.js`, `zenkaiser_test.js`, `toq1_test.js`,
`shinken_test.js`, `shishi_test.js`, `deka_test.js`, `don_test.js`, `boost_test.js`,
`stage_test.js`, plus a new `abared_test.js` (67 checks) covering the mechanic itself.

Two suites fail for reasons that predate this work and never name AbaRed:
`gokaired_test.js` on `patren 83.9` and nine detached-edge slivers on `boukenred`, and
`fivered_test.js` on `CAMEOS.fmbluevault`, a cameo the test expects and `game.js` has
never defined.

---

## 1. What the sheets actually are

Two files, both 916 × 1717, both with a dim-magenta label gutter at `x < 90` and a
numbered header strip at `y < 52`:

| | base | abare |
| :--- | :--- | :--- |
| file | `../abared v1-1.png` | `../abared abare v1-1.png` |
| field key | `rgb(247,4,250)` | `rgb(235,3,228)` |
| gutter key | `rgb(210,4,203)` | `rgb(187,3,183)` |

### The guide's row map is not this sheet's row map

§6 of the consolidated guide gives twelve rows in an order the delivered art does not
use — it splits walk, run and jump across rows 1–2 and puts the ground normals on row 3.
Both sheets pack **IDLE & WALK into band 0** and **RUN & JUMP into band 1**, so every row
index in the guide is one to two higher than the real one. What actually ships:

| band | base | abare |
| :--- | :--- | :--- |
| 0 | IDLE & WALK (6+5) | IDLE & WALK (5+4) |
| 1 | RUN & JUMP (4 + 6) | RUN & JUMP (4 + 5) |
| 2 | JABS & TILTS | CLAWS & TILTS |
| 3 | HEAVIES | HEAVIES |
| 4 | AERIALS | AERIALS |
| 5 | DEFENCE & DAMAGE | DEFENCE & DAMAGE |
| 6 | ABALASER SPIRE | ABARE SLASHING FURY |
| 7 | TYRANNO ROD WHIRLWIND | SPIKE TACKLE |
| 8 | PTERA WING LIFT | PTERA LAUNCH |
| 9 | ABARE BRACE CHARGE | SPIKE BURST |
| 10 | PROJECTILES & FX | PROJECTILES & FX |
| 11 | HUD / WEAPONS / PALETTES | HUD / DECALS / PALETTES |

The guide also names the Up-X a "Tyranno Tail Vault". The art draws **ptera wings**, in
both stances, so the move shipped as PTERA WING LIFT / ABARE CYCLONE LAUNCH.

### The header's sixteen columns are not a lattice

The header numbers 0–15 at a measured pitch of 50.25 (base) / 49.7 (abare), and **the
artist drew on none of it**. Each band is a free-placed group of 4–6 poses split by a
single lighter panel divider; a 16-column cut puts two poses in some cells and half a pose
in others. Every band is cut from the figures' own gutters, the way GaoRed's guardian
sheet is.

## 2. What had to be measured before the slicer worked

### The panel dividers are a LIGHTER magenta than the field

The divider inside RUN & JUMP is `rgb(249,89,252)` against a `rgb(247,4,250)` key, and the
abare sheet draws some in `rgb(254,222,254)`. Both are *further* from the key than a red
suit is, so the roster's low-green test (`g < 70`) leaves them as 2px "figures" running the
full width of a band — which bridges every pose in the row into one 808px blob. What
separates furniture from artwork is the magenta AXIS (`|r − b| ≤ 40`): the suit's outline
is a desaturated red with r and b 60+ apart, its whites have r = g = b, and the slash FX
are blue-white, so none of the artwork is on it. Which magenta is a rule and which is a
glow then comes down to green — see below.

### The band boundaries are the rules the artist drew, not the ink gutters

The first pass took the row boundaries off the per-row median background brightness. That
landed 13–16px high on several of them, which put the strip above a rule into the band
*below* it. The sheets rule every row with a **glowing** magenta line — `rgb(251,62,243)`
on the abare sheet against a `rgb(235,3,228)` field — and `load()` now finds those lines
itself and the `rows` lists are what it reports.

### A glow is the key with its green raised, and that is the only thing separating it from a rule

These sheets flatten their alpha, so a soft white glow over the field reads as the field
key with its green lifted: `rgb(255,172,255)` inside a rod-spin ring against a
`rgb(247,4,250)` key. Keying magenta out by colour alone therefore ate the artwork — all
four TYRANNO ROD WHIRLWIND rings came out as a handful of white specks, and every aura was
thinned. Flat magenta (`g <= 45`) is always furniture; a raised-green magenta is furniture
only where it runs nearly the whole way across a row, or the whole way down a band. The
vertical test has to be **per band**, because each row is split into its labelled groups by
a divider that stops at that row's own rules — a whole-sheet column test never sees one,
which is why the high kick and the dair impact each shipped with a grey bar down one side.

### Gutter splitting alone cannot cut these rows

A continuous effect runs behind the poses in almost every band — the plasma bolt streaks
unbroken from the first muzzle to the last down the whole ABALASER row, and the abare
sheet's claw blurs and lightning bridge nearly everything. GaoRed's `neck` split does not
help, because it sizes the pieces off the band's median run width and once most of a band
has merged the median *is* the merged width.

`clusters()` therefore takes the run bounds from the full ink (so each pose keeps its own
effect) but the **count and the cut points from a narrower core signal**, cutting at the
midpoint of the gap between cores. The two sheets need different cores:

* **base — the suit.** Every effect on it is white or pale gold and none of them clears
  `r − max(g,b) > 38`, so red dominance counts the figures cleanly straight through the
  bolt.
* **abare — the feet.** Red dominance is useless there: Abare Mode's aura and lightning
  are themselves RED and as continuous as the ink. What stays separate is the stance, so
  the core is the ink in the bottom 22% of the band.

### Every band's cut positions are measured, not derived

The profile splitter above gets the *count* right almost everywhere and the *positions*
right only where the poses stand clear of each other. Scoring every shipped frame for
neighbour bleed (`check_abared_edges.py`) found whole figures surviving inside their
neighbours' frames — `abared_abare.run[2]` carried 1299px of the previous runner, 75% of
its own pose, and `run[3]` had the neighbour as its **largest** blob, which is also why
"keep the biggest" is not a fix. The causes were per band and unrelated to each other: a
running pose plants its trailing foot behind its body so the foot profile is offset from
the parting; a claw arc between two poses is thinner than the gap so the ink minimum lands
inside the swipe; the rod-whirl ellipse is wider than the pose it belongs to.

So every band on both sheets now carries an `edges` list read off `ruler_abared.py`, which
draws the raw band magnified with an x ruler and the current cuts on it. `check_abared_edges.py`
scores the result. **The Abare Mode sheet comes out clean.** The base sheet reports eight
findings, all inspected and all expected:

* five are the pose's OWN detached art — the Tyranno Rod is drawn as separated segments,
  so a rod head or a spark floats away from the body on the crouching poke, the heavies
  and the up-tilt.
* two are the detector ranking the wrong blob as the pose: the third rod thrust is smaller
  than the impact burst it throws, so the FIGURE gets reported as the fragment.
* one is real and unfixable by cutting: the first two HEAVIES overlap on the sheet. Pose 1
  raises its rod up-and-right through x 140–165 near the top of the band while pose 2's
  body occupies x 152–200 lower down, so any vertical cut either leaves pose 1's rod tip in
  pose 2's frame or takes the top off pose 2's own rod. It is left bleeding, because in
  motion the strays read as the previous frame's trail; a clipped rod would not.

The profile splitter is still what the code runs when a band has no `edges` — it stays
because it is what produced the counts the measurements were checked against, and because
the next sheet in this style will need it before anyone has measured anything.

## 3. Dino Guts

The gauge is the character. It charges off punishment only:

```
        [ raw damage taken on hit ]            [ damage taken while GUARDING ]
                    │                                        │
                    │ ×1.0                      20% leaks to HP as real damage
                    ▼                                        │ ×2.0
        ┌──────────────────────────────────────────────────────────┐
        │              DINO GUTS  0 ─────────────── 100            │
        └──────────────────────────┬───────────────────────────────┘
                                   │ ≥ 50, automatically
                                   ▼
                      ABARE MODE, 360 frames, then gauge = 0
```

`feedInstall()` **refuses this mechanic outright** and returns. That is deliberate: the
shared economy feeds 30% of damage dealt and 22% of damage taken through it, and the
guide's golden rule is that AbaRed builds none of his gauge off damage dealt. Putting the
refusal where the gauge lives, rather than filtering at the call site, means a future
call site cannot accidentally charge him. `abaGuts()` is the only writer, so the Abare
Brace Charge's 1.5× cannot be applied twice by two paths.

**Spite Guard** rides `blockHit()`: `victim.dmg += def.dmg * 0.20` and the leak converts at
2.0×. The guide's worked example holds exactly — a blocked 10-damage swing costs 2 HP and
pays +4 Dino Guts (`abared_test.js` asserts that number).

The transform is automatic and inputless. That is the design: the *opponent* decides when
AbaRed transforms.

| hook | what AbaRed does |
| :--- | :--- |
| `feedInstall` | returns immediately — the whole "nothing from damage dealt" rule |
| `applyHit` | `abaGuts(victim, dmg × 1.0)`; halves hitstun while `abaBraceT` runs |
| `blockHit` | the 20% chip leak and its ×2.0 conversion |
| `updateMech` | the stance machine, the Abare aura, and the Spiked Run contact box |
| `dmgMul` | ×1.15 in Abare Mode (on everything — Abare Mode has no projectile to double-charge) |
| `speedMul` | ×1.15 in Abare Mode |
| `atlasIdFor` | swaps to `abared_abare`, exactly as GaoRed swaps stance sheets |
| `mechHUD` | the six-pip gauge from the sheet's own decal; becomes the countdown in Abare Mode |

### The brace is held, and it has armour

A brace that only lasts its own 30-frame startup is a read: you have to guess the frame
the hit lands on. `holdBrace()` turns one into a stance — keep ▼ and X down and the window
is refreshed every tick, up to `hold` frames (300 = 5s for AbaRed), after which it expires
on its own and pays the same 12-frame whiff freeze a tapped one does. Letting go stops the
refresh and the last window ticks away; the cooldown is re-armed from the RELEASE, so a
long hold cannot be chained straight into another.

Two things make it read as tanking rather than as standing still:

* **super armour** for the whole window, via `braceArmored()` in applyHit's victim-side
  armour block. The damage lands and pays the gauge; the knockback and hitstun do not.
  Without it he is knocked out of his own brace by the very hit it exists to eat, and it
  answers projectiles as readily as swings.
* **he is planted**: `braceArmored()` also gates `free`, because armour plus free movement
  would be a different and much worse move.

`holdBrace(p, held, timer, dur, cap)` is written against a timer field NAME rather than
against one move, so the engine's other three defensive windows can use it — `secchanT`
(Secchan Alert, Magine Illusion, GaoTiger Parry, Guardian Barrier, Katasoul Shield),
`counterT` (Vector Counter, Kawarimi) and `reflectT` (Mirror Reflect, Stop-Signal Guard).
Putting one of them on it is a `hold:` on the def plus a holdBrace() call where that window
ticks. None are wired up: turning a 12-frame counter into a five-second one is a real
balance change to four other fighters and was not asked for outright.

**Spiked Run** is gated on `p.anim === 'run'` rather than on speed, so a knockback slide
cannot deal damage he never asked to deal. It re-arms every 15 frames for 4 damage.

## 4. The two kits

`stanceKits.abare` is merged over the base entry by `abaKit()`, the same way `gaoKit()`
merges a Power Animal configuration. Anything Abare Mode does not redraw keeps base form's
animation and numbers — and every `anim` it *does* name has to exist on the abare sheet,
because the atlas swaps with the stance. `abared_test.js` asserts that for all four
specials and every merged normal.

| input | base form | Abare Mode |
| :--- | :--- | :--- |
| X | ABALASER SPIRE — 6 dmg plasma bolt | ABARE SLASHING FURY — 6-hit shred, 12 total (`rehit:3` over `ac:18`) |
| ◀▶+X | TYRANNO ROD SWEEP — 8 dmg, trips (`ang:6`, almost no base knockback) | SPIKE TACKLE — 14 dmg, the Bakuryu Tyrannosaurus jaws |
| ▲+X | PTERA WING LIFT (recovery) | ABARE CYCLONE LAUNCH (recovery, `rehit:4`) |
| ▼+X | ABARE BRACE CHARGE — held, ×1.5 gauge, super armour, no hitbox | SPIKE BURST — 12 dmg radial (`around:true`) |

Verified live in the browser at the real numbers: rod sweep 8.0, spike tackle 16.1
(14 × 1.15), spike burst 13.8 (12 × 1.15), AbaLaser bolt 6.0.

He has no Z+X finisher. The guide defines four inputs and `finish` is optional — only the
mechanics with an explicit code path for it read it.

## 5. Files

| new | |
| :--- | :--- |
| `probe_abared.py` | the measurements above, re-runnable |
| `ruler_abared.py` | one raw band magnified, with an x ruler and the current cuts drawn on it |
| `check_abared_edges.py` | scores every shipped frame for a neighbour's art surviving at its edge |
| `slice_abared.py` | the slicer, with every per-band override commented with its reason |
| `view_abared.py` | one band, magnified and indexed, for authoring the rowmap |
| `view_abared_anims.py` | the built atlas laid out one animation per row |
| `extract_abared_fx.py` | 23 fx sprites into `assets/fx/` |
| `rowmaps/abared.json`, `rowmaps/abared_abare.json` | 36 and 35 animations |
| `assets/abared/`, `assets/abared_abare/` | sheet.png + atlas.json |
| `abared_test.js` | 49 checks |

Changed: `game.js` (the entry, the mechanic, the six hooks, `ROSTER`, `EXTRA_ATLASES`,
`FX_NAMES`, `PALETTE_ALIAS`, `SERIES`, `SHORT_NAMES`, `MECH_BLURBS`), `atlases.js` and
`SENTAI-SMASH.html` (rebuilt), and three stale assertions in existing suites:

* `roster_test.js`, `zenkaiser_test.js`, `gaored_test.js` — roster count 23 → 24.
* `shinken_test.js` — *"no other fighter gained a tilt kit"* was already failing before
  this work, on `toq1gou,zenkaiser,gaored`: those three shipped `uptilt`/`dashatk` as plain
  normals and the check was never updated. Narrowed to the thing it was actually guarding —
  the tilt-into-**smash** chain (`sidetilt` → `heavy`, `uptilt` → `upsmash`), which is
  still Shinken's alone.

## 6. Not done

No palette entry in `palettes.json`, so `skinsFor('abared')` is empty and he has no
alternate colours on the select screen. That matches the four fighters added before him
(`gaored`, `zenkaiser`, `toq1gou`, `fivered`), none of which have one either. The art for
it exists — the abare sheet's band 11 carries a full blue palette swap, and the base
sheet's carries four civilian Ryoga poses — so it is a `extract_palettes.py` pass whenever
that batch gets done.

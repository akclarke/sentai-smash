# Sentai Smash — Notebook Update, 9 Aug 2026

Two fighters. **FiveRed is built** (roster 19), and **GokaiRed — added between
sessions — was repaired** (roster 20). The repair is the more useful entry: a
single stray pixel per frame was making him render small, jitter, and fire
garbage projectiles, and every existing test passed straight through it.

The 4 Aug entry closed with a warning not to start FiveRed by writing a rowmap.
That warning was right, was ignored, and cost exactly what it said it would —
see §2.3.

---

## 1. FiveRed — Subject Modes

`mech: 'subject'`, `subjectkit: true`. R-SHIFT cycles five subjects; each rewrites
**two** buttons (side and down special) and re-tints the Five Blaster. That is the
distinction from Soul Swap, which rewrites one.

| Subject | Side | Down |
| :-- | :-- | :-- |
| SCIENCE | V-Sword Spark Lunge | Vector Counter |
| P.E. | Judo Assist | Iron Wall |
| LANGUAGE | Power Cutter | *(Vector Counter)* |
| MATH | Cutie Circle | Mirror Reflect |
| MUSIC | Melody Tact | *(Vector Counter)* |

Language and Music fall back to the counter. The two parries they should carry
(`parry`, `mutes`, `pushBoth`) are still unwritten and are the only genuinely new
engine work left in the character.

### The Lesson Plan

`m.taught` is a 5-bit mask. Landing a subject special sets that subject's bit for
the stock. The neutral heavy — **FIVEMAN & EARTH CANNON** — scales off
`popcount(m.taught)` through `LESSON_TIERS`, six tiers from 9 dmg / 14f startup to
22 dmg / 19f, with beam reach 1.0× → 2.2×. Firing at 5/5 spends the plan.

The floor is deliberately the worst heavy on the roster: joint-lowest damage with
BoonRed and LupinRed, and strictly the slowest to start (14f) and longest to
recover (22f). That spread is the character; do not flatten it.

`stealMechanic()` needed `m.taught` and `m.swapT` adding. Its comment claims a new
fighter "is robbed correctly without touching this" — **that claim is false and
was false before this session**. It zeroes a hard-coded field list. Any new banked
state must be added by hand.

### Teacher's Eye

Landing within 30f of a swap is worth ×1.12. One line in `dmgMul()`.

---

## 2. Three things that cost time on FiveRed

### 2.1 The brief's sheet measurements were right; its row count was not

`fivered v1-3.png` is 851×1847. Measured: background **(243, 3, 248)**, and
**exactly 3 pixels** of pure `#FF00FF` in 1.57M — an exact-match keyer wipes the
whole sheet, as the brief predicted. Gutter is columns 0–82, header rows 0–24.

The sheet has **27 rows (0–26), not 26.** The brief's row *table* was correct and
its header count was off by one.

Content-gap segmentation merges rows 5/6 and 21/22/23 — the cannon beam and the
Iron Wall aura bleed across boundaries. Row boundaries are instead read off the
**white label text in the gutter**, clustered into labels and cut between centres.
That recovers all 27. Note the clustering gap is sheet-specific: 10 works here, 14
gives 16 rows.

### 2.2 v1-3 vs v1-1 — the notebook already said v1-1

The 4 Aug entry records `fivered v1-1.png` as the pick, **239 usable poses against
v1-3's 193**. The brief called v1-3 "definitive" and FiveRed was built on v1-3. My
own count of v1-3 is 188 figures, which corroborates the notebook's 193.

So he is built on the weaker of the two sheets. It is enough — 33 anims, 111
frames, atlas scale 1.4576 — but if his poses ever look thin, v1-1 is the sheet to
go back to, and the rowmap is figure-indexed so it would need re-deriving.

### 2.3 A rowmap written before reading the contact sheet was wrong in five places

Written from measurement rather than from rendered output, then checked against
`--dump`. Five assignments were wrong:

- `mirrorreflect` pointed at a **green P.E. runner icon** (row 22 has only two
  FiveRed poses; 1 is an icosahedron, 2 the runner, 3/4 the mirror + beam)
- `shuttler` frame 3 was an **X-slash effect**, not a pose
- `frshot` was a figure-plus-orb rather than the bolt
- `dashatk` pointed at row 4's tilts instead of row 3's actual dash frames
- a duplicate `crouchatk` anim duplicating three `tectorslam` frames

None of these is detectable by any pixel-level check. **The 4 Aug rule stands and
should be treated as mandatory: slice, dump the contact sheet, read it, then write
the rowmap.**

---

## 3. GokaiRed — one stray pixel, four symptoms

Reported: renders smaller than the rest of the roster, jitters in size, animations
show stray lines and slices of other frames, projectiles are giant static blocks.

The first three are **one bug**. The sheet divides rows with grey separator rules.
`slice_gokaired.py` correctly cuts each band *outside* them — its own docstring
§4 explains why — but a **1px remnant survives on the first scanline of most
bands**: measured `rgb(~30, ~25, ~30)`, 8–14px wide. `row_figures()` took
`ys.min()` on an unfiltered mask, so that line pinned every bounding box to y=0.

Two consequences, and the second is the one that will bite again:

- **Scale.** `pack_atlas` derives the atlas scale from **frame** height. A frame
  padded to *character + gap + 1* made him draw at 59–79px where the roster draws
  at 86 — and by a different amount per frame, which is the jitter. Idle frames
  were all exactly 74 tall; after the fix they are 68/71/70/70/69/67, and he
  draws at 86.
- **Bridging.** The remnant runs the full width of a cell, so it welds every
  separate object into one connected blob. `objects()` could not split the hook,
  the gatling spray or the mortar strip *because of this*, not because the art
  overlapped.

Fix is `drop_rule_slivers()`: drop components ≤2 scanlines tall that touch a band
edge, before the bbox is taken, and ramp the alpha off the cleaned mask.

**Generalise this.** Any sheet with drawn row rules can do the same thing, and the
failure is silent — it degrades scale rather than throwing.

---

## 4. Storyboard cells are not sprites

Several fx cells on this sheet are **sequences drawn left to right**, and were
being handed to the engine whole as projectile art:

| Cell | What it actually is | Fired as |
| :-- | :-- | :-- |
| `grhook` 400×55 | GokaiRed + 350px of chain + the tip | a 360×50 projectile |
| `grmortar` 186×45 | flash → shell → explosion → shell | a 205×50 projectile |
| `grdart` 73×37 | a green tracer fused to the yellow blade | the yellow key's shot |
| `grgalleon` 508×59 | one continuous ship | an overlay |

The rowmap had already flagged the first one — *"must be drawn as a tiling asset,
not scaled. Do not add r12f1 to an anim"* — and the character definition used it
as a projectile sprite anyway. **A warning in the rowmap does not enforce
anything.** The new roster-wide test in §7 does.

Connected components cannot separate these (the mortar's arc joins every stage,
the tracers overlap), so `fxcuts` was added: a fractional x/y window out of an
extracted cell, auto-trimmed to content. Anim frames accept the same window form —
needed because row 5's release frame draws the fighter *and* the round he fires in
one cell, so the pose had to be cut back to the fighter (109px → 47px) before the
round could be fired for real without appearing twice.

---

## 5. Engine additions this pass

New and written:

- `reflect` — Mirror Reflect. Flips projectile ownership in the projectile loop,
  capped at 3 rebounds so two mirrors cannot rally forever. A melee hit takes the
  mirror off him; it only stops shots.
- `dmgTakenMul` — Iron Wall's share of the damage, applied where `advReduced`
  already was. The existing `armor` flag handles the knockback.
- counter `mult` + `triggerRiposte()` — a counter that answers in place rather
  than substituting. HurricaneRed's Kawarimi shares the `counterT` window, so
  `counterDef.mult` is the discriminator.
- `subjectBit` / `teachSubject()` — see §6.
- `fxcol` — per-shot projectile tint (FiveRed's Blaster takes the subject colour).
- `salvo` — a list of per-shot overrides (`pv`, `vy0`) on one trigger. `volley`
  already existed but fires everything down the same line: right for a gatling,
  wrong for a spread.
- `bounces` — rebound counter handled in the landing branch. Anything that
  connects is already dead by then, so a bounce only ever rewards a miss.

Deliberately **not** added, substituted with existing primitives instead:
`grab` (short-reach launcher at a throw angle), `orbit` (slow piercing ring),
`splat`, `homing` (the existing `role:'wolfhome'`), `boomerang`.

### Two constraints worth writing down

- **Multi-frame projectiles need same-size frames.** `drawProjectile` stretches
  every frame to `pr.w`/`pr.h`, fixed at spawn from the *first* sprite. This
  killed the idea of animating the Fire Galleon Buster across three
  progressive-reveal cuts — a 173px bow squashed into a 508px box distorts. The
  Galleon fires as one sprite. `grfire`/`grfire2` (56×17, 60×17) are fine.
- **A `heavy` carrying `proj` is already legal** — `tickSpecial`'s guard has an
  explicit `!(A.kind === 'heavy' && A.def.proj)` clause. Gokai Slash & Blast uses
  it to keep the saber hitbox *and* fire the round.

---

## 6. The Lesson Plan bug — green tests, unreachable mechanic

Worth its own section as a pattern, not a FiveRed detail.

All suites passed. Instrumenting instead of trusting them showed the plan stalling
at **2/5** and the full Fiveman cannon firing **0 times in 36,000 frames**.

First hypothesis — KOs wiping the mask — was wrong: making him immortal did not
help. The actual cause is structural. Three of the five down specials **return
before creating any hit** (the counters open a window; the mirror flips someone
else's projectile) and Iron Wall **has no hitbox at all**. Only a landed hit
carried `subjectBit`, so no down special could ever teach its subject, and 5/5 was
effectively unreachable — against a spec that says "Side **or** Down".

Fix is one `teachSubject()` helper that all four *shapes of success* route
through: a landed hit, a riposte, a caught reflect, and a brace that ate a hit.
Iron Wall teaches by absorbing, because absorbing is the entire move.

**The general lesson:** when a mechanic's payoff never appears in play, check
whether every path that should feed it can actually reach the feeder. Damage-based
marking silently excludes moves that succeed without dealing damage.

---

## 7. What the tests were not catching

Three blind spots, all now closed.

- **`roster_test`'s "every matchup reached a KO" is satisfied by the fighter
  dying.** It says nothing about whether the new fighter can deal damage. FiveRed
  could have been unable to land anything and the suite would still be green. Both
  new per-character suites now assert damage dealt.
- **`fxSprites` is useless for size assertions under node.** The harness stubs
  `Image` as a flat 64×64, so every sprite reports 64×64. Size checks must read
  the PNG header off disk — `gokaired_test.js` has a minimal reader for this.
- **The test harness shares a global scope with `game.js`.** A helper called
  `sheetFor` silently replaced `game.js`'s own `sheetFor()` and crashed every
  match inside `drawAtlasFrame`. Test-only globals now carry a `__t` prefix.

New roster-wide guards in `gokaired_test.js`, deliberately not GokaiRed-specific
because all three are pipeline properties any future fighter can inherit:

1. no fighter shrunk below the 86px norm by frame padding
2. no atlas frame carrying a detached top-edge sliver
3. no projectile sprite drawing as a giant block (200px, 280px for finishers)
4. moves whose art shows something leaving must actually fire it

Two deliberate exemptions, both verified as intentional rather than defects:
GozyuWolf draws at 94.5px (heavyweight, so the check guards the floor only), and
LupinRed's Itadaki arrow is 226px (a 3-frame animated beam at `sc:1.9`).

---

## 8. Alternate colours for GokaiRed and DekaRed

Both now carry **BLUE / GREEN / YELLOW**, measured off row 24 of `gokaired v1.png`
— Joe at figure 0, Don at 1, Luka at 3. The near-black pair at 4–5 carries 8
saturated pixels between them and is not a usable hue. **There is no Ahim/pink
palette on that sheet**, which is why it is three skins and not four.

DekaRed has no palette art at all, so the measured *target* colours are reused and
re-based onto his own suit: `satMul` and `litAdd` are recomputed against DekaRed's
base (hue 4°, sat 0.82) rather than GokaiRed's (hue 2°, sat 0.80), so each skin
lands on the same absolute colour instead of the same relative shift.

Skins are named for the team member, not by hue. `name_for()` buckets Luka's 50°
suit as GOLD — true of the pixels, wrong for a Gokaiger, and the same three labels
map onto real Dekarangers (Hoji / Sen / Jasmine).

### Do not run `extract_palettes.py`

It **replaces** `palettes.json` with only the characters in its `PANELS` dict.
`PANELS` has 8 entries; the file has 20. Running it today silently drops the other
12. It also has no `__main__` guard, so *importing* it to reuse the colour maths
runs that destructive write as a side effect. The new `add_palettes.py` reads,
merges two keys, and writes back — and duplicates the handful of pure colour
functions on purpose. There are now three copies of that transform in the project
(`extract_palettes.py`, `add_palettes.py`, `applySkin()` in `game.js`) and they
have to stay in step.

### A negative `hueShift` produced a malformed colour

`applySkin()` applied the shift as `(h + t.hueShift) % 360`. **JS `%` keeps the
sign of the dividend**, so a negative shift on a low hue yields a negative hue and
the palette formats as garbage — GokaiRed's BLUE shipped for one build as
`#c321-9`. His `pal.main` is `#d02020`, where `g === b`, so his hue is exactly 0
and he hit it the instant a negative shift existed. All 65 pre-existing alts happen
to carry a shift in [0, 360), which is why this had never fired.

Two things worth carrying forward:

- **numpy's `%` is always non-negative.** The Python preview rendered these skins
  perfectly while the game drew them wrong. A Python-side palette preview cannot
  validate the JS transform.
- **Canvas ignores an invalid `fillStyle` and keeps the previous colour**, so
  nothing throws. It just draws the wrong colour. This class of bug has to be
  asserted for, not caught.

Fixed on both sides: `add_palettes.py` emits shifts in [0, 360) to match the
existing 65, and `applySkin()` now normalises with the same
`((x % 360) + 360) % 360` idiom the line above it already used. `gokaired_test.js`
asserts roster-wide that every skin yields a valid six-digit hex on every palette
key, and that no alt carries a negative shift.

---

## 9. Toolchain

**Python is installed again (3.14.6) but is not on PATH.** Plain `python` hits the
Windows Store alias stub and fails with "Python was not found". Call it by full
path:

```
& "$env:LOCALAPPDATA\Python\pythoncore-3.14-64\python.exe" build.py
```

`pip install numpy pillow scipy` was needed from scratch. `slice_grid.py` imports
scipy at module load, so scipy is required even by slicers that never label
anything.

Run slicers from `sentai-smash-current/`, not the repo root — they resolve sheets
relative to the script (`"../gokaired v1.png"`).

Note for PowerShell: do **not** pipe native executables through `2>&1`. It wraps
stderr lines as `NativeCommandError` and reports exit 255 on a run that succeeded.

---

## 10. Verification

- `roster_test.js`, `smoke_test.js`, `fivered_test.js`, `gokaired_test.js` — all
  pass. `roster_test` now runs 400 matchups and takes several minutes; run it
  detached.
- Build: **20 fighters, 285 fx**, `atlases.js` 16.4 MB.
- FiveRed atlas: 33 anims, 111 frames, scale 1.4576.
- GokaiRed atlas: 38 anims, 127 frames, scale 1.2113.
- Measured in the live preview: mortar salvo lands 27 / 9 / 9 damage at 100 /
  200 / 330px; Gokai Slash & Blast 17 point blank, 9 at range; gatling 11 rounds
  with up to 7 on screen; Fire Galleon Buster 40 on contact and a KO.

---

## 11. Open

- **FiveRed's two parries** — Language and Music still fall back to the Vector
  Counter. `parry`, `mutes`, `pushBoth` unwritten.
- **5/5 is rare in CPU play** even after making the CPU rotate deliberately
  (prefer an untaught subject, linger until the lesson lands). A human who
  rotates on purpose reaches it easily. This is a playtest question, not a bug —
  do not tune it blind.
- **Mortar does 27 at point blank** off a 55f cooldown. It needs the target
  standing where all three shells fall, but it is the number to watch.
- **The Fire Galleon Buster is one sprite, not three frames.** If an animated
  galleon is wanted, the art has to be redrawn as three same-width frames — see
  the constraint in §5.
- **`grgalleon0/1/2`, `grblade`, `grhook`, `grmortar` are now unused** but still
  on disk in `assets/fx/`. Harmless (`build.py` only embeds `FX_NAMES`) but
  misleading to the next reader.
- **The side-special cooldown gauge is wrong for all eight `dirkit` fighters.**
  `gaugeDefs()` reads `spCoolS` for a fighter with `c.side` and no `c.sspecial`,
  but `dirSpecialCore` fires through `spCool3`. The bar reads permanently ready.
  RyusoulRed genuinely uses `spCoolS`, which is why it has gone unnoticed.
  FiveRed's `subjectkit` has the same shape. Not fixed — out of scope, flagged.
- **`fivered` is on `v1-3`; the notebook's own pick was `v1-1`.** See §2.2.
- **NotebookLM could not be updated automatically this session** — the browser tab
  is blocked by organisation policy and the MCP integration's Google session has
  expired (`authenticated: false`). This file is the update; it needs ingesting by
  hand or after re-auth.

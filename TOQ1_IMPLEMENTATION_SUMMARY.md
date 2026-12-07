# ToQ #1 (Right Suzuki) — Implementation Summary

Registered as `CHARS['toq1gou']`, mechanic `imagination`, 21st entry on `ROSTER`.
Build and all three suites green: `build.py`, `smoke_test.js`, `roster_test.js`, plus a new
`toq1_test.js` (60 checks) covering the mechanic itself.

---

## 1. Grid-slice parameters and frame mappings

### The wiring guide's slicer does not fit the art

`toq1_wiring_guide.md` §4 specifies a 1024×3360 canvas, 16×21 uniform cells of 64×160, on a
pure `#FF00FF` key. **None of that matches `toq1 v1.png`.** Measured values:

| Guide says | Sheet actually is |
| :--- | :--- |
| 1024 × 3360 | **853 × 1844** |
| 160px uniform rows | **74–134px, uneven** (ROW 3 is 92, ROW 20 is 134) |
| `#FF00FF` chroma | **`rgb(240,12,228)`**, lossily compressed, thousands of near-magenta shades |
| 16 columns of 64px | 16 header columns of **40.56px**, starting at x=80 — but the poses **drift right ~0.1 cell per column**, so from column 6 on, a grid cut halves a figure |

A 16×21 uniform division of this file cuts every row in the wrong place. The published
`slice_toq1.py` snippet would not have produced usable frames, so the slicer was written
against what the sheet is.

### What the sheet really has

* A **label gutter** at `x < 80` and a numbered **header strip** at `y < 31`.
* Rows separated by a light **rule**, not a gutter — so the generic band detector reads the
  whole sheet as one band, and a pose whose feet touch the rule below it fuses with that rule
  and then bridges to the next pose along (cells come out holding two figures and a white bar).
* Some **column boundaries are ruled** too, on some rows only.
* **Artwork overflows the labelled grid**: the header only numbers out to x=729, but eight rows
  are drawn past it, the Hyper express reaching x=848. Cutting at the header loses the green and
  pink Resshas entirely.

### Final parameters (`slice_toq1.py`)

```
source        toq1 v1.png  853 × 1844
key           rgb(240, 12, 228)      (read off the border, not assumed)
gutter        x   0 ..  79           painted back to key before slicing
header        y   0 ..  30                     "
right edge    x 849                  the OUTER BORDER, not the header's last column
row edges     31,105,181,258,350,427,508,590,668,745,822,902,984,
              1061,1160,1242,1318,1397,1504,1597,1708,1842      (21 rows)
indexing      [row, figure] — the Nth content cluster in a row, NOT a grid column
gap           5px default; 3–4 on dense rows (GAP_ROW) -- and only ever closed when one
              side is a fragment under PROP_W (18px), never between two full poses
rules         thin (<=3px), >=45% of band height, colour std <10 down its length
valley        >=4 empty columns
neck          only on a run >1.55x the row median, and only through <25% of mean ink
wide rows     12, 17, 19, 20 never neck-cut (continuous scenery)
despill       RIM ONLY, 2px
```

Row edges were measured by `probe_toq1.py`: a rule must cross **both** the label margin and the
artwork span at >90% coverage. Requiring both is what separates a real rule from white FX — and
the brightness cut has to be loose (>110, sat <110), because compression puts the ROW 5 / ROW 6
rule at ~115 and a tighter cut merges defence and the Norikae flash into one 163px band.

### How a frame boundary is decided

Every cut has to be one the artist made. In priority order:

1. **A ruled line.** ROW 15's transformation is drawn as one continuous 213px band of gold
   train with two rules through it. A rule is identified by being thin (≤3px), spanning most
   of the band, **and being one flat colour down its whole length** — measured on this sheet
   the real rules vary by std 2 in the channel the artwork doesn't push around, while bright
   FX (the rainbow rail bed, the Hyper burst) vary by 17–47. Coverage alone cannot separate
   them: the two overlap at 0.45–0.9, and every threshold either loses the real rules or
   punches holes through the FX.
2. **A real gap** — ≥4 empty columns, i.e. one the prop-merge below closed up.
3. **A neck**, last resort: a run far wider than the row's typical frame may be cut at its
   thinnest interior column, but only if that column carries under 25% of the run's mean ink.
   Rows 12, 17, 19 and 20 are exempt entirely — they are continuous scenery with no internal
   boundary to find, so any cut there lands mid-artwork.

**The bug that caused the visible clipping** was upstream of all of that. Runs are merged to
rejoin a figure with a detached prop (a blade tip, a thrown star), and the merge was
unconditional below a 5px gap — but his poses sit as little as **2px apart**, so four of the
run-cycle frames fused into one 135px blob, and the splitter then tried to undo the damage by
guessing. Merging is now restricted to cases where one side is a **fragment under 18px wide**,
which is the only case a prop actually presents. With that fixed, rows 0–11 fall out as clean
single poses with no splitting needed at all.

### Two further slicer defects found and fixed

1. **Pink on magenta.** `despill()` in `slice_grid.py` pulled R and B down to G+12 wherever both
   exceeded G. That is correct for an anti-aliased rim, but **every interior pixel of a pink suit
   satisfies it** — ToQ 5gou's whole TekkyouClaw stance came out near-black. Despill is now
   limited to pixels within N of the alpha edge (`--despill-edge`, default 0 = old behaviour).
2. **Touching poses.** Where a raised sword crosses into the next column the two silhouettes
   label as one component, and the cell renders the fighter doubled. Fixed by cutting at the
   column edge and keeping only the largest blob (`--solo`), plus splitting over-wide runs at
   their emptiest interior column.

`slice_grid.py` also gained `--row-bounds` (which `row_bounds_from_labels.py` had always
advertised but was never wired up) and `--col-bounds`. All four flags are **inert by default**;
re-running it with no flags reproduces its previous output exactly, so no shipped atlas moved.

### Frame map — `rowmaps/toq1gou.json`

39 animations, 99 frames, `scale 1.5357` → **86px drawn idle height**, identical to RyusoulRed,
MegaRed, TimeRed and ShinkenRed, and inside the roster's 66–91.8px range.

| Anim | Cells | Anim | Cells |
| :--- | :--- | :--- | :--- |
| `idle` | R0 f0–5 | `block` / `stance` | R5 f0–1 / f1 |
| `walk` | R0 f7–10 | `hurt` / `hurtheavy` | R5 f2–4 / f5–7 |
| `run` | R1 f0–5 | `downed` / `getup` | R5 f8–10 / f11 |
| `jumpstart`/`jump`/`jumpapex`/`jumpfall`/`landing` | R1 f6 / f9 / f10 / f11 / f6 | `norikae` | R6 f0–1 |
| `light1`/`light2`/`light3` | R2 f0–1 / f2–3 / f4–5 | `castred` | R11 f0–3 |
| `attack` / `crouchatk` | R2 f6–7 / f8–9 | `castblue` | R7 f0–3 |
| `heavy` | R3 f0,1,3,4,5 | `castyellow` | R8 f0–2 |
| `upsmash` | R3 f6–8 | `castgreen` | R9 f0–2 |
| `nair`/`fair`/`bair`/`uair`/`dair` | R4 f0–1 / f2–3 / f4–5 / f6 / f7 | `castpink` | R10 f0–2 |
| `railslide` | R12 f1–2 | `hypercast` | R15 f0–5 |
| `resshavault` | R13 f0,1,2,4 | `hypercombat` | R16 f0,1,2,4 |
| `crossgate` | R14 f9 | `lasttrain` / `victory` | R17 f0 / R15 f5–6 |

Deliberately unreferenced as FX tails and loose stars rather than poses: R3 f9, R7 f4/f11,
R14 f10. `roster_test.js` rejects any atlas frame under 12×14 and reports **no sliver frames
anywhere**; every one of the 99 frames was also eyeballed with `view_toq1.py`, which boxes each
frame so a cut through artwork shows as a hard edge against the border.

### Row 20 extracted as standalone HUD sprites

20 FX sprites via `extract_toq1_fx.py`, all `toq`-prefixed (`FX_NAMES` is one flat namespace and
`hyper` was already GekiViolet's Wolf Pack art):

```
toqshotred/blue/yellow/green/pink   the five Bazooka rounds      (R18 f0–4)
toqgate  toqgatehit                 crossing gate + bell impact  (R14 f0, R18 f8)
toqrail  toqsteam                   rail bed + steam             (R18 f10, f11)
toqressha                           vault engine platform        (R19 f0)
toqhyper toqblast toqspark toqdial  express + finisher FX        (R19 f1,3,4,6)
toqchanger                          ToQChanger HUD plate         (R20 f0)
toqkeyred/blue/yellow/green/pink    the five Ressha keys         (R20 f4–8)
```

Each is hard-alpha cut at 128 and rim-repaired, the same treatment `dehalo.py` gives sheets, so
no part-transparent magenta pixel survives onto a bright stage.

---

## 2. Evaluated colour-shot statuses

Norikae Transfer is `R-SHIFT + direction` (`mechAction(p, inp)` — extended to take the input,
because it is the one mechanic that *picks* rather than *cycles*). 15-frame cooldown. R-SHIFT
with no direction always reverts to red, so there is a one-input way back to base.

| Colour | Input | Weapon | Bazooka round | Passive |
| :--- | :--- | :--- | :--- | :--- |
| 🔴 Red | R-SHIFT | RailSlasher | 8 dmg, **burns 180f @ 2 dmg/sec** | — |
| 🔵 Blue | ▲ | HomeTrigger | 3.5 dmg ×3 **burst** (`volley [0,4,8]`), pierces, pv 16 | — |
| 🟡 Yellow | ◀ | ShingouHammer | 7 dmg, **45f dizzy** | **1.4× block-stun** |
| 🟢 Green | ▶ | TunnelAx | 10 dmg, **base 15 = 2.5× red's knockback** | **1.15× melee damage** |
| 🌸 Pink | ▼ | TekkyouClaw | 7 dmg, **+12f hitstun** | **1.15× walk speed** |

Burn is credited to whoever lit it (`burnBy`), so a burn that finishes someone books as their KO
rather than a self-destruct — verified by `roster_test.js`'s KOs+SDs=falls balance.

**Knockback vs damage.** The guide folds the Imagination scaling into `dmgMul`, but the engine's
`dmgMul` scales damage *and* knockback together, and the mechanic is meant to make hits **send**
further without hurting more. So a separate `kbMul(p)` was added, applied to `kb` in `applyHit`:
`1 + 0.25 × (gauge/100)` — exactly +25% at a full gauge, 1.0 for every other fighter.

---

## 3. Test suite outputs

| Suite | Result |
| :--- | :--- |
| `python build.py` | `atlases.js` — ToQ 1gou embedded, 20 `toq*` fx |
| `node smoke_test.js` | **ALL CHECKS PASSED** |
| `node roster_test.js` | **ALL CHECKS PASSED** |
| `node toq1_test.js` (new) | **ALL CHECKS PASSED** — 60 checks |

`roster_test.js` runs `ROSTER.length²`, so adding him took the sweep past the old 400. Its
hard-coded `ROSTER.length===20` was updated; that assertion is the only test edit.

* every matchup ran clean · every matchup reached a KO
* all atlases loaded · no sliver frames anywhere · no degenerate frames
* select renders every tile · **grid bottom 448 ≤ 720** · everything fits in 720 (700)
* 4P free-for-all, 2v2, 2v2+FF, 3v1 all reach a winner with KOs+SDs balancing falls

**Browser verification** (in-app preview, `drawFightScreen` + `drawHUD`, zero console errors):

* every fighter and all 20 `toq*` FX sprites load; 39 anims / 99 frames, none under 12×14
* drawn idle height **86.0px** — dead centre of the roster's 66–91.8 range
* the atlas frame the browser draws is byte-identical to `assets/toq1gou/sheet.png`
  (974 opaque px, matching colour histogram) — the pipeline is faithful end to end
* the Imagination gauge paints **142×7 fully lit across all 13 hue buckets** — a real rainbow

### The Rail Slide was a walk with a hitbox

The move set `vx` once and left it. Lines 5441/5443 of `updatePlayer` clamp `vx` to
`p.c.speed * 1.6` and then snap it to `p.c.speed` **every frame**, so the 16 it launched with
collapsed to 5.1 — walking pace — on the very next tick, and the charge travelled 27px. The
tether zip already had an exemption (`zipping()`); the ride now has the matching one
(`sliding()`), and the drive is re-applied each frame across **startup and active** rather
than once at launch. Gating it on active frames alone left the 8-frame startup falling to
gravity at walking speed.

With that fixed it is what the move is supposed to be:

| | before | after |
| :--- | :--- | :--- |
| ground distance | 27px | **489px** |
| sustained speed | 5.1 (= walk) | **15.0** |
| airborne | fell out of it (vy 5.2) | **flat line, 130px** |
| enemies caught | 1 | **all on the line** (`rehit`, 8 then 16 dmg in a 4P test) |
| interrupted by a jab | yes | **no** (`armor`) |

`armor` is the engine's existing super-armour flag (the Iron Wall's): the damage still lands,
the knockback and hitstun do not, and the swing is not interrupted. The residual 15% nudge it
leaves is shared behaviour for every armoured move, and the ride reasserts its own speed on
the next frame. Airborne it is a real air-dash, spent until he lands (`usedSideB`).

### The CPU never used his mechanic at all

Two independent gaps, both of which made the kit look inert in a watch match:

1. **No `imagination` case in the AI's want-list**, so `I.tapMech` was never set — a CPU
   ToQ 1gou fought the entire match in base red. It could not simply join that shared list
   either: the Norikae Transfer is keyed to a **direction**, and that block fires `tapMech`
   on whatever direction the approach code already set, which would have made every transfer
   read as green. It now picks the colour for the situation (blue out of reach, yellow into a
   shield, pink up close, green at mid) and states the direction outright.
2. **The finisher needs Z+X on the same frame**, and every other AI branch returns a single
   button, so Z+X was unreachable. It now has its own branch, fired facing the foe and roughly
   on his level since the express travels horizontally.

Measured over one 12,000-frame CPU match after the fix: Rail Slide ×11, Red Ressha Vault ×6,
**Hyper Last Train Crash ×2**, Renketsu Bazooka firing its colour-matched round, and the
Norikae Transfer moving him through red → green → pink.

### The Hyper express stayed welded to his hands

Reported as "the train projectile is still there after the finisher". The projectile was
innocent: it flies out (x 360 → 1260) and is culled by frame 100, exactly as intended. What
lingered was the **wind-up summon** — the 213px `toqhyper` sprite that forms in his hands
during startup — still drawn at frame 199, long after `p.atk` had gone.

`startAttack` builds that summon for four attack kinds:

```js
if (kind === 'special' || kind === 'special2' || kind === 'sspecial' || kind === 'strike')
```

but `onSpecialActive`, which releases it, only ever knew three:

```js
const fam = A.kind === 'special' || A.kind === 'special2' || A.kind === 'sspecial';
if (!fam || A.def.melee) return;      // returns before `p.summon = null`
```

So **any non-melee `strike` never let go of its art** — a pre-existing engine mismatch, not
specific to ToQ 1gou. **Patren 1gou had it too**: his `patbadge` stuck to him identically.
LupinRed was spared only because his Itadaki Strike is `melee:true` and never builds a summon
at all. The release path now covers `strike`; the melee branch is deliberately left gated on
`fam`, since routing Lupin through it would hand his Strike muzzle FX it has never had. The
end-of-recovery teardown also clears `summon` now as a general net — only two sites in the
engine create one, both tied to an attack, so none may outlive its move.

`toq1_test.js` carries a roster-wide regression check for this (every fighter with a strike,
plus the finisher): the art must appear during the wind-up **and** be gone afterwards.

While confirming Patren, his Ichigeki Strike measured 0 damage at close range — that turned
out to be the foe being launched off the stage and respawning, which resets `dmg`. Checked
against stocks instead, it lands 33 and KOs. Nothing wrong with it.

### One regression caught and fixed

Routing X-Neutral through `activeSpecialDef()` broke **every other dirkit fighter**: that
function answers `p.c.special`, which for the rest of the cast is the bare `{name, cool}` stub the
cooldown gauge reads and carries no frames or hitbox at all. Their neutral special became a
hitboxless no-op and 85 of 441 matchups stopped reaching a KO. `dirSpecialCore` now picks
`toqNeutral(p)` only for ToQ #1 and `p.c.neutral` for everyone else.

---

## 4. Balanced frame multipliers

| Constant | Value | Reasoning |
| :--- | :--- | :--- |
| `TOQ_SWAP_COOL` | 15f | per the guide; matches the other swap mechanics' 20f lockouts, slightly faster because his swap has no cost |
| `TOQ_BUILD` | 0.1/frame | +6%/sec in neutral — a full gauge in ~17s of pure spacing, so combat is much the faster route |
| `TOQ_KB_BONUS` | 0.25 | the guide's +25%, applied to knockback only |
| `TOQ_BURN_DUR` / `DPS` | 180f / 2 | the guide's 3s @ 2 dmg/sec |
| `TOQ_PUNCH_COST` | 50 | the guide's >50% gate; spent whether or not it lands, so it cannot replace the jab |
| `TOQ_HYPER_NEED` / `DUR` | 50 / 360f | 50% to fire, the guide's 6s install |
| `TOQ_HYPER_MULT` | 1.3 | the armour is the real prize; the train is one hit, the 6s after it are a round |
| `TOQ_DEMORPH_DUR` | 300f | a shield break demorphs him — it wears off on its own, because being stuck untransformed forever is a death sentence |
| `TOQ_RESSHA_DUR` | 150f | long enough to be a stage tool, short enough not to reshape the stage |
| `TOQ_GATE_DIZZY` | 45f | same order as the Yellow round, so the gate reads as a real punish |

Frame data sits deliberately inside the existing cast's envelope: jab `3/3/5`, third combo stage
`5/5/12`, heavy `11/5/16`, specials 52–96f cooldowns — all within a few frames of GokaiRed's,
whose kit shape his most closely resembles. The two deliberate outliers are the **Imagination
Punch at 30f startup** (a read, not a poke — bought with `shieldMul: 3.0`) and the **finisher at
900f**, matching GokaiRed's Fire Galleon Buster.

### Engine additions

Kept minimal and default-inert for everyone else:

* `kbMul(p)` — knockback scaling, 1.0 for all non-Imagination fighters
* `mechAction(p, inp)` — optional second argument; every other branch ignores it
* `def.burn` / `def.hitstunAdd` / `def.shieldMul` — new hit riders, alongside the existing
  `stuns` and `slow`
* `resshas[]` + `drawResshas()` / `drawGates()` — the vault engine is a genuine `PLATFORMS` solid
* `drawTrackMeter()` — the railway-track HUD gauge
* **`PLATFORMS` is now a per-match copy** (`STAGES[id].plats.slice()`). The vault pushes a solid
  onto it, and mutating the stage's own array would have parked that engine on the stage for
  every match afterwards. `toq1_test.js` asserts the stage definition is never mutated.

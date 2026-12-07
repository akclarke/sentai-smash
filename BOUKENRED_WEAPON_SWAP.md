# BoukenRed — V3 tool swap

Rebuilt on the two **V3** reference sheets. The tool and the sheet are now one thing:
each weapon is a complete animation set, so swapping weapons redraws every animation
he has *and* changes his Z-chain stats.

- `assets/boukenred/` — **Javelin**, his base atlas. The id the roster loads.
- `assets/boukenred_v2/` — **Survi-Blade**, the swap sheet. Registered in
  `EXTRA_ATLASES`, so `build.py` embeds it but it is not a roster slot: the select
  screen still shows 25 tiles.

Source art: `refsheets/boukenred_v3_javelin.png`, `refsheets/boukenred_v3_survive.png`.

## Controls

| Input | Action |
|---|---|
| **R-SHIFT** | Swap weapon — Javelin ⇄ Survi-Blade. Free, instant, no cost. |
| **Side-X** | TOOL SWAP & DUAL STRIKE — attacks *and* autoswaps, as part of the move. |
| **R-SHIFT + C** | Precious Buff Deploy (unchanged) |

He starts on the Javelin. R-SHIFT is refused mid-attack, in hitstun, and through a
dodge; Side-X swaps as part of its own attack, so there is always a way to change
weapon whether or not you want the commitment. A KO returns him to the Javelin, the
same way every other mechanic resets on a fresh stock.

The mech button stays modal — the shield-held case is tested first, exactly as
ZenKaizer's `kikai_gear` does — so **Precious Buff Deploy was not lost** to make room
for the swap.

## tool and weaponSheet are one fact

`tool` (`javelin`/`blade`) and `weaponSheet` (`1`/`2`) are two views of the same
thing, and every path that changes weapons goes through `advSetTool()` so they cannot
drift apart. `ADV_TOOLS` is the two-entry cycle and its index+1 *is* the sheet id.
The swap test asserts the invariant on every frame of a live match.

The Javelin is the long, slow, heavy-hitting reach weapon; the Survi-Blade is fast
and chain-friendly (combo startup 4 vs 3 frames). Both `toolKits` use the **same anim
names** — `light1` is a Javelin thrust on one sheet and a Blade slash on the other,
and `atlasIdFor()` picks which. That is the same shape GaoRed's stance sheets use.

## The sheets

Both V3 sheets are drawn to one template — 25 labelled rows × 16 columns, same row
order, black label sidebar, numbered header. Only the moveset rows (11–18) differ,
which is exactly what makes them swappable. A single shared rowmap
(`rowmaps/boukenred_v3.json`) drives both — it maps an anim to a ROW, and every frame
the artist drew in that row is used. Both atlases therefore carry the same 28 anim
names, while the frame counts differ (161 vs 181) because the movesets differ.

`slice_boukenred_v3.py` **measures** the grid rather than hardcoding it — every
previous BoukenRed slicer broke on a hand-copied row table that had drifted from the
art. Rows are variable height (50–90px), so they are found by colour signature: the
sheet draws its gridlines as a lighter magenta than the field (field green ~14,
gridline green ~26–51). That yields 25 rows and 16 columns on both sheets, matching
the sheets' own printed labels.

### The grid says where a frame *is*, not where to *cut* it

The first V3 pass cropped each frame at the printed cell and every animation read as
cut — because the art does not stay inside the cells. The javelin is longer than one,
slash arcs sweep across two, and his feet hang 14–21px below the row line in *every*
idle frame. On top of that the rowmap had been built from the intersection of both
sheets, which threw away real frames and left the chains stuttering.

Now each cell is read through a window reaching past it on all four sides, and three
culls decide what is actually a pose:

| Cull | Catches | How it tells them apart |
|---|---|---|
| overhang walk-out | the *next* fighter drifting into the window | a weapon reaching out is a thin column run; a body is a tall one |
| `BODY_FRAC` | a cell holding only a passing javelin shaft | largest connected mass **inside** the cell — poses 500–690px, pass-through art 100–270px |
| `ASPECT_MIN` + `SUIT_MIN` | muzzle flash, ground burst | a pose is 0.44–2.5 tall-over-wide (prone knockdowns at the low end), a blast 0.10–0.32; plus a loose suit-red check |

`BODY_FRAC` uses largest-connected-mass rather than total ink on purpose: a phantom
frame's ink is scattered wisps, so mass separates cleanly where ink does not.

A labelled row *is* an animation, so every frame the artist drew in that row is used,
in order. Frame counts therefore differ between the two sheets (161 vs 181 frames) —
that is correct, they are different movesets, and the engine reads the count from each
atlas. Only the anim **names** have to match, and they do.

### The rubble is FX, and it is part of the hitbox

The four special rows are not pure animation: the artist drew the muzzle flash, the
golden crescent and the ground burst as their own cells, frames he is simply not in.
Playing those as poses made him vanish mid-move. They are now **exported as FX plates**
to `assets/fx` and drawn over his animation through `arcfx`, so he stays on screen for
the whole special while the effect sweeps across him.

Because the burst is the part that actually hits you, each of those moves carries a
hitbox sized to its plate rather than to his arm:

| Move | Plates | Box | Was |
|---|---|---|---|
| NEUTRAL-X | `brneutral1-8` | `[30,-18,86,38]` + projectile | no box at all — the javelin alone |
| SIDE-X | `brside1-6` | `[28,-20,104,52]` | `[30,-16,60,40]` |
| DOWN-X | `brdown1-10` | `[14,-16,180,66]` | `[26,-24,110,60]` |

The Survi-Blade drew its own versions of some plates; those are named with a `b` after
the index (`brneutral1b`), and `resolveFx()` swaps them in when `tool === 'blade'` —
the same mechanism RedRacer's gear art uses. Where that sheet did **not** redraw a
plate (its DOWN-X keeps him visible the whole way, so it has no rubble cells), the
lookup falls through to the Javelin plate rather than drawing nothing.

Rows 15–18 are the one place the automatic pose/effect split cannot be trusted — the
ground burst is a *bigger* connected mass than the fighter, so a size test picks the
rubble as the pose and culls him. Those four rows are stated outright in
`pose_cols`, read off the sheets cell by cell.

Verified in the animation lab: BoukenRed reports `hard=0 missing=0` on both sheets —
no CUT, AIR, DUPE or EMPTY frames, and no missing poses. Before/after of the crop fix
is in `_boukenred_before_after.png`; full per-animation strips are in
`_strip_jav_all.png` and `_strip_sur_all.png`.

One further slicing note: **no despill.** The art is antialiased, so the chroma key
leaves a magenta halo on ~6% of kept pixels. `slice_grid.despill()` removes it by
pulling red and blue down, which is right for most fighters and wrong for this one —
BoukenRed *is* red, and despilling desaturated the whole suit (mean red 144 → 93).
`Sheet._strip_halo()` erodes the contaminated rim instead: under a pixel of edge,
colour untouched.

## What V3 does and does not have

V3 **adds** poses the old sheets lacked, now wired: `downed`, `getup`, `victory`.

V3 ships **no dedicated aerial attacks**, so those reuse the nearest real art:
`fair`/`bair` from the jump-forward and jump-backward rows, where he is already
lunging with the weapon extended; `uair` from the uppercut/sweep row; `dair` from the
down-special wind-up; `nair` from the airborne jump-neutral frames. `crouchatk` comes
from the crouch row. These are the one genuinely discretionary call in the rebuild —
easy to repoint in the rowmap if you want them elsewhere.

## Superseded

The V1/V2 pipeline is no longer used for BoukenRed: `slice_boukenred.py`,
`build_two.py`, `rowmaps/boukenred.json`, `refsheets/boukenred_v1.png` and
`refsheets/boukenred_v2.png` are all kept for reference but no longer feed the build.

## Tests

`boukenred_swap_test.js` — both sheets loaded and carrying every pose the kit names,
the R-SHIFT swap, the stat coupling, Side-X autoswap, the tool/sheet invariant across
mixed swaps and across 900 frames of live CPU brawl, the refusal cases, and Precious
Buff still working. It also covers the FX split: every plate the specials name is
loaded, no plate leaked back into his frame list, the Blade variants resolve, unredrawn
plates fall back rather than disappear, and the burst's hitbox is wider than his reach.
`smoke_test.js` and `roster_test.js` both pass.

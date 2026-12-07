# Claude Code brief — character select screen revamp

Actionable handoff. Read `SESSION_BRIEF_2026-08-02.md` for project background.

---

## 0. Getting started

```bash
cd <path>/toku/sentai-smash-current
```

Everything is vanilla JS + HTML5 canvas. No package manager, no bundler, no
framework. Python 3 with `pillow`, `numpy`, `scipy` for the sprite pipeline.

| Command | What it does |
|---|---|
| `python3 build.py` | assembles `atlases.js` + `SENTAI-SMASH.html` from `game.js`, `assets/*`, `palettes.json`. **Run after every change.** |
| `node smoke_test.js` | kit state machine, ~20s |
| `node boost_test.js` | Lupin/Patren, 83 checks, ~30s |
| `node roster_test.js` | 324 matchups + layout asserts. **Several minutes — run detached**, `nohup node roster_test.js > rt.log 2>&1 &` |
| `node deka_test.js` / `don_test.js` / `shishi_test.js` / `car_test.js` | per-character |

Open `SENTAI-SMASH.html` directly in a browser to play. It is fully
self-contained (~15 MB, sprites base64-embedded).

**Do not edit `atlases.js` or `SENTAI-SMASH.html`** — both are generated.

---

## 1. The task

Rewrite `drawSelectScreen()` in `game.js` (currently line ~4969) from a
detail-per-card grid to a **grid + inspector** layout.

### Why the current one fails

Every card carries the full detail load — sprite, name, title, two special
names, speed, weight, colour label. So card width shrinks as the roster grows:

```js
const ROWS = ROSTER.length > 5 ? 2 : 1;
const COLS = Math.ceil(ROSTER.length / ROWS);
const CW   = Math.min(248, Math.floor((W - 24) / COLS));
```

At 18 fighters that is 139px per card and the text overflows. Detail has a
minimum legible size, so the two requirements fight and detail loses. Every
fighter added makes it worse.

**The fix is structural:** the grid shows *identity only* and never needs to
shrink; a fixed inspector panel shows *detail* for the hovered fighter and never
competes for space. A 19th fighter adds a tile, not a reflow.

---

## 2. Layout spec

Canvas is `W = 1280, H = 720` (`game.js` line 11).

```
┌─ SENTAI SMASH ──────────────────── P1 — choose your fighter ─┐  y 0–70
│ ┌─ roster grid ──────────────┐ ┌─ inspector ────────────────┐│
│ │ 6 cols × N rows of tiles   │ │ name / mechanic            ││
│ │ tile 96×86, gap 8          │ │ palette swatches           ││  y 70–560
│ │ idle sprite + short name   │ │ stat bars: spd / wgt / jmp ││
│ │ hover: 2px slot-colour ring│ │ full movelist, 6 inputs    ││
│ └────────────────────────────┘ └────────────────────────────┘│
│ ┌ P1 ─┐┌ P2 ─┐┌ P3 ─┐┌ P4 ─┐┌ READY TO FIGHT ┐               │  y 560–700
└──────────────────────────────────────────────────────────────┘
```

- Grid region `x 24 … 660`, inspector `x 676 … 1256`.
- Tile: idle frame drawn at native scale, short name beneath at 11px.
  Hovered tile gets a 2px ring in that player's `SLOT_COLORS`; locked gets a
  filled corner tag with the slot label.
- Grid is `6 × ceil(ROSTER.length / 6)`. At 18 that is 3 rows; the region has
  headroom to 30 before it needs a scroll or a page.

### Inspector contents

| Element | Source |
|---|---|
| Name | `c.name` |
| Mechanic | `c.title`, in `#40ff90` (existing convention) |
| Palette swatches | `skinsFor(id)` — draw one chip per alt plus the original, current one outlined. Replaces the ▲▼ cycling. |
| Stat bars | `c.speed`, `c.weight`, `-c.jump`, each normalised against the min/max across `ROSTER` so the bar is comparable, not absolute |
| Movelist | six rows: `X` `c.neutral.name`, `◀▶+X` `c.side.name`, `▲+X` `c.upspec.name`, `▼+X` `c.downspec.name`, `◀+X` `c.strike.name` (only if `c.strike`), `R-SHIFT` `c.title`. Tag ground/air from `def.groundOnly` / `def.airOnly`. |

Reuse `drawMovelist()`'s existing colour convention (line ~4896):
`X` `#7fd8ff` · `◀▶+X` `#ffd040` · `▲+X` `#ff70b0` · `▼+X` `#ff5050` ·
R-Shift `#40ff90`.

Not every fighter has every field — `c.souls` (Ryusoul), `c.beastkit`
(GekiViolet) and `c.dirkit` fighters expose different keys. `drawMovelist()`
already branches on these; **reuse that branching rather than reimplementing
it**, or the inspector will throw on the non-`dirkit` cast.

### Explicitly out of scope for this pass

Series filter tabs. They were in the proposal but are only worth it past ~24
fighters. Leave the grid unfiltered.

---

## 3. Constraints

- **Everything is immediate-mode canvas.** There is no retained UI layer, no
  DOM. Each frame redraws from scratch. State lives in the existing module
  globals: `cursors[]`, `locked[]`, `skinSel[]`, `pickIdx`, `fighterCount`.
- **Do not change those globals' shapes** — `startFight()` and `assignSkins()`
  read them.
- Input handling for the select screen is separate from drawing; find it near
  `drawSelectScreen` and update the cursor movement to a 6-wide grid (currently
  it assumes the 2-row reflow).
- Palette swatches replace ▲▼ cycling, but **keep ▲▼ working** as an
  alternative — gamepad users have no pointer.
- Font is `Courier New` throughout. Keep it.

---

## 4. Acceptance

```bash
python3 build.py && node roster_test.js
```

`roster_test.js` has layout asserts that must still pass:

- `select: grid does not reach the panel`
- `select: everything fits in 720`
- `select: cards fit the width`
- `select renders N cards` — renders `drawSelectScreen()` for `1p`, `2p`, `watch`
- `cards fit (bottom … <= 720)`

**These asserts encode the old layout.** Update them to describe the new one —
do not delete them. Two of them were already stale once (they were pinned to a
12-fighter roster and a fixed 4-per-row formula) and silently failed for several
sessions, so keep them honest.

Also verify by eye, since no assert covers legibility:

```bash
node hud_preview.js lupin,patren,deka,shishi default /tmp/hud.json
python3 render_hud.py /tmp/hud.json /tmp/hud.png
```

That harness records real canvas ops and renders them outside the browser — it
is how the HUD is checked. The same approach works for the select screen if you
extend `hud_preview.js` to call `drawSelectScreen()`.

Then: `node smoke_test.js`, `node boost_test.js`.

---

## 5. Pitfalls that have already bitten this codebase

- **`p.mech` is constructed in three separate places.** A previous session
  patched two and missed `makePlayer()`, which crashed every match. Grep before
  assuming you have them all.
- **Tests can pass while testing the wrong thing.** A block that calls
  `mkMatch()` leaves that match standing for everything after it; two Patren
  assertions were silently running against DekaRed. Re-establish state per block.
- **Generated files drift.** If `SENTAI-SMASH.html` looks stale, re-run
  `build.py` — do not edit it.
- **Sprite work:** read the slicer section of `SESSION_BRIEF_2026-08-02.md`
  first. `lp_seg.py` / `lp_prep.py` / `lp_geom.py` are the current pipeline;
  `slice_grid.py` is the older one still used by some `slice_*.py` scripts.

---

## 6. Starting prompt

Paste this into Claude Code from the repo root:

> Read `CLAUDE_CODE_BRIEF_ui-revamp.md` and `SESSION_BRIEF_2026-08-02.md`.
>
> Rewrite `drawSelectScreen()` in `game.js` to the grid + inspector layout in
> section 2 of the brief, and update the select-screen cursor input to match a
> 6-wide grid.
>
> Before writing code: read `drawSelectScreen()` and `drawMovelist()` in full
> and tell me how `drawMovelist` branches on `c.souls`, `c.beastkit`, `c.dirkit`
> and `c.strike`, because the inspector has to reuse that branching rather than
> assume every fighter is `dirkit`.
>
> Then implement, run `python3 build.py`, update the layout asserts in
> `roster_test.js` to describe the new layout rather than deleting them, and run
> `node smoke_test.js` and `node boost_test.js`. Run `node roster_test.js`
> detached — it takes several minutes at 18 fighters.
>
> Do not edit `atlases.js` or `SENTAI-SMASH.html`; both are generated.

---

## 7. Next after this

**FiveRed** — 4 v1 sheets, `fivered v1-1.png` is the pick (239 usable poses vs
v1-3's 193). Subject-mode kit: R-Shift cycles Science / Math / P.E. / Language /
Music, the mode drives both the down special and which sibling answers the side
special. ~26 rows to map. Figures are 48–52px against MagiRed's 88, so no
cross-sheet borrowing without a rescale.

Do not start FiveRed by writing a rowmap. Slice the sheet, render a labelled
contact sheet per row (`lp_inventory.py`), and read it — a rowmap that points at
the wrong art is the failure mode that cost this project the most time, and no
pixel-level check catches it.

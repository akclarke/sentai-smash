# Sentai Smash — Notebook Update, 4 Aug 2026

Covers the character select revamp specced in `CLAUDE_CODE_BRIEF_ui-revamp.md`.
No sprite work this session. The headline is that **the select screen no longer
has a per-fighter cost**, and that the layout asserts guarding it were re-pointed
at the screen's own numbers so they cannot silently go stale again — a third
stale copy turned up during the work, and it had already been failing.

---

## 1. The select screen — grid + inspector

The old screen put the full detail load on every card: sprite, name, mechanic,
two special names, speed, weight, colour. Card width was therefore a function of
roster size:

```js
const ROWS = ROSTER.length > 5 ? 2 : 1;
const COLS = Math.ceil(ROSTER.length / ROWS);
const CW   = Math.min(248, Math.floor((W - 24) / COLS));
```

At 18 fighters that is 139px a card and the text overflowed. Detail has a floor
on legibility, so the two requirements were in direct conflict and detail lost a
little more with every fighter added.

**The fix is structural, not cosmetic.** Identity and detail are now separate
surfaces:

- **Roster grid**, `x 24…640`, `y 80…354`. Six columns of fixed 96×86 tiles on
  an 8px gap. A tile carries an idle frame and a short name — nothing that
  scales with the roster — so it never resizes. A 19th fighter adds a tile.
- **Inspector**, `x 676…1256`, `y 80…546`. Name, mechanic, palette swatches,
  three stat bars, the full movelist. Fixed size, never competes for room.
- **Bottom bar**, `y 566…632`: one card per slot, then a READY TO FIGHT box
  right-aligned. Three hint lines end at y 686.

Headroom is **30 fighters** (five rows) before this needs a scroll or a page,
and that number is asserted rather than claimed.

### Layout constants live in one place

Everything the layout depends on is in a `SEL` object next to `drawSelectScreen`,
and the tests read `SEL` and `selTileRect()` rather than re-deriving a formula.
This matters — see §3.

### Stat bars are normalised against the roster

`c.speed`, `c.weight` and `-c.jump` are drawn against the min/max across
`ROSTER`, computed once at load. An absolute bar says nothing; a comparative one
means the fastest fighter fills it. Adding a fighter re-scales every bar instead
of running off the end. Current ranges: SPD 3.7–5.8, WGT 0.88–1.28,
JMP 12.5–13.7.

### Palette swatches

One chip per alt plus the original, drawn from `skinPal(id, c.pal, s)` so a chip
is the actual recoloured suit rather than a guess. The current one is outlined
white. DekaRed, ShiShiRed and DonMomotaro have no alts and correctly show a
single chip.

---

## 2. The kit-shape trap, and how it was closed

**The cast does not share one kit shape.** The select screen has to list every
fighter's specials, and five different key sets are in play:

| Test | X | ◀▶+X | ▲+X | ▼+X | extra |
|---|---|---|---|---|---|
| `c.souls` (RyusoulRed) | equipped Dino Soul — *no `c.neutral`* | `c.side` | `c.upspec` | **`c.finish`** — *no `downspec`* | |
| `c.beastkit` (GekiViolet) | `c.neutral` ·25% | `c.side` ·50% | `c.upspec` ·free | **`c.burstspec`** ·100% — *no `downspec`* | |
| `c.strike` (LupinRed, Patren1gou) | `c.neutral` ·1 slot | `c.side` | `c.upspec` | `c.downspec` | **`◀+X` `c.strike`** |
| `c.dirkit` (8 fighters) | `c.neutral` | `c.side` | `c.upspec` | `c.downspec` | |
| else (Boon, Gozyu, Mega, Time, Racer, GoRed) | `c.special` | `c.sspecial` *if present* | `recovery (in air)` | `c.special2` | |

**The order of those tests is load-bearing.** LupinRed and Patren1gou are *both*
`strike` and `dirkit` — testing `dirkit` first drops their BACK+X with no error.
And RyusoulRed and GekiViolet have no `downspec` at all, so anything that assumes
the dirkit shape throws on them.

Rather than write that branch a second time for the inspector, it was lifted out
of `drawMovelist` into **`specialRows(c)`**, returning
`[{ key, name, suf, col, def }]`. Both the movelist card and the inspector read
it, so they cannot disagree about what a fighter's X does. The `suf` strings are
preserved exactly, so the movelist card renders byte-identically to before —
checked across all five kits.

`def` comes back with each row, so the inspector can tag `groundOnly` / `airOnly`
off the def itself. LupinRed is currently the only fighter carrying those, and
his BACK+X already says "ground only" in its qualifier, so the tag is suppressed
rather than doubled.

---

## 3. The stale-assert problem — now three copies deep

The brief warned that two layout asserts had been pinned to a 12-fighter roster
and a fixed 4-per-row formula, and had been silently failing for several
sessions. That was accurate, and there turned out to be **a third copy**:
`hurricane_test.js` carried its own `COLS=4, CH=178` version, pinned to a
9-fighter roster. It was computing a card bottom of **1058** against a 720px
canvas and **had already been failing before this session started**.

**Root cause is the same in all three cases: the test re-derived the layout
instead of reading it.** A test that recomputes the formula is only testing its
own copy of the formula, and drifts the moment the screen changes.

Every layout assert now reads `SEL` and calls `selGridBottom()` / `selTileRect()`
out of `game.js`. Tile collision is checked against the rects the screen actually
draws, not against an arithmetic model of them. The headroom claim is asserted
too, so "room for 30" cannot quietly become false.

New assert blocks in `roster_test.js`:

- `== layout ==` — grid vs panel, grid vs bottom bar, panel vs bottom bar, tile
  overlap, card/ready-box collision, headroom, everything inside 720.
- `== select cursor ==` — every step from every tile lands on a real fighter;
  ◀ wraps inside its row; ▲ wraps to the bottom of its column.
- `== kits ==` — every fighter's specials list renders; LupinRed and Patren1gou
  keep their BACK+X; RyusoulRed lists `finish`; GekiViolet lists `burstspec`;
  the legacy cast still lists `special2`.

The `== screens ==` block now re-establishes slot state per pass, per the
standing warning that a block which leaves state standing tests the wrong thing.

---

## 4. Input — the one place the spec had to bend

The brief asked for a 6-wide grid cursor *and* for ▲▼ to keep cycling colour.
Those cannot both hold: a grid needs a vertical axis.

The brief's wording ("gamepad users have no pointer") assumes the swatch strip is
clickable. **There is no mouse handling anywhere in this codebase** — every
screen is keyboard/gamepad only — so the swatches are a readout, and a colour
still has to be reachable from the stick.

Resolution: **▲▼ walks the grid; the colour cycle moves onto the mechanic key**,
which was otherwise unused on this screen.

- Tap **R-SHIFT** (P2: **SPACE**) — step colour forward.
- Hold **R-SHIFT** + **▲▼** — step either way. Colour stays on the ▲▼ axis.
- A bare tap is suppressed on the frame it is taken as the modifier, so holding
  the key and pressing a direction does not fire twice.

`gridStep(i, dx, dy)` wraps ◀▶ inside the row and ▲▼ down the column, stepping
past a ragged last row rather than landing on a tile that is not drawn. At 18 the
grid is exactly 3×6, so the ragged case is untested by the roster itself and is
covered by an assert instead.

The globals `cursors[]`, `locked[]`, `skinSel[]`, `pickIdx`, `fighterCount` keep
their shapes — `startFight()` and `assignSkins()` read them unchanged.

The inspector's focus slot is derived **exactly the way `updateSelect()` derives
the slot it hands the keys to** (start at `pickIdx`, advance past locked slots).
Computing it independently would work today but would let the panel describe a
fighter a different slot's cursor is on if either side changed.

---

## 5. Toolchain fixes

### `build.py` was locale- and platform-dependent

`Path.read_text()` / `write_text()` with no arguments use the platform's locale
codepage and line separator. On Windows that meant `build.py` **wrote CRLF and
decoded `game.js` through cp1252**, which mangles the `◀ ▶ ▲ ▼ ·` glyphs the
menus draw. It only worked at all with `PYTHONUTF8=1` set in the environment.

Now pinned explicitly:

```python
RD = dict(encoding='utf-8')
WR = dict(encoding='utf-8', newline='\n')
```

Output is byte-identical to the previous LF builds (`atlases.js` 14,649,451
bytes, exactly the character count the script reports). `render_hud.py` had the
same latent bug on its JSON read and is fixed the same way.

### The op recorder was dropping the destination rect

`hud_preview.js` recorded `drawImage(img, x, y, w, h)` — the 4-argument form
only. The select screen blits idle frames out of an atlas with the **9-argument**
form (source rect, then destination rect), so every tile sprite was being
recorded at its *source* coordinates in the sheet. The recorder now handles both.

### The preview harness covers the select screen

`HUD_TARGET=select node hud_preview.js <picks> default out.json` records
`drawSelectScreen()`; `HUD_SELECT=ready` renders the all-locked state.
`render_hud.py` also gained Windows font candidates (Courier New, then Consolas)
and separate regular/bold faces — it was falling through to `load_default()`,
which ignores the pixel size and made the render useless as a legibility check.

**No standalone Python on the current machine.** `python` and `python3` on PATH
are Microsoft Store stubs. The only real interpreter is LibreOffice's bundled
one, `C:\Program Files\LibreOffice\program\python.exe` (3.11.15); `pillow` was
installed into it for the renderer. It does **not** have numpy or scipy, so the
sprite pipeline (`lp_*.py`, `slice_*.py`) will not run there as things stand.

---

## 6. Verification

| Check | Result |
|---|---|
| `roster_test.js` | 39/39 — 324 matchups clean, 4P clean, all new layout / cursor / kit asserts |
| `smoke_test.js` | all pass (select block updated to the new bindings) |
| `boost_test.js` | 83/83 |
| `deka` / `don` / `shishi` / `car` / `hurricane` | all pass |
| select-screen render, both states | 0 overlapping text pairs |
| 18 tile sprites | every destination rect inside its tile, clear of the name strip |

Sprite fit note: idle frames are 84–93px tall against an 86px tile, so they are
**fit-scaled, not native** — 60px tall, 27–55 wide, which leaves the name strip
room. Native scale would have left none.

---

## 7. Open

- **FiveRed** — unchanged from the 2 Aug entry and still the next piece of work.
  4 v1 sheets, ~26 rows each; `fivered v1-1.png` is the pick (239 usable poses vs
  v1-3's 193). Subject-mode kit: R-Shift cycles Science / Math / P.E. / Language
  / Music, the mode drives both the down special and which sibling answers the
  side special. Figures are 48–52px against MagiRed's 88 — no cross-sheet
  borrowing without a rescale. **Not built.**
  **Do not start it by writing a rowmap.** Slice, render a labelled contact sheet
  per row with `lp_inventory.py`, and read it. A rowmap pointing at the wrong art
  is the failure mode that has cost this project the most time and no
  pixel-level check catches it.
- **Series filter tabs** on the select grid were explicitly out of scope this
  pass and remain so — they are only worth it past ~24 fighters. The grid has
  headroom to 30 without them.
- **Gamepads do not drive the select screen at all**, and did not before this
  change either — `updateSelect` only reads P1 and P2 keyboard. Worth noting
  because the colour binding now lives on the mechanic key, which *is* mapped for
  pads (`PAD_MAP.mech = 3`) but is never polled on this screen.
- `roster_test.js` still takes several minutes at 18 fighters. Run it detached.
- ShiShi walk/run are stance poses, not a drawn cycle.

#!/usr/bin/env python3
"""Slice AbaRed's two stance sheets.

The consolidated wiring guide (v2) names the sources `abared_base.png` and
`abared_abaremode.png` and gives a twelve-row map that is NOT the row order of the
delivered art (it splits idle / walk / jump across rows 0-2; both sheets pack
IDLE & WALK into row 0 and RUN & JUMP into row 1). Everything below is measured --
see probe_abared.py and the sprite-sheet-specs-drift note.

  base   ../abared v1-1.png        916 x 1717  key rgb(247,4,250)
  abare  ../abared abare v1-1.png  916 x 1717  key rgb(235,3,228)

Both sheets carry a dim-magenta label gutter on the left (x < 90) and a numbered
header strip on top (y < 52). The header numbers sixteen columns but **the artist
did not draw on that lattice** -- each row is a free-placed group of poses split by
a single lighter panel divider, and the groups hold 4-6 poses, not 8. A 16-column cut
puts two poses in some cells and half a pose in others. Every band is therefore cut
from the figures' own gutters (`cols=None`), exactly like the GaoRed guardian sheet.

Cells are indexed `[band, figure]` -- the Nth ink cluster in a band.

Usage:
  slice_abared.py base --probe
  slice_abared.py abare --dump _abafigs/abare
  slice_abared.py base --atlas abared --map rowmaps/abared.json
"""
import argparse
import json
import os

import numpy as np
from PIL import Image

import slice_grid
from slice_gaored import contact

Image.MAX_IMAGE_PIXELS = None

# ---------------------------------------------------------------- sheet geometry
# Row rules measured off the per-row median background brightness (probe_abared.py):
# a rule is a 1-3px dip of 8+ levels below the field key. Where the artwork covers the
# rule completely the boundary is the centre of the band's own ink gutter instead.
FIELD = (92, 916)

SHEETS = {
    'base': dict(
        src='../abared v1-1.png',
        key=(247, 4, 250),
        gap=3,
        # The rules the artist actually drew, as reported by load()'s own rule finder --
        # a glowing magenta line running the width of the field. An earlier pass took
        # these off the per-row median brightness instead and landed 13-16px high on two
        # of them, which put the strip above each rule into the band BELOW it.
        rows=[52, 176, 299, 428, 578, 710, 832, 962, 1088, 1238, 1370, 1512, 1716],
        # Every band carries measured `edges` -- see spans(). They were read off
        # ruler_abared.py against the artwork, one band at a time, and the defect each
        # one fixes is named. Nothing here is derived at run time, which is the point:
        # these sheets place their poses freely and no single profile finds every
        # parting, so the numbers are data rather than a fifth heuristic.
        bandopts={
            # Six idle poses and five walking ones.
            0: dict(edges=[100, 147, 199, 251, 302, 353, 406, 473, 527, 587, 646, 705]),
            # The four runners and the six-pose jump arc. The automatic cuts sat 6-9px
            # right of each parting, leaving a scrap of the next pose on frames 1, 6
            # and 7.
            1: dict(edges=[105, 178, 251, 320, 415, 494, 561, 626, 679, 741, 795]),
            # The high kick's rod runs 40px past its own cut, so the kick lost its foot
            # to a 36x23 offcut; likewise the crouching rod poke at the end of the band.
            2: dict(edges=[98, 155, 220, 288, 412, 479, 565, 667, 805]),
            # The last up-swing's arc was cut off into a 7x15 offcut.
            3: dict(edges=[100, 146, 230, 304, 419, 504, 574, 630]),
            # The rod-thrust aerial's slash arc was cut off into a 25x46 offcut.
            4: dict(edges=[98, 163, 238, 303, 377, 457, 533, 601, 655]),
            # Two guard poses, three flinches, the tumble, the two prone frames and the
            # two get-ups.
            5: dict(edges=[96, 148, 210, 272, 327, 386, 456, 536, 611, 688, 758]),
            # Each firing pose's muzzle flash overlaps the next pose's boot; the cuts
            # were 4-6px into the neighbour.
            6: dict(edges=[97, 152, 217, 283, 337, 456, 520]),
            # The five whirlwind poses draw the rod as a full ellipse around him, wider
            # than the pose, and every cut fell inside the next ellipse. The last thrust
            # keeps its own impact burst rather than losing it to a tenth cell.
            7: dict(edges=[99, 172, 251, 329, 404, 478, 556, 656, 770]),
            # PTERA WING LIFT: five poses, the wings growing across them.
            8: dict(edges=[110, 190, 270, 352, 478, 558]),
            # The three brace poses, the three lightning-shell poses and the four charged
            # crouches. An 8x22 offcut sat between the second and third brace.
            9: dict(edges=[98, 152, 209, 269, 323, 378, 436, 522, 602, 686, 770]),
            # PROJECTILES & FX: four bolt stages, four rod-spin rings, two wing pieces,
            # the full ptera, the Dino Guts ring and its burst. The ring was coming out
            # as two half-rings and the first bolt as an 8x9 offcut.
            10: dict(edges=[99, 125, 161, 213, 275, 345, 398, 452, 520, 572, 628,
                            722, 800, 892]),
            # Three rod lengths, the AbaLaser pair, the Dino Guts Gauge decal, four
            # civilian poses. An 8x118 offcut sat between two of the civilians.
            11: dict(edges=[100, 143, 190, 245, 365, 528, 605, 660, 735, 805]),
        },
    ),
    'abare': dict(
        src='../abared abare v1-1.png',
        key=(235, 3, 228),
        gap=3,
        # Same: the drawn rules, not the ink gutters. This sheet's aura covers most of
        # them, which is why the first pass had to guess at gutter centres and finished
        # up to 18px out.
        rows=[50, 181, 312, 448, 590, 727, 852, 974, 1093, 1227, 1352, 1495, 1716],
        core='feet',
        footfrac=0.22,
        corefrac=0.40,
        # Legs land apart: a stride can leave 20px of magenta between the two feet of
        # ONE pose, so cores merge over a much wider gap here than the base sheet needs.
        coregap=24,
        bandopts={
            # Five idle poses and four walk poses. Abare Mode's aura reaches from one
            # pose into the next, so the gutters merge two of the walkers.
            0: dict(edges=[95, 156, 221, 286, 351, 415, 494, 557, 628, 710]),
            # RUN & JUMP, measured off ruler_abared.py. Nothing derived from the art gets
            # this band right: the four runners are drawn with red speed streaks trailing
            # LEFT of each body, so the parting is ~8px left of any ink minimum and ~20px
            # right of the foot-profile gap, and the three airborne frames have no feet on
            # the baseline at all. Cells: 4 runners, the crouch, the rise, the apex, the
            # fall, the landing.
            1: dict(edges=[92, 170, 250, 330, 415, 497, 561, 623, 690, 775]),
            # Two hammer-fist raises, the smash with its ground burst, the stance, and
            # two claw arcs. A 10x29 offcut sat between the second and third.
            3: dict(edges=[95, 165, 243, 352, 434, 529, 608]),
            # CLAWS & TILTS, measured. Each of the six standing poses is a figure plus a
            # white claw arc drawn to its RIGHT, and the arc is thinner than the gap, so
            # the ink minimum lands inside the arc and every frame lost part of its own
            # swipe. Six standing poses, then the two crouching claw tears.
            2: dict(edges=[96, 160, 228, 294, 372, 470, 575, 680, 790]),
            # AERIALS. The first two are drawn mid-air with no feet on the baseline for
            # the foot profile to separate.
            4: dict(edges=[96, 168, 250, 322, 425, 528, 602, 715]),
            # The guard with its Tyranno spirit, three flinches, the tumble, the two
            # prone frames and the two get-ups.
            5: dict(edges=[95, 200, 267, 336, 411, 508, 591, 698, 789, 890]),
            # ABARE SLASHING FURY: nine poses, the last keeping its own impact flash
            # rather than losing it to a tenth cell.
            6: dict(edges=[98, 188, 262, 340, 424, 506, 588, 662, 744, 895]),
            # SPIKE TACKLE: five lunge frames, the jaws on their own, and the bite. The
            # motion streaks run the whole band, so nothing splits the last two.
            7: dict(edges=[95, 205, 330, 458, 582, 718, 805, 912]),
            # PTERA LAUNCH: the crouch and five rising poses, wings overlapping.
            8: dict(edges=[100, 168, 262, 355, 452, 550, 655]),
            # The brace, the two burst poses, then the thrown spikes in pairs. A 20x34
            # offcut sat between the two bursts.
            9: dict(edges=[97, 172, 360, 475, 546, 596, 655, 705, 755, 806, 862, 910]),
            # PROJECTILES: two claw blurs, the four frames of the bite, the ptera and its
            # two wings, then three bursts of thrown spikes. Nothing here has a suit or a
            # baseline to split on, and the four jaws share one ink run.
            10: dict(edges=[96, 158, 252, 322, 380, 442, 524, 604, 660,
                            715, 771, 842, 908]),
            # The gauge decal, two columns of suit spikes, and the four blue palette
            # poses. A 10x124 offcut was clipping the first blue figure.
            11: dict(edges=[105, 300, 366, 480, 578, 636, 692, 765]),
        },
    ),
}

for cfg in SHEETS.values():
    r = cfg['rows']
    cfg['bands'] = [(r[i], r[i + 1], *FIELD) for i in range(len(r) - 1)]
    # `ytop` / `ybot` pull one band's own edge in without moving the shared rule. A row
    # whose art overhangs its rule leaves a smudge inside the band below, and shrinking
    # the rule instead would clip the row above -- the two bands share that number.
    for bi, opt in cfg.get('bandopts', {}).items():
        y0, y1, x0, x1 = cfg['bands'][bi]
        cfg['bands'][bi] = (opt.get('ytop', y0), opt.get('ybot', y1), x0, x1)


# ---------------------------------------------------------------- slicing
def load(cfg):
    """(rgb, distance-from-key) with the gutter, header and panel rules zeroed out.

    Unlike the GaoRed sheets these are NOT ruled per cell. What furniture there is --
    the dim-magenta label gutter, the header strip, and the panel dividers that split
    each row into its two or three groups -- all sits on the MAGENTA AXIS, so that is
    what gets tested rather than distance from the key.

    Distance alone is not enough and neither is a low-green test. The dividers are
    drawn in a *lighter* magenta than the field: the one inside the RUN & JUMP band is
    rgb(249,89,252) against a rgb(247,4,250) key, and the AbaRed abare sheet draws some
    in rgb(254,222,254). Both are further from the key than a red suit is, so with a
    `g < 70` test they survive as a 2px "figure" running the full width of the band --
    which bridges every pose in the row into one 808px blob. Requiring only that r and b
    agree and that green sits clearly below them catches every shade of the furniture
    while leaving the artwork alone: the suit's outline is a desaturated RED (r and b
    60+ apart), its whites have r == g == b, and the slash FX are blue-white.
    """
    a = np.array(Image.open(cfg['src']).convert('RGB')).astype(int)
    key = np.asarray(cfg['key'])
    d = np.abs(a - key[None, None, :]).max(2)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    # Everything on the magenta axis is either the key, a rule, or a soft white GLOW
    # drawn over the key -- the sheet flattens its alpha, so a glow reads as the key with
    # its green raised: rgb(255,172,255) inside a rod-spin ring against a rgb(247,4,250)
    # field. Green is what separates them.
    axis = np.abs(r - b) <= 40
    # Flat magenta is always furniture: the field key (g=4), the label gutter and header
    # (g=3), and the rgb(249,89,252) divider inside RUN & JUMP.
    bg = axis & (g <= 45)
    # A raised-green magenta needs POSITION as well as colour, the way GaoRed's rules do.
    # It is what the sheet draws its light dividers in -- rgb(254,222,254) -- but it is
    # also every soft glow on both sheets, and keying it out by colour alone reduced all
    # four TYRANNO ROD WHIRLWIND rings to a handful of white specks and thinned every
    # aura. Only the rows and columns that glow nearly all the way across are rules.
    glow = axis & (g > 45)
    x0, x1 = FIELD
    # A rule is a glow that runs nearly the whole way across; the widest single piece of
    # glowing art on either sheet (the Spike Burst) covers under a quarter of the field,
    # so 0.55 separates them with room to spare. The abare sheet's rule at y=590 is only
    # rgb(251,62,243) -- barely above the flat cut -- which is why the threshold for
    # FINDING a rule has to sit lower than any threshold for keying one out.
    row = glow[:, x0:x1].mean(1) > 0.55
    for k in (-3, -2, -1, 0, 1, 2, 3):   # a drawn rule is 1-3px and lands within 3px
        bg |= glow & np.roll(row, k)[:, None]
    # The VERTICAL dividers are per-band: each row of the sheet is split into two or
    # three labelled groups by a light bar that stops at that row's own rules, so a
    # whole-sheet column test never sees one. Measured inside each band instead, which
    # is also why the first pass left a grey bar down the side of the high kick and the
    # dair impact -- both sit against their band's group divider.
    rr = cfg['rows']
    for i in range(len(rr) - 1):
        y0, y1 = rr[i], rr[i + 1]
        band = glow[y0:y1, x0:x1]
        col = np.zeros(a.shape[1], bool)
        col[x0:x1] = band.mean(0) > 0.55
        for k in (-3, -2, -1, 0, 1, 2, 3):
            bg[y0:y1] |= glow[y0:y1] & np.roll(col, k)[None, :]
    d[bg] = 0
    # The suit, and only the suit. Every effect on these two sheets is white, pale blue
    # or pale gold -- the claw blurs, the slash arcs, the lightning, the plasma bolt,
    # the muzzle flashes, the ptera wings -- and all of them run continuously from one
    # pose to the next, which is what merges a whole row into one blob. Red dominance
    # separates cleanly: the suit and the Tyranno jaws clear r - max(g,b) > 38 over
    # their whole area, the effects sit far below it (pale gold rgb(255,220,80) scores
    # 35), so the figures can be COUNTED off this while each cell is still CROPPED from
    # the full ink, keeping the effect that belongs to the pose.
    body = np.where((r - np.maximum(g, b) > 38) & (r > 60) & ~bg, 255, 0)
    return a, d, body


def runs_of(mask):
    out, s = [], None
    for i, v in enumerate(mask):
        if v and s is None:
            s = i
        elif not v and s is not None:
            out.append([s, i])
            s = None
    if s is not None:
        out.append([s, len(mask)])
    return out


def thinnest(ink, ca, cb, min_w):
    """Column to cut on between two cores: the emptiest one, tie-broken to the middle.

    Searched from the FIRST core's centre to the SECOND's, not just across the gap
    between them -- see clusters(). Ties are common (a real gutter is a run of zeros) and
    taking the middle of the tie keeps the cut off the very edge of the ink either side.
    """
    lo = max((ca[0] + ca[1]) // 2, ca[0] + min_w)
    hi = min((cb[0] + cb[1]) // 2, cb[1] - min_w)
    if hi <= lo:
        return (ca[1] + cb[0]) // 2
    seg = ink[lo:hi]
    tie = np.flatnonzero(seg == seg.min())
    return int(lo + tie[len(tie) // 2])


def clusters(d, body, y0, y1, x0, x1, gap, corefrac=0.26, coregap=12,
             core='body', footfrac=0.28, cuts=(), thr=60, min_w=5, min_ink=40):
    """Figure spans in one band: ink runs, split one core per pose.

    A plain gutter split works on the rows where the poses stand clear of each other
    and fails everywhere a continuous effect runs behind them -- the ABALASER row is
    one 359px blob because the plasma bolt draws an unbroken 4-12px-tall streak from
    the first muzzle to the last, and the abare sheet's claw blurs and lightning bridge
    almost every row. GaoRed's `neck` split does not help: it sizes the pieces off the
    band's median run width, and once most of a band has merged the median IS the
    merged width.

    So the run bounds come from the full ink -- keeping each pose's own effect with it
    -- while the COUNT comes from a narrower `core` signal. Cores closer than `coregap`
    merge back together (an outstretched arm is thinner than the torso but is not a
    second pose). A run with no core in it at all -- the projectile and FX bands are all
    effect -- is left as the gutters found it.

    The cut then falls at the THINNEST column between two cores, not at the midpoint of
    the gap between them. The midpoint is what the first pass used and it bled whole
    figures into their neighbours' frames: a running pose plants its trailing foot behind
    the body, so the midpoint of the FEET gap sits under the previous runner's torso and
    the cut goes straight through him. `abared_abare.run[3]` came out with the neighbour
    as its LARGEST blob, which is also why "keep the biggest" is not a fix. Searching
    between the two cores' CENTRES rather than only the gap between them is what lets the
    cut reach the real parting -- and where the poses genuinely touch, the thinnest
    column is the midpoint anyway, so nothing that already worked moves.

    Two core signals, because the two sheets fail differently:

    `body` (the base sheet) is the red-dominant suit mask. Every effect on that sheet is
    white or pale gold -- the plasma bolt, the muzzle flashes, the rod whirlwind, the
    ptera wings -- and none of them clears r - max(g,b) > 38, so the suits count cleanly
    through the bolt that streaks across the whole ABALASER row.

    `feet` (the abare sheet) is the ink in the bottom `footfrac` of the band. Red
    dominance is useless there: Abare Mode's aura and lightning are themselves RED and
    run unbroken across a row, so the suit mask is as continuous as the ink. What stays
    separate is the stance -- the legs land on a common baseline with clear magenta
    between them, while the aura sits above the knee.

    `cuts` is the last resort: explicit x positions for a band no profile splits.

    `min_ink` is 40 rather than a token handful because a correct cut leaves offcuts: the
    run cycle's last pose ends 6px before its band does, and the remainder slices as a
    4x9 "frame". 40 clears every such offcut on both sheets while keeping the thinnest
    real art on them (the 13x53 suit spike).
    """
    ink = (d[y0:y1, x0:x1] > thr).sum(0)
    if core == 'feet':
        bod = (d[int(y1 - (y1 - y0) * footfrac):y1, x0:x1] > thr).sum(0)
    else:
        bod = (body[y0:y1, x0:x1] > 0).sum(0)
    merged = []
    for r in runs_of(ink >= 2):
        if merged and r[0] - merged[-1][1] <= gap:
            merged[-1][1] = r[1]
        else:
            merged.append(r)

    out = []
    for a_, b_ in merged:
        seg = bod[a_:b_]
        if seg.max() < 6:
            out.append((a_, b_))
            continue
        cores, keep = runs_of(seg >= max(3, seg.max() * corefrac)), []
        for s, e in cores:
            c = [a_ + s, a_ + e]
            if keep and c[0] - keep[-1][1] <= coregap:
                keep[-1][1] = c[1]
            else:
                keep.append(c)
        keep = [c for c in keep if c[1] - c[0] >= 4]
        if len(keep) < 2:
            out.append((a_, b_))
            continue
        edges = [a_] + [thinnest(ink, keep[i], keep[i + 1], min_w)
                        for i in range(len(keep) - 1)] + [b_]
        edges = sorted(set(edges))
        out += list(zip(edges, edges[1:]))

    for c in cuts:
        for i, (s, e) in enumerate(out):
            if s < c - x0 < e:
                out[i:i + 1] = [(s, c - x0), (c - x0, e)]
                break

    out = [(s, e) for s, e in out if e - s >= min_w and ink[s:e].sum() >= min_ink]
    return [(x0 + s, x0 + e) for s, e in out]


def spans(name, bi):
    """The x spans band `bi` is cut into: measured `edges` if given, else clusters().

    `edges` is a plain list of absolute x boundaries read off ruler_abared.py, used for
    the bands where no profile puts the cut in the right place. The run cycle is the
    clearest case: a running pose plants its trailing foot well behind its body, so the
    foot profile that counts the poses correctly is offset from the partings by 10-25px,
    and half a neighbour survives in every frame. Measuring four numbers is better than
    a fourth heuristic.
    """
    cfg = SHEETS[name]
    a, d, body = load(cfg)
    y0, y1, x0, x1 = cfg['bands'][bi]
    opt = cfg.get('bandopts', {}).get(bi, {})
    e = opt.get('edges')
    if e:
        return list(zip(e, e[1:]))
    pick = lambda k, dflt: opt.get(k, cfg.get(k, dflt))
    return clusters(d, body, y0, y1, x0, x1, cfg['gap'],
                    corefrac=pick('corefrac', 0.26),
                    coregap=pick('coregap', 12),
                    core=pick('core', 'body'),
                    footfrac=pick('footfrac', 0.28),
                    cuts=opt.get('cuts', ()))


def slice_sheet(name):
    """grid[band][figure] -> RGBA cell or None."""
    cfg = SHEETS[name]
    a, d, body = load(cfg)
    grid = []
    for bi, (y0, y1, x0, x1) in enumerate(cfg['bands']):
        band = []
        opt = cfg.get('bandopts', {}).get(bi, {})
        e = opt.get('edges')
        if e:
            cells = list(zip(e, e[1:]))
        else:
            pick = lambda k, dflt: opt.get(k, cfg.get(k, dflt))
            cells = clusters(d, body, y0, y1, x0, x1, cfg['gap'],
                             corefrac=pick('corefrac', 0.26),
                             coregap=pick('coregap', 12),
                             core=pick('core', 'body'),
                             footfrac=pick('footfrac', 0.28),
                             cuts=opt.get('cuts', ()))
        for (cx0, cx1) in cells:
            band.append(slice_grid.cell_image(a, d, cx0, y0, cx1, y1,
                                              bounds=(x0, x1), bg=cfg['key'],
                                              growx=0.0, growy=0.02, minblob=12,
                                              thr=42,
                                              solo=bi in cfg.get('solobands', ())))
        # Drop the empties rather than keeping them as None. A cluster whose crop holds no
        # blob big enough to be art is junk either way, and leaving a hole in the band
        # would make the figure index the rowmap uses disagree with the index the contact
        # sheet prints -- contact() filters them out, --atlas would not.
        grid.append([im for im in band if im])
    return grid, cfg


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('stance', choices=sorted(SHEETS))
    ap.add_argument('--probe', action='store_true')
    ap.add_argument('--dump')
    ap.add_argument('--atlas')
    ap.add_argument('--map')
    ap.add_argument('--target-h', type=float, default=86.0)
    args = ap.parse_args()

    grid, cfg = slice_sheet(args.stance)
    total = sum(1 for b in grid for im in b if im)
    print(f'{cfg["src"]}  key rgb{cfg["key"]}  {len(grid)} bands, {total} cells')
    if args.probe:
        for r, band in enumerate(grid):
            sizes = ' '.join(f'{im.width}x{im.height}' if im else '--' for im in band)
            print(f'  B{r:2d} ({len(band):2d}): {sizes}')

    if args.dump:
        os.makedirs(args.dump, exist_ok=True)
        for r, band in enumerate(grid):
            for c, im in enumerate(band):
                if im:
                    im.save(f'{args.dump}/b{r}_f{c}.png')
        contact(grid, f'{args.dump}/contact.png')
        print(f'dumped -> {args.dump}/ (+ contact.png)')

    if args.atlas and args.map:
        rowmap = json.load(open(args.map, encoding='utf-8'))
        PAD, packed = 2, []
        for anim, cells in rowmap['anims'].items():
            ims = []
            for r, c in cells:
                if r >= len(grid) or c >= len(grid[r]) or grid[r][c] is None:
                    raise SystemExit(f'{anim}: cell B{r} f{c} is empty '
                                     f'(band has {len(grid[r]) if r < len(grid) else 0})')
                ims.append(grid[r][c])
            packed.append((anim, ims))
        W = max(sum(i.width + PAD for i in ims) for _, ims in packed) + PAD
        H = sum(max(i.height for i in ims) + PAD for _, ims in packed) + PAD
        sheet = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        anims, y = {}, PAD
        for anim, ims in packed:
            x, fr = PAD, []
            for im in ims:
                sheet.paste(im, (x, y), im)
                fr.append({'x': x, 'y': y, 'w': im.width, 'h': im.height})
                x += im.width + PAD
            anims[anim] = fr
            y += max(i.height for i in ims) + PAD
        out = f'assets/{args.atlas}'
        os.makedirs(out, exist_ok=True)
        sheet.save(f'{out}/sheet.png')
        tall = max(f['h'] for f in anims['idle'])
        atlas = {'image': 'sheet.png', 'scale': round(args.target_h / tall, 4),
                 'fps': rowmap.get('fps', {}), 'anims': anims}
        for k in ('holdLast', 'animScale'):
            if k in rowmap:
                atlas[k] = rowmap[k]
        json.dump(atlas, open(f'{out}/atlas.json', 'w', encoding='utf-8'), indent=1)
        print(f'wrote {out}/sheet.png {sheet.size} | {len(anims)} anims | '
              f'{sum(len(v) for v in anims.values())} frames | '
              f'scale {atlas["scale"]} (idle {tall}px -> {args.target_h}px)')


if __name__ == '__main__':
    main()

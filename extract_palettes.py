#!/usr/bin/env python3
"""
Alternate colours, derived from the PALETTE SWAP panels on the original sheets.

These sheets are anti-aliased, not indexed pixel art -- ~15.6k unique colours across
~16k opaque pixels -- so a colour->colour swap table is impossible. Instead we recover a
*continuous* transform per alt:

    for pixels whose hue sits inside the base suit's hue window:
        hue        -> the alt suit's hue
        saturation *= satMul
        lightness  += litAdd

Trim colours (Ryusoul's gold, the white chest) fall outside the window and pass through
untouched -- which is exactly how the sheet's own swaps behave. Greys and whites are
neutral and never move.

Emits palettes.json; the game applies the same maths to the sheet at load time, so no
extra PNGs get shipped.
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).parent
ORIG = sorted(ROOT.glob('ChatGPT Image*.png'))
REF = ROOT / 'refsheets'

# where each character's colour reference lives
SHEET_FOR = {
    'ryusoul': ORIG[0] if len(ORIG) > 0 else None,
    'boon':    ORIG[1] if len(ORIG) > 1 else None,
    'gozyu':   ORIG[2] if len(ORIG) > 2 else None,
    'mega':    REF / 'megared.png',
    'time':    REF / 'timered.png',
    'racer':   REF / 'redracer.png',
    'geki':    REF / 'gekiwolf.png',
    'gored':   REF / 'gored.png',
}

# sheet index, panel box, hue-window override.
# The window is how far from the suit hue we recolour, and it is genuinely
# character-specific:
#   Ryusoul / Boon  -- red suit with GOLD (or white) trim sitting ~40deg away. Keep the
#                      window tight so the trim survives the swap, as it does on the sheet.
#   GozyuWolf       -- his armour is one continuous gold->red ramp, not two materials. A
#                      tight window recolours half of him and leaves the rest speckled, so
#                      the whole ramp has to move together.
# box, hue-window override, axis.
# 'v' = the swaps are stacked in rows (Mega Red's PALETTE SWAPS panel gives one row per
# ranger, so we take the leading sprite of each row); 'h' = laid out side by side.
PANELS = {
    'ryusoul': ((908, 900, 1257, 982), 22, 'h'),
    'boon':    ((972, 828, 1430, 892), 20, 'h'),
    'gozyu':   ((966, 734, 1360, 834), 62, 'h'),
    # Mega's rows don't separate on their own -- the panel has faint dividers, so the row
    # bands merge into one. His rows are evenly spaced, so name them outright.
    'mega':    ([(176, 60, 226, 110), (176, 112, 226, 153), (176, 155, 226, 199),
                 (176, 201, 226, 246), (176, 248, 226, 293), (176, 295, 226, 341)], 26, 'list'),
    'time':    ((1010, 862, 1272, 958), 26, 'h'),  # 12. ALL RANGERS (IDLE)
    'racer':   ((1190, 866, 1502, 958), 26, 'h'),  # 12. TEAM PORTRAITS (IDLE)
    # 15. COLOR VARIANTS (OTHER GEKIRANGERS): GekiRed / GekiBlue / GekiYellow runs.
    # Purple suit vs silver trim -- trim is neutral, so the window can breathe.
    'geki':    ((130, 1102, 1015, 1160), 40, 'h'),
    # 8. COLOR SKINS: two stacked sub-rows of idle pairs, so name the boxes outright.
    'gored':   ([(1271, 478, 1379, 527), (1401, 478, 1511, 527), (1140, 680, 1252, 730),
                 (1271, 680, 1379, 730), (1401, 680, 1511, 730)], 24, 'list'),
}
SAT_MIN = 0.28
HUE_WIN_MAX = 45.0      # +/- degrees around the base suit hue that counts as "the suit"
CHROMA_MIN = 0.32       # below this share of coloured pixels, the alt is a greyscale skin


def hue_window(rgb, mask, suit_hue):
    """How far from the suit hue we can recolour before hitting a different material.

    GozyuWolf is gold armour over red underlayers, only ~37 degrees apart. A fixed +/-45
    window recolours his reds along with his gold and the sprite falls apart. So measure
    where the next material actually starts and stop short of it."""
    h, s, l = to_hsl(rgb.astype(float))
    m = mask & (s >= SAT_MIN) & (l > 0.08) & (l < 0.92)
    if m.sum() < 30:
        return HUE_WIN_MAX
    hist, edges = np.histogram(h[m], bins=36, range=(0, 360), weights=s[m])
    hist = hist / max(1e-6, hist.sum())
    centres = (edges[:-1] + edges[1:]) / 2
    others = [(abs(((c - suit_hue + 180) % 360) - 180), w)
              for c, w in zip(centres, hist) if w > 0.05]
    gaps = [d for d, w in others if d > 20]              # a genuinely separate material
    if not gaps:
        return HUE_WIN_MAX
    return float(max(12.0, min(HUE_WIN_MAX, min(gaps) * 0.55)))


def name_for(hue, lit):
    """Name a skin from its own colour, rather than trusting a hardcoded list."""
    if hue is None:
        return 'BLACK' if lit < 0 else 'SILVER'
    h = hue % 360
    for lo, hi, n in [(345, 360, 'RED'), (0, 16, 'RED'), (16, 45, 'ORANGE'), (45, 70, 'GOLD'),
                      (70, 160, 'GREEN'), (160, 200, 'CYAN'), (200, 260, 'BLUE'),
                      (260, 300, 'PURPLE'), (300, 345, 'PINK')]:
        if lo <= h < hi:
            return n
    return 'ALT'


def to_hsl(rgb):
    r, g, b = rgb[..., 0] / 255., rgb[..., 1] / 255., rgb[..., 2] / 255.
    mx = np.max(rgb, -1) / 255.
    mn = np.min(rgb, -1) / 255.
    d = mx - mn
    l = (mx + mn) / 2
    s = np.where(d < 1e-6, 0, d / np.maximum(1e-6, 1 - np.abs(2 * l - 1)))
    h = np.zeros_like(l)
    nz = d > 1e-6
    i = nz & (mx == r); h[i] = ((g[i] - b[i]) / d[i]) % 6
    i = nz & (mx == g); h[i] = (b[i] - r[i]) / d[i] + 2
    i = nz & (mx == b); h[i] = (r[i] - g[i]) / d[i] + 4
    return (h * 60) % 360, s, l


def circ_mean(h, w):
    x = (w * np.cos(np.deg2rad(h))).sum()
    y = (w * np.sin(np.deg2rad(h))).sum()
    return float(np.rad2deg(np.arctan2(y, x)) % 360)


def suit_stats(rgb, mask):
    """Hue / sat / lightness of the dominant chromatic material in a sprite.

    The chroma *share* matters, not the raw count: on a BLACK or SILVER skin the suit
    desaturates but the gold trim doesn't, so the trim would otherwise win the vote and
    the skin would come out gold. If most of the body has lost its colour, it's a
    greyscale skin -- report that instead of chasing the leftover trim."""
    h, s, l = to_hsl(rgb.astype(float))
    body = mask & (l > 0.06) & (l < 0.95)
    m = body & (s >= SAT_MIN) & (l > 0.08) & (l < 0.92)
    share = m.sum() / max(1, body.sum())
    if m.sum() < 30 or share < CHROMA_MIN:
        # Greyscale skin. Measure only the pixels that actually lost their colour --
        # averaging the whole body drags in the white chest and gold trim and lands on
        # a muddy mid-brown instead of a real black or silver.
        grey = body & (s < SAT_MIN) & (l > 0.05) & (l < 0.92)
        if grey.sum() < 20:
            grey = body
        return None, float(s[grey].mean()), float(l[grey].mean())
    hh, ss, ll = h[m], s[m], l[m]
    hist, edges = np.histogram(hh, bins=36, range=(0, 360), weights=ss)
    pk = int(np.argmax(hist))
    centre = (edges[pk] + edges[pk + 1]) / 2
    sel = np.abs(((hh - centre + 180) % 360) - 180) <= 25
    if sel.sum() < 20:
        sel = np.ones_like(hh, bool)
    return circ_mean(hh[sel], ss[sel]), float(ss[sel].mean()), float(ll[sel].mean())


def sprites_in_panel(L, box, min_h=25, axis='h'):
    x0, y0, x1, y1 = box
    sub = L[y0:y1, x0:x1] > 30
    if axis == 'v':
        # stacked rows: split on rows, keep the first sprite of each
        sub[sub.mean(axis=1) > 0.65, :] = False
        rows = sub.any(axis=1)
        out, s2 = [], None
        for i, v in enumerate(rows):
            if v and s2 is None:
                s2 = i
            if not v and s2 is not None:
                if i - s2 >= min_h:
                    band = sub[s2:i]
                    xs = np.where(band.any(axis=0))[0]
                    if len(xs):
                        out.append((x0 + xs[0], y0 + s2, x0 + xs[-1] + 1, y0 + i))
                s2 = None
        if s2 is not None and len(rows) - s2 >= min_h:
            band = sub[s2:]
            xs = np.where(band.any(axis=0))[0]
            if len(xs):
                out.append((x0 + xs[0], y0 + s2, x0 + xs[-1] + 1, y0 + len(rows)))
        return out
    # The panels have a drawn border. A border line is bright across nearly the whole
    # width/height, which would otherwise glue every sprite into one run -- drop those.
    sub[sub.mean(axis=1) > 0.65, :] = False
    sub[:, sub.mean(axis=0) > 0.65] = False
    cols = sub.any(axis=0)
    runs, s = [], None
    for i, v in enumerate(cols):
        if v and s is None:
            s = i
        if not v and s is not None:
            if i - s > 6:
                runs.append((s, i))
            s = None
    if s is not None:
        runs.append((s, len(cols)))
    out = []
    for cx0, cx1 in runs:
        m = sub[:, cx0:cx1]
        ys = np.where(m.any(axis=1))[0]
        if not len(ys) or ys[-1] - ys[0] < min_h:
            continue
        out.append((x0 + cx0, y0 + ys[0], x0 + cx1, y0 + ys[-1] + 1))
    return out


def recolour(img, t):
    """Apply a transform to an RGBA image (previews only; the game does this in JS)."""
    a = np.array(img).astype(float)
    rgb, al = a[..., :3], a[..., 3]
    h, s, l = to_hsl(rgb)
    if t['hueTo'] is None:
        sel = (al > 8) & (s >= SAT_MIN)
        h2 = h
    else:
        d = np.abs(((h - t['hueFrom'] + 180) % 360) - 180)
        sel = (al > 8) & (s >= SAT_MIN) & (d <= t['win'])
        h2 = np.where(sel, (h + t['hueShift']) % 360, h)
    s2 = np.where(sel, np.clip(s * t['satMul'], 0, 1), s)
    l2 = np.where(sel, np.clip(l + t['litAdd'], 0, 1), l)
    c = (1 - np.abs(2 * l2 - 1)) * s2
    x = c * (1 - np.abs(((h2 / 60) % 2) - 1))
    m = l2 - c / 2
    z = np.zeros_like(c)
    hi = (h2 / 60).astype(int) % 6
    conds = [hi == 0, hi == 1, hi == 2, hi == 3, hi == 4, hi == 5]
    r = np.select(conds, [c, x, z, z, x, c])
    g = np.select(conds, [x, c, c, x, z, z])
    b = np.select(conds, [z, z, x, c, c, x])
    out = np.dstack([(r + m) * 255, (g + m) * 255, (b + m) * 255, al])
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'RGBA')


result = {}
for cid, (box, win_override, axis) in PANELS.items():
    if SHEET_FOR[cid] is None or not Path(SHEET_FOR[cid]).exists():
        print(f'{cid}: reference sheet missing, skipped'); continue
    orig = np.array(Image.open(SHEET_FOR[cid]).convert('RGB')).astype(int)
    L = 0.299 * orig[..., 0] + 0.587 * orig[..., 1] + 0.114 * orig[..., 2]

    sheet = Image.open(ROOT / f'assets/{cid}/sheet.png').convert('RGBA')
    sa = np.array(sheet)
    bh, bs, bl = suit_stats(sa[..., :3].astype(float), sa[..., 3] > 8)
    win = win_override if win_override else hue_window(sa[..., :3], sa[..., 3] > 8, bh)

    alts, previews = [], [sheet]
    found = box if axis == 'list' else sprites_in_panel(L, box, axis=axis)
    for i, (sx0, sy0, sx1, sy1) in enumerate(found):
        rgb = orig[sy0:sy1, sx0:sx1].astype(float)
        msk = L[sy0:sy1, sx0:sx1] > 30
        ah, asat, alit = suit_stats(rgb, msk)
        # some panels lead with the base colour -- that's not an alt, skip it
        shift = 0.0 if ah is None else (ah - bh) % 360
        if ah is not None and (shift < 14 or shift > 346) and 0.85 <= asat / max(0.05, bs) <= 1.15 \
           and abs(alit - bl) < 0.06:
            continue
        t = {
            'name': name_for(ah, alit - bl),
            'hueFrom': round(bh, 1),
            'win': round(win, 1),
            'hueTo': None if ah is None else round(ah, 1),
            'hueShift': 0.0 if ah is None else round((ah - bh) % 360, 1),
            'satMul': round(float(min(2.5, asat / max(0.05, bs))
                                  if ah is not None else min(0.18, asat / max(0.05, bs))), 3),
            'litAdd': round(float(np.clip(alit - bl, -0.20, 0.20)), 3),
        }
        alts.append(t)
        previews.append(recolour(sheet, t))

    # de-duplicate skins that landed on effectively the same colour
    seen, uniq = set(), []
    for t in alts:
        k = t['name']
        if k in seen:
            continue
        seen.add(k)
        uniq.append(t)
    alts = uniq
    previews = [sheet] + [recolour(sheet, t) for t in alts]
    result[cid] = {'baseHue': round(bh, 1), 'alts': alts}
    print(f"{cid:<8} base suit: hue {bh:.0f}deg  sat {bs:.2f}  lit {bl:.2f}  recolour window +/-{win:.0f}deg")
    for t in alts:
        tgt = 'greyscale' if t['hueTo'] is None else f"hue {t['hueTo']:>5.0f}deg (shift {t['hueShift']:+6.0f})"
        print(f"         {t['name']:<7} -> {tgt}  sat x{t['satMul']:.2f}  lit {t['litAdd']:+.2f}")

    atl = json.loads((ROOT / f'assets/{cid}/atlas.json').read_text())
    f = atl['anims']['idle'][0]
    cells = [p.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h'])) for p in previews]
    CW, CH = f['w'] + 14, f['h'] + 10
    out = Image.new('RGBA', (CW * len(cells), CH), (40, 40, 50, 255))
    for j, c in enumerate(cells):
        out.alpha_composite(c, (j * CW + 7, 5))
    out.resize((out.width * 3, out.height * 3), Image.NEAREST).save(f'/home/claude/pal_out_{cid}.png')

(ROOT / 'palettes.json').write_text(json.dumps(result))
print('\nwrote palettes.json (base sprite is the leftmost cell in each preview)')

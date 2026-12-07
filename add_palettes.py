#!/usr/bin/env python3
"""
Add alternate-colour skins for GokaiRed and DekaRed, MERGING into palettes.json.

Why this is not just another entry in extract_palettes.py's PANELS dict:

  * extract_palettes.py REPLACES palettes.json with only the characters in its
    PANELS dict. PANELS has 8 entries; palettes.json currently has 19. Running it
    today would silently drop the other 11 (shinken, hurricane, gozyuw, deka,
    shishi, don, donr, lupin, patren, magired, boukenred). This script reads the
    file, adds two keys, and writes it back.
  * It also has no `if __name__ == '__main__'` guard, so importing it to reuse the
    colour maths would run that destructive pipeline as a side effect. The handful
    of pure functions below are therefore copied from it deliberately. They must
    stay in step with the originals -- and with applySkin() in game.js, which is
    the third copy of the same transform.

Where the colours come from:

  GOKAIRED  row 24 of `gokaired v1.png` is the teammate palette row: Joe (blue) at
            figure 0, Don (green) at 1-2, Luka (yellow) at 3, and a near-black pair
            at 4-5 that carries only 8 saturated pixels between them -- not a
            usable hue, so it is skipped. There is no Ahim/pink palette on this
            sheet, which is why GokaiRed gets three alts and not four.

  DEKARED   has no palette art anywhere. Per the request his alternates are "the
            same" as GokaiRed's, so the measured TARGET colours are reused and
            re-based onto his own suit: satMul and litAdd are recomputed against
            DekaRed's base so each skin lands on the same absolute colour rather
            than the same relative shift. His red sits at a different hue and
            saturation from GokaiRed's, so copying the shifts verbatim would miss.

Usage:
  python add_palettes.py                # measure, merge, report
  python add_palettes.py --dry          # measure and report, write nothing
"""
import json
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ROOT)

SAT_MIN = 0.28
HUE_WIN_MAX = 45.0
CHROMA_MIN = 0.32

# ---- colour maths, copied from extract_palettes.py (see module docstring) ----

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
    h, s, l = to_hsl(rgb.astype(float))
    body = mask & (l > 0.06) & (l < 0.95)
    m = body & (s >= SAT_MIN) & (l > 0.08) & (l < 0.92)
    share = m.sum() / max(1, body.sum())
    if m.sum() < 30 or share < CHROMA_MIN:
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

def hue_window(rgb, mask, suit_hue):
    h, s, l = to_hsl(rgb.astype(float))
    m = mask & (s >= SAT_MIN) & (l > 0.08) & (l < 0.92)
    if m.sum() < 30:
        return HUE_WIN_MAX
    hist, edges = np.histogram(h[m], bins=36, range=(0, 360), weights=s[m])
    hist = hist / max(1e-6, hist.sum())
    centres = (edges[:-1] + edges[1:]) / 2
    others = [(abs(((c - suit_hue + 180) % 360) - 180), w)
              for c, w in zip(centres, hist) if w > 0.05]
    gaps = [d for d, w in others if d > 20]
    if not gaps:
        return HUE_WIN_MAX
    return float(max(12.0, min(HUE_WIN_MAX, min(gaps) * 0.55)))

def name_for(hue, lit):
    if hue is None:
        return 'BLACK' if lit < 0.4 else 'SILVER'
    h = hue % 360
    for lo, hi, n in [(345, 360, 'RED'), (0, 16, 'RED'), (16, 45, 'ORANGE'), (45, 70, 'GOLD'),
                      (70, 160, 'GREEN'), (160, 200, 'CYAN'), (200, 260, 'BLUE'),
                      (260, 300, 'PURPLE'), (300, 345, 'PINK')]:
        if lo <= h < hi:
            return n
    return 'ALT'

# ---- sources ----

def stats_of(im):
    a = np.array(im.convert('RGBA'))
    rgb, al = a[..., :3], a[..., 3]
    mask = al > 24
    hue, sat, lit = suit_stats(rgb, mask)
    win = hue_window(rgb, mask, hue) if hue is not None else HUE_WIN_MAX
    return hue, sat, lit, win

def atlas_frame(cid, anim='idle', idx=0):
    """One frame out of a packed atlas, as its own image."""
    d = os.path.join(ROOT, 'assets', cid)
    at = json.load(open(os.path.join(d, 'atlas.json'), encoding='utf-8'))
    f = at['anims'][anim][idx]
    sheet = Image.open(os.path.join(d, 'sheet.png')).convert('RGBA')
    return sheet.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))

def build_alt(name, base, tgt):
    """A transform taking `base`'s suit to `tgt`'s colour."""
    bh, bs, bl, bwin = base
    th, ts, tl, _ = tgt
    return {
        'name': name,
        'hueFrom': round(bh, 1),
        'win': round(bwin, 1),
        'hueTo': None if th is None else round(th, 1),
        # Keep the shift in [0, 360). All 65 pre-existing alts do, and applySkin()
        # in game.js applies it as `(h + hueShift) % 360` -- JS keeps the sign of the
        # dividend, so a negative shift on a low hue yields a NEGATIVE hue and then a
        # malformed colour like "#c321-9". GokaiRed's #d02020 has g == b, so its hue
        # is exactly 0 and it hit this immediately. numpy's % is always non-negative,
        # which is why the Python preview rendered these correctly and the game did not.
        'hueShift': 0.0 if th is None else round((th - bh) % 360, 1),
        'satMul': round(ts / max(1e-3, bs), 3),
        'litAdd': round(tl - bl, 3),
    }

def main():
    dry = '--dry' in sys.argv
    from slice_gokaired import segment

    sheet_path = os.path.join(ROOT, '..', 'gokaired v1.png')
    grid, _, _ = segment(sheet_path)

    # GokaiRed's own suit, measured off an idle pose on his own sheet
    gk_base = stats_of(grid[0][0])
    # Row 24: Joe (blue) 0, Don (green) 1, Luka (yellow) 3. 4-5 are the near-black
    # pair -- no usable hue, skipped. No Ahim/pink palette exists on this sheet.
    #
    # The skin is named for the team member, not by name_for(). Luka's suit measures
    # at hue 50, which name_for() buckets as GOLD -- true of the pixels and wrong for
    # a Gokaiger. These map onto real Dekarangers too (Hoji / Sen / Jasmine), so one
    # set of labels is correct for both fighters.
    TEAM = [(0, 'Joe', 'BLUE'), (1, 'Don', 'GREEN'), (3, 'Luka', 'YELLOW')]
    targets = []
    for fig, who, label in TEAM:
        t = stats_of(grid[24][fig])
        targets.append((who, label, t))

    print(f"gokaired base suit: hue {gk_base[0]:.0f}deg  sat {gk_base[1]:.2f}  "
          f"lit {gk_base[2]:.2f}  window +/-{gk_base[3]:.0f}deg")

    gk_alts = []
    for who, label, t in targets:
        alt = build_alt(label, gk_base, t)
        gk_alts.append(alt)
        auto = name_for(t[0], t[2])
        note = '' if auto == label else f'  (hue reads {auto})'
        print(f"  {who:<5} -> {label:<7} hue {t[0]:>5.0f}deg (shift {alt['hueShift']:+6.1f})  "
              f"sat x{alt['satMul']:.2f}  lit {alt['litAdd']:+.3f}{note}")

    # DekaRed -- same target colours, re-based onto his own suit
    dk_base = stats_of(atlas_frame('deka'))
    print(f"\ndeka base suit:     hue {dk_base[0]:.0f}deg  sat {dk_base[1]:.2f}  "
          f"lit {dk_base[2]:.2f}  window +/-{dk_base[3]:.0f}deg")
    dk_alts = []
    for (who, label, t), gk in zip(targets, gk_alts):
        alt = build_alt(label, dk_base, t)
        dk_alts.append(alt)
        print(f"  {gk['name']:<7} -> hue {t[0]:>5.0f}deg (shift {alt['hueShift']:+6.1f})  "
              f"sat x{alt['satMul']:.2f}  lit {alt['litAdd']:+.3f}")

    path = os.path.join(ROOT, 'palettes.json')
    pal = json.load(open(path, encoding='utf-8'))
    before = len(pal)
    pal['gokaired'] = {'baseHue': round(gk_base[0], 1), 'alts': gk_alts}
    pal['deka'] = {'baseHue': round(dk_base[0], 1), 'alts': dk_alts}
    if dry:
        print(f"\n--dry: would write {len(pal)} entries (was {before}), nothing changed")
        return
    with open(path, 'w', encoding='utf-8', newline='\n') as fh:
        json.dump(pal, fh)
    print(f"\nwrote palettes.json -- {len(pal)} entries (was {before}), "
          f"gokaired {len(gk_alts)} alts, deka {len(dk_alts)} alts")

if __name__ == '__main__':
    main()

"""Derive alt-skin transforms by measuring the sheet's own TEAM PALETTE row.

Both the MagiRed and BoukenRed sheets draw their team in a reference row. That is
better evidence than a guessed hue rotation: sample the suit colour of each
teammate, compare it to the red base, and emit the hue/sat/lit transform the
engine's applySkin already understands.

The suit is picked out as the dominant saturated mid-lightness colour, so gold
trim, white boots and the black visor don't drag the measurement around.
"""
import colorsys
import numpy as np
import lp_seg

def suit(im, satmin=0.30, lo=0.10, hi=0.86):
    a = np.array(im)
    m = a[..., 3] > 190
    px = a[m][:, :3].astype(float) / 255.0
    hs, ss, ls = [], [], []
    for r, g, b in px:
        h, l, s = colorsys.rgb_to_hls(r, g, b)
        if s < satmin or not (lo < l < hi): continue
        # chroma despill leaves a dark h~300 fringe on every outline; it is an
        # artefact of the key, not a suit colour, and it out-votes real pixels on
        # the darker teammates
        if 288 <= h * 360 <= 312 and s < 0.45 and l < 0.16: continue
        hs.append(h * 360); ss.append(s); ls.append(l)
    if len(hs) < 40: return None
    hs = np.array(hs)
    # circular mode over a 24-bin histogram, then the mean of that bin's members
    hist, edges = np.histogram(hs, bins=24, range=(0, 360))
    k = int(hist.argmax())
    sel = (hs >= edges[k]) & (hs < edges[k + 1])
    return dict(h=float(np.median(hs[sel])), s=float(np.median(np.array(ss)[sel])),
                l=float(np.median(np.array(ls)[sel])), n=int(sel.sum()))

def mono(im, satmax=0.22):
    """For an unsaturated teammate (black), report lightness only."""
    a = np.array(im); m = a[..., 3] > 190
    px = a[m][:, :3].astype(float) / 255.0
    ls = []
    for r, g, b in px:
        h, l, s = colorsys.rgb_to_hls(r, g, b)
        if s <= satmax and 0.03 < l < 0.80: ls.append(l)
    return float(np.median(ls)) if len(ls) > 30 else None

def measure(name, row, groups):
    out = {}
    for label, idxs in groups.items():
        best = None
        for i in idxs:
            im = lp_seg.cell_grid(name, row, i)
            if im is None: continue
            s = suit(im)
            if s and (best is None or s['n'] > best['n']): best = s
        out[label] = best
    return out

def transform(base, alt, name, win=26):
    """Emit a palettes.json alt entry taking `base` to `alt`."""
    if alt is None:
        return None
    return {"name": name, "hueFrom": round(base['h'], 1), "win": win,
            "hueTo": round(alt['h'], 1),
            "hueShift": round((alt['h'] - base['h']) % 360, 1),
            "satMul": round(alt['s'] / max(base['s'], 1e-3), 3),
            "litAdd": round(alt['l'] - base['l'], 3)}

def dark(base, name, lit, win=26):
    """A black teammate is a desaturation, not a rotation."""
    return {"name": name, "hueFrom": round(base['h'], 1), "win": win,
            "hueTo": None, "hueShift": 0.0,
            "satMul": 0.12, "litAdd": round(lit - base['l'], 3)}

"""Wipe the chrome (label column, header, white row separators, dead right margin)
off a reference sheet so the generic slicer only ever sees sprite art on magenta."""
import numpy as np
from PIL import Image
import lp_geom, slice_grid as SG

def prepped(name, pad=4):
    """Returns (image, tight row bands, columns, key colour).

    The four sheets do not share one magenta -- lupin-red-1 keys on (240,12,228),
    the others on (240,0,240) or (228,0,240). Repainting the chrome with a fixed
    #FF00FF put the real background 27 away from the key, so every pixel read as
    content and gap segmentation found no gaps at all. Read the key off the sheet
    and paint with that."""
    path, rows, cols = lp_geom.geom(name)
    a = np.array(Image.open(path).convert('RGB'))
    MAG = tuple(int(v) for v in SG.detect_bg(a.astype(int)))
    H, W = a.shape[:2]
    a[:, :cols[0]+2] = MAG
    a[:, cols[-1]-1:] = MAG
    a[:rows[0][0]] = MAG
    a[rows[-1][1]:] = MAG
    for i in range(len(rows) - 1):
        y = rows[i][1]
        a[max(0, y - pad):min(H, rows[i+1][0] + pad)] = MAG
    if lp_geom.has_gridlines(name):
        _strip_gridlines(a, rows, cols, MAG)
    if lp_geom.has_captions(name):
        _strip_captions(a, rows, cols, MAG)
    tight = [(y0 + pad, y1 - pad) for (y0, y1) in rows]
    return Image.fromarray(a), tight, cols, MAG


def _strip_captions(a, rows, cols, MAG):
    """The ShiShi sheets caption each move inside the sprite area -- "REGULUS CRUSH
    (BASE)" and so on, in small white type across the top of the row. Segmentation
    reads that as content and welds it onto whatever pose sits under it.

    Every glyph is its own blob: near-white, no more than 13px tall and 16px wide,
    sitting in the upper third of the band. A sprite's white highlights never
    qualify, because they belong to the one big figure blob rather than standing
    free. The glyphs carry a dark outline that is not itself white, so the mask is
    grown a little and the dark pixels inside it go too -- but only within the
    caption's own scanlines, or artwork below it gets punched out.
    """
    from scipy import ndimage
    for (y0, y1) in rows:
        sub = a[y0:y1, cols[0]:cols[-1]]
        white = (sub.min(2) > 178)
        lb, n = ndimage.label(white)
        if not n: continue
        H = y1 - y0
        mask = np.zeros(white.shape, bool)
        for i in range(1, n + 1):
            ys, xs = np.where(lb == i)
            if ys.max() - ys.min() > 13 or xs.max() - xs.min() > 16: continue
            if ys.mean() > H * 0.40: continue
            mask[ys, xs] = True
        if not mask.any(): continue
        ys_all = np.where(mask.any(1))[0]
        band = np.zeros(mask.shape, bool)
        band[max(0, ys_all.min() - 2):ys_all.max() + 3] = True
        halo = ndimage.binary_dilation(mask, np.ones((5, 5))) & band
        dark = sub.max(2) < 110
        sub[mask | (halo & dark)] = MAG


def _strip_gridlines(a, rows, cols, MAG):
    """MagiRed and BoukenRed draw their 16-column grid in a *lighter magenta* than
    the chroma key -- (244,16,246) against a (228,0,228) background.

    That is only ~20 away from the key, which is exactly the alpha threshold, so
    the lines flickered in and out of being "content" column by column. They then
    bridged every pose to its neighbour and no gap could be found anywhere.

    Snapping the whole magenta family to the exact key colour removes them
    outright, and it is safe by the project's own measurement: sprite colours on
    these sheets never come within 94 of magenta, so nothing real is touched.
    """
    r, g, b = a[:, :, 0].astype(int), a[:, :, 1].astype(int), a[:, :, 2].astype(int)
    keyish = (r > 150) & (b > 150) & (g < 100) & (abs(r - b) < 60)
    # the rules are drawn as a *washed-out* magenta -- (254,146,253) and paler --
    # so they are neither saturated enough for the test above nor white enough for
    # the pale-scanline test below. What identifies them is that red and blue stay
    # locked together while green sits well under both, which no sprite colour on
    # these sheets does: white boots have all three equal, gold has red over blue.
    wash = (r > 200) & (b > 200) & (abs(r - b) < 25) & (g < np.minimum(r, b) - 38)
    a[keyish | wash] = MAG
    # the horizontal rules between rows are drawn in white, not magenta, and sit
    # inside the band rather than between bands -- wipe any near-white scanline
    # that runs most of the sheet's width
    x0, x1 = cols[0], cols[-1]
    for (y0, y1) in rows:
        sub = a[y0:y1, x0:x1]
        pale = (sub.min(2) > 150) & (sub.max(2) - sub.min(2) < 50)
        # the horizontal rules are drawn per cell, not across the whole sheet, so a
        # full-width test misses them. A rule is a scanline that is mostly pale over
        # a long stretch and no more than 2px thick -- taller than that and it is
        # artwork (a blade, a beam) rather than chrome.
        for y in range(sub.shape[0]):
            if pale[y].mean() <= 0.08: continue
            thin = True
            for dy in (y - 3, y + 3):
                if 0 <= dy < sub.shape[0] and pale[dy].mean() > 0.08: thin = False
            if thin: sub[y, pale[y]] = MAG

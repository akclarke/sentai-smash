"""Segment a Mojikara variant sheet into per-band frames.

The variant sheets are drawn on black, and so are ShinkenRed's trousers -- keying on
luminance alone cuts his shins out and leaves the red boots floating. The base sheet
had the same problem and reslice_shinken.py solved it with a per-column vertical fill;
here the fill is anchored on DEEP-RED pixels only (the suit and the boots), so the
elemental sparkles scattered across every cell can't drag a black bar up the frame.

Frames come out as connected components sorted left to right, exactly like the base
slicer, because the artist did not hold to the numbered column grid on every row.

    python mk_seg.py "../shinken red 2 heart.png"          # contact sheet + index map
"""
import sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from mk_grid import geometry

SCRATCH = (r"C:\Users\mega_\AppData\Local\Temp\claude"
           r"\C--Users-mega--Documents-toku\dafff70e-e4c6-4e8e-ba7d-fd9d6cda9e45\scratchpad")

def lum(a):
    return 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]

def suit_mask(a):
    """ShinkenRed's deep red, and nothing else on the sheet.

    The suit is red with green and blue level with each other; the elemental art is
    not. Without the |g-b| clamp, heart's dark magenta (150,30,70) and thunder's dark
    orange (150,70,10) both read as suit, and anchoring the trouser fill on them
    paints a black bar from a floating effect all the way down to the boots.
    """
    return ((a[..., 0] > 90) & (a[..., 1] < 80) & (a[..., 2] < 80)
            & (np.abs(a[..., 1] - a[..., 2]) <= 26))

MAXGAP = 44              # measured: up to 41px of black between his jacket and his boot
LEG_W = 5                # narrowest run of columns that can honestly be called a leg
NEUTRAL_FLOOR = 15       # above the background, below anything you would call lit
SOFT_LO, SOFT_HI = 20, 62   # luminance ramp the effect halos fade out across
SOLID = 150              # alpha at or above this is real art, not halo

def key_band(rgb):
    """RGB band -> RGBA with the background keyed out and black trousers kept.

    Trousers are recovered by bridging SHORT black gaps between two runs of suit red
    in the same column -- jacket over trousers over boot. Bridging top-to-bottom
    instead (what the base sheet's slicer does) also swallows the gap between a
    floating effect and his feet, which on these sheets is most of the frame.

    Alpha is graded rather than binary. Every effect on these sheets sits in a wide
    dim halo that is still above any sensible black threshold; keyed to solid it
    becomes a visible dark slab around the sprite, so the halo is faded out instead.
    """
    a = rgb.astype(int)
    lm = lum(a)
    alpha = np.clip((lm - SOFT_LO) * 255.0 / (SOFT_HI - SOFT_LO), 0, 255)
    # His trousers and scabbard are dark NEUTRAL grey; every effect on these sheets is
    # strongly coloured even where it is dim. So anything unsaturated and above the
    # background floor is suit, and goes in solid instead of half-faded by the ramp.
    mx, mn = a[..., :3].max(-1), a[..., :3].min(-1)
    sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1), 0)
    alpha[(sat < 0.34) & (lm >= NEUTRAL_FLOOR)] = 255
    red = suit_mask(a)
    bridge = np.zeros(lm.shape, bool)
    for x in np.where(red.sum(0) >= 2)[0]:
        ys = np.where(red[:, x])[0]
        for y0, y1 in zip(ys[:-1], ys[1:]):
            if 1 < y1 - y0 <= MAXGAP:
                bridge[y0:y1 + 1, x] = True
    # A trouser leg is a wide block of bridged columns. A belt stud above a boot in one
    # stray column is not, and left in it draws a black bar down the sprite -- so open
    # the bridge horizontally and keep only what is leg-width.
    bridge = ndimage.binary_opening(bridge, structure=np.ones((1, LEG_W), bool))
    alpha[bridge] = 255
    return np.dstack([a, alpha]).astype(np.uint8)

def comps(keyed, min_px=340, dilate=2, min_w=13, min_h=18):
    """Frames, left to right. Grouping runs on the solid art only -- halos overlap
    across the whole row and would fuse every frame into one blob -- then each
    group is grown back out so its own halo travels with it."""
    solid = keyed[..., 3] >= SOLID
    lab, n = ndimage.label(ndimage.binary_dilation(solid, iterations=dilate))
    out = []
    for j in range(1, n + 1):
        m = (lab == j) & solid
        if m.sum() < min_px:
            continue
        halo = ndimage.binary_dilation(m, iterations=5) & (keyed[..., 3] > 0)
        ys, xs = np.where(halo)
        w, h = xs.max() - xs.min() + 1, ys.max() - ys.min() + 1
        if w < min_w or h < min_h:
            continue
        out.append(dict(m=halo, x0=int(xs.min()), x1=int(xs.max()),
                        y0=int(ys.min()), y1=int(ys.max()),
                        cx=float(np.where(m)[1].mean()), area=int(m.sum())))
    out.sort(key=lambda c: c['cx'])
    return out

def crop(keyed, c):
    a = keyed.copy()
    a[..., 3] = np.where(c['m'], a[..., 3], 0)
    return Image.fromarray(a, 'RGBA').crop((c['x0'], c['y0'], c['x1'] + 1, c['y1'] + 1))

def load(path):
    """-> list of bands, each a list of frame images, left to right."""
    a, bands, x0, x1 = geometry(path)
    out = []
    for (y0, y1) in bands:
        keyed = key_band(a[y0:y1, x0:x1])
        out.append([crop(keyed, c) for c in comps(keyed)])
    return out

def contact(path, name, r0, r1, cw=118, rh=124):
    rows = load(path)[r0:r1 + 1]
    W = 46 + cw * max(len(r) for r in rows)
    m = Image.new('RGBA', (W, rh * len(rows)), (24, 26, 34, 255))
    d = ImageDraw.Draw(m)
    for i, frames in enumerate(rows):
        y = i * rh
        d.line([(0, y), (W, y)], fill=(255, 150, 40))
        d.text((3, y + rh // 2), f'r{r0 + i}', fill=(255, 190, 90))
        for j, f in enumerate(frames):
            f2 = f.copy()
            f2.thumbnail((cw - 8, rh - 18))
            x = 44 + j * cw
            m.paste(f2, (x, y + rh - 4 - f2.height), f2)
            d.rectangle([x, y + 12, x + cw - 8, y + rh - 3], outline=(64, 70, 92))
            d.text((x + 3, y + 2), str(j), fill=(120, 230, 255))
    m.save(f'{SCRATCH}\\{name}.png')
    print(name, m.size, '| frames per row:', [len(r) for r in rows])

if __name__ == '__main__':
    p = sys.argv[1]
    tag = sys.argv[2]
    contact(p, f'{tag}_a', 0, 4)
    contact(p, f'{tag}_b', 5, 9)
    contact(p, f'{tag}_c', 10, 13)

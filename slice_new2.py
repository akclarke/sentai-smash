#!/usr/bin/env python3
"""Slice ShinkenRed (dark free-form panels) and HurricaneRed (light JUS grid) into
game atlases + FX. Whole-figure component capture throughout — no cell truncation."""
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path('/home/claude/work/zip/sentai-smash')
TARGET_H = 86.0

def lum(a): return 0.299*a[...,0]+0.587*a[...,1]+0.114*a[...,2]
def sat(a):
    mx = a[...,:3].max(axis=-1).astype(float); mn = a[...,:3].min(axis=-1).astype(float)
    return np.where(mx > 0, (mx-mn)/np.maximum(mx,1), 0)

def key_dark_bg(im, dark=26):
    """Figures on near-black: border-connected dark = backdrop."""
    a = np.array(im.convert('RGB')).astype(int)
    lab, _ = ndimage.label(lum(a) < dark)
    b = set(lab[0,:]) | set(lab[-1,:]) | set(lab[:,0]) | set(lab[:,-1]); b.discard(0)
    fg = ndimage.binary_fill_holes(~np.isin(lab, list(b)))
    return np.dstack([a, np.where(fg,255,0)]).astype(np.uint8)

def key_light_bg(im):
    """JUS style: light grey backdrop. bg = border-connected (bright AND unsaturated)."""
    a = np.array(im.convert('RGB')).astype(int)
    bg = (lum(a) > 150) & (sat(a) < 0.16)
    lab, _ = ndimage.label(bg)
    b = set(lab[0,:]) | set(lab[-1,:]) | set(lab[:,0]) | set(lab[:,-1]); b.discard(0)
    fg = ndimage.binary_fill_holes(~np.isin(lab, list(b)))
    return np.dstack([a, np.where(fg,255,0)]).astype(np.uint8)

def key_glow_dark(im, lo=16, hi=120):
    a = np.array(im.convert('RGB')).astype(int)
    al = np.clip((lum(a)-lo)/(hi-lo), 0, 1)*255
    return np.dstack([a, al]).astype(np.uint8)

def components(keyed, min_px=110, dilate=3):
    alpha = keyed[...,3] > 30
    d = ndimage.binary_dilation(alpha, iterations=dilate)
    lab, n = ndimage.label(d)
    out = []
    for j in range(1, n+1):
        m = (lab == j) & alpha
        if m.sum() < min_px: continue
        ys, xs = np.where(m)
        out.append({'m':m, 'x0':xs.min(),'x1':xs.max(),'y0':ys.min(),'y1':ys.max(),
                    'cx':xs.mean(), 'area':int(m.sum())})
    out.sort(key=lambda c: c['cx'])
    return out

def crop_comp(keyed, comps):
    """Union the given comps, crop bbox."""
    if not comps: return None
    m = np.zeros(keyed.shape[:2], bool)
    for c in comps: m |= c['m']
    a = keyed.copy(); a[...,3] = np.where(m, a[...,3], 0)
    ys, xs = np.where(m)
    return Image.fromarray(a, 'RGBA').crop((xs.min(), ys.min(), xs.max()+1, ys.max()+1))

def pack(frames, out_dir, fps, hold, scale, maxw=560):
    PAD=2; x,y,rh = PAD,PAD,0
    placed={}
    for anim,fl in frames.items():
        for i,f in enumerate(fl):
            if x+f.width+PAD>maxw: x=PAD; y+=rh+PAD; rh=0
            placed[(anim,i)]=(x,y,f); x+=f.width+PAD; rh=max(rh,f.height)
    H=y+rh+PAD
    sheet=Image.new('RGBA',(maxw,H),(0,0,0,0))
    aj={}
    for (anim,i),(px,py,f) in sorted(placed.items()):
        sheet.paste(f,(px,py),f)
        aj.setdefault(anim,[]).append({'x':px,'y':py,'w':f.width,'h':f.height})
    out_dir.mkdir(exist_ok=True)
    sheet.save(out_dir/'sheet.png')
    json.dump({'image':'sheet.png','scale':scale,'fps':fps,'anims':aj,
               'holdLast':hold,'animScale':{}}, open(out_dir/'atlas.json','w'))
    return sheet.size, sum(len(v) for v in aj.values())

# ================= SHINKENRED =================
SH = Image.open('/home/claude/work/shinken.png').convert('RGB')
def sh_region(box): return key_dark_bg(SH.crop(box)), box

def sh_grab(box, picks, min_px=110, union_all=False):
    keyed,_ = sh_region(box)
    cs = components(keyed, min_px)
    if union_all: return [crop_comp(keyed, cs)]
    return [crop_comp(keyed, [cs[i]]) for i in picks]

def win_grab(box, nwin, drop_text=True):
    """Split the region into nwin equal x-windows; each frame = union of that
    window's non-text components. Window cropping stops cross-panel bleed, and
    the text filter drops the white section labels."""
    keyed,_ = sh_region(box)
    W = keyed.shape[1]
    out = []
    for i in range(nwin):
        x0, x1 = int(i*W/nwin), int((i+1)*W/nwin)
        sub = keyed[:, x0:x1].copy()
        cs = components(sub, 90)
        if drop_text:
            cs = [c for c in cs if not (c['y1']-c['y0'] <= 20 and c['x1']-c['x0'] >= 34)]
        f = crop_comp(sub, cs)
        out.append(f)
    return out

# movement strip: idle/walk/run/turn
mv = sh_grab((8,128,580,222), list(range(0,9)))
# jabs: three windows so jab3's flame thrust can't swallow its neighbours
jab = win_grab((592,30,988,118), 3)
# tilts
ftilt_k,_ = sh_region((595,122,788,228)); ftilt_cs = components(ftilt_k)
dtilt = win_grab((1002,138,1252,228), 1)
# down smash (spinning sheath): 3 ring frames, each = union within thirds
dsm = [f for f in win_grab((8,460,548,548), 3) if f is not None and f.width > 20 and f.height > 30]
print('dsmash frames:', len(dsm))
# aerials: five window-cropped grabs
aerials = win_grab((556,262,1252,452), 5)
# neutral special: caster + fireball frames
ns_k,_ = sh_region((8,582,548,668)); ns_cs = components(ns_k)
shotcast = crop_comp(ns_k, [ns_cs[0]])
# rekka: two figures + slash
rk_k,_ = sh_region((8,700,548,795)); rk_cs = components(rk_k)
rekka = [crop_comp(rk_k, [rk_cs[0]]), crop_comp(rk_k, [rk_cs[1]])]
# spiral (up special) 5 frames
spiral = [f for f in win_grab((8,822,548,912), 5) if f is not None and f.width > 14]
# inscribe pose
ins = sh_grab((8,962,548,1062), [0])
# extra: hurt x2, block, taunt, win
ex_k,_ = sh_region((8,1082,608,1252)); ex_cs = components(ex_k)
hurtA = crop_comp(ex_k, [ex_cs[0]]); hurtB = crop_comp(ex_k, [ex_cs[1]])
blockF = crop_comp(ex_k, [ex_cs[2]])

frames_sh = {
    'idle': mv[0:2], 'walk': mv[2:5], 'run': mv[5:7],
    'jump': [aerials[3]], 'jumpfall': [aerials[0]],
    'hurt': [hurtA, hurtB], 'block': [blockF],
    'light1': [jab[0]], 'light2': [jab[1]], 'light3': [jab[2]],
    'heavy': [crop_comp(ftilt_k, [ftilt_cs[0]])],
    'crouchatk': dtilt,
    'nair': [aerials[0]], 'fair': [aerials[1]], 'bair': [aerials[2]],
    'uair': [aerials[3]], 'dair': [aerials[4]],
    'shotcast': [shotcast], 'rekka': rekka, 'spiral': spiral,
    'inscribe': ins, 'sheath': dsm,
    'attack': [jab[0]],
}
FPS_SH = {'idle':5,'walk':10,'run':12,'jump':8,'jumpfall':8,'hurt':10,'block':6,
          'light1':14,'light2':14,'light3':14,'heavy':12,'crouchatk':13,
          'nair':12,'fair':12,'bair':12,'uair':12,'dair':12,
          'shotcast':10,'rekka':10,'spiral':16,'inscribe':8,'sheath':14,'attack':14}
HOLD_SH = ['jumpfall','block','shotcast','inscribe','heavy','crouchatk']
med = sorted(f.height for f in frames_sh['idle'])[0]
size, n = pack(frames_sh, ROOT/'assets/shinken', FPS_SH, HOLD_SH, TARGET_H/med)
print('shinken atlas', size, n, 'frames, scale', round(TARGET_H/med,3))

def save_fx_dark(name, box, glow=True, pick=None, min_px=110):
    im = SH.crop(box)
    keyed = key_glow_dark(im) if glow else key_dark_bg(im)
    cs = components(keyed, min_px)
    f = crop_comp(keyed, cs if pick is None else [cs[pick]])
    f.save(ROOT/f'assets/fx/{name}.png'); print('fx', name, f.size)

save_fx_dark('shfire', (395,600,548,668))                    # matured fireball
save_fx_dark('rekkaslash', (250,700,548,795))                # the long flame slash
save_fx_dark('shflame1', (688,122,788,228))                  # ftilt flame arc
# kanji glyphs (4 columns of the Mojikara panel)
save_fx_dark('kfire',  (568,480,730,585))
save_fx_dark('kthun',  (742,480,904,585))
save_fx_dark('kheart', (916,480,1078,585))
save_fx_dark('kwar',   (1090,480,1252,585))

# ================= HURRICANERED =================
HU = Image.open('/home/claude/work/hurricane.png').convert('RGB')
X0, Y0, PX, PY = 90.0, 60.0, 84.0, 90.25

def hu_cell(r, c, pad=3):
    x = X0 + c*PX; y = Y0 + r*PY
    return HU.crop((int(x-pad), int(y-pad), int(x+PX+pad), int(y+PY+pad)))

def key_cell(im, tol=42):
    """JUS tile: this cell's own border ring defines the backdrop colour."""
    a = np.array(im.convert('RGB')).astype(int)
    ring = np.concatenate([a[0,:], a[-1,:], a[:,0], a[:,-1]])
    bgc = np.median(ring, axis=0)
    dist = np.abs(a - bgc).sum(axis=-1)
    bg = dist < tol
    lab, _ = ndimage.label(bg)
    b = set(lab[0,:]) | set(lab[-1,:]) | set(lab[:,0]) | set(lab[:,-1]); b.discard(0)
    fg = ndimage.binary_fill_holes(~np.isin(lab, list(b)))
    return np.dstack([a, np.where(fg, 255, 0)]).astype(np.uint8)

def G(r, c, mh=22):
    keyed = key_cell(hu_cell(r, c))
    cs = components(keyed, 90)
    assert cs, f'hurricane r{r}c{c}: empty'
    big = max(cs, key=lambda k: k['area'])
    # keep the big figure plus anything overlapping it vertically (held gun, fx bits)
    grp = [k for k in cs if not (k['x1'] < big['x0']-10 or k['x0'] > big['x1']+10)]
    f = crop_comp(keyed, grp)
    assert f.height >= mh, f'hurricane r{r}c{c}: fragment {f.height}px'
    return f
frames_hu = {
    'idle': [G(0,0),G(0,1),G(0,2),G(0,3)],
    'stockpose': [G(0,4),G(0,5)],
    'walk': [G(1,0),G(1,1),G(1,2)],
    'run': [G(1,4),G(1,5),G(1,6),G(1,7)],
    'jump': [G(5,5)], 'jumpfall': [G(5,7)],
    'hurt': [G(7,0),G(7,1)], 'block': [G(7,4)],
    'light1': [G(2,0)], 'light2': [G(2,2)], 'light3': [G(2,4)],
    'heavy': [G(3,4),G(3,5)],
    'crouchatk': [G(2,6)],
    'nair': [G(5,5)], 'fair': [G(5,6)], 'bair': [G(5,4)],
    'uair': [G(5,3)], 'dair': [G(5,7)],
    'gunfire': [G(3,0),G(3,1),G(3,2)],
    'ballcast': [G(6,0),G(6,1),G(6,2)],
    'stance': [G(4,0)],
    'kstrike': [G(4,5),G(4,6)],
    'spin': [G(5,0),G(5,1),G(5,2),G(5,3)],
    'win': [G(7,6),G(7,7)],
    'attack': [G(2,0)],
}
FPS_HU = {'idle':7,'stockpose':10,'walk':10,'run':13,'jump':8,'jumpfall':8,'hurt':10,'block':6,
          'light1':14,'light2':14,'light3':14,'heavy':12,'crouchatk':13,
          'nair':12,'fair':12,'bair':12,'uair':12,'dair':11,
          'gunfire':12,'ballcast':11,'stance':6,'kstrike':13,'spin':15,'win':7,'attack':14}
HOLD_HU = ['jumpfall','block','stance','kstrike','heavy','gunfire','ballcast']
med = sorted(f.height for f in frames_hu['idle'])[len(frames_hu['idle'])//2]
size, n = pack(frames_hu, ROOT/'assets/hurricane', FPS_HU, HOLD_HU, TARGET_H/med)
print('hurricane atlas', size, n, 'frames, scale', round(TARGET_H/med,3))

def save_fx_light(name, box, min_px=90):
    keyed = key_light_bg(HU.crop(box))
    cs = components(keyed, min_px)
    assert cs, name
    f = crop_comp(keyed, cs)
    f.save(ROOT/f'assets/fx/{name}.png'); print('fx', name, f.size)

save_fx_light('hufire', (1040,350,1150,400))                 # dry gun fireball, mature
save_fx_light('huball', (940,415,1065,505))                  # hurricane ball, mid
save_fx_light('huballbig', (1120,415,1245,505))              # enhanced tornado
save_fx_light('hulog', (1090,780,1205,945))                  # the substitution log
save_fx_light('hulogburst', (1275,780,1425,945))             # log exploding
save_fx_light('huswirl', (833,48,905,110))                   # green wind swirl
print('done')

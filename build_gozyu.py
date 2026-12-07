#!/usr/bin/env python3
"""Build the new GozyuWolf (v3 sheet) as its own character. Animations get FIGURES ONLY;
the wolf-head howl blast and the claw/dagger arcs are pulled out as separate FX sprites,
so no bare-effect cell ever plays as an animation frame."""
import os, json
import numpy as np
from PIL import Image
import importlib.util
spec = importlib.util.spec_from_file_location('seg', 'segment_rows.py')
seg = importlib.util.module_from_spec(spec); spec.loader.exec_module(seg)
grid = seg.segment('refsheets/gozyuwolf2.png')

def is_figure(im):
    """A real figure has a near-full-height dense column (the body). Arcs, streaks and
    projectiles are diagonal/curved with no full-height column."""
    a = np.array(im); m = a[..., 3] > 60
    if m.sum() < 120: return False
    colh = m.sum(0)
    return colh.max() >= im.height * 0.55

def F(r, i): return grid[r][i]

# ---- animations: figures only ----
anims_src = {
 'idle':      [F(0,i) for i in range(6)],
 'walk':      [F(0,i) for i in (6,7,8,9)],
 'run':       [F(0,i) for i in (10,11,12,13)],
 'jumpstart': [F(1,i) for i in (0,1,2)],
 'jump':      [F(1,i) for i in (3,4)],
 'jumpapex':  [F(1,i) for i in (5,6)],
 'jumpfall':  [F(1,i) for i in (7,8)],
 'landing':   [F(1,i) for i in (9,10)],
 'light1':    [F(2,0)],
 'light2':    [F(2,1)],
 'light3':    [F(2,2)],
 'attack':    [F(2,4)],
 'crouchatk': [F(2,5),F(2,6)],
 'heavy':     [F(3,0),F(3,1),F(3,2),F(3,3),F(3,4)],
 'nair':      [F(4,0)],
 'fair':      [F(4,1),F(4,2)],
 'bair':      [F(4,3)],
 'uair':      [F(4,4),F(4,5)],
 'dair':      [F(4,6)],
 'block':     [F(5,0)],
 'hurt':      [F(5,1),F(5,2),F(5,3)],
 'hurtheavy': [F(5,4),F(5,5)],
 'howl':      [F(6,0),F(6,1),F(6,2),F(6,3),F(6,4)],   # neutral special poses
 'rush':      [F(7,0),F(7,1),F(7,2)],                 # side special poses
 'rising':    [F(8,0),F(8,1),F(8,2),F(8,3),F(8,4)],   # up special poses
 'clawslash': [F(9,0),F(9,1),F(9,2),F(9,3)],          # down special poses (2-hit)
}
# drop any non-figure that slipped in (bare arcs/streaks)
for _n in ('rush',):
    if _n in anims_src:
        _out=[]
        for _im in anims_src[_n]: _out+=seg.split_bodies(_im)
        anims_src[_n]=_out
# attack: split then keep only clean single-figure frames
if 'attack' in anims_src:
    _out=[]
    for _im in anims_src['attack']: _out+=seg.split_bodies(_im)
    def _single(im):
        import numpy as np
        a=np.array(im); m=a[...,3]>60
        return m.sum()>=120 and len(seg.split_bodies(im))==1
    anims_src['attack']=[im for im in _out if _single(im)] or _out[:1]
anims = {}
for n, ims in anims_src.items():
    keep = [im for im in ims if is_figure(im)]
    anims[n] = keep if keep else ims[:1]

# ---- FX sprites (separate cells): wolf-head howl blast + claw arcs + mech sigil ----
os.makedirs('assets/fx', exist_ok=True)
def save_fx(im, name): im.save(f'assets/fx/{name}.png')
for k,i in enumerate((5,6,7,8)): save_fx(F(6,i), f'gwhowl{k}')     # growing wolf-head blast
save_fx(F(9,4), 'gwclaw0'); save_fx(F(9,5), 'gwclaw1'); save_fx(F(9,6), 'gwclaw2')
for k in range(4): save_fx(F(10,k), f'gwmark{k}')                  # Tegasword sigil

PAD=2
rows=[(n,ims) for n,ims in anims.items()]
W=max(sum(i.width+PAD for i in ims) for _,ims in rows)+PAD
H=sum(max(i.height for i in ims)+PAD for _,ims in rows)+PAD
sheet=Image.new('RGBA',(W,H),(0,0,0,0)); out={}; y=PAD
for n,ims in rows:
    x=PAD; fr=[]
    for im in ims:
        sheet.paste(im,(x,y),im); fr.append({'x':x,'y':y,'w':im.width,'h':im.height}); x+=im.width+PAD
    out[n]=fr; y+=max(i.height for i in ims)+PAD
fps=json.load(open('rowmaps/standard.json'))['fps'].copy()
fps.update({'howl':10,'rush':11,'rising':10,'clawslash':12})
tall=max(f['h'] for f in out['idle']); scale=round(86.0/tall,4)
os.makedirs('assets/gozyuw', exist_ok=True)
sheet.save('assets/gozyuw/sheet.png')
json.dump({'image':'sheet.png','scale':scale,'fps':fps,'anims':out}, open('assets/gozyuw/atlas.json','w'),indent=1)
print('gozyuw: %d anims, %d frames, scale %.3f, idle %dpx'%(len(out),sum(len(v) for v in out.values()),scale,tall))
print('frame counts:', {n:len(v) for n,v in out.items()})

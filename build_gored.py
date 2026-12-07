#!/usr/bin/env python3
"""Build GO-Red's atlas from figure-segmentation (whole poses), not the fixed column
grid. Row 2's jab chain is fused by connecting sparks, so that one blob is force-split
into three even pieces; everything else comes straight from the segmenter."""
import os, json
import numpy as np
from PIL import Image
import importlib.util
spec = importlib.util.spec_from_file_location('seg', 'segment_rows.py')
seg = importlib.util.module_from_spec(spec); spec.loader.exec_module(seg)

grid = seg.segment('refsheets/gored2.png')

def split_even(im, n):
    a = np.array(im); al = a[..., 3]
    xs = np.where((al > 40).any(0))[0]
    x0, x1 = xs.min(), xs.max()+1
    w = (x1 - x0) / n
    out = []
    for k in range(n):
        cx0, cx1 = int(x0 + w*k), int(x0 + w*(k+1))
        sub = a[:, cx0:cx1]
        sy = np.where((sub[..., 3] > 40).any(1))[0]
        sx = np.where((sub[..., 3] > 40).any(0))[0]
        if len(sy) < 4 or len(sx) < 4: continue
        out.append(Image.fromarray(sub[sy.min():sy.max()+1, sx.min():sx.max()+1], 'RGBA'))
    return out

# row 2: [ready, FUSED-jab-chain(408px), kick+sweep, crouch-sweep]
jabs4 = split_even(grid[2][1], 4)     # 4 spark-fused jab poses
_jb = seg.split_bodies(grid[2][1])    # clean first figure (leftmost, no neighbour arm)
jabs = [_jb[0] if _jb else jabs4[0], jabs4[1], jabs4[2]]  # light1 clean, light2/3 even

def is_figure(im):
    import numpy as np
    a=np.array(im); m=a[...,3]>60
    if m.sum()<120: return False
    return m.sum(0).max() >= im.height*0.55

def F(r, i): return grid[r][i]

anims = {
 'idle':      [F(0,i) for i in range(6)],
 'walk':      [F(0,i) for i in (6,7,8,9)],
 'run':       [F(0,i) for i in (10,11,12,13)],
 'jumpstart': [F(1,i) for i in (0,1,2)],
 'jump':      [F(1,i) for i in (3,4)],
 'jumpapex':  [F(1,i) for i in (5,6)],
 'jumpfall':  [F(1,i) for i in (7,8)],
 'landing':   [F(1,i) for i in (9,10)],
 'light1':    [jabs[0]],
 'light2':    [jabs[1]],
 'light3':    [jabs[2]],
 'attack':    [F(2,2)],                # dash-attack kick+sweep
 'crouchatk': [F(2,3)],
 'heavy':     [F(3,i) for i in (0,1,2,3)],
 'nair':      [F(4,0)],
 'fair':      [F(4,1),F(4,2)],
 'bair':      (lambda b=seg.split_bodies(F(4,1)): [b[1] if len(b)>1 else F(4,3)])(),  # distinct back-air
 'uair':      [F(4,3)],  # upright up-air
 'dair':      [F(4,4),F(4,5)],
 'block':     [F(5,0)],
 'hurt':      [F(5,i) for i in (1,2,3)],
 'hurtheavy': [F(5,i) for i in (4,5,6)],
 'blaster':   [F(6,i) for i in (0,1,2,3,4)],
 'boomer':    [F(7,i) for i in (0,1,2,4,5)],
 'bracejet':  [F(8,i) for i in (0,1,2,3,4,5)],
 'firespin':  [F(9,i) for i in (0,1,2,3)],
}
fps = json.load(open('rowmaps/standard.json'))['fps'].copy()
fps.update({'blaster':10,'boomer':11,'bracejet':10,'firespin':12})

anims={n:([im for im in ims if is_figure(im)] or ims[:1]) for n,ims in anims.items()}
for _n in ('attack','light3'):
    if _n in anims:
        _out=[]
        for _im in anims[_n]: _out+=seg.split_bodies(_im)
        anims[_n]=_out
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
tall=max(f['h'] for f in out['idle']); scale=round(86.0/tall,4)
sheet.save('assets/gored/sheet.png')
json.dump({'image':'sheet.png','scale':scale,'fps':fps,'anims':out},
          open('assets/gored/atlas.json','w'),indent=1)
print('gored: %d anims, %d frames, scale %.3f, idle %dpx'%(len(out),sum(len(v) for v in out.values()),scale,tall))
bad=[(n,f['w'],f['h']) for n,fr in out.items() for f in fr if f['w']<12 or f['h']<14]
print('sliver frames:', bad or 'none')

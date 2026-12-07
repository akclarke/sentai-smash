#!/usr/bin/env python3
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
ROOT=Path('/tmp/work'); SRC=str(ROOT/'refsheets/shishi_v1.png')
BG=np.array([240,0,240]); TARGET_H=86.0
a=np.array(Image.open(SRC).convert('RGB')).astype(int); H,W=a.shape[:2]
D=np.abs(a-BG).max(2)
BANDS=[(135,221),(236,317),(331,425),(439,523),(537,636),(647,751),(758,828),(836,955),(978,1105),(1109,1246)]
XL=100  # skip left label margin

def despill(rgb):
    out=rgb.astype(float).copy(); g=out[...,1]; r=out[...,0]; b=out[...,2]
    spill=(r>g+12)&(b>g+12)
    for c in (0,2):
        ch=out[...,c]; ch[spill]=np.minimum(ch[spill],g[spill]+12)
    return np.clip(out,0,255).astype(np.uint8)

def frames_in(y0,y1,x0=XL,x1=W-4,thr=50,minw=10,minh=14,gap=5):
    L=D[y0:y1,x0:x1]; m=L>thr
    cols=m.any(0)
    runs=[];s=None
    for i,v in enumerate(cols):
        if v and s is None:s=i
        elif not v and s is not None:
            runs.append([s,i]);s=None
    if s is not None:runs.append([s,len(cols)])
    merged=[]
    for r in runs:
        if merged and r[0]-merged[-1][1]<=gap: merged[-1][1]=r[1]
        else: merged.append(r)
    out=[]
    for cx0,cx1 in merged:
        sub=m[:,cx0:cx1]
        ys=np.where(sub.any(1))[0]; xs=np.where(sub.any(0))[0]
        if not len(ys) or (cx1-cx0)<minw or (ys[-1]-ys[0])<minh: continue
        ax0=x0+cx0+xs[0]; ay0=y0+ys[0]; ww=xs[-1]-xs[0]+1; hh=ys[-1]-ys[0]+1
        out.append((int(ax0),int(ay0),int(ww),int(hh)))
    return out

def crop(box):
    ax,ay,w,h=box
    blk=a[ay:ay+h,ax:ax+w]; L=D[ay:ay+h,ax:ax+w]
    al=np.clip((L-50)/28,0,1); al[L<=50]=0
    rgb=despill(blk)
    return Image.fromarray(np.dstack([rgb,(al*255).astype(np.uint8)]),'RGBA')

if '--dump' in sys.argv:
    out=ROOT/'dump_shishi'; out.mkdir(exist_ok=True)
    allrows=[]
    for bi,(y0,y1) in enumerate(BANDS):
        fs=frames_in(y0,y1); allrows.append(fs)
    rowh=[max([b[3] for b in fs]+[14]) for fs in allrows]
    Wc=44+ max(len(fs) for fs in allrows)*84; Hc=sum(h+10 for h in rowh)
    sheet=Image.new('RGBA',(Wc,Hc),(24,24,30,255)); d=ImageDraw.Draw(sheet); y=0
    for bi,fs in enumerate(allrows):
        d.text((3,y+2),str(bi),fill=(255,214,120,255)); x=40
        for ci,box in enumerate(fs):
            d.text((x,y),str(ci),fill=(120,220,255,255))
            im=crop(box); sheet.paste(im,(x,y+10),im); x+=84
        y+=rowh[bi]+10
        print('row',bi,'frames',len(fs),[b[2:] for b in fs])
    sheet.save(out/'contact.png'); print('wrote',out/'contact.png',sheet.size)

def build_atlas():
    # frame boxes per band (recomputed)
    B=[frames_in(y0,y1) for (y0,y1) in BANDS]
    def F(bi,idx):
        fs=B[bi]
        if idx>=len(fs): raise SystemExit(f'band{bi} idx{idx} OOR ({len(fs)})')
        return crop(fs[idx])
    ROWMAP={
      'idle':[(0,0),(0,1),(0,2),(0,3),(0,4),(0,5)],
      'walk':[(0,6),(0,7),(0,8),(0,9)],
      'run':[(0,6),(0,8),(0,10),(0,11)],
      'jumpstart':[(0,3)],'jump':[(0,4),(0,5)],'jumpapex':[(0,5)],'jumpfall':[(0,6)],'landing':[(0,3)],
      'light1':[(1,0),(1,1)],'light2':[(1,2),(1,3)],'light3':[(1,4),(1,5),(1,6)],
      'crouchatk':[(1,6)],
      'heavy':[(2,1),(2,3),(2,5)],
      'nair':[(1,0),(1,1)],'fair':[(2,1),(2,3)],'bair':[(1,2)],'uair':[(2,3)],'dair':[(1,5)],
      'block':[(0,2)],'hurt':[(0,4)],
      'crush':[(3,0),(3,1),(3,3)],        # Regulus Crush (Seiza Blaster aim/fire)
      'impact':[(2,1),(2,3),(2,5)],       # Regulus Impact (Kyu Sword slash)
      'pegasus':[(2,3)],                  # rising recovery pose (wing FX overlaid)
      'taunt':[(9,0)],
    }
    FPS={'idle':6,'walk':8,'run':10,'jumpstart':10,'jump':6,'jumpapex':4,'jumpfall':6,'landing':10,
         'light1':16,'light2':16,'light3':14,'crouchatk':12,'heavy':11,'nair':12,'fair':12,'bair':12,
         'uair':12,'dair':12,'block':6,'hurt':8,'crush':11,'impact':12,'pegasus':10,'taunt':8}
    anims={}
    for name,cells in ROWMAP.items():
        ims=[]
        for (bi,idx) in cells:
            im=F(bi,idx)
            if im is None: raise SystemExit(f'{name} empty {bi},{idx}')
            ims.append(im)
        anims[name]=ims
    base_h=max(im.height for im in anims['idle']); PAD=2
    rows=list(anims.items())
    Wt=max(sum(im.width+PAD for im in ims) for _,ims in rows)+PAD
    Ht=sum(max(im.height for im in ims)+PAD for _,ims in rows)+PAD
    sheet=Image.new('RGBA',(Wt,Ht),(0,0,0,0)); y=PAD; out={}
    for name,ims in rows:
        x=PAD; fr=[]
        for im in ims:
            sheet.paste(im,(x,y),im); fr.append({'x':x,'y':y,'w':im.width,'h':im.height}); x+=im.width+PAD
        out[name]=fr; y+=max(im.height for im in ims)+PAD
    d=ROOT/'assets/shishi'; d.mkdir(parents=True,exist_ok=True)
    sheet.save(d/'sheet.png')
    json.dump({'image':'sheet.png','scale':round(TARGET_H/base_h,4),'fps':FPS,'anims':out},open(d/'atlas.json','w'),indent=1)
    print('shishi atlas',sheet.size,'scale',round(TARGET_H/base_h,4),len(out),'anims',sum(len(v) for v in out.values()),'frames')
    # FX: Regulus orb (proj), star meteor, pegasus wing, crash burst
    fxd=ROOT/'assets/fx'; fxd.mkdir(parents=True,exist_ok=True)
    def savefx(nm, box):
        ax,ay,w,h=box; blk=a[ay:ay+h,ax:ax+w]; L=D[ay:ay+h,ax:ax+w]
        al=np.clip((L-45)/30,0,1); al[L<=45]=0; rgb=despill(blk)
        im=Image.fromarray(np.dstack([rgb,(al*255).astype(np.uint8)]),'RGBA')
        bb=im.getbbox();
        if bb: im=im.crop(bb)
        im.save(fxd/f'{nm}.png'); print('  fx',nm,im.size)
    B3=B[3]; savefx('reguorb', B3[10] if len(B3)>10 else B3[-1])   # red energy sphere
    B6=B[6]; savefx('starmeteor', B6[0])                          # lucky star meteor
    # pegasus rising wing arc: crop directly off band8 (row9) rising-slash region
    savefx('pegwing', (150, 985, 260, 115))
    savefx('crashburst', (360, 1000, 260, 100))

if '--atlas' in sys.argv:
    build_atlas()

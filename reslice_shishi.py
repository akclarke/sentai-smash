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
XL=100

def despill(rgb):
    out=rgb.astype(float).copy(); g=out[...,1]; r=out[...,0]; b=out[...,2]
    spill=(r>g+12)&(b>g+12)
    for c in (0,2):
        ch=out[...,c]; ch[spill]=np.minimum(ch[spill],g[spill]+12)
    return np.clip(out,0,255).astype(np.uint8)

def frames_in(y0,y1,x0=XL,x1=W-4,thr=50,minw=10,minh=14,gap=5):
    L=D[y0:y1,x0:x1]; m=L>thr; cols=m.any(0); runs=[];s=None
    for i,v in enumerate(cols):
        if v and s is None:s=i
        elif not v and s is not None:runs.append([s,i]);s=None
    if s is not None:runs.append([s,len(cols)])
    merged=[]
    for r in runs:
        if merged and r[0]-merged[-1][1]<=gap: merged[-1][1]=r[1]
        else: merged.append(r)
    out=[]
    for cx0,cx1 in merged:
        sub=m[:,cx0:cx1]; ys=np.where(sub.any(1))[0]; xs=np.where(sub.any(0))[0]
        if not len(ys) or (cx1-cx0)<minw or (ys[-1]-ys[0])<minh: continue
        out.append((int(x0+cx0+xs[0]),int(y0+ys[0]),int(xs[-1]-xs[0]+1),int(ys[-1]-ys[0]+1)))
    return out

def rawcrop(box):
    ax,ay,w,h=box; blk=a[ay:ay+h,ax:ax+w]; L=D[ay:ay+h,ax:ax+w]
    al=np.clip((L-50)/28,0,1); al[L<=50]=0
    return Image.fromarray(np.dstack([despill(blk),(al*255).astype(np.uint8)]),'RGBA')

def is_figure(im):
    al=np.array(im)[...,3]>40
    if al.sum()<180: return False
    colf=al.sum(0)/al.shape[0]
    return int((colf>0.42).sum())>=5      # needs a solid torso column-run, not a thin arc

def _sat(rgb):
    mx=rgb.max(-1).astype(float); mn=rgb.min(-1).astype(float)
    return np.where(mx>0,(mx-mn)/np.maximum(mx,1),0)
def clean_figure(im):
    """Keep the ranger (tall, dense, SATURATED component) + attached limbs/sword; drop
    detached arcs, white caption/label text and star sparkles."""
    arr=np.array(im); al=arr[...,3]>40
    sm=_sat(arr[...,:3])
    lbl,n=ndimage.label(al)
    if n<=1:
        bb=im.getbbox(); return im.crop(bb) if bb else im
    comps={}
    for i in range(1,n+1):
        m=lbl==i; ys,xs=np.where(m)
        y0,y1,x0,x1=ys.min(),ys.max(),xs.min(),xs.max()
        sub=al[y0:y1+1,x0:x1+1]; colf=sub.sum(0)/max(1,sub.shape[0])
        msat=float(sm[m].mean())
        comps[i]=dict(y0=y0,y1=y1,x0=x0,x1=x1,h=y1-y0+1,area=len(ys),
                      dense=int((colf>0.42).sum()),sat=msat)
    # score prefers a big, dense, tall AND saturated (red) blob -- so a wide white
    # label ("1. PEGASUS ACTIVATION") loses to the small red ranger beside it.
    def score(i):
        c=comps[i]; s=c['area']+(1500 if c['dense']>=4 else 0)+c['h']*3
        if c['sat']<0.30: s*=0.15         # heavy penalty for desaturated text/FX
        return s
    best=max(comps,key=score)
    b=comps[best]; keep={best}
    for i,c in comps.items():
        if i==best: continue
        near_x = not (c['x1']<b['x0']-6 or c['x0']>b['x1']+6)
        # attach tall neighbours (limb/sword) but never desaturated label text
        if c['h']>0.5*b['h'] and near_x and c['sat']>=0.28: keep.add(i)
    mask=np.isin(lbl,list(keep))
    arr2=arr.copy(); arr2[...,3]=np.where(mask,arr[...,3],0)
    im2=Image.fromarray(arr2,'RGBA'); bb=im2.getbbox()
    return im2.crop(bb) if bb else im2

B=[frames_in(y0,y1) for (y0,y1) in BANDS]
def F(bi,idx,clean=True):
    fs=B[bi]
    if idx>=len(fs): raise SystemExit(f'band{bi} idx{idx} OOR ({len(fs)})')
    im=rawcrop(fs[idx])
    return clean_figure(im) if clean else im

# ---- corrected mapping: every body anim points at a FIGURE cell ----
ROWMAP={
 'idle':[(0,0),(0,1),(0,2)],
 'walk':[(0,6),(0,7),(0,8),(0,9)],
 'run':[(0,10),(0,11),(0,12),(0,6)],
 'jumpstart':[(0,3)],'jump':[(0,4),(0,5)],'jumpapex':[(0,5)],'jumpfall':[(0,6)],'landing':[(0,3)],
 'light1':[(1,1),(1,2)],'light2':[(1,3),(1,4)],'light3':[(1,7),(1,8)],
 'crouchatk':[(1,6)],
 'nair':[(1,5),(1,0)],
 'heavy':[(2,1),(2,3)],
 'fair':[(2,3)],'bair':[(1,8)],'uair':[(2,1)],'dair':[(2,5)],
 'block':[(9,2)],'hurt':[(9,1)],
 'crush':[(3,2),(3,4),(4,1)],
 'impact':[(4,3),(4,5),(2,3)],
 'pegasus':[(7,0),(7,1)],
 'taunt':[(9,0)],
}
FPS={'idle':6,'walk':8,'run':10,'jumpstart':10,'jump':6,'jumpapex':4,'jumpfall':6,'landing':10,
 'light1':16,'light2':16,'light3':14,'crouchatk':12,'nair':12,'heavy':11,'fair':12,'bair':12,
 'uair':12,'dair':12,'block':6,'hurt':8,'crush':11,'impact':12,'pegasus':10,'taunt':8}

def contact():
    anims={}
    for name,cells in ROWMAP.items():
        anims[name]=[F(bi,idx) for (bi,idx) in cells]
    cw=96; rows=list(anims.items())
    maxf=max(len(v) for v in anims.values())
    Wc=70+maxf*cw; Hc=len(rows)*100
    m=Image.new('RGBA',(Wc,Hc),(26,28,36,255)); d=ImageDraw.Draw(m); y=4
    warn=[]
    for name,ims in rows:
        bad=[i for i,im in enumerate(ims) if not is_figure(im)]
        if bad: warn.append(f'{name}: non-figure frames {bad}')
        d.text((3,y+40),name,fill=(255,214,120,255)); x=64
        for im in ims:
            im2=im.copy(); im2.thumbnail((cw-8,88))
            m.paste(im2,(x,y+(90-im2.height)),im2); d.rectangle([x,y,x+cw-8,y+90],outline=(70,74,90,255)); x+=cw
        y+=100
    m.save('/sessions/laughing-youthful-wozniak/mnt/outputs/shishi_reslice.png')
    print('CONTACT saved',m.size)
    for w in warn: print('  WARN',w)
    if not warn: print('  all anim frames pass is_figure()')

if __name__=='__main__':
    contact()

def build_atlas(dest):
    from pathlib import Path as P
    anims={}
    for name,cells in ROWMAP.items():
        ims=[F(bi,idx) for (bi,idx) in cells]
        for im in ims:
            assert is_figure(im), f'{name} produced a non-figure frame'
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
    d=P(dest); d.mkdir(parents=True,exist_ok=True)
    sheet.save(d/'sheet.png')
    json.dump({'image':'sheet.png','scale':round(TARGET_H/base_h,4),'fps':FPS,'anims':out},open(d/'atlas.json','w'),indent=1)
    print('shishi atlas',sheet.size,'scale',round(TARGET_H/base_h,4),len(out),'anims',sum(len(v) for v in out.values()),'frames')

if 'build' in sys.argv:
    build_atlas('/sessions/laughing-youthful-wozniak/mnt/toku/sentai-smash-current/assets/shishi')

import json, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
SH=Image.open('shinken2.png').convert('RGB')
BANDS=[(56,144),(168,260),(284,390),(426,508),(542,611),(634,736),(761,849),(876,957),(985,1067),(1100,1204)]
XL=96; TARGET_H=86.0
def lum(a): return 0.299*a[...,0]+0.587*a[...,1]+0.114*a[...,2]
def satmap(a):
    mx=a[...,:3].max(-1).astype(float); mn=a[...,:3].min(-1).astype(float)
    return np.where(mx>0,(mx-mn)/np.maximum(mx,1),0)
def key_dark(imrgb,dark=26):
    a=np.array(imrgb).astype(int)
    lab,_=ndimage.label(lum(a)<dark)
    b=set(lab[0,:])|set(lab[-1,:])|set(lab[:,0])|set(lab[:,-1]); b.discard(0)
    fg=ndimage.binary_fill_holes(~np.isin(lab,list(b)))
    # BLACK-ON-BLACK LEG FIX: the sheet is black and Shinken's shins are black, so the
    # legs key out as background and orphan the red boots. Per-column vertical fill (called
    # per-band, so bounded): fill each column from its topmost to bottommost figure pixel.
    # A leg column (red thigh on top, red boot at the floor) gets its black shin filled
    # back in; the empty column BETWEEN the two legs has no figure pixels, so it stays a
    # gap -> the two-leg silhouette is preserved.
    Hb=fg.shape[0]; anyc=fg.any(0)
    top=np.where(anyc, fg.argmax(0), Hb)
    bot=np.where(anyc, Hb-1-fg[::-1].argmax(0), -1)
    idx=np.arange(Hb)[:,None]
    fg=fg | ((idx>=top)&(idx<=bot))
    return np.dstack([a,np.where(fg,255,0)]).astype(np.uint8)
def comps(keyed,min_px=300,dilate=1):
    al=keyed[...,3]>30; d=ndimage.binary_dilation(al,iterations=dilate)
    lab,n=ndimage.label(d); out=[]; sm=satmap(keyed[...,:3])
    for j in range(1,n+1):
        m=(lab==j)&al
        if m.sum()<min_px: continue
        ys,xs=np.where(m); w=xs.max()-xs.min()+1; h=ys.max()-ys.min()+1
        if float(sm[m].mean())<0.30 and m.sum()<2600: continue
        if w<14 or h<20: continue
        out.append(dict(m=m,x0=int(xs.min()),x1=int(xs.max()),y0=int(ys.min()),y1=int(ys.max()),cx=xs.mean(),area=int(m.sum())))
    out.sort(key=lambda c:c['cx']); return out
def cropc(keyed,c):
    a=keyed.copy(); a[...,3]=np.where(c['m'],a[...,3],0)
    return Image.fromarray(a,'RGBA').crop((c['x0'],c['y0'],c['x1']+1,c['y1']+1))
BAND=[]
for (y0,y1) in BANDS:
    sub=SH.crop((XL,y0,SH.width,y1)); keyed=key_dark(sub); BAND.append((keyed,comps(keyed)))
def split_wide(im, cellw=72):
    """Even-split a merged multi-figure blob (grid sheet -> figures are ~cellw apart)."""
    import numpy as np
    a=np.array(im); al=a[...,3]>40
    xs=np.where(al.any(0))[0]
    if not len(xs): return [im]
    w=xs.max()-xs.min()+1; n=max(1,round(w/cellw))
    if n<=1: return [im]
    x0=xs.min(); step=w/n; out=[]
    for k in range(n):
        cx0,cx1=int(x0+step*k),int(x0+step*(k+1))
        sub=a[:,cx0:cx1]; sy=np.where((sub[...,3]>40).any(1))[0]; sx=np.where((sub[...,3]>40).any(0))[0]
        if len(sy)<10 or len(sx)<10: continue
        out.append(Image.fromarray(sub[sy.min():sy.max()+1,sx.min():sx.max()+1],'RGBA'))
    return out or [im]
def Fsplit(bi,idx):
    return split_wide(F(bi,idx))
def F(bi,idx):
    keyed,cs=BAND[bi]
    if idx>=len(cs): raise SystemExit(f'R{bi} idx{idx} OOR ({len(cs)})')
    return cropc(keyed,cs[idx])
ROWMAP={
 'idle':[(0,0),(0,1),(0,2),(0,3)],
 'walk':[(0,6),(0,7),(0,8)],
 'run':[(0,9),(0,10),(0,11)],
 'jump':[(1,3)],'jumpfall':[(1,8),(1,9),(1,10)],
 'nair':[(2,0),(2,1)],'fair':[(2,2)],'bair':[(2,5)],'uair':[(2,3)],'dair':[(2,7)],
 'light1':[(3,0)],'light2':[(3,1)],'light3':[(3,3)],'attack':[(3,0)],
 'heavy':[(3,3),(3,4)],'crouchatk':[(3,2)],
 'block':[(4,0),(4,1)],'hurt':[(4,2),(4,3),(4,4)],
 'spiral':[(5,0),(5,1),(5,2),(5,3),(5,4),(5,5)],
 'inscribe':[(6,0),(6,1)],'shotcast':[(6,2),(6,3)],
 'rekka':[(7,0),(7,1),(7,2),(7,3)],
 'sheath':[(8,0),(8,1),(8,2)],
}
FPS={'idle':5,'walk':10,'run':12,'jump':8,'jumpfall':8,'nair':12,'fair':12,'bair':12,'uair':12,'dair':12,
 'light1':14,'light2':14,'light3':14,'attack':14,'heavy':12,'crouchatk':13,'block':6,'hurt':10,
 'spiral':16,'inscribe':8,'shotcast':10,'rekka':10,'sheath':14}
HOLD=['jumpfall','block','shotcast','inscribe','heavy','crouchatk']
anims={n:[F(*c) for c in cells] for n,cells in ROWMAP.items()}
# band3 ground normals merged into a wide blob once legs were restored; even-split it back
_gn=split_wide(F(3,0))            # -> [light1, light2, light3] single figures
if len(_gn)>=3:
    anims['light1']=[_gn[0]]; anims['light2']=[_gn[1]]; anims['light3']=[_gn[2]]; anims['attack']=[_gn[0]]
_h=split_wide(F(3,1))             # the smash/lunge blob -> take a clean single for heavy windup
anims['heavy']=[(_h[-1] if _h else F(3,3)), F(3,4)]

def render():
    cw=100; rows=list(anims.items()); maxf=max(len(v) for v in anims.values())
    W=76+maxf*cw; H=len(rows)*106
    m=Image.new('RGBA',(W,H),(26,28,36,255)); dr=ImageDraw.Draw(m); y=4
    for name,ims in rows:
        dr.text((3,y+42),name,fill=(255,214,120,255)); x=70
        for im in ims:
            im2=im.copy(); im2.thumbnail((cw-8,96))
            m.paste(im2,(x,y+(98-im2.height)),im2); dr.rectangle([x,y,x+cw-8,y+98],outline=(70,74,90,255)); x+=cw
        y+=106
    m.save('/sessions/laughing-youthful-wozniak/mnt/outputs/shinken_new.png'); print('render',m.size)

def build(dest):
    from pathlib import Path
    PAD=2; maxw=560; x=y=PAD; rh=0; placed={}
    for name,ims in anims.items():
        for i,f in enumerate(ims):
            if x+f.width+PAD>maxw: x=PAD; y+=rh+PAD; rh=0
            placed[(name,i)]=(x,y,f); x+=f.width+PAD; rh=max(rh,f.height)
    Ht=y+rh+PAD; sheet=Image.new('RGBA',(maxw,Ht),(0,0,0,0)); aj={}
    for (name,i),(px,py,f) in sorted(placed.items()):
        sheet.paste(f,(px,py),f); aj.setdefault(name,[]).append({'x':px,'y':py,'w':f.width,'h':f.height})
    base_h=max(f.height for f in anims['idle'])
    d=Path(dest); d.mkdir(parents=True,exist_ok=True); sheet.save(d/'sheet.png')
    json.dump({'image':'sheet.png','scale':round(TARGET_H/base_h,4),'fps':FPS,'anims':aj,'holdLast':HOLD,'animScale':{}},open(d/'atlas.json','w'),indent=1)
    print('shinken atlas',sheet.size,'scale',round(TARGET_H/base_h,4),len(aj),'anims',sum(len(v) for v in aj.values()),'frames')

render()
if 'build' in sys.argv:
    build('/sessions/laughing-youthful-wozniak/mnt/toku/sentai-smash-current/assets/shinken')

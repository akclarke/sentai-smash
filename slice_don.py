#!/usr/bin/env python3
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
import slice_grid as SG
ROOT=Path('/tmp/work'); TARGET_H=86.0

SHEETS={
 'momo':{'src':'refsheets/momo_v1.png',
   'rows':[(51,141),(162,242),(262,348),(367,464),(488,572),(593,680),(705,792),(817,906),(923,1042),(1060,1178),(1190,1342)]},
 'robo':{'src':'refsheets/robo_v1.png',
   'rows':[(53,160),(177,306),(339,447),(471,609),(639,745),(758,849),(863,952),(963,1075),(1098,1229),(1247,1365),(1370,1530)]},
}

def load(cid):
    cfg=SHEETS[cid]
    a,lum=SG.load(str(ROOT/cfg['src'])); bg=SG.detect_bg(a)
    _,cols=SG.detect_grid(a,lum,16)
    return a,lum,bg,cols,cfg['rows']

def cell(a,lum,bg,cols,rows,r,c,solo=False):
    y0,y1=rows[r]
    im=SG.cell_image(a,lum,cols[c],y0,cols[c+1],y1,bounds=(cols[0],cols[-1]),bg=bg,solo=solo)
    if im is None:
        im=SG.cell_image(a,lum,cols[c],y0,cols[c+1],y1,bounds=(cols[0],cols[-1]),growx=0.0,growy=0.06,minblob=16,bg=bg)
    return im

if __name__=='__main__':
    cid=sys.argv[1]
    a,lum,bg,cols,rows=load(cid)
    if '--dump' in sys.argv:
        out=ROOT/f'dump_{cid}'; out.mkdir(exist_ok=True)
        cells=[[cell(a,lum,bg,cols,rows,r,c) for c in range(16)] for r in range(len(rows))]
        rowh=[max([im.height for im in row if im]+[12]) for row in cells]
        Wc=44+16*72; Hc=sum(h+8 for h in rowh)
        sheet=Image.new('RGBA',(Wc,Hc),(24,24,30,255)); d=ImageDraw.Draw(sheet); y=0
        for r,row in enumerate(cells):
            d.text((3,y+2),str(r),fill=(255,214,120,255)); x=40
            for c,im in enumerate(row):
                d.text((x,y),str(c),fill=(120,200,255,255))
                if im: sheet.paste(im,(x,y+10),im)
                x+=72
            y+=rowh[r]+8
        sheet.save(out/'contact.png')
        for r,row in enumerate(cells):
            print('r%02d '%r + ''.join('#' if im else '.' for im in row))
        print('wrote',out/'contact.png',sheet.size)

ROWMAPS={
 'momo':{
   'idle':[(0,0),(0,1),(0,2),(0,3),(0,4),(0,5)],'walk':[(0,6),(0,7),(0,8),(0,9)],
   'run':[(0,10),(0,11),(0,12),(0,13),(0,14),(0,15)],
   'jumpstart':[(1,0),(1,1),(1,2)],'jump':[(1,3),(1,4)],'jumpapex':[(1,5),(1,6)],'jumpfall':[(1,7),(1,8),(1,9)],'landing':[(1,10)],
   'light1':[(2,0),(2,1)],'light2':[(2,2),(2,3)],'light3':[(2,4),(2,5),(2,6)],'attack':[(2,7),(2,8),(2,9)],'crouchatk':[(2,10)],
   'heavy':[(3,0),(3,1),(3,2),(3,3),(3,4)],
   'nair':[(4,0),(4,1)],'fair':[(4,2),(4,3)],'bair':[(4,4),(4,5)],'uair':[(4,6),(4,7)],'dair':[(4,8),(4,9)],
   'block':[(5,0),(5,1)],'hurt':[(5,2),(5,3),(5,4)],'hurtheavy':[(5,5),(5,6),(5,7)],
   'inu':[(6,0),(6,1),(6,2),(6,3)],'saru':[(7,0),(7,1),(7,2)],'kiji':[(8,4),(8,6),(8,8)],'oni':[(9,5),(9,6)],
 },
 'robo':{
   'idle':[(0,0),(0,1),(0,2),(0,3),(0,4),(0,5)],'walk':[(0,6),(0,7),(0,8),(0,9)],
   'run':[(0,10),(0,11),(0,12),(0,13),(0,14),(0,15)],
   'jumpstart':[(1,0),(1,1),(1,2)],'jump':[(1,3),(1,4)],'jumpapex':[(1,5),(1,6)],'jumpfall':[(1,7),(1,8)],'landing':[(1,10),(1,11)],
   'light1':[(2,0),(2,1)],'light2':[(2,2),(2,3)],'light3':[(2,4),(2,5)],'attack':[(2,6),(2,7)],'crouchatk':[(2,8)],
   'heavy':[(3,0),(3,1),(3,5),(3,6)],
   'nair':[(4,0),(4,1)],'fair':[(4,1),(4,2)],'bair':[(4,3),(4,4)],'uair':[(4,5)],'dair':[(4,6),(4,7)],
   'block':[(5,0),(5,1)],'hurt':[(5,2),(5,3),(5,4)],'hurtheavy':[(5,5),(5,6),(5,7)],
   'inu':[(6,0),(2,4)],'saru':[(7,0),(7,1),(7,2)],'kiji':[(8,5),(8,6),(8,7)],'oni':[(9,0),(9,1)],
 },
}
FXMAPS={
 'momo':{'inushuriken':(6,13),'sarushock':(7,13),'onishock':(9,12),'robogear':(10,7)},
 'robo':{'inudisc':(6,7),'sarushock2':(7,14),'onishock2':(9,13),'kishin':(10,8)},
}
FPS_BASE={'idle':6,'walk':10,'run':12,'jumpstart':10,'jump':6,'jumpapex':4,'jumpfall':6,'landing':10,
  'light1':16,'light2':16,'light3':14,'attack':14,'crouchatk':12,'heavy':12,'nair':12,'fair':12,'bair':12,'uair':12,'dair':12,
  'block':6,'hurt':8,'hurtheavy':6,'inu':12,'saru':12,'kiji':10,'oni':12}

def build(cid):
    a,lum,bg,cols,rows=load(cid)
    rm=ROWMAPS[cid]; anims={}
    for name,cells in rm.items():
        ims=[]
        for (r,c) in cells:
            im=cell(a,lum,bg,cols,rows,r,c)
            if im is None: raise SystemExit(f'{cid}.{name}: empty r{r}c{c}')
            ims.append(im)
        # drop slivers
        base_guess=max(im.height for im in anims.get('idle',ims)) if 'idle' in anims else max(im.height for im in ims)
        ims=[im for im in ims if im.width>=12 and im.height>=14] or ims
        anims[name]=ims
    base_h=max(im.height for im in anims['idle']); PAD=2
    rowsL=list(anims.items())
    Wt=max(sum(im.width+PAD for im in ims) for _,ims in rowsL)+PAD
    Ht=sum(max(im.height for im in ims)+PAD for _,ims in rowsL)+PAD
    sheet=Image.new('RGBA',(Wt,Ht),(0,0,0,0)); y=PAD; out={}
    for name,ims in rowsL:
        x=PAD; fr=[]
        for im in ims:
            sheet.paste(im,(x,y),im); fr.append({'x':x,'y':y,'w':im.width,'h':im.height}); x+=im.width+PAD
        out[name]=fr; y+=max(im.height for im in ims)+PAD
    d=ROOT/f'assets/{cid}'; d.mkdir(parents=True,exist_ok=True)
    sheet.save(d/'sheet.png')
    fps={k:FPS_BASE.get(k,10) for k in out}
    json.dump({'image':'sheet.png','scale':round(TARGET_H/base_h,4),'fps':fps,'anims':out},open(d/'atlas.json','w'),indent=1)
    print(f'{cid} atlas {sheet.size} scale {round(TARGET_H/base_h,4)} {len(out)} anims {sum(len(v) for v in out.values())} frames')
    fxd=ROOT/'assets/fx'; fxd.mkdir(parents=True,exist_ok=True)
    for nm,(r,c) in FXMAPS[cid].items():
        im=cell(a,lum,bg,cols,rows,r,c,solo=('shuriken' in nm or 'disc' in nm))
        if im is None: print('  !! fx',nm,'EMPTY'); continue
        im.save(fxd/f'{nm}.png'); print('  fx',nm,im.size)

if '--atlas' in sys.argv:
    build(sys.argv[1])

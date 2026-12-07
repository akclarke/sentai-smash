#!/usr/bin/env python3
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
import slice_grid as SG

ROOT = Path('/tmp/work')
SRC = str(ROOT/'refsheets/dekared_v1.png')
TARGET_H = 86.0
a, lum = SG.load(SRC)
bgc = SG.detect_bg(a)
_, COLS = SG.detect_grid(a, lum, 16)
H, W = lum.shape
ROWS = [(32,120),(131,221),(230,319),(333,420),(430,526),(537,622),
        (634,719),(729,817),(823,919),(938,1018),(1022,1115),(1129,1224)]

def cell(r,c,solo=False):
    y0,y1=ROWS[r]
    im=SG.cell_image(a,lum,COLS[c],y0,COLS[c+1],y1,bounds=(COLS[0],COLS[-1]),bg=bgc,solo=solo)
    if im is None:
        im=SG.cell_image(a,lum,COLS[c],y0,COLS[c+1],y1,bounds=(COLS[0],COLS[-1]),growx=0.0,growy=0.06,minblob=18,bg=bgc)
    return im

if '--dump' in sys.argv:
    out=ROOT/'dump_deka'; out.mkdir(exist_ok=True)
    print('cols',COLS,'pitch',[COLS[i+1]-COLS[i] for i in range(len(COLS)-1)][:4])
    cells=[[cell(r,c) for c in range(16)] for r in range(12)]
    rowh=[max([im.height for im in row if im]+[12]) for row in cells]
    Wc=44+16*80; Hc=sum(h+8 for h in rowh)
    sheet=Image.new('RGBA',(Wc,Hc),(24,24,30,255)); dctx=ImageDraw.Draw(sheet); y=0
    for r,row in enumerate(cells):
        dctx.text((3,y+2),str(r),fill=(255,214,120,255)); x=40
        for c,im in enumerate(row):
            dctx.text((x,y),str(c),fill=(120,200,255,255))
            if im: sheet.paste(im,(x,y+10),im)
            x+=80
        y+=rowh[r]+8
    sheet.save(out/'contact.png'); print('wrote',out/'contact.png',sheet.size)
    grid=''
    for r,row in enumerate(cells):
        grid+= 'r%02d '%r + ''.join('#' if im else '.' for im in row)+'\n'
    print(grid)

# ----------------------------------------------------------------- ATLAS BUILD
def build_atlas():
    import numpy as np
    ROWMAP = {
      'idle':     [(0,0),(0,1),(0,2),(0,3),(0,4),(0,5)],
      'walk':     [(0,6),(0,7),(0,8),(0,9)],
      'run':      [(0,10),(0,11),(0,12),(0,13),(0,14),(0,15)],
      'jumpstart':[(1,0),(1,1),(1,2)],
      'jump':     [(1,3),(1,4)],
      'jumpapex': [(1,5),(1,6)],
      'jumpfall': [(1,7),(1,8),(1,9)],
      'landing':  [(1,10),(1,11),(1,12)],
      'light1':   [(2,0),(2,1)],
      'light2':   [(2,2),(2,3)],
      'light3':   [(2,4),(2,5),(2,6)],
      'attack':   [(2,7),(2,8),(2,9)],
      'crouchatk':[(2,10),(2,11)],
      'heavy':    [(3,0),(3,1),(3,2),(3,3),(3,4)],
      'nair':     [(4,0),(4,1)],
      'fair':     [(4,2),(4,3)],
      'bair':     [(4,4),(4,5)],
      'uair':     [(4,6),(4,7)],
      'dair':     [(4,8),(4,9)],
      'block':    [(5,0),(5,1)],
      'hurt':     [(5,2),(5,3),(5,4)],
      'hurtheavy':[(5,5),(5,6),(5,7)],
      'dmag':     [(6,0),(6,1),(6,2),(6,3),(6,4),(6,5)],
      'dbaz':     [(7,0),(7,1),(7,2),(7,3),(7,4),(7,5)],
      'battalizer':[(8,0),(8,1),(8,2),(8,3),(8,4),(8,5)],
      'swatdrop': [(9,0),(9,1),(9,3),(9,4),(9,5)],
    }
    FPS = {'idle':6,'walk':10,'run':12,'jumpstart':10,'jump':6,'jumpapex':4,'jumpfall':6,
           'landing':10,'light1':16,'light2':16,'light3':14,'attack':14,'crouchatk':12,
           'heavy':12,'nair':12,'fair':12,'bair':12,'uair':12,'dair':12,'block':6,
           'hurt':8,'hurtheavy':6,'dmag':12,'dbaz':11,'battalizer':14,'swatdrop':12}
    anims = {}
    for name, cells in ROWMAP.items():
        ims = []
        for (r,c) in cells:
            im = cell(r,c)
            if im is None: raise SystemExit(f'{name}: empty cell r{r}c{c}')
            ims.append(im)
        anims[name] = ims
    base_h = max(im.height for im in anims['idle'])
    PAD = 2
    packed_rows = list(anims.items())
    Wtot = max(sum(im.width+PAD for im in ims) for _,ims in packed_rows)+PAD
    Htot = sum(max(im.height for im in ims)+PAD for _,ims in packed_rows)+PAD
    sheet = Image.new('RGBA',(Wtot,Htot),(0,0,0,0)); y=PAD; out={}
    for name, ims in packed_rows:
        x=PAD; fr=[]
        for im in ims:
            sheet.paste(im,(x,y),im); fr.append({'x':x,'y':y,'w':im.width,'h':im.height}); x+=im.width+PAD
        out[name]=fr; y+=max(im.height for im in ims)+PAD
    d = ROOT/'assets/deka'; d.mkdir(parents=True,exist_ok=True)
    sheet.save(d/'sheet.png')
    json.dump({'image':'sheet.png','scale':round(TARGET_H/base_h,4),'fps':FPS,'anims':out},
              open(d/'atlas.json','w'),indent=1)
    print('deka atlas',sheet.size,'| scale',round(TARGET_H/base_h,4),'|',len(out),'anims',
          sum(len(v) for v in out.values()),'frames')
    # ---- FX crops (projectiles / effect / mech sigil), saved keyed+cropped ----
    FXCELLS = {'dmagshot':(6,13),'dbazrocket':(7,8),'dbazblast':(7,15),
               'swatboom':(9,10),'judge':(10,0),'judgeaura':(10,4)}
    fxd = ROOT/'assets/fx'; fxd.mkdir(parents=True,exist_ok=True)
    for nm,(r,c) in FXCELLS.items():
        im = cell(r,c,solo=(nm in ('dmagshot','dbazrocket')))
        if im is None: print('  !! fx',nm,'EMPTY'); continue
        im.save(fxd/f'{nm}.png'); print('  fx',nm,im.size)

if '--atlas' in sys.argv:
    build_atlas()

import sys
from PIL import Image, ImageDraw
import numpy as np
import slice_grid as SG, lp_prep

_cache={}
def sheet(name):
    if name not in _cache:
        im, rows, cols = lp_prep.prepped(name)
        a = np.array(im).astype(int)
        bg = np.array([255,0,255])
        _cache[name]=(a, SG.key_distance(a,bg), rows, cols, bg)
    return _cache[name]

def cell(name, r, c, solo=False):
    a,lum,rows,cols,bg = sheet(name)
    y0,y1 = rows[r]
    im = SG.cell_image(a,lum,cols[c],y0,cols[c+1],y1,bounds=(cols[0],cols[-1]),
                       bg=bg,solo=solo,growx=0.22,growy=0.10)
    if im is None:
        im = SG.cell_image(a,lum,cols[c],y0,cols[c+1],y1,bounds=(cols[0],cols[-1]),
                           growx=0.05,growy=0.04,minblob=12,bg=bg)
    return im

if __name__=='__main__':
    for name in sys.argv[1:]:
        NR=len(sheet(name)[2])
        cs=[[cell(name,r,c) for c in range(16)] for r in range(NR)]
        rowh=[max([im.height for im in r if im]+[12]) for r in cs]
        W=44+16*100; H=sum(h+14 for h in rowh)
        sh=Image.new('RGBA',(W,H),(20,20,26,255)); d=ImageDraw.Draw(sh); y=0
        for r,row in enumerate(cs):
            d.text((3,y+4),str(r),fill=(255,214,120,255)); x=40
            for c,im in enumerate(row):
                d.text((x,y),str(c),fill=(120,200,255,255))
                if im: sh.paste(im,(x,y+12),im)
                x+=100
            y+=rowh[r]+14
        sh.save('dump_%s.png'%name); print(name, sh.size)
        for r,row in enumerate(cs):
            print('  r%02d '%r + ''.join('#' if im else '.' for im in row))

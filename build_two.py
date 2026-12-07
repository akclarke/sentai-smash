"""
Slicer for BoukenRed's V2 reference sheet ONLY.

V1 and V2 are NOT laid out the same, and that is the whole reason this file is
scoped to V2. V2 splits its specials into A/B pairs -- ROW 7A/7B side special,
8A/8B up special, 9A/9B down special -- giving it SIXTEEN label bands, which is
what the YS table below measures. V1 has no such split: it is twelve rows of
123.75px, a hypothesis slice_boukenred.py established empirically (16 rows left
26% of the row0/row1 seam covered in character content; 12 rows dropped that
under 4%) and encoded along with ~50 per-cell overrides.

Running this 16-band grid over V1 cuts its figures in half and pulls fragments of
neighbouring cells into frames. V1 is sliced by slice_boukenred.py; do not point
this script at it.
"""
import os, json, numpy as np
from PIL import Image
from scipy import ndimage
from slice_grid import load, detect_bg, cell_image

YS=[39,147,256,345,436,540,633,721,807,888,968,1052,1135,1230,1327,1415,1536]
X0=100; CW=(1024-100)/16
LABEL_SPILL_X=107

# animation cells. Logical rows are the actual labeled bands in the supplied sheets.
def make_map(sheet_variant):
    A={
      'idle':[(0,c) for c in range(0,6)],
      'walk':[(0,c) for c in range(6,10)],
      'run':([(0,c) for c in range(10,16)] if sheet_variant==1 else [(0,10),(0,11),(0,13),(0,14),(0,15)]),
      'jumpstart':[(1,c) for c in range(0,3)],
      'jump':([(1,c) for c in range(3,5)] if sheet_variant==1 else [(1,4),(1,5)]),
      'jumpapex':([(1,c) for c in range(5,7)] if sheet_variant==1 else [(1,6),(1,7)]),
      'jumpfall':([(1,c) for c in range(7,10)] if sheet_variant==1 else [(1,8)]),
      'landing':[(1,c) for c in range(10,13)],
      'light1':[(2,0)], 'light2':[(2,1)], 'light3':[(2,2),(2,3)],
      'crouchatk':([(2,6),(2,7)] if sheet_variant==1 else [(2,6)]),
      'blight1':[(3,0)], 'blight2':[(3,1)], 'blight3':([(3,2),(3,3)] if sheet_variant==1 else [(3,4),(3,5)]),
      # Only one real blade crouch-attack pose exists in either sheet: the cell after
      # it is empty in the source art, and slicing it yields a 55x2 sliver.
      'bcrouchatk':[(3,6)],
      'heavy':([(4,c) for c in range(0,7)] if sheet_variant==1 else [(4,0),(4,2),(4,4),(4,5),(4,6)]),
      'nair':[(5,0),(5,1)], 'fair':[(5,2),(5,3)], 'bair':[(5,4),(5,5)],
      'uair':([(5,6),(5,7)] if sheet_variant==1 else [(5,7),(5,8)]), 'dair':([(5,8),(5,9)] if sheet_variant==1 else [(5,8)]),
      'block':[(6,0),(6,1)], 'hurt':([(6,2),(6,3),(6,4)] if sheet_variant==1 else [(6,3),(6,4),(6,5)]), 'hurtheavy':([(6,5),(6,7),(6,8)] if sheet_variant==1 else [(6,6),(6,8),(6,9)]),
      'castneutral':[(7,0),(7,1)],
      # Each sheet has two labelled side-special bands. Use the first on v1 and second on v2.
      'castside':([(8,c) for c in range(0,6)] if sheet_variant==1 else [(9,0),(9,1),(9,3),(9,4),(9,5)]),
      'staffvault':([(10,c) for c in range(0,6)] if sheet_variant==1 else [(10,0),(10,2),(10,3),(10,4),(10,5)]),
      'castdown':([(12,c) for c in range(0,6)] if sheet_variant==1 else [(12,c) for c in [0,1,3,4,5]]),
    }
    fps={
      'idle':6,'walk':10,'run':12,'jumpstart':14,'jump':8,'jumpapex':8,'jumpfall':10,'landing':16,
      'light1':14,'light2':14,'light3':14,'crouchatk':13,'heavy':13,'blight1':15,'blight2':15,'blight3':15,'bcrouchatk':14,
      'nair':12,'fair':12,'bair':12,'uair':10,'dair':10,'block':6,'hurt':10,'hurtheavy':10,
      'castneutral':12,'castside':10,'staffvault':13,'castdown':11
    }
    return {'fps':fps,'anims':A}


def clean_chrome(im):
    a=np.array(im).copy()
    alpha=a[:,:,3]
    # Strip residual straight sheet separators that survive component extraction.
    for axis in [0,1]:
        n=alpha.shape[axis]
        for i in range(n):
            sl=alpha[i,:] if axis==0 else alpha[:,i]
            if (sl>24).sum() < 0.72*(alpha.shape[1] if axis==0 else alpha.shape[0]):
                continue
            rgb=a[i,:,:3] if axis==0 else a[:,i,:3]
            mx=rgb.max(1); mn=rgb.min(1)
            if np.mean(mx-mn) < 28 and np.mean(rgb.mean(1)) > 70:
                if axis==0: a[i,:,3]=0
                else: a[:,i,3]=0
    return Image.fromarray(a,'RGBA')

def slice_sheet(src, outdir, variant):
    a, lum=load(src); bg=tuple(detect_bg(a))
    # Remove the sheet's white horizontal separators before connected-component slicing.
    # They are chrome, not sprite pixels, and otherwise bridge an entire row.
    lum = lum.copy()
    for yy in YS[:-1]:
        lum[max(0,yy-1):min(lum.shape[0],yy+2), X0:1024] = 0
    for cc in range(17):
        xx=int(round(X0 + cc*CW))
        lum[:, max(X0,xx-1):min(1024,xx+2)] = 0
    # V2's row labels sit on WHITE plates (V1's are black), so clean_chrome's
    # light-separator test does not catch them and their right edge spills a few
    # pixels past the grid origin into column 0. Measured: the spill occupies
    # x=102..106 on every band, and the earliest real sprite pixel in any column-0
    # cell is x=107 -- so this strip is chrome only and clipping it costs no art.
    lum[:, :LABEL_SPILL_X] = 0
    os.makedirs(outdir,exist_ok=True)
    rm=make_map(variant); anims={}; PAD=2; packed=[]
    for name,cells in rm['anims'].items():
        ims=[]
        for r,c in cells:
            x1=int(round(X0+c*CW)); x2=int(round(X0+(c+1)*CW))
            y1,y2=YS[r],YS[r+1]
            # generous growth captures weapon/effect overhang without crossing into the label margin.
            im=cell_image(a,lum,x1,y1,x2,y2,bounds=(X0,1024),bg=bg,open_size=1,growx=0.35,growy=0.25,minblob=5)
            if im is None:
                raise RuntimeError(f'{os.path.basename(src)} {name} empty r{r}c{c}')
            ims.append(clean_chrome(im))
        packed.append((name,ims))
    W=max(sum(i.width+PAD for i in ims) for _,ims in packed)+PAD
    H=sum(max(i.height for i in ims)+PAD for _,ims in packed)+PAD
    out=Image.new('RGBA',(W,H),(0,0,0,0)); y=PAD
    for name,ims in packed:
        x=PAD; fr=[]
        for im in ims:
            out.paste(im,(x,y),im)
            fr.append({'x':x,'y':y,'w':im.width,'h':im.height}); x+=im.width+PAD
        anims[name]=fr; y+=max(i.height for i in ims)+PAD
    out.save(os.path.join(outdir,'sheet.png'))
    idle_h=max(f['h'] for f in anims['idle'])
    data={'image':'sheet.png','scale':round(86/idle_h,4),'fps':rm['fps'],'anims':anims,
          'holdLast':['jumpstart','jumpfall','landing','block','castneutral','castside','staffvault','castdown'], 'animScale':{}}
    json.dump(data,open(os.path.join(outdir,'atlas.json'),'w'),indent=1)
    return data

base=os.path.dirname(os.path.abspath(__file__))
out=os.path.join(base,'assets','boukenred_v2')
d=slice_sheet(os.path.join(base,'refsheets','boukenred_v2.png'), out, 2)
print('v2 -> boukenred_v2 sheet',Image.open(os.path.join(out,'sheet.png')).size,'scale',d['scale'])

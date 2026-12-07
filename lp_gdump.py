import sys
from PIL import Image, ImageDraw
import lp_seg
name=sys.argv[1]; Z=int(sys.argv[2]) if len(sys.argv)>2 else 2
rs=[int(x) for x in sys.argv[3].split(',')] if len(sys.argv)>3 else range(len(lp_seg.sheet(name)[2]))
CW=80*Z; blocks=[]
for r in rs:
    row=[lp_seg.cell_grid(name,r,c) for c in range(16)]
    h=max([i.height for i in row if i]+[10])
    b=Image.new('RGBA',(16*CW,h*Z+22),(18,18,24,255)); d=ImageDraw.Draw(b)
    for c,im in enumerate(row):
        d.text((c*CW+3,3),'%d.%d'%(r,c),fill=(255,210,110,255))
        if im:
            s=im.resize((im.width*Z,im.height*Z),Image.NEAREST)
            b.paste(s,(c*CW+4,20+(h-im.height)*Z),s)
    blocks.append(b)
W=max(b.width for b in blocks);H=sum(b.height+6 for b in blocks)
o=Image.new('RGB',(W,H),(18,18,24));y=0
for b in blocks:o.paste(b,(0,y));y+=b.height+6
o.save('/sessions/adoring-peaceful-maxwell/mnt/outputs/gd_%s.png'%name);print(o.size)

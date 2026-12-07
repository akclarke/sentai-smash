import sys
from PIL import Image, ImageDraw
import lp_seg
name=sys.argv[1]; rs=[int(x) for x in sys.argv[2].split(',')]
Z=int(sys.argv[3]) if len(sys.argv)>3 else 2
blocks=[]
for r in rs:
    row=[lp_seg.cell(name,r,i) for i in range(lp_seg.count(name,r))]
    row=[im for im in row if im]
    h=max([i.height for i in row]+[10])
    W=sum(i.width*Z+18 for i in row)+20
    b=Image.new('RGBA',(W,h*Z+24),(18,18,24,255)); d=ImageDraw.Draw(b); x=10
    for i,im in enumerate(row):
        d.text((x,3),'%d.%d'%(r,i),fill=(255,210,110,255))
        s=im.resize((im.width*Z,im.height*Z),Image.NEAREST)
        b.paste(s,(x,22+(h-im.height)*Z),s); x+=im.width*Z+18
    blocks.append(b)
W=max(b.width for b in blocks);H=sum(b.height+6 for b in blocks)
o=Image.new('RGB',(W,H),(18,18,24));y=0
for b in blocks:o.paste(b,(0,y));y+=b.height+6
o.save('/sessions/adoring-peaceful-maxwell/mnt/outputs/seg.png');print(o.size)

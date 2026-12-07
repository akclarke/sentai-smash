import sys
from PIL import Image, ImageDraw
import lp_dump
name=sys.argv[1]; rs=[int(x) for x in sys.argv[2].split(',')]
Z=2
ims=[]
for r in rs:
    row=[lp_dump.cell(name,r,c) for c in range(16)]
    h=max([i.height for i in row if i]+[10])
    strip=Image.new('RGBA',(16*110,h*Z+18),(18,18,24,255)); d=ImageDraw.Draw(strip)
    for c,im in enumerate(row):
        d.text((c*110+2,2),'%d.%d'%(r,c),fill=(255,210,110,255))
        if im:
            b=im.resize((im.width*Z,im.height*Z),Image.NEAREST)
            strip.paste(b,(c*110+2,16+ (h-im.height)*Z),b)
    ims.append(strip)
W=max(i.width for i in ims); H=sum(i.height+6 for i in ims)
out=Image.new('RGB',(W,H),(18,18,24)); y=0
for i in ims: out.paste(i,(0,y)); y+=i.height+6
out.save('/sessions/adoring-peaceful-maxwell/mnt/outputs/strip.png'); print(out.size)

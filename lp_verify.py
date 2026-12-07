import json, sys
from pathlib import Path
from PIL import Image, ImageDraw
for cid in sys.argv[1:]:
    d=Path('assets')/cid
    at=json.load(open(d/'atlas.json')); sh=Image.open(d/'sheet.png').convert('RGBA')
    Z=2; rows=[]
    for name,fr in at['anims'].items():
        h=max(f['h'] for f in fr)
        strip=Image.new('RGBA',(120+sum(f['w']*Z+8 for f in fr), h*Z+6),(22,22,28,255))
        dr=ImageDraw.Draw(strip); dr.text((3,h*Z//2-4),name,fill=(255,210,110,255))
        x=118
        for f in fr:
            c=sh.crop((f['x'],f['y'],f['x']+f['w'],f['y']+f['h']))
            c=c.resize((f['w']*Z,f['h']*Z),Image.NEAREST)
            strip.paste(c,(x,3+(h-f['h'])*Z),c); x+=f['w']*Z+8
        rows.append(strip)
    W=max(r.width for r in rows); H=sum(r.height+4 for r in rows)
    out=Image.new('RGB',(W,H),(22,22,28)); y=0
    for r in rows: out.paste(r,(0,y)); y+=r.height+4
    out.save('/sessions/adoring-peaceful-maxwell/mnt/outputs/verify_%s.png'%cid); print(cid,out.size)
    # fx strip

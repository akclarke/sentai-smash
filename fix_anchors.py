import json, numpy as np
from PIL import Image
for cid in ['deka','shishi','don','donr','shinken']:
    d=json.load(open(f'assets/{cid}/atlas.json'))
    sheet=np.array(Image.open(f'assets/{cid}/sheet.png').convert('RGBA'))
    alpha=sheet[:,:,3].astype(float); A=d['anims']
    for nm,frs in A.items():
        for f in frs:
            x,y,w,h=f['x'],f['y'],f['w'],f['h']
            a=alpha[y:y+h, x:x+w]; colmass=a.sum(0)
            if colmass.sum()<1: f['ax']=0.5; continue
            cx=(np.arange(w)*colmass).sum()/colmass.sum()
            lower=a[int(h*0.45):]; lc=lower.sum(0)
            if lc.sum()>1:
                cxl=(np.arange(w)*lc).sum()/lc.sum(); cx=0.5*cx+0.5*cxl
            f['ax']=round(float(min(0.85,max(0.15,cx/w))),4)
    json.dump(d,open(f'assets/{cid}/atlas.json','w'),indent=1)
    print(cid,'ax set,',sum(len(v) for v in A.values()),'frames | run ax=',[f.get('ax') for f in A.get('run',[])][:6])

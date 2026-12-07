'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const noop=()=>{};
function mk(){return new Proxy({canvas:{}},{get(t,k){
  if(k==='createLinearGradient'||k==='createRadialGradient')return()=>({addColorStop:noop});
  if(k==='measureText')return()=>({width:10});
  if(k==='getImageData')return(x,y,w,h)=>({data:new Uint8ClampedArray(Math.max(4,w*h*4)),width:w,height:h});
  if(k in t)return t[k]; return noop;},set(t,k,v){t[k]=v;return true;}});}
global.window=global; global.addEventListener=noop; global.removeEventListener=noop; global.requestAnimationFrame=noop;
Object.defineProperty(global,'navigator',{value:{getGamepads:()=>[]},configurable:true});
global.document={getElementById:()=>({getContext:()=>mk(),width:1280,height:720,style:{}}),
  createElement:()=>({getContext:()=>mk(),width:0,height:0,style:{}}),addEventListener:noop};
global.fetch=()=>Promise.reject(new Error('x'));
global.Image=class{constructor(){this.width=64;this.height=64;}
  set src(v){this._s=v; if(this.onload) setImmediate(()=>this.onload());} get src(){return this._s;}};
const dir=__dirname;
vm.runInThisContext(fs.readFileSync(path.join(dir,'atlases.js'),'utf8'),{filename:'a.js'});
vm.runInThisContext(fs.readFileSync(path.join(dir,'game.js'),'utf8'),{filename:'g.js'});
setImmediate(()=>setImmediate(()=>{
  const b=fs.readFileSync(__filename,'utf8');
  vm.runInThisContext(b.slice(b.lastIndexOf('function run()'))+'\nrun();',{filename:'body.js'});
}));

function run(){
  let fails=0;
  const check=(n,c,x)=>{ if(c) console.log('  ok  '+n); else {console.log('  FAIL '+n+(x?' :: '+x:'')); fails++;} };
  const B=ROSTER.indexOf('boon');
  const setup=()=>{ fighterCount=2; mode='watch'; cursors=[B,1,0,0]; locked=[true,true,true,true];
    skinSel=[-1,-1,-1,-1]; startFight();
    players.forEach(x=>{x.cpu=false;x.invuln=0;});
    // run past the 180-frame match-intro countdown, which grants everyone i-frames
    for (let i=0;i<220;i++){ players.forEach(x=>x.invuln=0); updateFight(); }
    const [p,q]=players;
    // stand both on bare main stage, clear of the floating platforms at x 380-560 / 720-900
    p.x = 600; q.x = 980;
    p.y = groundYAt(p.x); q.y = groundYAt(q.x);
    p.grounded = q.grounded = true; p.vy = q.vy = 0; p.facing = 1;
    return [p,q]; };
  // hold the dummy on the road while a car drives at him
  const road=(q)=>{ q.invuln=0; q.x=980; q.y=groundYAt(q.x); q.vx=0; q.vy=0; q.grounded=true; };

  console.log('== art ==');
  check('every car has 2 frames', Object.values(CAR_DEFS).every(c=>c.frames&&c.frames.length===2));
  check('all car frames loaded', Object.values(CAR_DEFS).every(c=>c.frames.every(f=>fxSprites[f])));
  check('patrol laser sprite loaded', !!fxSprites['patrolshot']);
  check('projectiles animate', (()=>{ const [p]=setup();
      spawnProjectile(p, CAR_DEFS.dump); const pr=projectiles[0];
      return pr.frames && pr.frames.length===2; })());

  console.log('== mixer: mortar primes for 2x ==');
  {
    const [p,q]=setup();
    spawnProjectile(p, CAR_DEFS.mixer);
    let f=0; while(patches.length===0 && f++<400) { road(q); updateFight(); }
    check('mixer lays mortar', patches.length>0, 'n='+patches.length);
    const pd=patches[0];
    f=0; while(q.primed<=0 && f++<60) { q.invuln=0; q.grounded=true; q.x=pd.x; q.y=pd.y; updateFight(); }
    check('wading through mortar primes you', q.primed>0);
    const before=q.dmg; q.invuln=0; q.hitstun=0;
    applyHit(q,p,{dmg:10,base:5,scale:0.05,ang:40},q.x,q.y-30);
    const dealt=q.dmg-before;
    check('primed hit lands for ~2x ('+dealt.toFixed(1)+' from 10)', dealt>18 && dealt<22);
    check('priming is consumed', q.primed===0);
  }

  console.log('== dozer / dump drive-by ==');
  {
    const [p,q]=setup();
    road(q);
    const before=q.dmg;
    spawnProjectile(p, CAR_DEFS.dozer);
    let f=0; while(q.dmg===before && f++<300) { road(q); updateFight(); }
    check('dozer hits twice per contact ('+(q.dmg-before).toFixed(1)+' vs base 8)', q.dmg-before > 8*1.3);
    check('dozer drives on through', projectiles.length>0);
  }
  {
    const [p,q]=setup();
    road(q);
    const before=q.dmg;
    spawnProjectile(p, CAR_DEFS.dump);
    let f=0; while(q.dmg===before && f++<300) { road(q); updateFight(); }
    const dealt=q.dmg-before;
    check('dump lands 1.5x ('+dealt.toFixed(1)+' from base 14)', dealt>18 && dealt<24);
  }

  console.log('== wagon carry ==');
  {
    const [p,q]=setup();
    road(q);
    spawnProjectile(p, CAR_DEFS.wagon);
    let f=0, carried=false, dx0=q.x;
    while(f++<160){ if(!carried) road(q); else q.invuln=0; updateFight(); if(projectiles[0]&&projectiles[0].carrying!==null&&projectiles[0].carrying!==undefined) carried=true; }
    check('wagon scoops a victim', carried);
    check('victim is dragged along', Math.abs(q.x-dx0)>40, 'moved '+Math.round(q.x-dx0));
  }

  console.log('== patrol: laser stuns, car launches ==');
  {
    const [p,q]=setup();
    p.mech.next = GARAGE.indexOf('patrol'); p.mech.cool=0;
    road(q);
    mechAction(p);
    const shots=projectiles.map(x=>x.sprite);
    check('laser fires ahead of the car', shots.includes('patrolshot') && shots.includes('patrol'), shots.join(','));
    let f=0; while(q.stunT<=0 && f++<200) { road(q); updateFight(); }
    check('laser stuns', q.stunT>0);
    const sp0=Math.hypot(q.vx,q.vy);
    let best=sp0; f=0;
    while(f++<200){ q.invuln=0; q.y=groundYAt(q.x); updateFight(); best=Math.max(best,Math.hypot(q.vx,q.vy)); }
    check('stunned victim gets launched by the car ('+best.toFixed(0)+')', best>45, 'peak '+best.toFixed(1));
  }

  console.log(fails?'\n'+fails+' FAILURES':'\nALL CHECKS PASSED');
}

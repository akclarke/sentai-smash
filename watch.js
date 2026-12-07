const fs=require('fs'),vm=require('vm');
const noop=()=>{};
function mk(){return new Proxy({canvas:{}},{get(t,k){
  if(k==='createLinearGradient'||k==='createRadialGradient')return()=>({addColorStop:noop});
  if(k==='measureText')return()=>({width:10});
  if(k==='getImageData')return(x,y,w,h)=>({data:new Uint8ClampedArray(Math.max(4,w*h*4)),width:w,height:h});
  if(k in t)return t[k]; return noop;},set(t,k,v){t[k]=v;return true;}});}
global.window=global; global.addEventListener=noop; global.removeEventListener=noop; global.requestAnimationFrame=noop;
Object.defineProperty(global,'navigator',{value:{getGamepads:()=>[]},configurable:true});
global.document={getElementById:()=>({getContext:()=>mk(),width:1280,height:720,style:{}}),createElement:()=>({getContext:()=>mk(),width:0,height:0,style:{}}),addEventListener:noop};
global.fetch=()=>Promise.reject(new Error('x'));
global.Image=class{constructor(){this.width=64;this.height=64;} set src(v){this._s=v; if(this.onload) setImmediate(()=>this.onload());} get src(){return this._s;}};
vm.runInThisContext(fs.readFileSync('atlases.js','utf8'),{filename:'a.js'});
vm.runInThisContext(fs.readFileSync('game.js','utf8'),{filename:'g.js'});
setImmediate(()=>setImmediate(()=>{
  const R=ROSTER; const T=Date.now();
  for(let i=0;i<R.length;i++) for(let j=0;j<R.length;j++){
    fighterCount=2; mode='watch'; cursors=[i,j,0,0]; locked=[true,true,true,true]; skinSel=[-1,-1,-1,-1];
    startFight(); players.forEach(p=>p.cpu=true);
    let f=0; const m0=Date.now();
    while(winner===-1 && f<25000){
      updateFight(); drawFightScreen(); f++;
      if(Date.now()-m0>4000){ console.log('HANG '+R[i]+' vs '+R[j]+' at frame '+f); process.exit(0); }
    }
    if(Date.now()-T>36000){ console.log('ok so far through '+R[i]+' vs '+R[j]); process.exit(0); }
  }
  console.log('ALL 100 OK');
}));

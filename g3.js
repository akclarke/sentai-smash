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
  const R=ROSTER, G=R.indexOf('gored');
  for(const j of ['ryusoul','gored','boon']){
    fighterCount=2; mode='watch'; cursors=[G,R.indexOf(j),0,0]; locked=[true,true,true,true]; skinSel=[-1,-1,-1,-1];
    startFight(); players.forEach(p=>p.cpu=true);
    let f=0; const t0=Date.now();
    while(winner===-1 && f<25000){ updateFight(); drawFightScreen(); f++; }
    console.log('gored vs '+j+': f='+f+' win='+winner+' '+(Date.now()-t0)+'ms'+(f>=25000?' CAP':''));
  }
}));

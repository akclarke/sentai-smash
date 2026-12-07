'use strict';
// Dump each fighter's recoloured sheets by running the engine's own recolourSheet
// through a canvas stub that actually keeps pixels -- so what is inspected is the
// real skin transform, not a reimplementation of it.
const fs=require('fs'),path=require('path'),vm=require('vm'),zlib=require('zlib');
const noop=()=>{};
class Ctx{
  constructor(cv){this.canvas=cv;}
  drawImage(img){ this.canvas._px=Buffer.from(img._px); this.canvas.width=img.width; this.canvas.height=img.height; }
  getImageData(x,y,w,h){ return {data:new Uint8ClampedArray(this.canvas._px),width:w,height:h}; }
  putImageData(d){ this.canvas._px=Buffer.from(d.data); }
  createLinearGradient(){return{addColorStop:noop};} createRadialGradient(){return{addColorStop:noop};}
  measureText(){return{width:10};}
}
function mkCanvas(){ const cv={width:0,height:0,style:{},_px:null};
  cv.getContext=()=>new Proxy(new Ctx(cv),{get(t,k){ if(k in t) return typeof t[k]==='function'?t[k].bind(t):t[k]; return noop;},set(t,k,v){t[k]=v;return true;}});
  return cv; }
global.window=global; global.addEventListener=noop; global.removeEventListener=noop; global.requestAnimationFrame=noop;
Object.defineProperty(global,'navigator',{value:{getGamepads:()=>[]},configurable:true});
global.document={getElementById:()=>mkCanvas(),createElement:()=>mkCanvas(),addEventListener:noop};
global.fetch=()=>Promise.reject(new Error('no fetch'));
function decodePNG(buf){
  let p=8,w=0,h=0,idat=[];
  while(p<buf.length){ const len=buf.readUInt32BE(p), type=buf.toString('ascii',p+4,p+8);
    if(type==='IHDR'){ w=buf.readUInt32BE(p+8); h=buf.readUInt32BE(p+12); }
    if(type==='IDAT') idat.push(buf.slice(p+8,p+8+len));
    p+=12+len; }
  const raw=zlib.inflateSync(Buffer.concat(idat)), out=Buffer.alloc(w*h*4), bpp=4;
  let o=0,r=0;
  for(let y=0;y<h;y++){ const f=raw[r++], line=raw.slice(r,r+w*bpp); r+=w*bpp;
    for(let x=0;x<w*bpp;x++){ const a=x>=bpp?out[o+x-bpp]:0, b=y>0?out[o-w*bpp+x]:0,
        c=(x>=bpp&&y>0)?out[o-w*bpp+x-bpp]:0;
      let v=line[x];
      if(f===1)v+=a; else if(f===2)v+=b; else if(f===3)v+=(a+b)>>1;
      else if(f===4){ const pa=Math.abs(b-c),pb=Math.abs(a-c),pc=Math.abs(a+b-2*c);
        v+=(pa<=pb&&pa<=pc)?a:(pb<=pc?b:c); }
      out[o+x]=v&255; }
    o+=w*bpp; }
  return {width:w,height:h,_px:out};
}
global.Image=class{ constructor(){this.width=64;this.height=64;this._px=null;}
  set src(v){ this._s=v;
    if(typeof v==='string'&&v.startsWith('data:image/png;base64,')){
      const d=decodePNG(Buffer.from(v.slice(22),'base64'));
      this.width=d.width; this.height=d.height; this._px=d._px; }
    if(this.onload) setImmediate(()=>this.onload()); }
  get src(){return this._s;} };
const dir=__dirname;
vm.runInThisContext(fs.readFileSync(path.join(dir,'atlases.js'),'utf8'),{filename:'atlases.js'});
vm.runInThisContext(fs.readFileSync(path.join(dir,'game.js'),'utf8'),{filename:'game.js'});
setImmediate(()=>setImmediate(()=>{
  const want=process.argv.slice(2).length?process.argv.slice(2):['magired','boukenred'];
  const out={};
  for(const id of want){
    const sheets=skinSheets[id]||[];
    out[id]={anims:atlases[id].data.anims,
             skins:sheets.map(s=>({w:s.width,h:s.height,px:Buffer.from(s._px||[]).toString('base64')})),
             names:['ORIGINAL'].concat(skinsFor(id).map(a=>a.name))};
  }
  fs.writeFileSync(path.join(dir,'skins.json'),JSON.stringify(out));
  console.log('dumped', Object.keys(out).map(k=>k+':'+out[k].skins.length+' skins').join(' '));
  process.exit(0);
}));

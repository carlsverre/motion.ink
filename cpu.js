// Software renderer: the same steps in WebAssembly SIMD (soft/src/lib.rs), drawn to a 2D canvas.
import { Sheet, resample } from './sim.js';

// order of Params in lib.rs
const FIELDS=['G','relief','sigma','mu','visc','marB','pin','ragged','damp','finger','mar','diff','capD','absorb','evap','evapEdge','evapS','settle','lift',
  'bDecay','tiltX','tiltY','k','seed','dry','medium','tool','water','load','surf','count'];

export const loadSoft=async bytes=>(await WebAssembly.instantiate(bytes,{})).instance.exports;

export class CpuSheet extends Sheet {
  constructor(canvas,wasm){ super(); this.canvas=canvas; this.x=wasm; this.ctx=canvas?.getContext('2d',{alpha:false}); if(canvas&&!this.ctx) throw Error('This needs a 2D canvas, which this browser does not offer.'); }
  set(u){
    const p=this.x.params()/4, f=new Float32Array(this.x.memory.buffer);
    FIELDS.forEach((k,i)=>{ if(u[k]!=null) f[p+i]=u[k]; });
    if(u.tilt?.length){ f[p+FIELDS.indexOf('tiltX')]=u.tilt[0]; f[p+FIELDS.indexOf('tiltY')]=u.tilt[1]; }
    let o=p+FIELDS.length; for(const [k,n] of [['K',4],['S',4],['seg',64],['sr',64]]){ if(u[k]) f.set(u[k],o); o+=n; }
  }
  resize(cssW,cssH,dpr,cells){
    const c=this.canvas; this.scale??=Math.min(1,Math.sqrt(cells/(cssW*cssH)));
    this.dpr=Math.min(dpr,Math.sqrt(1.5e6/(cssW*cssH))); c.width=Math.round(cssW*this.dpr); c.height=Math.round(cssH*this.dpr);
    const w=Math.max(this.w,Math.ceil(cssW*this.scale)), h=Math.max(this.h,Math.ceil(cssH*this.scale)), view=this.scale/this.dpr;
    this.set({medium:this.m.id});
    if(w>this.w||h>this.h){ const old=this.w&&this.layers(), {blank}=this; this.w=w; this.h=h;
      this.x.alloc(w,h,c.width,c.height,view); this.clear(); if(old){ this.putLayers(old); this.blank=blank; } }
    else this.x.set_view(c.width,c.height,view);
    this.papers();
  }
  papers(){ this.set({medium:this.m.id}); this.x.paper(this.kind,this.scale,this.dpr); if(this.mask?.length===this.w*this.h) this.setMask(this.mask); }
  // mask: one byte per cell, 1 under tape; null takes all of it off
  setMask(mask){ this.mask=mask; const s=this.layer(6); for(let i=0,j=3;j<s.length;i++,j+=4){ const v=s[j]<-.5?s[j]+2:s[j]; s[j]=mask?.[i]?v-2:v; } }
  layer(i){ return new Float32Array(this.x.memory.buffer,this.x.layer(i),this.w*this.h*4); }
  layers(){ return {w:this.w,h:this.h,d:this.blank?null:[0,1,2,3,4,5].map(i=>this.layer(i).slice())}; }
  putLayers(l){ if(!l.d) return; const W=this.w*4, n=Math.min(l.w,this.w)*4;
    l.d.forEach((d,i)=>{ const t=this.layer(i); for(let y=0;y<Math.min(l.h,this.h);y++) t.set(d.subarray(y*l.w*4,y*l.w*4+n),y*W); });
    this.set({medium:this.m.id}); this.x.touch(); }
  drop(){}
  wipe(rgb){ this.set({medium:this.m.id}); this.x.clear(...rgb); }
  bake(){ this.set({medium:this.m.id}); this.x.bake(); }
  getGround(){ return {data:this.layer(5).slice(),w:this.w,h:this.h,scale:this.scale}; }
  putGround(g){ this.layer(5).set(resample(g,this.w,this.h,this.scale)); this.x.touch(); }
  stampPass(u){ this.set(u); if(u.tool===2) this.x.scrape(...u.bare); else this.x.stamp(); }
  stepPass(u,n){ this.set(u); this.x.step(n); }
  draw(){
    this.set({medium:this.m.id}); const rows=this.x.draw(); if(!rows) return;
    const {width,height}=this.canvas, top=rows>>>16, img=new ImageData(new Uint8ClampedArray(this.x.memory.buffer,this.x.image(),width*height*4),width,height);
    this.ctx.putImageData(img,0,0,0,top,width,(rows&65535)-top);
  }
  destroy(){}
}

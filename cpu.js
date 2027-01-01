// Software renderer: the same steps in WebAssembly SIMD (soft/src/lib.rs), drawn to a 2D canvas.
import { Sheet, SHEET, MEDIA, KNOBS, resample } from './sim.js';

// order of Params in lib.rs: the knobs of water, those of alcohol, these and the arrays in set()
const FIELDS=['slopeX','slopeY','k','seed','dry','medium','tool','water','load','surf','count','ground'];

export const loadSoft=async bytes=>(await WebAssembly.instantiate(bytes,{})).instance.exports;

export class CpuSheet extends Sheet {
  constructor(canvas,wasm){ super(); this.canvas=canvas; this.x=wasm; new Float32Array(wasm.memory.buffer,wasm.params(),2*KNOBS.length).set([MEDIA.watercolor,MEDIA.ink].flatMap(m=>KNOBS.map(k=>m[k]))); this.ctx=canvas?.getContext('2d',{alpha:false}); if(canvas&&!this.ctx) throw Error('This needs a 2D canvas, which this browser does not offer.'); }
  set(u){
    const p=this.x.params()/4+2*KNOBS.length, f=new Float32Array(this.x.memory.buffer);
    FIELDS.forEach((k,i)=>{ if(u[k]!=null) f[p+i]=u[k]; }); if(u.slope) f.set(u.slope,p);
    let o=p+FIELDS.length; for(const [k,n] of [['K',4],['S',4],['seg',64],['sr',64]]){ if(u[k]) f.set(u[k],o); o+=n; }
  }
  pixels=1.5e6; side=8192;
  alloc(w,h){ const c=this.canvas; this.set({medium:this.m.id}); this.x.alloc(w,h,c.width,c.height,this.scale/this.dpr); }
  view(){ const c=this.canvas; this.set({medium:this.m.id}); this.x.set_view(c.width,c.height,this.scale/this.dpr); }
  papers(){ this.set({medium:this.m.id}); this.x.paper(this.kind,this.scale,this.dpr); if(this.mask?.length===this.w*this.h) this.setMask(this.mask); }
  // A piece of tape came off: [x0,y0,x1,y1,width] in css pixels. Call it after the mask without that piece is set.
  seam(piece){ this.x.seam(...piece.map(v=>v*this.scale)); }
  // mask: one byte per cell, 1 under tape; null takes all of it off
  setMask(mask){ this.mask=mask; const s=this.layer(6); for(let i=0,j=3;j<s.length;i++,j+=4){ const v=s[j]<-.5?s[j]+2:s[j]; s[j]=mask?.[i]?v-2:v; } }
  layer(i){ return new Float32Array(this.x.memory.buffer,this.x.layer(i),this.w*this.h*4); }
  layers(){ return {w:this.w,h:this.h,scale:this.scale,d:this.blank?null:[0,1,2,3,4,5].map(i=>this.layer(i).slice())}; }
  putLayers(l){ if(!l.d) return; const {w,h,scale}=this, same=w===l.w&&h===l.h&&scale===l.scale, bare=[...SHEET[this.theme],0];
    l.d.forEach((data,i)=>this.layer(i).set(same?data:resample({...l,data},w,h,scale,i===5?bare:[0,0,0,0]))); this.set({medium:this.m.id}); this.x.touch(); }
  drop(){}
  wipe(rgb){ this.set({medium:this.m.id}); this.x.clear(...rgb); }
  bakePass(){ this.set({medium:this.m.id}); this.x.bake(); }
  // the address first: making room for the copy may move the memory
  dried(){ const {w,h,scale}=this; this.set({medium:this.m.id}); const at=this.x.ground(); return {data:new Float32Array(this.x.memory.buffer,at,w*h*4).slice(),w,h,scale}; }
  async ground(){ return this.groundNow(); }
  putGround(g){ this.layer(5).set(resample(g,this.w,this.h,this.scale,[...SHEET[this.theme],0])); this.set({medium:this.m.id}); this.x.touch(); }
  stampPass(u){ this.set(u); if(u.tool===2) this.x.scrape(...u.bare); else this.x.stamp(); }
  stepPass(u,n){ this.set(u); this.x.step(n); }
  meltPass(u){ this.x.melt(u.dt,...u.bare); }
  // hurry: when drawing takes long, every other row now and the rest next time. True if there is such a rest.
  draw(hurry){
    const t=performance.now(), half=!!hurry&&this.slow>20; this.set({medium:this.m.id}); const rows=this.x.draw(half); if(!rows) return half;
    const {width,height}=this.canvas, top=rows>>>16, img=new ImageData(new Uint8ClampedArray(this.x.memory.buffer,this.x.image(),width*height*4),width,height);
    this.ctx.putImageData(img,0,0,0,top,width,(rows&65535)-top); this.slow=(performance.now()-t)*(half?2:1); return half;
  }
  destroy(){}
}

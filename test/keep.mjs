// A kept painting comes back as it was, layer by layer and still wet: node test/keep.mjs
import { readFileSync } from 'node:fs';
import { CpuSheet, loadSoft } from '../src/cpu.js';
import { LAYERS, pigment } from '../src/sim.js';
globalThis.ImageData=class{ constructor(d,w,h){ Object.assign(this,{data:d,width:w,height:h}); } };
const make=async(w,h)=>{ const s=new CpuSheet({getContext:()=>({putImageData(){}})},await loadSoft(readFileSync(new URL('../src/soft.wasm',import.meta.url)))); s.resize(w,h,1,60000); return s; };
const sim=await make(400,260), R=Math.random, stroke=(ink,o={})=>{ let x=R()*sim.w, y=R()*sim.h, run=0; for(let i=0;i<20;i++){ const nx=x+(R()-.5)*30, ny=y+(R()-.5)*30; sim.stamp([{x0:x,y0:y,x1:nx,y1:ny,r:12,dwell:sim.m.still?run:sim.m.dwell,weight:sim.m.still?.8:0,dry:0}],ink,o); run+=30; x=nx; y=ny; sim.step(); } };
sim.begin('watercolor'); stroke(pigment('#2b55c4',.06,.3)); for(const c of ['#1f9d9b','#f7cf2e','#d93030']){ sim.begin('wax'); sim.bake(); stroke(pigment(c,.45,0)); stroke(pigment(c,.45,0)); } sim.begin('ink'); stroke(pigment('#14202c',.02,0)); for(let i=0;i<30;i++) sim.step();
const g=structuredClone(sim.groundNow()), other=await make(400,260); other.restore(g); let bad=0;
LAYERS.forEach((name,i)=>{ const a=sim.layer(i), b=other.layer(i); let worst=0, most=0; for(let j=0;j<a.length;j++){ worst=Math.max(worst,Math.abs(a[j]-b[j])/(Math.abs(a[j])+.01)); most=Math.max(most,Math.abs(a[j])); } console.log(name.padEnd(3),'largest value',most.toFixed(2).padStart(7),' largest difference',(worst*100).toFixed(2)+'%'); bad+=worst>.02; });
console.log('stored size',(g.packs.reduce((n,p)=>n+p.data.byteLength+p.runs.byteLength,0)/2**20).toFixed(1),'MB of',(sim.w*sim.h*16*8/2**20).toFixed(1)); process.exit(bad?1:0);

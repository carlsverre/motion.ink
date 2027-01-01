// Random use of the software renderer, looking for traps, bad values and growing memory: node test/fuzz.mjs [seconds] [seed]
import { readFileSync } from 'node:fs';
import { CpuSheet, loadSoft } from '../src/cpu.js';
import { MEDIA, pigment } from '../src/sim.js';
const [,,seconds=30,seed=1]=process.argv, bytes=readFileSync(new URL('../src/soft.wasm',import.meta.url));
globalThis.ImageData=class{ constructor(d,w,h){ if(!w||!h||d.length!==w*h*4) throw Error(`image of ${d.length} for ${w}x${h}`); } };
let r=(+seed*48271)%2147483647||1; const R=(a=1,b=0)=>(r=r*16807%2147483647,b+(a-b)*r/2147483647), one=a=>a[R(a.length)|0];
Math.random=()=>R();
const fresh=async()=>new CpuSheet({getContext:()=>({putImageData(){}})},await loadSoft(bytes));
const COLORS=['#000000','#ffffff','#3048b0','#f8d33a','#e54b30','#010101','#fefefe'], odd=[NaN,Infinity,-Infinity,1e9,-1e9,1e38,0,-0,1e-30,-5];
const wild=v=>R()<.02?one(odd):v;
let sim=await fresh(), kept=null, log=[];
const size=()=>{ const t=R(); return t<.1?[R(6)|0,R(6)|0]:t<.2?[R(2000,1)|0,R(40,1)|0]:t<.3?[R(40,1)|0,R(1500,1)|0]:[R(1400,40)|0,R(900,40)|0]; };
const DO={
  stroke(){ const k=sim.scale||1, W=sim.w, H=sim.h; let x=R(W*1.4,-W*.2), y=R(H*1.4,-H*.2); const rad=R()<.1?R(Math.max(W,H)):R(40)*k, ink=R()<.2?null:pigment(one(COLORS),R(),R()), o={air:R()<.1,scrape:R()<.15,water:wild(R(1)),load:wild(R(1))};
    if(ink&&R()<.03) ink.K=[wild(1),NaN,1,1]; if(sim.blank||R()<.3) sim.begin(one(Object.keys(MEDIA)));
    for(let i=R(8,1)|0;i>0;i--){ const segs=[]; for(let j=R(20,1)|0;j>0;j--){ const nx=x+R(60,-60)*k, ny=y+R(60,-60)*k; segs.push({x0:wild(x),y0:wild(y),x1:wild(nx),y1:wild(ny),r:wild(rad),dwell:wild(R(.3)),weight:wild(R(3)|0),dry:wild(R())}); x=nx; y=ny; }
      sim.stamp(segs,ink,o); if(R()<.7) sim.step(); } },
  run(){ for(let i=R(25)|0;i>0;i--) sim.step(); }, draw(){ sim.draw(R()<.5); }, dry(){ sim.dryLeft=R(160)|0; }, tilt(){ sim.tilt=[R(1,-1),R(1,-1)]; }, quality(){ sim.quality=R(1,.4); },
  theme(){ sim.setTheme(one(['light','dark'])); }, bake(){ sim.bake(); }, suit(){ sim.suit(one(Object.keys(MEDIA))); }, clear(){ if(R()<.3) sim.clear(); },
  size(){ sim.resize(...size(),one([1,2,.5,3]),one([2e4,6e4,12e4])); },
poison(){ if(sim.blank) return; const A=sim.layer(0); for(let t=0;t<50;t++){ const i=R(sim.w*sim.h)|0; if(A[i*4]>.01){ sim.layer(R(5)|0)[i*4+(R(4)|0)]=one(odd); break; } } },   // in wet paint; must heal by itself, see below
  tape(){ if(R()<.5) return sim.setMask(null); const x=R(sim.w)|0, y=R(sim.h)|0; sim.setMask(Uint8Array.from({length:sim.w*sim.h},(_,i)=>+(Math.abs(i%sim.w-x)<9||Math.abs((i/sim.w|0)-y)<5))); },
  async keep(){ const live=[0,1,2,3,4,5,6,7].map(i=>sim.layer(i).slice()), g=await sim.ground(); if(g) for(const p of g.packs) for(const v of p.data) if((v&0x7c00)===0x7c00) throw Error('bad value in a copy'); if(g){ for(const i of [0,1,2,3,4,5,6,7]){ const l=sim.layer(i); live[i].forEach((v,j)=>{ if(!Object.is(v,l[j])) throw Error('copying changed the painting'); }); } kept=g; } },
  back(){ if(kept) sim.restore(kept); }, async renderer(){ if(R()<.3){ const n=await fresh(); n.resize(...size(),1,6e4); n.setTheme(sim.theme); const g=sim.groundNow(); if(g) n.restore(g); n.tilt=sim.tilt; sim=n; } },
};
const names=Object.keys(DO), often=['stroke','stroke','stroke','run','run','draw']; sim.resize(500,300,1,6e4); sim.draw();
const until=Date.now()+seconds*1000; let n=0, most=0; const slow={};
for(;Date.now()<until;n++){
  const what=R()<.6?one(often):one(names); log.push(what); if(log.length>25) log.shift();
  try{
    const t=performance.now(); await DO[what](); slow[what]=Math.max(slow[what]??0,Math.round(performance.now()-t));
    if(n%20===19){ // after a tick of flow and drying no cell may hold anything but a sound number
      if(sim.m.still) sim.begin('watercolor'); else if(sim.blank) continue; sim.step(); sim.draw();
      for(let i=0;i<8;i++){ const l=sim.layer(i); for(let j=0;j<l.length;j++) if(!(Math.abs(l[j])<2e6)) throw Error(`layer ${i} cell ${j>>2} holds ${l[j]}`); } }
    most=Math.max(most,sim.x.memory.buffer.byteLength);
  }catch(e){ console.log(`seed ${seed}, action ${n}, ${sim.w}x${sim.h} of ${sim.canvas.width}x${sim.canvas.height}: ${e.stack}\nbefore: ${log.join(' ')}`); process.exit(1); }
}
console.log(`seed ${seed}: ${n} actions fine, ${(most/2**20).toFixed(0)} MB at most, slowest ms:`,JSON.stringify(slow));

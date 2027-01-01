// Nothing under masking tape may change, whatever happens around and over it: node test/tape.mjs
import { readFileSync } from 'node:fs';
import { CpuSheet, loadSoft } from '../src/cpu.js';
import { MEDIA, pigment } from '../src/sim.js';
globalThis.ImageData=class{ constructor(d,w,h){ Object.assign(this,{data:d,width:w,height:h}); } };
const sim=new CpuSheet({getContext:()=>({putImageData(){}})},await loadSoft(readFileSync(new URL('../src/soft.wasm',import.meta.url)))); sim.resize(300,200,1,60000);
const {w,h}=sim, inks=['#2b55c4','#d93030','#f7cf2e'].map(c=>pigment(c,.06,.35)), R=Math.random;
const stroke=(ink,o={})=>{ let x=R()*w, y=R()*h, run=0; const r=3+R()*40; for(let i=0;i<25;i++){ const nx=x+(R()-.5)*30, ny=y+(R()-.5)*30; sim.stamp([{x0:x,y0:y,x1:nx,y1:ny,r,dwell:o.knife?run:sim.m.dwell,weight:o.knife?.8:0,dry:0}],ink,o); run+=Math.hypot(nx-x,ny-y); x=nx; y=ny; sim.step(); } };
sim.suit('watercolor'); sim.begin('watercolor'); for(const i of inks) stroke(i);
const mask=new Uint8Array(w*h); for(let y=0;y<h;y++) for(let x=0;x<w;x++) if(Math.abs(x-150)<5||Math.abs(y-x*.3-40)<2||Math.hypot(x-60,y-140)<20) mask[y*w+x]=1;
sim.setMask(mask);
const read=()=>[0,1,2,3,4,5,6,7].map(i=>sim.layer(i).slice()), worst=(a,b)=>{ let m=0; a.forEach((l,k)=>{ for(let i=0;i<mask.length;i++) if(mask[i]) for(let c=0;c<4;c++) m=Math.max(m,Math.abs(l[i*4+c]-b[k][i*4+c])); }); return m; };
const before=read(); let bad=0; const check=(what,a)=>{ const d=worst(a,read()); console.log(what.padEnd(34),d===0?'unchanged':'CHANGED by '+d); bad+=d!==0; };
for(let i=0;i<4;i++) stroke(inks[i%3]); check('watercolor over and around',before);
stroke(inks[1],{air:true}); check('air',before); stroke(null,{scrape:true,knife:true}); check('scraping',before); sim.tilt=[.7,.7]; for(let i=0;i<300;i++) sim.step(); check('tilted for five seconds',before);
sim.dryLeft=160; for(let i=0;i<200;i++) sim.step(); check('drying the sheet',before);
sim.bake(); const ground=read(); sim.begin('ink'); for(const i of inks) stroke(i); stroke(null); for(let i=0;i<200;i++) sim.step(); check('ink and alcohol',ground);
sim.begin('wax'); const g2=read(); for(const i of inks) stroke(i,{knife:true}); stroke(null,{scrape:true,knife:true}); check('wax and scraping it',g2);
process.exit(bad?1:0);

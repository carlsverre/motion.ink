// Runs a scene on the software renderer in Node: node test/bench.mjs scene.js out.ppm [w h cells theme]
import { readFileSync, writeFileSync } from 'node:fs';
import { CpuSheet, loadSoft } from '../cpu.js';
import { MEDIA, pigment } from '../sim.js';
import { Cup, Stream } from '../cup.js';
const [,,scene,out,W=640,H=420,cells=200000,theme='light']=process.argv;
globalThis.ImageData=class{ constructor(d,w,h){ Object.assign(this,{data:d,width:w,height:h}); } };
let last; const canvas={getContext:()=>({putImageData:i=>{last=i}})};
const sim=new CpuSheet(canvas,await loadSoft(readFileSync(new URL('../soft.wasm',import.meta.url))));
sim.setTheme(theme); sim.resize(+W,+H,1,+cells);
let ticks=0, ms=0; const T=(n=1)=>{ const t=performance.now(); for(let i=0;i<n;i++){ sim.step(); ticks++; } ms+=performance.now()-t; };
await new (Object.getPrototypeOf(async()=>{}).constructor)('sim','T','MEDIA','pigment','Cup','Stream',readFileSync(scene,'utf8'))(sim,T,MEDIA,pigment,Cup,Stream);
const t=performance.now(); sim.draw();
let sum=0; for(const i of [0,1,2,3,4]) for(const v of sim.layer(i)) if(!Number.isFinite(v)) sum++;
console.log(`${sim.w}x${sim.h}, ${ticks} ticks, ${(ms/ticks).toFixed(1)} ms per tick, draw ${(performance.now()-t).toFixed(0)} ms, ${sum} bad values`);
const d=last.data, rgb=Buffer.alloc(W*H*3); for(let i=0,j=0;i<d.length;i+=4){ rgb[j++]=d[i]; rgb[j++]=d[i+1]; rgb[j++]=d[i+2]; }
writeFileSync(out,Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`),rgb]));

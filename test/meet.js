// How water, alcohol, dried paint and wax meet. Left to right, top: ink on wet watercolor, clear alcohol on wet watercolor,
// watercolor over wet ink. Middle: ink, alcohol and clean water on dried watercolor, ink on paper. Bottom: on wax.
const k=sim.scale, W=(h,o=.6)=>pigment(h,o,0), I=h=>pigment(h,.02,0), C=(h,g=.4)=>pigment(h,.06,g);
const drop=(ink,x,y,r,m='ink',n=16)=>{ sim.begin(m); for(let i=0;i<n;i++){ sim.stamp([{x0:x*k,y0:y*k,x1:(x+.01)*k,y1:y*k,r:r*k,dwell:MEDIA[m].dwell,weight:0,dry:0}],ink); T(); } };
const brush=(ink,x0,y0,x1,y1,r,m='watercolor',n=20)=>{ sim.begin(m); for(let i=0;i<n;i++){ const f=i/n,g=(i+1)/n; sim.stamp([{x0:(x0+(x1-x0)*f)*k,y0:(y0+(y1-y0)*f)*k,x1:(x0+(x1-x0)*g)*k,y1:(y0+(y1-y0)*g)*k,r:r*k,dwell:.035,weight:+!i|2*(i===n-1),dry:0}],ink); T(); } };
const knife=(ink,x0,y0,x1,y1,r)=>{ sim.begin('wax'); sim.bake(); const L=Math.hypot(x1-x0,y1-y0); for(let i=0;i<30;i++){ const f=i/30,g=(i+1)/30; sim.stamp([{x0:(x0+(x1-x0)*f)*k,y0:(y0+(y1-y0)*f)*k,x1:(x0+(x1-x0)*g)*k,y1:(y0+(y1-y0)*g)*k,r:r*k,dwell:L*f*k,weight:.9,dry:f*f*.4}],ink,{seed:y0*.37}); } };
let r0=99; Math.random=()=>(r0=r0*16807%2147483647)/2147483647;
brush(C('#1f6f86'),50,190,590,200,34); brush(C('#8fbf4a'),60,225,580,235,20); sim.dryLeft=160; T(170); sim.bake();            // dried
knife(W('#f2ead8'),40,320,310,325,48); knife(W('#c56a48'),330,320,600,325,48); knife(W('#f2ead8'),330,350,600,352,14);
brush(C('#3048b0',1),50,60,370,64,40); brush(C('#f8d33a',.1),60,95,360,95,14);
drop(I('#e0307f'),120,65,13); drop(null,250,65,13); drop(I('#12a5b8'),480,60,16); brush(C('#dd4377',.1),440,75,600,70,16);
drop(I('#14202c'),90,205,11); drop(null,190,205,13); brush(null,260,180,330,235,10); brush(null,330,235,260,180,10); drop(I('#14202c'),620,200,9);
drop(I('#14202c'),100,320,14); drop(I('#14202c'),400,320,14); drop(I('#1f6f86'),190,330,16); drop(null,500,320,14); drop(null,270,315,12); brush(C('#3048b0',1),560,280,570,370,14);
T(typeof WAIT==='number'?WAIT:200);

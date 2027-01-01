// The palette knife on wax, thick wax, wet and dry watercolor; one pass, and several. Positions in css pixels.
const k=sim.scale, W=(h,o=.45)=>pigment(h,o,0);
function knife(ink,path,r,o={},press=.6){ let run=0; const seed=path[0][0]*.37+path[0][1]; let [x,y]=path[0], n=Math.ceil(Math.hypot(path[0][0]-path[1][0],path[0][1]-path[1][1])/5);
  for(let j=1;j<path.length;j++) for(let i=1;i<=n;i++){ const a=path[j-1],b=path[j],nx=a[0]+(b[0]-a[0])*i/n,ny=a[1]+(b[1]-a[1])*i/n,d=Math.hypot(nx-x,ny-y); if(d<2) continue;
    sim.stamp([{x0:x*k,y0:y*k,x1:nx*k,y1:ny*k,r:r*k,dwell:run*k,weight:o.scrape?0:.8,dry:o.scrape?press:Math.min(1.1,(run/(r*26+260))**2)}],ink,{seed,...o}); run+=d; x=nx; y=ny; } }
function brush(ink,x0,x1,y,r){ for(let i=0;i<30;i++){ const f=i/30; sim.stamp([{x0:(x0+(x1-x0)*f)*k,y0:y*k,x1:(x0+(x1-x0)*(f+1/30))*k,y1:y*k,r:r*k,dwell:.03,weight:0,dry:0}],ink); T(); } }
const S={scrape:true}; sim.suit('wax'); sim.begin('watercolor'); brush(pigment('#2b55c4',.06,.35),60,290,330,45); T(500); sim.begin('wax'); sim.bake();
knife(W('#1f9d9b'),[[60,90],[330,90]],60); sim.bake(); knife(W('#d93030'),[[50,80],[330,100]],60); knife(W('#d93030'),[[330,80],[50,100]],60); knife(null,[[70,60],[190,75]],18,S); for(let i=0;i<5;i++) knife(null,[[210,45],[230,150]],16,S,.9); knife(null,[[280,40],[290,150]],12,S,.3); sim.bake(); knife(W('#f7cf2e'),[[420,90],[600,100]],50); knife(W('#f7cf2e'),[[600,80],[420,110]],50);
for(let i=0;i<3;i++) knife(null,[[440,50],[560,140]],14,S); 
knife(null,[[110,280],[130,390]],18,S); for(let i=0;i<6;i++) knife(null,[[200,280],[230,390]],18,S,.9);
sim.begin('watercolor'); brush(pigment('#7a3fb0',.06,.35),380,590,320,42); knife(null,[[400,300],[520,330]],18,S); T(120);

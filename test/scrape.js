// A large, dry coat of wax, and the knife scraping wet watercolor, dried watercolor and wax. Positions in css pixels.
const k=sim.scale, W=(h,o=.45)=>pigment(h,o,0);
function knife(ink,path,r,o={}){ let run=0; const seed=path[0][0]*.37+path[0][1]; let [x,y]=path[0];
  for(let j=1;j<path.length;j++) for(let i=1;i<=24;i++){ const a=path[j-1],b=path[j],nx=a[0]+(b[0]-a[0])*i/24,ny=a[1]+(b[1]-a[1])*i/24,d=Math.hypot(nx-x,ny-y); if(d<2) continue;
    sim.stamp([{x0:x*k,y0:y*k,x1:nx*k,y1:ny*k,r:r*k,dwell:run*k,weight:o.scrape?+!run:.8,dry:o.scrape?.7:Math.min(1.1,(run/(r*26+260))**2)}],ink,{seed,...o}); run+=d; x=nx; y=ny; } }
function brush(ink,x0,x1,y,r){ for(let i=0;i<30;i++){ const f=i/30; sim.stamp([{x0:(x0+(x1-x0)*f)*k,y0:y*k,x1:(x0+(x1-x0)*(f+1/30))*k,y1:y*k,r:r*k,dwell:.03,weight:0,dry:0}],ink); T(); } }
sim.suit('wax'); sim.begin('watercolor'); brush(pigment('#2b55c4',.06,.35),60,290,330,45); T(500); sim.begin('wax'); sim.bake();
knife(W('#d93030'),[[80,90],[330,110]],70); sim.bake(); knife(W('#f7cf2e'),[[420,90],[580,100]],26); sim.bake(); knife(W('#1f9d9b'),[[420,120],[590,110]],26);
knife(null,[[130,20],[200,190]],16,{scrape:true}); knife(null,[[470,60],[500,160]],10,{scrape:true}); knife(null,[[540,60],[560,160]],10,{scrape:true}); knife(null,[[540,60],[560,160]],10,{scrape:true});
knife(null,[[110,270],[170,400]],20,{scrape:true}); knife(null,[[200,270],[260,400]],20,{scrape:true}); knife(null,[[200,270],[260,400]],20,{scrape:true});
sim.begin('watercolor'); brush(pigment('#7a3fb0',.06,.35),380,590,320,42); knife(null,[[400,290],[560,350]],14,{scrape:true}); T(150);

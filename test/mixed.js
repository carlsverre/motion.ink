// Wax, ink, alcohol, water and the knife together. Positions in css pixels.
const k=sim.scale, W=(h,o=.45)=>pigment(h,o,0), I=h=>pigment(h,.02,0); let rs=7; const R=()=>(rs=rs*16807%2147483647)/2147483647;
function knife(ink,path,r,o={}){ let run=0; const seed=path[0][0]*.37+path[0][1]; let [x,y]=path[0]; if(ink){ sim.begin('wax'); sim.bake(); }
  for(let j=1;j<path.length;j++) for(let i=1;i<=24;i++){ const a=path[j-1],b=path[j],nx=a[0]+(b[0]-a[0])*i/24,ny=a[1]+(b[1]-a[1])*i/24,d=Math.hypot(nx-x,ny-y); if(d<2) continue;
    sim.stamp([{x0:x*k,y0:y*k,x1:nx*k,y1:ny*k,r:r*k,dwell:run*k,weight:o.scrape?+!run:.8,dry:o.scrape?.7:Math.min(1.1,(run/(r*26+260))**2)}],ink,{seed,...o}); run+=d; x=nx; y=ny; } }
function brush(ink,x0,y0,x1,y1,r,m='watercolor',n=24){ sim.begin(m); for(let i=0;i<n;i++){ const f=i/n,g=(i+1)/n; sim.stamp([{x0:(x0+(x1-x0)*f)*k,y0:(y0+(y1-y0)*f)*k,x1:(x0+(x1-x0)*g)*k,y1:(y0+(y1-y0)*g)*k,r:r*k,dwell:MEDIA[m].dwell,weight:0,dry:0}],ink); T(); } }
const wc=h=>pigment(h,.06,.35);
brush(wc('#8fbf4a'),330,60,600,80,40); brush(wc('#1f6f86'),40,90,330,130,75); brush(wc('#1f9d9b'),300,200,470,220,55); brush(wc('#2b55c4'),40,330,200,380,50); T(300);
knife(W('#f6f4ee',.7),[[320,60],[610,70]],60); knife(W('#f6f4ee',.7),[[610,190],[330,200]],50); knife(W('#f6f4ee',.7),[[60,300],[420,330]],70); knife(W('#1f6f86'),[[60,120],[330,150]],50);
brush(I('#14202c'),120,150,300,170,20,'ink'); brush(I('#14202c'),500,120,530,210,26,'ink'); brush(I('#14202c'),360,330,370,370,16,'ink'); brush(I('#1f6f86'),420,220,430,221,26,'ink'); T(80);
brush(null,470,140,475,141,12,'ink'); brush(null,200,330,203,331,20,'ink'); T(160);
knife(W('#ee7b22',.8),[[90,60],[110,75]],12); knife(W('#ee7b22',.8),[[130,230],[150,245]],12); knife(null,[[300,180],[310,260]],12,{scrape:true}); knife(null,[[440,300],[600,330]],26,{scrape:true});

// Cold wax: two layers scraped back, then watercolor, ink and acrylic over it. Positions in css pixels.
const k=sim.scale, W=(h,o=.45)=>pigment(h,o,0);
function knife(ink,path,r,press=.85,bake=true){ sim.begin('wax'); if(bake&&ink) sim.bake(); let run=0; const seed=path[0][0]*.37+path[0][1]; let [x,y]=path[0];
  for(let j=1;j<path.length;j++) for(let i=1;i<=20;i++){ const a=path[j-1],b=path[j],nx=a[0]+(b[0]-a[0])*i/20,ny=a[1]+(b[1]-a[1])*i/20,d=Math.hypot(nx-x,ny-y); if(d<2) continue;
    sim.stamp([{x0:x*k,y0:y*k,x1:nx*k,y1:ny*k,r:r*k,dwell:run*k,weight:press,dry:Math.min(1.1,(run/(r*26+260))**2)}],ink,{seed}); run+=d; x=nx; y=ny; } }
sim.suit('wax');
knife(W('#c56a48'),[[60,80],[300,70]],38); knife(W('#c56a48'),[[300,130],[60,140]],38,.85,false);
knife(W('#4c6a88'),[[50,100],[310,110]],42); 
for(let i=0;i<4;i++) knife(null,[[90+i*50,60],[130+i*50,160]],4);
knife(W('#f0e4c4',.5),[[340,60],[600,120]],34); knife(W('#d9a03c',.4),[[600,60],[340,160]],20);
knife(W('#f0e4c4',.5),[[60,260],[600,250]],22);
sim.begin('watercolor'); const wc=pigment('#3048b0',.06,1); let px=100; sim.stamp([],wc);
for(const [y0,x] of [[200,120],[200,190]]) for(let i=0;i<30;i++){ sim.stamp([{x0:x*k,y0:(y0+i*4)*k,x1:x*k,y1:(y0+i*4+4)*k,r:20*k,dwell:.035,weight:0,dry:0}],wc); T(); } T(200);
sim.begin('ink'); for(let i=0;i<20;i++){ sim.stamp([{x0:330*k,y0:250*k,x1:330.01*k,y1:250*k,r:14*k,dwell:.22,weight:0,dry:0}],pigment('#e0307f',.02,0)); T(); } T(120);
sim.begin('acrylic'); const c=new Cup(26000*k*k,['#f3f1ea','#1fa36b','#143f78'].map(h=>pigment(h,.9,0))), s=new Stream(470*k,240*k); while(!c.empty){ s.land(sim,c,500*k,240*k,c.pour(null),k); T(); } T(100);

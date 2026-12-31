const k=sim.scale; const drop=(ink,x,y,r,n)=>{ sim.begin(sim.med); for(let i=0;i<n;i++){ const ac=sim.med==='acrylic'; sim.stamp([{x0:(x-.01)*k,y0:y*k,x1:x*k,y1:y*k,r:r*k,dwell:MEDIA[sim.med].dwell,weight:ac?Math.min(1,10/(r*k)):(i==0?3:0),dry:0}],ink); T(); } };
sim.med='acrylic'; sim.suit('acrylic'); const pal=['#e42024','#ffc99a','#92a378'].map(h=>pigment(h,.9,0));

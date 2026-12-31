// One cup held still, one dragged in a zigzag. Positions in css pixels.
const k=sim.scale, inks=(...c)=>c.map(h=>pigment(h,.9,0)); sim.med='acrylic'; sim.suit('acrylic'); sim.begin('acrylic');
function pour(path,volume,colors,ticks){ const c=new Cup(volume*k*k,inks(...colors)), s=new Stream(path[0][0]*k,path[0][1]*k);
  for(let i=0;i<ticks&&!c.empty;i++){ const f=Math.min(.9999,i/ticks)*(path.length-1), j=f|0, a=path[j], b=path[Math.min(j+1,path.length-1)]; s.land(sim,c,(a[0]+(b[0]-a[0])*(f-j))*k,(a[1]+(b[1]-a[1])*(f-j))*k,c.pour(null),k); T(); } return c; }
pour([[170,210],[172,212]],90000,['#f4c430','#1fa36b','#e8792b','#2f6fd0','#f3f1ea'],400);
pour([[380,60],[600,110],[380,170],[600,230],[380,300],[560,370]],60000,['#19191c','#f3f1ea'],300); T(60);

// The older, the harder: old teal wax, then yellow, then fresh red; 1, 2, 4, 8 and 20 passes of the knife. Below: watercolor, dry since
// the last change of medium, and older. Positions in css pixels.
const k=sim.scale, W=h=>pigment(h,.45,0), S={scrape:true};
function knife(ink,a,b,r,o={},press=.6){ let run=0, [x,y]=a; const seed=a[0]*.37+a[1], n=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])/5);
  for(let i=1;i<=n;i++){ const nx=a[0]+(b[0]-a[0])*i/n, ny=a[1]+(b[1]-a[1])*i/n, d=Math.hypot(nx-x,ny-y); sim.stamp([{x0:x*k,y0:y*k,x1:nx*k,y1:ny*k,r:r*k,dwell:run*k,weight:o.scrape?0:.8,dry:o.scrape?press:0}],ink,{seed:o.scrape?seed+x*0:seed,...o}); run+=d; x=nx; y=ny; } }
function brush(ink,x0,x1,y,r){ for(let i=0;i<30;i++){ const f=i/30; sim.stamp([{x0:(x0+(x1-x0)*f)*k,y0:y*k,x1:(x0+(x1-x0)*(f+1/30))*k,y1:y*k,r:r*k,dwell:.03,weight:0,dry:0}],ink); T(); } }
sim.suit('wax'); sim.begin('watercolor'); brush(pigment('#2b55c4',.06,.35),60,290,330,45); T(300); sim.begin('wax'); knife(W('#1f9d9b'),[600,385],[610,386],8); sim.begin('watercolor'); brush(pigment('#7a3fb0',.06,.35),360,580,330,45); T(300); sim.begin('wax');
for(const c of ['#1f9d9b','#f7cf2e','#d93030']){ sim.bake(); for(const y of [70,110,150]) knife(W(c),[40,y],[600,y+4],34); for(const y of [60,150]) knife(W(c),[600,y],[40,y+4],34); }
[1,2,4,8,20].forEach((n,j)=>{ for(let i=0;i<n;i++) knife(null,[90+j*110,50],[100+j*110,180],20,S); });
for(const x of [110,420]) [1,4,12].forEach((n,j)=>{ for(let i=0;i<n;i++) knife(null,[x+j*60,280],[x+6+j*60,390],14,S); });

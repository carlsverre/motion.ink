// The vessel for pouring, seen from the side, with its lip at the origin (y down, cup width 1).
// Everything follows from its geometry: the liquid stays level, so tilting lifts the surface over the lip,
// the head above the lip sets the flow, and what is left stays in until the cup tilts further.
const SHAPE=[[0,0],[1,0],[.88,1.2],[.12,1.2]], AREA=1.056;

const area=p=>{ let a=0; for(let i=0;i<p.length;i++){ const [x,y]=p[i],[u,v]=p[(i+1)%p.length]; a+=x*v-u*y; } return Math.abs(a)/2; };
function below(p,l){ const o=[]; for(let i=0;i<p.length;i++){ const a=p[i], b=p[(i+1)%p.length];
  if(a[1]>=l) o.push(a); if((a[1]>=l)!==(b[1]>=l)){ const t=(l-a[1])/(b[1]-a[1]); o.push([a[0]+(b[0]-a[0])*t,l]); } } return o; }

export class Cup {
  // layers: inks from the bottom up; volume in cells times film height
  constructor(volume,inks){
    this.volume=volume; this.fill=.86; this.angle=0; this.flow=0; this.drip=0;
    const n=inks.length>1?inks.length*(inks.length>3?2:3)+1:1, w=Array.from({length:n},()=>inks.length>1?.45+Math.random():1), sum=w.reduce((a,b)=>a+b); let at=0;
    this.layers=w.map((x,i)=>({ink:inks[i%inks.length],top:at+=x/sum*.86}));
  }
  get empty(){ return this.fill<.012; }
  get ink(){ return (this.layers.find(l=>l.top>=this.fill)??this.layers.at(-1)).ink; }
  body(){ const c=Math.cos(this.angle), s=Math.sin(this.angle); return SHAPE.map(([x,y])=>[x*c+y*s,y*c-x*s]); }
  level(p,f){ let a=Math.min(...p.map(q=>q[1])), b=Math.max(...p.map(q=>q[1])); for(let i=0;i<18;i++){ const m=(a+b)/2; area(below(p,m))>f*AREA?a=m:b=m; } return (a+b)/2; }
  // One tick. want: the angle a pen asks for, or null to tilt just enough for an even stream. Returns the volume that left.
  pour(want){
    const rate=want==null?(this.flow<.0024?Math.min(.13,(.0024-this.flow)*55):-.004):Math.max(-.16,Math.min(.16,want-this.angle));
    this.angle=Math.min(2.35,Math.max(0,this.angle+rate));
    const head=Math.max(0,-this.level(this.body(),this.fill)-.004);
    this.flow+=(Math.min(.012,.09*head**1.5)-this.flow)*.5; if(this.angle>2.1&&this.fill<.05) this.flow=Math.max(this.flow,.0006);
    const out=Math.min(this.fill,this.flow); this.fill-=out; if(this.empty) this.fill=0; return out*this.volume;
  }
  // The colors that run over the lip together: the top layer and thin films of the ones next to it.
  strands(){ const L=this.layers, i=Math.max(0,L.findIndex(l=>l.top>=this.fill)), n=L.length; return [L[i].ink,L[Math.max(0,i-1)].ink,L[Math.min(n-1,i+1)].ink]; }
  right(){ this.angle*=.8; this.flow=0; if(this.angle<.01) this.angle=0; }
  // svg markup, lip at (x,y), s pixels wide; the stream falls to (x,y+drop)
  draw(x,y,s,drop,width){
    const p=this.body(), path=q=>q.length<3?'':'M'+q.map(([a,b])=>`${(x+a*s).toFixed(1)} ${(y+b*s).toFixed(1)}`).join('L')+'Z';
    let o='', from=0; const lids=[];
    for(const l of this.layers){ if(from>=this.fill) break; lids.push([Math.min(l.top,this.fill),l.ink.hex]); from=l.top; }
    for(const [top,hex] of lids.reverse()) o+=`<path d="${path(below(p,this.level(p,top)))}" fill="${hex}"/>`;
    if(width>.5) this.strands().slice(0,2).forEach((ink,i)=>{ const w=width*(i?.25:.8), l=x+(i?width*.2:0), top=2.5+width*.6; // drawn out thin by its fall
      o+=`<path d="M${l-top} ${y-1}C${l-w/2} ${y+drop*.15} ${l-w/2} ${y+drop*.3} ${l-w/2} ${y+drop}H${l+w/2}C${l+w/2} ${y+drop*.3} ${l+w/2} ${y+drop*.15} ${l+1} ${y-1}Z" fill="${ink.hex}"/>`; });
    const [L,R,A,B]=p.map(([a,b])=>`${(x+a*s).toFixed(1)} ${(y+b*s).toFixed(1)}`);
    return o+`<path class="glass" d="M${L}L${B}L${A}L${R}"/>`;
  }
}

// The thread of paint between lip and sheet. It is thin, carries a few colors side by side, turns slowly, and coils or
// folds where it lands. What it brings pushes the paint that is already there outwards; that is what draws the rings.
export class Stream {
  constructor(x,y){ this.x=x; this.y=y; this.t=Math.random()*99; this.coil=0; this.cx=this.cy=0; this.width=0; this.wait=0; }
  // One tick: lip above (x,y) in cells, unit = cells per css pixel, V = volume. Stamps onto the sheet.
  land(sim,cup,x,y,V,unit){
    const px=this.x, py=this.y; this.x+=(x-px)*.7; this.y+=(y-py)*.7; this.t++;
    this.wait+=V; if(this.wait<4*unit*unit){ this.width*=.7; return; } V=this.wait; this.wait=0;
    const flow=V/(unit*unit), move=Math.hypot(this.x-px,this.y-py)/unit;
    const core=Math.max(1.5,Math.min(8,1.1+Math.sqrt(flow)*.24)*unit), r=Math.max(core*1.5,Math.sqrt(V/1.7)); this.width=2*core/unit;
    const wob=(3.6+Math.min(3.4,move*.5))*unit*Math.min(1,14/Math.sqrt(flow)), n=Math.min(5,1+Math.ceil(move/4)), path=[[px+this.cx,py+this.cy]];
    for(let i=1;i<=n;i++){ this.coil+=(.3+move*.2)/n; this.cx=Math.cos(this.coil)*wob; this.cy=Math.sin(this.coil)*wob; path.push([px+(this.x-px)*i/n+this.cx,py+(this.y-py)*i/n+this.cy]); }
    const len=Math.hypot(this.x-px,this.y-py), turn=this.t*.021+1.3*Math.sin(this.t*.057)+.5*Math.sin(this.t*.13), inks=cup.strands(), weight=V/sim.m.water/(Math.PI*r*r*.5+1.33*r*len);
    inks.forEach((ink,j)=>{ if(j&&ink===inks[0]) return; const a=turn+j*2.6, d=j?core*1.5:0, dx=Math.cos(a)*d, dy=Math.sin(a)*d, c=j?core*(.7+.4*Math.sin(this.t*.09+j*2)):core;
      if(!j) sim.stamp([{x0:px,y0:py,x1:this.x,y1:this.y,r,dwell:0,weight,dry:0}],ink);
      sim.stamp(path.slice(1).map((q,i)=>({x0:path[i][0]+dx,y0:path[i][1]+dy,x1:q[0]+dx,y1:q[1]+dy,r:c,dwell:0,weight:1,dry:1})),ink,{water:0}); });
  }
}

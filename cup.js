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
    const n=inks.length>1?inks.length*(inks.length>3?3:4)+1:1, w=Array.from({length:n},()=>inks.length>1?.45+Math.random():1), sum=w.reduce((a,b)=>a+b); let at=0;
    this.layers=w.map((x,i)=>({ink:inks[i%inks.length],top:at+=x/sum*.86}));
  }
  get empty(){ return this.fill<.012; }
  get ink(){ return (this.layers.find(l=>l.top>=this.fill)??this.layers.at(-1)).ink; }
  body(){ const c=Math.cos(this.angle), s=Math.sin(this.angle); return SHAPE.map(([x,y])=>[x*c+y*s,y*c-x*s]); }
  level(p,f){ let a=Math.min(...p.map(q=>q[1])), b=Math.max(...p.map(q=>q[1])); for(let i=0;i<18;i++){ const m=(a+b)/2; area(below(p,m))>f*AREA?a=m:b=m; } return (a+b)/2; }
  // One tick. want: the angle a pen asks for, or null to tilt just enough for an even stream. Returns the volume that left.
  pour(want){
    const rate=want==null?(this.flow<.0024?Math.min(.05,.012+(.0024-this.flow)*16):-.004):Math.max(-.09,Math.min(.075,want-this.angle));
    this.angle=Math.min(2.35,Math.max(0,this.angle+rate));
    const head=Math.max(0,-this.level(this.body(),this.fill)-.004);
    this.flow+=(Math.min(.02,.09*head**1.5)-this.flow)*.35; if(this.angle>2.1&&this.fill<.05) this.flow=Math.max(this.flow,.0006);
    const out=Math.min(this.fill,this.flow); this.fill-=out; if(this.empty) this.fill=0; return out*this.volume;
  }
  right(){ this.angle*=.8; this.flow=0; if(this.angle<.01) this.angle=0; }
  // svg markup, lip at (x,y), s pixels wide; the stream falls to (x,y+drop)
  draw(x,y,s,drop,width){
    const p=this.body(), path=q=>q.length<3?'':'M'+q.map(([a,b])=>`${(x+a*s).toFixed(1)} ${(y+b*s).toFixed(1)}`).join('L')+'Z';
    let o='', from=0; const lids=[];
    for(const l of this.layers){ if(from>=this.fill) break; lids.push([Math.min(l.top,this.fill),l.ink.hex]); from=l.top; }
    for(const [top,hex] of lids.reverse()) o+=`<path d="${path(below(p,this.level(p,top)))}" fill="${hex}"/>`;
    if(width>0) o+=`<path d="M${x-1} ${y-1}C${x-width*.9} ${y+drop*.2} ${x-width/2} ${y+drop*.5} ${x-width/2} ${y+drop}H${x+width/2}C${x+width/2} ${y+drop*.5} ${x+width*.3} ${y+drop*.2} ${x+3} ${y-1}Z" fill="${this.ink.hex}"/>`;
    const [L,R,A,B]=p.map(([a,b])=>`${(x+a*s).toFixed(1)} ${(y+b*s).toFixed(1)}`);
    return o+`<path class="glass" d="M${L}L${B}L${A}L${R}"/>`;
  }
}

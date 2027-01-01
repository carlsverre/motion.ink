// Blue painter's tape. Strips are kept as paths in css pixels, drawn on their own canvas above the painting, and handed to the
// sheet as a mask of its cells: a wall for everything the engines do, so nothing gets on, under or out of it.
export class Tape {
  strips=[]; now=null;
  constructor(canvas){ this.canvas=canvas; this.ctx=canvas.getContext('2d'); this.done=document.createElement('canvas'); this.grid=document.createElement('canvas'); this.crepe=crepe(); }
  get any(){ return this.strips.some(s=>!s.peel); }
  size(w,h,dpr){ for(const c of [this.canvas,this.done]){ c.width=Math.round(w*dpr); c.height=Math.round(h*dpr); } this.dpr=dpr; this.redraw(); }
  redraw(){ const d=this.done.getContext('2d'); d.setTransform(1,0,0,1,0,0); d.clearRect(0,0,this.done.width,this.done.height); d.setTransform(this.dpr,0,0,this.dpr,0,0); for(const s of this.strips) this.draw(d,s); this.show(); }
  show(){ const {ctx:c,canvas}=this; c.setTransform(1,0,0,1,0,0); c.clearRect(0,0,canvas.width,canvas.height); c.drawImage(this.done,0,0); if(this.now){ c.setTransform(this.dpr,0,0,this.dpr,0,0); this.draw(c,this.now); } }
  start(x,y,width,peel){ this.now={width,peel,pts:[[x,y]]}; }
  // returns true when the strip got longer
  pull(x,y){ const p=this.now?.pts, l=p?.at(-1); if(!l||Math.hypot(x-l[0],y-l[1])<(p.length>1?3:1)) return false; p.push([+x.toFixed(1),+y.toFixed(1)]); return true; }
  end(){ const s=this.now; this.now=null; if(!s||(s.pts.length<2&&!s.peel)) return this.show(); if(!s.peel) straighten(s); this.strips.push(s); if(!this.any) this.strips=[]; this.redraw(); }
  clear(){ this.strips=[]; this.now=null; this.redraw(); }
  path(c,s){ const p=s.pts; c.beginPath(); c.moveTo(...p[0]); if(p.length<2) c.lineTo(p[0][0]+.01,p[0][1]);
    for(let i=1;i<p.length-1;i++) c.quadraticCurveTo(...p[i],(p[i][0]+p[i+1][0])/2,(p[i][1]+p[i+1][1])/2); if(p.length>1) c.lineTo(...p.at(-1)); }
  draw(c,s){
    c.save(); c.lineJoin='round'; c.lineCap=s.peel?'round':'butt'; c.lineWidth=s.width; this.path(c,s);
    if(s.peel){ c.globalCompositeOperation='destination-out'; c.stroke(); c.restore(); return; }
    c.save(); c.shadowColor='#00000055'; c.shadowBlur=3*this.dpr; c.shadowOffsetY=this.dpr; c.strokeStyle='#2c74d6'; c.stroke(); c.restore();
    const a=s.pts[0], b=s.pts.at(-1), t=c.createPattern(this.crepe,'repeat'); t.setTransform(new DOMMatrix().translateSelf(...a).rotateSelf(Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI).scaleSelf(.5)); c.strokeStyle=t; c.stroke();
    c.restore();
  }
  // One byte per cell, 1 under tape. The same paths, drawn on the grid of the sheet.
  mask(w,h,scale){
    const all=this.now?[...this.strips,this.now]:this.strips, out=new Uint8Array(w*h); if(!all.some(s=>!s.peel)) return out;
    const g=this.grid; g.width=w; g.height=h; const c=g.getContext('2d',{willReadFrequently:true}); c.setTransform(scale,0,0,scale,0,0);
    for(const s of all){ c.lineJoin='round'; c.lineCap=s.peel?'round':'butt'; c.lineWidth=Math.max(s.width,1.5/scale); c.globalCompositeOperation=s.peel?'destination-out':'source-over'; this.path(c,s); c.stroke(); }
    const d=c.getImageData(0,0,w,h).data; for(let i=0,j=3;i<out.length;i++,j+=4) out[i]=d[j]>110?1:0; return out;
  }
}
// Tape is stiff: a strip that was meant to be straight is.
function straighten(s){ const p=s.pts, a=p[0], b=p.at(-1), l=Math.hypot(b[0]-a[0],b[1]-a[1]); if(l<8) return;
  if(p.every(q=>Math.abs((q[0]-a[0])*(b[1]-a[1])-(q[1]-a[1])*(b[0]-a[0]))/l<Math.max(4,l*.03,s.width*.12))) s.pts=[a,b]; }
// Crepe paper: fine irregular wrinkles across the strip.
function crepe(){ const c=document.createElement('canvas'); c.width=c.height=256; const x=c.getContext('2d'), d=x.createImageData(256,256); let r=5; const R=()=>(r=r*16807%2147483647)/2147483647;
  const col=Float32Array.from({length:256},R), wav=Float32Array.from({length:256},()=>(R()-.5)*3);
  for(let j=0;j<256;j++) for(let i=0;i<256;i++){ const u=i+wav[j>>4]*(1-(j&15)/16)+wav[(j>>4)+1&255]*(j&15)/16, k=Math.floor(u)&255, f=u-Math.floor(u), v=(col[k]*(1-f)+col[k+1&255]*f-.5)*.3+(R()-.5)*.1, o=(j*256+i)*4;
    d.data[o]=44+v*110; d.data[o+1]=112+v*130; d.data[o+2]=214+v*110; d.data[o+3]=255; }
  x.putImageData(d,0,0); return c; }

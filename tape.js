// Blue painter's tape, in straight pieces: [x0,y0,x1,y1,width] in css pixels. They are drawn on their own canvas above the painting
// and handed to the sheet as a mask of its cells: a wall for everything the engines do, so nothing gets on, under or out of it.
export class Tape {
  strips=[]; now=null;
  constructor(canvas){ this.canvas=canvas; this.grid=document.createElement('canvas'); this.crepe=crepe(); }
  get any(){ return this.strips.length>0; }
  size(w,h,dpr){ this.canvas.width=Math.round(w*dpr); this.canvas.height=Math.round(h*dpr); this.dpr=dpr; this.draw(); }
  start(x,y,width){ this.now=[x,y,x,y,width]; }
  pull(x,y){ const s=this.now; s[2]=x; s[3]=y; // it clicks to level, upright and diagonal when nearly so
    const a=Math.atan2(y-s[1],x-s[0]), b=Math.round(a/(Math.PI/4))*Math.PI/4, l=Math.hypot(x-s[0],y-s[1]); if(Math.abs(a-b)<.03){ s[2]=s[0]+Math.cos(b)*l; s[3]=s[1]+Math.sin(b)*l; } this.draw(); }
  // Pressed down on the sheet. Too short a piece is none.
  end(){ const s=this.now; this.now=null; const ok=s&&Math.hypot(s[2]-s[0],s[3]-s[1])>6; if(ok) this.strips.push(s.map(v=>Math.round(v*10)/10)); this.draw(); return ok; }
  // Takes off the topmost piece at a point and returns it.
  peel(x,y,slack=8){ for(let i=this.strips.length-1;i>=0;i--){ const [a,b,c,d,w]=this.strips[i], l=Math.hypot(c-a,d-b), ux=(c-a)/l, uy=(d-b)/l, t=(x-a)*ux+(y-b)*uy, n=Math.abs((x-a)*uy-(y-b)*ux);
    if(n<w/2+slack&&t>-slack&&t<l+slack){ const [s]=this.strips.splice(i,1); this.draw(); return s; } } return null; }
  clear(){ this.strips=[]; this.now=null; this.draw(); }
  draw(){ const c=this.canvas.getContext('2d'); c.setTransform(1,0,0,1,0,0); c.clearRect(0,0,this.canvas.width,this.canvas.height); for(const s of this.strips) this.piece(c,s); if(this.now) this.piece(c,this.now,true); }
  piece(c,[x0,y0,x1,y1,w],held){
    const l=Math.hypot(x1-x0,y1-y0); if(l<2) return; const k=this.dpr, tooth=i=>((i*7919+Math.round(w*13))%7)/7*Math.min(3,w*.12);
    c.save(); c.setTransform(k,0,0,k,0,0); c.translate(x0,y0); c.rotate(Math.atan2(y1-y0,x1-x0));
    c.beginPath(); const n=Math.max(3,Math.round(w/3)); for(let i=0;i<=n;i++) c.lineTo(tooth(i),w*(i/n-.5)); for(let i=n;i>=0;i--) c.lineTo(l-tooth(i+3),w*(i/n-.5)); c.closePath();   // ends torn off
    c.save(); c.shadowColor=held?'#00000066':'#00000040'; c.shadowBlur=(held?14:2.5)*k; c.shadowOffsetY=(held?7:.8)*k; c.fillStyle='#2f74d0'; c.globalAlpha=held?.9:1; c.fill(); c.restore();
    c.clip(); c.globalAlpha=held?.75:1; const t=c.createPattern(this.crepe,'repeat'); t.setTransform(new DOMMatrix().scaleSelf(.5)); c.fillStyle=t; c.fillRect(0,-w/2,l,w);
    const g=c.createLinearGradient(0,-w/2,0,w/2); g.addColorStop(0,'#ffffff30'); g.addColorStop(.08,'#ffffff10'); g.addColorStop(.9,'#00000000'); g.addColorStop(1,'#00000028'); c.fillStyle=g; c.fillRect(0,-w/2,l,w);
    c.restore(); }
  // One byte per cell, 1 under tape.
  mask(w,h,scale){
    const out=new Uint8Array(w*h), g=this.grid; g.width=w; g.height=h; const c=g.getContext('2d',{willReadFrequently:true}); c.setTransform(scale,0,0,scale,0,0);
    for(const [a,b,x,y,wide] of this.strips){ c.lineWidth=Math.max(wide,1.5/scale); c.beginPath(); c.moveTo(a,b); c.lineTo(x,y); c.stroke(); }
    const d=c.getImageData(0,0,w,h).data; for(let i=0,j=3;i<out.length;i++,j+=4) out[i]=d[j]>110?1:0; return out; }
}
// Crepe paper: soft, irregular wrinkles across the strip.
function crepe(){ const S=256, c=document.createElement('canvas'); c.width=c.height=S; const x=c.getContext('2d'), d=x.createImageData(S,S); let r=5; const R=()=>(r=r*16807%2147483647)/2147483647;
  const fine=Float32Array.from({length:S},R), broad=Float32Array.from({length:S/8},R), sway=Float32Array.from({length:S/8},()=>(R()-.5)*9), at=(a,u)=>{ const i=Math.floor(u), f=u-i, n=a.length; return a[((i%n)+n)%n]*(1-f)+a[((i+1)%n+n)%n]*f; };
  for(let j=0;j<S;j++) for(let i=0;i<S;i++){ const u=i+at(sway,j/8), v=(at(fine,u/2)-.5)*.11+(at(broad,u/8)-.5)*.12+(R()-.5)*.035, o=(j*S+i)*4; d.data[o]=47+v*130; d.data[o+1]=116+v*140; d.data[o+2]=208+v*120; d.data[o+3]=255; }
  x.putImageData(d,0,0); return c; }

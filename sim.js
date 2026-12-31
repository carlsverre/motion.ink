// What both renderers share: the media, pigment optics, and which sheet is on the table.

// Time is in substeps, length in grid cells, film height in brush loads.
export const MEDIA = {
  watercolor: { id:0, paper:0, steps:6, G:.11, relief:.05, sigma:.012, mu:.004, visc:.05, marB:0, pin:.26, ragged:1.2, damp:.75, finger:.3, tilt:.012,
    mar:0, diff:.06, capD:.05, absorb:.0006, evap:.0005, evapEdge:60, evapS:.0016, settle:.0025, lift:.0025, lag:0, bDecay:.02, nucleate:0,
    water:.55, load:1, surf:0, dwell:.035 },
  acrylic: { id:1, paper:1, steps:10, G:.075, relief:.03, sigma:.009, mu:.022, visc:.12, marB:.0006, pin:.27, ragged:.1, damp:0, finger:0, tilt:.02,
    mar:.045, diff:0, capD:0, absorb:0, evap:.000015, evapEdge:0, evapS:.01, settle:0, lift:0, lag:.012, bDecay:.004, nucleate:.0035,
    water:.55, load:3.2, surf:.5, dwell:0 },
  ink: { id:2, paper:2, steps:8, G:.15, relief:.02, sigma:.004, mu:.002, visc:.06, marB:.05, pin:.03, ragged:2, damp:0, finger:.98, tilt:.008,
    mar:.18, diff:.004, capD:0, absorb:0, evap:.0003, evapEdge:30, evapS:.02, settle:.0008, lift:.05, lag:0, bDecay:.012, nucleate:0,
    water:.4, load:3, surf:.35, dwell:.22 },
  // Beeswax paste under a knife. It stays where it is put (still), so it needs no flow.
  wax: { id:3, paper:0, still:true, steps:0, tilt:0, water:0, load:1.5, surf:0, dwell:0 },
};

// diffuse reflectance of the bare sheet, linear
const SHEET = { light:[.925,.91,.87], dark:[.0098,.0100,.0112] };

const lin = x => x<=.04045 ? x/12.92 : ((x+.055)/1.055)**2.4;
// Absorption and scattering from the color a unit layer shows over white and over black
// (Curtis et al., Computer-Generated Watercolor, 1997).
export function pigment(hex, opacity, gran){
  const K=[], S=[];
  for(let i=0;i<3;i++){
    const w=Math.min(.965, Math.max(.012, lin(parseInt(hex.substr(1+2*i,2),16)/255))), b=Math.max(.0015, w*opacity*.97);
    const a=.5*(w+(b-w+1)/b), c=Math.sqrt(a*a-1), y=(c*c-(a-w)*(a-1))/(c*(1-w));
    const s=.5*Math.log((y+1)/(y-1))/c; S.push(s); K.push(s*(a-1));
  }
  return { K:[...K,1], S:[...S,gran], hex };
}

export class Sheet {
  undoStack=[]; sheets={}; m=MEDIA.watercolor; kind=0; blank=true; theme='light';
  tilt=[0,0]; quality=1; tick=0; dryLeft=0; w=0; h=0;
  // Renderers provide: resize, papers, wipe(rgb), layers(), putLayers(l), drop(l), bake, stampPass, stepPass, draw,
  // getGround, putGround, destroy
  snapshot(){ return {l:this.layers(),m:this.m,kind:this.kind,blank:this.blank}; }
  load(s){ this.clear(); this.m=s.m; this.blank=s.blank; if(s.kind!==this.kind){ this.kind=s.kind; this.papers(); } this.putLayers(s.l); this.drop(s.l); }
  clear(){ this.wipe(SHEET[this.theme]); this.dryLeft=0; this.blank=true; }
  mark(){ this.undoStack.push(this.snapshot()); if(this.undoStack.length>4) this.drop(this.undoStack.shift().l); }
  undo(){ const s=this.undoStack.pop(); if(s) this.load(s); return !!s; }
  // Light and dark sheets are two sheets; both keep their painting.
  setTheme(t){
    if(t===this.theme) return; const old=this.theme;
    if(!this.blank) this.sheets[old]=this.snapshot();
    this.undoStack.forEach(s=>this.drop(s.l)); this.undoStack=[]; this.theme=t;
    if(this.sheets[t]){ this.load(this.sheets[t]); delete this.sheets[t]; } else this.clear();
  }
  // An empty sheet takes on the surface that suits the tool.
  suit(name){ const k=MEDIA[name].paper; if(this.blank&&k!==this.kind){ this.kind=k; this.papers(); } }
  // Wet paint of another medium dries in place and becomes the ground for this one.
  begin(name){ const m=MEDIA[name]; if(m!==this.m){ if(!this.blank) this.bake(); this.m=m; } this.blank=false; }
  // segs: [{x0,y0,x1,y1,r,dwell,weight,dry}] in cells
  stamp(segs, ink, {air=false, water=1, load=1, seed=Math.random()*99}={}){
    const m=this.m;
    for(let i=0;i<segs.length;i+=16){ const part=segs.slice(i,i+16), seg=new Float32Array(64), sr=new Float32Array(64);
      part.forEach((s,j)=>{ seg.set([s.x0,s.y0,s.x1,s.y1],j*4); sr.set([s.r,s.dwell,s.weight,s.dry],j*4); });
      this.stampPass({seg,sr,count:part.length,medium:m.id,tool:air?1:0,K:ink?.K??[0,0,0,0],S:ink?.S??[0,0,0,0],water:m.water*water,load:ink?m.load*load:0,
        surf:ink?m.surf:m.id===2?1.6:0,seed}); }
  }
  step(){ // one tick, 1/60 s
    const m=this.m; if(m.still){ this.dryLeft=0; return; } const n=Math.max(3,Math.round(m.steps*this.quality));
    this.stepPass({...m,medium:m.id,tilt:this.tilt.map(x=>x*m.tilt),k:n/m.steps,seed:this.tick++%997,dry:this.dryLeft>0?1:0},n);
    if(this.dryLeft>0) this.dryLeft--;
  }
  // Move a painting from one renderer to the other. It arrives dry.
  adopt(o){
    const move=s=>{ if(!s.blank) s.bake(); return {...s.getGround(),kind:s.kind}; };
    const other=Object.keys(o.sheets)[0], here=o.theme, was=o.blank?null:move(o), ps=[];
    if(other){ o.setTheme(other); ps.push([other,move(o)]); } ps.push([here,was]);
    for(const [t,g] of ps){ this.setTheme(t); if(g){ this.kind=g.kind; this.papers(); this.putGround(g); this.blank=false; } }
    this.tilt=o.tilt;
  }
}

// Bilinear resampling of a dried painting to another grid; the uncovered rest repeats the last cell's sheet color.
export function resample({data,w,h,scale},W,H,S){
  if(W===w&&H===h&&S===scale) return data;
  const out=new Float32Array(W*H*4), k=scale/S;
  for(let y=0;y<H;y++){ const v=Math.min(h-1,Math.max(0,(y+.5)*k-.5)), j=Math.min(h-2,v|0), t=v-j;
    for(let x=0;x<W;x++){ const u=Math.min(w-1,Math.max(0,(x+.5)*k-.5)), i=Math.min(w-2,u|0), s=u-i, a=(j*w+i)*4, b=a+w*4, o=(y*W+x)*4;
      for(let c=0;c<4;c++) out[o+c]=(data[a+c]*(1-s)+data[a+4+c]*s)*(1-t)+(data[b+c]*(1-s)+data[b+4+c]*s)*t; } }
  return out;
}

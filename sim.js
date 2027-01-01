// What both renderers share: the media, pigment optics, and which sheet is on the table.

// Time is in substeps, length in grid cells, film height in brush loads.
export const MEDIA = {
  watercolor: { id:0, paper:0, steps:6, G:.11, relief:.05, sigma:.012, mu:.004, visc:.05, marB:0, pin:.26, ragged:1.2, damp:.75, finger:.3, tilt:.012,
    mar:0, diff:.06, capD:.05, absorb:.0006, evap:.0005, evapEdge:60, evapS:.0016, settle:.0025, lift:.0025, bDecay:.02,
    shy:5, crest:.12, dissolve:.0006, scrub:.03, wick:0, grit:0, spare:0,    water:.55, load:1, surf:0, dwell:.035 },
  ink: { id:2, paper:2, steps:8, G:.15, relief:.02, sigma:.004, mu:.002, visc:.06, marB:.05, pin:.03, ragged:2, damp:0, finger:.98, tilt:.008,
    mar:.18, diff:.004, capD:0, absorb:0, evap:.0003, evapEdge:30, evapS:.02, settle:.0008, lift:.05, bDecay:.012,
    shy:-.9, crest:1.2, dissolve:.03, scrub:.01, wick:.35, grit:.35, spare:0,    water:.4, load:3, surf:.35, dwell:.22 },
  // Beeswax paste under a knife. It stays where it is put (still), so it needs no flow.
  wax: { id:3, paper:0, still:true, steps:0, tilt:0, water:0, load:1.5, surf:0, dwell:0 },
};

// Water and alcohol share one film. What either does is set by these; in between it is mixed cell by cell.
export const KNOBS=['G','relief','sigma','mu','visc','marB','pin','ragged','damp','finger','mar','diff','capD','absorb','evap','evapEdge','evapS','settle','lift','bDecay','tilt','shy','crest','dissolve','scrub','wick','grit','spare'];

// diffuse reflectance of the bare sheet, linear
export const SHEET = { light:[.925,.91,.87], dark:[.0098,.0100,.0112] };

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

const MOST=2.5;                                  // the grid may grow to this many times the cells asked for, then it gets coarser

export class Sheet {
  sheets={}; m=MEDIA.watercolor; kind=0; blank=true; old=false; theme='light'; // old: there is a ground
  tilt=[0,0]; quality=1; tick=0; dryLeft=0; w=0; h=0; scale=0;
  // Renderers provide: pixels (most the canvas may have), side (longest), alloc(w,h), view, papers, wipe(rgb), layers(full),
  // putLayers(l), drop(l), bakePass, dried, ground, putGround, stampPass, stepPass, meltPass, draw, destroy
  snapshot(){ return {l:this.layers(),m:this.m,kind:this.kind,blank:this.blank,old:this.old}; }
  load(s){ this.clear(); this.m=s.m; this.old=s.old; this.blank=s.blank; if(s.kind!==this.kind){ this.kind=s.kind; this.papers(); } this.putLayers(s.l); this.drop(s.l); }
  clear(){ this.wipe(SHEET[this.theme]);  this.old=false; this.dryLeft=0; this.blank=true; }
  // The window got this size. The sheet may be larger: shrinking the window never crops a painting.
  resize(cssW,cssH,dpr,cells){
    const c=this.canvas, W=this.cssW=Math.max(1,cssW||1), H=this.cssH=Math.max(1,cssH||1); this.cells=cells;
    this.dpr=Math.min(dpr,Math.sqrt(this.pixels/(W*H)),this.side/Math.max(W,H)); c.width=Math.max(1,Math.round(W*this.dpr)); c.height=Math.max(1,Math.round(H*this.dpr));
    if(!this.grid()) this.view(); this.papers();
  }
  // A grid that covers the window, everything painted and W by H css pixels. True if it changed; the papers are due then.
  // What is on the sheet moves along, wet as it is.
  grid(W=0,H=0){
    const fresh=!this.scale||this.blank&&!Object.keys(this.sheets).length, had=!fresh&&(n=>(n-.99)/this.scale);
    W=Math.max(W,this.cssW,had&&had(this.w)); H=Math.max(H,this.cssH,had&&had(this.h));
    const s=Math.min(fresh?Math.min(1,Math.sqrt(this.cells/(this.cssW*this.cssH))):this.scale,Math.sqrt(MOST*this.cells/(W*H)),4096/Math.max(W,H)), w=Math.max(4,Math.ceil(W*s)), h=Math.max(4,Math.ceil(H*s));
    if(w===this.w&&h===this.h&&s===this.scale) return false;
    const {blank,dryLeft,old:ground}=this, old=!blank&&this.layers(true); if(this.mask){ const o=this.mask, W=this.w, H=this.h, k=this.scale/s; this.mask=new Uint8Array(w*h); // the tape stays where it is
      for(let i=0;i<w*h;i++){ const x=(i%w+.5)*k|0, y=((i/w|0)+.5)*k|0; if(x<W&&y<H) this.mask[i]=o[y*W+x]; } }
    this.w=w; this.h=h; this.scale=s; this.alloc(w,h); this.clear();
    if(old){ this.putLayers(old); this.drop(old); this.blank=false; this.dryLeft=dryLeft; this.old=ground; }
    return true;
  }
  // Light and dark sheets are two sheets; both keep their painting.
  setTheme(t){
    if(t===this.theme) return; const old=this.theme;
    if(!this.blank) this.sheets[old]=this.snapshot(); this.theme=t;
    const s=this.sheets[t]; if(s){ delete this.sheets[t]; this.load(s); } else this.clear();
  }
  // A dried copy of the painting, null if there is none: {data: r,g,b and relief of every cell, w, h, scale, kind}.
  // ground(), of the renderers, does the same without making the painter wait.
  groundNow(){ return this.blank?null:{...this.dried(),kind:this.kind}; }
  // Puts such a copy on the sheet instead of what is there.
  restore(g){
    if(!(g?.w>0&&g.h>0&&g.scale>0&&g.data?.length>=g.w*g.h*4)) throw Error('This is not a painting.');
    this.clear(); this.kind=g.kind===2?2:0; this.grid((g.w-.99)/g.scale,(g.h-.99)/g.scale); this.papers(); this.putGround(g); this.old=true; this.blank=false;
  }
  // Takes over both sheets of another renderer. They arrive dry; the other one keeps what it has.
  adopt(o){
    const here=o.theme, away=Object.keys(o.sheets)[0], all=[[here,o.groundNow()]];
    if(away){ o.setTheme(away); all.unshift([away,o.groundNow()]); o.setTheme(here); }
    for(const [t,g] of all){ this.setTheme(t); if(g) this.restore(g); } this.tilt=o.tilt;
  }
  // An empty sheet takes on the surface that suits the tool.
  suit(name){ const k=MEDIA[name].paper; if(this.blank&&k!==this.kind){ this.kind=k; this.papers(); } }
  // Everything dries in place and becomes the ground, which later water and alcohol dissolve again.
  bake(){ this.bakePass(); this.old=true; }
  // Water and alcohol meet on the sheet; under the knife, and under what comes after it, paint is dry.
  begin(name){ const m=MEDIA[name]; if(this.blank&&this.grid()) this.papers(); if(m!==this.m){ if(!this.blank&&(m.still||this.m.still)) this.bake(); this.m=m; } this.blank=false; }
  // segs: [{x0,y0,x1,y1,r,dwell,weight,dry}] in cells
  stamp(segs, ink, {air=false, scrape=false, water=1, load=1, seed=Math.random()*99}={}){
    const m=this.m; segs=segs.filter(s=>s.r>0&&[s.x0,s.y0,s.x1,s.y1,s.r,s.dwell,s.weight,s.dry].every(v=>Math.abs(v)<1e5)); // also drops NaN
    if(ink&&![...ink.K,...ink.S].every(Number.isFinite)) return;
    const some=scrape?1:16;      // the knife moves what it just moved, so one move at a time
    for(let i=0;i<segs.length;i+=some){ const part=segs.slice(i,i+some), seg=new Float32Array(64), sr=new Float32Array(64);
      part.forEach((s,j)=>{ seg.set([s.x0,s.y0,s.x1,s.y1],j*4); sr.set([s.r,s.dwell,s.weight,s.dry],j*4); });
      this.stampPass({seg,sr,count:part.length,medium:m.id,tool:scrape?2:air?1:0,bare:SHEET[this.theme],K:ink?.K??[0,0,0,0],S:ink?.S??[0,0,0,0],water:m.water*water,load:ink?m.load*load:0,
        surf:ink?m.surf:m.id===2?1.6:0,seed,ground:this.old?1:0}); }
  }
  step(){ // one tick, 1/60 s
    const m=this.m; if(m.still){ this.dryLeft=0; return; } const n=Math.max(3,Math.round(m.steps*this.quality));
    this.stepPass({slope:this.tilt,k:n/m.steps,seed:this.tick++%997,dry:this.dryLeft>0?1:0,ground:this.old?1:0,bare:SHEET[this.theme]},n);
    if(this.old&&this.tick%4===0) this.meltPass({dt:4,ground:1,bare:SHEET[this.theme],seed:0});
    if(this.dryLeft>0) this.dryLeft--;
  }
}

// Bilinear resampling of a layer to another grid. Cells it does not cover, or that hold no number, get the fill.
export function resample({data,w,h,scale},W,H,S,fill){
  const out=new Float32Array(W*H*4), k=scale/S;
  for(let y=0;y<H;y++){ const Y=(y+.5)*k, v=Math.min(h-1,Math.max(0,Y-.5)), j=v|0, t=v-j, down=j+1<h?w*4:0;
    for(let x=0;x<W;x++){ const X=(x+.5)*k, u=Math.min(w-1,Math.max(0,X-.5)), i=u|0, s=u-i, a=(j*w+i)*4, r=i+1<w?4:0, b=a+down, o=(y*W+x)*4; let sum=0;
      for(let c=0;c<4;c++) sum+=out[o+c]=(data[a+c]*(1-s)+data[a+r+c]*s)*(1-t)+(data[b+c]*(1-s)+data[b+r+c]*s)*t;
      if(Y>=h||X>=w||!(Math.abs(sum)<1e6)) out.set(fill,o); } }
  return out;
}

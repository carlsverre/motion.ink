// Hardware renderer: every step is a fragment shader over floating point textures.
import * as G from './shaders.js';
import { Sheet, SHEET, MEDIA, KNOBS, LAYERS, pack } from './sim.js';

// water and alcohol next to each other, see LIQUID
const KNOB=new Float32Array(Math.ceil(KNOBS.length/2)*4); KNOBS.forEach((k,i)=>{ KNOB[i*2]=MEDIA.watercolor[k]; KNOB[i*2+1]=MEDIA.ink[k]; });

export class GpuSheet extends Sheet {
  constructor(canvas){
    super();
    const gl=this.gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
    if(!gl) throw Error('This needs WebGL 2, which this browser does not offer.');
    if(!gl.getExtension('EXT_color_buffer_float')) throw Error('This needs floating point render targets, which this graphics chip does not offer.');
    this.canvas=canvas; this.vao=gl.createVertexArray(); gl.bindVertexArray(this.vao);
    this.p={}; for(const k in G) if(k!=='VERT') this.p[k]=this.program(G[k],k);
  }
  program(src,name){
    const gl=this.gl, p=gl.createProgram();
    for(const [t,s] of [[gl.VERTEX_SHADER,G.VERT],[gl.FRAGMENT_SHADER,src]]){ const o=gl.createShader(t); gl.shaderSource(o,s); gl.compileShader(o);
      if(!gl.getShaderParameter(o,gl.COMPILE_STATUS)) throw Error(name+': '+gl.getShaderInfoLog(o)); gl.attachShader(p,o); gl.deleteShader(o); }
    gl.linkProgram(p); if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw Error(name+': '+gl.getProgramInfoLog(p));
    const u={}, n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS); let unit=0;
    for(let i=0;i<n;i++){ const a=gl.getActiveUniform(p,i), k=a.name.replace('[0]',''); u[k]={loc:gl.getUniformLocation(p,a.name),type:a.type,arr:a.name.endsWith(']')}; if(a.type===gl.SAMPLER_2D) u[k].unit=unit++; }
    return {p,u};
  }
  target(w,h,n,half,filter,format=half?this.gl.RGBA16F:this.gl.RGBA32F){
    const gl=this.gl, t=[], f=gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER,f);
    for(let i=0;i<n;i++){ const x=gl.createTexture(); t.push(x); gl.bindTexture(gl.TEXTURE_2D,x);
      gl.texStorage2D(gl.TEXTURE_2D,1,format,w,h);
      for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,filter?gl.LINEAR:gl.NEAREST],[gl.TEXTURE_MAG_FILTER,filter?gl.LINEAR:gl.NEAREST],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D,k,v);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0+i,gl.TEXTURE_2D,x,0); }
    gl.drawBuffers(t.map((_,i)=>gl.COLOR_ATTACHMENT0+i));
    gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT);
    return {f,t,w,h};
  }
  free(x){ for(const o of [x].flat()){ if(!o) continue; if(o.t){ o.t.forEach(t=>this.gl.deleteTexture(t)); this.gl.deleteFramebuffer(o.f); } else Object.values(o).forEach(v=>v?.t&&this.free(v)); } }
  pass(name,out,uni){
    const gl=this.gl, {p,u}=this.p[name]; gl.useProgram(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER,out?out.f:null); gl.viewport(0,0,out?out.w:this.canvas.width,out?out.h:this.canvas.height);
    if(u.N&&!uni.N) uni={...uni,N:this.N};
    for(const k in uni){ const a=u[k]; if(!a||uni[k]==null) continue; const v=uni[k];
      switch(a.type){
        case gl.SAMPLER_2D: gl.activeTexture(gl.TEXTURE0+a.unit); gl.bindTexture(gl.TEXTURE_2D,v); gl.uniform1i(a.loc,a.unit); break;
        case gl.FLOAT: gl.uniform1f(a.loc,v); break;
        case gl.INT: gl.uniform1i(a.loc,v); break;
        case gl.INT_VEC2: gl.uniform2i(a.loc,...v); break;
        case gl.FLOAT_VEC2: gl.uniform2f(a.loc,...v); break;
        case gl.FLOAT_VEC3: gl.uniform3f(a.loc,...v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(a.loc,v); break;
        default: throw Error('No way to set uniform '+k);
      } }
    gl.drawArrays(gl.TRIANGLES,0,3);
  }
  get pixels(){ return 9e6; }
  get side(){ return this.most??=Math.min(8192,this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE)||8192); }
  view(){}
  alloc(w,h){
    this.free([this.f,this.d,this.c,this.v,this.b,this.edge,this.optics].flat()); this.N=[w,h];
    const two=(...a)=>[0,1].map(()=>this.target(...a)), e=[w,h].map(x=>Math.ceil(x/4));
    this.f=two(w,h,3); this.d=two(w,h,2); this.c=two(w,h,2,true); this.v=two(w,h,1); this.b=two(w,h,1,true,true);
    this.edge=two(...e,1,true,true); this.optics=this.target(w,h,2,true,true);
  }
  papers(){
    this.free([this.paper,this.fine]);
    this.paper=this.target(this.w,this.h,1,true); this.pass('PAPER',this.paper,{px:1/this.scale,kind:this.kind,taped:0,M:this.edge[0].t[0]});
    this.fine=this.target(this.canvas.width,this.canvas.height,1,true,false,this.gl.R16F); this.pass('PAPER',this.fine,{px:1/this.dpr,kind:this.kind,taped:0,M:this.edge[0].t[0]});
    if(this.mask?.length===this.w*this.h) this.setMask(this.mask);
  }
  // A piece of tape came off: [x0,y0,x1,y1,width] in css pixels. Call it after the mask without that piece is set.
  seam([a,b,c,d,w]){ const k=this.scale, s={...this.state,piece:[a*k,b*k,c*k,d*k],width:w*k}; this.pass('SEAM_FILM',this.f[1],s); this.pass('SEAM_SHEET',this.d[1],s); this.pass('SEAM_SHEET',this.c[1],{...s,D0:s.C0,D1:s.C1}); this.pass('SEAM_GROUND',this.b[1],s); for(const x of [this.f,this.d,this.c,this.b]) x.reverse(); }
  // mask: one byte per cell, 1 under tape; null takes all of it off
  setMask(mask){
    const gl=this.gl; this.mask=mask; if(mask&&(this.tape?.w!==this.w||this.tape.h!==this.h)){ this.free([this.tape]); this.tape=this.target(this.w,this.h,1,true); }
    if(mask){ const d=new Float32Array(mask.length*4); for(let i=0;i<mask.length;i++) d[i*4]=mask[i]; gl.bindTexture(gl.TEXTURE_2D,this.tape.t[0]); gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,this.w,this.h,gl.RGBA,gl.FLOAT,d); }
    this.pass('PAPER',this.paper,{px:1/this.scale,kind:this.kind,taped:mask?1:0,M:(this.tape??this.edge[0]).t[0]});
  }
  copy(a,b,k=1){ this.pass('COPY',b,{T0:a.t[0],T1:a.t[1]??a.t[0],T2:a.t[2]??a.t[0],M:[a.w,a.h],k}); }
  layers(full){ const {w,h,scale}=this, l={scale,f:this.target(w,h,3,!full),d:this.target(w,h,2,!full),c:this.target(w,h,2,true),b:this.target(w,h,1,true)}; for(const k of 'fdcb') this.copy(this[k][0],l[k]); return l; }
  putLayers(l){ for(const k of 'fdcb') this.copy(l[k],this[k][0],l.scale/this.scale); }
  drop(l){ this.free([l.f,l.d,l.c,l.b]); }
  fill(t,c){ const gl=this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER,t.f); gl.clearColor(...c); gl.clear(gl.COLOR_BUFFER_BIT); }
  wipe(rgb){ for(const t of [this.f,this.d,this.c,this.v].flat()) this.fill(t,[0,0,0,0]); for(const t of this.b) this.fill(t,[...rgb,0]); }
  bakePass(){ const s={...this.state,medium:this.m.id,bake:1}; this.pass('OPTICS',this.b[1],s); this.pass('COAT',this.d[1],{...s,below:0}); this.pass('COAT',this.c[1],{...s,below:1}); for(const x of [this.b,this.d,this.c]) x.reverse(); for(const x of [this.f,this.v].flat()) this.fill(x,[0,0,0,0]); }
  // A lost context or a full memory gives zeros instead of an error. No ground is that black; better no copy than that one.
  sound(ground){ if(this.gl.isContextLost()||!(ground[0]>0)) throw Error('The graphics chip did not hand out the painting.'); }
  read(l,i,into){ const {gl}=this, k=i<3?'f':i<5?'d':i<7?'c':'b'; gl.bindFramebuffer(gl.FRAMEBUFFER,l[k].f); gl.readBuffer(gl.COLOR_ATTACHMENT0+(i<3?i:i<5?i-3:i<7?i-5:0)); gl.readPixels(0,0,this.w,this.h,gl.RGBA,gl.FLOAT,into); }
  readLayers(){ const l={f:this.f[0],d:this.d[0],c:this.c[0],b:this.b[0]}, out=LAYERS.map((_,i)=>{ const d=new Float32Array(this.w*this.h*4); this.read(l,i,d); return d; }); this.sound(out[7]); return out; }
  // The layers are set aside at once; reading them takes its time while the painting goes on. Each has a buffer of its own: Chrome
  // prepares a buffer for reading once, and complains when it is written again.
  async ground(){
    if(this.blank) return null;
    const {gl}=this, head=this.head(), size=this.w*this.h*16, l=this.layers(), until=performance.now()+9000, packs=[]; let sync, buf;
    const bound=f=>{ gl.bindBuffer(gl.PIXEL_PACK_BUFFER,buf); try{ f(); }finally{ gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null); } };
    try{
      for(let i=7;i>=0;i--){
        const own=this.w*this.h*16===size; if(!own) throw Error('The sheet changed its size meanwhile.');
        buf=gl.createBuffer(); bound(()=>{ gl.bufferData(gl.PIXEL_PACK_BUFFER,size,gl.STREAM_READ); this.read(l,i,0); }); sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0); gl.flush();
        for(;;){ await new Promise(r=>setTimeout(r,8)); if(gl.isContextLost()) this.sound([]);
          const s=gl.clientWaitSync(sync,0,0); if(s===gl.ALREADY_SIGNALED||s===gl.CONDITION_SATISFIED) break; if(s===gl.WAIT_FAILED||performance.now()>until) throw Error('The graphics chip did not answer in time.'); }
        gl.deleteSync(sync); sync=null; const data=new Float32Array(size/4); bound(()=>gl.getBufferSubData(gl.PIXEL_PACK_BUFFER,0,data)); gl.deleteBuffer(buf); buf=null; if(i===7) this.sound(data); packs[i]=pack(data,i===7?head.bare:null);
      }
      return {...head,packs};
    }finally{ gl.deleteSync(sync??null); gl.deleteBuffer(buf??null); this.drop(l); }
  }
  writeLayers(l){ const {gl,w,h}=this; l.forEach((d,i)=>{ if(!d) return; const t=i<3?this.f[0].t[i]:i<5?this.d[0].t[i-3]:i<7?this.c[0].t[i-5]:this.b[0].t[0]; gl.bindTexture(gl.TEXTURE_2D,t); gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,w,h,gl.RGBA,gl.FLOAT,d); }); }
  destroy(){ this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
  get state(){ const [A,P0,P1]=this.f[0].t, [D0,D1]=this.d[0].t, [C0,C1]=this.c[0].t; return {A,P0,P1,D0,D1,C0,C1,V:this.v[0].t[0],B:this.b[0].t[0],H:this.paper.t[0],E:this.edge[0].t[0],N:this.N,knob:KNOB}; }
  stampPass(u){
    if(u.tool===2){ const s={...this.state,...u}; this.pass('SCRAPE_FILM',this.f[1],s); this.pass('SCRAPE_SHEET',this.d[1],{...s,below:0}); this.pass('SCRAPE_SHEET',this.c[1],{...s,below:1}); this.pass('SCRAPE_GROUND',this.b[1],s); for(const x of [this.f,this.d,this.c,this.b]) x.reverse(); return; }
    if(!u.tool){ this.pass('STAMP',this.f[1],{...this.state,...u}); this.f.reverse(); }
    if(u.tool||!u.medium){ this.pass('STAMP_FORCE',this.v[1],{...this.state,...u}); this.v.reverse(); }
  }
  stepPass(u,n){
    const e=this.edge, N=[e[0].w,e[0].h];
    this.pass('EDGE',e[1],{T:this.f[0].t[0],dir:[1,0],first:1,N}); this.pass('EDGE',e[0],{T:e[1].t[0],dir:[0,1],first:0,N});
    for(let i=0;i<n;i++){
      this.pass('VEL',this.v[1],{...this.state,...u}); this.v.reverse();
      this.pass('MOVE',this.f[1],{...this.state,...u}); this.f.reverse();
    }
    const s={...this.state,...u}; this.pass('REACT_FILM',this.f[1],s); this.pass('REACT_SHEET',this.d[1],s); this.f.reverse(); this.d.reverse();
  }
  meltPass(u){ const s={...this.state,...u}; this.pass('MELT_FILM',this.f[1],s); this.pass('MELT_GROUND',this.b[1],s); this.f.reverse(); this.b.reverse(); }
  draw(){
    this.pass('OPTICS',this.optics,{...this.state,medium:this.m.id,bake:0});
    const c=this.canvas; this.pass('SHOW',null,{R:this.optics.t[0],T:this.optics.t[1],B:this.b[0].t[0],H:this.fine.t[0],paper:this.kind,res:[c.width,c.height],view:[this.scale/this.dpr/this.w,this.scale/this.dpr/this.h],medium:this.m.id});
  }
}

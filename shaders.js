// All simulation state lives on one grid. Row 0 is the top of the sheet.
//   A  = film height w, paper saturation s, surfactant b, how much of the height is alcohol
//   V  = velocity on the right/bottom cell faces (xy), external surface force (zw)
//   P0 = suspended pigment absorption K.rgb, mass     P1 = scattering S.rgb, granulating mass
//   D0, D1 = the same two for the last coat: pigment settled on the sheet, or dried wax
//   C0, C1 = the same two for the coat below that one; what is older still is color in B
//   B  = everything dried, until something wet dissolves it: color, relief (negative where the surface is wax)
//   H  = sheet: height, contact line roughness, fibre conductance, broad noise (minus 2 under tape)
//   E  = blurred wet mask, for faster drying near the contact line

import { KNOBS } from './sim.js';

export const VERT = `#version 300 es
void main(){ gl_Position = vec4(vec2((gl_VertexID<<1)&2, gl_VertexID&2)*2.-1., 0., 1.); }`;

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform ivec2 N;
ivec2 q;
#define F(t,o) texelFetch(t, clamp(q+(o), ivec2(0), N-1), 0)
#define X ivec2(1,0)
#define Y ivec2(0,1)
#define WET .004
// Infinite, not a number or beyond a million: told by the bits, because compilers may assume that a float is always a number.
bool bad(float x){ return (floatBitsToUint(x)&0x7f800000u)>=0x49800000u; }
bool bad(vec4 x){ return bad(x.x+x.y+x.z+x.w); }
#define TAPE(h) ((h).w<-.5)                        // masked with tape: a wall, and nothing under it changes
#define WAX(b) smoothstep(.02,.15,-(b).a)          // dried wax is stored as negative relief
`;

// What water does and what alcohol does, in the share each has of the film. Call mixed() first.
const LIQUID = `
uniform vec4 knob[${Math.ceil(KNOBS.length/2)}]; vec2 share=vec2(1,0);
void mixed(float al){ share=vec2(1.-al,al); }
` + KNOBS.map((n,i)=>`#define ${n} dot(knob[${i>>1}].${i&1?'zw':'xy'},share)\n`).join('') + `
#define PART .05                                   // how hard water pulls away from alcohol: the film,
#define PULL .25                                   // and what swims at its surface
#define SOAP .04                                   // the most that soap may pull, or its pattern turns into a checkerboard
float tame(float k, float most, float soap){ return k*soap>most ? most/soap : k; }
float rubbed(vec4 v){ return min(1.,length(v.zw)*150.); }                   // by a brush
`;

const NOISE = `
float hash(vec2 p){ vec3 a=fract(vec3(p.xyx)*.1031); a+=dot(a,a.yzx+33.33); return fract((a.x+a.y)*a.z); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
`;

export const PAPER = HEAD + NOISE + `
uniform float px; uniform int kind, taped; uniform sampler2D M; out vec4 o;
void main(){
  vec2 p = gl_FragCoord.xy*px; mat2 r = mat2(.8,.6,-.6,.8);
  vec2 w = p + 3.*vec2(vn(p/9.), vn(p/9.+40.));
  float h;
  if(kind==0){                       // cold pressed cotton
    h = .42*vn(r*w/5.6) + .28*vn(r*r*w/3.1+7.) + .18*vn(w/13.) + .12*vn(p/1.5);
    h = smoothstep(.24,.76,h);
  } else h = .5 + .06*(vn(p/2.)-.5); // synthetic, nonporous
  float line = .45*vn(p/31.) + .4*vn(r*p/12.+3.) + .15*vn(p/5.+9.);
  float fib = .5*vn(r*p*vec2(.35,.06)) + .5*vn(r*r*r*p*vec2(.05,.3)+5.);
  o = vec4(h, smoothstep(.25,.75,line), smoothstep(.2,.8,fib), vn(p/60.));
  if(taped==1 && texelFetch(M,ivec2(gl_FragCoord.xy),0).x>0.) o.w-=2.;
}`;

// Thin film momentum: gravity, sheet relief, surface tension, tilt, Marangoni stress,
// lateral viscosity and an implicit no-slip drag that grows as the film thins.
export const VEL = HEAD + LIQUID + `
uniform sampler2D A, V, H, B; uniform vec2 slope; uniform int ground;
out vec4 o;
float gate(float v, float force, vec4 a, vec4 b, vec4 ha, vec4 hb, vec4 ga, vec4 gb){
  if(bad(v)) return 0.;                            // whatever went wrong here ends here
  float d = v>0. ? a.x : b.x; vec4 r = v>0. ? b : a;
  if(d<WET) return 0.;
  if(r.x>=WET*8.) return clamp(v,-.24,.24);
  vec4 h = v>0. ? hb : ha, gd = v>0. ? ga : gb, gr = v>0. ? gb : ga; float n=h.y, wx=WAX(gr), down=abs(gd.a)-abs(gr.a);   // down into a groove, or up onto a ridge of wax
  // water shies away from wax, alcohol runs over it
  if(r.x<WET && d + force*6. + crest*down < (1.+shy*wx)*pin*(1.+ragged*(n-.45))*(1.-damp*r.y)) return 0.;
  // pores of the wax and grooves in it suck alcohol in
  float in_=wx*wick*smoothstep(.45,.8,1.-h.x+6.*down)*smoothstep(.01,.05,d); n+=(1.-n)*min(1.,in_*20.);
  return clamp((v>0.?v+in_:v-in_)*(1.-finger*(1.-n*n)),-.24,.24);          // the front runs faster along easy paths
}
void main(){
  q = ivec2(gl_FragCoord.xy);
  vec4 c=F(A,ivec2(0)), r=F(A,X), u=F(A,Y);
  float l=F(A,-X).x, d=F(A,-Y).x, rr=F(A,2*X).x, uu=F(A,2*Y).x, ru=F(A,X+Y).x, rd=F(A,X-Y).x, ul=F(A,Y-X).x;
  vec4 hc=F(H,ivec2(0)), hr=F(H,X), hu=F(H,Y);
  mixed(min(1.,(c.w+r.w+u.w)/max(c.x+r.x+u.x,1e-4)));
  vec4 bc=vec4(0), br=bc, bu=bc; if(ground==1){ bc=F(B,ivec2(0)); br=F(B,X); bu=F(B,Y); }
  #define BED(h,b) ((relief+grit*WAX(b))*(h).x+crest*abs((b).a))
  float pc = G*(c.x+BED(hc,bc)) - sigma*(r.x+l+u.x+d-4.*c.x);
  float pr = G*(r.x+BED(hr,br)) - sigma*(rr+c.x+ru+rd-4.*r.x);
  float pu = G*(u.x+BED(hu,bu)) - sigma*(uu+c.x+ru+ul-4.*u.x);
  vec4 v = F(V,ivec2(0));
  vec2 lap = F(V,X).xy+F(V,-X).xy+F(V,Y).xy+F(V,-Y).xy-4.*v.xy;
  vec2 hf = .5*(c.x+vec2(r.x,u.x));
  // alcohol lowers the tension of water: the film is drawn away from where it is strong, in fingers
  float sc=c.x>WET?min(1.,c.w/c.x):0.; vec2 part=(sc-vec2(r.x>WET?min(1.,r.w/r.x):sc, u.x>WET?min(1.,u.w/u.x):sc))*(.3+1.4*vec2(hr.y,hu.y))*PART;
  vec2 soap=vec2((c.z-r.z)*tame(marB,SOAP,c.z+r.z), (c.z-u.z)*tame(marB,SOAP,c.z+u.z));
  vec2 f = vec2(pc-pr,pc-pu) + slope*tilt + (soap+part)/(hf+.15) + v.zw/(hf+.2);
  vec2 n = (v.xy + visc*lap + f)/(1. + 3.*mu/(hf*hf+.002) + max(vec2(0), hf*(6.5*G+52.*sigma)-1.)); // last term: just enough damping for deep film to stay stable
  if(bad(v)||dot(v.zw,v.zw)>1.) v=vec4(0);
  float ff = length(v.zw);
  n.x = gate(n.x, ff, c, r, hc, hr, bc, br);
  n.y = gate(n.y, ff, c, u, hc, hu, bc, bu);
  if(TAPE(hc)||TAPE(hr)) n.x=0.; if(TAPE(hc)||TAPE(hu)) n.y=0.;
  if(q.x>=N.x-1) n.x=0.; if(q.y>=N.y-1) n.y=0.;
  o = vec4(n, v.zw*.93);
}`;

// Conservative finite volume transport. What leaves one cell enters the next.
// A superbee limiter keeps colour fronts sharp without a fluid solver's usual blur.
export const MOVE = HEAD + LIQUID + `
uniform sampler2D A, V, P0, P1, H;
layout(location=0) out vec4 oA; layout(location=1) out vec4 o0; layout(location=2) out vec4 o1;
struct Cell { vec4 a, p, s; };
Cell at(ivec2 o){ return Cell(F(A,o), F(P0,o), F(P1,o)); }
// How far to lean towards the receiver, 0 to 1. One answer for all channels, the most careful one:
// limited separately, the channels of a pigment would come apart and invent colors nobody poured.
float lean(vec4 e, vec4 back, vec4 sum){
  vec4 r=back*sign(e)/(abs(e)+1e-7), f=clamp(2.*r,0.,1.)+step(abs(e),.02*sum+1e-6);
  return min(1.,min(min(f.x,f.y),min(f.z,f.w)));
}
// across the face between L and R (LL and RR lie behind them); positive v goes from L to R; rough makes fingers
Cell flux(Cell LL, Cell L, Cell R, Cell RR, float v, float cond, float rough){
  float low=min(L.a.x,R.a.x), l=min(1.,L.a.w/max(L.a.x,1e-4)), r=min(1.,R.a.w/max(R.a.x,1e-4)), al=max(l,r); mixed(al);
  float mv = low>WET ? clamp((L.a.z-R.a.z)*tame(mar,.2,L.a.z+R.a.z) + PULL*(l-r)*rough,-.2,.2) : 0.;
  float t = clamp(v+mv,-.24,.24), sg = t>0. ? 1. : -1.;
  Cell d=R, e=L, u=RR; if(t>0.){ d=L; e=R; u=LL; }
  float wd=max(d.a.x,1e-4); vec3 i=1./vec3(wd, max(e.a.x,1e-4), max(u.a.x,1e-4));
  vec4 c0=d.p*i.x, r0=e.p*i.y, c1=d.s*i.x, r1=e.s*i.y;
  float k = low>WET ? diff*low*cond*sg : 0.;
  vec4 e0=r0-c0, e1=r1-c1;
  float h=.5*(1.-abs(t))*min(lean(e0,c0-u.p*i.z,c0+r0), lean(e1,c1-u.s*i.z,c1+r1));
  // alcohol goes with the liquid it is in, and mixes with the water next to it
  float blur = low>WET ? .02*low*(l-r) : 0.;
  return Cell(vec4((v>0.?L.a.x:R.a.x)*v, capD*(L.a.y-R.a.y)*cond, d.a.z*t, (v>0.?L.a.w:R.a.w)*v+blur),
    (c0+h*e0)*wd*t - k*e0, (c1+h*e1)*wd*t - k*e1);
}
void main(){
  q = ivec2(gl_FragCoord.xy);
  vec4 v=F(V,ivec2(0)); float vl=q.x>0?F(V,-X).x:0., vd=q.y>0?F(V,-Y).y:0.;
  vec4 hh=F(H,ivec2(0)); float h=hh.z;
  if(TAPE(hh)){ oA=F(A,ivec2(0)); o0=F(P0,ivec2(0)); o1=F(P1,ivec2(0)); return; }
  #define CD(o) (.15+.85*(h+F(H,o).z))
  Cell c=at(ivec2(0)), l=at(-X), r=at(X), d=at(-Y), u=at(Y);
  #define RO(h) (.3+1.4*(h).y)
  Cell a=flux(at(-2*X),l,c,r,vl,CD(-X),RO(hh)), b=flux(l,c,r,at(2*X),v.x,CD(X),RO(F(H,X)));
  Cell e=flux(at(-2*Y),d,c,u,vd,CD(-Y),RO(hh)), f=flux(d,c,u,at(2*Y),v.y,CD(Y),RO(F(H,Y)));
  float wa=TAPE(F(H,-X))?0.:1., wb=TAPE(F(H,X))?0.:1., we=TAPE(F(H,-Y))?0.:1., wf=TAPE(F(H,Y))?0.:1.;
  a.a*=wa; a.p*=wa; a.s*=wa; b.a*=wb; b.p*=wb; b.s*=wb; e.a*=we; e.p*=we; e.s*=we; f.a*=wf; f.p*=wf; f.s*=wf;
  oA=max(c.a+a.a-b.a+e.a-f.a, vec4(0));
  o0=max(c.p+a.p-b.p+e.p-f.p, vec4(0));
  o1=max(c.s+a.s-b.s+e.s-f.s, vec4(0));
}`;

// Slow exchange once per tick: absorption, evaporation, settling, lifting.
// Compiled twice, writing either the film (FILM) or the settled layer.
const REACT_ = LIQUID + `
uniform sampler2D A, P0, P1, D0, D1, H, E, B, V;
uniform float k, dry; uniform int ground;
#ifdef FILM
layout(location=0) out vec4 oA; layout(location=1) out vec4 o0; layout(location=2) out vec4 o1;
#else
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
#endif
void main(){
  q=ivec2(gl_FragCoord.xy);
  vec4 a=F(A,ivec2(0)), p0=F(P0,ivec2(0)), p1=F(P1,ivec2(0)), d0=F(D0,ivec2(0)), d1=F(D1,ivec2(0)), h=F(H,ivec2(0));
  if(TAPE(h)){
#ifdef FILM
    oA=a; o0=p0; o1=p1;
#else
    o0=d0; o1=d1;
#endif
    return;
  }
  if(bad(a+p0+p1+d0+d1)) a=p0=p1=d0=d1=vec4(0);   // start this cell again
  float edge = 1.-texture(E,(vec2(q)+.5)/vec2(N)).x;
  vec4 b=F(B,ivec2(0)); float al=min(1.,a.w/max(a.x,1e-4)), was=a.x; mixed(al);
  float in_ = min(a.x, absorb*k*a.x/(a.x+.05)*max(0.,1.-a.y)*(.6+.8*h.z)*(1.-WAX(b)));
  a.x-=in_; a.y=min(1.,a.y+in_*1.6);
  a.x=max(0., a.x - evap*k*(1.+evapEdge*edge*edge*edge)*a.x/(a.x+.05) -  // a thin rim clings to the sheet and keeps drawing pigment outwards
      dry*(.004+.03*a.x));
  a.y=max(0., a.y*(1.-evapS*k-dry*.06) - .00005*k);
  if(a.x<.0015) a.x=0.;
  a.z*=1.-bDecay*k; if(a.x<WET) a.z*=.9;
  a.w=min(a.x,max(0.,al*was-(was-a.x)*min(1.,al*1.5)));       // alcohol leaves first
  float gran = p1.w/max(p0.w,1e-5), valley=1.-h.x;
  float dryNow = 1.-smoothstep(.0,.045,a.x);
  float pit=1.; if(ground==1&&b.a!=0.) pit=clamp(1.+14.*(.25*(abs(F(B,-X).a)+abs(F(B,X).a)+abs(F(B,-Y).a)+abs(F(B,Y).a))-abs(b.a)),0.,4.);   // between crumbs of wax, or on one
  float dn = clamp(settle*k*pit*mix(1., .35+1.3*valley, gran) + dryNow*.22*k, 0., 1.);
  float up = clamp((lift+scrub*rubbed(F(V,ivec2(0))))*k*a.x/(a.x+.08)*mix(1., .5+h.x, gran)*mix(1.,al*.6,WAX(b)), 0., 1.)*(1.-dryNow);
  vec4 m0=p0*dn-d0*up, m1=p1*dn-d1*up;
  p0-=m0; p1-=m1; d0+=m0; d1+=m1;
  // whatever reaches the rim runs off the sheet
  if(min(min(q.x,q.y),min(N.x-1-q.x,N.y-1-q.y))<2){ a.xzw*=.7; p0*=.7; p1*=.7; }
#ifdef FILM
  oA=a;
#endif
  o0=max(p0,vec4(0)); o1=max(p1,vec4(0));
#ifndef FILM
  o0=max(d0,vec4(0)); o1=max(d1,vec4(0));
#endif
}`;
export const REACT_FILM = HEAD + '#define FILM\n' + REACT_;
export const REACT_SHEET = HEAD + REACT_;

// Water and alcohol under way dissolve the dried paint below them: it becomes pigment in the film again,
// the pigment that looks like this ground, so that nothing jumps. Alcohol dissolves everything; water only what is not wax,
// slowly where it stands and quickly under a brush. Compiled twice like REACT, writing the film or the ground.
const MELT_ = LIQUID + NOISE + `
uniform sampler2D A, P0, P1, B, V, H; uniform vec3 bare; uniform float dt;
#ifdef FILM
layout(location=0) out vec4 oA; layout(location=1) out vec4 o0; layout(location=2) out vec4 o1;
#else
out vec4 oB;
#endif
float most(vec3 c){ return max(c.x,max(c.y,c.z)); }
void main(){
  q=ivec2(gl_FragCoord.xy); vec2 x=vec2(q)+.5;
  vec4 a=F(A,ivec2(0)), p0=F(P0,ivec2(0)), p1=F(P1,ivec2(0)), b=F(B,ivec2(0)); vec3 K=vec3(0), S=K; float f=0.;
  if(a.x>=WET && !TAPE(F(H,ivec2(0)))){
    float al=min(1.,a.w/a.x), wx=WAX(b); mixed(al); f=dissolve+scrub*rubbed(F(V,ivec2(0)));
    if(wx>0.) f*=mix(1., al*(.1+2.6*smoothstep(.45,.7,.45*vn(x/2.3)+.55*vn(x/7.+5.)))/(1.+3.*abs(b.a)), wx);   // first where the wax is thin, in a lace of windows
    f=min(.5,f*dt*a.x/(a.x+.1));
    vec3 c=clamp(b.rgb,.002,.97); K=max(vec3(0),-.5*log(c/bare)); S=max(vec3(0),(c-bare)/(1.-c));
    float load=max(most(K),most(S)); f=min(f, max(0.,2.5*(a.x+.05)-max(most(p0.rgb),most(p1.rgb)))/max(load,1e-3)); // or a drop could turn into tar
    if(f<1e-5) f=0.;
    p0+=vec4(K,load)*f; p1+=vec4(S,load*.4)*f; K*=1.-f; S*=1.-f;
  }
#ifdef FILM
  oA=a; o0=p0; o1=p1;
#else
  oB = f>0. ? vec4(mix(bare*exp(-2.*K), (S+bare)/(1.+S), step(1e-9,S)), b.a*(1.-f)) : b;
#endif
}`;
export const MELT_FILM = HEAD + '#define FILM\n' + MELT_;
export const MELT_GROUND = HEAD + MELT_;

export const EDGE = HEAD + `
uniform sampler2D T; uniform vec2 dir; uniform int first; out vec4 o;
void main(){
  vec2 s=vec2(N); float t=0., n=0.;
  for(int i=-4;i<=4;i++){ float g=exp(-float(i*i)/7.); vec2 p=(gl_FragCoord.xy+dir*float(i))/s;
    float x = first==1 ? step(WET, texelFetch(T, clamp(ivec2(p*vec2(textureSize(T,0))),ivec2(0),textureSize(T,0)-1),0).x) : texture(T,p).x;
    t+=x*g; n+=g; }
  o=vec4(t/n);
}`;

// Brush, dropper, knife and breath. seg = capsule, sr = radius, dwell, weight, dryness
const STAMP_ = NOISE + `
uniform sampler2D A, P0, P1, V, H, B;
uniform vec4 seg[16], sr[16]; uniform int count, medium, tool, ground; uniform vec4 K, S; uniform float water, load, surf, seed;
#ifdef FORCE
out vec4 oV;
#else
layout(location=0) out vec4 oA; layout(location=1) out vec4 o0; layout(location=2) out vec4 o1;
#endif
void main(){
  q=ivec2(gl_FragCoord.xy); vec2 x=vec2(q)+.5;
  vec4 h=F(H,ivec2(0)), a=F(A,ivec2(0)); float e=0., cov=0., blade=0.; vec2 push=vec2(0); float paste=medium==3&&tool==0?1.:0.;
  if(TAPE(h)){
#ifdef FORCE
    oV=vec4(0);
#else
    oA=a; o0=F(P0,ivec2(0)); o1=F(P1,ivec2(0));
#endif
    return;
  }
  // on wax a drop of ink has no edge: it scatters into the pores around it
  float stray=1.; if(ground==1&&medium==2&&tool==0) stray+=WAX(F(B,ivec2(0)))*(2.*(.6*vn(x/1.4)+.4*(1.-h.x))-.9);
  for(int i=0;i<count;i++){
    vec4 g=seg[i]; vec4 s=sr[i]; vec2 d=g.zw-g.xy; float L=length(d);
    vec2 u=L>1e-3?d/L:vec2(1,0), y=x-g.xy;
    float r=s.x*stray*(1.+.16*(h.y-.5)+.1*(h.x-.5));
    float t=dot(y,u), off=abs(dot(y,vec2(-u.y,u.x)));
    float dist=length(y-u*clamp(t,0.,L));
    if(dist>r) continue;
    float soft=smoothstep(r,tool==1?0.:r-1.6,dist);
    if(paste>0.){                                              // a knife: grooves along the way, a ridge at its ends, breaking up as it empties
      float side=dot(y,vec2(-u.y,u.x)), run=s.y+t;
      // dry paste: broad and fine grooves, crumbly grain, and it catches on the tooth before it fills it
      float g1=vn(vec2(side*min(.3,7./r)+seed,run*.008)), g2=vn(vec2(side*.55-seed,run*.02+7.)), g3=.5*vn(vec2(side*1.5+seed,run*.16))+.5*vn(x/1.9+seed);
      float grip=.48*h.x+.34*g3+.18*g2, need=.24+.2*g1+.1*smoothstep(8.,60.,r)+.5*s.w;
      float b=s.z*(.16+.3*g1+.34*g2+.3*g3+.5*smoothstep(.8,.96,abs(side)/r)*vn(vec2(run*.09,seed+sign(side)*5.)))*(.07*smoothstep(need-.2,need-.05,grip)+.93*smoothstep(need-.05,need+.06,grip));   // a thin veil in the gaps
      if(soft>cov) blade=b; cov=max(cov,soft); continue;
    }
    float ch=sqrt(max(r*r-off*off,.01));
    // share of the brush that passes over here; the first and last capsule of a stroke have round, full ends
    int ends=int(s.z+.5); float lo=(ends&1)==1?t-ch:max(0.,t-ch), hi=(ends&2)==2?t+ch:min(L,t+ch);
    float pass=max(0.,hi-lo)/(2.*ch);
    float hit = pass + s.y*smoothstep(r,r*.55,length(x-g.zw));
    if(medium==0 && tool==0){ hit*=mix(1., 1.6*smoothstep(.5,.8,vn(x/7.)*.75+vn(x/3.+9.)*.25), WAX(F(B,ivec2(0))));   // on wax only beads stay
                                                 // a fast, thirsty brush only touches the peaks
      float br=.65*h.x+.35*vn(vec2(off*sign(dot(y,vec2(-u.y,u.x)))*.9, t*.03)+seed);
      hit*=mix(1., smoothstep(s.w-.38,s.w-.14,br+a.x*2.), step(.06,s.w));
    }
    e+=hit*soft; cov=max(cov,soft); push+=(L>.01?d:vec2(0))*soft;
  }
#ifdef FORCE
  vec4 v=F(V,ivec2(0)); float m=length(push);
  float lim=tool==1?.075:.018; push*=tool==1?.009:.0016; m=length(push); if(m>lim) push*=lim/m;
  v.zw += push*(tool==1?.7+.6*h.w:1.); m=length(v.zw); if(m>lim*1.6) v.zw*=lim*1.6/m;
  oV=v;
#else
  vec4 p0=F(P0,ivec2(0)), p1=F(P1,ivec2(0));
  if(paste>0.){
    if(cov>0.){
      float w0=a.x, w1, m=1.;
      if(blade>.008){ w1=mix(w0,max(blade,w0*.45),cov*.8); m=max(.45*cov,1.-smoothstep(0.,.05,w0)); p0=mix(p0*(w1/max(w0,1e-4)),vec4(K.rgb,K.a)*load*w1,m); p1=mix(p1*(w1/max(w0,1e-4)),S*load*w1,m); a.x=w1; }
    }
  } else if(tool==0){
    float dw=water*e*max(0.,1.-a.x/(medium==0?1.5:2.2));
    a.x+=dw; if(medium==0) a.y=min(1.,a.y+dw*.5); else a.w+=dw;
    float c=medium==0?water*e:dw;
    p0+=K*load*c; p1+=S*load*c; a.z=mix(a.z, max(a.z,surf), min(1.,e*2.));
  }
  oA=a; o0=p0; o1=p1;
#endif
}`;
export const STAMP = HEAD + STAMP_;
export const STAMP_FORCE = HEAD + '#define FORCE\n' + STAMP_;

// The hard edge of a palette knife, one straight move per pass: seg = where the edge was and is, sr = half its length, way so far,
// -, pressure. It shears off what stands above it and pushes that along as a ridge, which stays as a pile where the knife stops.
// It is rough: it skips, its nicks leave lines, the tooth keeps its share, and what sticks gives way a little with every pass.
const SCRAPE_ = NOISE + `
uniform sampler2D A, P0, P1, D0, D1, C0, C1, H, B; uniform vec4 seg[16], sr[16]; uniform int medium, below; uniform float seed; uniform vec3 bare;
#ifdef FILM
layout(location=0) out vec4 oA; layout(location=1) out vec4 o0; layout(location=2) out vec4 o1;
#elif defined(GROUND)
out vec4 oB;
#else
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
#endif
// How much stays of the film, the last coat, the one below it and the ground where the edge goes over. The knife works from the top:
// a layer is shielded by what lies on it, and by what still lies on it nearby, so the next one only gives a little until this one is gone.
// Loose dust shields nothing.
vec2 coats(ivec2 c){ return vec2(texelFetch(D0,c,0).w,texelFetch(C0,c,0).w)/1.5*WAX(vec4(texelFetch(B,c,0).a)); }     // height of dried wax
vec3 mass(ivec2 c){ c=clamp(c,ivec2(0),N-1); return smoothstep(.03,.3,vec3(min(texelFetch(P0,c,0).w,4.*texelFetch(A,c,0).x),texelFetch(D0,c,0).w,texelFetch(C0,c,0).w)); }
vec4 stay(ivec2 c, float side, float run){
  vec4 h=texelFetch(H,c,0); if(TAPE(h)) return vec4(1); vec2 x=vec2(c)+.5;
  vec2 old=coats(c); float w=texelFetch(A,c,0).x, r=sr[0].x, press=sr[0].w, low=1.-h.x;
  float nick=smoothstep(.66,.8,vn(vec2(side*min(.5,11./r)+seed,run*.008))), skip=smoothstep(.54,.74,.65*vn(x/5.5+seed)+.35*vn(x/2.1-seed)), crumb=smoothstep(.78,.85,vn(x/2.4+seed*3.));
  float rough=clamp(.8*nick+skip*(1.3-press),0.,1.), gap=(medium==3?.05+.3*low:.025+.07*low)*(1.5-press)+rough*(medium==3?.6:.2)+crumb*.3, give=(.05+.2*press)*(1.-.6*low)*(1.-.7*rough);
  float film=w>gap?gap/w:mix(.08+.5*rough,1.-give,smoothstep(.004,.02,w)), edge=gap*1.3+.08;   // loose dust goes along
  vec3 near=.25*(mass(c+ivec2(6,0))+mass(c-ivec2(6,0))+mass(c+ivec2(0,6))+mass(c-ivec2(0,6))), open=(1.-mass(c))*(1.-.86*near);
  vec2 cut; for(int i=0;i<2;i++) cut[i]=old[i]>edge?(1.-edge/old[i])*(.2+.5*press):give*1.2;
  return vec4(film, 1.-open.x*cut.x, 1.-open.x*open.y*cut.y, 1.-open.x*open.y*open.z*.25*give);
}
void main(){
  q=ivec2(gl_FragCoord.xy); vec2 x=vec2(q)+.5, d=seg[0].zw-seg[0].xy, y=x-seg[0].xy; float L=length(d), r=sr[0].x; vec2 u=d/max(L,1e-4);
  float t=dot(y,u), side=dot(y,vec2(-u.y,u.x)), lump=vn(vec2(side*.33+seed,sr[0].y*.05)), T=clamp(r*.4,3.,16.)*(.45+1.1*lump), back=min(6.,.15*abs(side)); int part=0;
  if(L>1e-3&&abs(side)<r&&!TAPE(F(H,ivec2(0)))) part=t>-back&&t<=L?1:t>L&&t<L+T?2:0;
  vec4 s=vec4(1), gA=vec4(0), g0=vec4(0), g1=vec4(0);
  if(part==1) s=stay(q,side,sr[0].y+t);
  if(part==2){                                   // in front of the edge: all that came off along this line
    int n=int(clamp(ceil(L),1.,12.)); float share=(L/float(n))*1.5*(1.-(t-L)/T*.667)/T;
    for(int i=0;i<n;i++){ float a=L*(float(i)+.5)/float(n); ivec2 c=ivec2(floor(x-u*(t-a))); if(c.x<0||c.y<0||c.x>=N.x||c.y>=N.y) continue;
      vec4 k=(1.-stay(c,side,sr[0].y+a))*share; gA+=texelFetch(A,c,0)*k.x; if(medium==3) gA.x+=dot(coats(c),k.yz);
      g0+=texelFetch(P0,c,0)*k.x+texelFetch(D0,c,0)*k.y+texelFetch(C0,c,0)*k.z; g1+=texelFetch(P1,c,0)*k.x+texelFetch(D1,c,0)*k.y+texelFetch(C1,c,0)*k.z; }
  }
#ifdef FILM
  vec4 a=F(A,ivec2(0)); oA=vec4(a.x*s.x,a.y,a.zw*s.x)+vec4(gA.x,0,gA.zw); o0=F(P0,ivec2(0))*s.x+g0; o1=F(P1,ivec2(0))*s.x+g1;
#elif defined(GROUND)
  vec4 b=F(B,ivec2(0)); oB=vec4(mix(bare,b.rgb,s.w),sign(b.a)*max(0.,abs(b.a)*s.w-.6*dot(coats(q),1.-s.yz)));
#else
  if(below==1){ o0=F(C0,ivec2(0))*s.z; o1=F(C1,ivec2(0))*s.z; } else { o0=F(D0,ivec2(0))*s.y; o1=F(D1,ivec2(0))*s.y; }
#endif
}`;
export const SCRAPE_FILM = HEAD + '#define FILM\n' + SCRAPE_;
export const SCRAPE_SHEET = HEAD + SCRAPE_;
export const SCRAPE_GROUND = HEAD + '#define GROUND\n' + SCRAPE_;

// Onto a grid k times as fine. What the source does not cover stays as it is.
// Where a piece of tape came off: its walls followed the cells, its edge was a straight line. Cells on that line get the share of
// what lay under the tape and of what was painted beside it that the line gives them.
const SEAM_ = `
uniform sampler2D A, P0, P1, D0, D1, H, B; uniform vec4 piece; uniform float width;
#ifdef FILM
layout(location=0) out vec4 oA; layout(location=1) out vec4 o0; layout(location=2) out vec4 o1;
#elif defined(GROUND)
out vec4 oB;
#else
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
#endif
void main(){
  q=ivec2(gl_FragCoord.xy); vec2 x=vec2(q)+.5, along=piece.zw-piece.xy; float l=length(along); along/=l;
  vec2 across=vec2(-along.y,along.x), y=x-.5*(piece.xy+piece.zw), p=vec2(dot(y,along),dot(y,across)), e=abs(p)-.5*vec2(l,width), n=e.x>e.y?along*sign(p.x):across*sign(p.y);
  float d=e.x>0.&&e.y>0.?length(e):max(e.x,e.y), c=clamp(.5-d/1.5,0.,1.); ivec2 in_=ivec2(0), out_=ivec2(0);
  if(c>0.&&c<1.&&!TAPE(F(H,in_))){ in_=ivec2(floor(x-n*(d+min(1.7,.5*width))))-q; out_=ivec2(floor(x+n*(1.7-d)))-q; if(TAPE(F(H,out_))) in_=out_=ivec2(0); }
  #define BOTH(t) mix(F(t,out_),F(t,in_),c)
#ifdef FILM
  oA=BOTH(A); o0=BOTH(P0); o1=BOTH(P1);
#elif defined(GROUND)
  oB=BOTH(B);
#else
  o0=BOTH(D0); o1=BOTH(D1);
#endif
}`;
export const SEAM_FILM = HEAD + '#define FILM\n' + SEAM_;
export const SEAM_SHEET = HEAD + SEAM_;
export const SEAM_GROUND = HEAD + '#define GROUND\n' + SEAM_;

export const COPY = HEAD + `
uniform sampler2D T0, T1, T2; uniform ivec2 M; uniform float k;
layout(location=0) out vec4 a; layout(location=1) out vec4 b; layout(location=2) out vec4 c;
vec4 at(sampler2D t, ivec2 i, vec2 f){ ivec2 j=min(i+1,M-1), o=max(i,ivec2(0));
  return mix(mix(texelFetch(t,o,0),texelFetch(t,ivec2(j.x,o.y),0),f.x), mix(texelFetch(t,ivec2(o.x,j.y),0),texelFetch(t,j,0),f.x), f.y); }
void main(){ vec2 p=gl_FragCoord.xy*k, i=floor(p-.5), f=p-.5-i;
  if(any(greaterThanEqual(p,vec2(M)))) discard;
  if(k==1.) f=vec2(0);
  ivec2 o=ivec2(i); a=at(T0,o,f); b=at(T1,o,f); c=at(T2,o,f); }`;

// Kubelka-Munk: each layer's reflectance and transmittance from its absorption and scattering.
// With bake set it writes the finished color and relief, which becomes the ground for a new medium.
export const OPTICS = HEAD + `
uniform sampler2D A, P0, P1, D0, D1, C0, C1, B; uniform int medium, bake;
layout(location=0) out vec4 oR; layout(location=1) out vec4 oT;
void km(vec3 K, vec3 S, out vec3 R, out vec3 T){
  S=max(S,vec3(1e-4)); vec3 a=1.+max(K,vec3(1e-6))/S, b=sqrt(a*a-1.), x=min(b*S,vec3(18.));
  vec3 s=sinh(x), c=a*s+b*cosh(x); R=s/c; T=b/c;
}
void over(vec3 K, vec3 S, inout vec3 R, inout vec3 T){ if(K+S==vec3(0)) return; vec3 r,t,m; km(K,S,r,t); m=1./(1.-R*r); R+=T*T*r*m; T*=t*m; }   // with a layer below it
void main(){ q=ivec2(gl_FragCoord.xy); vec4 a=F(A,ivec2(0));
  vec4 p=F(P0,ivec2(0)), d=F(D0,ivec2(0)); vec3 s=F(P1,ivec2(0)).rgb, ds=F(D1,ivec2(0)).rgb, ck=F(C0,ivec2(0)).rgb, cs=F(C1,ivec2(0)).rgb, R, T;
  if(bake==1){                                    // drying: a new coat of wax presses the lowest coat into the ground
    vec4 b=F(B,ivec2(0)); oR=b; if(medium!=3||p.w<1e-3) return;
    if(d.w>=1e-3){ km(ck,cs,R,T); R+=T*T*b.rgb/(1.-b.rgb*R); if(!bad(vec4(R,1))) oR.rgb=R; }
    if(a.x>.01) oR.a=-abs(b.a)-a.x*.6; return; }
  if(medium==3){ km(p.rgb,s,R,T); over(d.rgb,ds,R,T); } else km(p.rgb+d.rgb,s+ds,R,T);   // wax lies on the last coat, wet paint mixes with it
  over(ck,cs,R,T); if(bad(vec4(R+T,a.x))){ R=vec3(0); T=vec3(1); a=vec4(0); }
  oR=vec4(R,a.x); oT=vec4(T,a.y);
}`;

// Drying: the film becomes the last coat, which is still pigment. A coat of wax pushes the last one down (below: that one's turn).
// Where the last coat is gone, the one below takes its place.
export const COAT = HEAD + `
uniform sampler2D P0, P1, D0, D1, C0, C1; uniform int medium, below; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ q=ivec2(gl_FragCoord.xy); vec4 p=F(P0,ivec2(0)), d=F(D0,ivec2(0)); bool fresh=medium==3&&p.w>=1e-3, had=d.w>=1e-3;
  if(below==1){ bool up=!fresh&&!had; if(fresh&&had){ o0=d; o1=F(D1,ivec2(0)); } else if(up){ o0=o1=vec4(0); } else { o0=F(C0,ivec2(0)); o1=F(C1,ivec2(0)); } }
  else { o0=p; o1=F(P1,ivec2(0)); if(!fresh){ if(had){ o0+=d; o1+=F(D1,ivec2(0)); } else { o0+=F(C0,ivec2(0)); o1+=F(C1,ivec2(0)); } } }
  if(bad(o0+o1)) o0=o1=vec4(0); }`;

export const SHOW = `#version 300 es
precision highp float; precision highp sampler2D;
#define WAX(b) smoothstep(.02,.15,-(b).a)
uniform sampler2D R, T, B, H; uniform vec2 res, view; uniform int medium, paper; out vec4 o;
vec4 smoothed(sampler2D t, vec2 uv){         // cubic B-spline in four bilinear taps
  vec2 s=vec2(textureSize(t,0)), p=uv*s-.5, i=floor(p), f=p-i, g=1.-f;
  vec2 w0=g*g*g/6., w1=(4.-6.*f*f+3.*f*f*f)/6., w3=f*f*f/6., a=w0+w1, b=1.-a, w2=b-w3;
  vec2 u=(i-.5+w1/a)/s, v=(i+1.5+w3/b)/s;
  return (texture(t,u)*a.x+texture(t,vec2(v.x,u.y))*b.x)*a.y+(texture(t,vec2(u.x,v.y))*a.x+texture(t,v)*b.x)*b.y;
}
float film(vec2 p){ float w=texture(R,p).a; return w + abs(texture(B,p).a)*exp(-3.*w); }   // deep paint levels what it covers
float sheet(vec2 p){ return texelFetch(H, clamp(ivec2(p),ivec2(0),textureSize(H,0)-1),0).x; }
void main(){
  vec2 p=vec2(gl_FragCoord.x, res.y-gl_FragCoord.y), uv=p*view, e=1.2/vec2(textureSize(R,0));
  vec4 r=smoothed(R,uv), t=smoothed(T,uv);
  vec4 base=smoothed(B,uv); float w=r.a, all=w+abs(base.a)*exp(-3.*w), wet=smoothstep(.01,.12,w), wax=medium==3?max(wet,WAX(base)):WAX(base)*(1.-wet);
  vec2 gf=vec2(film(uv+vec2(e.x,0))-film(uv-vec2(e.x,0)), film(uv+vec2(0,e.y))-film(uv-vec2(0,e.y)));
  vec2 gs=vec2(sheet(p+vec2(1,0))-sheet(p-vec2(1,0)), sheet(p+vec2(0,1))-sheet(p-vec2(0,1)));
  float tooth = paper==0?.17:.05, fill = exp(-all*3.);
  vec2 g = gs*tooth*fill + gf*(paper==0?.5:.7)*(1.+.5*wax);
  g/=1.+.35*dot(g,g)/(1.+length(g));          // a steep pile still catches light
  vec3 n=normalize(vec3(-g,1.)), l=normalize(vec3(-.5,-.62,.95));
  float shade=max(dot(n,l),0.)/l.z;
  vec3 sub = base.rgb*mix(1., .93, t.a*float(paper==0));
  vec3 c = r.rgb + t.rgb*t.rgb*sub/(1.-sub*r.rgb);
  c *= mix(1., shade, .85);
  if(all>.02){                                 // short march towards the light through the paint relief
    float occ=0.; for(int i=1;i<=7;i++){ float s=float(i*i)*.22+.6; occ=max(occ,(film(uv+vec2(-.63,-.78)*s*e)-all)*.55/s-.12); }
    c *= 1.-min(.45,occ*.6);
  }
  vec3 hv=normalize(l+vec3(0,0,1)); vec2 rf=2.*n.xy*n.z;
  float gloss=pow(max(dot(n,hv),0.),70.)*.35;
  float sky=smoothstep(.05,.5,dot(rf,normalize(vec2(-.6,-.8))))*.07;
  c += wet*(gloss+sky)*(1.-wax) + wax*.018*pow(max(dot(n,hv),0.),8.);   // dry wax is nearly matte
  c = max(c,0.); c = mix(12.92*c, 1.055*pow(c,vec3(1./2.4))-.055, step(.0031308,c));
  float dn=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
  o=vec4(c+(dn-.5)/255.,1);
}`;

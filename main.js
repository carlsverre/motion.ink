import { pigment } from './sim.js';
import { Cup, Stream } from './cup.js';
import { WADA } from './wada.js';
import { GpuSheet } from './gpu.js';
import { CpuSheet, loadSoft } from './cpu.js';

const $=s=>document.querySelector(s), root=document.documentElement, stage=$('#c'), ring=$('#ring'), navs=[...document.querySelectorAll('nav')];
const query=new URLSearchParams(location.search), touch=matchMedia('(pointer:coarse)').matches;

// name, color of one coat over white, opacity (0 transparent, 1 opaque), granulation.
// Transparent paint disappears on a dark sheet, so the dark palettes are body color: pale and scattering.
const PALETTE={
  light:{
    watercolor:[['Ultramarine','#3048b0',.06,1],['Phthalo turquoise','#118a99',.03,.1],['Sap green','#6f8a2c',.05,.35],['Hansa yellow','#f8d33a',.12,.1],
      ['Burnt sienna','#bd6532',.08,.8],['Quinacridone rose','#dd4377',.03,.1],['Pyrrol scarlet','#e54b30',.12,.1],["Payne's gray",'#4b5563',.06,.5]],
    acrylic:[['Titanium white','#f3f1ea',.94,0],['Carbon black','#19191c',.8,0],['Prussian blue','#143f78',.75,0],['Cobalt teal','#22a3a8',.9,0],
      ['Coral','#ee6d53',.9,0],['Yellow ochre','#dba443',.9,0],['Magenta','#b02a6b',.8,0],['Moss','#4c6b3c',.88,0]],
    ink:[['Indigo','#2b3fae',.02,0],['Aqua','#12a5b8',.02,0],['Violet','#7b35b8',.02,0],['Fuchsia','#e0307f',.02,0],
      ['Vermilion','#ee5630',.03,0],['Amber','#f6b926',.04,0],['Emerald','#1f9a68',.02,0],['Black','#33353c',.03,0]],
    wax:[['Bleached beeswax','#f0e4c4',.5,0],['Charcoal','#3a3a3d',.45,0],['Slate blue','#4c6a88',.45,0],['Verdigris','#5fa393',.45,0],
      ['Terracotta','#c56a48',.45,0],['Honey','#d9a03c',.4,0],['Rose madder','#b34a5e',.4,0],['Olive','#7d7f45',.45,0]]},
  dark:{
    watercolor:[['Moon white','#f1f0e8',.72,.3],['Ice blue','#93c8f2',.66,.6],['Periwinkle','#a0a0f5',.62,.8],['Mint','#8be0c2',.66,.2],
      ['Butter','#f8e291',.72,.2],['Peach','#f9b591',.68,.3],['Rose','#f598ba',.64,.2],['Lilac','#d3a2f0',.64,.4]],
    acrylic:[['Pearl','#f0ece0',.94,0],['Lamp black','#1b1b20',.8,0],['Dusk blue','#6f97d8',.9,0],['Seafoam','#7fd6c8',.92,0],
      ['Apricot','#f7a27e',.92,0],['Pale gold','#ecc778',.92,0],['Orchid','#d98cc4',.9,0],['Sage','#a9c79a',.92,0]],
    ink:[['Sky','#74b6ff',.5,0],['Aqua','#62e4ea',.5,0],['Violet','#b88cff',.5,0],['Pink','#ff86bd',.5,0],
      ['Coral','#ff9273',.5,0],['Gold','#ffd46b',.55,0],['Mint','#79e8ae',.5,0],['Pearl','#f4f1e6',.6,0]],
    wax:[['Bleached beeswax','#f0e6cc',.8,0],['Smoke','#6d6d72',.8,0],['Slate blue','#8fb0d0',.8,0],['Verdigris','#8fcdbb',.8,0],
      ['Terracotta','#e39a7c',.8,0],['Honey','#eabf6c',.8,0],['Rose','#dd93a4',.8,0],['Olive','#b9bd83',.8,0]]},
};
const ICON={
  brush:'<path d="M20 4 11 13M9 12l3 3c0 3-3 5-8 5 2-1.5 1.5-3 2-5 .4-1.8 1.5-3 3-3z"/>',
  bucket:'<path d="m5 11 7-7 8 8-6 6a3 3 0 0 1-4 0l-5-5a1.5 1.5 0 0 1 0-2zM5 12h15M12 4 9.5 1.5"/><path d="M21 16c1 1.5 1.5 2.3 1.5 3a1.5 1.5 0 0 1-3 0c0-.7.5-1.5 1.5-3z"/>',
  dropper:'<path d="m13 7 4 4M11.5 8.5 5 15l-1 5 5-1 6.5-6.5M14 6l2.5-2.5a2.5 2.5 0 0 1 4 4L18 10z"/>',
  knife:'<path d="M20 3.5c.8 3.500-2.500 7.500-7 11L9.500 11C13 6.500 16.500 3 20 3.500zM11 13l-3 3M8.500 14.500l1.500 1.500-4 4.500a1.400 1.400 0 0 1-2-2z"/>', scrape:'<path d="M14 3l7 7-4 4-7-7zM12 9.500 3 18.500 5.500 21l9-9M13 21h8"/>',
  air:'<path d="M3 9h11a3 3 0 1 0-3-3M3 13h15a3 3 0 1 1-3 3M3 17h7"/>',
  cup:'<path d="M5 4h14l-2 16H7zM6 9h12M6.6 14h10.8"/>', drop:'<path d="M12 3.5c-3 5-5.5 7.5-5.5 11a5.5 5.5 0 0 0 11 0c0-3.5-2.5-6-5.5-11z"/>',
  plus:'<path d="M12 6v12M6 12h12"/>', undo:'<path d="M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3"/>', page:'<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
  moon:'<path d="M19 14.5A8 8 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>', save:'<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14"/>',
  chip:'<path d="M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4"/>', gpu:'<path d="M3 7h18v10H3zM7 17v3M11 17v3M3 4v3"/><circle cx="15" cy="12" r="2.5"/>',
  dry:'<path d="M7 4c-2 2.5 2 4 0 6.5M12 4c-2 2.5 2 4 0 6.5M17 4c-2 2.5 2 4 0 6.5M4 15h16M4 19h16"/>',
};
const icon=n=>`<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const TOOLS=[['watercolor','brush','Watercolor'],['acrylic','bucket','Pour acrylic'],['ink','dropper','Alcohol ink'],['wax','knife','Cold wax'],['air','air','Blow air']];

const fail=m=>{ $('#fail').style.display='grid'; $('#fail').textContent=m; navs.forEach(n=>n.remove()); };
const memory={ get:k=>{ try{ return localStorage['pigment-'+k] }catch{} }, set(k,v){ try{ localStorage['pigment-'+k]=v }catch{} } };

// Renderers. Hardware is the default; software steps in when there is no usable graphics chip.
let sim, renderer;
async function make(kind){
  const canvas=document.createElement('canvas'); let s;
  if(kind==='software') s=new CpuSheet(canvas, await loadSoft(await (await fetch(new URL('soft.wasm',import.meta.url))).arrayBuffer()));
  else { s=new GpuSheet(canvas); canvas.addEventListener('webglcontextlost',()=>{ if(sim===s) fail('The graphics context was lost. Reload for a new sheet.'); }); }
  size(s,kind); return s;
}
const cells=k=>+query.get('cells')||(k==='software'?(touch?90e3:200e3):touch?380e3:850e3);
function size(s,kind){ s.resize(innerWidth,innerHeight,Math.min(devicePixelRatio||1,2),cells(kind)); }
function emulated(){ // a browser without a graphics chip runs WebGL on the CPU, slower than the software renderer does
  const gl=document.createElement('canvas').getContext('webgl2'), x=gl?.getExtension('WEBGL_debug_renderer_info');
  const name=gl?String(gl.getParameter(x?x.UNMASKED_RENDERER_WEBGL:gl.RENDERER)):''; gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return !gl||/swiftshader|llvmpipe|software|basic render/i.test(name);
}
async function start(){
  let kind=query.get('renderer')??memory.get('renderer')??(emulated()?'software':'hardware');
  if(kind!=='software') try{ sim=await make(kind='hardware'); }catch(e){ console.warn('Hardware renderer unavailable:',e.message); kind='software'; }
  if(!sim) try{ sim=await make(kind='software'); }catch(e){ console.error(e); fail('Neither WebGL 2 nor WebAssembly SIMD works in this browser. A current version of Chrome, Edge, Firefox or Safari will do.'); throw e; }
  renderer=kind; stage.replaceChildren(sim.canvas);
}
let switching=false;
async function setRenderer(kind){
  if(switching||kind===renderer) return; switching=true;
  try{ const next=await make(kind), old=sim; strokes.clear(); next.adopt(old); next.draw(); sim=next; renderer=kind; stage.replaceChildren(sim.canvas); old.destroy(); memory.set('renderer',kind); }
  catch(e){ console.warn('Could not switch renderer:',e.message); }
  switching=false; utils(); wake();
}

const state={theme:'light',medium:'watercolor',air:false,pick:{watercolor:0,acrylic:'cup',ink:'cup',wax:0},combo:null,custom:{},size:{watercolor:.4,acrylic:.35,ink:.35,wax:.4,air:.4}};
const inks={}; for(const t in PALETTE){ inks[t]={}; for(const m in PALETTE[t]) inks[t][m]=PALETTE[t][m].map(([,c,o,g])=>pigment(c,o,g)); }

// The cup holds one of Sanzo Wada's combinations. Layers follow each other in a pour; drops and strokes take turns.
const light=hex=>[1,3,5].reduce((a,i,j)=>a+(parseInt(hex.substr(i,2),16)/255)**2.2*[.21,.72,.07][j],0);
function fits(c){ const l=c.colors.map(x=>light(x.hex)), m=state.medium; // skip combinations that would vanish on this sheet
  return m==='acrylic'||(state.theme==='dark'?l.every(v=>v>.09):l.filter(v=>v>.6).length<=l.length/3); }
function deal(id){ let c=id&&WADA.find(c=>c.id===id); while(!c||(!id&&(c===state.combo||!fits(c)))){ c=WADA[Math.random()*WADA.length|0]; id=0; } state.combo=c; cupAt=0; comboInk={}; }
const paint=hex=>pigment(hex,state.medium==='acrylic'?.9:state.theme==='dark'?.62:state.medium==='wax'?.45:state.medium==='ink'?.03:.07,.25);
let cupAt=0, comboInk={}; const fromCombo=i=>comboInk[state.medium+state.theme+i]??=paint(state.combo.colors[i].hex);

let dirty=true, idle=0; const wake=()=>{dirty=true;idle=0};
const sizeKey=()=>state.air?'air':state.medium;

// Corners. Each control sits on an arc: ring 0 is the inner one.
const CORNER={colors:[1,-1],tools:[-1,-1],utils:[-1,1]};
function arc(nav,items,radius){ const [sx,sy]=CORNER[nav.id], n=items.length, pad=Math.asin(26/radius);
  items.forEach((el,i)=>{ const a=n===1?Math.PI/4:pad+(Math.PI/2-2*pad)*i/(n-1); el.style.setProperty('--x',sx*Math.cos(a)*radius+'px'); el.style.setProperty('--y',sy*Math.sin(a)*radius+'px'); nav.append(el); }); }
const name=(el,label)=>{ const [,text,key]=label.match(/^(.*?)(?: \(([^)]+)\))?$/); el.setAttribute('aria-label',text); if(key) el.dataset.key=key; }; // "Label (key)"
function button(html,label,fn,attrs={}){ const b=document.createElement('button'); b.innerHTML=html; name(b,label); for(const k in attrs) b.setAttribute(k,attrs[k]); b.onclick=fn; return b; }

function next(){ deal(); state.pick[state.medium]='cup'; state.air=false; colors(); tools(); }
function colors(){
  const nav=$('#colors'), m=state.medium, had=nav.contains(document.activeElement); nav.replaceChildren();
  const pick=(html,label,id)=>button(html,label,()=>{ state.pick[m]=id; state.air=false; colors(); tools(); },{'aria-pressed':state.pick[m]===id&&!state.air});
  const chips=PALETTE[state.theme][m].map(([n,c],i)=>pick(`<i style="background:${c}"></i>`,n,i));
  const n=state.combo, cup=pick(icon('cup'),`${{watercolor:'New color with every stroke',acrylic:'Layered cup',ink:'New color with every drop',wax:'New color with every stroke'}[m]}, Sanzo Wada no. ${n.id} (c)`,'cup');
  cup.onclick=()=>state.pick[m]==='cup'&&!state.air?next():(state.pick[m]='cup',state.air=false,colors(),tools());
  const inner=[cup,pick(icon(m==='wax'?'scrape':'drop'),{watercolor:'Clean water',acrylic:'Silicone, opens cells',ink:'Clear alcohol',wax:'Scrape back'}[m],'clear')];
  const mix=document.createElement('label'), hex=state.custom[m]; mix.id='mix'; 
  mix.innerHTML=(hex?`<i style="background:${hex}"></i>`:icon('plus'))+`<input type="color" aria-label="Mix a color" value="${hex??'#7f9fd0'}">`;
  if(state.pick[m]==='custom'&&!state.air) mix.setAttribute('aria-pressed',true);
  mix.lastChild.oninput=e=>{ state.custom[m]=e.target.value; state.pick[m]='custom'; state.air=false; }; mix.lastChild.onchange=()=>{colors();tools()};
  mix.lastChild.onclick=()=>{ if(hex){ state.pick[m]='custom'; state.air=false; } };
  inner.push(mix); inner.forEach(el=>el.dataset.label=el.id==='mix'?'Mix a color':''); arc(nav,inner,88); arc(nav,chips,214);
  arc(nav,n.colors.map(({name,hex},i)=>pick(`<i style="background:${hex}"></i>`,name,'w'+i)),142);
  if(had) nav.querySelector('[aria-pressed=true]')?.focus();
}
function tools(){
  const nav=$('#tools'), had=nav.contains(document.activeElement), k=sizeKey(), near=v=>Math.abs(state.size[k]-v)<.13;
  nav.replaceChildren();
  const sizes=[[.08,5,'Small'],[.35,10,'Medium'],[.65,16,'Large'],[1,23,'Extra large']].map(([v,d,n])=>button(`<i class="dot" style="width:${d}px;height:${d}px"></i>`,n+' ([ ])',()=>{state.size[k]=v;tools()},{'aria-pressed':near(v)}));
  arc(nav,TOOLS.map(([id,ic,l])=>button(icon(ic),`${l} (${TOOLS.findIndex(t=>t[0]===id)+1})`,()=>use(id),{'aria-pressed':id==='air'?state.air:!state.air&&id===state.medium})),140);
  arc(nav,[...sizes,pad],192);
  if(had) nav.querySelector('[aria-pressed=true]')?.focus();
}
function utils(){
  const d=state.theme==='dark'; $('#utils').replaceChildren();
  arc($('#utils'),[button(icon('undo'),'Undo (Ctrl Z)',undo),button(icon('dry'),'Dry now (d)',dry),button(icon('save'),'Export PNG (s)',save),
    button(icon(d?'sun':'moon'),d?'Light sheet (l)':'Dark sheet (l)',()=>{ setTheme(d?'light':'dark',true); $('#utils').children[3].focus({focusVisible:false}); $('#utils').children[3].blur(); }),button(icon('page'),'New sheet (n)',clear),
    button(icon(renderer==='software'?'chip':'gpu'),renderer==='software'?'Software rendering (r)':'Hardware rendering (r)',()=>setRenderer(other()))],176);
}
const other=()=>renderer==='software'?'hardware':'software';
function use(id){ if(strokes.size) return; waxInk=null; state.air=id==='air'; if(!state.air){ state.medium=id; sim.suit(id); } colors(); tools(); aim(); wake(); }
function setTheme(t,store){ state.theme=t; root.dataset.theme=t; $('meta[name=theme-color]').content=t==='dark'?'#1b1b1d':'#f6f4ee'; if(store) memory.set('theme',t);
  sim.setTheme(t); sim.suit(state.medium); if(!fits(state.combo)) deal(); colors(); utils(); wake(); }
function dry(){ sim.dryLeft=160; wake(); }
function undo(){ waxInk=null; if(sim.undo()) wake(); }
function clear(){ waxInk=null; if(sim.blank) return; sim.mark(); sim.clear(); sim.suit(state.medium); wake(); }
function save(){ sim.draw(); sim.canvas.toBlob(b=>{ const a=document.createElement('a'); a.href=URL.createObjectURL(b); a.download='pigment.png'; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1e4); }); }

// Controls appear when an idle mouse comes near their corner. Fingers and pens: see swipe below.
const reach=(n,x,y)=>{ const b=n.getBoundingClientRect(); return Math.hypot(b.x-x,b.y-y); };
const show=f=>{ navs.forEach(n=>n.classList.toggle('open',f(n))); stage.classList.toggle('menu',navs.some(n=>n.classList.contains('open'))); };
addEventListener('pointermove',e=>{ if(e.pointerType!=='mouse'||e.buttons||strokes.size) return; show(n=>reach(n,e.clientX,e.clientY)<(n.classList.contains('open')?265:135)); });
root.addEventListener('pointerleave',e=>{ if(e.pointerType!=='mouse') return; /* a lifted finger or pen leaves too */ show(()=>false); aim(null); });

// The name of the control under the pointer, just outside its arcs. Colors speak for themselves.
const label=$('#label');
function tell(el){
  const nav=el?.parentElement, text=el&&(el.dataset.label||(nav.id!=='colors'||'label' in el.dataset)&&el.getAttribute('aria-label'));
  if(!text){ label.style.opacity=0; return; }
  const [sx,sy]=CORNER[nav.id], c=nav.getBoundingClientRect(), b=el.getBoundingClientRect(), dx=b.x+b.width/2-c.x, dy=b.y+b.height/2-c.y, l=Math.hypot(dx,dy), R=nav.id==='colors'?250:nav.id==='tools'?228:212;
  label.textContent=text; if(el.dataset.key&&!touch){ const k=document.createElement('kbd'); k.textContent=el.dataset.key; label.append(k); }
  label.style.cssText=`opacity:1;top:${c.y+dy/l*R}px;${sx>0?`left:${c.x+dx/l*R}px`:`right:${innerWidth-c.x-dx/l*R}px`}`;
}
navs.forEach(n=>{ const on=e=>{ if(e.pointerType==='touch') return; tell(e.target.closest('nav>*')); };
  n.addEventListener('pointerover',on); n.addEventListener('focusin',e=>{ if(e.target.matches(':focus-visible')) on(e); }); n.addEventListener('pointerout',()=>tell(null)); n.addEventListener('focusout',()=>tell(null)); });

// Finger or pen: press in a corner, slide to a control and lift to pick it. A plain tap in the corner leaves the menu open
// for tapping; a tap on the sheet closes it.
let swipe=null;
function hot(el){ if(swipe.hot===el) return; swipe.hot?.classList.remove('hot'); swipe.hot=el; el?.classList.add('hot'); tell(el); }
function under(nav,x,y){ let best=null, d=34; for(const el of nav.children){ const b=el.getBoundingClientRect(), l=Math.hypot(b.x+b.width/2-x,b.y+b.height/2-y); if(l<d){ d=l; best=el; } } return best; }
function press(e){                              // true when the press belongs to a menu
  if(e.pointerType==='mouse') return false; if(swipe) return true;
  const x=e.clientX, y=e.clientY, open=navs.find(n=>n.classList.contains('open')), near=navs.find(n=>reach(n,x,y)<96), el=open&&under(open,x,y);
  if(strokes.size||!open&&!near) return false;
  document.activeElement?.blur();
  if(el||near&&near!==open){ swipe={id:e.pointerId,nav:el?open:near,x,y,fresh:!el,moved:false,hot:null}; show(n=>n===swipe.nav); if(el) hot(el); }
  else show(()=>false);
  aim(null); return true;
}
addEventListener('pointermove',e=>{ if(e.pointerId!==swipe?.id) return;
  if(!swipe.moved&&Math.hypot(e.clientX-swipe.x,e.clientY-swipe.y)<12) return; swipe.moved=true; hot(under(swipe.nav,e.clientX,e.clientY)); });
addEventListener('pointerup',e=>{ if(e.pointerId!==swipe?.id) return; const {hot:el,fresh}=swipe; hot(null); swipe=null; if(!el) return;
  if(el.id==='tilt') return;                    // stays open, to be dragged
  if(el.id==='mix'){ el.lastChild.click(); return; }
  el.click(); if(fresh) show(()=>false); });
addEventListener('pointercancel',e=>{ if(e.pointerId===swipe?.id){ hot(null); swipe=null; } });
navs.forEach(n=>{ const own=e=>e.target.closest('#mix,#tilt');  // these two take their touches themselves
  n.addEventListener('pointerdown',e=>{ if(!own(e)) press(e); });
  n.addEventListener('touchstart',e=>{ if(!own(e)) e.preventDefault(); },{passive:false}); });

// Tilt puck
const pad=document.createElement('div'); pad.id='tilt'; pad.innerHTML='<b></b>'; pad.tabIndex=0;
pad.setAttribute('role','slider'); pad.setAttribute('aria-label','Tilt of the sheet'); pad.setAttribute('aria-valuenow',0);
// Gravity is off (the sheet lies level), set by hand on the puck, or on a phone or tablet taken from how it is held.
const gravity={mode:'off',hand:[0,.6],can:'DeviceOrientationEvent' in window&&navigator.maxTouchPoints>0,seen:false};
function setGravity(mode){ gravity.mode=mode; pad.classList.toggle('off',mode==='off'); pad.classList.toggle('sensor',mode==='sensor');
  removeEventListener('deviceorientation',feel); if(mode==='sensor') addEventListener('deviceorientation',feel); else setTilt(...(mode==='hand'?gravity.hand:[0,0]));
  if(label.style.opacity==='1') setTimeout(()=>tell(pad));
  if(gravity.can) memory.set('gravity',mode==='sensor'?1:0);
  pad.dataset.label={off:gravity.can?'Gravity off, tap to turn on':'Level, drag or click to tilt',hand:gravity.can?'Tilted by hand, tap for off':'Tilted, click to level',sensor:'Follows gravity, tap for off'}[mode]; pad.dataset.key='g'; }
async function toggleGravity(){
  if(gravity.mode!=='off') return setGravity('off');
  if(!gravity.can) return setGravity('hand');
  try{ if(DeviceOrientationEvent.requestPermission&&await DeviceOrientationEvent.requestPermission()!=='granted') return setGravity('hand'); }catch{ return setGravity('hand'); }
  gravity.seen=false; setGravity('sensor'); setTimeout(()=>{ if(!gravity.seen&&gravity.mode==='sensor'){ gravity.can=false; setGravity('hand'); } },1500); // no such sensor after all
}
const smoothTilt=[0,0];
function feel(e){ if(e.beta==null) return;
  const b=e.beta*Math.PI/180, c=e.gamma*Math.PI/180, x=Math.cos(b)*Math.sin(c), y=Math.sin(b), a=(screen.orientation?.angle??window.orientation??0)*Math.PI/180;
  const to=[x*Math.cos(a)+y*Math.sin(a),y*Math.cos(a)-x*Math.sin(a)], f=gravity.seen?.25:1; gravity.seen=true;
  for(const i of [0,1]) smoothTilt[i]+=((Math.hypot(...to)<.035?0:to[i]*1.4)-smoothTilt[i])*f;
  if(Math.hypot(smoothTilt[0]-sim.tilt[0],smoothTilt[1]-sim.tilt[1])>.03) setTilt(...smoothTilt); }
function setTilt(x,y){ const l=Math.hypot(x,y); if(l>1){x/=l;y/=l} sim.tilt=[x,y]; pad.firstChild.style.transform=`translate(${x*12}px,${y*12}px)`;
  pad.setAttribute('aria-valuenow',Math.round(Math.min(l,1)*100)); pad.setAttribute('aria-valuetext',l<.05?'level':`${Math.round(x*100)} right, ${Math.round(y*100)} down`); wake(); }
let drag=null; pad.onpointerdown=e=>{ pad.setPointerCapture(e.pointerId); drag={x:e.clientX,y:e.clientY,moved:false}; };
pad.onpointermove=e=>{ if(!pad.hasPointerCapture(e.pointerId)) return; if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6) return; drag.moved=true; const b=pad.getBoundingClientRect(); let x=(e.clientX-b.x-18)/44,y=(e.clientY-b.y-18)/44; if(Math.hypot(x,y)<.15) x=y=0; byHand(x,y); };
function byHand(x,y){ if(!x&&!y) return setGravity('off'); const l=Math.max(1,Math.hypot(x,y)); gravity.hand=[x/l,y/l]; setGravity('hand'); }
pad.onclick=()=>{ if(!drag?.moved) toggleGravity(); drag=null; };
pad.onkeydown=e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); toggleGravity(); } };
setGravityLater();
function setGravityLater(){ // iOS only hands out the sensor after a touch
  pad.classList.add('off'); pad.dataset.label=gravity.can?'Gravity off, tap to turn on':'Level, drag or click to tilt'; pad.dataset.key='g';
  if(gravity.can&&memory.get('gravity')==='1') addEventListener('touchend',()=>{ if(gravity.mode==='off') toggleGravity(); },{once:true,capture:true}); }

function currentInk(){ const m=state.medium, p=state.pick[m];
  return p==='clear'?null:p==='custom'?paint(state.custom[m]):p==='cup'?fromCombo(Math.floor(cupAt)%state.combo.colors.length):p[0]==='w'?fromCombo(+p[1]):inks[state.theme][m][p]; }
// The cup: it follows the pointer, keeps what was not poured and is refilled once empty or when color or size change.
let at=null, cup=null, cupId=''; const pouring=()=>state.medium==='acrylic'&&!state.air&&state.pick.acrylic!=='clear';
function vessel(){ const s=state.size.acrylic, id=[state.theme,state.pick.acrylic,state.custom.acrylic,state.combo.id,s,sim.scale].join();
  if(!cup||cupId!==id||(cup.empty&&!strokes.size)){ cupId=id; cup=new Cup((18000+s*75000+s*s*250000)*sim.scale**2, state.pick.acrylic==='cup'?state.combo.colors.map((_,i)=>fromCombo(i)):[currentInk()]); }
  return cup; }
const LIP=58, cupWidth=()=>44+44*state.size.acrylic;
function drawCup(){ const el=$('#cup'), on=at&&pouring()&&!stage.classList.contains('menu')&&(at.pointerType!=='touch'||strokes.size);
  el.innerHTML=on?vessel().draw(at.clientX,at.clientY-LIP,cupWidth(),LIP,cup.stream??0):''; }
// Tilt of the cup: a pen presses it down, a mouse or finger tilts it at an even pace.
function pour(s,[x,y,p]){
  const k=sim.scale, c=vessel(); s.stream??=new Stream(s.x*k,s.y*k); s.p+=(p-s.p)*.6; s.x=x; s.y=y;
  s.stream.land(sim,c,x*k,y*k,c.pour(s.pen?Math.min(1,s.p*1.05)**.75*2.35:null),k); c.stream=s.stream.width;
}
const radius=()=>{ const s=state.size[sizeKey()]; return state.air?26+s*70:state.medium==='watercolor'?2+s*s*90+s*12:state.medium==='acrylic'?7+s*26:state.medium==='wax'?(state.pick.wax==='clear'?2+s*s*26:7+s*s*70+s*22):4+s*24; }; // css px

const strokes=new Map(); let waxInk=null;
stage.addEventListener('pointerdown',e=>{ if(e.button>0) return;
  if(press(e)) return; const x=e.clientX, y=e.clientY;
  show(()=>false); document.activeElement?.blur(); stage.setPointerCapture(e.pointerId);
  if(!strokes.size) sim.mark(); if(!state.air) sim.begin(state.medium); if(state.medium!=='acrylic') cupAt++;
  if(state.medium==='wax'&&!state.air&&currentInk()&&currentInk()!==waxInk){ sim.bake(); waxInk=currentInk(); } // a new color goes over the last one; scraping brings that back
  aim(e); if(e.pointerType==='touch'&&[...strokes.values()].some(s=>s.pen)) return; // a palm next to the pen
  strokes.set(e.pointerId,{pts:[],x,y,p:e.pressure||.5,run:0,speed:0,wait:6,pen:e.pointerType==='pen'}); wake(); });
stage.addEventListener('pointermove',e=>{ if(swipe) return; aim(e); const s=strokes.get(e.pointerId); if(!s) return;
  const ev=e.getCoalescedEvents?.()??[]; for(const c of ev.length?ev:[e]) s.pts.push([c.clientX,c.clientY,c.pressure||.5]); });
const end=e=>{ const s=strokes.get(e.pointerId); if(s) s.done=true; if(e.pointerType==='touch') at=null; };
stage.addEventListener('pointerup',end); stage.addEventListener('pointercancel',end);
addEventListener('contextmenu',e=>e.preventDefault());
stage.addEventListener('touchstart',e=>e.preventDefault(),{passive:false}); // iOS: no selection or magnifier while holding; pointer events still come
function aim(e=at){ at=e; const r=radius(), off=!e||e.pointerType==='touch'||pouring()||stage.classList.contains('menu'); drawCup();
  ring.style.cssText=off?'opacity:0':`opacity:${strokes.size?.18:.4};width:${2*r}px;height:${2*r}px;transform:translate(${e.clientX-r}px,${e.clientY-r}px)`; }
stage.addEventListener('pointerleave',()=>aim(null));

function brush(){                               // turn what the pointers did since the last tick into capsules
  const k=sim.scale, m=state.medium, solvent=state.pick[m]==='clear';
  for(const [id,s] of strokes){
    if(s.lifted){ strokes.delete(id); continue; }
    if(pouring()){
      if(s.pts.length) s.to=s.pts.at(-1); s.pts.length=0;
      if(s.done){ strokes.delete(id); if(cup) cup.stream=0; } else if(id===strokes.keys().next().value) pour(s,s.to??[s.x,s.y,s.p]);
      continue;
    }
    if(m==='wax'&&!state.air){ knife(s); if(s.done) strokes.delete(id); continue; }
    let pts=s.pts.splice(0); if(!pts.length) pts=[[s.x,s.y,s.p]];
    if(pts.length>16) pts=pts.filter((_,i)=>i%Math.ceil(pts.length/16)===0||i===pts.length-1);
    const base=radius(), segs=[]; let total=0;
    if(s.wait>0&&!s.done&&m!=='acrylic'&&!state.air){ const p=pts.at(-1); if(Math.hypot(p[0]-s.x,p[1]-s.y)<1){ s.wait--; continue; } } // see where the stroke is heading
    for(const [x,y,p] of pts){ const d=Math.hypot(x-s.x,y-s.y); total+=d;
      s.run+=d; s.p+=(p-s.p)*.5; const r=base*(m==='watercolor'&&!state.air&&s.pen?.35+1.3*s.p:1);
      if(d>.5) s.dir=[(x-s.x)/d,(y-s.y)/d]; const [ux,uy]=d>.5?[0,0]:s.dir??[1,0];
      segs.push({x0:(s.x-ux*.02)*k,y0:(s.y-uy*.02)*k,x1:x*k,y1:y*k,r:r*k,len:d*k}); s.x=x; s.y=y; }
    s.speed+=(total-s.speed)*.4;
    const used=1-Math.exp(-s.run/(base*70+300)), R=segs[0].r;      // how much of the brush load is gone
    for(const g of segs){
      g.dwell=(sim.m.dwell||0)/segs.length;
      g.weight=m==='acrylic'?Math.min(1,10/R)*Math.PI*R/(2*g.len+Math.PI*R)/segs.length:0;
      g.dry=m==='watercolor'&&!solvent?Math.min(.8,used*.75+Math.min(.3,s.speed/(base*3+40)*.14)):0;
    }
    if(m!=='acrylic'){ if(s.wait>=0) segs[0].weight|=1; if(s.done) segs.at(-1).weight|=2; }
    s.wait=-1; s.lifted=s.done;
    if(m==='acrylic'&&!state.air) cupAt+=.03+.035*Math.abs(Math.sin(Math.floor(cupAt)*2.4)); // layers of uneven thickness
    sim.stamp(segs,currentInk(),{air:state.air,water:m==='watercolor'?1-.6*used:1});
  }
}

// Cold wax: the knife lays paste in the direction it moves; pressing harder lays it thinner. Its load runs out along the way.
function knife(s){
  const k=sim.scale, base=radius(), segs=[]; s.seed??=Math.random()*99;
  for(const [x,y,p] of s.pts.splice(0)){ const d=Math.hypot(x-s.x,y-s.y); if(d<Math.max(2,base*.08)) continue; s.p+=(p-s.p)*.4;
    segs.push({x0:s.x*k,y0:s.y*k,x1:x*k,y1:y*k,r:base*k,dwell:s.run*k,weight:s.pen?1.15-.75*s.p:.8,dry:Math.min(1.1,(s.run/(base*26+260))**2)}); s.run+=d; s.x=x; s.y=y; }
  if(segs.length) sim.stamp(segs,currentInk(),{seed:s.seed});
}

const resize=d=>{ const k=sizeKey(); state.size[k]=Math.min(1,Math.max(0,state.size[k]+d)); tools(); aim(); };
stage.addEventListener('wheel',e=>{ e.preventDefault(); resize(-Math.sign(e.deltaY)*.03); },{passive:false});
addEventListener('keydown',e=>{
  const k=e.key.toLowerCase(), arrow={arrowleft:[-1,0],arrowright:[1,0],arrowup:[0,-1],arrowdown:[0,1]}[k];
  if(e.ctrlKey||e.metaKey){ if(k==='z'){ e.preventDefault(); undo(); } return; }
  if(arrow){ e.preventDefault(); return byHand(Math.round((sim.tilt[0]+arrow[0]*.2)*10)/10,Math.round((sim.tilt[1]+arrow[1]*.2)*10)/10); }
  if(k==='escape') document.activeElement?.blur();
  if(TOOLS[k-1]) use(TOOLS[k-1][0]);
  ({d:dry,n:clear,s:save,c:next,r:()=>setRenderer(other()),l:()=>setTheme(state.theme==='dark'?'light':'dark',true),0:()=>setGravity('off'),g:toggleGravity,'[':()=>resize(-.05),']':()=>resize(.05)})[k]?.();
});

// Loop: fixed 60 Hz ticks, fewer substeps when the graphics chip cannot keep up
const manual=query.has('manual');                // tests drive the clock themselves
const fit=()=>{ size(sim,renderer); wake(); };
let last=0, owed=0, slow=0, t; addEventListener('resize',()=>{ clearTimeout(t); t=setTimeout(fit,150); });
const prefers=matchMedia('(prefers-color-scheme:dark)'); 
await start(); deal(+query.get('combo')); setTheme(query.get('theme')??memory.get('theme')??(prefers.matches?'dark':'light')); use(MEDIUM(query.get('tool')));
function MEDIUM(v){ return TOOLS.some(t=>t[0]===v)?v:'watercolor'; }
prefers.addEventListener('change',e=>{ if(!memory.get('theme')) setTheme(e.matches?'dark':'light'); });
function tick(){ brush(); if(cup&&pouring()){ if(!strokes.size&&cup.angle) cup.right(); drawCup(); } if(!sim.blank) sim.step(); idle++; dirty=true; }
function frame(now){
  const dt=Math.min(100,now-last); last=now; owed=Math.min(owed+dt,slow>21?17:34);         // a slow machine paints in slow motion instead of stuttering
  if(strokes.size||(!sim.blank&&idle<60*(state.medium==='acrylic'?120:60))){
    while(owed>=16){ tick(); owed-=16.6; }
    slow=slow*.95+dt*.05; if(slow>24&&sim.quality>.4){ sim.quality-=.1; slow=17; } else if(slow<17.5&&sim.quality<1) sim.quality=Math.min(1,sim.quality+.002); }
  if(dirty){ sim.draw(); dirty=false; }
  requestAnimationFrame(frame);
}
if(manual){ sim.draw(); window.pigment={get sim(){return sim},state,use,setTheme,setTilt,tick,strokes,setRenderer}; } else requestAnimationFrame(frame);

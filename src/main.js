import { pigment } from './sim.js';
import { GpuSheet } from './gpu.js';
import { CpuSheet, loadSoft } from './cpu.js';
import { keep, recall } from './store.js';
import { Tape } from './tape.js';
import { Film, canFilm } from './film.js';

const $=s=>document.querySelector(s), root=document.documentElement, stage=$('#c'), ring=$('#ring'), bar=$('#bar'), label=$('#label');
const query=new URLSearchParams(location.search), touch=matchMedia('(pointer:coarse)').matches, manual=query.has('manual'); // manual: tests drive the clock

const ICON={
  brush:'<path d="M20 4 11 13M9 12l3 3c0 3-3 5-8 5 2-1.5 1.5-3 2-5 .4-1.8 1.5-3 3-3z"/>',
  dropper:'<path d="m13 7 4 4M11.5 8.5 5 15l-1 5 5-1 6.5-6.5M14 6l2.5-2.5a2.5 2.5 0 0 1 4 4L18 10z"/>',
  knife:'<path d="M20 3.5c.8 3.500-2.500 7.500-7 11L9.500 11C13 6.500 16.500 3 20 3.500zM11 13l-3 3M8.500 14.500l1.500 1.500-4 4.500a1.400 1.400 0 0 1-2-2z"/>', scrape:'<path d="M14 3l7 7-4 4-7-7zM12 9.500 3 18.500 5.500 21l9-9M13 21h8"/>',
  hand:'<path d="M8 12V5.500a1.500 1.500 0 0 1 3 0V11V4a1.500 1.500 0 0 1 3 0v7V5.500a1.500 1.500 0 0 1 3 0V14c0 4-2 7-5.500 7S7 19 5.500 16.500L4 13.500a1.500 1.500 0 0 1 2.500-1.500L8 14z"/>',
  tape:'<path d="M10 4a7 7 0 1 0 0 14h11v-3h-5.600A7 7 0 0 0 10 4z"/><circle cx="10" cy="11" r="2.800"/>', peel:'<path d="M4 17h9a4 4 0 0 0 0-8h-1M4 17v-5h7M15 5l3-2M17 8h4M16 12l3 2"/>',
  air:'<path d="M3 9h11a3 3 0 1 0-3-3M3 13h15a3 3 0 1 1-3 3M3 17h7"/>',
  drop:'<path d="M12 3.5c-3 5-5.5 7.5-5.5 11a5.5 5.5 0 0 0 11 0c0-3.5-2.5-6-5.5-11z"/>',
  plus:'<path d="M12 6v12M6 12h12"/>', undo:'<path d="M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3"/>', page:'<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
  moon:'<path d="M19 14.5A8 8 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>', save:'<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14"/>',
  film:'<path d="M4 6h16v12H4zM10.5 9.5v5l4-2.5z"/>', chip:'<path d="M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4"/>', gpu:'<path d="M3 7h18v10H3zM7 17v3M11 17v3M3 4v3"/><circle cx="15" cy="12" r="2.5"/>',
  more:'<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="2.6"/>',
  dry:'<path d="M7 4c-2 2.5 2 4 0 6.5M12 4c-2 2.5 2 4 0 6.5M17 4c-2 2.5 2 4 0 6.5M4 15h16M4 19h16"/>',
};
const icon=n=>`<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const TOOLS=[['watercolor','brush','Watercolor'],['ink','dropper','Alcohol ink'],['alcohol','drop','Clear alcohol, dissolves and pushes paint'],['wax','knife','Cold wax'],['scrape','scrape','Scrape'],['air','air','Blow air'],['tape','tape','Masking tape']];
const MEDIUM={watercolor:'watercolor',ink:'ink',alcohol:'ink',wax:'wax'};    // scraper and air work on whatever is there
// What flow means for a tool, and how far it goes either way from the middle, as a factor
const FLOWS={watercolor:['Water and pigment',3.5],ink:['Flow',4],alcohol:['Flow',4],wax:['Wax on the knife',6],scrape:['How much comes off',2.7]};
const BASICS=[['Black','#1d1d20'],['Grey','#85868b'],['White','#f6f4ee'],['Brown','#7b4a2b'],['Red','#d93030'],['Orange','#ee7b22'],
  ['Yellow','#f7cf2e'],['Green','#3c9a4a'],['Teal','#1f9d9b'],['Blue','#2b55c4'],['Purple','#7a3fb0'],['Pink','#e8679a']];

const el=(tag,attrs={},html='')=>{ const e=document.createElement(tag); for(const k in attrs) if(attrs[k]!=null) e.setAttribute(k,attrs[k]); e.innerHTML=html; return e; };
const fail=m=>{ $('#fail').style.display='grid'; $('#fail').textContent=m; bar.remove(); };
const memory={ get:k=>{ try{ return localStorage['pigment-'+k] }catch{} }, set(k,v){ try{ localStorage['pigment-'+k]=v }catch{} } };
const recallJSON=(k,or)=>{ try{ return JSON.parse(memory.get(k))??or; }catch{ return or; } };

const state={theme:'light',tool:'watercolor',medium:'watercolor',clear:false,peel:false,  // clear: no pigment, only water or alcohol
  color:memory.get('color')??'#2b55c4',size:+(memory.get('size')??.45),flow:recallJSON('flow',{})};
let mine=recallJSON('colors',[]);               // colors the person added to the palette
const strokes=new Map(); let waxInk=null, at=null;
let dirty=true, idle=0; const wake=()=>{dirty=true;idle=0};

// A color becomes paint. Transparent paint vanishes on a dark sheet, so there every color gets body; pale ones get some on white too.
const inks={}, light=hex=>[1,3,5].reduce((a,i,j)=>a+(parseInt(hex.substr(i,2),16)/255)**2.2*[.21,.72,.07][j],0);
function paint(hex,m=state.medium){ const dark=state.theme==='dark', pale=.5*light(hex)**4;
  return inks[m+state.theme+hex]??=pigment(hex,m==='wax'?(dark?.8:.45):dark?(m==='ink'?.5:.62):(m==='ink'?.02:.06)+pale,m==='watercolor'?.35:0); }
const currentInk=()=>state.clear?null:paint(state.color);

// Renderers. Hardware is the default; software steps in when there is no usable graphics chip.
let sim, renderer, switching=false;
async function make(kind){
  const canvas=document.createElement('canvas'); let s;
  if(kind==='software') s=new CpuSheet(canvas, await loadSoft(await (await fetch(new URL('./soft.wasm',import.meta.url))).arrayBuffer()));
  else { s=new GpuSheet(canvas); canvas.addEventListener('webglcontextlost',e=>{ e.preventDefault(); if(sim===s) rebuild('the graphics context was lost'); }); }
  size(s,kind); return s;
}
const cells=k=>+query.get('cells')||(k==='software'?(touch?90e3:200e3):touch?380e3:850e3), other=()=>renderer==='software'?'hardware':'software';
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
  renderer=kind; stage.replaceChildren(sim.canvas,tape.canvas);
}
function mount(next,kind){ sim=next; renderer=kind; waxInk=null; stage.replaceChildren(sim.canvas,tape.canvas); masked(); }
async function setRenderer(kind){
  if(switching||kind===renderer) return; switching=true; drop();
  try{ const next=await make(kind), old=sim; next.adopt(old); next.draw(); mount(next,kind); old.destroy(); memory.set('renderer',kind); }
  catch(e){ console.warn('Could not switch renderer:',e.message); }
  switching=false; more(); wake();
}

const oldTape=t=>recallJSON('tape-'+t,[]).filter(s=>s.length===5);
// Masking tape lies above the painting, one set of strips per sheet.
const tape=new Tape(el('canvas',{id:'tape'})), strips={light:oldTape('light'),dark:oldTape('dark')};
const masked=()=>{ sim.setMask(tape.any?tape.mask(sim.w,sim.h,sim.scale):null); wake(); };
function taped(){ strips[state.theme]=tape.strips; memory.set('tape-'+state.theme,JSON.stringify(tape.strips)); masked(); more(); }
// Pieces come off one by one, so that what is still under others stays untouched.
function lift(pieces){ for(const s of pieces){ masked(); if(!sim.blank) sim.seam(s); } taped(); touched(); }
function peelAll(){ while(tape.strips.length) lift([tape.strips.pop()]); tape.clear(); }

// Keeping the work. A dried copy of the sheet goes to the browser's storage soon after each stroke, and now and then while paint moves.
const last={}; let edits=0, saved=0, moved=false, quiet=0, savedAt=0, saving=false;   // last: newest copy of each sheet
const touched=()=>{ edits++; quiet=performance.now(); };
const put=(t,g)=>{ last[t]=g; if(g) films[t].store(); return keep(t,g).catch(e=>console.warn('Could not store the painting:',e?.message)); };
async function autosave(){
  const now=performance.now(), fresh=edits!==saved; if(saving||switching||!(fresh||moved)) return;
  if(!(fresh&&!strokes.size&&now-quiet>1200)&&now-savedAt<20000) return;
  saving=true; const t=state.theme, e=edits, s=sim; savedAt=now; moved=false;
  try{ const g=await s.ground(); if(s===sim&&state.theme===t&&!(edits!==e&&s.blank)){ saved=e; await put(t,g); } }catch(x){ moved=true; console.warn('Could not copy the painting:',x?.message); }
  saving=false;
}
function saveNow(){ if(switching||(edits===saved&&!moved)) return;
  try{ const g=sim.groundNow(); saved=edits; moved=false; savedAt=performance.now(); put(state.theme,g); }catch(e){ console.warn('Could not copy the painting:',e.message); } }

// When the renderer breaks, a new one takes over with the newest copy. Twice in a minute, and it is the other renderer's turn.
let breaks=[];
async function rebuild(why){
  if(switching) return; switching=true; console.warn('Starting the renderer again:',why); drop();
  const t=state.theme, old=sim, now=performance.now(); let g=last[t]; breaks=breaks.filter(b=>now-b<60000); breaks.push(now);
  if(renderer==='software') try{ g=old.groundNow()??g; }catch{}
  for(const kind of breaks.length>1?[other(),renderer]:[renderer,renderer,other()]) try{
    const next=await make(kind); next.setTheme(t); if(g) next.restore(g); else next.suit(state.medium); next.tilt=old.tilt; next.draw(); mount(next,kind); break;
  }catch(e){ console.warn(kind,'did not start:',e.message); await new Promise(r=>setTimeout(r,400)); }
  try{ old.destroy(); }catch{}
  switching=false; more(); wake();
}

// The bar: a grip, the tools, size, color, tilt and the rest. Three of its buttons open a small panel.
function button(html,name,key,fn,attrs={}){ const b=el('button',{type:'button','aria-label':name,...attrs},html); if(key) b.dataset.key=key; b.onclick=fn; return b; }
const opens={'aria-haspopup':true,'aria-expanded':false};
const grip=el('div',{id:'grip',tabindex:0,role:'button','aria-label':'Move the toolbar'},'<i></i><i></i><i></i>');
const toolButtons=TOOLS.map(([id,ic,name],i)=>button(icon(ic),name,i+1,()=>{ use(id); flash(); }));
const opener={size:button('<i class="dot"></i>','Size and flow','[ ]',()=>toggle('size'),opens),color:button('<i class="swatch"></i>','Color','',()=>toggle('color'),opens),more:button(icon('more'),'More','',()=>toggle('more'),opens)};
const peelButton=button(icon('peel'),'Peel tape, tap a piece','',()=>{ state.peel=!state.peel; tools(); tell(peelButton,touch?1100:0); });
const pad=el('div',{id:'tilt',tabindex:0,role:'button','aria-label':'Gravity','data-key':'g'},'<b></b>');
const panels={size:el('div',{class:'panel',id:'sizes',role:'dialog','aria-label':'Size'}),color:el('div',{class:'panel',id:'colors',role:'dialog','aria-label':'Colors'}),more:el('div',{class:'panel',id:'more',role:'menu','aria-label':'More'})};
bar.append(grip,...toolButtons,opener.size,opener.color,peelButton,pad,opener.more,...Object.values(panels));

let panel=null;
function toggle(name){ if(name==='more'&&panel!==name) more(); panel=panel===name?null:name; for(const k in panels){ panels[k].classList.toggle('open',k===panel); opener[k].setAttribute('aria-expanded',k===panel); } tell(null); ring.style.opacity=0; place(); }
const shut=()=>{ if(panel) toggle(panel); };

const range=name=>{ const i=el('input',{type:'range',min:0,max:1,step:.01,'aria-label':name}), row=el('label',{},`<span>${name}</span>`); row.append(i); panels.size.append(row); return i; };
const slider=range('Size'), flowSlider=range('Flow'), flow=()=>state.flow[state.tool]??.5, heavy=()=>(FLOWS[state.tool]?.[1]??1)**(2*flow()-1);
const setFlow=v=>{ if(!FLOWS[state.tool]) return; state.flow[state.tool]=Math.min(1,Math.max(0,v)); memory.set('flow',JSON.stringify(state.flow)); tools(); };
flowSlider.oninput=()=>setFlow(+flowSlider.value);
slider.oninput=()=>{ setSize(+slider.value); preview(innerWidth/2,innerHeight/2); };
slider.onchange=()=>previewEnd(500);
function tools(){
  TOOLS.forEach(([id],i)=>toolButtons[i].setAttribute('aria-pressed',id===state.tool));
  opener.color.hidden=['alcohol','scrape','air','tape'].includes(state.tool); peelButton.hidden=state.tool!=='tape'; peelButton.setAttribute('aria-pressed',state.peel);
  const v=state.size, d=3+v*18, sw=opener.color.firstChild; opener.size.firstChild.style.cssText=`width:${d}px;height:${d}px`; slider.value=v; const f=FLOWS[state.tool]; flowSlider.parentNode.hidden=!f; if(f){ flowSlider.value=flow(); flowSlider.previousSibling.textContent=f[0]; flowSlider.setAttribute('aria-label',f[0]); }
  sw.style.background=state.clear?'none':state.color; sw.innerHTML=state.clear?icon('drop'):''; place();
}
function choose(hex){ state.color=hex; state.clear=false; memory.set('color',hex); colors(); tools(); }
let mixed=null;                                 // picked in the system's color dialog, not yet on the palette
function addMixed(){ if(!mixed) return; const hex=mixed.toLowerCase(); mixed=null;
  if(!BASICS.some(b=>b[1]===hex)&&!mine.includes(hex)){ mine=[...mine,hex].slice(-30); memory.set('colors',JSON.stringify(mine)); } choose(hex); }
function colors(){
  const chip=(hex,name)=>button(`<i style="background:${hex}"></i>`,name,'',()=>choose(hex),{class:'chip','aria-pressed':!state.clear&&state.color===hex});
  const water=state.tool==='watercolor'&&button(icon('drop'),'Clean water','',()=>{ state.clear=true; colors(); tools(); },{class:'chip named','aria-pressed':state.clear});
  const mix=el('label',{class:'chip named',id:'mix','aria-label':'New color'},icon('plus')+`<input type="color" aria-label="New color" value="${state.color}">`), input=mix.lastChild;
  input.oninput=()=>{ mixed=input.value; state.color=mixed; state.clear=false; tools(); }; input.onchange=()=>{ mixed=input.value; addMixed(); };
  panels.color.replaceChildren(...BASICS.map(([n,h])=>chip(h,n)),...mine.map(h=>chip(h,h)),mix,...water?[water]:[]); place();
}
function more(){
  const d=state.theme==='dark', item=(ic,text,key,fn)=>{ const b=button(icon(ic)+`<span>${text}</span>`,text,'',()=>{ shut(); fn(); },{role:'menuitem'}); if(!touch) b.append(el('kbd',{},key)); return b; };
  panels.more.replaceChildren(item('dry','Dry now','d',dry),item('save','Export PNG','s',save),...films[state.theme].any?[item('film','Export time-lapse','v',saveFilm)]:[],item(d?'sun':'moon',d?'Light sheet':'Dark sheet','l',()=>setTheme(d?'light':'dark',true)),
    ...tape.any?[item('peel','Remove all tape','t',peelAll)]:[],...penUsed?[item(fingersToo?'brush':'hand',fingersToo?'Paint with pen only':'Paint with fingers too','f',()=>{ fingersToo=!fingersToo; memory.set('fingers',+fingersToo); more(); })]:[],item('page','New sheet','n',clear),...previous?.theme===state.theme?[item('undo','Last sheet back','z',bringBack)]:[],item(renderer==='software'?'gpu':'chip',renderer==='software'?'Hardware rendering':'Software rendering','r',()=>setRenderer(other())));
}

function use(id){ if(strokes.size||switching) return; waxInk=null; state.tool=id; state.peel=false; state.clear=id==='alcohol'; if(MEDIUM[id]) sim.suit(state.medium=MEDIUM[id]); if(panel==='color') shut(); colors(); tools(); aim(); wake(); }
function setTheme(t,store){ if(switching) return; if(t!==state.theme){ saveNow(); films[state.theme].rest(); } drop(); waxInk=null; state.theme=t; root.dataset.theme=t; $('meta[name=theme-color]').content=t==='dark'?'#1b1b1d':'#f6f4ee'; if(store) memory.set('theme',t);
  sim.setTheme(t); if(sim.blank&&last[t]) sim.restore(last[t]); sim.suit(state.medium); tape.strips=strips[t]; tape.now=null; tape.draw(); masked(); more(); wake(); }
function dry(){ sim.dryLeft=160; touched(); wake(); }
let previous=null;                              // the sheet put away last, to bring back once
function clear(){ if(switching||sim.blank) return; drop(); waxInk=null; try{ previous={theme:state.theme,g:sim.groundNow(),strips:tape.strips,film:films[state.theme]}; }catch{} newFilm(); tape.clear(); taped(); sim.clear(); sim.suit(state.medium); touched(); more(); wake(); }
function bringBack(){ if(switching||previous?.theme!==state.theme) return; const p=previous; previous=null; drop(); waxInk=null; sim.restore(p.g); films[state.theme].leave(); films[state.theme]=p.film; p.film.again(); tape.strips=p.strips; tape.draw(); taped(); touched(); more(); wake(); }
function hand(blob,name){ const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),6e4); }
function save(){ sim.draw(); const c=el('canvas',{width:sim.canvas.width,height:sim.canvas.height}), x=c.getContext('2d'); x.drawImage(sim.canvas,0,0); if(tape.any) x.drawImage(tape.canvas,0,0,c.width,c.height); c.toBlob(b=>hand(b,'pigment.png')); }

// The time-lapse films itself, see film.js.
const films={light:new Film('light'),dark:new Film('dark')}, scene=()=>[sim.canvas,...tape.any||tape.now?[tape.canvas]:[]], paper=()=>state.theme==='dark'?'#1b1b1d':'#f6f4ee';
function newFilm(){ const t=state.theme; films[t].leave(); films[t]=new Film(t); }
async function saveFilm(){
  const film=films[state.theme]; if(!film.any||switching) return; sim.draw();
  try{ const b=await film.export(scene(),paper()); if(!b) return; const f=new File([b],'pigment.mp4',{type:b.type});
    if(touch&&navigator.canShare?.({files:[f]})) try{ return await navigator.share({files:[f]}); }catch(e){ if(e.name==='AbortError') return; }   // on a tablet the share sheet has Save Video
    hand(b,f.name);
  }catch(e){ console.warn('Could not export the time-lapse:',e.message); }
}

// Where the bar is: its center as a share of the window. The style sheet passes the safe areas on.
let spot=recallJSON('bar',null), haul=null;
function place(){
  const css=getComputedStyle(bar), inset=k=>parseFloat(css.getPropertyValue('scroll-margin-'+k))||0, w=bar.offsetWidth+(opener.color.hidden&&peelButton.hidden?opener.size.offsetWidth:0), h=bar.offsetHeight, m=8, fit=(v,a,b)=>Math.max(a,Math.min(b,v));
  const x=fit((spot?.[0]??.5)*innerWidth-w/2,m+inset('left'),innerWidth-w-m-inset('right')), y=fit((spot?.[1]??0)*innerHeight-h/2,m+inset('top'),innerHeight-h-m-inset('bottom')), low=y+h/2>innerHeight/2;
  bar.style.transform=`translate(${x}px,${y}px)`; bar.classList.toggle('low',low); bar.style.setProperty('--room',(low?y:innerHeight-y-h)-24+'px');
  if(panel){ const p=panels[panel], b=opener[panel]; p.style.left=fit(b.offsetLeft+b.offsetWidth/2-p.offsetWidth/2,m-x,innerWidth-m-p.offsetWidth-x)+'px'; }
}
const spotted=s=>{ spot=s; place(); memory.set('bar',JSON.stringify(s)); }, center=()=>{ const b=bar.getBoundingClientRect(); return [b.x+b.width/2,b.y+b.height/2]; };
grip.onpointerdown=e=>{ const [x,y]=center(); try{ grip.setPointerCapture(e.pointerId); }catch{} haul={id:e.pointerId,dx:x-e.clientX,dy:y-e.clientY}; tell(null); bar.classList.add('haul'); };
grip.onpointermove=e=>{ if(e.pointerId===haul?.id){ spot=[(e.clientX+haul.dx)/innerWidth,(e.clientY+haul.dy)/innerHeight]; place(); } };
grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=()=>{ if(haul){ haul=null; bar.classList.remove('haul'); const [x,y]=center(); spotted([x/innerWidth,y/innerHeight]); } };
grip.ondblclick=()=>spotted(null);
grip.onkeydown=e=>{ const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]; if(!d) return; e.preventDefault(); e.stopPropagation(); const [x,y]=center(); spotted([(x+d[0]*24)/innerWidth,(y+d[1]*24)/innerHeight]); };

// Names of the controls, on hover and for a moment after a tap. Colors speak for themselves.
let hush;
function tell(b,ms){
  clearTimeout(hush); if(!b||haul||(b.classList.contains('chip')&&!b.classList.contains('named'))||b.getAttribute('role')==='menuitem'||(panel&&!b.closest('.panel'))){ label.style.opacity=0; return; }
  label.textContent=b.dataset.label||b.getAttribute('aria-label'); if(b.dataset.key&&!touch) label.append(el('kbd',{},b.dataset.key));
  const r=b.getBoundingClientRect(), o=(b.closest('.panel')??bar).getBoundingClientRect(), w=label.offsetWidth;
  label.style.cssText=`opacity:1;left:${Math.max(8,Math.min(innerWidth-w-8,r.x+r.width/2-w/2))}px;top:${bar.classList.contains('low')?o.y-34:o.bottom+8}px`;
  if(ms) hush=setTimeout(()=>tell(null),ms);
}
const flash=()=>{ if(touch) tell(toolButtons.find(b=>b.getAttribute('aria-pressed')==='true'),1100); };
const control=e=>e.target.closest('button,#tilt,#grip,#mix');
bar.addEventListener('pointerover',e=>{ if(e.pointerType==='touch') return; if(!e.buttons) tell(control(e)); aim(null); }); bar.addEventListener('pointerout',e=>{ if(e.pointerType!=='touch') tell(null); });
bar.addEventListener('focusin',e=>{ if(e.target.matches(':focus-visible')) tell(control(e)); }); bar.addEventListener('focusout',()=>tell(null));

// Gravity is off (the sheet lies level), set by hand on the puck, or on a phone or tablet taken from how it is held.
const gravity={mode:'off',hand:[0,.6],can:('DeviceOrientationEvent' in window||'DeviceMotionEvent' in window)&&navigator.maxTouchPoints>0,seen:false,note:''}, lean=[0,0];
const asks=[window.DeviceOrientationEvent,window.DeviceMotionEvent].find(e=>e?.requestPermission);   // iOS wants to be asked, in a tap, on every visit
function setTilt(x,y){ const l=Math.max(1,Math.hypot(x,y)); x/=l; y/=l; sim.tilt=[x,y]; pad.firstChild.style.transform=`translate(${x*10}px,${y*10}px)`; wake(); }
function setGravity(mode,note=''){ gravity.mode=mode; gravity.note=note; pad.className=mode; pad.setAttribute('aria-pressed',mode!=='off');
  for(const [t,f] of [['deviceorientation',turned],['devicemotion',pulled]]){ removeEventListener(t,f); if(mode==='sensor') addEventListener(t,f); } if(mode!=='sensor') setTilt(...(mode==='hand'?gravity.hand:[0,0]));
  pad.dataset.label=note||{off:gravity.can?'Gravity off, tap to turn on':'Level, drag or click to tilt',hand:gravity.can?'Tilted by hand, tap for off':'Tilted, click to level',sensor:'Follows gravity, tap for off'}[mode]; }
const allowed=async()=>!asks||await asks.requestPermission()==='granted';
function follow(){ gravity.seen=false; setGravity('sensor'); memory.set('gravity',1);
  setTimeout(()=>{ if(gravity.seen||gravity.mode!=='sensor') return; if(!asks) gravity.can=false; setGravity('off',asks?'No signal from the motion sensor, tap to try again':'No motion sensor, drag to tilt'); tell(pad,4000); },3000); }
async function toggleGravity(){
  if(gravity.mode!=='off'){ memory.set('gravity',0); return setGravity('off'); }
  if(!gravity.can) return setGravity('hand');
  try{ if(await allowed()) follow(); else setGravity('off',self!==top?'Motion access is blocked inside another page, open this one in its own tab':'Motion access was refused. Quit the browser app fully, open it again, tap here and allow it'); }
  catch(e){ console.warn('Motion sensor:',e.message); setGravity('off','Could not ask for motion access, tap once more'); }
}
function byHand(x,y){ if(!x&&!y) return setGravity('off'); const l=Math.max(1,Math.hypot(x,y)); gravity.hand=[x/l,y/l]; setGravity('hand'); }
// x, y: gravity within the device's own plane, right and down when held upright; 1 is straight down
function pull(x,y){
  const a=(window.orientation??screen.orientation?.angle??0)*Math.PI/180;                       // not screen.orientation first: on an iPad that calls landscape 0
  const to=[x*Math.cos(a)+y*Math.sin(a),y*Math.cos(a)-x*Math.sin(a)], f=gravity.seen?.25:1; gravity.seen=true;
  for(const i of [0,1]) lean[i]+=((Math.hypot(...to)<.035?0:to[i]*1.4)-lean[i])*f;
  if(Math.hypot(lean[0]-sim.tilt[0],lean[1]-sim.tilt[1])>.03) setTilt(...lean); }
let turns=-1e9;
function turned(e){ if(e.beta==null||e.gamma==null) return; turns=performance.now(); const b=e.beta*Math.PI/180, c=e.gamma*Math.PI/180; pull(Math.cos(b)*Math.sin(c),Math.sin(b)); }
function pulled(e){ const g=e.accelerationIncludingGravity; if(g?.x==null||performance.now()-turns<500) return; const s=asks?1:-1; pull(s*g.x/9.81,-s*g.y/9.81); }   // when only this sensor speaks; iOS and Android disagree on the sign
let drag=null; pad.onpointerdown=e=>{ try{ pad.setPointerCapture(e.pointerId); }catch{} drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false}; };
pad.onpointermove=e=>{ if(e.pointerId!==drag?.id||!e.buttons) return; if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<12) return; drag.moved=true;
  const b=pad.getBoundingClientRect(), x=(e.clientX-b.x-18)/44, y=(e.clientY-b.y-18)/44; byHand(...(Math.hypot(x,y)<.15?[0,0]:[x,y])); };
pad.onclick=async()=>{ const d=drag?.moved; drag=null; if(!d) await toggleGravity(); tell(pad,gravity.note?9000:touch?1600:0); };
pad.onkeydown=e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); toggleGravity(); } };

// Painting
// One size for every tool: css px, from a hairline to a brush half as wide as the sheet's shorter side, even steps to the eye.
const LEAST=.6, radius=()=>LEAST*(radius.most()/LEAST)**state.size; radius.most=()=>Math.min(innerWidth,innerHeight)/4;
const setSize=v=>{ state.size=Math.min(1,Math.max(0,v)); memory.set('size',state.size); tools(); };
const reset=()=>{ ring.classList.remove('mark'); ring.style.opacity=0; };
let fading; const previewEnd=ms=>{ clearTimeout(fading); fading=setTimeout(reset,ms); };
function preview(x,y){ clearTimeout(fading); ring.classList.add('mark'); ring.style.setProperty('--mark',opener.color.hidden?'transparent':state.clear?'transparent':state.color); circle(x,y,1); }   // the mark at its true size
const circle=(x,y,o)=>{ const r=Math.max(2.5,radius()); ring.style.cssText=`opacity:${o};width:${2*r}px;height:${2*r}px;transform:translate(${x-r}px,${y-r}px)`; };
const drop=()=>{ strokes.clear(); tape.now=null; bar.classList.remove('away'); };
// Two fingers pinch the size. Once a pen has been used, fingers no longer paint, unless the menu says so: a palm may rest on the sheet.
let penUsed=memory.get('pen')==='1', fingersToo=memory.get('fingers')==='1', penAt=-1e9; const fingers=new Map(); let pinch=null;
const spread=()=>{ const [a,b]=[...fingers.values()]; return {d:Math.hypot(a.x-b.x,a.y-b.y),x:(a.x+b.x)/2,y:(a.y+b.y)/2,apart:Math.abs(a.t-b.t)}; };
function finger(e){                             // true when the touch is no brush
  const now=performance.now(); for(const [id,f] of fingers) if(e.isPrimary||now-f.seen>8000) fingers.delete(id);
  fingers.set(e.pointerId,{x:e.clientX,y:e.clientY,t:now,seen:now}); if(pinch) return true;
  if(fingers.size===2&&(spread().apart<700||[...strokes.values()].every(s=>s.run<12))&&now-penAt>300&&![...strokes.values()].some(s=>s.type==='pen')){
    const s=spread(); pinch={d:Math.max(20,s.d),size:state.size,on:false}; if(tape.now){ tape.now=null; tape.draw(); } bar.classList.remove('away');
    for(const [id,k] of strokes) if(k.type==='touch'){ if(k.wait>0) strokes.delete(id); else k.done=true; } return true; }
  return penUsed&&!fingersToo||fingers.size>1; }
function pinching(e){ const f=fingers.get(e.pointerId); if(!f) return false; f.x=e.clientX; f.y=e.clientY; f.seen=performance.now(); if(!pinch||fingers.size<2) return !!pinch;
  const s=spread(); if(!pinch.on&&Math.abs(s.d-pinch.d)<10) return true; if(!pinch.on){ pinch.on=true; pinch.d=Math.max(20,s.d); }
  setSize(pinch.size+Math.log(Math.max(20,s.d)/pinch.d)/Math.log(radius.most()/LEAST)*1.3); preview(s.x,s.y); return true; }
function lifted(e){ if(!fingers.delete(e.pointerId)||!pinch) return; if(fingers.size===0) pinch=null; previewEnd(350); }

stage.addEventListener('pointerdown',e=>{ if(e.button>0||switching) return;
  if(e.pointerType==='pen'){ penAt=performance.now(); if(!penUsed){ penUsed=true; memory.set('pen',1); more(); } }
  if(e.pointerType==='touch'&&finger(e)){ shut(); return; }
  if(ring.classList.contains('mark')) reset();
  shut(); addMixed(); document.activeElement?.blur(); const x=e.clientX, y=e.clientY;
  for(const s of strokes.values()) if(e.isPrimary&&s.type===e.pointerType) s.done=true;          // its end never reached us
  if(e.pointerType==='touch'&&[...strokes.values()].some(s=>s.type==='pen')) return;              // a palm next to the pen
  try{ stage.setPointerCapture(e.pointerId); }catch{}
  if(state.tool==='tape'){ if(state.peel){ const s=tape.peel(x,y); if(s) lift([s]); return; } if(!tape.now){ tape.start(x,y,Math.max(12,2*radius())); tape.id=e.pointerId; bar.classList.add('away'); ring.style.opacity=0; } return; }
  if(MEDIUM[state.tool]) sim.begin(state.medium);
  if(state.tool==='wax'&&currentInk()!==waxInk){ sim.bake(); waxInk=currentInk(); } // a new color goes over the last one; scraping brings that back
  strokes.set(e.pointerId,{pts:[],x,y,p:e.pressure||.5,run:0,speed:0,wait:6,pen:e.pointerType==='pen',type:e.pointerType}); bar.classList.add('away'); aim(e); touched(); wake(); });
stage.addEventListener('pointermove',e=>{ if(e.pointerType==='touch'&&pinching(e)) return; if(e.pointerType==='pen') penAt=performance.now(); if(tape.now){ if(e.pointerId===tape.id) tape.pull(e.clientX,e.clientY); return; } aim(e); const s=strokes.get(e.pointerId); if(!s||s.done) return;
  const ev=e.getCoalescedEvents?.()??[]; for(const c of ev.length?ev:[e]) s.pts.push([c.clientX,c.clientY,c.pressure||.5]); });
const endTape=()=>{ if(!tape.now) return; if(tape.end()) taped(); bar.classList.remove('away'); };
const end=e=>{ lifted(e); if(tape.now&&e.pointerId===tape.id) endTape(); const s=strokes.get(e.pointerId); if(s) s.done=true; if(e.pointerType==='touch') at=null; if([...strokes.values()].every(s=>s.done)) bar.classList.remove('away'); };
for(const t of ['pointerup','pointercancel','lostpointercapture']) stage.addEventListener(t,end);
addEventListener('blur',()=>{ endTape(); for(const s of strokes.values()) s.done=true; bar.classList.remove('away'); });
addEventListener('contextmenu',e=>e.preventDefault());
stage.addEventListener('touchstart',e=>e.preventDefault(),{passive:false}); // iOS: no selection or magnifier while holding; pointer events still come
function aim(e=at){ at=e; if(ring.classList.contains('mark')) return; if(!e||(e.pointerType==='touch'&&!strokes.has(e.pointerId))) ring.style.opacity=0; else circle(e.clientX,e.clientY,strokes.size?.18:.4); }
stage.addEventListener('pointerleave',()=>aim(null));

const FINE=.95;                                 // the narrowest stroke the grid can carry, in cells
function brush(){                               // turn what the pointers did since the last tick into capsules
  const k=sim.scale, m=state.medium, solvent=state.clear, air=state.tool==='air';
  for(const [id,s] of strokes){
    if(s.lifted){ strokes.delete(id); continue; }
    if(state.tool==='wax'||state.tool==='scrape'){ knife(s,state.tool==='scrape'); if(s.done) strokes.delete(id); continue; }
    let pts=s.pts.splice(0); if(!pts.length) pts=[[s.x,s.y,s.p]];
    if(pts.length>16) pts=pts.filter((_,i)=>i%Math.ceil(pts.length/16)===0||i===pts.length-1);
    const base=radius(), segs=[]; let total=0, thin=1;
    if(s.wait>0&&!s.done&&!air){ const p=pts.at(-1); if(Math.hypot(p[0]-s.x,p[1]-s.y)<1){ s.wait--; continue; } } // see where the stroke is heading
    for(const [x,y,p] of pts){ const d=Math.hypot(x-s.x,y-s.y); total+=d;
      s.run+=d; s.p+=(p-s.p)*.5; const r=base*(m==='watercolor'&&!air&&s.pen?.25+.75*Math.min(1,s.p*1.4):1);
      if(d>.5) s.dir=[(x-s.x)/d,(y-s.y)/d]; const [ux,uy]=d>.5?[0,0]:s.dir??[1,0];
      segs.push({x0:(s.x-ux*.02)*k,y0:(s.y-uy*.02)*k,x1:x*k,y1:y*k,r:Math.max(FINE,r*k)}); thin=Math.min(1,r*k/FINE); s.x=x; s.y=y; }
    s.speed+=(total-s.speed)*.4;
    const load=heavy(), used=1-Math.exp(-s.run/((base*70+300)*load));      // how much of the brush load is gone
    for(const g of segs){
      g.dwell=(sim.m.dwell||0)/segs.length;
      g.weight=0;
      g.dry=m==='watercolor'&&!solvent?Math.min(.8,used*.75+Math.min(.3,s.speed/(base*3+40)*.14)):0;
    }
    if(s.wait>=0) segs[0].weight|=1; if(s.done) segs.at(-1).weight|=2;
    s.wait=-1; s.lifted=s.done;
    sim.stamp(segs,currentInk(),{air,water:(m==='watercolor'?1-.6*used:1)*(.3+.7*thin)*(air?1:load)});
  }
}

// The knife. Cold wax: it lays paste in the direction it moves; pressing harder lays it thinner. Its load runs out along the way.
// Scraping: pressing harder takes more off.
function knife(s,scrape){
  const k=sim.scale, base=radius(), segs=[]; s.seed??=Math.random()*99;
  const pts=s.pts.splice(0), far=pts.length?Math.hypot(pts.at(-1)[0]-s.x,pts.at(-1)[1]-s.y):0, least=Math.max(Math.min(6,Math.max(1,base*.08)),scrape?Math.max(2/k,far/3.5):0);
  for(const [x,y,p] of pts){ const d=Math.hypot(x-s.x,y-s.y); if(d<least) continue; s.p+=(p-s.p)*.4;
    segs.push({x0:s.x*k,y0:s.y*k,x1:x*k,y1:y*k,r:Math.max(FINE,base*k),dwell:s.run*k,weight:scrape?+!s.run:s.pen?1.15-.75*s.p:.8,dry:scrape?Math.min(1.35,(s.pen?.05+1.1*s.p*s.p+.25*s.p:.5)*heavy()):Math.min(1.1,(s.run/((base*26+260)*heavy()))**2)}); s.run+=d; s.x=x; s.y=y; }
  if(segs.length&&!sim.blank) sim.stamp(segs,scrape?null:currentInk(),{seed:s.seed,scrape});
}

const resize=d=>{ setSize(state.size+d); aim(); };
stage.addEventListener('wheel',e=>{ e.preventDefault(); resize(-Math.sign(e.deltaY)*.03); },{passive:false});
addEventListener('keydown',e=>{
  const k=e.key.toLowerCase(), arrow={arrowleft:[-1,0],arrowright:[1,0],arrowup:[0,-1],arrowdown:[0,1]}[k];
  if(e.target.type==='range') return;
  if(e.altKey||e.ctrlKey||e.metaKey) return;
  if(arrow){ e.preventDefault(); return byHand(Math.round((sim.tilt[0]+arrow[0]*.2)*10)/10,Math.round((sim.tilt[1]+arrow[1]*.2)*10)/10); }
  if(k==='escape'){ shut(); document.activeElement?.blur(); }
  if(TOOLS[k-1]) return use(TOOLS[k-1][0]);
  ({d:dry,n:clear,z:bringBack,t:peelAll,s:save,v:saveFilm,r:()=>setRenderer(other()),l:()=>setTheme(state.theme==='dark'?'light':'dark',true),0:()=>setGravity('off'),g:toggleGravity,'[':()=>resize(-.05),']':()=>resize(.05),',':()=>setFlow(flow()-.1),'.':()=>setFlow(flow()+.1)})[k]?.();
});

// Loop: fixed 60 Hz ticks, fewer substeps when the graphics chip cannot keep up. The next frame is always asked for first:
// an error may cost a stroke, never the rest of the painting.
const fit=()=>{ if(!switching){ size(sim,renderer); sheetTape(); masked(); } place(); wake(); };
const sheetTape=()=>tape.size(innerWidth,innerHeight,Math.min(devicePixelRatio||1,2));
let then=0, owed=0, slow=0, t, faults=0; addEventListener('resize',()=>{ place(); clearTimeout(t); t=setTimeout(fit,150); });
function tick(){ brush(); if(!sim.blank){ sim.step(); moved||=!sim.m.still; if(!sim.m.still||strokes.size||idle<40) films[state.theme].tick(idle); } idle++; dirty=true; }
function frame(now){
  requestAnimationFrame(frame); if(switching||document.hidden){ then=now; return; }
  const dt=Math.min(100,now-then); then=now; owed=Math.min(owed+dt,slow>21?17:34);         // a slow machine paints in slow motion instead of stuttering
  try{
    if(strokes.size||(!sim.blank&&idle<3600)){
      while(owed>=16){ tick(); owed-=16.6; }
      slow=slow*.95+dt*.05; if(slow>24&&sim.quality>.4){ sim.quality-=.1; slow=17; } else if(slow<17.5&&sim.quality<1) sim.quality=Math.min(1,sim.quality+.002); }
    if(dirty) dirty=!!sim.draw(true);
    if(films[state.theme].due) films[state.theme].shoot(scene(),paper());
    faults=Math.max(0,faults-.01);
  }catch(e){ console.error(e); drop(); owed=0; if(++faults>2||e instanceof WebAssembly.RuntimeError){ faults=0; rebuild(e.message); } }
}

await start(); sheetTape(); const prefers=matchMedia('(prefers-color-scheme:dark)'), first=query.get('tool');
if(!query.has('fresh')) for(const t of ['light','dark']) try{ last[t]=await recall(t); }catch(e){ console.warn('No stored painting:',e?.message); }
if(!manual) await canFilm();
for(const t of ['light','dark']) if(last[t]) try{ films[t]=await Film.load(t); }catch(e){ console.warn('No stored film:',e?.message); }
setTheme(query.get('theme')??memory.get('theme')??(prefers.matches?'dark':'light')); use(TOOLS.some(t=>t[0]===first)?first:'watercolor'); setGravity('off'); place(); bar.classList.add('ready');
if(gravity.can&&memory.get('gravity')==='1') allowed().then(ok=>{ if(ok&&gravity.mode==='off') follow(); },()=>{});   // on last time: again, if that needs no question. Only the button asks, a stray Cancel lasts until the browser quits
prefers.addEventListener('change',e=>{ if(!memory.get('theme')) setTheme(e.matches?'dark':'light'); });
if(!manual) setInterval(autosave,500);
addEventListener('pagehide',()=>{ saveNow(); films[state.theme].store(); }); document.addEventListener('visibilitychange',()=>{ if(document.hidden){ saveNow(); films[state.theme].rest(); } else wake(); });
if(query.has('debug')) setInterval(()=>{ const e=sim.gl?.getError(); if(e) console.error('WebGL error',e); },1000);
if(manual||query.has('debug')) window.pigment={get sim(){return sim},state,use,setTheme,setTilt,tick,strokes,setRenderer,rebuild,last,films};
if(manual) sim.draw(); else requestAnimationFrame(frame);

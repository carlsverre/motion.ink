// The time-lapse: a small picture of the sheet now and then while paint moves, encoded right away by the browser's own H.264
// encoder (WebCodecs) and kept next to the painting, one film per sheet. Nobody presses record.
import { mp4 } from './mp4.js';

const FPS=30, LONG=1080, EVERY=30, KEY=150, REEL=1200, PART=40;   // EVERY ticks a frame, half as often after each REEL of frames

const config=(codec,width,height)=>({codec,width,height,bitrate:4e6,framerate:FPS,latencyMode:'realtime',avc:{format:'avc'}});
let codec=null;
export async function canFilm(){
  if(!('VideoEncoder' in window)) return false;
  for(const c of ['avc1.640028','avc1.4d0028','avc1.42e028']) try{ if((await VideoEncoder.isConfigSupported(config(c,LONG,LONG))).supported){ codec=c; return true; } }catch{}
  return false;
}

// Storage of its own, so that a tab with an older version cannot hold up the painting's. Writes go in order.
let opening, queue=Promise.resolve();
const open=()=>opening??=new Promise((ok,no)=>{ const r=indexedDB.open('film',1); r.onupgradeneeded=()=>r.result.createObjectStore('parts'); r.onsuccess=()=>{ r.result.onclose=()=>opening=null; ok(r.result); }; r.onerror=()=>{ opening=null; no(r.error); }; });
const run=(mode,f)=>queue=queue.catch(()=>{}).then(async()=>{ const t=(await open()).transaction('parts',mode), r=f(t.objectStore('parts')); return new Promise((ok,no)=>{ t.oncomplete=()=>ok(r.result); t.onerror=t.onabort=()=>no(t.error); }); });
const all=theme=>IDBKeyRange.bound([theme],[theme,[]]);

export class Film {
  frames=[]; stored=0; part=0; wait=0; enc=null; key=true; faults=0; tail=null; busy=false; w=0; h=0;   // frames: {d: bytes, head: decoder's setup, on key frames only}
  constructor(theme){ this.theme=theme; this.id=Date.now()+Math.random(); }
  static async load(theme){
    const f=new Film(theme), parts=await run('readonly',s=>s.getAll(all(theme))), last=parts.at(-1); if(!last) return f;
    const mine=parts.filter(p=>p.id===last.id); f.id=last.id; f.w=last.w; f.h=last.h; f.frames=mine.flatMap(p=>p.frames); f.stored=f.frames.length; f.part=last.n+1; return f;
  }
  get any(){ return this.frames.length>0; }
  // A tick went by with paint on the sheet. The longer nobody painted, the less there is to see.
  tick(idle){ this.wait+=1/(1+idle/300); }
  get due(){ return !!codec&&!this.busy&&this.faults<3&&this.wait>=(this.any?EVERY*2**Math.floor(this.frames.length/REEL):1); }

  encoder(){
    if(this.enc?.state==='configured') return this.enc; this.key=true;
    const e=new VideoEncoder({ error:x=>{ console.warn('Video encoder:',x.message); this.faults++; if(this.enc===e) this.enc=null; },
      output:(chunk,meta)=>{ const d=new Uint8Array(chunk.byteLength), c=meta?.decoderConfig; chunk.copyTo(d); if(c?.description){ const b=c.description; this.head={avcC:ArrayBuffer.isView(b)?new Uint8Array(b.buffer,b.byteOffset,b.byteLength).slice():new Uint8Array(b).slice(),color:c.colorSpace?.toJSON?.()??null}; }
        (this.tail??this.frames).push(chunk.type==='key'?{d,head:this.head}:{d}); this.faults=0; if(!this.tail&&this.frames.length-this.stored>=PART) this.store(); } });
    e.configure(config(codec,this.w,this.h)); return this.enc=e;
  }
  // The sheet and what lies on it, canvases that start at the same corner. The film keeps the size it began with.
  shoot(canvases,paper,force){
    const e=this.enc; if(!force&&e?.encodeQueueSize>3) return; this.wait=0;
    const [{width:W,height:H}]=canvases, c=Film.canvas??=document.createElement('canvas');
    if(!this.w){ const k=Math.min(1,LONG/Math.max(W,H)); this.w=Math.max(64,Math.round(W*k/2)*2); this.h=Math.max(64,Math.round(H*k/2)*2); }
    if(c.width!==this.w||c.height!==this.h){ c.width=this.w; c.height=this.h; }
    const x=c.getContext('2d',{alpha:false}), k=Math.min(this.w/W,this.h/H), w=W*k, h=H*k; x.imageSmoothingQuality='high';
    x.fillStyle=paper; x.fillRect(0,0,c.width,c.height); for(const s of canvases) x.drawImage(s,(c.width-w)/2,(c.height-h)/2,w,h);
    let f; try{ const enc=this.encoder(), n=this.count=(this.count??-1)+1; f=new VideoFrame(c,{timestamp:Math.round(n*1e6/FPS),duration:Math.round(1e6/FPS)}); enc.encode(f,{keyFrame:this.key||n%KEY===0}); this.key=false; }
    catch(x){ console.warn('Could not film:',x.message); this.faults++; this.enc=null; } finally{ f?.close(); }
  }
  // The film so far as an MP4, ending on the sheet as it is now, held for two seconds.
  async export(canvases,paper){
    if(this.busy) return null; this.busy=true;
    try{ await this.enc?.flush(); this.tail=[]; this.faults=0; this.key=true; this.shoot(canvases,paper,true); this.shoot(canvases,paper,true); await this.enc?.flush();
      const frames=[...this.frames,...this.tail]; if(!this.tail.length||!frames[0].head) throw Error('The encoder gave no pictures.');
      return new Blob(mp4(frames,this.w,this.h,FPS,frames.length-2,2*FPS),{type:'video/mp4'});
    } finally{ this.tail=null; this.key=true; this.busy=false; } // the closing pictures are not part of the film, so it goes on with a key frame
  }
  store(){ if(this.away) return; const frames=this.frames.slice(this.stored); if(!frames.length) return; const n=this.part++; this.stored=this.frames.length;
    return run('readwrite',s=>{ if(!n) s.delete(all(this.theme)); return s.put({id:this.id,n,w:this.w,h:this.h,frames},[this.theme,n]); }).catch(e=>console.warn('Could not store the film:',e?.message)); }
  // Out of the camera: lets go of the encoder, keeps the pictures.
  async rest(){ const e=this.enc; if(!e||this.busy) return; try{ await e.flush(); }catch{} if(this.enc===e&&!this.busy){ this.enc=null; try{ e.close(); }catch{} } this.store(); }
  // Its sheet is put away, perhaps to come back: pictures stay in memory, and another film has the storage.
  leave(){ this.away=true; this.rest(); run('readwrite',s=>s.delete(all(this.theme))).catch(()=>{}); }
  again(){ this.away=false; this.stored=this.part=0; this.store(); }
}

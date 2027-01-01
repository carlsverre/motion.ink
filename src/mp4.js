// Just enough MP4 for one silent H.264 track (ISO 14496-12 and -15), index first so that it starts while it loads.
const u8=(...v)=>v, u16=v=>[v>>8&255,v&255], u32=v=>[v>>>24,v>>>16&255,v>>>8&255,v&255], text=s=>[...s].map(c=>c.charCodeAt(0)), zero=n=>Array(n).fill(0);
function join(parts){ const l=parts.map(p=>p.length), out=new Uint8Array(l.reduce((a,b)=>a+b,0)); let o=0; parts.forEach((p,i)=>{ out.set(p,o); o+=l[i]; }); return out; }
const box=(type,...parts)=>{ const b=join(parts); return join([u32(b.length+8),text(type),b]); }, full=(type,flags,...parts)=>box(type,u32(flags),...parts);
const list=(type,rows)=>full(type,0,u32(rows.length),join(rows));
const MATRIX=[65536,0,0,0,65536,0,0,0,0x40000000].flatMap(u32);
const PRIMARIES={bt709:1,bt470bg:5,smpte170m:6}, TRANSFER={bt709:1,smpte170m:6,'iec61966-2-1':13}, SPACE={rgb:0,bt709:1,bt470bg:5,smpte170m:6};
const same=(a,b)=>a===b||a.length===b.length&&a.every((v,i)=>v===b[i]);

// frames: [{d, head?: {avcC, color}}], head on key frames. All last one tick of 1/fps, number `held` lasts `hold` of them.
export function mp4(frames,w,h,fps,held=-1,hold=1){
  const heads=[]; let now=0;                                       // after a reload the encoder may describe itself differently: each setup is an entry
  const entry=frames.map(f=>{ if(f.head){ now=heads.findIndex(e=>same(e.avcC,f.head.avcC)); if(now<0) now=heads.push(f.head)-1; } return now+1; });
  const color=c=>{ const p=PRIMARIES[c?.primaries], t=TRANSFER[c?.transfer], m=SPACE[c?.matrix]; return p==null||t==null||m==null?[]:box('colr',text('nclx'),u16(p),u16(t),u16(m),u8(c.fullRange?128:0)); };
  const avc1=e=>box('avc1',zero(6),u16(1),zero(16),u16(w),u16(h),u32(0x480000),u32(0x480000),u32(0),u16(1),zero(32),u16(24),u16(0xffff),box('avcC',e.avcC),color(e.color));
  const total=frames.length+(held>=0?hold-1:0), runs=held<0?[[frames.length,1]]:[[held,1],[1,hold],[frames.length-held-1,1]].filter(r=>r[0]);
  // chunks: runs of up to 30 frames with the same setup
  const chunks=[]; frames.forEach((f,i)=>{ const c=chunks.at(-1); if(!c||c.n===30||c.entry!==entry[i]) chunks.push({n:1,entry:entry[i],size:f.d.length}); else{ c.n++; c.size+=f.d.length; } });
  const keys=frames.flatMap((f,i)=>f.head?[u32(i+1)]:[]), size=frames.reduce((a,f)=>a+f.d.length,0), ftyp=box('ftyp',text('isom'),u32(512),text('isomiso2avc1mp41'));
  const moov=start=>{ let o=start; const at=chunks.map(c=>{ const r=u32(o); o+=c.size; return r; });
    const stsc=chunks.flatMap((c,i)=>i&&c.n===chunks[i-1].n&&c.entry===chunks[i-1].entry?[]:[[...u32(i+1),...u32(c.n),...u32(c.entry)]]);
    const stbl=box('stbl',full('stsd',0,u32(heads.length),...heads.map(avc1)),list('stts',runs.map(([n,d])=>[...u32(n),...u32(d)])),list('stss',keys),list('stsc',stsc),
      full('stsz',0,u32(0),u32(frames.length),join(frames.map(f=>u32(f.d.length)))),list('stco',at));
    return box('moov',full('mvhd',0,zero(8),u32(fps),u32(total),u32(65536),u16(256),zero(10),MATRIX,zero(24),u32(2)),
      box('trak',full('tkhd',3,zero(8),u32(1),zero(4),u32(total),zero(16),MATRIX,u32(w*65536),u32(h*65536)),
        box('mdia',full('mdhd',0,zero(8),u32(fps),u32(total),u16(0x55c4),u16(0)),full('hdlr',0,zero(4),text('vide'),zero(12),text('Video\0')),
          box('minf',full('vmhd',1,zero(8)),box('dinf',full('dref',0,u32(1),full('url ',1))),stbl)))); };
  const start=ftyp.length+moov(0).length+8;                         // the index is as long wherever it points
  return [ftyp,moov(start),join([u32(size+8),text('mdat')]),...frames.map(f=>f.d)];
}

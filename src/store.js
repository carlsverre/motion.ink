// The painting, kept in the browser (IndexedDB) so that a reload or a crash does not lose it. One dried copy per sheet.
let opening;
const open=()=>opening??=new Promise((ok,no)=>{ const r=indexedDB.open('pigment',1); r.onupgradeneeded=()=>r.result.createObjectStore('sheets'); r.onsuccess=()=>{ r.result.onclose=()=>opening=null; ok(r.result); }; r.onerror=()=>{ opening=null; no(r.error); }; });
const run=async(mode,f)=>{ const t=(await open()).transaction('sheets',mode), r=f(t.objectStore('sheets')); return new Promise((ok,no)=>{ t.oncomplete=()=>ok(r.result); t.onerror=t.onabort=()=>no(t.error); }); };
export const keep=(name,painting)=>run('readwrite',s=>painting?s.put(painting,name):s.delete(name));
export const recall=name=>run('readonly',s=>s.get(name));

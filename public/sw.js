const CACHE='chalkline-1.10.1';
const shell=['./','./index.html','./style.css','./mark.svg','./app.js','./boardview.js','./ink.js','./fullscreen.js','./recognition.js','./paint.js','./paint-controls.js','./model.js','./art.js','./crossings.js','./routes.js','./analytics.js','./advanced-charts.js','./diagram.js','./layers.js','./symbols.js','./symbols.json','./shape-picker.js','./connectors.js','./charts.js','./chart-data.js','./chart-editor.js','./chart-file-import.js','./import-source.js','./import-worker.js','./vendor/sheetjs/xlsx.mjs','./files.js','./store.js','./dialog.js','./vendor/pdfjs/pdf.min.mjs','./vendor/pdfjs/pdf.worker.min.mjs'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(shell)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('chalkline-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url),base=new URL(self.registration.scope);
  if(url.origin!==base.origin||!url.pathname.startsWith(base.pathname)||e.request.method!=='GET'||url.pathname.startsWith(base.pathname+'api/'))return;
  e.respondWith((async()=>{
    const c=await caches.open(CACHE),cached=await c.match(e.request);if(cached)return cached;
    try{const r=await fetch(e.request);if(r.ok)await c.put(e.request,r.clone());return r;}
    catch(err){if(e.request.mode==='navigate')return await c.match('./index.html');throw err;}
  })());
});

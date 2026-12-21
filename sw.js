const CACHE='radar-watch-v1.3.0';
const TRANSFER_CACHE='radar-share-transfer-v1';
const ASSETS=['./','./index.html','./styles.css','./cloud.js','./app.js','./reviews.js','./manifest.webmanifest','./icons/radar-192.png','./icons/radar-512.png','./icons/radar-maskable.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('radar-watch-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url),scope=new URL(self.registration.scope);
  // A share is handled inside the service worker: never forward its contents to GitHub or Vinted.
  if(event.request.method==='POST'&&url.href===new URL('./share',scope).href){
    event.respondWith((async()=>{
      try{
        const data=await event.request.formData();
        const field=(k,n)=>typeof data.get(k)==='string'?data.get(k).slice(0,n):'';
        const payload={title:field('title',300),text:field('text',20000),url:field('url',2048),receivedAt:Date.now()};
        const cache=await caches.open(TRANSFER_CACHE);
        await cache.put(new URL('./__radar_shared_payload',scope).href,new Response(JSON.stringify(payload),{headers:{'Content-Type':'application/json','Cache-Control':'no-store'}}));
        return Response.redirect(new URL('./?share=1',scope).href,303);
      }catch{return Response.redirect(new URL('./?share=error',scope).href,303);}
    })());
    return;
  }
  // Never cache private API responses, login requests or listing photos.
  if(event.request.method!=='GET'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
  if(event.request.mode==='navigate'){event.respondWith(fetch(event.request).catch(()=>caches.match('./index.html')));return;}
  if(ASSETS.some(asset=>new URL(asset,scope).pathname===url.pathname))event.respondWith(caches.match(event.request).then(hit=>hit||fetch(event.request)));
});
